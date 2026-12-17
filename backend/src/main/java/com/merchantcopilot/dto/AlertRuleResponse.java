package com.merchantcopilot.dto;

import java.math.BigDecimal;
import java.time.Instant;

/** 告警规则出参（T2.1，字段名前端已冻结） */
public record AlertRuleResponse(Long id, Long merchantId, String metric, BigDecimal threshold,
        String direction, Boolean enabled, Instant createdAt) {
}
