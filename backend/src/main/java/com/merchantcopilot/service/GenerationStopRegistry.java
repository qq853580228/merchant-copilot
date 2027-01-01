package com.merchantcopilot.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.util.StringUtils;
import reactor.core.Disposable;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * 后台生成的停止登记：用户主动「停止」既要取消生成订阅，也要等终态落库后再返回，
 * 否则前端停止后立刻回查会读到 streaming，误判为仍在生成并触发 /resume 续接。
 * 抽出为独立类以满足 ChatService 的 FileLength 硬上限。
 *
 * <p>每次生成登记一个代次 id（随 meta 下发给前端，「停止」按代次精确取消）：
 * 同一消息重新生成会登记新代次，迟到的旧停止请求必须被忽略，不能取消新一轮生成。
 */
class GenerationStopRegistry {

    private static final Logger log = LoggerFactory.getLogger(GenerationStopRegistry.class);

    /** 停止意图有效期：请求最终没能开始生成（如被限流拒绝）时超期失效，避免误杀后续生成 */
    private static final Duration INTENT_TTL = Duration.ofSeconds(30);

    /** 等待终态落库的上限：超时说明生成没真正开始，消息本身也未被改成 streaming */
    private static final Duration CONFIRM_TIMEOUT = Duration.ofMillis(1500);

    /** 消息 id → 当前生成代次；重新生成时被覆盖，用于判定停止请求是否已过期 */
    private final Map<String, String> currentGenerations = new ConcurrentHashMap<>();

    /** 消息 id → 停止意图（代次为 null 表示停止请求早于 meta 下发，作用于接下来登记的生成） */
    private final Map<String, StopIntent> stopIntents = new ConcurrentHashMap<>();

    /** 消息 id → 终态落库完成信号 */
    private final Map<String, CompletableFuture<Void>> terminalSignals = new ConcurrentHashMap<>();

    /** 消息 id → 运行中的生成订阅 */
    private final Map<String, Disposable> runningGenerations = new ConcurrentHashMap<>();

    /** 停止意图：记录时间 + 目标代次 */
    private record StopIntent(long requestedAt, String generationId) {
    }

    /**
     * 生成即将开始：登记新代次与终态信号，并返回代次 id（随 meta 下发）。
     * 同一消息可能紧接着发起新一轮生成，旧信号必须先唤醒，否则等待中的旧 /stop 只能干等超时。
     */
    String registerPending(String messageId) {
        String generationId = UUID.randomUUID().toString();
        currentGenerations.put(messageId, generationId);
        CompletableFuture<Void> previous = terminalSignals.put(messageId, new CompletableFuture<>());
        if (previous != null) {
            previous.complete(null);
        }
        return generationId;
    }

    /** 生成订阅已建立，供「停止」取消；旧代次的迟到登记直接忽略 */
    void registerGeneration(String messageId, String generationId, Disposable connection) {
        if (!isCurrent(messageId, generationId)) {
            return;
        }
        runningGenerations.put(messageId, connection);
    }

    /** 生成结束：只清理属于本代次的订阅与代次记录，避免旧代次收尾时抹掉新一轮 */
    void unregisterGeneration(String messageId, String generationId) {
        if (!isCurrent(messageId, generationId)) {
            return;
        }
        runningGenerations.remove(messageId);
        currentGenerations.remove(messageId, generationId);
    }

    /** 终态已落库：摘除信号并唤醒等待中的停止接口；旧代次的终态不能唤醒新一轮的等待者 */
    void confirmTerminal(String messageId, String generationId) {
        if (!isCurrent(messageId, generationId)) {
            return;
        }
        CompletableFuture<Void> signal = terminalSignals.remove(messageId);
        if (signal != null) {
            signal.complete(null);
        }
    }

    /** 记录用户主动停止的意图（页面刷新/关闭属于被动断开，不会走到这里） */
    void recordIntent(String messageId, String generationId) {
        long now = System.nanoTime();
        long ttlNanos = INTENT_TTL.toNanos();
        stopIntents.entrySet().removeIf(entry -> now - entry.getValue().requestedAt() > ttlNanos);
        stopIntents.put(messageId, new StopIntent(now, generationId));
    }

    /** 停止意图是否作用于指定代次：没有代次的意图（meta 前到达）对任意代次生效 */
    boolean hasIntent(String messageId, String generationId) {
        StopIntent intent = stopIntents.get(messageId);
        if (intent == null || System.nanoTime() - intent.requestedAt() > INTENT_TTL.toNanos()) {
            return false;
        }
        return intent.generationId() == null || intent.generationId().equals(generationId);
    }

    /** 消费停止意图：只清理本代次的目标，旧代次的收尾不能清掉新一轮的停止意图 */
    void clearIntent(String messageId, String generationId) {
        StopIntent intent = stopIntents.get(messageId);
        if (intent == null) {
            return;
        }
        if (intent.generationId() != null && !intent.generationId().equals(generationId)) {
            return;
        }
        stopIntents.remove(messageId);
    }

    /** 用户主动停止：记意图 → 等生成登记 → 取消生成订阅 → 等终态落库后再返回 */
    void stop(String messageId, String generationId) {
        if (!StringUtils.hasText(messageId)) {
            return;
        }
        if (generationId != null && !generationId.equals(currentGenerations.get(messageId))) {
            // 过期停止：目标代次已结束或被新一轮接管，此刻取消只会误伤新一轮生成
            log.debug("忽略过期停止请求: messageId={}, generationId={}", messageId, generationId);
            return;
        }
        recordIntent(messageId, generationId);
        // 停止早于 registerPending 到达：有界等待补上终态信号，不再立即返回
        CompletableFuture<Void> terminalSignal = awaitRegistration(messageId);
        Disposable connection = runningGenerations.remove(messageId);
        if (connection != null) {
            connection.dispose();
        }
        awaitTerminal(terminalSignal);
    }

    /** 未带代次的停止（老客户端）：按消息 id 处理，行为与加代次前一致 */
    void stop(String messageId) {
        stop(messageId, null);
    }

    /** 是否仍是当前代次：旧代次的迟到回调一律忽略 */
    private boolean isCurrent(String messageId, String generationId) {
        String current = currentGenerations.get(messageId);
        return current != null && current.equals(generationId);
    }

    /**
     * 等 registerPending 登记终态信号：停止早于生成登记时限内等待，
     * 超时仍未登记说明生成未真正开始，按旧行为直接返回。
     */
    private CompletableFuture<Void> awaitRegistration(String messageId) {
        CompletableFuture<Void> signal = terminalSignals.get(messageId);
        long deadline = System.nanoTime() + CONFIRM_TIMEOUT.toNanos();
        while (signal == null && System.nanoTime() < deadline) {
            try {
                Thread.sleep(10);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return null;
            }
            signal = terminalSignals.get(messageId);
        }
        return signal;
    }

    /** 等终态落库后再返回；无信号（登记超时，生成未开始）时直接返回 */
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
