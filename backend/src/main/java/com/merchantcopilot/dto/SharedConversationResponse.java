package com.merchantcopilot.dto;

import java.time.Instant;
import java.util.List;

public record SharedConversationResponse(String title, Instant createdAt, List<MessageResponse> messages) {
}
