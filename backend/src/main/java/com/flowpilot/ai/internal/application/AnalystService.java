package com.flowpilot.ai.internal.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.messages.Message;
import org.springframework.stereotype.Service;

import com.flowpilot.ai.internal.AiProperties;
import com.flowpilot.ai.internal.application.AnswerValidator.InvalidAnswerException;
import com.flowpilot.ai.internal.application.AnswerValidator.ValidatedAnswer;
import com.flowpilot.ai.internal.application.EvidenceLedger.LabeledPassage;
import com.flowpilot.ai.internal.application.MessageView.StoredAnswer;
import com.flowpilot.ai.internal.application.MessageView.Verification;
import com.flowpilot.ai.internal.application.PromptBuilder.Turn;
import com.flowpilot.ai.internal.gateway.AiExceptions.AiInvalidOutputException;
import com.flowpilot.ai.internal.gateway.AiExceptions.AiQuotaExceededException;
import com.flowpilot.ai.internal.gateway.AiExceptions.AiTimeoutException;
import com.flowpilot.ai.internal.gateway.AiExceptions.AiUnavailableException;
import com.flowpilot.ai.internal.gateway.AiGateway;
import com.flowpilot.ai.internal.gateway.ModelReply;
import com.flowpilot.ai.internal.persistence.ConversationStore;
import com.flowpilot.ai.internal.persistence.ConversationStore.Exchange;
import com.flowpilot.ai.internal.persistence.ConversationStore.StoredMessage;
import com.flowpilot.ai.internal.persistence.ConversationStore.ToolCall;
import com.flowpilot.documents.KnowledgeApi;
import com.flowpilot.documents.KnowledgePassage;
import com.flowpilot.projects.ProjectPermission;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.shared.web.ApiException;
import com.flowpilot.collaboration.ActivityQueries;
import com.flowpilot.tasks.TaskQueries;

import tools.jackson.databind.json.JsonMapper;

/**
 * Answers a question about a project (backlog D1, D3, D5, E3), following docs/01-architecture.md
 * section 7:
 * <ol>
 *   <li>the caller holds a {@link ProjectScope} with AI_ASK; the project is never chosen by the model;</li>
 *   <li>the project's documents are searched through the documents module ({@link KnowledgeApi}),
 *       restricted to that scope, and every passage is registered in an {@link EvidenceLedger};</li>
 *   <li>the model picks the project-data tools the question needs ({@link ProjectAnalystTools}: overdue
 *       and blocked tasks, milestones, workload, all bound to that scope); their results join the ledger;</li>
 *   <li>the model answers in the {@link AnalystResponse} JSON shape through the {@link AiGateway};
 *       an invalid reply gets exactly one repair attempt;</li>
 *   <li>references not in the ledger are removed and reported (unverifiedReferences);</li>
 *   <li>the question, the answer and every tool that ran (search included) are stored together.</li>
 * </ol>
 * Deliberately not transactional: no database connection is held while the model thinks.
 */
@Service
public class AnalystService {

    private static final Logger log = LoggerFactory.getLogger(AnalystService.class);

    static final String SEARCH_TOOL = "searchProjectDocuments";
    static final String NOT_FOUND = "I could not find information about this in the project's documents or data.";
    static final String DECLINED = "I can only answer questions about this project's documents and data.";
    static final String TIMEOUT_TEXT = "The AI analyst took too long to answer this question.";
    static final String ERROR_TEXT = "The AI analyst was unavailable when this question was asked.";
    static final String INVALID_TEXT = "The AI analyst could not produce a valid answer to this question.";

    private final ConversationService conversations;
    private final ConversationStore store;
    private final KnowledgeApi knowledge;
    private static final Duration QUOTA_WINDOW = Duration.ofMinutes(1);

    private final TaskQueries tasks;
    private final ActivityQueries activity;
    private final AiGateway gateway;
    private final AnswerValidator validator;
    private final JsonMapper json;
    private final AiProperties properties;
    private final Clock clock;

    AnalystService(ConversationService conversations, ConversationStore store, KnowledgeApi knowledge,
                   TaskQueries tasks, ActivityQueries activity, AiGateway gateway, AnswerValidator validator,
                   JsonMapper json, AiProperties properties, Clock clock) {
        this.conversations = conversations;
        this.store = store;
        this.knowledge = knowledge;
        this.tasks = tasks;
        this.activity = activity;
        this.gateway = gateway;
        this.validator = validator;
        this.json = json;
        this.properties = properties;
        this.clock = clock;
    }

    public MessageView ask(ProjectScope scope, UUID conversationId, String rawQuestion) {
        scope.require(ProjectPermission.AI_ASK);
        String question = requireQuestion(rawQuestion);
        conversations.requireOwn(scope, conversationId);
        Instant askedAt = clock.instant();
        enforceQuota(scope, askedAt);
        List<Turn> history = history(scope, conversationId);

        EvidenceLedger ledger = new EvidenceLedger();
        List<ToolCall> toolCalls = new ArrayList<>();
        toolCalls.add(searchDocuments(scope, question, ledger));
        Usage usage = new Usage();
        if (properties.toolsEnabled()) {
            ProjectAnalystTools tools = new ProjectAnalystTools(scope, tasks, activity, LocalDate.now(clock), ledger, json,
                    properties.maxToolCalls(), properties.toolRowLimit());
            List<Message> selection = PromptBuilder.toolSelection(history, question);
            ModelReply chosen = call(scope, conversationId, question, askedAt, toolCalls, usage,
                    () -> gateway.completeWithTools(selection, tools.callbacks()));
            tools.execute(chosen.toolRequests());
            toolCalls.addAll(tools.calls());
        }
        if (ledger.isEmpty()) {
            AnalystResponse answer = new AnalystResponse(NOT_FOUND, List.of(), List.of(), List.of(),
                    List.of("No document or project data matches the question."));
            Verification verification = new Verification(0, List.of(), List.of(), false, false);
            return save(scope, conversationId, new Exchange(question, askedAt, NOT_FOUND,
                    stored(answer, ledger, List.of()), write(verification), "OK", usage.model, usage.promptTokens,
                    usage.completionTokens, usage.latencyMs, toolCalls));
        }

        List<Message> prompt = PromptBuilder.build(history, question, ledger, properties.maxPassageChars());
        ModelReply first = call(scope, conversationId, question, askedAt, toolCalls, usage,
                () -> gateway.complete(prompt, ResponseSchema.JSON));
        ValidatedAnswer validated;
        boolean repaired = false;
        try {
            validated = validator.validate(first.text(), ledger);
        } catch (InvalidAnswerException firstProblem) {
            log.info("AI answer invalid, asking the model to repair it: {}", firstProblem.getMessage());
            List<Message> repair = PromptBuilder.repair(prompt, first.text(), firstProblem.getMessage());
            ModelReply second = call(scope, conversationId, question, askedAt, toolCalls, usage,
                    () -> gateway.complete(repair, ResponseSchema.JSON));
            try {
                validated = validator.validate(second.text(), ledger);
                repaired = true;
            } catch (InvalidAnswerException secondProblem) {
                if (firstProblem.nothingToSay() && secondProblem.nothingToSay()) {
                    // asked to ignore its rules, the model often returns an empty answer: that is a refusal
                    return save(scope, conversationId, declined(question, askedAt, ledger, usage, toolCalls));
                }
                save(scope, conversationId, failure(question, askedAt, INVALID_TEXT, "INVALID_OUTPUT", usage, toolCalls));
                throw new AiInvalidOutputException();
            }
        }

        Verification verification = new Verification(ledger.size(), validated.citedRefs(),
                validated.unverifiedRefs(), !validated.citedRefs().isEmpty(), repaired);
        AnalystResponse answer = validated.answer();
        return save(scope, conversationId, new Exchange(question, askedAt, answer.summary(),
                stored(answer, ledger, validated.citedRefs()), write(verification), "OK", usage.model,
                usage.promptTokens, usage.completionTokens, usage.latencyMs, toolCalls));
    }

    /** Calls the model; a timeout or outage is stored as the answer before the error goes to the client. */
    private ModelReply call(ProjectScope scope, UUID conversationId, String question, Instant askedAt,
                            List<ToolCall> toolCalls, Usage usage, Supplier<ModelReply> model) {
        try {
            ModelReply reply = model.get();
            usage.add(reply);
            return reply;
        } catch (AiTimeoutException e) {
            save(scope, conversationId, failure(question, askedAt, TIMEOUT_TEXT, "TIMEOUT", usage, toolCalls));
            throw e;
        } catch (AiUnavailableException e) {
            save(scope, conversationId, failure(question, askedAt, ERROR_TEXT, "ERROR", usage, toolCalls));
            throw e;
        }
        // AiBusyException is not stored: nothing was attempted, the client simply retries.
    }

    private ToolCall searchDocuments(ProjectScope scope, String question, EvidenceLedger ledger) {
        long start = System.nanoTime();
        List<KnowledgePassage> passages;
        try {
            passages = knowledge.search(scope, question, properties.retrievalLimit());
        } catch (ApiException e) {
            throw e;
        } catch (RuntimeException e) {
            // the toolCalls needs the embedding model: if it is down, so is the analyst
            log.warn("Document toolCalls failed: {}", e.getClass().getSimpleName());
            throw new AiUnavailableException(java.time.Duration.ofSeconds(30));
        }
        passages.stream().filter(p -> p.score() >= properties.minRelevance()).forEach(ledger::addPassage);
        List<Map<String, Object>> returned = new ArrayList<>();
        for (LabeledPassage labeled : ledger.passages()) {
            Map<String, Object> ref = new LinkedHashMap<>();
            ref.put("ref", labeled.ref());
            ref.put("documentId", labeled.passage().documentId());
            ref.put("chunkId", labeled.passage().chunkId());
            ref.put("pageFrom", labeled.passage().pageFrom());
            ref.put("pageTo", labeled.passage().pageTo());
            ref.put("score", Math.round(labeled.passage().score() * 1000) / 1000.0);
            returned.add(ref);
        }
        int durationMs = (int) ((System.nanoTime() - start) / 1_000_000);
        // the question itself is already stored as the user message; the arguments record only the limits
        return new ToolCall(SEARCH_TOOL, write(Map.of("limit", properties.retrievalLimit(),
                "minRelevance", properties.minRelevance())), write(returned), durationMs);
    }

    private List<Turn> history(ProjectScope scope, UUID conversationId) {
        List<StoredMessage> messages = store.messages(scope, conversationId);
        List<Turn> turns = new ArrayList<>();
        for (int i = 0; i + 1 < messages.size(); i++) {
            StoredMessage question = messages.get(i);
            StoredMessage answer = messages.get(i + 1);
            if ("USER".equals(question.role()) && "ASSISTANT".equals(answer.role()) && "OK".equals(answer.status())) {
                turns.add(new Turn(question.content(), answer.content()));
                i++;
            }
        }
        int keep = Math.max(0, properties.historyTurns());
        return turns.size() <= keep ? turns : turns.subList(turns.size() - keep, turns.size());
    }

    private String requireQuestion(String raw) {
        String question = raw == null ? "" : raw.strip();
        if (question.isEmpty() || question.length() > properties.maxQuestionLength()) {
            throw ApiException.badRequest("The question must be between 1 and "
                    + properties.maxQuestionLength() + " characters.");
        }
        return question;
    }

    private MessageView save(ProjectScope scope, UUID conversationId, Exchange exchange) {
        return conversations.toView(store.saveExchange(scope, conversationId, exchange));
    }

    private Exchange declined(String question, Instant askedAt, EvidenceLedger ledger, Usage usage, List<ToolCall> toolCalls) {
        AnalystResponse answer = new AnalystResponse(DECLINED, List.of(), List.of(), List.of(), List.of());
        Verification verification = new Verification(ledger.size(), List.of(), List.of(), false, true);
        return new Exchange(question, askedAt, DECLINED, stored(answer, ledger, List.of()), write(verification), "OK",
                usage.model, usage.promptTokens, usage.completionTokens, usage.latencyMs, toolCalls);
    }

    private Exchange failure(String question, Instant askedAt, String text, String status, Usage usage, List<ToolCall> toolCalls) {
        return new Exchange(question, askedAt, text, null, null, status, usage.model, usage.promptTokens,
                usage.completionTokens, usage.latencyMs, toolCalls);
    }

    private String stored(AnalystResponse answer, EvidenceLedger ledger, List<String> citedRefs) {
        return write(new StoredAnswer(answer, ledger.citations(citedRefs)));
    }

    private String write(Object value) {
        return json.writeValueAsString(value);
    }

    /** Model cost summed over the tool-selection call, the answer and the repair call, if any. */
    private static final class Usage {
        private String model;
        private Integer promptTokens;
        private Integer completionTokens;
        private int latencyMs;

        void add(ModelReply reply) {
            model = reply.model() != null ? reply.model() : model;
            promptTokens = sum(promptTokens, reply.promptTokens());
            completionTokens = sum(completionTokens, reply.completionTokens());
            latencyMs += reply.latencyMs();
        }

        private static Integer sum(Integer a, Integer b) {
            return a == null ? b : b == null ? a : a + b;
        }
    }

    /**
     * Per-user quota (backlog D6): at most {@code questionsPerMinute} questions in any 60 seconds, counted
     * from the questions already stored, so it also holds across app replicas. Then 429 + Retry-After.
     */
    private void enforceQuota(ProjectScope scope, Instant now) {
        int limit = properties.questionsPerMinute();
        if (limit <= 0) {
            return;
        }
        List<Instant> recent = store.questionsSince(scope, now.minus(QUOTA_WINDOW));
        if (recent.size() >= limit) {
            Instant freesAt = recent.get(recent.size() - limit).plus(QUOTA_WINDOW);
            Duration wait = Duration.between(now, freesAt);
            throw new AiQuotaExceededException(wait.isNegative() || wait.isZero() ? Duration.ofSeconds(1)
                    : wait.plusMillis(999).truncatedTo(java.time.temporal.ChronoUnit.SECONDS), limit);
        }
    }
}
