package com.flowpilot.collaboration;

import java.util.UUID;

/**
 * Events published by the collaboration module (listen with {@code @EventListener} or
 * {@code @TransactionalEventListener}). Published within the transaction via Spring's
 * {@code ApplicationEventPublisher} and kept by the Spring Modulith event-publication registry
 * (outbox), so a crash after commit does not lose them.
 *
 * <p>Listeners: {@code notifications} tells the reporter and the assignee that someone commented
 * on their task.
 */
public final class CollaborationEvents {

    private CollaborationEvents() {
    }

    public record CommentAddedEvent(UUID orgId, UUID projectId, UUID taskId, UUID commentId, UUID authorId) {
    }
}
