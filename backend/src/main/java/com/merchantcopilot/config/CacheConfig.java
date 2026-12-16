package com.merchantcopilot.config;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.merchantcopilot.sse.entity.StreamTask;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;

/** SSE 任务热缓存：maximumSize 取 app.ai.sse.buffer-size，TTL 取 task-ttl-minutes */
@Configuration
@ConditionalOnProperty(prefix = "app.ai.sse", name = "enabled", havingValue = "true", matchIfMissing = true)
public class CacheConfig {

    @Bean
    public Cache<String, StreamTask> streamTaskCache(AiProperties properties) {
        AiProperties.Sse sse = properties.getSse();
        return Caffeine.newBuilder()
                .maximumSize(sse.getBufferSize())
                .expireAfterAccess(Duration.ofMinutes(sse.getTaskTtlMinutes()))
                .build();
    }
}