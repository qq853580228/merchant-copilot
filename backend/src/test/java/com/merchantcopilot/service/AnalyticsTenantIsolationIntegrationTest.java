package com.merchantcopilot.service;

import com.merchantcopilot.dto.LoginResponse;
import com.merchantcopilot.dto.RegisterRequest;
import com.merchantcopilot.dto.SalesSummary;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T0.3 租户隔离核心测试（PRODUCT_PLAN 1.1）：两个商户的数据互不可见。
 * 与 AnalyticsIntegrationTest 共享同一 Spring 上下文与 H2 库（注解保持一致以命中上下文缓存），
 * 因此种子数据与注册用户会累积——断言全部按商户维度精确取值，不依赖执行顺序。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class AnalyticsTenantIsolationIntegrationTest {

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    @LocalServerPort
    private int port;
    @Autowired
    private AuthService authService;
    @Autowired
    private AnalyticsService analyticsService;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void merchantsCannotSeeEachOthersData() throws Exception {
        LoginResponse alice = register("iso_alice", "隔离甲商户");
        LoginResponse bob = register("iso_bob", "隔离乙商户");
        Long merchantA = merchantIdOf("iso_alice");
        Long merchantB = merchantIdOf("iso_bob");
        seedSales(merchantA, 9101, "甲店", "华北", 9201, "甲品", 100);
        seedSales(merchantB, 9102, "乙店", "西南", 9202, "乙品", 500);

        // 商户 A：只见自己的 100 元（不是 100+500+演示商户 420）
        HttpResponse<String> summaryA = get("/api/analytics/summary?days=7", alice.accessToken());
        assertThat(summaryA.statusCode()).isEqualTo(200);
        assertThat(decimal(summaryA.body(), "salesAmount")).isEqualByComparingTo("100");
        assertThat(integer(summaryA.body(), "storeCount")).isEqualTo(1);
        assertThat(integer(summaryA.body(), "productCount")).isEqualTo(1);

        HttpResponse<String> storesA = get("/api/analytics/stores?days=7&limit=10", alice.accessToken());
        assertThat(storesA.statusCode()).isEqualTo(200);
        assertThat(storesA.body()).contains("甲店").doesNotContain("乙店").doesNotContain("旗舰店");

        HttpResponse<String> productsA = get("/api/analytics/products?days=7&limit=10", alice.accessToken());
        assertThat(productsA.statusCode()).isEqualTo(200);
        assertThat(productsA.body()).contains("甲品").doesNotContain("乙品").doesNotContain("拿铁");

        HttpResponse<String> trendA = get("/api/analytics/trend?days=7", alice.accessToken());
        assertThat(trendA.statusCode()).isEqualTo(200);
        assertThat(trendA.body()).contains("\"salesAmount\":100");

        HttpResponse<String> regionsA = get("/api/analytics/regions?days=7", alice.accessToken());
        assertThat(regionsA.statusCode()).isEqualTo(200);
        assertThat(regionsA.body()).contains("华北").doesNotContain("西南").doesNotContain("华东");

        // 商户 B：只见自己的 500 元
        HttpResponse<String> summaryB = get("/api/analytics/summary?days=7", bob.accessToken());
        assertThat(summaryB.statusCode()).isEqualTo(200);
        assertThat(decimal(summaryB.body(), "salesAmount")).isEqualByComparingTo("500");

        HttpResponse<String> storesB = get("/api/analytics/stores?days=7&limit=10", bob.accessToken());
        assertThat(storesB.statusCode()).isEqualTo(200);
        assertThat(storesB.body()).contains("乙店").doesNotContain("甲店");
    }

    @Test
    void nullMerchantIdPlatformAdminSeesAllMerchants() {
        register("iso_carol", "隔离丙商户");
        register("iso_dave", "隔离丁商户");
        Long merchantC = merchantIdOf("iso_carol");
        Long merchantD = merchantIdOf("iso_dave");
        seedSales(merchantC, 9103, "丙店", "华北", 9203, "丙品", 700);
        seedSales(merchantD, 9104, "丁店", "西南", 9204, "丁品", 300);

        // 与 AnalyticsService 相同的 7 天窗口内全表合计（含演示商户与已注册商户）
        LocalDate start = LocalDate.now().minusDays(6);
        LocalDate end = LocalDate.now();
        BigDecimal dbTotal = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(sales_amount), 0) FROM biz_sales_daily "
                        + "WHERE sales_date BETWEEN ? AND ?",
                BigDecimal.class, start, end);

        // 平台管理员：merchantId=null → 不过滤，看到所有商户之和
        SalesSummary all = analyticsService.getSummary(7, null);
        assertThat(all.salesAmount()).isEqualByComparingTo(dbTotal);

        // 普通商户显式传自己的 merchantId → 只见自己
        assertThat(analyticsService.getSummary(7, merchantC).salesAmount()).isEqualByComparingTo("700");
        assertThat(analyticsService.getSummary(7, merchantD).salesAmount()).isEqualByComparingTo("300");
    }

    private LoginResponse register(String username, String merchantName) {
        return authService.register(new RegisterRequest(
                username, "pass123456", merchantName, null, null, merchantName));
    }

    private Long merchantIdOf(String username) {
        return jdbcTemplate.queryForObject(
                "SELECT merchant_id FROM sys_user WHERE username = ?", Long.class, username);
    }

    /** 门店/商品/当日销售各一行；显式 id 避免与共享库中的既有种子冲突 */
    private void seedSales(Long merchantId, long storeId, String storeName, String region,
                           long productId, String productName, int salesAmount) {
        jdbcTemplate.update(
                "INSERT INTO biz_store (id, merchant_id, store_code, store_name, region) VALUES (?, ?, ?, ?, ?)",
                storeId, merchantId, "T" + storeId, storeName, region);
        jdbcTemplate.update(
                "INSERT INTO biz_product (id, merchant_id, sku_code, product_name, category, price, cost) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?)",
                productId, merchantId, "P" + productId, productName, "测试", 10, 4);
        jdbcTemplate.update(
                "INSERT INTO biz_sales_daily (merchant_id, store_id, product_id, sales_date, "
                        + "sales_quantity, sales_amount, cost_amount, order_count) "
                        + "VALUES (?, ?, ?, CURRENT_DATE, 1, ?, 40, 1)",
                merchantId, storeId, productId, salesAmount);
    }

    private HttpResponse<String> get(String path, String token) throws Exception {
        return httpClient.send(HttpRequest.newBuilder()
                .uri(URI.create(apiUrl(path)))
                .header("Authorization", "Bearer " + token)
                .GET()
                .build(), HttpResponse.BodyHandlers.ofString());
    }

    private String apiUrl(String path) {
        return "http://localhost:" + port + path;
    }

    private static BigDecimal decimal(String body, String field) {
        Matcher matcher = Pattern.compile("\"" + field + "\":(-?[0-9.]+)").matcher(body);
        if (matcher.find()) {
            return new BigDecimal(matcher.group(1));
        }
        throw new AssertionError("响应缺少字段 " + field + ": " + body);
    }

    private static int integer(String body, String field) {
        Matcher matcher = Pattern.compile("\"" + field + "\":(-?[0-9]+)").matcher(body);
        if (matcher.find()) {
            return Integer.parseInt(matcher.group(1));
        }
        throw new AssertionError("响应缺少字段 " + field + ": " + body);
    }
}
