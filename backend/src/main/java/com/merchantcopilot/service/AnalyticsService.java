package com.merchantcopilot.service;

import com.merchantcopilot.dto.ProductRankingItem;
import com.merchantcopilot.dto.RegionItem;
import com.merchantcopilot.dto.SalesAggregate;
import com.merchantcopilot.dto.SalesSummary;
import com.merchantcopilot.dto.StoreRankingItem;
import com.merchantcopilot.dto.TrendPoint;
import com.merchantcopilot.persistence.AnalyticsMapper;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;

/**
 * 经营分析看板聚合：所有日期区间在 Java 侧计算后作为参数传入，
 * 避免 MySQL/H2 日期函数方言差异，保证测试与生产行为一致。
 * 租户：merchantId 由调用方从 MerchantContext 显式传入（PRODUCT_PLAN 1.1），
 * null = 平台管理员不过滤。
 */
@Service
public class AnalyticsService {

    private final AnalyticsMapper mapper;

    public AnalyticsService(AnalyticsMapper mapper) {
        this.mapper = mapper;
    }

    private record Range(LocalDate start, LocalDate end) {
        long days() {
            return end.toEpochDay() - start.toEpochDay() + 1;
        }
    }

    private Range currentRange(int days) {
        LocalDate end = LocalDate.now();
        return new Range(end.minusDays(days - 1L), end);
    }

    private Range previousRange(Range current) {
        LocalDate prevEnd = current.start().minusDays(1);
        return new Range(prevEnd.minusDays(current.days() - 1), prevEnd);
    }

    public SalesSummary getSummary(int days, Long merchantId) {
        Range range = currentRange(days);
        return summaryInRange(range, merchantId);
    }

    /** 日期区间重载（PRODUCT_PLAN 1.4 工具调用）：环比上期为等长区间前置 */
    public SalesSummary getSummary(LocalDate from, LocalDate to, Long merchantId) {
        return summaryInRange(new Range(from, to), merchantId);
    }

    private SalesSummary summaryInRange(Range current, Long merchantId) {
        Range previous = previousRange(current);
        SalesAggregate cur = nonNull(mapper.summary(merchantId, current.start(), current.end()));
        SalesAggregate prev = nonNull(mapper.summary(merchantId, previous.start(), previous.end()));

        BigDecimal avgOrderValue = cur.orderCount() != null && cur.orderCount() > 0
                ? cur.salesAmount().divide(BigDecimal.valueOf(cur.orderCount()), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        return new SalesSummary(
                cur.salesAmount(),
                cur.profit(),
                cur.orderCount(),
                avgOrderValue,
                cur.storeCount(),
                cur.productCount(),
                prev.salesAmount(),
                prev.profit(),
                prev.orderCount(),
                growth(cur.salesAmount(), prev.salesAmount()),
                growth(cur.profit(), prev.profit()),
                growth(BigDecimal.valueOf(cur.orderCount()), BigDecimal.valueOf(prev.orderCount())));
    }

    public List<TrendPoint> getTrend(int days, Long merchantId) {
        Range range = currentRange(days);
        return mapper.trend(merchantId, range.start(), range.end());
    }

    public List<TrendPoint> getTrend(LocalDate from, LocalDate to, Long merchantId) {
        return mapper.trend(merchantId, from, to);
    }

    public List<StoreRankingItem> getStores(int days, int limit, Long merchantId) {
        Range range = currentRange(days);
        return mapper.stores(merchantId, range.start(), range.end(), limit);
    }

    public List<StoreRankingItem> getStores(LocalDate from, LocalDate to, int limit, Long merchantId) {
        return mapper.stores(merchantId, from, to, limit);
    }

    public List<ProductRankingItem> getProducts(int days, int limit, Long merchantId) {
        Range range = currentRange(days);
        return mapper.products(merchantId, range.start(), range.end(), limit);
    }

    public List<ProductRankingItem> getProducts(LocalDate from, LocalDate to, int limit, Long merchantId) {
        return mapper.products(merchantId, from, to, limit);
    }

    public List<RegionItem> getRegions(int days, Long merchantId) {
        Range range = currentRange(days);
        return mapper.regions(merchantId, range.start(), range.end());
    }

    private SalesAggregate nonNull(SalesAggregate aggregate) {
        if (aggregate == null) {
            return new SalesAggregate(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, 0, 0, 0);
        }
        return aggregate;
    }

    /** 环比增长率（%），保留 1 位小数；上期为 0 时返回 null（无法计算） */
    private BigDecimal growth(BigDecimal current, BigDecimal previous) {
        BigDecimal curr = current == null ? BigDecimal.ZERO : current;
        if (previous == null || previous.compareTo(BigDecimal.ZERO) == 0) {
            return null;
        }
        return curr.subtract(previous)
                .multiply(BigDecimal.valueOf(100))
                .divide(previous, 1, RoundingMode.HALF_UP);
    }
}
