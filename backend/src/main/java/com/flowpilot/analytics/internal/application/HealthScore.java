package com.flowpilot.analytics.internal.application;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * The project health score. It is a documented heuristic (docs/01-architecture.md, section 9), not a
 * validated predictive model:
 *
 * <pre>
 * health = clamp(0, 100, round(100 - 35 * overdueRatio - 25 * blockedRatio
 *                                  - 25 * scheduleSlip - 15 * overloadRatio))
 * </pre>
 *
 * Pure function: no database, no clock. Everything it needs is passed in {@link Inputs}.
 */
public final class HealthScore {

    public static final double OVERDUE_WEIGHT = 35;
    public static final double BLOCKED_WEIGHT = 25;
    public static final double SLIP_WEIGHT = 25;
    public static final double OVERLOAD_WEIGHT = 15;

    private HealthScore() {
    }

    /**
     * @param totalTasks        tasks that are not cancelled
     * @param openTasks         tasks that are neither done nor cancelled
     * @param overdueTasks      open tasks whose due date is before {@code today}
     * @param blockedTasks      open tasks with at least one unfinished dependency
     * @param startDate         project start date, may be null
     * @param targetDate        project target date, may be null
     * @param members           project members
     * @param overloadedMembers members whose open estimate is above their weekly capacity
     */
    public record Inputs(int totalTasks, int doneTasks, int openTasks, int overdueTasks, int blockedTasks,
                         LocalDate startDate, LocalDate targetDate, LocalDate today,
                         int members, int overloadedMembers) {
    }

    /** One term of the formula: its ratio (0 to 1), its weight and the points it removes from 100. */
    public record Factor(String name, double ratio, double weight, double penalty) {
    }

    public record Result(int score, String band, double completionRatio, List<Factor> factors) {
    }

    public static Result compute(Inputs in) {
        double completion = ratio(in.doneTasks(), in.totalTasks());
        double overdue = ratio(in.overdueTasks(), in.openTasks());
        double blocked = ratio(in.blockedTasks(), in.openTasks());
        double slip = scheduleSlip(in, completion);
        double overload = ratio(in.overloadedMembers(), in.members());

        List<Factor> factors = List.of(
                factor("overdue", overdue, OVERDUE_WEIGHT),
                factor("blocked", blocked, BLOCKED_WEIGHT),
                factor("scheduleSlip", slip, SLIP_WEIGHT),
                factor("overload", overload, OVERLOAD_WEIGHT));

        double raw = 100;
        for (Factor f : factors) {
            raw -= f.penalty();
        }
        int score = (int) Math.max(0, Math.min(100, Math.round(raw)));
        return new Result(score, bandOf(score), completion, factors);
    }

    /** GREEN from 75, AMBER from 50, otherwise RED. */
    public static String bandOf(int score) {
        if (score >= 75) {
            return "GREEN";
        }
        return score >= 50 ? "AMBER" : "RED";
    }

    private static Factor factor(String name, double ratio, double weight) {
        return new Factor(name, ratio, weight, ratio * weight);
    }

    private static double ratio(int part, int whole) {
        return whole <= 0 ? 0 : (double) part / whole;
    }

    /**
     * How far the project is behind its calendar: elapsed time minus completion, never below 0. It
     * needs both dates and at least one task, otherwise it is 0 (nothing to compare).
     */
    private static double scheduleSlip(Inputs in, double completion) {
        if (in.startDate() == null || in.targetDate() == null || !in.targetDate().isAfter(in.startDate())
                || in.totalTasks() == 0) {
            return 0;
        }
        double planned = ChronoUnit.DAYS.between(in.startDate(), in.targetDate());
        double elapsed = ChronoUnit.DAYS.between(in.startDate(), in.today()) / planned;
        elapsed = Math.max(0, Math.min(1, elapsed));
        return Math.max(0, elapsed - completion);
    }
}
