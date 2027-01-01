package com.merchantcopilot.dto;

import java.util.List;

import com.merchantcopilot.rag.dto.RagSearchResult;

public class ChatEventPayloads {
    /**
     * 始流：返回 assistant 与 user 消息 ID + 模型 + 本次生成代次，为前端预留引用位置。
     * generationId 用于「停止」精确指向某一轮生成：同一消息重新生成时旧代次不可误伤新一轮。
     */
    public record Meta(
            String messageId,
            String userMessageId,
            String model,
            String generationId,
            List<Reference> references
    ) {
    }

    /** 思考过程增量 */
    public record Reasoning(String content) {
    }

    /** 思考开始标记（无载荷）：首个 reasoning 增量前发送 */
    public record ReasoningStart() {
    }

    /** 思考结束标记（无载荷）：思考完全结束时发送，前端据此折叠思考面板 */
    public record ReasoningEnd() {
    }

    /** 正文片段增量（去重处理后） */
    public record Delta(String content) {
    }

    /** 结果事件：包含最终状态、时长、token用量 */
    public record Done(
            String messageId,
            String status,
            long durationMs,
            Long ttftMs,
            Long reasoningMs,
            Integer promptTokens,
            Integer completionTokens
    ) {
    }

    /** 错误事件：前端展示错误提示 */
    public record Error(String message, String messageId, boolean retryable) {
    }

    /** tool_call 事件载荷（PRODUCT_PLAN §1.4 冻结契约）：status 仅 start/done，error 为 null 或简短错误串 */
    public record ToolCall(String type, String name, String status, String error) {
        public static ToolCall of(String name, String status, String error) {
            return new ToolCall("tool_call", name, status, error);
        }
    }

    /** RAG 知识库检索结果（来源文档+原文片段） */
    public record Reference(
            Long documentId,
            String sourcePath,
            int chunkIndex,
            String content,
            double score
    ) {
        public Reference(String documentId, String sourcePath, int chunkIndex,
                         String content, double score) {
            this(Long.valueOf(documentId), sourcePath, chunkIndex, content, score);
        }

        public static Reference from(RagSearchResult result) {
            return new Reference(
                    result.documentId(),
                    result.sourcePath(),
                    result.chunkIndex(),
                    result.content(),
                    result.score()
            );
        }
    }

    public static Meta metaFrom(List<RagSearchResult> references, String assistantId, String userMessageId,
            String model, String generationId) {
        return new Meta(
                assistantId,
                userMessageId,
                model,
                generationId,
                references.stream()
                        .map(Reference::from)
                        .toList()
        );
    }

    public static Meta metaFrom(String assistantId, String userMessageId, String model, String generationId) {
        return new Meta(assistantId, userMessageId, model, generationId, List.of());
    }
}