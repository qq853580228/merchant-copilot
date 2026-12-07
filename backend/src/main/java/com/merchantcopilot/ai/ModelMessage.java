package com.merchantcopilot.ai;

import com.merchantcopilot.model.MessageRole;

import java.util.List;

public record ModelMessage(MessageRole role, String content, List<ModelImage> images) {

    public ModelMessage {
        images = images == null ? List.of() : List.copyOf(images);
    }

    public ModelMessage(MessageRole role, String content) {
        this(role, content, List.of());
    }
}
