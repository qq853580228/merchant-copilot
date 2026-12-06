package com.merchantcopilot.dto;

import java.math.BigDecimal;

/** 看板顶部 KPI：本期值 + 上期值 + 环比增长率（%，null 表示上期为 0 无法计算） */
public record SalesSummary(
        BigDecimal salesAmount,
        BigDecimal profit,
        Integer orderCount,
        BigDecimal avgOrderValue,
        Integer storeCount,
        Integer productCount,
        BigDecimal prevSalesAmount,
        BigDecimal prevProfit,
        Integer prevOrderCount,
        BigDecimal salesGrowth,
        BigDecimal profitGrowth,
        BigDecimal orderGrowth) {
}
