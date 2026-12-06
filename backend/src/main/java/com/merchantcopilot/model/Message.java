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
    private Long durationMs;
    private Long ttftMs;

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
}
