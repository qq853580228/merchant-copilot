package com.merchantcopilot.dto;

import java.util.List;

public record ConversationPageResponse(List<ConversationResponse> items, int page, int size, long total,
        boolean hasMore) {
}
