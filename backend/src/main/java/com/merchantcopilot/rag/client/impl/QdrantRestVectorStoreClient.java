package com.merchantcopilot.rag.client.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.rag.client.VectorStoreClient;
import com.merchantcopilot.rag.dto.VectorHit;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Qdrant REST API 实现：collection 懒创建、point 入库、余弦相似度检索 */
@Component
@ConditionalOnProperty(prefix = "app.ai.rag", name = "enabled", havingValue = "true", matchIfMissing = true)
public class QdrantRestVectorStoreClient implements VectorStoreClient {

    private final RestClient restClient;
    private final ObjectMapper objectMapper = JsonMapper.builder().findAndAddModules().build();
    private final AiProperties.Rag config;
    private volatile boolean collectionReady;

    public QdrantRestVectorStoreClient(AiProperties properties) {
        this.config = properties.getRag();
        RestClient.Builder builder = RestClient.builder()
        .baseUrl(config.getQdrantUrl());

        if (config.getQdrantApiKey() != null
                && !config.getQdrantApiKey().isBlank()) {
            builder.defaultHeader("api-key", config.getQdrantApiKey());
        }

        this.restClient = builder.build();
    }

    @Override
    public void ensureCollection() {
        if (collectionReady) {
            return;
        }
        synchronized (this) {
            if (collectionReady) {
                return;
            }
            try {
                restClient.put()
                        .uri("/collections/{name}", config.getCollectionName())
                        .body(Map.of("vectors", Map.of(
                                "size", config.getEmbeddingDimension(),
                                "distance", "Cosine")))
                        .retrieve()
                        .toBodilessEntity();
            } catch (RestClientResponseException alreadyExists) {
                // collection 已存在视为成功
            }
            collectionReady = true;
        }
    }

    @Override
    public void upsert(String pointId, float[] vector, Map<String, Object> payload) {
        ensureCollection();
        List<Float> values = new ArrayList<>(vector.length);
        for (float v : vector) {
            values.add(v);
        }
        restClient.put()
                .uri("/collections/{name}/points?wait=true", config.getCollectionName())
                .body(Map.of("points", List.of(Map.of(
                        "id", pointId,
                        "vector", values,
                        "payload", payload))))
                .retrieve()
                .toBodilessEntity();
    }

    @Override
    public void deleteByDocumentId(Long documentId) {
        ensureCollection();
        restClient.post()
                .uri("/collections/{name}/points/delete", config.getCollectionName())
                .body(Map.of("filter", Map.of("must", List.of(
                        Map.of("key", "document_id", "match", Map.of("value", documentId))))))
                .retrieve()
                .toBodilessEntity();
    }

    @Override
    public List<VectorHit> search(float[] queryVector, int topK) {
        ensureCollection();
        List<Float> values = new ArrayList<>(queryVector.length);
        for (float v : queryVector) {
            values.add(v);
        }
        // 响应先读 String 再本地解析：Spring Boot 4 默认消息转换器是 Jackson 3，
        // 直接 .body(JsonNode.class)（Jackson 2 类型）会报 Type definition error
        String body = restClient.post()
                .uri("/collections/{name}/points/search", config.getCollectionName())
                .body(Map.of("vector", values, "limit", topK, "with_payload", true))
                .retrieve()
                .body(String.class);
        JsonNode response;
        try {
            response = body == null ? null : objectMapper.readTree(body);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException("Qdrant 检索响应解析失败: " + e.getOriginalMessage(), e);
        }
        List<VectorHit> hits = new ArrayList<>();
        if (response == null) {
            return hits;
        }
        for (JsonNode node : response.path("result")) {
            Map<String, Object> payload = objectMapper.convertValue(node.path("payload"),
                    new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() { });
            hits.add(new VectorHit(node.path("id").asText(), node.path("score").asDouble(), payload));
        }
        return hits;
    }
}