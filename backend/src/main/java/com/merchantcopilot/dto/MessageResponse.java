package com.merchantcopilot.dto;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.model.Message;

import java.time.Instant;
import java.util.List;

public record MessageResponse(String id, String conversationId, String role, String content, String status,
        String model, Instant createdAt, Instant regeneratedAt, Long durationMs, Long ttftMs, Long reasoningMs, String reasoning,
        List<MessageAttachment> attachments, List<ChatEventPayloads.Reference> references, boolean deleted,
        List<ChatEventPayloads.ToolCall> toolCalls, String errorMessage) {

    private static final ObjectMapper MAPPER = JsonMapper.builder()
            .findAndAddModules()
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
            .build();

    public static MessageResponse from(Message message) {
        return new MessageResponse(message.getId(), message.getConversationId(), message.getRole().getValue(),
                message.getContent(), message.getStatus().getValue(), message.getModel(), message.getCreatedAt(),
                message.getRegeneratedAt(), message.getDurationMs(), message.getTtftMs(), message.getReasoningMs(),
                message.getReasoning(),
                parseAttachments(message.getAttachments()), parseReferences(message.getRagRefs()),
                message.isDeleted(), parseToolCalls(message.getToolCalls()), message.getErrorMessage());
    }

    private static List<ChatEventPayloads.ToolCall> parseToolCalls(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return MAPPER.readValue(json, new TypeReference<List<ChatEventPayloads.ToolCall>>() {
            });
        } catch (Exception exception) {
            return List.of();
        }
    }

    private static List<ChatEventPayloads.Reference> parseReferences(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return MAPPER.readValue(json, new TypeReference<List<ChatEventPayloads.Reference>>() {
            });
        } catch (Exception exception) {
            return List.of();
        }
    }

    private static List<MessageAttachment> parseAttachments(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return MAPPER.readValue(json, new TypeReference<List<MessageAttachment>>() {
            });
        } catch (Exception exception) {
            return List.of();
        }
    }
}
