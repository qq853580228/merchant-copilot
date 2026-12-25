package com.merchantcopilot.service;

import com.merchantcopilot.dto.ChangePasswordRequest;
import com.merchantcopilot.dto.LoginResponse;
import com.merchantcopilot.dto.RegisterRequest;
import com.merchantcopilot.exception.AuthException;
import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysUserMapper;
import com.merchantcopilot.security.JwtAuthFilter;
import com.merchantcopilot.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * T1.2 改密：旧密码错误被拒，正确则更新密码哈希（契约见 PRODUCT_PLAN 1.5）。
 */
// 独立 H2 库名：schema.sql 对共享库重复执行会报表已存在（参照 MerchantContextIntegrationTest）
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:t12_auth_pwd_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class AuthPasswordTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private SysUserMapper userMapper;

    @Autowired
    private JwtTokenProvider tokenProvider;

    @Autowired
    private JwtAuthFilter jwtAuthFilter;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void changePasswordRejectsWrongOldPassword() throws Exception {
        LoginResponse login = authService.register(
                new RegisterRequest("t12_wrong_old", "oldpass1234", null, null, null, null));
        authenticate(login);

        assertThatThrownBy(() -> authService.changePassword("wrong-pass-1", "newpass1234"))
                .isInstanceOf(AuthException.class);

        SysUser user = userMapper.findByUsername("t12_wrong_old");
        assertThat(passwordEncoder.matches("oldpass1234", user.getPasswordHash())).isTrue();
    }

    @Test
    void changePasswordUpdatesHashWhenOldPasswordCorrect() throws Exception {
        LoginResponse login = authService.register(
                new RegisterRequest("t12_ok", "oldpass1234", null, null, null, null));
        authenticate(login);

        authService.changePassword(new ChangePasswordRequest("oldpass1234", "newpass1234").oldPassword(),
                new ChangePasswordRequest("oldpass1234", "newpass1234").newPassword());

        SysUser user = userMapper.findByUsername("t12_ok");
        assertThat(passwordEncoder.matches("newpass1234", user.getPasswordHash())).isTrue();
        assertThat(passwordEncoder.matches("oldpass1234", user.getPasswordHash())).isFalse();
    }

    private void authenticate(LoginResponse login) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + login.accessToken());
        jwtAuthFilter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
    }
}
