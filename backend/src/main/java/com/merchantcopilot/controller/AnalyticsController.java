package com.merchantcopilot.controller;

import com.merchantcopilot.dto.ProductRankingItem;
import com.merchantcopilot.dto.RegionItem;
import com.merchantcopilot.dto.SalesSummary;
import com.merchantcopilot.dto.StoreRankingItem;
import com.merchantcopilot.dto.TrendPoint;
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
        return analyticsService.getSummary(days);
    }

    @GetMapping("/trend")
    public List<TrendPoint> trend(@RequestParam(defaultValue = "30") int days) {
        return analyticsService.getTrend(days);
    }

    @GetMapping("/stores")
    public List<StoreRankingItem> stores(@RequestParam(defaultValue = "30") int days,
                                         @RequestParam(defaultValue = "10") int limit) {
        return analyticsService.getStores(days, limit);
    }

    @GetMapping("/products")
    public List<ProductRankingItem> products(@RequestParam(defaultValue = "30") int days,
                                             @RequestParam(defaultValue = "10") int limit) {
        return analyticsService.getProducts(days, limit);
    }

    @GetMapping("/regions")
    public List<RegionItem> regions(@RequestParam(defaultValue = "30") int days) {
        return analyticsService.getRegions(days);
    }
}
