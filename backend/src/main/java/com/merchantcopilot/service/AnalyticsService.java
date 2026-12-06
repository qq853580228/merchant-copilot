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

    public SalesSummary getSummary(int days) {
        Range current = currentRange(days);
        Range previous = previousRange(current);
        SalesAggregate cur = nonNull(mapper.summary(current.start(), current.end()));
        SalesAggregate prev = nonNull(mapper.summary(previous.start(), previous.end()));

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

    public List<TrendPoint> getTrend(int days) {
        Range range = currentRange(days);
        return mapper.trend(range.start(), range.end());
    }

    public List<StoreRankingItem> getStores(int days, int limit) {
        Range range = currentRange(days);
        return mapper.stores(range.start(), range.end(), limit);
    }

    public List<ProductRankingItem> getProducts(int days, int limit) {
        Range range = currentRange(days);
        return mapper.products(range.start(), range.end(), limit);
    }

    public List<RegionItem> getRegions(int days) {
        Range range = currentRange(days);
        return mapper.regions(range.start(), range.end());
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
