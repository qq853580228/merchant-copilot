package com.merchantcopilot.dto;

import jakarta.validation.constraints.Size;

public record CreateConversationRequest(
        @Size(max = 100, message = "title 最多 100 个字符") String title) {
}
