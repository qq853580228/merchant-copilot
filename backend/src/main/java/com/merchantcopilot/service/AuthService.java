package com.merchantcopilot.service;

import java.time.Duration;
import java.time.Instant;

import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import com.merchantcopilot.config.AuthProperties;
import com.merchantcopilot.dto.LoginRequest;
import com.merchantcopilot.dto.LoginResponse;
import com.merchantcopilot.dto.RefreshRequest;
import com.merchantcopilot.dto.RegisterRequest;
import com.merchantcopilot.dto.UserInfo;
import com.merchantcopilot.exception.AuthException;
import com.merchantcopilot.model.SysMerchant;
import com.merchantcopilot.model.SysRefreshToken;
import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysMerchantMapper;
import com.merchantcopilot.persistence.SysPermissionMapper;
import com.merchantcopilot.persistence.SysRefreshTokenMapper;
import com.merchantcopilot.persistence.SysRoleMapper;
import com.merchantcopilot.persistence.SysUserMapper;
import com.merchantcopilot.persistence.SysUserRoleMapper;
import com.merchantcopilot.security.CurrentUserService;
import com.merchantcopilot.security.JwtTokenProvider;

import io.jsonwebtoken.Claims;

@Service
public class AuthService {

    private static final String DEFAULT_ROLE_CODE = "operator";
    private static final String LOGIN_FAIL_KEY = "merchant-copilot:login-fail:";
    private static final String LOGIN_LOCK_KEY = "merchant-copilot:login-lock:";
    private static final long LOGIN_FAIL_LIMIT = 5;
    private static final Duration LOCK_WINDOW = Duration.ofSeconds(600);

    private final SysUserMapper userMapper;
    private final SysMerchantMapper merchantMapper;
    private final SysRoleMapper roleMapper;
    private final SysPermissionMapper permissionMapper;
    private final SysRefreshTokenMapper refreshTokenMapper;
    private final SysUserRoleMapper userRoleMapper;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider tokenProvider;
    private final CaptchaService captchaService;
    private final CurrentUserService currentUserService;
    private final AuthProperties authProperties;
    private final AlertService alertService;
    private final StringRedisTemplate redisTemplate;
    private final AuditLogService auditLogService;

    public AuthService(SysUserMapper userMapper,
                       SysMerchantMapper merchantMapper,
                       SysRoleMapper roleMapper,
                       SysPermissionMapper permissionMapper,
                       SysRefreshTokenMapper refreshTokenMapper,
                       SysUserRoleMapper userRoleMapper,
                       PasswordEncoder passwordEncoder,
                       JwtTokenProvider tokenProvider,
                       CaptchaService captchaService,
                       CurrentUserService currentUserService,
                       AuthProperties authProperties,
                       AlertService alertService,
                       StringRedisTemplate redisTemplate,
                       AuditLogService auditLogService) {
        this.userMapper = userMapper;
        this.merchantMapper = merchantMapper;
        this.roleMapper = roleMapper;
        this.permissionMapper = permissionMapper;
        this.refreshTokenMapper = refreshTokenMapper;
        this.userRoleMapper = userRoleMapper;
        this.passwordEncoder = passwordEncoder;
        this.tokenProvider = tokenProvider;
        this.captchaService = captchaService;
        this.currentUserService = currentUserService;
        this.authProperties = authProperties;
        this.alertService = alertService;
        this.redisTemplate = redisTemplate;
        this.auditLogService = auditLogService;
    }

    @Transactional
    public LoginResponse login(LoginRequest request) {
        captchaService.verify(request.captchaId(), request.captchaCode());
        if (isLoginLocked(request.username())) {
            throw new AuthException(HttpStatus.TOO_MANY_REQUESTS, "ACCOUNT_LOCKED",
                    "连续错误次数过多，账号已锁定 10 分钟");
        }
        SysUser user = userMapper.findByUsername(request.username());
        if (user == null) {
            recordLoginFailure(request.username());
            auditLogService.record(null, null, request.username(), "LOGIN_FAILED", null);
            throw AuthException.unauthorized("USER_NOT_FOUND", "用户名不存在");
        }
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            recordLoginFailure(request.username());
            auditLogService.record(null, null, request.username(), "LOGIN_FAILED", null);
            throw AuthException.unauthorized("INVALID_CREDENTIALS", "用户名或密码错误");
        }
        clearLoginFailure(request.username());
        if (user.getStatus() == null || user.getStatus() != 1) {
            throw AuthException.forbidden("USER_DISABLED", "账号已被禁用");
        }
        auditLogService.record(user.getMerchantId(), user.getId(), user.getUsername(), "LOGIN", null);
        userMapper.updateLastLogin(user.getId(), Instant.now());
        alertService.checkAndNotify(user.getMerchantId());
        return issueTokenPair(user);
    }

    private boolean isLoginLocked(String username) {
        try {
            return Boolean.TRUE.equals(redisTemplate.hasKey(LOGIN_LOCK_KEY + username));
        } catch (DataAccessException | IllegalStateException e) {
            return false;
        }
    }

    private void recordLoginFailure(String username) {
        try {
            String failKey = LOGIN_FAIL_KEY + username;
            Long count = redisTemplate.opsForValue().increment(failKey);
            if (count != null && count == 1L) {
                redisTemplate.expire(failKey, LOCK_WINDOW);
            }
            if (count != null && count >= LOGIN_FAIL_LIMIT) {
                redisTemplate.opsForValue().set(LOGIN_LOCK_KEY + username, "1", LOCK_WINDOW);
                redisTemplate.delete(failKey);
            }
        } catch (DataAccessException | IllegalStateException e) {
            // Redis 不可用时降级放行，保证登录主流程可用（与 ChatRateLimiter 一致）
        }
    }

    private void clearLoginFailure(String username) {
        try {
            redisTemplate.delete(LOGIN_FAIL_KEY + username);
        } catch (DataAccessException | IllegalStateException e) {
            // 降级：清理失败不影响登录
        }
    }

    @Transactional
    public LoginResponse register(RegisterRequest request) {
        captchaService.verify(request.captchaId(), request.captchaCode());
        if (userMapper.findByUsername(request.username()) != null) {
            throw AuthException.badRequest("USERNAME_TAKEN", "用户名已存在");
        }
        Instant now = Instant.now();

        // 注册即建商户：同一事务内创建 sys_merchant 并绑定到新用户（PRODUCT_PLAN 1.1）
        SysMerchant merchant = new SysMerchant();
        merchant.setName(resolveMerchantName(request));
        merchant.setStatus(1);
        merchant.setCreatedAt(now);
        merchantMapper.insert(merchant);

        SysUser user = new SysUser();
        user.setMerchantId(merchant.getId());
        user.setUsername(request.username());
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setNickname(StringUtils.hasText(request.nickname()) ? request.nickname().trim() : request.username());
        user.setStatus(1);
        user.setDeleted(0);
        user.setCreatedAt(now);
        user.setUpdatedAt(now);
        userMapper.insert(user);

        Long defaultRoleId = roleMapper.findIdByCode(DEFAULT_ROLE_CODE);
        if (defaultRoleId != null) {
            userRoleMapper.insert(user.getId(), defaultRoleId);
        }
        return issueTokenPair(user);
    }

    /** 商户名：merchantName 优先，兜底昵称，再兜底用户名（前端注册页暂未采集商户名） */
    private String resolveMerchantName(RegisterRequest request) {
        if (StringUtils.hasText(request.merchantName())) {
            return request.merchantName().trim();
        }
        if (StringUtils.hasText(request.nickname())) {
            return request.nickname().trim();
        }
        return request.username();
    }

    @Transactional
    public LoginResponse refresh(RefreshRequest request) {
        Claims claims = tokenProvider.parse(request.refreshToken());
        if (claims == null || !tokenProvider.isRefreshToken(claims)) {
            throw AuthException.unauthorized("INVALID_REFRESH_TOKEN", "无效的刷新令牌");
        }
        Long userId = tokenProvider.getUserId(claims);
        SysRefreshToken stored = refreshTokenMapper.findByToken(request.refreshToken());
        if (stored == null
                || (stored.getRevoked() != null && stored.getRevoked() == 1)
                || stored.getExpiresAt() == null
                || stored.getExpiresAt().isBefore(Instant.now())) {
            throw AuthException.unauthorized("REFRESH_TOKEN_EXPIRED", "登录已过期，请重新登录");
        }
        SysUser user = userMapper.findById(userId);
        if (user == null) {
            throw AuthException.unauthorized("INVALID_REFRESH_TOKEN", "用户不存在");
        }
        refreshTokenMapper.revokeById(stored.getId());
        return issueTokenPair(user);
    }

    public UserInfo me() {
        Long userId = currentUserService.currentUserId();
        SysUser user = userMapper.findById(userId);
        if (user == null) {
            throw AuthException.unauthorized("USER_NOT_FOUND", "用户不存在");
        }
        return buildUserInfo(user);
    }

    @Transactional
    public void changePassword(String oldPassword, String newPassword) {
        SysUser user = userMapper.findById(currentUserService.currentUserId());
        if (user == null) {
            throw AuthException.unauthorized("USER_NOT_FOUND", "用户不存在");
        }
        if (!passwordEncoder.matches(oldPassword, user.getPasswordHash())) {
            throw AuthException.unauthorized("INVALID_OLD_PASSWORD", "旧密码错误");
        }
        userMapper.updatePassword(user.getId(), passwordEncoder.encode(newPassword), Instant.now());
        auditLogService.record(user.getMerchantId(), user.getId(), user.getUsername(), "CHANGE_PASSWORD", null);
    }

    @Transactional
    public UserInfo updateProfile(String displayName, String avatar) {
        SysUser user = userMapper.findById(currentUserService.currentUserId());
        if (user == null) {
            throw AuthException.unauthorized("USER_NOT_FOUND", "用户不存在");
        }
        String nickname = displayName.trim();
        userMapper.updateNickname(user.getId(), nickname, Instant.now());
        user.setNickname(nickname);
        if (avatar != null) {
            userMapper.updateAvatar(user.getId(), avatar, Instant.now());
            user.setAvatar(avatar);
        }
        return buildUserInfo(user);
    }

    @Transactional
    public void logout(String refreshToken) {
        Long userId = currentUserService.currentUserId();
        if (StringUtils.hasText(refreshToken)) {
            SysRefreshToken stored = refreshTokenMapper.findByToken(refreshToken);
            if (stored != null && userId.equals(stored.getUserId())) {
                refreshTokenMapper.revokeById(stored.getId());
                return;
            }
        }
        refreshTokenMapper.revokeAllByUserId(userId);
    }

    private LoginResponse issueTokenPair(SysUser user) {
        String accessToken = tokenProvider.generateAccessToken(user.getId(), user.getUsername(), user.getMerchantId());
        String refreshToken = tokenProvider.generateRefreshToken(user.getId());

        SysRefreshToken token = new SysRefreshToken();
        token.setUserId(user.getId());
        token.setToken(refreshToken);
        token.setExpiresAt(Instant.now().plus(authProperties.getJwt().getRefreshTokenTtl()));
        token.setRevoked(0);
        token.setCreatedAt(Instant.now());
        refreshTokenMapper.insert(token);

        return new LoginResponse(accessToken, refreshToken, buildUserInfo(user));
    }

    private UserInfo buildUserInfo(SysUser user) {
        return new UserInfo(
                user.getId(),
                user.getUsername(),
                user.getNickname(),
                user.getAvatar(),
                roleMapper.findRoleCodesByUserId(user.getId()),
                permissionMapper.findPermissionCodesByUserId(user.getId()));
    }
}
