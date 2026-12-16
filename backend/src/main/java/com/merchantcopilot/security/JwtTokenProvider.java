package com.merchantcopilot.security;

import com.merchantcopilot.config.AuthProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

/** JWT 签发与解析：access / refresh 双 token，HS256 签名 */
@Component
public class JwtTokenProvider {

    private static final String CLAIM_USERNAME = "username";
    private static final String CLAIM_TYPE = "type";
    private static final String CLAIM_MERCHANT_ID = "merchantId";
    private static final String TYPE_ACCESS = "access";
    private static final String TYPE_REFRESH = "refresh";
    /** HS256 要求密钥至少 256 bit（32 字节） */
    private static final int MIN_SECRET_BYTES = 32;

    private final SecretKey key;
    private final AuthProperties.Jwt jwt;

    public JwtTokenProvider(AuthProperties authProperties) {
        this.jwt = authProperties.getJwt();
        byte[] secretBytes = jwt.getSecret().getBytes(StandardCharsets.UTF_8);
        if (secretBytes.length < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "app.auth.jwt.secret 长度不足：需要至少 " + MIN_SECRET_BYTES + " 字节，当前 " + secretBytes.length);
        }
        this.key = Keys.hmacShaKeyFor(secretBytes);
    }

    public String generateAccessToken(Long userId, String username, Long merchantId) {
        return build(userId, username, TYPE_ACCESS, jwt.getAccessTokenTtl().toSeconds(), merchantId);
    }

    public String generateRefreshToken(Long userId) {
        return build(userId, null, TYPE_REFRESH, jwt.getRefreshTokenTtl().toSeconds(), null);
    }

    private String build(Long userId, String username, String type, long ttlSeconds, Long merchantId) {
        Instant now = Instant.now();
        var builder = Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(String.valueOf(userId))
                .claim(CLAIM_USERNAME, username)
                .claim(CLAIM_TYPE, type)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusSeconds(ttlSeconds)));
        // 平台管理员 merchantId=null：不写 claim（与部署前的旧 token 同形，均按管理员分支处理）
        if (merchantId != null) {
            builder.claim(CLAIM_MERCHANT_ID, merchantId);
        }
        return builder.signWith(key).compact();
    }

    /** 解析并校验签名与有效期；失败返回 null */
    public Claims parse(String token) {
        try {
            return Jwts.parser()
                    .verifyWith(key)
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
        } catch (JwtException | IllegalArgumentException ex) {
            return null;
        }
    }

    public boolean isAccessToken(Claims claims) {
        return TYPE_ACCESS.equals(claims.get(CLAIM_TYPE, String.class));
    }

    public boolean isRefreshToken(Claims claims) {
        return TYPE_REFRESH.equals(claims.get(CLAIM_TYPE, String.class));
    }

    public Long getUserId(Claims claims) {
        return Long.valueOf(claims.getSubject());
    }

    public String getUsername(Claims claims) {
        return claims.get(CLAIM_USERNAME, String.class);
    }

    /** 商户ID；缺失（平台管理员或旧 token）返回 null */
    public Long getMerchantId(Claims claims) {
        Object value = claims.get(CLAIM_MERCHANT_ID);
        if (value == null) {
            return null;
        }
        if (value instanceof Number number) {
            return number.longValue();
        }
        return Long.valueOf(value.toString());
    }
}
