package com.merchantcopilot.service;

import com.merchantcopilot.exception.RateLimitExceededException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class ChatRateLimiter {

    private static final Logger log = LoggerFactory.getLogger(ChatRateLimiter.class);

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
        try {
            Long allowed = redisTemplate.execute(SCRIPT, List.of("merchant-copilot:chat-rate:" + owner),
                    Integer.toString(maxRequests), Long.toString(windowSeconds));
            if (allowed == null) {
                log.warn("Redis 限流计数失败（返回空），本次请求放行");
                return;
            }
            if (allowed == 0) {
                throw new RateLimitExceededException();
            }
        } catch (RateLimitExceededException e) {
            throw e;
        } catch (DataAccessException | IllegalStateException e) {
            // Redis 不可用/连接失败时降级放行，保证聊天主流程不受限流组件影响
            log.warn("Redis 限流不可用（{}），本次请求放行", e.getClass().getSimpleName());
        }
    }
}
