package com.merchantcopilot.service;

import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysRoleMapper;
import com.merchantcopilot.persistence.SysUserMapper;
import com.merchantcopilot.persistence.SysUserRoleMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 经营分析看板端到端测试：覆盖聚合正确性与 RBAC（有权限 200 / 无权限 403 / 匿名 401）。
 * 销售种子数据见 schema.sql，全部落在当天，断言值确定。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class AnalyticsIntegrationTest {

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    @LocalServerPort
    private int port;
    @Autowired
    private SysUserMapper sysUserMapper;
    @Autowired
    private SysRoleMapper sysRoleMapper;
    @Autowired
    private SysUserRoleMapper sysUserRoleMapper;
    @Autowired
    private PasswordEncoder passwordEncoder;

    private String adminToken;
    private String viewerToken;

    @BeforeEach
    void setUp() throws Exception {
        ensureViewerUser();
        adminToken = login("admin", "666666");
        viewerToken = login("viewer", "666666");
    }

    @Test
    void adminGetsAnalyticsAndAggregatesMatchSeedData() throws Exception {
        HttpResponse<String> summary = get("/api/analytics/summary?days=7", adminToken);
        assertThat(summary.statusCode()).isEqualTo(200);
        assertThat(decimal(summary.body(), "salesAmount")).isEqualByComparingTo("420");
        assertThat(decimal(summary.body(), "profit")).isEqualByComparingTo("260");
        assertThat(integer(summary.body(), "orderCount")).isEqualTo(27);
        assertThat(integer(summary.body(), "storeCount")).isEqualTo(2);
        assertThat(integer(summary.body(), "productCount")).isEqualTo(2);

        HttpResponse<String> trend = get("/api/analytics/trend?days=7", adminToken);
        assertThat(trend.statusCode()).isEqualTo(200);
        assertThat(trend.body()).contains("\"salesAmount\":420").contains("\"profit\":260");

        HttpResponse<String> stores = get("/api/analytics/stores?days=7&limit=10", adminToken);
        assertThat(stores.statusCode()).isEqualTo(200);
        assertThat(stores.body()).contains("旗舰店").contains("社区店");

        HttpResponse<String> regions = get("/api/analytics/regions?days=7", adminToken);
        assertThat(regions.statusCode()).isEqualTo(200);
        assertThat(regions.body()).contains("华东").contains("华南");

        HttpResponse<String> products = get("/api/analytics/products?days=7&limit=10", adminToken);
        assertThat(products.statusCode()).isEqualTo(200);
        assertThat(products.body()).contains("拿铁").contains("蛋挞");
    }

    @Test
    void viewerWithoutAnalyticsPermissionGets403() throws Exception {
        HttpResponse<String> response = get("/api/analytics/summary?days=7", viewerToken);
        assertThat(response.statusCode()).isEqualTo(403);
    }

    @Test
    void anonymousGets401() throws Exception {
        HttpResponse<String> response = httpClient.send(HttpRequest.newBuilder()
                .uri(URI.create(apiUrl("/api/analytics/summary?days=7")))
                .GET()
                .build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(401);
    }

    private void ensureViewerUser() {
        if (sysUserMapper.findByUsername("viewer") != null) {
            return;
        }
        SysUser viewer = new SysUser();
        viewer.setUsername("viewer");
        viewer.setPasswordHash(passwordEncoder.encode("666666"));
        viewer.setNickname("只读用户");
        viewer.setStatus(1);
        viewer.setDeleted(0);
        Instant now = Instant.now();
        viewer.setCreatedAt(now);
        viewer.setUpdatedAt(now);
        sysUserMapper.insert(viewer);
        Long viewerRoleId = sysRoleMapper.findIdByCode("viewer");
        if (sysUserRoleMapper.countByUserAndRole(viewer.getId(), viewerRoleId) == 0) {
            sysUserRoleMapper.insert(viewer.getId(), viewerRoleId);
        }
    }

    private HttpResponse<String> get(String path, String token) throws Exception {
        return httpClient.send(HttpRequest.newBuilder()
                .uri(URI.create(apiUrl(path)))
                .header("Authorization", "Bearer " + token)
                .GET()
                .build(), HttpResponse.BodyHandlers.ofString());
    }

    private String login(String username, String password) throws Exception {
        String body = String.format(
                "{\"username\":\"%s\",\"password\":\"%s\",\"captchaId\":\"test\",\"captchaCode\":\"test\"}",
                username, password);
        HttpResponse<String> response = httpClient.send(HttpRequest.newBuilder()
                .uri(URI.create(apiUrl("/api/auth/login")))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        Matcher matcher = Pattern.compile("\"accessToken\":\"([^\"]+)\"").matcher(response.body());
        if (matcher.find()) {
            return matcher.group(1);
        }
        throw new AssertionError("登录失败，响应缺少 accessToken: " + response.body());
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
