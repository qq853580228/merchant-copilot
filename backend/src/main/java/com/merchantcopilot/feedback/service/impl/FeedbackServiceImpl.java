package com.merchantcopilot.feedback.service.impl;

import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.feedback.dto.FeedbackRequest;
import com.merchantcopilot.feedback.service.contract.FeedbackService;
import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.persistence.FeedbackMapper;
import com.merchantcopilot.persistence.MessageMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

/**
 * 落库 ai_message_feedback 表：(message_id, user_id) 唯一，重复提交走更新；
 * liked 为空表示用户主动撤销（取消点赞/点踩），删除已有记录。
 */
@Service
public class FeedbackServiceImpl implements FeedbackService {

    private final FeedbackMapper feedbackMapper;
    private final MessageMapper messageMapper;

    public FeedbackServiceImpl(FeedbackMapper feedbackMapper, MessageMapper messageMapper) {
        this.feedbackMapper = feedbackMapper;
        this.messageMapper = messageMapper;
    }

    @Override
    public void submit(Long userId, FeedbackRequest request) {
        Message message = messageMapper.findById(request.messageId());
        if (message == null || message.isDeleted()) {
            throw new ChatRequestException("反馈的消息不存在或已被删除");
        }
        if (message.getRole() != MessageRole.ASSISTANT) {
            throw new ChatRequestException("只能对 AI 回答提交反馈");
        }

        if (request.liked() == null) {
            feedbackMapper.delete(request.messageId(), userId);
            return;
        }

        int rating = request.liked() ? 1 : -1;
        String comment = request.reason();
        if (feedbackMapper.update(request.messageId(), userId, rating, comment) > 0) {
            return;
        }
        try {
            feedbackMapper.insert(request.messageId(), userId, rating, comment);
        } catch (DuplicateKeyException race) {
            // 并发首提撞唯一键：改走更新，保证 (message_id, user_id) 单条
            feedbackMapper.update(request.messageId(), userId, rating, comment);
        }
    }
}
