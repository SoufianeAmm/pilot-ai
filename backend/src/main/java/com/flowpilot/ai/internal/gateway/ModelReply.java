package com.flowpilot.ai.internal.gateway;

import java.util.List;

/** What one model call produced, with what it cost. Token counts are null if the provider did not report them. */
public record ModelReply(String text, String model, Integer promptTokens, Integer completionTokens, int latencyMs,
                         List<ToolRequest> toolRequests) {

    public ModelReply {
        toolRequests = toolRequests == null ? List.of() : List.copyOf(toolRequests);
    }

    public ModelReply(String text, String model, Integer promptTokens, Integer completionTokens, int latencyMs) {
        this(text, model, promptTokens, completionTokens, latencyMs, List.of());
    }

    /** A tool the model asked for, with its arguments as JSON. Nothing has run it yet. */
    public record ToolRequest(String name, String arguments) {
    }
}
