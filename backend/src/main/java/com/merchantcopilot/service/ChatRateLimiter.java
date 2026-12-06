package com.merchantcopilot.service;

import com.merchantcopilot.exception.RateLimitExceededException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class ChatRateLimiter {

    private static final DefaultRedisScript<Long> SCRIPT = new DefaultRedisScript<>("""
            local current = redis.call('INCR', KEYS[1])
            if current == 1 then
                redis.call('EXPIRE', KEYS[1], ARGV[2])
            end
            if current > tonumber(ARGV[1]) then
                return 0
            end
            return 1
            """, Long.class);

    private final StringRedisTemplate redisTemplate;
    private final boolean enabled;
    private final int maxRequests;
    private final long windowSeconds;

    public ChatRateLimiter(StringRedisTemplate redisTemplate,
            @Value("${app.chat.rate-limit.enabled:true}") boolean enabled,
            @Value("${app.chat.rate-limit.max-requests:10}") int maxRequests,
            @Value("${app.chat.rate-limit.window-seconds:60}") long windowSeconds) {
        this.redisTemplate = redisTemplate;
        this.enabled = enabled;
        this.maxRequests = maxRequests;
        this.windowSeconds = windowSeconds;
    }

    public void check(String owner) {
        if (!enabled) {
            return;
        }
        Long allowed = redisTemplate.execute(SCRIPT, List.of("merchant-copilot:chat-rate:" + owner),
                Integer.toString(maxRequests), Long.toString(windowSeconds));
        if (allowed == null) {
            throw new IllegalStateException("Redis 限流计数失败");
        }
        if (allowed == 0) {
            throw new RateLimitExceededException();
        }
    }
}
