package com.merchantcopilot.ai;

import java.util.List;

public record ModelChunk(String content, Integer promptTokens, Integer completionTokens, String reasoning,
        List<ModelToolCall> toolCalls) {

    public ModelChunk {
        toolCalls = toolCalls == null ? List.of() : List.copyOf(toolCalls);
    }

    public ModelChunk(String content, Integer promptTokens, Integer completionTokens, String reasoning) {
        this(content, promptTokens, completionTokens, reasoning, List.of());
    }

    public ModelChunk(String content, Integer promptTokens, Integer completionTokens) {
        this(content, promptTokens, completionTokens, null, List.of());
    }

    public static ModelChunk content(String content) {
        return new ModelChunk(content, null, null, null, List.of());
    }

    public static ModelChunk reasoning(String reasoning) {
        return new ModelChunk("", null, null, reasoning, List.of());
    }

    /** 模型发起的工具调用（仅流末合并后的完整调用会带此字段） */
    public static ModelChunk toolCalls(List<ModelToolCall> toolCalls) {
        return new ModelChunk("", null, null, null, toolCalls);
    }
}
