package com.merchantcopilot.ai;

import com.merchantcopilot.model.MessageRole;

import java.util.List;

/**
 * 模型上下文消息。除正文/图片外携带工具调用三元组（PRODUCT_PLAN 1.4）：
 * ASSISTANT 轮带 toolCalls（模型发起的调用），TOOL 轮带 toolCallId/toolName（执行结果回灌）。
 * 仅存在于请求内上下文，不落库、不下发前端。
 */
public record ModelMessage(MessageRole role, String content, List<ModelImage> images,
        List<ModelToolCall> toolCalls, String toolCallId, String toolName) {

    public ModelMessage {
        images = images == null ? List.of() : List.copyOf(images);
        toolCalls = toolCalls == null ? List.of() : List.copyOf(toolCalls);
    }

    public ModelMessage(MessageRole role, String content) {
        this(role, content, List.of(), List.of(), null, null);
    }

    public ModelMessage(MessageRole role, String content, List<ModelImage> images) {
        this(role, content, images, List.of(), null, null);
    }

    /** 模型发起工具调用的助手轮次 */
    public static ModelMessage assistantToolCalls(String content, List<ModelToolCall> toolCalls) {
        return new ModelMessage(MessageRole.ASSISTANT, content, List.of(), toolCalls, null, null);
    }

    /** 工具执行结果轮次 */
    public static ModelMessage toolResult(ModelToolCall call, String result) {
        return new ModelMessage(MessageRole.TOOL, result, List.of(), List.of(), call.id(), call.name());
    }
}
