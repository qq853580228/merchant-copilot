package com.merchantcopilot.service;

import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysUserMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * T0.1 多租户地基：演示商户播种、admin 归属商户 1、biz 演示数据打上 merchant_id=1
 * （设计见 docs/PRODUCT_PLAN.md 1.1 / 1.3）。
 */
// 独立 H2 库名：schema.sql 对共享库重复执行会报表已存在（参照 OpenAiConfigurationIntegrationTest）
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:tenant_schema_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class TenantSchemaIntegrationTest {

    @Autowired
    private SysUserMapper sysUserMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void demoMerchantSeeded() {
        String name = jdbcTemplate.queryForObject(
                "SELECT name FROM sys_merchant WHERE id = 1", String.class);
        assertThat(name).isEqualTo("演示商户");
    }

    @Test
    void adminUserBelongsToDemoMerchant() {
        SysUser admin = sysUserMapper.findByUsername("admin");
        assertThat(admin).isNotNull();
        assertThat(admin.getMerchantId()).isEqualTo(1L);
    }

    @Test
    void bizSeedDataOwnedByDemoMerchant() {
        Integer total = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_sales_daily", Integer.class);
        Integer owned = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_sales_daily WHERE merchant_id = 1", Integer.class);
        assertThat(total).isGreaterThan(0);
        assertThat(owned).isEqualTo(total);
    }
}
