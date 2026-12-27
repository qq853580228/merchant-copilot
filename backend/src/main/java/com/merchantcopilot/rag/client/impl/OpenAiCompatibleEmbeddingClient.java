package com.merchantcopilot.rag.client.impl;

import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.rag.client.EmbeddingClient;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import java.util.List;

/**
 * OpenAI 兼容协议 Embedding 客户端。
 *
 * <p>适用于硅基流动、OpenAI 以及其他提供 /v1/embeddings 接口的服务。</p>
 */
@Component
@ConditionalOnProperty(
        prefix = "app.ai.rag",
        name = "embedding-provider",
        havingValue = "openai-compatible"
)
public class OpenAiCompatibleEmbeddingClient implements EmbeddingClient {

    private final AiProperties.Rag config;
    private final RestClient restClient;

    public OpenAiCompatibleEmbeddingClient(AiProperties properties) {
        this.config = properties.getRag();

        if (!StringUtils.hasText(config.getEmbeddingBaseUrl())) {
            throw new IllegalStateException(
                    "app.ai.rag.embedding-base-url 未配置；"
                            + "使用 openai-compatible 时必须配置 Embedding 服务地址"
            );
        }

        if (!StringUtils.hasText(config.getEmbeddingApiKey())) {
            throw new IllegalStateException(
                    "app.ai.rag.embedding-api-key 未配置；"
                            + "使用 openai-compatible 时必须配置 API Key"
            );
        }

        if (!StringUtils.hasText(config.getEmbeddingModel())) {
            throw new IllegalStateException(
                    "app.ai.rag.embedding-model 未配置；"
                            + "使用 openai-compatible 时必须配置模型 ID"
            );
        }

        this.restClient = RestClient.builder()
                .baseUrl(config.getEmbeddingBaseUrl())
                .defaultHeader(
                        HttpHeaders.CONTENT_TYPE,
                        MediaType.APPLICATION_JSON_VALUE
                )
                .defaultHeader(
                        HttpHeaders.AUTHORIZATION,
                        "Bearer " + config.getEmbeddingApiKey()
                )
                .build();
    }

    @Override
    public float[] embed(String text) {
        if (!StringUtils.hasText(text)) {
            throw new IllegalArgumentException("Embedding 文本不能为空");
        }

        EmbeddingRequest request = new EmbeddingRequest(
                config.getEmbeddingModel(),
                text
        );

        EmbeddingResponse response;
        try {
            response = restClient.post()
                    .uri("/embeddings")
                    .body(request)
                    .retrieve()
                    .body(EmbeddingResponse.class);
        } catch (Exception e) {
            throw new IllegalStateException(
                    "调用 Embedding 服务失败，model="
                            + config.getEmbeddingModel()
                            + ", baseUrl="
                            + config.getEmbeddingBaseUrl(),
                    e
            );
        }

        if (response == null
                || response.data() == null
                || response.data().isEmpty()) {
            throw new IllegalStateException("Embedding 服务未返回向量数据");
        }

        EmbeddingData firstData = response.data().get(0);
        if (firstData == null || firstData.embedding() == null) {
            throw new IllegalStateException("Embedding 服务返回的向量为空");
        }

        float[] embedding = firstData.embedding();

        if (embedding.length == 0) {
            throw new IllegalStateException("Embedding 向量长度为 0");
        }

        int expectedDimension = config.getEmbeddingDimension();
        if (expectedDimension > 0
                && embedding.length != expectedDimension) {
            throw new IllegalStateException(
                    "Embedding 维度不匹配: 期望="
                            + expectedDimension
                            + ", 实际="
                            + embedding.length
                            + ", model="
                            + config.getEmbeddingModel()
            );
        }

        return embedding;
    }

    /**
     * OpenAI Embedding 请求体。
     */
    private record EmbeddingRequest(
            String model,
            String input
    ) {
    }

    /**
     * OpenAI Embedding 响应体。
     */
    private record EmbeddingResponse(
            List<EmbeddingData> data
    ) {
    }

    /**
     * OpenAI Embedding 数据项。
     */
    private record EmbeddingData(
            float[] embedding
    ) {
    }
}
