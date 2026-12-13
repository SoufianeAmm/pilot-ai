package com.flowpilot.analytics;

/**
 * Deterministic project metrics. {@code totalTasks} excludes cancelled tasks, {@code healthBand} is
 * GREEN, AMBER or RED.
 */
public record ProjectMetrics(int totalTasks, int doneTasks, int openTasks, int overdueTasks, int blockedTasks,
                             int healthScore, String healthBand) {
}
