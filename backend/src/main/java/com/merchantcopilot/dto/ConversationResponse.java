package com.merchantcopilot.dto;

import com.merchantcopilot.model.Conversation;

import java.time.Instant;

public record ConversationResponse(String id, String title, boolean pinned, boolean shared, Instant createdAt,
        Instant updatedAt) {

    public static ConversationResponse from(Conversation conversation) {
        return new ConversationResponse(conversation.getId(), conversation.getTitle(), conversation.isPinned(),
                conversation.getShareToken() != null && !conversation.getShareToken().isBlank(),
                conversation.getCreatedAt(), conversation.getUpdatedAt());
    }
}
