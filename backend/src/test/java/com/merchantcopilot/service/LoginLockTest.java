package com.merchantcopilot.service;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.merchantcopilot.dto.LoginRequest;
import com.merchantcopilot.exception.AuthException;
import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysUserMapper;

/** T3.2 登录锁定：连错 5 次锁 10 分钟，第 6 次 429（Mockito 模拟 Redis 计数，不依赖外部实例） */
@ExtendWith(MockitoExtension.class)
class LoginLockTest {

    @Mock
    private StringRedisTemplate redisTemplate;
    @Mock
    private ValueOperations<String, String> valueOperations;
    @Mock
    private SysUserMapper userMapper;
    @Mock
    private CaptchaService captchaService;
    @Mock
    private AuditLogService auditLogService;
    @Mock
    private PasswordEncoder passwordEncoder;

    @InjectMocks
    private AuthService authService;

    private final Map<String, Long> failCounters = new HashMap<>();
    private final Map<String, Boolean> locks = new HashMap<>();

    @BeforeEach
    void setUp() {
        failCounters.clear();
        locks.clear();
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(redisTemplate.hasKey(anyString()))
                .thenAnswer(invocation -> locks.getOrDefault(invocation.getArgument(0), false));
        when(valueOperations.increment(anyString())).thenAnswer(invocation -> {
            String key = invocation.getArgument(0);
            return failCounters.merge(key, 1L, Long::sum);
        });
    }

    @Test
    void nonexistentUserReturnsUserNotFound() {
        when(userMapper.findByUsername("ghost")).thenReturn(null);

        AuthException failure = catchThrowableOfType(
                () -> authService.login(new LoginRequest("ghost", "any-password", "test", "test")),
                AuthException.class);
        assertThat(failure).isNotNull();
        assertThat(failure.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(failure.getCode()).isEqualTo("USER_NOT_FOUND");
        assertThat(failure.getMessage()).isEqualTo("用户名不存在");
    }

    @Test
    void fifthWrongPasswordLocksAccountAndSixthAttemptGets429() {
        SysUser existing = new SysUser();
        existing.setId(1L);
        existing.setUsername("locktest");
        existing.setPasswordHash("hashed");
        existing.setStatus(1);
        when(userMapper.findByUsername("locktest")).thenReturn(existing);
        doAnswer(invocation -> {
            locks.put(invocation.getArgument(0), true);
            return null;
        }).when(valueOperations).set(anyString(), anyString(), any(Duration.class));

        for (int i = 1; i <= 5; i++) {
            AuthException failure = catchThrowableOfType(() -> authService.login(request()), AuthException.class);
            assertThat(failure).isNotNull();
            assertThat(failure.getStatus()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(failure.getCode()).isEqualTo("INVALID_CREDENTIALS");
        }

        AuthException locked = catchThrowableOfType(() -> authService.login(request()), AuthException.class);
        assertThat(locked).isNotNull();
        assertThat(locked.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(locked.getCode()).isEqualTo("ACCOUNT_LOCKED");
    }

    private static LoginRequest request() {
        return new LoginRequest("locktest", "wrong-password", "test", "test");
    }
}
