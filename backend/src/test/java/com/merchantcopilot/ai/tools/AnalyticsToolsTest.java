package com.merchantcopilot.ai.tools;

import com.merchantcopilot.dto.ProductRankingItem;
import com.merchantcopilot.dto.SalesSummary;
import com.merchantcopilot.dto.StoreRankingItem;
import com.merchantcopilot.dto.TrendPoint;
import com.merchantcopilot.service.AnalyticsService;
import com.merchantcopilot.test.TestSecurity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** T1.1a：四个 @Tool 方法只做「取租户 → 调 service → 转 String」，断言透传正确 */
@ExtendWith(MockitoExtension.class)
class AnalyticsToolsTest {

    private static final LocalDate FROM = LocalDate.of(2026, 1, 1);
    private static final LocalDate TO = LocalDate.of(2026, 1, 31);
    private static final Long MERCHANT_ID = 42L;

    @Mock
    private AnalyticsService analyticsService;

    @InjectMocks
    private AnalyticsTools tools;

    @AfterEach
    void clearContext() {
        TestSecurity.clear();
    }

    @Test
    void getSalesSummary_passesMerchantAndDates_returnsJson() {
        TestSecurity.setCurrentUser(1L, "admin", MERCHANT_ID, "biz_analytics");
        when(analyticsService.getSummary(FROM, TO, MERCHANT_ID))
                .thenReturn(new SalesSummary(BigDecimal.valueOf(420), BigDecimal.valueOf(80), 10,
                        BigDecimal.valueOf(42), 2, 3, null, null, null, null, null, null));

        String result = tools.getSalesSummary("2026-01-01", "2026-01-31");

        verify(analyticsService).getSummary(FROM, TO, MERCHANT_ID);
        assertThat(result).isNotEmpty().contains("salesAmount").contains("420");
    }

    @Test
    void getSalesTrend_passesMerchantAndDates_returnsNonEmpty() {
        TestSecurity.setCurrentUser(1L, "admin", MERCHANT_ID, "biz_analytics");
        when(analyticsService.getTrend(FROM, TO, MERCHANT_ID))
                .thenReturn(List.of(new TrendPoint(FROM, BigDecimal.valueOf(100), BigDecimal.valueOf(20), 5)));

        String result = tools.getSalesTrend("2026-01-01", "2026-01-31");

        verify(analyticsService).getTrend(FROM, TO, MERCHANT_ID);
        assertThat(result).isNotEmpty().contains("2026-01-01");
    }

    @Test
    void getStoreRanking_passesMerchantAndLimit_returnsNonEmpty() {
        TestSecurity.setCurrentUser(1L, "admin", MERCHANT_ID, "biz_analytics");
        when(analyticsService.getStores(FROM, TO, 10, MERCHANT_ID))
                .thenReturn(List.of(new StoreRankingItem(1L, "门店A", "华东", BigDecimal.valueOf(300),
                        BigDecimal.valueOf(60), 8)));

        String result = tools.getStoreRanking("2026-01-01", "2026-01-31");

        verify(analyticsService).getStores(FROM, TO, 10, MERCHANT_ID);
        assertThat(result).isNotEmpty().contains("门店A");
    }

    @Test
    void getProductRanking_passesMerchantAndLimit_returnsNonEmpty() {
        TestSecurity.setCurrentUser(1L, "admin", MERCHANT_ID, "biz_analytics");
        when(analyticsService.getProducts(FROM, TO, 10, MERCHANT_ID))
                .thenReturn(List.of(new ProductRankingItem(7L, "商品A", "饮品", 20, BigDecimal.valueOf(200),
                        BigDecimal.valueOf(40))));

        String result = tools.getProductRanking("2026-01-01", "2026-01-31");

        verify(analyticsService).getProducts(FROM, TO, 10, MERCHANT_ID);
        assertThat(result).isNotEmpty().contains("商品A");
    }
}
