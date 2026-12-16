package com.merchantcopilot.security;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.Collections;

/** 登录用户主体：id + 商户ID（null=平台管理员，PRODUCT_PLAN 1.1）+ 用户名 + 权限集合（角色编码 + 权限编码） */
public class UserPrincipal implements UserDetails {

    private final Long id;
    private final Long merchantId;
    private final String username;
    private final Collection<? extends GrantedAuthority> authorities;

    public UserPrincipal(Long id, String username, Collection<? extends GrantedAuthority> authorities) {
        this(id, username, null, authorities);
    }

    public UserPrincipal(Long id, String username, Long merchantId, Collection<? extends GrantedAuthority> authorities) {
        this.id = id;
        this.merchantId = merchantId;
        this.username = username;
        this.authorities = authorities == null ? Collections.emptyList() : authorities;
    }

    public Long getId() {
        return id;
    }

    /** 商户ID；null = 平台管理员 */
    public Long getMerchantId() {
        return merchantId;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return authorities;
    }

    @Override
    public String getPassword() {
        return "";
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return true;
    }
}
