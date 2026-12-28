package com.merchantcopilot.dto;

import java.util.List;

public record AiModelsResponse(
        String provider,
        String defaultModel,
        List<ModelInfo> models
) {
    public record ModelInfo(String id, String label, String description,
            boolean aitone, Boolean reasoning, Boolean upload) {
    }
}
