package com.flowpilot.collaboration.internal.application;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.flowpilot.collaboration.internal.domain.ActivityEvent;
import com.flowpilot.collaboration.internal.persistence.ActivityEventRepository;
import com.flowpilot.identity.IdentityApi;
import com.flowpilot.identity.UserSummary;
import com.flowpilot.projects.ProjectEvents.MilestoneCompletedEvent;
import com.flowpilot.projects.ProjectEvents.ProjectMemberAddedEvent;
import com.flowpilot.projects.ProjectEvents.ProjectMemberRemovedEvent;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.shared.id.Ids;
import com.flowpilot.tasks.TaskEvents.TaskCreatedEvent;
import com.flowpilot.tasks.TaskEvents.TaskDeletedEvent;
import com.flowpilot.tasks.TaskEvents.TaskDependencyAddedEvent;
import com.flowpilot.tasks.TaskEvents.TaskStatusChangedEvent;
import com.flowpilot.tasks.TaskQueries;

/**
 * Builds the project activity feed: listens to {@code TaskEvents} and {@code ProjectEvents} after
 * their transaction has committed and stores one rendered {@link ActivityEvent} per event, so the
 * UI can show "who did what" on a project. The events are kept by the Spring Modulith
 * event-publication registry (outbox), so a crash inside this listener is retried and the row is
 * never lost.
 *
 * <p>AFTER_COMMIT handlers run outside the original transaction — Spring Framework 7 requires
 * {@link Propagation#REQUIRES_NEW} here (same pattern as ProjectMembershipService).
 */
@Service
public class ActivityService {

    static final String TASK_CREATED = "TASK_CREATED";
    static final String TASK_STATUS_CHANGED = "TASK_STATUS_CHANGED";
    static final String TASK_DELETED = "TASK_DELETED";
    static final String TASK_DEPENDENCY_ADDED = "TASK_DEPENDENCY_ADDED";
    static final String MEMBER_ADDED = "MEMBER_ADDED";
    static final String MEMBER_REMOVED = "MEMBER_REMOVED";
    static final String MILESTONE_COMPLETED = "MILESTONE_COMPLETED";

    private static final int MAX_PAGE_SIZE = 100;
    private static final int MAX_SUMMARY_LENGTH = 500;

    private final ActivityEventRepository rows;
    private final TaskQueries taskQueries;
    private final IdentityApi identity;
    private final Clock clock;

    public ActivityService(ActivityEventRepository rows, TaskQueries taskQueries, IdentityApi identity,
                           Clock clock) {
        this.rows = rows;
        this.taskQueries = taskQueries;
        this.identity = identity;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ feed

    @Transactional(readOnly = true)
    public List<ActivityView> feed(ProjectScope scope, java.time.Instant before, int limit) {
        int size = Math.min(Math.max(limit, 1), MAX_PAGE_SIZE);
        List<ActivityEvent> events = before == null
                ? rows.findByProjectIdAndOrgIdOrderByCreatedAtDesc(scope.projectId(), scope.orgId(),
                        PageRequest.of(0, size))
                : rows.findByProjectIdAndOrgIdAndCreatedAtBeforeOrderByCreatedAtDesc(scope.projectId(),
                        scope.orgId(), before, PageRequest.of(0, size));
        return withActorNames(events);
    }

    /** One batched identity lookup for the whole page — no N+1. */
    private List<ActivityView> withActorNames(List<ActivityEvent> events) {
        Set<UUID> actorIds = events.stream().map(ActivityEvent::getActorId)
                .filter(Objects::nonNull).collect(Collectors.toSet());
        Map<UUID, UserSummary> actors = identity.findUsers(actorIds);
        return events.stream()
                .map(event -> new ActivityView(event, event.getActorId() == null ? null
                        : actors.containsKey(event.getActorId())
                                ? actors.get(event.getActorId()).displayName()
                                : "Unknown"))
                .toList();
    }

    // ------------------------------------------------------------------ task events

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onTaskCreated(TaskCreatedEvent event) {
        record(event.orgId(), event.projectId(), TASK_CREATED, event.reporterId(), event.taskId(),
                taskSummary(event.orgId(), event.projectId(), event.taskId())
                        .map(t -> "created task " + t.key() + " (" + t.title() + ")")
                        .orElse("created task #" + event.number()));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onTaskStatusChanged(TaskStatusChangedEvent event) {
        record(event.orgId(), event.projectId(), TASK_STATUS_CHANGED, event.changedBy(), event.taskId(),
                taskSummary(event.orgId(), event.projectId(), event.taskId())
                        .map(t -> "moved " + t.key() + " from " + event.oldStatus() + " to " + event.newStatus())
                        .orElse("moved a task from " + event.oldStatus() + " to " + event.newStatus()));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onTaskDeleted(TaskDeletedEvent event) {
        record(event.orgId(), event.projectId(), TASK_DELETED, event.deletedBy(), event.taskId(),
                taskSummary(event.orgId(), event.projectId(), event.taskId())
                        .map(t -> "deleted task " + t.key() + " (" + t.title() + ")")
                        .orElse("deleted a task"));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onTaskDependencyAdded(TaskDependencyAddedEvent event) {
        // both tasks belong to the same project (enforced by the tasks module)
        String dependent = taskKey(event.orgId(), event.projectId(), event.taskId());
        String blocker = taskKey(event.orgId(), event.projectId(), event.dependsOnTaskId());
        String summary = dependent != null && blocker != null
                ? "made " + dependent + " depend on " + blocker
                : "linked a task dependency";
        record(event.orgId(), event.projectId(), TASK_DEPENDENCY_ADDED, null, event.taskId(), summary);
    }

    // ------------------------------------------------------------------ project events

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onMemberAdded(ProjectMemberAddedEvent event) {
        record(event.orgId(), event.projectId(), MEMBER_ADDED, null, null,
                displayName(event.userId()) + " joined the project as " + event.role().name());
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onMemberRemoved(ProjectMemberRemovedEvent event) {
        String name = displayName(event.userId());
        String summary = event.userId().equals(event.removedBy())
                ? name + " left the project"
                : name + " was removed from the project";
        record(event.orgId(), event.projectId(), MEMBER_REMOVED, null, null, summary);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onMilestoneCompleted(MilestoneCompletedEvent event) {
        record(event.orgId(), event.projectId(), MILESTONE_COMPLETED, null, null,
                "completed milestone M-" + event.number());
    }

    // ------------------------------------------------------------------ helpers

    private void record(UUID orgId, UUID projectId, String type, UUID actorId, UUID taskId, String summary) {
        rows.save(new ActivityEvent(Ids.newId(), orgId, projectId, actorId, type, taskId,
                trim(summary), clock.instant()));
    }

    private Optional<TaskQueries.TaskSummary> taskSummary(UUID orgId, UUID projectId, UUID taskId) {
        try {
            return taskQueries.findTaskSummary(orgId, projectId, taskId);
        } catch (RuntimeException ex) {
            // the feed must never fail because a summary lookup did; the fallback summary is used
            return Optional.empty();
        }
    }

    private String taskKey(UUID orgId, UUID projectId, UUID taskId) {
        return taskSummary(orgId, projectId, taskId).map(TaskQueries.TaskSummary::key).orElse(null);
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
