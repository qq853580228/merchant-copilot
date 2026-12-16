package com.merchantcopilot.security;

import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import com.merchantcopilot.persistence.SysPermissionMapper;
import com.merchantcopilot.persistence.SysRoleMapper;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** 从 Authorization: Bearer <token> 解析当前用户并写入 SecurityContext */
@Component
public class JwtAuthFilter extends OncePerRequestFilter {

    private static final String HEADER = "Authorization";
    private static final String PREFIX = "Bearer ";

    private final JwtTokenProvider tokenProvider;
    private final SysRoleMapper roleMapper;
    private final SysPermissionMapper permissionMapper;

    public JwtAuthFilter(JwtTokenProvider tokenProvider,
                         SysRoleMapper roleMapper,
                         SysPermissionMapper permissionMapper) {
        this.tokenProvider = tokenProvider;
        this.roleMapper = roleMapper;
        this.permissionMapper = permissionMapper;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain chain) throws ServletException, IOException {
        String token = resolveToken(request);
        if (StringUtils.hasText(token) && SecurityContextHolder.getContext().getAuthentication() == null) {
            Claims claims = tokenProvider.parse(token);
            if (claims != null && tokenProvider.isAccessToken(claims)) {
                Long userId = tokenProvider.getUserId(claims);
                String username = tokenProvider.getUsername(claims);
                Long merchantId = tokenProvider.getMerchantId(claims);
                UserPrincipal principal = new UserPrincipal(userId, username, merchantId, loadAuthorities(userId));
                UsernamePasswordAuthenticationToken authentication =
                        new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
                authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(authentication);
            }
        }
        chain.doFilter(request, response);
    }

    private List<SimpleGrantedAuthority> loadAuthorities(Long userId) {
        List<SimpleGrantedAuthority> authorities = new ArrayList<>();
        for (String roleCode : roleMapper.findRoleCodesByUserId(userId)) {
            authorities.add(new SimpleGrantedAuthority("ROLE_" + roleCode));
        }
        for (String permissionCode : permissionMapper.findPermissionCodesByUserId(userId)) {
            authorities.add(new SimpleGrantedAuthority(permissionCode));
        }
        return authorities;
    }

    private String resolveToken(HttpServletRequest request) {
        String header = request.getHeader(HEADER);
        if (StringUtils.hasText(header) && header.startsWith(PREFIX)) {
            return header.substring(PREFIX.length());
        }
        return null;
    }
}
