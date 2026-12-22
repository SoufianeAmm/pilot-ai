package com.flowpilot.collaboration.internal.web;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.UUID;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.flowpilot.collaboration.internal.application.ActivityService;
import com.flowpilot.collaboration.internal.web.ActivityDtos.ActivityResponse;
import com.flowpilot.projects.ProjectAccess;
import com.flowpilot.projects.ProjectScope;
import com.flowpilot.shared.security.AuthenticatedUser;
import com.flowpilot.shared.web.ApiException;

/**
 * The project activity feed. Any project member can read it (same rule as reading tasks); rows are
 * created only by {@link ActivityService} from task/project events — clients cannot write them.
 *
 * <p>Pagination: {@code before} is an ISO-8601 instant cursor (pass the {@code createdAt} of the
 * oldest row you already have to "load older"); {@code limit} caps the page at 100.
 */
@RestController
@RequestMapping("/api/v1/orgs/{orgId}/projects/{projectId}/activity")
class ActivityController {

    private final ActivityService activityService;
    private final ProjectAccess projectAccess;

    ActivityController(ActivityService activityService, ProjectAccess projectAccess) {
        this.activityService = activityService;
        this.projectAccess = projectAccess;
    }

    @GetMapping
    List<ActivityResponse> feed(@PathVariable UUID orgId, @PathVariable UUID projectId,
                                @RequestParam(name = "before", required = false) String before,
                                @RequestParam(name = "limit", defaultValue = "50") int limit,
                                @AuthenticationPrincipal AuthenticatedUser user) {
        ProjectScope scope = projectAccess.requireMembership(orgId, projectId, user.userId());
        return activityService.feed(scope, parseBefore(before), limit).stream()
                .map(ActivityResponse::from).toList();
    }

    private static Instant parseBefore(String before) {
        if (before == null || before.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(before);
        } catch (DateTimeParseException ex) {
            throw ApiException.badRequest("The 'before' cursor must be an ISO-8601 timestamp.");
        }
    }
}
