package com.merchantcopilot.dto;

import java.math.BigDecimal;

/** 大区对比项 */
public record RegionItem(
        String region,
        BigDecimal salesAmount,
        BigDecimal profit) {
}
