package com.merchantcopilot.dto;

import java.time.Instant;

/** 站内通知出参（T2.1，字段名前端已冻结）：read 为布尔语义 0/1 */
public record NotificationResponse(Long id, String title, String body, Boolean read, Instant createdAt) {
}
