package com.merchantcopilot.dto;

public final class ChatEventPayloads {

    private ChatEventPayloads() {
    }

    public record Meta(String messageId, String model) {
    }

    public record Delta(String content) {
    }

    public record Done(String messageId, String status, long durationMs, Long ttftMs,
            Integer promptTokens, Integer completionTokens) {
    }

    public record Error(String message, String messageId, boolean retryable) {
    }
}
