package com.merchantcopilot.ai;

public record ModelChunk(String content, Integer promptTokens, Integer completionTokens, String reasoning) {

    public ModelChunk(String content, Integer promptTokens, Integer completionTokens) {
        this(content, promptTokens, completionTokens, null);
    }

    public static ModelChunk content(String content) {
        return new ModelChunk(content, null, null, null);
    }

    public static ModelChunk reasoning(String reasoning) {
        return new ModelChunk("", null, null, reasoning);
    }
}
