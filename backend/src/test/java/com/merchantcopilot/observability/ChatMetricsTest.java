package com.merchantcopilot.observability;

import io.micrometer.core.instrument.Timer;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ChatMetricsTest {

    private final SimpleMeterRegistry registry = new SimpleMeterRegistry();
    private final ChatMetrics chatMetrics = new ChatMetrics(registry);

    @Test
    void stopLlmTimer_recordsTimerOnce() {
        Timer.Sample sample = chatMetrics.startLlmTimer();
        chatMetrics.stopLlmTimer(sample);
        assertEquals(1L, registry.get("llm.stream.duration").timer().count());
    }

    @Test
    void countRagSearch_incrementsCallsAndHits() {
        chatMetrics.countRagSearch(3);
        assertEquals(1.0, registry.get("rag.search.calls").counter().count());
        assertEquals(3.0, registry.get("rag.search.hits").counter().count());
    }

    @Test
    void countSseResume_and_countFeedback_incrementCounters() {
        chatMetrics.countSseResume();
        chatMetrics.countFeedback(true);
        assertEquals(1.0, registry.get("sse.resume.calls").counter().count());
        assertEquals(1.0, registry.get("ai.feedback").tag("liked", "true").counter().count());
    }
}
