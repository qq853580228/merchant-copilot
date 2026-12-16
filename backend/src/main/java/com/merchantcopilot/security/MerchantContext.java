package com.merchantcopilot.security;

import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/**
 * 当前租户上下文：静态读取 SecurityContext 中 principal 的 merchantId（PRODUCT_PLAN 1.1）。
 * JwtAuthFilter 解析 token 后写入 principal，业务层经 {@link #current()} 读取。
 */
public final class MerchantContext {

    private MerchantContext() {
    }

    /**
     * 当前请求的商户ID。
     *
     * @return 商户ID；null = 平台管理员（租户不过滤分支，仅 admin 使用）
     * @throws AuthenticationCredentialsNotFoundException 未登录或登录已过期
     */
    public static Long current() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()
                || !(authentication.getPrincipal() instanceof UserPrincipal principal)) {
            throw new AuthenticationCredentialsNotFoundException("未登录或登录已过期");
        }
        return principal.getMerchantId();
    }
}
