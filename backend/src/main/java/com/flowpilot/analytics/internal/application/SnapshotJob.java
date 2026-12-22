package com.flowpilot.analytics.internal.application;

import java.time.Duration;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.flowpilot.analytics.internal.persistence.AnalyticsQueries;
import com.flowpilot.analytics.internal.persistence.AnalyticsQueries.ProjectRef;

/**
 * Stores one snapshot per active project every night, which is what the progress trend is built
 * from. With several replicas only one runs it ({@link JobLock}). A project that fails does not stop
 * the others, and running it again the same day just replaces that day's snapshots.
 */
@Component
public class SnapshotJob {

    static final String LOCK_NAME = "analytics-nightly-snapshot";
    private static final Duration LOCK_HOLD = Duration.ofMinutes(10);
    private static final Logger log = LoggerFactory.getLogger(SnapshotJob.class);

    private final AnalyticsQueries queries;
    private final AnalyticsService analytics;
    private final JobLock lock;

    SnapshotJob(AnalyticsQueries queries, AnalyticsService analytics, JobLock lock) {
        this.queries = queries;
        this.analytics = analytics;
        this.lock = lock;
    }

    /** Shortly after midnight UTC, so the snapshot of the day that just ended is the last one stored. */
    @Scheduled(cron = "${flowpilot.analytics.snapshot-cron:0 10 0 * * *}", zone = "UTC")
    public void nightly() {
        runOnce();
    }

    /** Returns how many snapshots were stored, or -1 when another replica already holds the lock. */
    public int runOnce() {
        if (!lock.tryAcquire(LOCK_NAME, LOCK_HOLD)) {
            log.info("Nightly snapshot skipped: another replica is running it");
            return -1;
        }
        List<ProjectRef> projects = queries.activeProjects();
        int stored = 0;
        for (ProjectRef project : projects) {
            try {
                analytics.takeSnapshot(project.orgId(), project.projectId());
                stored++;
            } catch (RuntimeException e) {
                log.error("Snapshot failed for project {}", project.projectId(), e);
            }
        }
        log.info("Nightly snapshot done: {} of {} projects", stored, projects.size());
        return stored;
    }
}
