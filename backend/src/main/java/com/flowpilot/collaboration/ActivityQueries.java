package com.flowpilot.collaboration;

import java.time.Instant;
import java.util.List;

import com.flowpilot.projects.ProjectScope;

/**
 * Read-only access to a project's activity feed for other modules (the AI analyst). Every call is
 * bound to the caller's {@link ProjectScope} and needs PROJECT_READ.
 */
public interface ActivityQueries {

    int MAX_ROWS = 50;

    /** The most recent events of the project since the given instant, newest first. */
    List<RecentActivity> recent(ProjectScope scope, Instant since, int limit);

    /**
     * One event of the feed, e.g. type TASK_STATUS_CHANGED, summary "Nadia moved ATL-3 from TODO to
     * IN_PROGRESS". The summary contains text typed by users (task titles).
     */
    record RecentActivity(String type, String summary, String actorName, Instant createdAt) {
    }
}
