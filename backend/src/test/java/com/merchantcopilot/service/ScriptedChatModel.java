package com.merchantcopilot.service;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.ai.ModelToolCall;
import reactor.core.publisher.Flux;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

/** 脚本化模型（PRODUCT_PLAN 1.7）：第 n 次调用返回预置 content 与可选 toolCalls，全程离线。 */
class ScriptedChatModel implements ChatModelClient {

    record Script(String content, List<ModelToolCall> toolCalls) {}

    private final Deque<Script> scripts = new ArrayDeque<>();
    /** 每次被调用时收到的上下文快照，按调用次序排列 */
    final List<List<ModelMessage>> invocations = new ArrayList<>();

    ScriptedChatModel enqueue(String content, ModelToolCall... toolCalls) {
        scripts.add(new Script(content, List.of(toolCalls)));
        return this;
    }

    @Override
    public String modelName() {
        return "scripted-chat-model";
    }

    @Override
    public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
        invocations.add(List.copyOf(messages));
        Script script = scripts.poll();
        if (script == null) {
            return Flux.error(new IllegalStateException("ScriptedChatModel 脚本已耗尽"));
        }
        return Flux.just(new ModelChunk(script.content(), 3, 4, null, script.toolCalls()));
    }
}
