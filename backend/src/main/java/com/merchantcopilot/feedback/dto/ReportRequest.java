package com.merchantcopilot.feedback.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * 举报请求：targetType 为 MESSAGE（AI 回答 / 用户消息）或 CONVERSATION（整段对话）。
 * 分享页允许匿名提交，用户身份由控制器按登录态决定。
 */
public record ReportRequest(
        @NotBlank @Pattern(regexp = "MESSAGE|CONVERSATION") String targetType,
        @NotBlank String targetId,
        @NotBlank @Size(max = 64) String category,
        @Size(max = 500) String detail) {
}
