package com.merchantcopilot.sse.repository;

import com.merchantcopilot.sse.entity.StreamTask;

import java.time.LocalDateTime;

/** SSE 任务持久化契约：运行时逻辑不直接触碰 MyBatis */
public interface StreamTaskRepository {

    void insert(StreamTask task);

    StreamTask findRunning(String conversationId);

    StreamTask findLatest(String conversationId);

    void updateBuffer(Long id, String buffer);

    void updateStatus(Long id, String status);

    void markDeletedBefore(LocalDateTime cutoff);
}