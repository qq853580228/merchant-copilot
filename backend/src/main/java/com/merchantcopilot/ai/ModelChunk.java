package com.merchantcopilot.ai;

public record ModelChunk(String content, Integer promptTokens, Integer completionTokens) {

    public static ModelChunk content(String content) {
        return new ModelChunk(content, null, null);
    }
}
