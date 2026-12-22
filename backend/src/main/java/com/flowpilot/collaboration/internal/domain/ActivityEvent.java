package com.flowpilot.collaboration.internal.domain;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One row of the project activity feed — a write-once projection of a {@code TaskEvents} or
 * {@code ProjectEvents} occurrence (see {@code ActivityService}). Immutable: rows are never
 * updated, only listed newest-first. The {@code type} is constrained by the database
 * ({@code ck_activity_type} in V29).
 */
@Entity
@Table(name = "activity_event")
public class ActivityEvent {

    @Id
    private UUID id;

    @Column(name = "org_id", nullable = false)
    private UUID orgId;

    @Column(name = "project_id", nullable = false)
    private UUID projectId;

    @Column(name = "actor_id")
    private UUID actorId;

    @Column(nullable = false)
    private String type;

    @Column(name = "task_id")
    private UUID taskId;

    @Column(nullable = false)
    private String summary;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected ActivityEvent() {
    }

    public ActivityEvent(UUID id, UUID orgId, UUID projectId, UUID actorId, String type, UUID taskId,
                         String summary, Instant createdAt) {
        this.id = id;
        this.orgId = orgId;
        this.projectId = projectId;
        this.actorId = actorId;
        this.type = type;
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

    public UUID getProjectId() {
        return projectId;
    }

    public UUID getActorId() {
        return actorId;
    }

    public String getType() {
        return type;
    }

    public UUID getTaskId() {
        return taskId;
    }

    public String getSummary() {
        return summary;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof ActivityEvent that)) {
            return false;
        }
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
