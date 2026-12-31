package com.merchantcopilot.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.util.StringUtils;
import reactor.core.Disposable;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * 后台生成的停止登记：用户主动「停止」既要取消生成订阅，也要等终态落库后再返回，
 * 否则前端停止后立刻回查会读到 streaming，误判为仍在生成并触发 /resume 续接。
 * 抽出为独立类以满足 ChatService 的 FileLength 硬上限。
 */
class GenerationStopRegistry {

    private static final Logger log = LoggerFactory.getLogger(GenerationStopRegistry.class);

    /** 停止意图有效期：请求最终没能开始生成（如被限流拒绝）时超期失效，避免误杀后续生成 */
    private static final Duration INTENT_TTL = Duration.ofSeconds(30);

    /** 等待终态落库的上限：超时说明生成没真正开始，消息本身也未被改成 streaming */
    private static final Duration CONFIRM_TIMEOUT = Duration.ofMillis(1500);

    /** 消息 id → 停止意图记录时间；刷新/关闭页面只中断连接，不会写入 */
    private final Map<String, Long> stopIntents = new ConcurrentHashMap<>();

    /** 消息 id → 终态落库完成信号 */
    private final Map<String, CompletableFuture<Void>> terminalSignals = new ConcurrentHashMap<>();

    /** 消息 id → 运行中的生成订阅 */
    private final Map<String, Disposable> runningGenerations = new ConcurrentHashMap<>();

    /** 生成即将开始：先登记终态信号，停止请求可能正好落在这之后、meta 下发之前 */
    void registerPending(String messageId) {
        terminalSignals.put(messageId, new CompletableFuture<>());
    }

    /** 生成订阅已建立，供「停止」取消 */
    void registerGeneration(String messageId, Disposable connection) {
        runningGenerations.put(messageId, connection);
    }

    void unregisterGeneration(String messageId) {
        runningGenerations.remove(messageId);
    }

    void unregisterGeneration(String messageId, Disposable connection) {
        runningGenerations.remove(messageId, connection);
    }

    /** 终态已落库：摘除信号并唤醒等待中的停止接口 */
    void confirmTerminal(String messageId) {
        CompletableFuture<Void> signal = terminalSignals.remove(messageId);
        if (signal != null) {
            signal.complete(null);
        }
    }

    /** 记录用户主动停止的意图（页面刷新/关闭属于被动断开，不会走到这里） */
    void recordIntent(String messageId) {
        long now = System.nanoTime();
        long ttlNanos = INTENT_TTL.toNanos();
        stopIntents.entrySet().removeIf(entry -> now - entry.getValue() > ttlNanos);
        stopIntents.put(messageId, now);
    }

    /** 停止意图是否仍有效；消费由 confirmTerminal / clearIntent 摘除 */
    boolean hasIntent(String messageId) {
        Long requestedAt = stopIntents.get(messageId);
        return requestedAt != null && System.nanoTime() - requestedAt <= INTENT_TTL.toNanos();
    }

    void clearIntent(String messageId) {
        stopIntents.remove(messageId);
    }

    /** 用户主动停止：记意图 → 取消生成订阅 → 等终态落库后再返回 */
    void stop(String messageId) {
        if (!StringUtils.hasText(messageId)) {
            return;
        }
        recordIntent(messageId);
        CompletableFuture<Void> terminalSignal = terminalSignals.get(messageId);
        Disposable connection = runningGenerations.remove(messageId);
        if (connection != null) {
            connection.dispose();
        }
        awaitTerminal(terminalSignal);
    }

    /**
     * 等终态落库后再返回：生成尚未登记（prepareChat 之前）时没有信号，直接返回——
     * 那时消息还没被改成 streaming，前端回查不会误判。
     */
    private void awaitTerminal(CompletableFuture<Void> terminalSignal) {
        if (terminalSignal == null) {
            return;
        }
        try {
            terminalSignal.get(CONFIRM_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (TimeoutException | ExecutionException e) {
            log.warn("停止生成后等待终态落库超时，前端回查可能仍读到 streaming");
        }
    }
}
