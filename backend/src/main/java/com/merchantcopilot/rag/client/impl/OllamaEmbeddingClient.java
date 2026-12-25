package com.merchantcopilot.rag.client.impl;

import java.util.Map;

import org.springframework.util.StringUtils;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.rag.client.EmbeddingClient;

/**
 * 本地 Ollama /api/embed 生成 embedding，免费开源。
 *
 * embedding-provider=ollama 时启用。
 */
@Component
@ConditionalOnProperty(
        prefix = "app.ai.rag",
        name = "enabled",
        havingValue = "true",
        matchIfMissing = true
)
@ConditionalOnProperty(
        prefix = "app.ai.rag",
        name = "embedding-provider",
        havingValue = "ollama",
        matchIfMissing = true
)
public class OllamaEmbeddingClient implements EmbeddingClient {

    private final RestClient restClient;
    private final AiProperties.Rag config;

    /**
     * 响应先读成 String 再用本地 Jackson 2 解析：
     * Spring Boot 4 的 HTTP 消息转换器默认是 Jackson 3，
     * 直接 .body(JsonNode.class) 会报类型不兼容。
     */
    private final ObjectMapper objectMapper = JsonMapper.builder().build();

    public OllamaEmbeddingClient(AiProperties properties) {
        this.config = properties.getRag();

        if (!StringUtils.hasText(config.getOllamaUrl())) {
            throw new IllegalStateException(
                    "app.ai.rag.ollama-url 未配置；"
                            + "当 embedding-provider=ollama 时必须配置 Ollama 地址"
            );
        }

        this.restClient = RestClient.builder()
                .baseUrl(config.getOllamaUrl())
                .build();
    }

    @Override
    public float[] embed(String text) {
        if (!StringUtils.hasText(text)) {
            throw new IllegalArgumentException("Embedding 文本不能为空");
        }

        String body = restClient.post()
                .uri("/api/embed")
                .body(Map.of(
                        "model", config.getEmbeddingModel(),
                        "input", text
                ))
                .retrieve()
                .body(String.class);

        JsonNode response;
        try {
            response = body == null ? null : objectMapper.readTree(body);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(
                    "Ollama embedding 响应解析失败: " + e.getOriginalMessage(),
                    e
            );
        }

        JsonNode vector = response == null
                ? null
                : response.path("embeddings").path(0);

        if (vector == null || !vector.isArray() || vector.isEmpty()) {
            throw new IllegalStateException(
                    "Ollama embedding 响应为空，请确认已 pull "
                            + config.getEmbeddingModel()
            );
        }

        float[] result = new float[vector.size()];
        for (int i = 0; i < vector.size(); i++) {
            result[i] = (float) vector.get(i).asDouble();
        }

        validateDimension(result);
        return result;
    }

    private void validateDimension(float[] vector) {
        int expected = config.getEmbeddingDimension();
        if (vector.length != expected) {
            throw new IllegalStateException(String.format(
                    "Ollama embedding 维度不一致：实际=%d，配置=%d，模型=%s",
                    vector.length,
                    expected,
                    config.getEmbeddingModel()
            ));
        }
    }
}
