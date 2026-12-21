package com.flowpilot.collaboration.internal.application;

import com.flowpilot.collaboration.internal.domain.TaskComment;

/**
 * A comment paired with the author's display name (resolved via {@code IdentityApi}) for the
 * response.
 */
public record CommentView(TaskComment comment, String authorName) {
}
