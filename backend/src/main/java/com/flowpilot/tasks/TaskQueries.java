package com.flowpilot.tasks;

import java.util.Optional;
import java.util.UUID;

/**
 * Read-side operations on tasks, for other modules (notably {@code collaboration}, which validates
 * that a comment's task exists in the URL's project before attaching it, and renders activity
 * summaries with the human task key).
 */
public interface TaskQueries {

    /**
     * @return whether the task exists in the given project (and organization) and is not deleted.
     *         Project-scoped: prevents a comment intended for a task of another project in the same
     *         organization from being attached through this project's URL.
     */
    boolean taskExists(UUID orgId, UUID projectId, UUID taskId);

    /**
     * The identifying bits of a task (human key, title), whether or not it is soft-deleted — the
     * activity feed renders summaries of past events, including deletions.
     */
    Optional<TaskSummary> findTaskSummary(UUID orgId, UUID projectId, UUID taskId);

    /** The human-facing identity of a task: the "{@code <project.key>-<number>}" key plus its title. */
    record TaskSummary(UUID taskId, String projectKey, int number, String title) {

        /** "FP-42" style key. */
        public String key() {
            return projectKey + "-" + number;
        }
    }
}
