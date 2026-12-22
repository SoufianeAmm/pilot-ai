package com.flowpilot.collaboration.internal.application;

import java.time.Instant;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.flowpilot.collaboration.ActivityQueries;
import com.flowpilot.projects.ProjectPermission;
import com.flowpilot.projects.ProjectScope;

@Service
class ActivityQueriesService implements ActivityQueries {

    private final ActivityService activity;

    ActivityQueriesService(ActivityService activity) {
        this.activity = activity;
    }

    @Override
    @Transactional(readOnly = true)
    public List<RecentActivity> recent(ProjectScope scope, Instant since, int limit) {
        scope.require(ProjectPermission.PROJECT_READ);
        int size = Math.min(Math.max(limit, 1), MAX_ROWS);
        return activity.feed(scope, null, size).stream()
                .filter(view -> since == null || !view.event().getCreatedAt().isBefore(since))
                .map(view -> new RecentActivity(view.event().getType(), view.event().getSummary(), view.actorName(),
                        view.event().getCreatedAt()))
                .toList();
    }
}
