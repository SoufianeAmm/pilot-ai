package com.flowpilot.analytics.internal.application;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * What the analytics endpoints return. Every panel says where its numbers come from: these are all
 * CALCULATED by SQL and plain Java, never produced by the language model.
 */
public final class AnalyticsViews {

    public static final String CALCULATED = "CALCULATED";

    private AnalyticsViews() {
    }

    public record TaskStats(int total, int done, int open, int overdue, int blocked, double completionRatio) {
    }

    public record MilestoneItem(UUID id, String name, LocalDate dueDate) {
    }

    public record MilestoneStats(int open, int overdue, List<MilestoneItem> upcoming) {
    }

    public record HealthView(int score, String band, List<HealthScore.Factor> factors) {
    }

    public record SummaryView(String source, UUID projectId, LocalDate asOf, TaskStats tasks,
                              MilestoneStats milestones, HealthView health) {
    }

    public record MemberLoad(UUID userId, String displayName, int openTasks, int openEstimatePoints,
                             int overdueTasks, int weeklyCapacityPoints, boolean overloaded) {
    }

    public record WorkloadView(String source, UUID projectId, LocalDate asOf, List<MemberLoad> members,
                               int unassignedOpenTasks) {
    }

    public record SnapshotView(LocalDate date, int totalTasks, int doneTasks, int overdueTasks, int blockedTasks,
                               int healthScore) {
    }

    public record TrendView(String source, UUID projectId, int days, List<SnapshotView> points) {
    }
}
