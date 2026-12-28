package com.merchantcopilot.model;

import java.time.Instant;

public class Message {

    private String id;
    private String conversationId;
    private MessageRole role;
    private String content;
    private MessageStatus status;
    private String model;
    private Instant createdAt;
    /** 最近一次重新生成的开始时间；created_at 保持原值用于消息排序与分页 */
    private Instant regeneratedAt;
    private Long durationMs;
    private Long ttftMs;
    /** 思考耗时（毫秒），仅开启深度思考且有推理内容时有值 */
    private Long reasoningMs;
    /** 思考过程全文，仅开启深度思考且有推理内容时有值；刷新/分享后仍可回看 */
    private String reasoning;
    /** 附件元数据 JSON，仅用户消息使用 */
    private String attachments;
    /** RAG 引用 JSON（来源文档+原文片段），随助手消息持久化；刷新/分享后仍可回看 */
    private String ragRefs;
    /** 工具调用轨迹 JSON（name/status/error 数组），随助手消息持久化；刷新后仍可回看 */
    private String toolCalls;
    /** 生成失败的用户提示文案，仅失败终态有值；刷新后仍展示同一条报错 */
    private String errorMessage;
    /** 是否已被用户删除（软删除，仅用于在对话中展示删除痕迹） */
    private boolean deleted;

    public Message() {
    }

    public Message(String id, String conversationId, MessageRole role, String content, MessageStatus status,
            String model, Instant createdAt, Long durationMs, Long ttftMs) {
        this.id = id;
        this.conversationId = conversationId;
        this.role = role;
        this.content = content;
        this.status = status;
        this.model = model;
        this.createdAt = createdAt;
        this.durationMs = durationMs;
        this.ttftMs = ttftMs;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getConversationId() {
        return conversationId;
    }

    public void setConversationId(String conversationId) {
        this.conversationId = conversationId;
    }

    public MessageRole getRole() {
        return role;
    }

    public void setRole(MessageRole role) {
        this.role = role;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public MessageStatus getStatus() {
        return status;
    }

    public void setStatus(MessageStatus status) {
        this.status = status;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getRegeneratedAt() {
        return regeneratedAt;
    }

    public void setRegeneratedAt(Instant regeneratedAt) {
        this.regeneratedAt = regeneratedAt;
    }

    public Long getDurationMs() {
        return durationMs;
    }

    public void setDurationMs(Long durationMs) {
        this.durationMs = durationMs;
    }

    public Long getTtftMs() {
        return ttftMs;
    }

    public void setTtftMs(Long ttftMs) {
        this.ttftMs = ttftMs;
    }

    public Long getReasoningMs() {
        return reasoningMs;
    }

    public void setReasoningMs(Long reasoningMs) {
        this.reasoningMs = reasoningMs;
    }

    public String getReasoning() {
        return reasoning;
    }

    public void setReasoning(String reasoning) {
        this.reasoning = reasoning;
    }

    public String getAttachments() {
        return attachments;
    }

    public void setAttachments(String attachments) {
        this.attachments = attachments;
    }

    public String getRagRefs() {
        return ragRefs;
    }

    public void setRagRefs(String ragRefs) {
        this.ragRefs = ragRefs;
    }

    public String getToolCalls() {
        return toolCalls;
    }

    public void setToolCalls(String toolCalls) {
        this.toolCalls = toolCalls;
    }

    public String getErrorMessage() {
        return errorMessage;
    }

    public void setErrorMessage(String errorMessage) {
        this.errorMessage = errorMessage;
    }

    public boolean isDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }
}
