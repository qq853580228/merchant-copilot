package com.merchantcopilot.dto;

import java.math.BigDecimal;

/** 单段时间内的销售聚合原始行（mapper 直接映射） */
public record SalesAggregate(
        BigDecimal salesAmount,
        BigDecimal costAmount,
        BigDecimal profit,
        Integer orderCount,
        Integer storeCount,
        Integer productCount) {
}
