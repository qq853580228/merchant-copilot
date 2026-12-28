package com.merchantcopilot.controller;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.dto.AiModelsResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/ai")
public class AiController {

    private final AiProperties aiProperties;
    private final ChatModelClient chatModelClient;
    private final String provider;

    public AiController(AiProperties aiProperties,
                        ChatModelClient chatModelClient,
                        @Value("${spring.ai.model.chat:none}") String provider) {
        this.aiProperties = aiProperties;
        this.chatModelClient = chatModelClient;
        this.provider = provider;
    }

    @GetMapping("/models")
    public AiModelsResponse models() {
        List<AiModelsResponse.ModelInfo> models = aiProperties.getModels().stream()
                .map(option -> new AiModelsResponse.ModelInfo(
                        option.getId(), option.getLabel(), option.getDescription(),
                        option.isAitoneEnabled(), option.getReasoning(), option.getUpload()))
                .toList();
        return new AiModelsResponse(provider, chatModelClient.modelName(), models);
    }
}
