package com.merchantcopilot.sse.entity;

import java.time.LocalDateTime;

/** SSE 流式任务：buffer 为未推送完成事件的 JSON 数组，SseEmitter/Flux 订阅本身不持久化 */
public class StreamTask {

    public static final String RUNNING = "RUNNING";
    public static final String COMPLETED = "COMPLETED";
    public static final String CANCELLED = "CANCELLED";

    private Long id;
    /** 与 ai_conversation.id 对齐：UUID 字符串，不是数字主键 */
    private String conversationId;
    private String status;
    private String buffer;
    private LocalDateTime createTime;
    private LocalDateTime updateTime;
    private Integer deleted;

    public static StreamTask running(String conversationId) {
        StreamTask task = new StreamTask();
        task.conversationId = conversationId;
        task.status = RUNNING;
        task.buffer = "[]";
        return task;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getConversationId() {
        return conversationId;
    }

    public void setConversationId(String conversationId) {
        this.conversationId = conversationId;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getBuffer() {
        return buffer;
    }

    public void setBuffer(String buffer) {
        this.buffer = buffer;
    }

    public LocalDateTime getCreateTime() {
        return createTime;
    }

    public void setCreateTime(LocalDateTime createTime) {
        this.createTime = createTime;
    }

    public LocalDateTime getUpdateTime() {
        return updateTime;
    }

    public void setUpdateTime(LocalDateTime updateTime) {
        this.updateTime = updateTime;
    }

    public Integer getDeleted() {
        return deleted;
    }

    public void setDeleted(Integer deleted) {
        this.deleted = deleted;
    }
}