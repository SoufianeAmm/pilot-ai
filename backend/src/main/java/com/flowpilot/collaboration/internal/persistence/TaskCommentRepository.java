package com.flowpilot.collaboration.internal.persistence;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

import com.flowpilot.collaboration.internal.domain.TaskComment;

/**
 * Comment data access. The single-comment lookup is scoped by {@code taskId} (which the service
 * validates against the URL's project via {@code TaskQueries#taskExists}) and {@code orgId}.
 */
public interface TaskCommentRepository extends JpaRepository<TaskComment, UUID> {

    /** The comment must belong to the given task — prevents cross-task/cross-project access. */
    Optional<TaskComment> findByIdAndTaskIdAndOrgIdAndDeletedAtIsNull(UUID id, UUID taskId, UUID orgId);

    List<TaskComment> findAllByTaskIdAndOrgIdAndDeletedAtIsNullOrderByCreatedAtAsc(UUID taskId, UUID orgId);
}
