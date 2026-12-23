package com.flowpilot.tasks;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.flowpilot.projects.ProjectScope;

/**
 * Read-side operations on tasks, for other modules (notably {@code collaboration}, which validates
 * that a comment's task exists in the URL's project before attaching it, and renders activity
 * summaries with the human task key), and the read-only project data the AI analyst's tools use
 * ({@code ai}: overdue and blocked tasks, milestone progress, team workload).
 *
 * <p>The project-data methods take a {@link ProjectScope}: the organization and project come from
 * it, never from the caller's arguments, and each method re-checks PROJECT_READ. Limits are capped.
 */
public interface TaskQueries {

    /**
     * @return whether the task exists in the given project (and organization) and is not deleted.
     *         Project-scoped: prevents a comment intended for a task of another project in the same
     *         organization from being attached through this project's URL.
     */
    boolean taskExists(UUID orgId, UUID projectId, UUID taskId);

    /**
     * The identifying bits of a task (human key, title, reporter, assignee), whether or not it is
     * soft-deleted — the activity feed renders summaries of past events, including deletions, and
     * the notifications module addresses the reporter and assignee of a commented task. The
     * reporter is always set; {@code assigneeId} is null for unassigned tasks.
     */
    Optional<TaskSummary> findTaskSummary(UUID orgId, UUID projectId, UUID taskId);

    /** The human-facing identity of a task: the "{@code <project.key>-<number>}" key plus its title. */
    record TaskSummary(UUID taskId, String projectKey, int number, String title,
                       UUID reporterId, UUID assigneeId) {

        /** "FP-42" style key. */
        public String key() {
            return projectKey + "-" + number;
        }
    }

    /** The most rows any project-data method returns, whatever limit is asked for. */
    int MAX_ROWS = 50;

    /** Open tasks (not DONE or CANCELLED) whose due date is before {@code today}, most overdue first. */
    List<OverdueTask> findOverdue(ProjectScope scope, LocalDate today, int limit);

    /** Open tasks that depend on at least one task that is not finished yet, with those blockers. */
    List<BlockedTask> findBlocked(ProjectScope scope, int limit);

    /** Open milestones with their due date and how many of their tasks are finished, soonest first. */
    List<MilestoneProgress> milestoneStatus(ProjectScope scope, LocalDate today, int limit);

    /**
     * Open work per assignee, including assignees without a project member row (organization owners
     * and admins). Tasks nobody is assigned to come back as one row with a null user.
     */
    List<MemberWorkload> workload(ProjectScope scope, LocalDate today);

    /**
     * The project's header (name, status, dates) and task counts, for "how is the project doing?".
     * Description is cut to 400 characters.
     */
    ProjectOverview overview(ProjectScope scope, LocalDate today);

    record OverdueTask(String key, String title, String status, String priority, LocalDate dueDate,
                       int daysOverdue, String assigneeName, Integer estimatePoints, UUID id) {
    }

    record BlockedTask(String key, String title, String status, String priority, LocalDate dueDate,
                       String assigneeName, List<String> blockedByKeys, UUID id) {
    }

    /** "M-3" style key, the milestone's number in its project. */
    record MilestoneProgress(String key, String name, LocalDate dueDate, boolean overdue, int totalTasks,
                             int doneTasks, int openTasks) {
    }

    /**
     * @param weeklyCapacityPoints null when unknown: no member row, or a capacity of 0 (never set)
     * @param overloaded           open points above a known capacity; false when the capacity is unknown
     */
    record MemberWorkload(UUID userId, String displayName, Integer weeklyCapacityPoints, int openTasks,
                          int openPoints, int overdueTasks, boolean overloaded) {
    }

    record ProjectOverview(String key, String name, String description, String status, LocalDate startDate,
                           LocalDate targetDate, int todoTasks, int inProgressTasks, int inReviewTasks,
                           int doneTasks, int cancelledTasks, int openPoints, int overdueTasks, int blockedTasks,
                           int openMilestones) {
    }
}
