package com.merchantcopilot.feedback.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 点赞/点踩反馈：复用 ai_message_feedback 表；liked 为空表示撤销已有反馈 */
public record FeedbackRequest(
        @NotBlank String messageId,
        Boolean liked,
        @Size(max = 500) String reason) {
}
