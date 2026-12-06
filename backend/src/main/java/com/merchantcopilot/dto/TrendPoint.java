package com.merchantcopilot.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

/** 销售趋势：按天聚合 */
public record TrendPoint(
        LocalDate date,
        BigDecimal salesAmount,
        BigDecimal profit,
        Integer orderCount) {
}
