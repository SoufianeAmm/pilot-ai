package com.flowpilot.analytics.internal.persistence;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Read queries behind the project analytics, plus the snapshot table. Every query filters on the
 * organization AND the project, and ignores soft-deleted tasks. "Open" means neither DONE nor
 * CANCELLED; "blocked" and "overdue" are derived exactly as in the tasks module.
 */
@Component
public class AnalyticsQueries {

    public record TaskCounts(int total, int done, int open, int overdue, int blocked) {
    }

    public record MilestoneCounts(int open, int overdue) {
    }

    public record MilestoneRow(UUID id, String name, LocalDate dueDate) {
    }

    public record ProjectRef(UUID orgId, UUID projectId) {
    }

    public record ProjectDates(LocalDate startDate, LocalDate targetDate) {
    }

    public record MemberLoadRow(UUID userId, String displayName, int weeklyCapacityPoints, int openTasks,
                                int openEstimatePoints, int overdueTasks) {
    }

    public record SnapshotRow(LocalDate date, int totalTasks, int doneTasks, int overdueTasks, int blockedTasks,
                              int healthScore) {
    }

    private final JdbcClient jdbc;

    AnalyticsQueries(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public TaskCounts taskCounts(UUID orgId, UUID projectId, LocalDate today) {
        return jdbc.sql("""
                SELECT
                  count(*) FILTER (WHERE t.status <> 'CANCELLED') AS total_count,
                  count(*) FILTER (WHERE t.status = 'DONE') AS done_count,
                  count(*) FILTER (WHERE t.status NOT IN ('DONE', 'CANCELLED')) AS open_count,
                  count(*) FILTER (WHERE t.status NOT IN ('DONE', 'CANCELLED') AND t.due_date < :today)
                      AS overdue_count,
                  count(*) FILTER (WHERE t.status NOT IN ('DONE', 'CANCELLED') AND EXISTS (
                      SELECT 1
                      FROM task_dependency d
                      JOIN task b ON b.id = d.depends_on_task_id AND b.org_id = d.org_id
                      WHERE d.task_id = t.id AND d.org_id = t.org_id
                        AND b.deleted_at IS NULL AND b.status NOT IN ('DONE', 'CANCELLED'))) AS blocked_count
                FROM task t
                WHERE t.org_id = :orgId AND t.project_id = :projectId AND t.deleted_at IS NULL
                """)
                .param("orgId", orgId)
                .param("projectId", projectId)
                .param("today", today)
                .query((rs, n) -> new TaskCounts(rs.getInt("total_count"), rs.getInt("done_count"),
                        rs.getInt("open_count"), rs.getInt("overdue_count"), rs.getInt("blocked_count")))
                .single();
    }

    public int unassignedOpenTasks(UUID orgId, UUID projectId) {
        return jdbc.sql("""
                SELECT count(*) FROM task t
                WHERE t.org_id = :orgId AND t.project_id = :projectId AND t.deleted_at IS NULL
                  AND t.assignee_id IS NULL AND t.status NOT IN ('DONE', 'CANCELLED')
                """)
                .param("orgId", orgId)
                .param("projectId", projectId)
                .query(Integer.class)
                .single();
    }

    public ProjectDates projectDates(UUID orgId, UUID projectId) {
        return jdbc.sql("SELECT start_date, target_date FROM project WHERE id = :projectId AND org_id = :orgId")
                .param("orgId", orgId)
                .param("projectId", projectId)
                .query((rs, n) -> new ProjectDates(rs.getObject("start_date", LocalDate.class),
                        rs.getObject("target_date", LocalDate.class)))
                .optional()
                .orElse(new ProjectDates(null, null));
    }

    public MilestoneCounts milestoneCounts(UUID orgId, UUID projectId, LocalDate today) {
        return jdbc.sql("""
                SELECT count(*) AS open_count,
                       count(*) FILTER (WHERE due_date < :today) AS overdue_count
                FROM milestone
                WHERE org_id = :orgId AND project_id = :projectId AND status = 'OPEN'
                """)
                .param("orgId", orgId)
                .param("projectId", projectId)
                .param("today", today)
                .query((rs, n) -> new MilestoneCounts(rs.getInt("open_count"), rs.getInt("overdue_count")))
                .single();
    }

    /** Open milestones, the ones with the earliest due date first (those without a date come last). */
    public List<MilestoneRow> upcomingMilestones(UUID orgId, UUID projectId, int limit) {
        return jdbc.sql("""
                SELECT id, name, due_date FROM milestone
                WHERE org_id = :orgId AND project_id = :projectId AND status = 'OPEN'
                ORDER BY due_date ASC NULLS LAST, number ASC
                LIMIT :limit
                """)
                .param("orgId", orgId)
                .param("projectId", projectId)
                .param("limit", limit)
                .query((rs, n) -> new MilestoneRow(rs.getObject("id", UUID.class), rs.getString("name"),
                        rs.getObject("due_date", LocalDate.class)))
                .list();
    }

    /** One row per project member, with the open work assigned to them in this project. */
    public List<MemberLoadRow> memberLoads(UUID orgId, UUID projectId, LocalDate today) {
        return jdbc.sql("""
                SELECT m.user_id, u.display_name, m.weekly_capacity_points,
                       count(t.id) AS open_tasks,
                       COALESCE(sum(t.estimate_points), 0) AS open_points,
                       count(t.id) FILTER (WHERE t.due_date < :today) AS overdue_tasks
                FROM project_member m
                JOIN app_user u ON u.id = m.user_id
                LEFT JOIN task t ON t.assignee_id = m.user_id AND t.project_id = m.project_id
                     AND t.org_id = m.org_id AND t.deleted_at IS NULL
                     AND t.status NOT IN ('DONE', 'CANCELLED')
                WHERE m.org_id = :orgId AND m.project_id = :projectId
                GROUP BY m.user_id, u.display_name, m.weekly_capacity_points
                ORDER BY open_points DESC, u.display_name ASC
                """)
                .param("orgId", orgId)
                .param("projectId", projectId)
                .param("today", today)
                .query((rs, n) -> new MemberLoadRow(rs.getObject("user_id", UUID.class),
                        rs.getString("display_name"), rs.getInt("weekly_capacity_points"),
                        rs.getInt("open_tasks"), rs.getInt("open_points"), rs.getInt("overdue_tasks")))
                .list();
    }

    /** Every project that is still being worked on: archived and completed ones keep their last snapshot. */
    public List<ProjectRef> activeProjects() {
        return jdbc.sql("""
                SELECT org_id, id FROM project
                WHERE status IN ('PLANNED', 'ACTIVE', 'ON_HOLD')
                ORDER BY org_id, id
                """)
                .query((rs, n) -> new ProjectRef(rs.getObject("org_id", UUID.class), rs.getObject("id", UUID.class)))
                .list();
    }

    /** Inserts today's snapshot, or replaces it when one already exists for that day. */
    public void upsertSnapshot(UUID orgId, UUID projectId, LocalDate date, TaskCounts counts, int healthScore,
                               Instant now) {
        jdbc.sql("""
                INSERT INTO project_metric_snapshot
                    (project_id, snapshot_date, org_id, total_tasks, done_tasks, overdue_tasks, blocked_tasks,
                     health_score, created_at)
                VALUES (:projectId, :date, :orgId, :total, :done, :overdue, :blocked, :health, :createdAt)
                ON CONFLICT (project_id, snapshot_date) DO UPDATE SET
                    total_tasks = EXCLUDED.total_tasks,
                    done_tasks = EXCLUDED.done_tasks,
                    overdue_tasks = EXCLUDED.overdue_tasks,
                    blocked_tasks = EXCLUDED.blocked_tasks,
                    health_score = EXCLUDED.health_score,
                    created_at = EXCLUDED.created_at
                """)
                .param("projectId", projectId)
                .param("date", date)
                .param("orgId", orgId)
                .param("total", counts.total())
                .param("done", counts.done())
                .param("overdue", counts.overdue())
                .param("blocked", counts.blocked())
                .param("health", healthScore)
                .param("createdAt", OffsetDateTime.ofInstant(now, ZoneOffset.UTC))
                .update();
    }

    /** Snapshots from {@code from} to {@code to} (both included), oldest first. */
    public List<SnapshotRow> snapshots(UUID orgId, UUID projectId, LocalDate from, LocalDate to) {
        return jdbc.sql("""
                SELECT snapshot_date, total_tasks, done_tasks, overdue_tasks, blocked_tasks, health_score
                FROM project_metric_snapshot
                WHERE org_id = :orgId AND project_id = :projectId AND snapshot_date BETWEEN :from AND :to
                ORDER BY snapshot_date ASC
                """)
                .param("orgId", orgId)
                .param("projectId", projectId)
                .param("from", from)
                .param("to", to)
                .query((rs, n) -> new SnapshotRow(rs.getObject("snapshot_date", LocalDate.class),
                        rs.getInt("total_tasks"), rs.getInt("done_tasks"), rs.getInt("overdue_tasks"),
                        rs.getInt("blocked_tasks"), rs.getInt("health_score")))
                .list();
    }
}
