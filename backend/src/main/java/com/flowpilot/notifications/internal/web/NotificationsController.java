package com.flowpilot.notifications.internal.web;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.flowpilot.notifications.internal.application.NotificationService;
import com.flowpilot.notifications.internal.domain.Notification;
import com.flowpilot.shared.security.AuthenticatedUser;
import com.flowpilot.shared.web.PageResponse;

/**
 * In-app notification endpoints. They are user-scoped, not organization-scoped: the bell shows
 * everything addressed to the logged-in user across all their organizations. Tenant safety comes
 * from the data: every row is written for one recipient only, and every lookup filters by
 * {@code recipient_id} equal to the authenticated user, so a user cannot read or mark another
 * user's notifications (they simply do not exist for them — 404).
 */
@RestController
@RequestMapping("/api/v1/notifications")
class NotificationsController {

    record NotificationResponse(UUID id, String type, UUID orgId, UUID projectId, UUID taskId, UUID actorId,
                                String summary, Instant readAt, Instant createdAt) {

        static NotificationResponse from(Notification notification) {
            return new NotificationResponse(notification.getId(), notification.getType(), notification.getOrgId(),
                    notification.getProjectId(), notification.getTaskId(), notification.getActorId(),
                    notification.getSummary(), notification.getReadAt(), notification.getCreatedAt());
        }
    }

    record UnreadCountResponse(long count) {
    }

    private final NotificationService notifications;

    NotificationsController(NotificationService notifications) {
        this.notifications = notifications;
    }

    @GetMapping
    PageResponse<NotificationResponse> list(@AuthenticationPrincipal AuthenticatedUser user,
                                            @RequestParam(defaultValue = "0") int page,
                                            @RequestParam(defaultValue = "20") int size,
                                            @RequestParam(defaultValue = "false") boolean unreadOnly) {
        Page<Notification> result = notifications.list(user.userId(), unreadOnly, page, size);
        return PageResponse.of(result, NotificationResponse::from);
    }

    @GetMapping("/unread-count")
    UnreadCountResponse unreadCount(@AuthenticationPrincipal AuthenticatedUser user) {
        return new UnreadCountResponse(notifications.unreadCount(user.userId()));
    }

    @PostMapping("/{id}/read")
    ResponseEntity<Void> markRead(@AuthenticationPrincipal AuthenticatedUser user, @PathVariable UUID id) {
        notifications.markRead(user.userId(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/read-all")
    ResponseEntity<Void> markAllRead(@AuthenticationPrincipal AuthenticatedUser user) {
        notifications.markAllRead(user.userId());
        return ResponseEntity.noContent().build();
    }
}
