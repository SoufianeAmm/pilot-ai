package com.flowpilot.notifications.internal.application;

import java.time.Clock;
import java.util.LinkedHashSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.flowpilot.collaboration.CollaborationEvents.CommentAddedEvent;
import com.flowpilot.identity.IdentityApi;
import com.flowpilot.identity.UserSummary;
import com.flowpilot.notifications.internal.domain.Notification;
import com.flowpilot.notifications.internal.persistence.NotificationRepository;
import com.flowpilot.organizations.MemberSummary;
import com.flowpilot.organizations.OrgRole;
import com.flowpilot.organizations.OrganizationDirectory;
import com.flowpilot.organizations.OrganizationEvents.MemberJoinedEvent;
import com.flowpilot.projects.ProjectAccess;
import com.flowpilot.shared.id.Ids;
import com.flowpilot.shared.web.ApiException;
import com.flowpilot.tasks.TaskEvents.TaskAssignedEvent;
import com.flowpilot.tasks.TaskQueries;

/**
 * In-app notifications (backlog G3): listens to domain events after their transaction has committed
 * and stores one {@link Notification} row per affected user, so the UI can show a bell with an
 * unread count.
 *
 * <ul>
 *   <li>{@code TaskAssignedEvent} — the assignee is told they own the task (never the person who
 *       assigned it, and never someone who is no longer a project member);</li>
 *   <li>{@code CommentAddedEvent} — the task's reporter and assignee hear about the comment, the
 *       author does not;</li>
 *   <li>{@code MemberJoinedEvent} — every organization owner hears about the new member.</li>
 * </ul>
 *
 * <p>The events are kept by the Spring Modulith event-publication registry (outbox), so a crash
 * inside this listener is retried and the notification is never lost. AFTER_COMMIT handlers run
 * outside the original transaction — Spring Framework 7 requires {@link Propagation#REQUIRES_NEW}
 * here (same pattern as the collaboration module's ActivityService).
 */
@Service
public class NotificationService {

    static final String TASK_ASSIGNED = "TASK_ASSIGNED";
    static final String TASK_COMMENT = "TASK_COMMENT";
    static final String MEMBER_JOINED = "MEMBER_JOINED";

    private static final int MAX_PAGE_SIZE = 100;
    private static final int MAX_SUMMARY_LENGTH = 500;

    private final NotificationRepository rows;
    private final TaskQueries taskQueries;
    private final IdentityApi identity;
    private final OrganizationDirectory organizations;
    private final ProjectAccess projectAccess;
    private final Clock clock;

    public NotificationService(NotificationRepository rows, TaskQueries taskQueries, IdentityApi identity,
                               OrganizationDirectory organizations, ProjectAccess projectAccess, Clock clock) {
        this.rows = rows;
        this.taskQueries = taskQueries;
        this.identity = identity;
        this.organizations = organizations;
        this.projectAccess = projectAccess;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ queries

    /** The recipient's own notifications, newest first, optionally only the unread ones. */
    @Transactional(readOnly = true)
    public Page<Notification> list(UUID recipientId, boolean unreadOnly, int page, int size) {
        int index = Math.max(page, 0);
        int pageSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        PageRequest request = PageRequest.of(index, pageSize);
        return unreadOnly
                ? rows.findByRecipientIdAndReadAtIsNullOrderByCreatedAtDesc(recipientId, request)
                : rows.findByRecipientIdOrderByCreatedAtDesc(recipientId, request);
    }

    @Transactional(readOnly = true)
    public long unreadCount(UUID recipientId) {
        return rows.countByRecipientIdAndReadAtIsNull(recipientId);
    }

    @Transactional
    public void markRead(UUID recipientId, UUID notificationId) {
        Notification notification = rows.findByIdAndRecipientId(notificationId, recipientId)
                .orElseThrow(() -> ApiException.notFound("Notification not found."));
        notification.markRead(clock.instant());
        rows.save(notification);
    }

    @Transactional
    public void markAllRead(UUID recipientId) {
        rows.markAllRead(recipientId, clock.instant());
    }

    // ------------------------------------------------------------------ task events

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onTaskAssigned(TaskAssignedEvent event) {
        if (event.assigneeId().equals(event.assignedBy())) {
            return; // assigning a task to yourself is not news
        }
        if (!isProjectMember(event.orgId(), event.projectId(), event.assigneeId())) {
            return; // a member removed from the project gets no further notifications
        }
        record(event.orgId(), event.assigneeId(), event.assignedBy(), TASK_ASSIGNED, event.projectId(),
                event.taskId(),
                taskSummary(event.orgId(), event.projectId(), event.taskId())
                        .map(task -> displayName(event.assignedBy()) + " assigned you " + task.key()
                                + " (" + task.title() + ")")
                        .orElse("You were assigned task #" + event.number()));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onCommentAdded(CommentAddedEvent event) {
        Optional<TaskQueries.TaskSummary> task = taskSummary(event.orgId(), event.projectId(), event.taskId());
        if (task.isEmpty()) {
            return;
        }
        Set<UUID> recipients = new LinkedHashSet<>();
        if (task.get().reporterId() != null) {
            recipients.add(task.get().reporterId());
        }
        if (task.get().assigneeId() != null) {
            recipients.add(task.get().assigneeId());
        }
        recipients.remove(event.authorId());
        String summary = displayName(event.authorId()) + " commented on " + task.get().key()
                + " (" + task.get().title() + ")";
        for (UUID recipient : recipients) {
            if (isProjectMember(event.orgId(), event.projectId(), recipient)) {
                record(event.orgId(), recipient, event.authorId(), TASK_COMMENT, event.projectId(),
                        event.taskId(), summary);
            }
        }
    }

    // ------------------------------------------------------------------ organization events

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onMemberJoined(MemberJoinedEvent event) {
        String summary = displayName(event.userId()) + " joined the organization as " + event.role().name();
        for (MemberSummary member : organizations.listMembers(event.orgId())) {
            if (member.role() == OrgRole.OWNER && !member.userId().equals(event.userId())) {
                record(event.orgId(), member.userId(), event.userId(), MEMBER_JOINED, null, null, summary);
            }
        }
    }

    // ------------------------------------------------------------------ helpers

    private void record(UUID orgId, UUID recipientId, UUID actorId, String type, UUID projectId, UUID taskId,
                        String summary) {
        rows.save(new Notification(Ids.newId(), orgId, recipientId, actorId, type, projectId, taskId,
                trim(summary), clock.instant()));
    }

    private boolean isProjectMember(UUID orgId, UUID projectId, UUID userId) {
        try {
            return projectAccess.findRole(orgId, projectId, userId).isPresent();
        } catch (RuntimeException ex) {
            // a notification must never be lost because a membership lookup failed; keep it
            return true;
        }
    }

    private Optional<TaskQueries.TaskSummary> taskSummary(UUID orgId, UUID projectId, UUID taskId) {
        try {
            return taskQueries.findTaskSummary(orgId, projectId, taskId);
        } catch (RuntimeException ex) {
            // the notification must never fail because a summary lookup did
            return Optional.empty();
        }
    }

    private String displayName(UUID userId) {
        return identity.findUser(userId).map(UserSummary::displayName).orElse("A member");
    }

    private static String trim(String summary) {
        return summary.length() <= MAX_SUMMARY_LENGTH
                ? summary
                : summary.substring(0, MAX_SUMMARY_LENGTH - 3) + "...";
    }
}
