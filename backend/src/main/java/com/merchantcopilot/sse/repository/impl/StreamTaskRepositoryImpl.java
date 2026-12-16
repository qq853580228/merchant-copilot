package com.merchantcopilot.sse.repository.impl;

import com.merchantcopilot.sse.entity.StreamTask;
import com.merchantcopilot.sse.repository.StreamTaskRepository;
import com.merchantcopilot.sse.repository.mapper.StreamTaskMapper;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;

@Repository
@ConditionalOnProperty(prefix = "app.ai.sse", name = "enabled", havingValue = "true", matchIfMissing = true)
public class StreamTaskRepositoryImpl implements StreamTaskRepository {

    private final StreamTaskMapper mapper;

    public StreamTaskRepositoryImpl(StreamTaskMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void insert(StreamTask task) {
        mapper.insert(task);
    }

    @Override
    public StreamTask findRunning(String conversationId) {
        return mapper.selectByConversationIdAndStatus(conversationId, StreamTask.RUNNING);
    }

    @Override
    public StreamTask findLatest(String conversationId) {
        return mapper.selectLatestByConversationId(conversationId);
    }

    @Override
    public void updateBuffer(Long id, String buffer) {
        mapper.updateBuffer(id, buffer);
    }

    @Override
    public void updateStatus(Long id, String status) {
        mapper.updateStatus(id, status);
    }

    @Override
    public void markDeletedBefore(LocalDateTime cutoff) {
        mapper.markDeletedBefore(cutoff);
    }
}