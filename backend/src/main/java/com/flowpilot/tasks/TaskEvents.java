package com.flowpilot.tasks;

import java.util.UUID;

/**
 * Events published by the tasks module, listened to with {@code @EventListener} or
 * {@code @TransactionalEventListener}. Published within the transaction via Spring's
 * {@code ApplicationEventPublisher}.
 *
 * <p>Listeners: {@code collaboration} turns them into activity-feed entries; {@code notifications}
 * reacts to assignments; {@code analytics} may snapshot on status changes.
 */
public final class TaskEvents {

    private TaskEvents() {
    }

    public record TaskCreatedEvent(UUID orgId, UUID projectId, UUID taskId, int number, UUID reporterId) {
    }

    /**
     * A task got a new assignee — either at creation or through an update that changes the assignee.
     * Never published when the assignee is cleared or stays the same. Listeners: {@code
     * notifications} tells the assignee they own the task now.
     */
    public record TaskAssignedEvent(UUID orgId, UUID projectId, UUID taskId, int number,
                                    UUID assigneeId, UUID assignedBy) {
    }

    public record TaskStatusChangedEvent(UUID orgId, UUID projectId, UUID taskId,
                                          String oldStatus, String newStatus, UUID changedBy) {
    }

    public record TaskDeletedEvent(UUID orgId, UUID projectId, UUID taskId, UUID deletedBy) {
    }

    public record TaskDependencyAddedEvent(UUID orgId, UUID projectId, UUID taskId, UUID dependsOnTaskId) {
    }
}
