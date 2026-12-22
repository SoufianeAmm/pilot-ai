package com.flowpilot.collaboration.internal.web;

import java.net.URI;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.flowpilot.collaboration.internal.application.CommentService;
import com.flowpilot.collaboration.internal.web.CommentDtos.AddCommentRequest;
import com.flowpilot.collaboration.internal.web.CommentDtos.CommentResponse;
import com.flowpilot.collaboration.internal.web.CommentDtos.EditCommentRequest;
import com.flowpilot.projects.ProjectAccess;
import com.flowpilot.projects.ProjectPermission;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.shared.security.AuthenticatedUser;

/**
 * Comment endpoints on tasks. Reading requires project membership; writing (add/edit/delete)
 * requires {@code COMMENT_WRITE} (manager-only). Edit and delete are author-only
 * (service-enforced), matching the ownership-rule convention of the projects module.
 */
@RestController
@RequestMapping("/api/v1/orgs/{orgId}/projects/{projectId}/tasks/{taskId}/comments")
class CommentController {

    private final CommentService commentService;
    private final ProjectAccess projectAccess;

    CommentController(CommentService commentService, ProjectAccess projectAccess) {
        this.commentService = commentService;
        this.projectAccess = projectAccess;
    }

    @GetMapping
    List<CommentResponse> list(@PathVariable UUID orgId, @PathVariable UUID projectId,
                               @PathVariable UUID taskId,
                               @AuthenticationPrincipal AuthenticatedUser user) {
        ProjectScope scope = projectAccess.requireMembership(orgId, projectId, user.userId());
        return commentService.list(scope, taskId).stream().map(CommentResponse::from).toList();
    }

    @PostMapping
    ResponseEntity<CommentResponse> add(@PathVariable UUID orgId, @PathVariable UUID projectId,
                                        @PathVariable UUID taskId,
                                        @Valid @RequestBody AddCommentRequest request,
                                        @AuthenticationPrincipal AuthenticatedUser user) {
        ProjectScope scope = projectAccess.requirePermission(orgId, projectId, user.userId(),
                ProjectPermission.COMMENT_WRITE);
        var view = commentService.add(scope, taskId, request.body());
        return ResponseEntity.created(URI.create("/api/v1/orgs/" + orgId + "/projects/" + projectId
                + "/tasks/" + taskId + "/comments/" + view.comment().getId()))
                .body(CommentResponse.from(view));
    }

    @PatchMapping("/{commentId}")
    CommentResponse edit(@PathVariable UUID orgId, @PathVariable UUID projectId,
                         @PathVariable UUID taskId, @PathVariable UUID commentId,
                         @Valid @RequestBody EditCommentRequest request,
                         @AuthenticationPrincipal AuthenticatedUser user) {
        ProjectScope scope = projectAccess.requirePermission(orgId, projectId, user.userId(),
                ProjectPermission.COMMENT_WRITE);
        return CommentResponse.from(commentService.edit(scope, taskId, commentId, request.body(),
                request.version()));
    }

    @DeleteMapping("/{commentId}")
    ResponseEntity<Void> delete(@PathVariable UUID orgId, @PathVariable UUID projectId,
                                @PathVariable UUID taskId, @PathVariable UUID commentId,
                                @AuthenticationPrincipal AuthenticatedUser user) {
        ProjectScope scope = projectAccess.requirePermission(orgId, projectId, user.userId(),
                ProjectPermission.COMMENT_WRITE);
        commentService.delete(scope, taskId, commentId);
        return ResponseEntity.noContent().build();
    }
}
