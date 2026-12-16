package com.merchantcopilot.feedback.service.contract;

import com.merchantcopilot.feedback.dto.FeedbackRequest;

/** 用户反馈闭环契约 */
public interface FeedbackService {

    void submit(Long userId, FeedbackRequest request);
}