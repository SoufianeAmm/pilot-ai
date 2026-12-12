package com.flowpilot.analytics.internal.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import com.flowpilot.analytics.internal.application.HealthScore.Inputs;
import com.flowpilot.analytics.internal.application.HealthScore.Result;

/** Table-driven cases for the health score formula (docs/01-architecture.md, section 9). */
class HealthScoreTest {

    private static final LocalDate START = LocalDate.of(2026, 1, 1);
    private static final LocalDate TARGET = LocalDate.of(2026, 1, 11);

    private static Inputs inputs(int total, int done, int open, int overdue, int blocked,
                                 LocalDate start, LocalDate target, LocalDate today, int members, int overloaded) {
        return new Inputs(total, done, open, overdue, blocked, start, target, today, members, overloaded);
    }

    @Test
    void emptyProject_isPerfect() {
        Result r = HealthScore.compute(inputs(0, 0, 0, 0, 0, null, null, START, 0, 0));

        assertThat(r.score()).isEqualTo(100);
        assertThat(r.band()).isEqualTo("GREEN");
        assertThat(r.completionRatio()).isZero();
    }

    @Test
    void openTasksWithoutProblems_isPerfect() {
        Result r = HealthScore.compute(inputs(10, 0, 10, 0, 0, null, null, START, 3, 0));

        assertThat(r.score()).isEqualTo(100);
    }

    @Test
    void halfOfOpenTasksOverdue_removesAboutEighteenPoints() {
        // 35 * 5/10 = 17.5 -> 82.5 -> 83
        Result r = HealthScore.compute(inputs(10, 0, 10, 5, 0, null, null, START, 0, 0));

        assertThat(r.score()).isEqualTo(83);
        assertThat(r.band()).isEqualTo("GREEN");
    }

    @Test
    void everyOpenTaskOverdueAndBlocked_isRed() {
        // 100 - 35 - 25 = 40
        Result r = HealthScore.compute(inputs(4, 0, 4, 4, 4, null, null, START, 0, 0));

        assertThat(r.score()).isEqualTo(40);
        assertThat(r.band()).isEqualTo("RED");
    }

    @Test
    void scheduleSlip_isElapsedTimeMinusCompletion() {
        // 5 of 10 days elapsed (0.5), 1 of 10 tasks done (0.1) -> slip 0.4 -> 25 * 0.4 = 10
        Result r = HealthScore.compute(inputs(10, 1, 9, 0, 0, START, TARGET, LocalDate.of(2026, 1, 6), 0, 0));

        assertThat(r.score()).isEqualTo(90);
    }

    @Test
    void scheduleSlip_isNeverNegative() {
        // 10% of the time elapsed but 80% done: ahead of schedule, no bonus
        Result r = HealthScore.compute(inputs(10, 8, 2, 0, 0, START, TARGET, LocalDate.of(2026, 1, 2), 0, 0));

        assertThat(r.score()).isEqualTo(100);
    }

    @Test
    void scheduleSlip_needsBothDatesAndSomeTasks() {
        LocalDate late = LocalDate.of(2026, 6, 1);

        assertThat(HealthScore.compute(inputs(10, 0, 10, 0, 0, START, null, late, 0, 0)).score()).isEqualTo(100);
        assertThat(HealthScore.compute(inputs(10, 0, 10, 0, 0, null, TARGET, late, 0, 0)).score()).isEqualTo(100);
        assertThat(HealthScore.compute(inputs(0, 0, 0, 0, 0, START, TARGET, late, 0, 0)).score()).isEqualTo(100);
        // a target date that is not after the start date cannot be measured
        assertThat(HealthScore.compute(inputs(10, 0, 10, 0, 0, START, START, late, 0, 0)).score()).isEqualTo(100);
    }

    @Test
    void elapsedTime_isCappedAtOne() {
        // far past the target date, nothing done: slip is 1, not larger
        Result r = HealthScore.compute(inputs(10, 0, 10, 0, 0, START, TARGET, LocalDate.of(2027, 1, 1), 0, 0));

        assertThat(r.score()).isEqualTo(75);
    }

    @Test
    void overloadedMembers_removeFifteenPointsAtMost() {
        // 1 of 2 members overloaded: 15 * 0.5 = 7.5 -> 92.5 -> 93
        assertThat(HealthScore.compute(inputs(10, 0, 10, 0, 0, null, null, START, 2, 1)).score()).isEqualTo(93);
        // everyone overloaded: 85
        assertThat(HealthScore.compute(inputs(10, 0, 10, 0, 0, null, null, START, 2, 2)).score()).isEqualTo(85);
    }

    @Test
    void allFactorsAtTheirWorst_isZeroNotNegative() {
        Result r = HealthScore.compute(inputs(4, 0, 4, 4, 4, START, TARGET, LocalDate.of(2027, 1, 1), 1, 1));

        assertThat(r.score()).isZero();
        assertThat(r.band()).isEqualTo("RED");
    }

    @Test
    void factors_listEachTermOfTheFormula() {
        Result r = HealthScore.compute(inputs(10, 0, 10, 5, 2, null, null, START, 0, 0));

        assertThat(r.factors()).extracting(HealthScore.Factor::name)
                .containsExactly("overdue", "blocked", "scheduleSlip", "overload");
        assertThat(r.factors().get(0).ratio()).isEqualTo(0.5);
        assertThat(r.factors().get(0).penalty()).isEqualTo(17.5);
        assertThat(r.factors().get(1).penalty()).isEqualTo(5.0);
    }

    @ParameterizedTest
    @CsvSource({"100,GREEN", "75,GREEN", "74,AMBER", "50,AMBER", "49,RED", "0,RED"})
    void bands_followTheThresholds(int score, String band) {
        assertThat(HealthScore.bandOf(score)).isEqualTo(band);
    }
}
