package com.flowpilot.tasks.internal.application;

import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowpilot.projects.ProjectQueries;
import com.flowpilot.tasks.TaskQueries;
import com.flowpilot.tasks.internal.persistence.TaskRepository;

/**
 * Implements {@link TaskQueries}: project-scoped task existence checks and task summaries for other
 * modules (comments validate their task; the activity feed renders "{@code FP-42}" style keys).
 */
@Service
class TaskQueriesService implements TaskQueries {

    private final TaskRepository tasks;
    private final ProjectQueries projectQueries;

    TaskQueriesService(TaskRepository tasks, ProjectQueries projectQueries) {
        this.tasks = tasks;
        this.projectQueries = projectQueries;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean taskExists(UUID orgId, UUID projectId, UUID taskId) {
        return tasks.findByIdAndProjectIdAndOrgIdAndDeletedAtIsNull(taskId, projectId, orgId).isPresent();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<TaskSummary> findTaskSummary(UUID orgId, UUID projectId, UUID taskId) {
        // deliberately NOT filtered by deleted_at: the activity feed summarizes deleted tasks too
        return tasks.findByIdAndProjectIdAndOrgId(taskId, projectId, orgId)
                .map(task -> new TaskSummary(task.getId(), projectQueries.keyOf(orgId, projectId),
                        task.getNumber(), task.getTitle(), task.getReporterId(), task.getAssigneeId()));
    }
}
