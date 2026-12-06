package com.merchantcopilot.ai;

import com.merchantcopilot.model.MessageRole;

public record ModelMessage(MessageRole role, String content) {
}
