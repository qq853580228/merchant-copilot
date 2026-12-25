package com.merchantcopilot.security;

import com.merchantcopilot.dto.LoginResponse;
import com.merchantcopilot.dto.RegisterRequest;
import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysUserMapper;
import com.merchantcopilot.service.AuthService;
import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * T0.2 注册建商户 + 租户上下文（设计见 docs/PRODUCT_PLAN.md 1.1）：
 * 注册后 sys_user.merchant_id 非空；token 解析后 MerchantContext 有值。
 */
// 独立 H2 库名：schema.sql 对共享库重复执行会报表已存在（参照 TenantSchemaIntegrationTest）
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:t02_merchant_ctx_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class MerchantContextIntegrationTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private SysUserMapper userMapper;

    @Autowired
    private JwtTokenProvider tokenProvider;

    @Autowired
    private JwtAuthFilter jwtAuthFilter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void registerBindsNewMerchantToUser() {
        LoginResponse response = authService.register(
                new RegisterRequest("t02_owner", "pass123456", "王五奶茶", null, null, "王五奶茶铺"));

        SysUser user = userMapper.findByUsername("t02_owner");
        assertThat(user).isNotNull();
        assertThat(user.getMerchantId()).isNotNull();

        String merchantName = jdbcTemplate.queryForObject(
                "SELECT name FROM sys_merchant WHERE id = ?", String.class, user.getMerchantId());
        assertThat(merchantName).isEqualTo("王五奶茶铺");

        // 登录签发的 access token 携带 merchantId
        Claims claims = tokenProvider.parse(response.accessToken());
        assertThat(claims).isNotNull();
        assertThat(tokenProvider.getMerchantId(claims)).isEqualTo(user.getMerchantId());
    }

    @Test
    void registerFallsBackToNicknameThenUsername() {
        authService.register(new RegisterRequest("t02_nick", "pass123456", " 街角小店 ", null, null, null));
        authService.register(new RegisterRequest("t02_plain", "pass123456", null, null, null, null));

        String byNickname = merchantNameOf("t02_nick");
        String byUsername = merchantNameOf("t02_plain");
        assertThat(byNickname).isEqualTo("街角小店");
        assertThat(byUsername).isEqualTo("t02_plain");
    }

    @Test
    void filterWritesMerchantIdIntoMerchantContext() throws Exception {
        String token = tokenProvider.generateAccessToken(4242L, "t02_token_user", 42L);
        runFilterWithToken(token);

        assertThat(MerchantContext.current()).isEqualTo(42L);
    }

    @Test
    void adminTokenYieldsNullMerchantContext() throws Exception {
        // 平台管理员 token：无 merchantId claim → current() = null（租户不过滤分支）
        String token = tokenProvider.generateAccessToken(1L, "admin", null);
        runFilterWithToken(token);

        assertThat(MerchantContext.current()).isNull();
    }

    @Test
    void unauthenticatedMerchantContextThrows() {
        SecurityContextHolder.clearContext();
        assertThatThrownBy(MerchantContext::current)
                .isInstanceOf(AuthenticationCredentialsNotFoundException.class);
    }

    private void runFilterWithToken(String token) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + token);
        jwtAuthFilter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
    }

    private String merchantNameOf(String username) {
        return jdbcTemplate.queryForObject(
                "SELECT m.name FROM sys_merchant m JOIN sys_user u ON u.merchant_id = m.id WHERE u.username = ?",
                String.class, username);
    }
}
