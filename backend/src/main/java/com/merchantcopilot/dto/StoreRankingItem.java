package com.merchantcopilot.dto;

import java.math.BigDecimal;

/** 门店销售排行项 */
public record StoreRankingItem(
        Long storeId,
        String storeName,
        String region,
        BigDecimal salesAmount,
        BigDecimal profit,
        Integer orderCount) {
}
