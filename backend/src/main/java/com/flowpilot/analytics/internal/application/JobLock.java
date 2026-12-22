package com.flowpilot.analytics.internal.application;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * A lock shared by all replicas, kept in the standard {@code shedlock} table. Only one replica gets
 * the lock for a given name until it expires, so a scheduled job runs once even with several
 * application instances. The lock is never released early: it simply runs out, which also stops a
 * replica with a slightly different clock from running the job again right after.
 */
@Component
class JobLock {

    private final JdbcClient jdbc;
    private final Clock clock;
    private final String owner = UUID.randomUUID().toString();

    JobLock(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** True when this replica got the lock for {@code holdFor}; false when another one holds it. */
    boolean tryAcquire(String name, Duration holdFor) {
        LocalDateTime now = LocalDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        int changed = jdbc.sql("""
                INSERT INTO shedlock (name, lock_until, locked_at, locked_by)
                VALUES (:name, :until, :now, :owner)
                ON CONFLICT (name) DO UPDATE
                    SET lock_until = EXCLUDED.lock_until,
                        locked_at = EXCLUDED.locked_at,
                        locked_by = EXCLUDED.locked_by
                    WHERE shedlock.lock_until <= :now
                """)
                .param("name", name)
                .param("until", now.plus(holdFor))
                .param("now", now)
                .param("owner", owner)
                .update();
        return changed == 1;
    }
}
