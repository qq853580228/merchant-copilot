package com.merchantcopilot.service;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.Test;

/**
 * 停止登记的代次语义：每次生成登记一个代次，停止请求必须只作用于目标代次，
 * 否则「停止」刚响应又点重新生成时，迟到的旧停止会取消新一轮生成。
 */
class GenerationStopRegistryTest {

    private final GenerationStopRegistry registry = new GenerationStopRegistry();

    @Test
    void stopBeforeGenerationRegistersStillApplies() {
        // meta 未下发就点停止：没有代次，必须对接下来登记的生成生效
        registry.stop("m1");

        String generationId = registry.registerPending("m1");
        assertThat(registry.hasIntent("m1", generationId)).isTrue();
    }

    @Test
    void stopWithGenerationIdCancelsOnlyThatGeneration() {
        String generationId = registry.registerPending("m1");
        AtomicBoolean disposed = new AtomicBoolean();
        registry.registerGeneration("m1", generationId, () -> disposed.set(true));

        registry.stop("m1", generationId);

        assertThat(disposed).isTrue();
        assertThat(registry.hasIntent("m1", generationId)).isTrue();
    }

    @Test
    void staleStopFromPreviousGenerationDoesNotCancelNewGeneration() {
        String first = registry.registerPending("m1");
        registry.registerGeneration("m1", first, () -> { });
        registry.unregisterGeneration("m1", first);

        String second = registry.registerPending("m1");
        AtomicBoolean secondDisposed = new AtomicBoolean();
        registry.registerGeneration("m1", second, () -> secondDisposed.set(true));

        // 迟到的旧代次停止：目标代次已被新一轮接管，必须整体忽略
        registry.stop("m1", first);

        assertThat(secondDisposed).isFalse();
        assertThat(registry.hasIntent("m1", second)).isFalse();
    }

    @Test
    void staleGenerationCannotClearIntentOfNewGeneration() {
        String first = registry.registerPending("m1");
        String second = registry.registerPending("m1");
        registry.stop("m1", second);

        // 旧代次收尾：不能清掉新一代的停止意图
        registry.clearIntent("m1", first);
        assertThat(registry.hasIntent("m1", second)).isTrue();
    }

    @Test
    void stopBeforeRegistrationWaitsForTerminalState() throws Exception {
        // 停止早于登记：不得立即返回，必须等 registerPending 补上终态信号
        CompletableFuture<Void> stopDone = CompletableFuture.runAsync(() -> registry.stop("m1"));
        Thread.sleep(100);
        assertThat(stopDone).isNotDone();

        String generationId = registry.registerPending("m1");
        Thread.sleep(100);
        // 登记后仍等终态落库，confirmTerminal 才唤醒
        assertThat(stopDone).isNotDone();

        registry.confirmTerminal("m1", generationId);
        stopDone.get(3, TimeUnit.SECONDS);
    }
}
