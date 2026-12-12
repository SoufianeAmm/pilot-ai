package com.flowpilot.analytics.internal.web;

import java.util.UUID;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.flowpilot.analytics.internal.application.AnalyticsService;
import com.flowpilot.analytics.internal.application.AnalyticsViews.SnapshotView;
import com.flowpilot.analytics.internal.application.AnalyticsViews.SummaryView;
import com.flowpilot.analytics.internal.application.AnalyticsViews.TrendView;
import com.flowpilot.analytics.internal.application.AnalyticsViews.WorkloadView;
import com.flowpilot.projects.ProjectAccess;
import com.flowpilot.projects.ProjectPermission;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.shared.security.AuthenticatedUser;

/**
 * Calculated project analytics. Reading needs {@code ANALYTICS_VIEW} (every project role has it);
 * storing a snapshot needs {@code PROJECT_UPDATE} (managers). Someone who is not a project member
 * gets 404 from {@link ProjectAccess}.
 */
@RestController
@RequestMapping("/api/v1/orgs/{orgId}/projects/{projectId}/analytics")
class AnalyticsController {

    private final AnalyticsService analytics;
    private final ProjectAccess projectAccess;

    AnalyticsController(AnalyticsService analytics, ProjectAccess projectAccess) {
        this.analytics = analytics;
        this.projectAccess = projectAccess;
    }

    @GetMapping("/summary")
    SummaryView summary(@PathVariable UUID orgId, @PathVariable UUID projectId,
                        @AuthenticationPrincipal AuthenticatedUser user) {
        return analytics.summary(view(orgId, projectId, user));
    }

    @GetMapping("/workload")
    WorkloadView workload(@PathVariable UUID orgId, @PathVariable UUID projectId,
                          @AuthenticationPrincipal AuthenticatedUser user) {
        return analytics.workload(view(orgId, projectId, user));
    }

    @GetMapping("/trend")
    TrendView trend(@PathVariable UUID orgId, @PathVariable UUID projectId,
                    @RequestParam(name = "days", defaultValue = "30") int days,
                    @AuthenticationPrincipal AuthenticatedUser user) {
        return analytics.trend(view(orgId, projectId, user), days);
    }

    @PostMapping("/snapshots")
    SnapshotView takeSnapshot(@PathVariable UUID orgId, @PathVariable UUID projectId,
                              @AuthenticationPrincipal AuthenticatedUser user) {
        ProjectScope scope = projectAccess.requirePermission(orgId, projectId, user.userId(),
                ProjectPermission.PROJECT_UPDATE);
        return analytics.takeSnapshot(scope);
    }

    private ProjectScope view(UUID orgId, UUID projectId, AuthenticatedUser user) {
        return projectAccess.requirePermission(orgId, projectId, user.userId(), ProjectPermission.ANALYTICS_VIEW);
    }
}
