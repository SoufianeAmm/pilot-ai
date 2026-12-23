package com.flowpilot.tasks.internal.application;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowpilot.projects.ProjectPermission;
import com.flowpilot.projects.ProjectQueries;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.tasks.TaskQueries;
import com.flowpilot.tasks.internal.persistence.TaskRepository;

/**
 * Implements {@link TaskQueries}: project-scoped task existence checks and task summaries for other
 * modules (comments validate their task; the activity feed renders "{@code FP-42}" style keys; the
 * notifications module addresses the reporter and assignee of a commented task), and the read-only
 * project data behind the AI analyst's tools (plain SQL, read-only transactions).
 */
@Service
class TaskQueriesService implements TaskQueries {

    private final TaskRepository tasks;
    private final ProjectQueries projectQueries;
    private final JdbcClient jdbc;

    TaskQueriesService(TaskRepository tasks, ProjectQueries projectQueries, JdbcClient jdbc) {
        this.tasks = tasks;
        this.projectQueries = projectQueries;
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean taskExists(UUID orgId, UUID projectId, UUID taskId) {
        return tasks.findByIdAndProjectIdAndOrgIdAndDeletedAtIsNull(taskId, projectId, orgId).isPresent();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<TaskSummary> findTaskSummary(UUID orgId, UUID projectId, UUID taskId) {
        // deliberately NOT filtered by deleted_at: the activity feed summarizes deleted tasks too
        return tasks.findByIdAndProjectIdAndOrgId(taskId, projectId, orgId)
                .map(task -> new TaskSummary(task.getId(), projectQueries.keyOf(orgId, projectId),
                        task.getNumber(), task.getTitle(), task.getReporterId(), task.getAssigneeId()));
    }

    // ------------------------------------------------------------ project data (AI analyst tools)

    private static final String OPEN = "t.status NOT IN ('DONE', 'CANCELLED') AND t.deleted_at IS NULL";

    @Override
    @Transactional(readOnly = true)
    public List<OverdueTask> findOverdue(ProjectScope scope, LocalDate today, int limit) {
        scope.require(ProjectPermission.PROJECT_READ);
        String key = projectQueries.keyOf(scope.orgId(), scope.projectId());
        return jdbc.sql("""
                SELECT t.id, t.number, t.title, t.status, t.priority, t.due_date, t.estimate_points, u.display_name
                FROM task t
                LEFT JOIN app_user u ON u.id = t.assignee_id
                WHERE t.org_id = :orgId AND t.project_id = :projectId AND %s AND t.due_date < :today
                ORDER BY t.due_date ASC, t.number ASC
                LIMIT :limit
                """.formatted(OPEN))
                .param("orgId", scope.orgId()).param("projectId", scope.projectId())
                .param("today", today).param("limit", cap(limit))
                .query((rs, n) -> {
                    LocalDate due = rs.getObject("due_date", LocalDate.class);
                    return new OverdueTask(key + "-" + rs.getInt("number"), rs.getString("title"),
                            rs.getString("status"), rs.getString("priority"), due,
                            (int) ChronoUnit.DAYS.between(due, today), rs.getString("display_name"),
                            rs.getObject("estimate_points", Integer.class), rs.getObject("id", UUID.class));
                })
                .list();
    }

    @Override
    @Transactional(readOnly = true)
    public List<BlockedTask> findBlocked(ProjectScope scope, int limit) {
        scope.require(ProjectPermission.PROJECT_READ);
        String key = projectQueries.keyOf(scope.orgId(), scope.projectId());
        return jdbc.sql("""
                SELECT t.id, t.number, t.title, t.status, t.priority, t.due_date, u.display_name,
                       string_agg(b.number::text, ',' ORDER BY b.number) AS blockers
                FROM task t
                JOIN task_dependency d ON d.task_id = t.id AND d.org_id = t.org_id AND d.project_id = t.project_id
                JOIN task b ON b.id = d.depends_on_task_id AND b.org_id = t.org_id AND b.project_id = t.project_id
                     AND b.deleted_at IS NULL AND b.status NOT IN ('DONE', 'CANCELLED')
                LEFT JOIN app_user u ON u.id = t.assignee_id
                WHERE t.org_id = :orgId AND t.project_id = :projectId AND %s
                GROUP BY t.id, t.number, t.title, t.status, t.priority, t.due_date, u.display_name
                ORDER BY t.due_date ASC NULLS LAST, t.number ASC
                LIMIT :limit
                """.formatted(OPEN))
                .param("orgId", scope.orgId()).param("projectId", scope.projectId()).param("limit", cap(limit))
                .query((rs, n) -> new BlockedTask(key + "-" + rs.getInt("number"), rs.getString("title"),
                        rs.getString("status"), rs.getString("priority"), rs.getObject("due_date", LocalDate.class),
                        rs.getString("display_name"),
                        Arrays.stream(rs.getString("blockers").split(",")).map(number -> key + "-" + number).toList(),
                        rs.getObject("id", UUID.class)))
                .list();
    }

    @Override
    @Transactional(readOnly = true)
    public List<MilestoneProgress> milestoneStatus(ProjectScope scope, LocalDate today, int limit) {
        scope.require(ProjectPermission.PROJECT_READ);
        return jdbc.sql("""
                SELECT m.number, m.name, m.due_date,
                       count(t.id) AS total,
                       count(t.id) FILTER (WHERE t.status = 'DONE') AS done,
                       count(t.id) FILTER (WHERE t.status NOT IN ('DONE', 'CANCELLED')) AS open
                FROM milestone m
                LEFT JOIN task t ON t.milestone_id = m.id AND t.org_id = m.org_id AND t.project_id = m.project_id
                     AND t.deleted_at IS NULL
                WHERE m.org_id = :orgId AND m.project_id = :projectId AND m.status = 'OPEN'
                GROUP BY m.id, m.number, m.name, m.due_date
                ORDER BY m.due_date ASC NULLS LAST, m.number ASC
                LIMIT :limit
                """)
                .param("orgId", scope.orgId()).param("projectId", scope.projectId()).param("limit", cap(limit))
                .query((rs, n) -> {
                    LocalDate due = rs.getObject("due_date", LocalDate.class);
                    return new MilestoneProgress("M-" + rs.getInt("number"), rs.getString("name"), due,
                            due != null && due.isBefore(today), rs.getInt("total"), rs.getInt("done"),
                            rs.getInt("open"));
                })
                .list();
    }

    @Override
    @Transactional(readOnly = true)
    public List<MemberWorkload> workload(ProjectScope scope, LocalDate today) {
        scope.require(ProjectPermission.PROJECT_READ);
        // grouped by assignee, not by member row: owners and admins work on projects without one
        return jdbc.sql("""
                SELECT t.assignee_id, u.display_name, NULLIF(m.weekly_capacity_points, 0) AS capacity,
                       count(t.id) AS open_tasks,
                       COALESCE(sum(t.estimate_points), 0) AS open_points,
                       count(t.id) FILTER (WHERE t.due_date < :today) AS overdue
                FROM task t
                LEFT JOIN app_user u ON u.id = t.assignee_id
                LEFT JOIN project_member m ON m.user_id = t.assignee_id AND m.project_id = t.project_id
                     AND m.org_id = t.org_id
                WHERE t.org_id = :orgId AND t.project_id = :projectId AND %s
                GROUP BY t.assignee_id, u.display_name, m.weekly_capacity_points
                ORDER BY open_points DESC, u.display_name ASC NULLS LAST
                """.formatted(OPEN))
                .param("orgId", scope.orgId()).param("projectId", scope.projectId()).param("today", today)
                .query((rs, n) -> {
                    Integer capacity = rs.getObject("capacity", Integer.class);
                    int points = rs.getInt("open_points");
                    return new MemberWorkload(rs.getObject("assignee_id", UUID.class), rs.getString("display_name"),
                            capacity, rs.getInt("open_tasks"), points, rs.getInt("overdue"),
                            capacity != null && points > capacity);
                })
                .list();
    }

    @Override
    @Transactional(readOnly = true)
    public ProjectOverview overview(ProjectScope scope, LocalDate today) {
        scope.require(ProjectPermission.PROJECT_READ);
        return jdbc.sql("""
                SELECT p.key, p.name, left(p.description, 400) AS description, p.status, p.start_date,
                       p.target_date,
                       count(t.id) FILTER (WHERE t.status = 'TODO') AS todo,
                       count(t.id) FILTER (WHERE t.status = 'IN_PROGRESS') AS in_progress,
                       count(t.id) FILTER (WHERE t.status = 'IN_REVIEW') AS in_review,
                       count(t.id) FILTER (WHERE t.status = 'DONE') AS done,
                       count(t.id) FILTER (WHERE t.status = 'CANCELLED') AS cancelled,
                       COALESCE(sum(t.estimate_points) FILTER (WHERE %1$s), 0) AS open_points,
                       count(t.id) FILTER (WHERE %1$s AND t.due_date < :today) AS overdue,
                       count(t.id) FILTER (WHERE %1$s AND EXISTS (
                           SELECT 1 FROM task_dependency d
                           JOIN task b ON b.id = d.depends_on_task_id AND b.org_id = d.org_id
                                AND b.deleted_at IS NULL AND b.status NOT IN ('DONE', 'CANCELLED')
                           WHERE d.task_id = t.id AND d.org_id = t.org_id)) AS blocked,
                       (SELECT count(*) FROM milestone m
                        WHERE m.project_id = p.id AND m.org_id = p.org_id AND m.status = 'OPEN') AS milestones
                FROM project p
                LEFT JOIN task t ON t.project_id = p.id AND t.org_id = p.org_id AND t.deleted_at IS NULL
                WHERE p.id = :projectId AND p.org_id = :orgId
                GROUP BY p.id, p.org_id, p.key, p.name, p.description, p.status, p.start_date, p.target_date
                """.formatted(OPEN))
                .param("orgId", scope.orgId()).param("projectId", scope.projectId()).param("today", today)
                .query((rs, n) -> new ProjectOverview(rs.getString("key"), rs.getString("name"),
                        rs.getString("description"), rs.getString("status"),
                        rs.getObject("start_date", LocalDate.class), rs.getObject("target_date", LocalDate.class),
                        rs.getInt("todo"), rs.getInt("in_progress"), rs.getInt("in_review"), rs.getInt("done"),
                        rs.getInt("cancelled"), rs.getInt("open_points"), rs.getInt("overdue"), rs.getInt("blocked"),
                        rs.getInt("milestones")))
                .single();
    }

    private static int cap(int limit) {
        return Math.max(1, Math.min(limit, MAX_ROWS));
    }
}
