package com.flowpilot.collaboration.internal.application;

import java.time.Clock;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowpilot.audit.AuditActions;
import com.flowpilot.audit.AuditEvent;
import com.flowpilot.audit.AuditTrail;
import com.flowpilot.collaboration.CollaborationEvents.CommentAddedEvent;
import com.flowpilot.collaboration.internal.domain.TaskComment;
import com.flowpilot.collaboration.internal.persistence.TaskCommentRepository;
import com.flowpilot.identity.IdentityApi;
import com.flowpilot.identity.UserSummary;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.shared.id.Ids;
import com.flowpilot.shared.web.ApiException;
import com.flowpilot.tasks.TaskQueries;

/**
 * Comment add/list/edit/delete on tasks.
 *
 * <p>Security: the task is validated to exist in the URL's project ({@link TaskQueries#taskExists},
 * project-scoped), so a comment intended for a task of another project in the same organization
 * cannot be attached through this project's URL. The single-comment lookup is additionally scoped
 * by taskId. Writing requires {@code COMMENT_WRITE} (manager-only, checked in the controller); edit
 * and delete are author-only.
 */
@Service
public class CommentService {

    private final TaskCommentRepository comments;
    private final TaskQueries taskQueries;
    private final IdentityApi identity;
    private final AuditTrail audit;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    public CommentService(TaskCommentRepository comments, TaskQueries taskQueries, IdentityApi identity,
                          AuditTrail audit, ApplicationEventPublisher events, Clock clock) {
        this.comments = comments;
        this.taskQueries = taskQueries;
        this.identity = identity;
        this.audit = audit;
        this.events = events;
        this.clock = clock;
    }

    @Transactional
    public CommentView add(ProjectScope scope, UUID taskId, String body) {
        requireTask(scope, taskId);
        TaskComment comment = new TaskComment(Ids.newId(), scope.orgId(), taskId, scope.userId(), body,
                clock.instant());
        comments.saveAndFlush(comment);
        events.publishEvent(new CommentAddedEvent(scope.orgId(), scope.projectId(), taskId, comment.getId(),
                scope.userId()));
        audit.record(AuditEvent.success(AuditActions.COMMENT_ADDED, scope.orgId(), scope.userId())
                .withTarget("comment", comment.getId()));
        return viewOf(comment);
    }

    @Transactional(readOnly = true)
    public List<CommentView> list(ProjectScope scope, UUID taskId) {
        requireTask(scope, taskId);
        return comments.findAllByTaskIdAndOrgIdAndDeletedAtIsNullOrderByCreatedAtAsc(taskId, scope.orgId())
                .stream().map(this::viewOf).toList();
    }

    @Transactional
    public CommentView edit(ProjectScope scope, UUID taskId, UUID commentId, String newBody,
                            long expectedVersion) {
        requireTask(scope, taskId);
        TaskComment comment = load(scope, taskId, commentId);
        requireAuthor(comment, scope);
        if (!Objects.equals(comment.getVersion(), expectedVersion)) {
            throw ApiException.conflict("The comment was changed by someone else. Reload and try again.");
        }
        comment.edit(newBody, clock.instant());
        comments.flush();
        audit.record(AuditEvent.success(AuditActions.COMMENT_EDITED, scope.orgId(), scope.userId())
                .withTarget("comment", commentId));
        return viewOf(comment);
    }

    @Transactional
    public void delete(ProjectScope scope, UUID taskId, UUID commentId) {
        requireTask(scope, taskId);
        TaskComment comment = load(scope, taskId, commentId);
        requireAuthor(comment, scope);
        comment.softDelete(clock.instant());
        comments.flush();
        audit.record(AuditEvent.success(AuditActions.COMMENT_DELETED, scope.orgId(), scope.userId())
                .withTarget("comment", commentId));
    }

    /** The task must exist in the URL's project — blocks cross-project comment attachment. */
    private void requireTask(ProjectScope scope, UUID taskId) {
        if (!taskQueries.taskExists(scope.orgId(), scope.projectId(), taskId)) {
            throw ApiException.notFound("Task not found.");
        }
    }

    private TaskComment load(ProjectScope scope, UUID taskId, UUID commentId) {
        return comments.findByIdAndTaskIdAndOrgIdAndDeletedAtIsNull(commentId, taskId, scope.orgId())
                .orElseThrow(() -> ApiException.notFound("Comment not found."));
    }

    private void requireAuthor(TaskComment comment, ProjectScope scope) {
        if (!comment.getAuthorId().equals(scope.userId())) {
            throw ApiException.forbidden("You can only edit or delete your own comments.");
        }
    }

    private CommentView viewOf(TaskComment comment) {
        String authorName = identity.findUser(comment.getAuthorId())
                .map(UserSummary::displayName)
                .orElse("Unknown");
        return new CommentView(comment, authorName);
    }
}
