package com.merchantcopilot.service;

import com.merchantcopilot.ai.ModelMessage;

import java.util.List;

public record PreparedChat(String assistantMessageId, List<ModelMessage> messages) {
}
