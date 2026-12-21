package com.flowpilot.collaboration.internal.application;

import com.flowpilot.collaboration.internal.domain.ActivityEvent;

/**
 * An activity row paired with the actor's display name (resolved via {@code IdentityApi}); null for
 * events without an actor (member added/removed, milestone completed).
 */
public record ActivityView(ActivityEvent event, String actorName) {
}
