package com.merchantcopilot.sse.service.impl;

import com.merchantcopilot.observability.ChatMetrics;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.github.benmanes.caffeine.cache.Cache;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.sse.entity.StreamTask;
import com.merchantcopilot.sse.repository.StreamTaskRepository;
import com.merchantcopilot.sse.service.contract.StreamTaskService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Sinks;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;

@Service
@ConditionalOnProperty(prefix = "app.ai.sse", name = "enabled", havingValue = "true", matchIfMissing = true)
public class StreamTaskServiceImpl implements StreamTaskService {

    private final StreamTaskRepository repository;
    private final Cache<String, StreamTask> cache;
    private final ObjectMapper objectMapper = JsonMapper.builder().findAndAddModules().build();
    private final AiProperties.Sse config;
    private final ChatMetrics chatMetrics;
    /** 在线订阅的内存广播器：replay 全量历史，刷新重连不丢块 */
    private final Map<String, Sinks.Many<ServerSentEvent<Object>>> liveSinks = new ConcurrentHashMap<>();

    public StreamTaskServiceImpl(StreamTaskRepository repository, Cache<String, StreamTask> streamTaskCache,
                                 AiProperties properties, ChatMetrics chatMetrics) {
        this.repository = repository;
        this.cache = streamTaskCache;
        this.config = properties.getSse();
        this.chatMetrics = chatMetrics;
    }

    @Override
    public void publish(String conversationId, List<ServerSentEvent<Object>> events) {
        if (conversationId == null || events == null || events.isEmpty()) {
            return;
        }
        StreamTask task = cache.getIfPresent(conversationId);
        if (task == null) {
            task = repository.findRunning(conversationId);
        }
        if (task == null) {
            task = StreamTask.running(conversationId);
            repository.insert(task);
        }
        task.setBuffer(appendEvents(task.getBuffer(), events));
        cache.put(conversationId, task);

        Long taskId = task.getId();
        String buffer = task.getBuffer();
        CompletableFuture.runAsync(() -> repository.updateBuffer(taskId, buffer));

        Sinks.Many<ServerSentEvent<Object>> sink =
                liveSinks.computeIfAbsent(conversationId, key -> Sinks.many().replay().all());
        events.forEach(sink::tryEmitNext);
    }

    @Override
    public void complete(String conversationId) {
        if (conversationId == null) {
            return;
        }
        StreamTask task = cache.getIfPresent(conversationId);
        if (task == null) {
            task = repository.findRunning(conversationId);
        }
        if (task != null) {
            repository.updateStatus(task.getId(), StreamTask.COMPLETED);
        }
        cache.invalidate(conversationId);
        Sinks.Many<ServerSentEvent<Object>> sink = liveSinks.remove(conversationId);
        if (sink != null) {
            sink.tryEmitComplete();
        }
    }

    @Override
    public Flux<ServerSentEvent<Object>> resume(String conversationId) {
        chatMetrics.countSseResume();
        Sinks.Many<ServerSentEvent<Object>> live = liveSinks.get(conversationId);
        if (live != null) {
            return live.asFlux();
        }
        StreamTask task = repository.findLatest(conversationId);
        if (task == null) {
            return Flux.empty();
        }
        return Flux.fromIterable(readEvents(task.getBuffer()));
    }

    /** 过期任务逻辑删除 + 清理内存广播器，防止资源泄漏 */
    @Scheduled(fixedDelay = 60_000)
    public void cleanupExpiredTasks() {
        LocalDateTime cutoff = LocalDateTime.now().minusMinutes(config.getTaskTtlMinutes());
        repository.markDeletedBefore(cutoff);
        cache.asMap().entrySet().removeIf(entry -> {
            LocalDateTime updated = entry.getValue().getUpdateTime();
            return updated != null && updated.isBefore(cutoff);
        });
        liveSinks.forEach((conversationId, sink) -> {
            StreamTask task = repository.findLatest(conversationId);
            if (task == null || !StreamTask.RUNNING.equals(task.getStatus())) {
                sink.tryEmitComplete();
                liveSinks.remove(conversationId);
            }
        });
    }

    private String appendEvents(String buffer, List<ServerSentEvent<Object>> events) {
        try {
            ArrayNode array = (ArrayNode) objectMapper.readTree(buffer == null ? "[]" : buffer);
            for (ServerSentEvent<Object> event : events) {
                ObjectNode node = objectMapper.createObjectNode();
                node.put("event", event.event());
                node.set("data", objectMapper.valueToTree(event.data()));
                array.add(node);
            }
            return objectMapper.writeValueAsString(array);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("SSE 缓冲区序列化失败", e);
        }
    }

    private List<ServerSentEvent<Object>> readEvents(String buffer) {
        List<ServerSentEvent<Object>> events = new ArrayList<>();
        try {
            for (JsonNode node : objectMapper.readTree(buffer == null ? "[]" : buffer)) {
                // data 必须还原为 JSON 文本：直接传 JsonNode 会被 Spring 当 POJO 序列化成属性表
                JsonNode data = node.get("data");
                events.add(ServerSentEvent.<Object>builder(data == null ? "{}" : data.toString())
                        .event(node.path("event").asText())
                        .build());
            }
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("SSE 缓冲区反序列化失败", e);
        }
        return events;
    }
}