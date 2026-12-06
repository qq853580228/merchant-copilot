package com.merchantcopilot.dto;

import java.math.BigDecimal;

/** 商品销售排行项 */
public record ProductRankingItem(
        Long productId,
        String productName,
        String category,
        Integer salesQuantity,
        BigDecimal salesAmount,
        BigDecimal profit) {
}
