package com.flowpilot.notifications.internal.domain;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One in-app notification for one recipient — written once by {@code NotificationService} when a
 * domain event concerns this user (a task they were assigned, a comment on their task, a member
 * who joined their organization). Rows are only ever updated to set {@code read_at}; summaries are
 * rendered at write time and keep the human task key ("FP-3"). The {@code type} is constrained by
 * the database ({@code ck_notification_type} in V30).
 */
@Entity
@Table(name = "notification")
public class Notification {

    @Id
    private UUID id;

    @Column(name = "org_id", nullable = false)
    private UUID orgId;

    @Column(name = "recipient_id", nullable = false)
    private UUID recipientId;

    @Column(name = "actor_id")
    private UUID actorId;

    @Column(nullable = false)
    private String type;

    @Column(name = "project_id")
    private UUID projectId;

    @Column(name = "task_id")
    private UUID taskId;

    @Column(nullable = false)
    private String summary;

    @Column(name = "read_at")
    private Instant readAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected Notification() {
    }

    public Notification(UUID id, UUID orgId, UUID recipientId, UUID actorId, String type, UUID projectId,
                        UUID taskId, String summary, Instant createdAt) {
        this.id = id;
        this.orgId = orgId;
        this.recipientId = recipientId;
        this.actorId = actorId;
        this.type = type;
        this.projectId = projectId;
        this.taskId = taskId;
        this.summary = summary;
        this.createdAt = createdAt;
    }

    public UUID getId() {
        return id;
    }

    public UUID getOrgId() {
        return orgId;
    }

    public UUID getRecipientId() {
        return recipientId;
    }

    public UUID getActorId() {
        return actorId;
    }

    public String getType() {
        return type;
    }

    public UUID getProjectId() {
        return projectId;
    }

    public UUID getTaskId() {
        return taskId;
    }

    public String getSummary() {
        return summary;
    }

    public Instant getReadAt() {
        return readAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public boolean isUnread() {
        return readAt == null;
    }

    /** Idempotent: reading an already-read notification does not move the read timestamp. */
    public void markRead(Instant at) {
        if (readAt == null) {
            readAt = at;
        }
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof Notification that)) {
            return false;
        }
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
