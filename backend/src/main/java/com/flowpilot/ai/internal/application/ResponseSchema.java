package com.flowpilot.ai.internal.application;

/**
 * JSON Schema of {@link AnalystResponse}, given to the model as its output format. With Ollama the
 * model's decoding is constrained to it, which matters for small local models that otherwise
 * produce broken JSON. Keep it in sync with the record (PromptBuilderTest checks that).
 *
 * <p>The ORDER matters: a model writes JSON keys in schema order, so "evidence" comes first and
 * "summary" last. Measured on qwen3:4b-instruct (2026-11-19): with the summary first, the model
 * committed to "not specified" before reading the facts, and once looped until its token limit;
 * with evidence first, every test question was answered correctly and in valid JSON.
 *
 * <p>The caps ({@code maxItems}, {@code maxLength}) keep a broad answer inside the output-token
 * budget: on 2026-12-22, "what is at risk this week?" with three tools' data made the model write
 * long paragraphs until the 800-token limit cut its JSON off, every time (502).
 */
final class ResponseSchema {

    static final String JSON = """
            {
              "type": "object",
              "properties": {
                "evidence": {
                  "type": "array",
                  "maxItems": 6,
                  "items": {
                    "type": "object",
                    "properties": {
                      "ref": {"type": "string", "maxLength": 40},
                      "fact": {"type": "string", "maxLength": 180}
                    },
                    "required": ["ref", "fact"]
                  }
                },
                "risks": {
                  "type": "array",
                  "maxItems": 3,
                  "items": {
                    "type": "object",
                    "properties": {
                      "title": {"type": "string", "maxLength": 80},
                      "severity": {"type": "string", "enum": ["LOW", "MEDIUM", "HIGH"]},
                      "explanation": {"type": "string", "maxLength": 220},
                      "evidenceRefs": {"type": "array", "items": {"type": "string"}}
                    },
                    "required": ["title", "severity", "explanation", "evidenceRefs"]
                  }
                },
                "suggestedActions": {
                  "type": "array",
                  "maxItems": 3,
                  "items": {
                    "type": "object",
                    "properties": {
                      "action": {"type": "string", "maxLength": 150},
                      "rationale": {"type": "string", "maxLength": 180},
                      "relatedRefs": {"type": "array", "items": {"type": "string"}}
                    },
                    "required": ["action", "rationale", "relatedRefs"]
                  }
                },
                "uncertainties": {"type": "array", "maxItems": 3, "items": {"type": "string", "maxLength": 160}},
                "summary": {"type": "string", "maxLength": 700}
              },
              "required": ["evidence", "risks", "suggestedActions", "uncertainties", "summary"]
            }
            """;

    private ResponseSchema() {
    }
}
