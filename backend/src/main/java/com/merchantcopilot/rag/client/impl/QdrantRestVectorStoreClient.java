package com.merchantcopilot.rag.client.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.rag.client.VectorStoreClient;
import com.merchantcopilot.rag.dto.VectorHit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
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

    private static final Logger log = LoggerFactory.getLogger(QdrantRestVectorStoreClient.class);

    private final RestClient restClient;
    private final ObjectMapper objectMapper = JsonMapper.builder().findAndAddModules().build();
    private final AiProperties.Rag config;
    private volatile boolean collectionReady;

    @Autowired
    public QdrantRestVectorStoreClient(AiProperties properties) {
        this(properties, RestClient.builder());
    }

    /** 供单测注入绑定 MockRestServiceServer 的 Builder，生产环境只走上面的构造器 */
    QdrantRestVectorStoreClient(AiProperties properties, RestClient.Builder builder) {
        this.config = properties.getRag();
        builder.baseUrl(config.getQdrantUrl());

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
                createCollection();
            } catch (RestClientResponseException e) {
                int status = e.getStatusCode().value();
                // 400/409 表示 collection 已存在（已存在但参数不同也返回 400），可继续使用
                if (status != HttpStatus.BAD_REQUEST.value() && status != HttpStatus.CONFLICT.value()) {
                    // 其它状态（401/403/404/5xx）说明创建没成功，不能置 collectionReady，
                    // 否则后续 upsert/delete/search 会全部落到不存在的 collection 上返回 404
                    throw new IllegalStateException("Qdrant collection " + config.getCollectionName()
                            + " 创建失败: " + status + " " + e.getResponseBodyAsString(), e);
                }
                log.warn("Qdrant collection {} 创建返回 {}，按已存在处理: {}",
                        config.getCollectionName(), status, e.getResponseBodyAsString());
            }
            collectionReady = true;
        }
    }

    /**
     * 启动初始化：collection 不存在时按配置创建，已存在只看不写（不删除、不重建、不清空）。
     * 连接或初始化失败只记日志，不阻断应用启动。
     */
    public void initializeCollection() {
        try {
            JsonNode info = fetchCollectionInfo();
            if (info == null) {
                createCollection();
                collectionReady = true;
                log.info("Qdrant collection {} 不存在，已按维度 {} / Cosine 创建",
                        config.getCollectionName(), config.getEmbeddingDimension());
                return;
            }
            collectionReady = true;
            int existingDimension = info.path("config").path("params").path("vectors").path("size").asInt(-1);
            if (existingDimension > 0 && existingDimension != config.getEmbeddingDimension()) {
                log.warn("Qdrant collection {} 向量维度不一致：已存在 {}，配置 {}，未自动重建，请人工确认",
                        config.getCollectionName(), existingDimension, config.getEmbeddingDimension());
            }
        } catch (RuntimeException e) {
            log.error("Qdrant collection {} 初始化失败（不影响应用启动）：{}",
                    config.getCollectionName(), e.toString());
        }
    }

    private void createCollection() {
        restClient.put()
                .uri("/collections/{name}", config.getCollectionName())
                .body(Map.of("vectors", Map.of(
                        "size", config.getEmbeddingDimension(),
                        "distance", "Cosine")))
                .retrieve()
                .toBodilessEntity();
    }

    /** 读取 collection 的 result 节点；collection 不存在时返回 null */
    private JsonNode fetchCollectionInfo() {
        String body;
        try {
            body = restClient.get()
                    .uri("/collections/{name}", config.getCollectionName())
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                return null;
            }
            throw e;
        }
        try {
            return body == null ? null : objectMapper.readTree(body).path("result");
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Qdrant collection 信息解析失败: " + e.getOriginalMessage(), e);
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