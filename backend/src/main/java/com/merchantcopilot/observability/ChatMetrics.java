package com.merchantcopilot.observability;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.springframework.stereotype.Component;

/**
 * 骨架：LLM 调用 / RAG 检索 / tool 调用 / SSE 任务 / 用户反馈指标。
 * 无侵入接入方案（后续实现）：spring-aop @Around 拦截 ChatModelClient.stream、
 * RagService.search 等契约方法；traceId 写入 MDC 贯穿链路日志。
 */
@Component
public class ChatMetrics {

    private final MeterRegistry meterRegistry;

    public ChatMetrics(MeterRegistry meterRegistry) {
        this.meterRegistry = meterRegistry;
    }

    public Timer.Sample startLlmTimer() {
        return Timer.start(meterRegistry);
    }

    public void stopLlmTimer(Timer.Sample sample) {
        sample.stop(Timer.builder("llm.stream.duration").register(meterRegistry));
    }

    public void countRagSearch(int hits) {
        Counter.builder("rag.search.calls").register(meterRegistry).increment();
        Counter.builder("rag.search.hits").register(meterRegistry).increment(hits);
    }

    public void countSseResume() {
        Counter.builder("sse.resume.calls").register(meterRegistry).increment();
    }

    public void countFeedback(boolean liked) {
        Counter.builder("ai.feedback").tag("liked", String.valueOf(liked)).register(meterRegistry).increment();
    }
}