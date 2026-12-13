package com.flowpilot.analytics;

import com.flowpilot.projects.ProjectScope;

/**
 * Public entry point of the analytics module, for other modules (for example the AI analyst).
 * The caller must already hold a {@link ProjectScope}.
 */
public interface AnalyticsApi {

    /** Calculated (not AI-generated) metrics of the project, as of today. */
    ProjectMetrics metrics(ProjectScope scope);
}
