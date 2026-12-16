package com.merchantcopilot.controller;

import com.merchantcopilot.dto.ProductRankingItem;
import com.merchantcopilot.dto.RegionItem;
import com.merchantcopilot.dto.SalesSummary;
import com.merchantcopilot.dto.StoreRankingItem;
import com.merchantcopilot.dto.TrendPoint;
import com.merchantcopilot.security.MerchantContext;
import com.merchantcopilot.service.AnalyticsService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 经营分析看板接口。类级别 @PreAuthorize 要求 biz_analytics 权限，
 * 无权限统一由 RestAccessDeniedHandler 返回 403。
 * 租户过滤：merchantId 从 MerchantContext 显式取（PRODUCT_PLAN 1.1），
 * 平台管理员为 null → 查询不过滤。
 */
@RestController
@RequestMapping("/api/analytics")
@PreAuthorize("hasAuthority('biz_analytics')")
public class AnalyticsController {

    private final AnalyticsService analyticsService;

    public AnalyticsController(AnalyticsService analyticsService) {
        this.analyticsService = analyticsService;
    }

    @GetMapping("/summary")
    public SalesSummary summary(@RequestParam(defaultValue = "30") int days) {
        return analyticsService.getSummary(clampDays(days), MerchantContext.current());
    }

    @GetMapping("/trend")
    public List<TrendPoint> trend(@RequestParam(defaultValue = "30") int days) {
        return analyticsService.getTrend(clampDays(days), MerchantContext.current());
    }

    @GetMapping("/stores")
    public List<StoreRankingItem> stores(@RequestParam(defaultValue = "30") int days,
                                         @RequestParam(defaultValue = "10") int limit) {
        return analyticsService.getStores(clampDays(days), clampLimit(limit), MerchantContext.current());
    }

    @GetMapping("/products")
    public List<ProductRankingItem> products(@RequestParam(defaultValue = "30") int days,
                                             @RequestParam(defaultValue = "10") int limit) {
        return analyticsService.getProducts(clampDays(days), clampLimit(limit), MerchantContext.current());
    }

    @GetMapping("/regions")
    public List<RegionItem> regions(@RequestParam(defaultValue = "30") int days) {
        return analyticsService.getRegions(clampDays(days), MerchantContext.current());
    }

    /** 约束统计区间 1~365 天，避免负数/超大值导致空区间或慢查询 */
    private static int clampDays(int days) {
        return Math.min(Math.max(days, 1), 365);
    }

    /** 约束排行条数 1~100，避免 LIMIT 负数导致 SQL 语法错误 */
    private static int clampLimit(int limit) {
        return Math.min(Math.max(limit, 1), 100);
    }
}
