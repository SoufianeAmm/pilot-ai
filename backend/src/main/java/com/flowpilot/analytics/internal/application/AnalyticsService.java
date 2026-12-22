package com.flowpilot.analytics.internal.application;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowpilot.analytics.AnalyticsApi;
import com.flowpilot.analytics.ProjectMetrics;
import com.flowpilot.analytics.internal.application.AnalyticsViews.HealthView;
import com.flowpilot.analytics.internal.application.AnalyticsViews.MemberLoad;
import com.flowpilot.analytics.internal.application.AnalyticsViews.MilestoneItem;
import com.flowpilot.analytics.internal.application.AnalyticsViews.MilestoneStats;
import com.flowpilot.analytics.internal.application.AnalyticsViews.SnapshotView;
import com.flowpilot.analytics.internal.application.AnalyticsViews.SummaryView;
import com.flowpilot.analytics.internal.application.AnalyticsViews.TaskStats;
import com.flowpilot.analytics.internal.application.AnalyticsViews.TrendView;
import com.flowpilot.analytics.internal.application.AnalyticsViews.WorkloadView;
import com.flowpilot.analytics.internal.persistence.AnalyticsQueries;
import com.flowpilot.analytics.internal.persistence.AnalyticsQueries.MemberLoadRow;
import com.flowpilot.analytics.internal.persistence.AnalyticsQueries.ProjectDates;
import com.flowpilot.analytics.internal.persistence.AnalyticsQueries.TaskCounts;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.shared.web.ApiException;

/**
 * Deterministic project analytics. Every method takes a {@link ProjectScope}, so the membership and
 * permission checks have already been done by the caller. "Today" comes from the shared {@link Clock}
 * (UTC), the same rule the tasks module uses for overdue tasks.
 */
@Service
public class AnalyticsService implements AnalyticsApi {

    public static final int DEFAULT_TREND_DAYS = 30;
    public static final int MAX_TREND_DAYS = 365;
    private static final int UPCOMING_MILESTONES = 5;

    private final AnalyticsQueries queries;
    private final Clock clock;

    AnalyticsService(AnalyticsQueries queries, Clock clock) {
        this.queries = queries;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public ProjectMetrics metrics(ProjectScope scope) {
        Computation c = compute(scope, LocalDate.now(clock));
        return new ProjectMetrics(c.counts.total(), c.counts.done(), c.counts.open(), c.counts.overdue(),
                c.counts.blocked(), c.health.score(), c.health.band());
    }

    @Transactional(readOnly = true)
    public SummaryView summary(ProjectScope scope) {
        LocalDate today = LocalDate.now(clock);
        Computation c = compute(scope, today);
        var milestoneCounts = queries.milestoneCounts(scope.orgId(), scope.projectId(), today);
        List<MilestoneItem> upcoming = queries.upcomingMilestones(scope.orgId(), scope.projectId(), UPCOMING_MILESTONES)
                .stream()
                .map(m -> new MilestoneItem(m.id(), m.name(), m.dueDate()))
                .toList();
        return new SummaryView(AnalyticsViews.CALCULATED, scope.projectId(), today,
                new TaskStats(c.counts.total(), c.counts.done(), c.counts.open(), c.counts.overdue(),
                        c.counts.blocked(), c.health.completionRatio()),
                new MilestoneStats(milestoneCounts.open(), milestoneCounts.overdue(), upcoming),
                new HealthView(c.health.score(), c.health.band(), c.health.factors()));
    }

    @Transactional(readOnly = true)
    public WorkloadView workload(ProjectScope scope) {
        LocalDate today = LocalDate.now(clock);
        List<MemberLoad> members = queries.memberLoads(scope.orgId(), scope.projectId(), today).stream()
                .map(AnalyticsService::toLoad)
                .toList();
        return new WorkloadView(AnalyticsViews.CALCULATED, scope.projectId(), today, members,
                queries.unassignedOpenTasks(scope.orgId(), scope.projectId()));
    }

    /** Stores today's numbers. Calling it again the same day replaces that day's snapshot. */
    @Transactional
    public SnapshotView takeSnapshot(ProjectScope scope) {
        LocalDate today = LocalDate.now(clock);
        Computation c = compute(scope, today);
        queries.upsertSnapshot(scope.orgId(), scope.projectId(), today, c.counts, c.health.score(), clock.instant());
        return new SnapshotView(today, c.counts.total(), c.counts.done(), c.counts.overdue(), c.counts.blocked(),
                c.health.score());
    }

    @Transactional(readOnly = true)
    public TrendView trend(ProjectScope scope, int days) {
        if (days < 1 || days > MAX_TREND_DAYS) {
            throw ApiException.badRequest("days must be between 1 and " + MAX_TREND_DAYS + ".");
        }
        LocalDate today = LocalDate.now(clock);
        List<SnapshotView> points = queries
                .snapshots(scope.orgId(), scope.projectId(), today.minusDays(days - 1L), today).stream()
                .map(s -> new SnapshotView(s.date(), s.totalTasks(), s.doneTasks(), s.overdueTasks(),
                        s.blockedTasks(), s.healthScore()))
                .toList();
        return new TrendView(AnalyticsViews.CALCULATED, scope.projectId(), days, points);
    }

    /** Same as {@link #takeSnapshot} for the nightly job, which acts for the system and has no user. */
    @Transactional
    public SnapshotView takeSnapshot(UUID orgId, UUID projectId) {
        LocalDate today = LocalDate.now(clock);
        Computation c = compute(orgId, projectId, today);
        queries.upsertSnapshot(orgId, projectId, today, c.counts, c.health.score(), clock.instant());
        return new SnapshotView(today, c.counts.total(), c.counts.done(), c.counts.overdue(), c.counts.blocked(),
                c.health.score());
    }

    private Computation compute(ProjectScope scope, LocalDate today) {
        return compute(scope.orgId(), scope.projectId(), today);
    }

    private Computation compute(UUID orgId, UUID projectId, LocalDate today) {
        TaskCounts counts = queries.taskCounts(orgId, projectId, today);
        ProjectDates dates = queries.projectDates(orgId, projectId);
        List<MemberLoadRow> loads = queries.memberLoads(orgId, projectId, today);
        int overloaded = (int) loads.stream().filter(AnalyticsService::isOverloaded).count();
        HealthScore.Result health = HealthScore.compute(new HealthScore.Inputs(counts.total(), counts.done(),
                counts.open(), counts.overdue(), counts.blocked(), dates.startDate(), dates.targetDate(), today,
                loads.size(), overloaded));
        return new Computation(counts, health);
    }

    private static boolean isOverloaded(MemberLoadRow row) {
        return row.openEstimatePoints() > row.weeklyCapacityPoints();
    }

    private static MemberLoad toLoad(MemberLoadRow row) {
        return new MemberLoad(row.userId(), row.displayName(), row.openTasks(), row.openEstimatePoints(),
                row.overdueTasks(), row.weeklyCapacityPoints(), isOverloaded(row));
    }

    private record Computation(TaskCounts counts, HealthScore.Result health) {
    }
}
