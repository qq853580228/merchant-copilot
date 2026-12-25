package com.merchantcopilot.service;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T2.1 告警规则与站内通知（PRODUCT_PLAN 1.5）：
 * summary 规则命中生成未读通知并按同标题去重、gt 高阈值不命中、
 * markAllRead 持久化且租户隔离。
 */
// 独立 H2 库名：schema.sql 对共享库重复执行会报表已存在（参照 ImportServiceTest）
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:t21_alert_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class AlertServiceTest {

    @Autowired
    private AlertService alertService;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    /** 商户 1 有演示销售数据：lt 大阈值命中 → 1 条未读通知含阈值；再次检查去重仍为 1 条 */
    @Test
    void summaryLtRuleHitsOnceThenDedupes() {
        insertRule(1L, "summary", "999999999", "lt");

        alertService.checkAndNotify(1L);
        assertThat(unreadWithTitleCount(1L, "999999999")).isEqualTo(1);

        alertService.checkAndNotify(1L);
        assertThat(unreadWithTitleCount(1L, "999999999")).isEqualTo(1);
    }

    /** 商户 2 无销售数据（salesAmount=0）：gt 高阈值不命中 → 不生成通知 */
    @Test
    void summaryGtRuleWithHugeThresholdDoesNotHit() {
        insertRule(2L, "summary", "999999999", "gt");

        alertService.checkAndNotify(2L);

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_notification WHERE merchant_id = ? AND title LIKE ?",
                Integer.class, 2L, "%999999999%");
        assertThat(count).isZero();
    }

    /** markAllRead 后本商户全部已读（JdbcTemplate 回读确认持久化），另一商户未读不受影响 */
    @Test
    void markAllReadPersistsAndIsolatesTenants() {
        jdbcTemplate.update("INSERT INTO biz_notification (merchant_id, title, body) VALUES (?, ?, ?)",
                1L, "T21-c-m1", "通知一");
        jdbcTemplate.update("INSERT INTO biz_notification (merchant_id, title, body) VALUES (?, ?, ?)",
                2L, "T21-c-m2", "通知二");

        alertService.markAllRead(1L);

        Integer m1Unread = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_notification WHERE merchant_id = ? AND read = FALSE",
                Integer.class, 1L);
        assertThat(m1Unread).isZero();
        Boolean m2Read = jdbcTemplate.queryForObject(
                "SELECT read FROM biz_notification WHERE merchant_id = ? AND title = ?",
                Boolean.class, 2L, "T21-c-m2");
        assertThat(m2Read).isFalse();
    }

    private void insertRule(long merchantId, String metric, String threshold, String direction) {
        jdbcTemplate.update(
                "INSERT INTO biz_alert_rule (merchant_id, metric, threshold, direction, enabled) "
                        + "VALUES (?, ?, ?, ?, TRUE)",
                merchantId, metric, new BigDecimal(threshold), direction);
    }

    private int unreadWithTitleCount(long merchantId, String titlePart) {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_notification WHERE merchant_id = ? AND title LIKE ? AND read = FALSE",
                Integer.class, merchantId, "%" + titlePart + "%");
    }
}
