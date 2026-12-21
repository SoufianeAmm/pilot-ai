package com.flowpilot.collaboration.internal.web;

import java.time.Instant;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import com.flowpilot.collaboration.internal.application.CommentView;
import com.flowpilot.collaboration.internal.domain.TaskComment;

/** Request/response bodies for the comment endpoints. Records: the API contract. */
final class CommentDtos {

    private CommentDtos() {
    }

    record AddCommentRequest(@NotBlank @Size(max = 5000) String body) {
    }

    record EditCommentRequest(@NotBlank @Size(max = 5000) String body, @NotNull Long version) {
    }

    record CommentResponse(UUID id, UUID taskId, UUID authorId, String authorName, String body,
                            Instant editedAt, Instant createdAt, Instant updatedAt, long version) {

        static CommentResponse from(CommentView view) {
            TaskComment c = view.comment();
            return new CommentResponse(c.getId(), c.getTaskId(), c.getAuthorId(), view.authorName(),
                    c.getBody(), c.getEditedAt(), c.getCreatedAt(), c.getUpdatedAt(), c.getVersion());
        }
    }
}
