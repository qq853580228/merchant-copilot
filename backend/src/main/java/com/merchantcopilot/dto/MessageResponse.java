package com.merchantcopilot.dto;

import com.merchantcopilot.model.Message;

import java.time.Instant;

public record MessageResponse(String id, String conversationId, String role, String content, String status,
        String model, Instant createdAt, Long durationMs, Long ttftMs) {

    public static MessageResponse from(Message message) {
        return new MessageResponse(message.getId(), message.getConversationId(), message.getRole().getValue(),
                message.getContent(), message.getStatus().getValue(), message.getModel(), message.getCreatedAt(),
                message.getDurationMs(), message.getTtftMs());
    }
}
