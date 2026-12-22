package com.flowpilot.collaboration.internal.web;

import java.time.Instant;
import java.util.UUID;

import com.flowpilot.collaboration.internal.application.ActivityView;
import com.flowpilot.collaboration.internal.domain.ActivityEvent;

/** Response bodies for the activity endpoints. Records: the API contract. */
final class ActivityDtos {

    private ActivityDtos() {
    }

    /**
     * @param actorName null for events without an actor (member added/removed, milestone completed)
     */
    record ActivityResponse(UUID id, String type, UUID actorId, String actorName, UUID taskId,
                            String summary, Instant createdAt) {

        static ActivityResponse from(ActivityView view) {
            ActivityEvent event = view.event();
            return new ActivityResponse(event.getId(), event.getType(), event.getActorId(),
                    view.actorName(), event.getTaskId(), event.getSummary(), event.getCreatedAt());
        }
    }
}
