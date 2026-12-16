package com.merchantcopilot.feedback.service.impl;

import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.feedback.dto.ReportRequest;
import com.merchantcopilot.feedback.service.contract.ReportService;
import com.merchantcopilot.model.Message;
import com.merchantcopilot.persistence.ConversationMapper;
import com.merchantcopilot.persistence.MessageMapper;
import com.merchantcopilot.persistence.ReportMapper;
import org.springframework.stereotype.Service;

/** 校验举报对象存在后落库 ai_report；消息级与会话级共用一张表 */
@Service
public class ReportServiceImpl implements ReportService {

    private final ReportMapper reportMapper;
    private final MessageMapper messageMapper;
    private final ConversationMapper conversationMapper;

    public ReportServiceImpl(ReportMapper reportMapper, MessageMapper messageMapper,
            ConversationMapper conversationMapper) {
        this.reportMapper = reportMapper;
        this.messageMapper = messageMapper;
        this.conversationMapper = conversationMapper;
    }

    @Override
    public void submit(Long userId, ReportRequest request) {
        switch (request.targetType()) {
            case "MESSAGE" -> {
                Message message = messageMapper.findById(request.targetId());
                if (message == null || message.isDeleted()) {
                    throw new ChatRequestException("被举报的消息不存在或已被删除");
                }
            }
            case "CONVERSATION" -> {
                if (conversationMapper.findById(request.targetId()) == null) {
                    throw new ConversationNotFoundException(request.targetId());
                }
            }
            default -> throw new ChatRequestException("无效的举报对象类型");
        }
        String detail = request.detail() == null || request.detail().isBlank() ? null : request.detail().trim();
        reportMapper.insert(request.targetType(), request.targetId(), request.category().trim(), detail, userId);
    }
}
