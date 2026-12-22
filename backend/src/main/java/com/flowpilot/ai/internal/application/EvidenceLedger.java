package com.flowpilot.ai.internal.application;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.flowpilot.documents.KnowledgePassage;

/**
 * Everything the model was shown for one answer, by reference. After the model answers, every
 * reference it cites must be in here; anything else was invented and is removed. One ledger per
 * request, never shared.
 *
 * <p>Document passages get short per-answer labels ({@code DOC-1}, {@code DOC-2}…) instead of
 * long ids: a small model copies "DOC-2" reliably, a UUID much less so. The ledger maps each label
 * back to the real document and pages, which is what the user sees and can open.
 *
 * <p>Project data returned by the analyst's tools is cited by its own keys: task keys
 * ({@code ATL-3}), milestone keys ({@code M-2}) and {@code TEAM} for the team workload. The tool
 * results themselves are kept here too, as data blocks for the prompt.
 */
public final class EvidenceLedger {

    /**
     * Where a cited reference points to, so the UI can show and open it.
     *
     * @param kind  DOCUMENT, TASK, MILESTONE or TEAM
     * @param label the task title or milestone name, for project data; null for documents
     * @param taskId the cited task, so the page can open it; null when unknown or not a task
     */
    public record Citation(String ref, String kind, UUID documentId, String filename, Integer pageFrom,
                           Integer pageTo, String label, UUID taskId) {
    }

    /** A passage given to the model, with its label. */
    record LabeledPassage(String ref, KnowledgePassage passage) {
    }

    /** A project record a tool returned (task, milestone, team workload), citable by its key. */
    record ProjectRecord(String ref, String kind, String label, UUID taskId) {
    }

    /** What one tool returned, as the text the model reads (one line per record). */
    record ToolBlock(String tool, List<String> lines) {
    }

    private final Map<String, LabeledPassage> passages = new LinkedHashMap<>();
    private final Map<String, ProjectRecord> records = new LinkedHashMap<>();
    private final List<ToolBlock> toolBlocks = new ArrayList<>();

    /** Registers a passage and returns its label. */
    String addPassage(KnowledgePassage passage) {
        String ref = "DOC-" + (passages.size() + 1);
        passages.put(ref, new LabeledPassage(ref, passage));
        return ref;
    }

    /** Registers a project record; a key already used (for example by a document label) is kept as it was. */
    void addRecord(String ref, String kind, String label) {
        addRecord(ref, kind, label, null);
    }

    /** Adds a record, or completes one known so far only by its key (a blocker seen before its own row). */
    void addRecord(String ref, String kind, String label, UUID taskId) {
        String key = ref.toUpperCase(Locale.ROOT);
        if (passages.containsKey(key)) {
            return;
        }
        ProjectRecord known = records.get(key);
        if (known == null) {
            records.put(key, new ProjectRecord(key, kind, label, taskId));
        } else if (known.label() == null || known.taskId() == null) {
            records.put(key, new ProjectRecord(key, kind, known.label() != null ? known.label() : label,
                    known.taskId() != null ? known.taskId() : taskId));
        }
    }

    void addToolBlock(String tool, List<String> lines) {
        toolBlocks.add(new ToolBlock(tool, List.copyOf(lines)));
    }

    Collection<LabeledPassage> passages() {
        return passages.values();
    }

    List<ToolBlock> toolBlocks() {
        return List.copyOf(toolBlocks);
    }

    /** True when the model would have nothing to read: no passage and no tool result, not even an empty one. */
    boolean isEmpty() {
        return passages.isEmpty() && toolBlocks.isEmpty();
    }

    /** How many citable sources the model was given. */
    int size() {
        return passages.size() + records.size();
    }

    /**
     * The ledger's spelling of a reference written by the model ("[doc-2]" → "DOC-2",
     * "TEAM | Nadia | 29 points" → "TEAM"), if it exists.
     */
    Optional<String> resolve(String ref) {
        if (ref == null) {
            return Optional.empty();
        }
        // a model sometimes copies the whole data line ("TEAM | \"Nadia\" | ..."): the key is before the first |
        String key = ref.contains("|") ? ref.substring(0, ref.indexOf('|')) : ref;
        String normalized = key.strip().replaceAll("^[\\[(]+|[\\])]+$", "").strip().toUpperCase(Locale.ROOT);
        return passages.containsKey(normalized) || records.containsKey(normalized)
                ? Optional.of(normalized) : Optional.empty();
    }

    List<Citation> citations(Collection<String> refs) {
        List<Citation> citations = new ArrayList<>();
        for (String ref : refs) {
            LabeledPassage labeled = passages.get(ref);
            ProjectRecord record = records.get(ref);
            if (labeled != null) {
                KnowledgePassage p = labeled.passage();
                citations.add(new Citation(ref, "DOCUMENT", p.documentId(), p.filename(), p.pageFrom(), p.pageTo(),
                        null, null));
            } else if (record != null) {
                citations.add(new Citation(ref, record.kind(), null, null, null, null, record.label(),
                        record.taskId()));
            }
        }
        return citations;
    }
}
