package com.merchantcopilot.test;

import com.merchantcopilot.security.UserPrincipal;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Arrays;
import java.util.List;

/** 测试专用：在当前线程设置/清理登录用户（供直接调用 Service 层使用） */
public final class TestSecurity {

    public static final Long TEST_USER_ID = 1L;
    public static final String TEST_USERNAME = "test-admin";

    private TestSecurity() {
    }

    public static void setCurrentUser() {
        setCurrentUser(TEST_USER_ID, TEST_USERNAME, "ROLE_admin", "biz_analytics",
                "ai_assistant", "ai_conversation", "ai_feedback");
    }

    public static void setCurrentUser(Long id, String username, String... authorities) {
        setCurrentUser(id, username, null, authorities);
    }

    /** 指定 merchantId 的登录态：用于验证工具/查询的租户隔离（null = 平台管理员不过滤） */
    public static void setCurrentUser(Long id, String username, Long merchantId, String... authorities) {
        List<SimpleGrantedAuthority> granted = Arrays.stream(authorities)
                .map(SimpleGrantedAuthority::new)
                .toList();
        UserPrincipal principal = new UserPrincipal(id, username, merchantId, granted);
        UsernamePasswordAuthenticationToken authentication =
                new UsernamePasswordAuthenticationToken(principal, null, granted);
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
    }

    public static void clear() {
        SecurityContextHolder.clearContext();
    }
}
