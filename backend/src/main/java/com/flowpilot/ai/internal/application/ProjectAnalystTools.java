package com.flowpilot.ai.internal.application;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;

import com.flowpilot.ai.internal.gateway.ModelReply.ToolRequest;
import com.flowpilot.ai.internal.persistence.ConversationStore.ToolCall;
import com.flowpilot.collaboration.ActivityQueries;
import com.flowpilot.collaboration.ActivityQueries.RecentActivity;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.tasks.TaskQueries;
import com.flowpilot.tasks.TaskQueries.BlockedTask;
import com.flowpilot.tasks.TaskQueries.MemberWorkload;
import com.flowpilot.tasks.TaskQueries.MilestoneProgress;
import com.flowpilot.tasks.TaskQueries.OverdueTask;
import com.flowpilot.tasks.TaskQueries.ProjectOverview;

import tools.jackson.databind.json.JsonMapper;

/**
 * The read-only tools the model can call for one answer (docs/01-architecture.md section 7).
 *
 * <p>A new instance is made for every question, bound to the caller's {@link ProjectScope}: the
 * model can only narrow a query ({@code limit}), never choose the organization or the project,
 * because no such parameter exists. There are no write tools.
 *
 * <p>The model only asks for tools; {@link #execute} runs the ones it asked for (known names only,
 * each at most once, within a budget). Results are not handed back to the model in that call: each is
 * recorded in the {@link EvidenceLedger} and shown to the model afterwards, in the same untrusted
 * {@code <data>} blocks as document passages, for the structured answer.
 */
public final class ProjectAnalystTools {

    private static final Logger log = LoggerFactory.getLogger(ProjectAnalystTools.class);
    static final String RECORDED = "recorded";

    private final ProjectScope scope;
    private final TaskQueries tasks;
    private final ActivityQueries activity;
    private final LocalDate today;
    private final EvidenceLedger ledger;
    private final JsonMapper json;
    private final int maxCalls;
    private final int rowLimit;
    private final List<ToolCall> calls = new ArrayList<>();
    private final Set<String> called = new LinkedHashSet<>();

    ProjectAnalystTools(ProjectScope scope, TaskQueries tasks, ActivityQueries activity, LocalDate today,
                        EvidenceLedger ledger, JsonMapper json, int maxCalls, int rowLimit) {
        this.scope = scope;
        this.tasks = tasks;
        this.activity = activity;
        this.today = today;
        this.ledger = ledger;
        this.json = json;
        this.maxCalls = maxCalls;
        this.rowLimit = rowLimit;
    }

    /** The tool definitions and callbacks to send with the tool-selection call. */
    List<ToolCallback> callbacks() {
        return List.of(MethodToolCallbackProvider.builder().toolObjects(this).build().getToolCallbacks());
    }

    /**
     * Runs the tools the model asked for. Unknown names and arguments that are not valid JSON are
     * skipped; a tool that fails (for example a permission revoked meanwhile) is skipped too, so the
     * analyst still answers from what it has.
     */
    void execute(List<ToolRequest> requests) {
        List<ToolCallback> callbacks = callbacks();
        for (ToolRequest request : requests) {
            callbacks.stream()
                    .filter(tool -> tool.getToolDefinition().name().equals(request.name()))
                    .findFirst()
                    .ifPresentOrElse(tool -> {
                        try {
                            String arguments = request.arguments() == null || request.arguments().isBlank()
                                    ? "{}" : request.arguments();
                            tool.call(arguments);
                        } catch (RuntimeException e) {
                            log.info("AI tool {} skipped: {}", request.name(), e.getClass().getSimpleName());
                        }
                    }, () -> log.info("AI asked for an unknown tool; ignored"));
        }
    }

    /** The tools that actually ran, for ai_tool_invocation. */
    List<ToolCall> calls() {
        return List.copyOf(calls);
    }

    @Tool(name = "getOverdueTasks", description = """
            Open tasks of this project whose due date has passed, with assignee, priority and days overdue.
            Use for questions about delays, deadlines, risks or what is late.""")
    public String getOverdueTasks(@ToolParam(required = false, description = "maximum number of tasks") Integer limit) {
        int max = limit(limit);
        return run("getOverdueTasks", Map.of("limit", max), () -> {
            List<OverdueTask> rows = tasks.findOverdue(scope, today, max);
            List<String> lines = new ArrayList<>();
            for (OverdueTask t : rows) {
                ledger.addRecord(t.key(), "TASK", t.title(), t.id());
                lines.add(t.key() + " | " + text(t.title()) + " | status " + t.status() + " | priority " + t.priority()
                        + " | due " + t.dueDate() + " (" + t.daysOverdue() + " days overdue) | assignee "
                        + person(t.assigneeName()) + points(t.estimatePoints()));
            }
            return lines.isEmpty() ? List.of("No open task of this project is overdue.") : lines;
        });
    }

    @Tool(name = "getBlockedTasks", description = """
            Open tasks of this project that cannot progress because they depend on unfinished tasks, with
            the keys of the tasks blocking them. Use for questions about blockers, dependencies or risks.""")
    public String getBlockedTasks(@ToolParam(required = false, description = "maximum number of tasks") Integer limit) {
        int max = limit(limit);
        return run("getBlockedTasks", Map.of("limit", max), () -> {
            List<BlockedTask> rows = tasks.findBlocked(scope, max);
            List<String> lines = new ArrayList<>();
            for (BlockedTask t : rows) {
                ledger.addRecord(t.key(), "TASK", t.title(), t.id());
                t.blockedByKeys().forEach(blocker -> ledger.addRecord(blocker, "TASK", null));
                lines.add(t.key() + " | " + text(t.title()) + " | status " + t.status() + " | priority " + t.priority()
                        + " | due " + (t.dueDate() == null ? "not set" : t.dueDate()) + " | assignee "
                        + person(t.assigneeName()) + " | blocked by " + String.join(", ", t.blockedByKeys()));
            }
            return lines.isEmpty() ? List.of("No open task of this project is blocked.") : lines;
        });
    }

    @Tool(name = "getMilestoneStatus", description = """
            Open milestones of this project with their due date and how many of their tasks are done.
            Use for questions about milestones, releases, progress or schedule risks.""")
    public String getMilestoneStatus() {
        return run("getMilestoneStatus", Map.of("limit", rowLimit), () -> {
            List<MilestoneProgress> rows = tasks.milestoneStatus(scope, today, rowLimit);
            List<String> lines = new ArrayList<>();
            for (MilestoneProgress m : rows) {
                ledger.addRecord(m.key(), "MILESTONE", m.name());
                lines.add(m.key() + " | " + text(m.name()) + " | due "
                        + (m.dueDate() == null ? "not set" : m.dueDate() + (m.overdue() ? " (overdue)" : ""))
                        + " | " + m.doneTasks() + " of " + m.totalTasks() + " tasks done, " + m.openTasks() + " open");
            }
            return lines.isEmpty() ? List.of("This project has no open milestone.") : lines;
        });
    }

    @Tool(name = "getTeamWorkload", description = """
            Open tasks and estimate points per person in this project, compared with their weekly capacity.
            Use for questions about workload, who is overloaded, or who has time.""")
    public String getTeamWorkload() {
        return run("getTeamWorkload", Map.of(), () -> {
            List<MemberWorkload> rows = tasks.workload(scope, today);
            ledger.addRecord("TEAM", "TEAM", "Team workload");
            List<String> lines = new ArrayList<>();
            for (MemberWorkload w : rows) {
                String who = w.userId() == null ? "Unassigned tasks" : person(w.displayName());
                String capacity = w.weeklyCapacityPoints() == null ? "capacity not set"
                        : "weekly capacity " + w.weeklyCapacityPoints() + " points"
                        + (w.overloaded() ? " (OVERLOADED)" : "");
                lines.add("TEAM | " + who + " | " + w.openTasks() + " open tasks, " + w.openPoints() + " points, "
                        + w.overdueTasks() + " overdue" + (w.userId() == null ? "" : " | " + capacity));
            }
            return lines.isEmpty() ? List.of("TEAM | No open task in this project.") : lines;
        });
    }

    @Tool(name = "getProjectOverview", description = """
            This project's name, status, start and target dates, and its task counts (to do, in progress,
            in review, done, overdue, blocked) and open milestones. Use for general questions about the
            project, its progress, its deadline or how it is going.""")
    public String getProjectOverview() {
        return run("getProjectOverview", Map.of(), () -> {
            ProjectOverview p = tasks.overview(scope, today);
            ledger.addRecord("PROJECT", "PROJECT", "Project overview");
            List<String> lines = new ArrayList<>();
            lines.add("PROJECT | " + p.key() + " " + text(p.name()) + " | status " + p.status() + " | start "
                    + (p.startDate() == null ? "not set" : p.startDate()) + " | target date "
                    + (p.targetDate() == null ? "not set" : p.targetDate()
                    + (p.targetDate().isBefore(today) ? " (passed)" : "")));
            lines.add("PROJECT | tasks: " + p.todoTasks() + " to do, " + p.inProgressTasks() + " in progress, "
                    + p.inReviewTasks() + " in review, " + p.doneTasks() + " done, " + p.cancelledTasks()
                    + " cancelled | " + p.openPoints() + " open points | " + p.overdueTasks() + " overdue, "
                    + p.blockedTasks() + " blocked | " + p.openMilestones() + " open milestones");
            if (p.description() != null && !p.description().isBlank()) {
                lines.add("PROJECT | description: " + text(p.description()));
            }
            return lines;
        });
    }

    @Tool(name = "getRecentProjectActivity", description = """
            What happened recently in this project: tasks created, moved, completed or deleted, milestones
            completed, members added or removed, newest first. Use for questions about recent changes,
            what the team did, or progress this week.""")
    public String getRecentProjectActivity(
            @ToolParam(required = false, description = "how many days back, 1 to 30 (default 7)") Integer days,
            @ToolParam(required = false, description = "maximum number of events") Integer limit) {
        int back = days == null || days < 1 ? 7 : Math.min(days, 30);
        int max = limit(limit);
        return run("getRecentProjectActivity", Map.of("days", back, "limit", max), () -> {
            List<RecentActivity> rows = activity.recent(scope,
                    today.minusDays(back).atStartOfDay(ZoneOffset.UTC).toInstant(), max);
            ledger.addRecord("ACTIVITY", "ACTIVITY", "Recent activity");
            List<String> lines = new ArrayList<>();
            for (RecentActivity a : rows) {
                lines.add("ACTIVITY | " + a.createdAt().atZone(ZoneOffset.UTC).toLocalDate() + " | " + a.type()
                        + " | " + text(a.summary()));
            }
            return lines.isEmpty() ? List.of("ACTIVITY | Nothing happened in this project in the last " + back
                    + " days.") : lines;
        });
    }

    /**
     * Runs a tool once per answer, within the call budget, and records what it returned. A repeated or
     * over-budget call is ignored: the model gets the same short reply and nothing is queried.
     */
    private String run(String tool, Map<String, Object> arguments, Supplier<List<String>> query) {
        if (called.contains(tool) || calls.size() >= maxCalls) {
            return RECORDED;
        }
        called.add(tool);
        long start = System.nanoTime();
        int before = ledger.size();
        List<String> lines = query.get();
        List<String> block = new ArrayList<>();
        block.add("Today is " + today + ".");
        block.addAll(lines);
        ledger.addToolBlock(tool, block);
        List<String> refs = lines.stream()
                .map(line -> line.substring(0, Math.max(0, line.indexOf(" | "))))
                .filter(ref -> !ref.isBlank())
                .distinct()
                .toList();
        Map<String, Object> returned = new LinkedHashMap<>();
        returned.put("rows", lines.size());
        returned.put("refs", refs);
        returned.put("newSources", ledger.size() - before);
        int durationMs = (int) ((System.nanoTime() - start) / 1_000_000);
        calls.add(new ToolCall(tool, json.writeValueAsString(arguments), json.writeValueAsString(List.of(returned)),
                durationMs));
        return RECORDED;
    }

    private int limit(Integer requested) {
        return requested == null || requested < 1 ? rowLimit : Math.min(requested, rowLimit);
    }

    /** Titles and names are typed by users: one line each, and no way to close a data block. */
    private static String text(String value) {
        return value == null ? "" : "\"" + PromptBuilder.neutralize(value.replaceAll("\\s+", " ").strip())
                .replace("\"", "'") + "\"";
    }

    private static String person(String name) {
        return name == null ? "nobody" : text(name);
    }

    private static String points(Integer estimate) {
        return estimate == null ? "" : " | " + estimate + " points";
    }
}
