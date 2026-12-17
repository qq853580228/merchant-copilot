package com.merchantcopilot.dto;

import java.math.BigDecimal;

/** 告警规则创建/更新入参（T2.1）：metric ∈ summary|trend，direction ∈ lt|gt */
public record AlertRuleRequest(String metric, BigDecimal threshold, String direction, Boolean enabled) {
}
