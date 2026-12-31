package com.merchantcopilot.service;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import org.springframework.ai.tool.ToolCallback;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.security.core.context.SecurityContext;

import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.ai.ModelToolCall;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.Envelope;
import com.merchantcopilot.exception.ErrorCode;

/**
 * 单次流式请求的跨轮次状态（PRODUCT_PLAN 1.4）：
 * 正文/推理/token 累计跨工具轮次共享，pendingToolCalls 与 roundContent 按轮次消费。
 * 抽出为独立类以满足 ChatService 的 FileLength 硬上限。
 */
class ChatStreamState {

    final String conversationId;
    final String messageId;
    /** 本次生成代次：停止请求按代次精确取消，避免旧代次误伤重新生成的新一轮 */
    final String generationId;
    final String model;
    final String owner;
    final boolean thinking;
    final List<ToolCallback> toolCallbacks;
    final long startedNanos;
    /** stream() 入口（请求线程）捕获的登录上下文：工具在反应式线程执行时回填，供 MerchantContext 读取租户 */
    final SecurityContext securityContext;

    final StringBuilder answer = new StringBuilder();
    /** 当前轮次模型输出正文：轮次结束时作为带 tool_calls 的助手消息回灌上下文 */
    final StringBuilder roundContent = new StringBuilder();
    final StringBuilder reasoningSent = new StringBuilder();
    /** 当轮去重前缀：累计式流跨工具轮时旧全文会失配导致级联复读，故按轮重置 */
    final StringBuilder reasoningRoundSent = new StringBuilder();
    final AtomicLong ttftMs = new AtomicLong(-1);
    final AtomicLong reasoningMs = new AtomicLong(-1);
    final AtomicBoolean reasoningSeen = new AtomicBoolean();
    final AtomicBoolean finished = new AtomicBoolean();

    private final AtomicReference<Integer> roundPromptTokens = new AtomicReference<>();
    private final AtomicReference<Integer> roundCompletionTokens = new AtomicReference<>();
    private int totalPromptTokens;
    private int totalCompletionTokens;

    final List<ModelToolCall> pendingToolCalls = new ArrayList<>();
    /** 本条消息的工具调用轨迹（随 SSE tool_call 事件同步累计），终态时落库供历史回看 */
    final List<ChatEventPayloads.ToolCall> toolCallTrace = new ArrayList<>();

    private static final com.fasterxml.jackson.databind.ObjectMapper JSON_MAPPER =
            new com.fasterxml.jackson.databind.ObjectMapper();

    ChatStreamState(String conversationId, String messageId, String generationId, String model, String owner,
            boolean thinking, List<ToolCallback> toolCallbacks, long startedNanos, SecurityContext securityContext) {
        this.conversationId = conversationId;
        this.messageId = messageId;
        this.generationId = generationId;
        this.model = model;
        this.owner = owner;
        this.thinking = thinking;
        this.toolCallbacks = toolCallbacks == null ? List.of() : toolCallbacks;
        this.startedNanos = startedNanos;
        this.securityContext = securityContext;
    }

    /** 采集一轮模型输出：token 按轮次记账（轮末并入总计），正文/推理跨轮累计 */
    void capture(ModelChunk chunk) {
        if (chunk.promptTokens() != null) {
            roundPromptTokens.set(chunk.promptTokens());
        }
        if (chunk.completionTokens() != null) {
            roundCompletionTokens.set(chunk.completionTokens());
        }
        if (chunk.reasoning() != null && !chunk.reasoning().isBlank()) {
            reasoningSeen.set(true);
        }
        if (chunk.content() != null && !chunk.content().isEmpty()) {
            if (reasoningSeen.get()) {
                reasoningMs.compareAndSet(-1, elapsedMs());
            }
            ttftMs.compareAndSet(-1, elapsedMs());
            answer.append(chunk.content());
            roundContent.append(chunk.content());
        }
        if (!chunk.toolCalls().isEmpty()) {
            pendingToolCalls.addAll(chunk.toolCalls());
        }
    }

    /** 轮次结束：本轮 token 并入总计并清零，避免下一轮覆盖 */
    void foldRoundUsage() {
        if (roundPromptTokens.get() != null) {
            totalPromptTokens += roundPromptTokens.get();
            roundPromptTokens.set(null);
        }
        if (roundCompletionTokens.get() != null) {
            totalCompletionTokens += roundCompletionTokens.get();
            roundCompletionTokens.set(null);
        }
    }

    List<ModelToolCall> drainToolCalls() {
        List<ModelToolCall> calls = List.copyOf(pendingToolCalls);
        pendingToolCalls.clear();
        return calls;
    }

    ServerSentEvent<Object> doneEvent() {
        return event("done", new ChatEventPayloads.Done(messageId, "done", durationMs(),
                ttftOrNull(), measuredReasoningOrNull(), totalPromptTokens, totalCompletionTokens));
    }

    ServerSentEvent<Object> errorEvent(int code, String message) {
        return ServerSentEvent.<Object>builder(new Envelope(code, null, message)).event("error").build();
    }

    ServerSentEvent<Object> toolCallEvent(ModelToolCall call, String status) {
        ChatEventPayloads.ToolCall payload = ChatEventPayloads.ToolCall.of(call.name(), status, null);
        toolCallTrace.add(payload);
        return event("tool_call", payload);
    }

    /** 落库用轨迹 JSON：无工具调用返回 null（列保持 NULL），序列化失败不影响生成主流程 */
    String persistedToolCallsJson() {
        if (toolCallTrace.isEmpty()) {
            return null;
        }
        try {
            return JSON_MAPPER.writeValueAsString(toolCallTrace);
        } catch (Exception ignored) {
            return null;
        }
    }

    long durationMs() {
        return elapsedMs();
    }

    Long ttftOrNull() {
        long value = ttftMs.get();
        return value < 0 ? null : value;
    }

    /** 没有推理内容时返回 null；推理已开始但没有正文（中断）时按当前耗时计算 */
    Long measuredReasoningOrNull() {
        if (!reasoningSeen.get()) {
            return null;
        }
        long value = reasoningMs.get();
        return value < 0 ? elapsedMs() : value;
    }

    /** 思考过程全文：reasoningSent 累计了所有已发送的推理片段，无推理内容时落 NULL */
    String persistedReasoning() {
        return reasoningSeen.get() ? reasoningSent.toString() : null;
    }

    /** 新一轮模型流开始：重置去重前缀（reasoningSent 全文仍跨轮累计供落库） */
    void beginRound() {
        reasoningRoundSent.setLength(0);
    }

    /**
     * 兼容两种推理流：累计式（每块都是完整思考内容）与增量式。
     * 累计式通过已发送前缀去重，避免前端重复展示。
     */
    String reasoningDelta(String reasoning) {
        if (reasoning == null || reasoning.isBlank()) {
            return null;
        }
        String previous = reasoningRoundSent.toString();
        String delta = reasoning.startsWith(previous) ? reasoning.substring(previous.length()) : reasoning;
        if (delta.isEmpty()) {
            return null;
        }
        reasoningSent.append(delta);
        reasoningRoundSent.append(delta);
        return delta;
    }

    private long elapsedMs() {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
    }

    private static ServerSentEvent<Object> event(String name, Object data) {
        return ServerSentEvent.<Object>builder(new Envelope(ErrorCode.SUCCESS.getCode(), data, "OK"))
                .event(name).build();
    }
}
