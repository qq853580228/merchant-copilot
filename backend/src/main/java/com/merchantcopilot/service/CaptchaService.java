package com.merchantcopilot.service;

import com.merchantcopilot.config.AuthProperties;
import com.merchantcopilot.dto.CaptchaResponse;
import com.merchantcopilot.exception.AuthException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;

/**
 * 图形验证码：生成 base64 PNG 图片，答案存 5 分钟（一次性）。
 * 默认存 Redis；local 零依赖模式（app.auth.captcha.store=memory）下退化为进程内存储。
 */
@Service
public class CaptchaService {

    private static final String KEY_PREFIX = "merchant-copilot:captcha:";
    private static final long TTL_SECONDS = 300;
    private static final int RANDOM_CODE_LENGTH = 4;
    private static final String CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int MEMORY_PURGE_THRESHOLD = 200;

    private final StringRedisTemplate redisTemplate;
    private final AuthProperties authProperties;
    private final Map<String, StoredCode> memoryStore = new ConcurrentHashMap<>();

    private record StoredCode(String answer, long expireAtMillis) {
        boolean expired(long now) {
            return now >= expireAtMillis;
        }
    }

    public CaptchaService(StringRedisTemplate redisTemplate, AuthProperties authProperties) {
        this.redisTemplate = redisTemplate;
        this.authProperties = authProperties;
    }

    public CaptchaResponse generate() {
        String captchaId = java.util.UUID.randomUUID().toString().replace("-", "");
        String devCode = authProperties.getDevVerificationCode();
        String answer = StringUtils.hasText(devCode) ? devCode : randomCode();
        if (useMemoryStore()) {
            if (memoryStore.size() >= MEMORY_PURGE_THRESHOLD) {
                purgeExpired();
            }
            memoryStore.put(captchaId,
                    new StoredCode(answer, System.currentTimeMillis() + TTL_SECONDS * 1000));
        } else {
            redisTemplate.opsForValue().set(KEY_PREFIX + captchaId, answer, TTL_SECONDS, TimeUnit.SECONDS);
        }
        return new CaptchaResponse(captchaId, drawImage(answer));
    }

    /** 校验验证码（一次性，校验后立即删除）；captcha 禁用时直接放行（仅测试环境） */
    public void verify(String captchaId, String captchaCode) {
        if (!authProperties.getCaptcha().isEnabled()) {
            return;
        }
        if (!StringUtils.hasText(captchaId) || !StringUtils.hasText(captchaCode)) {
            throw AuthException.badRequest("CAPTCHA_INVALID", "请输入验证码");
        }
        String answer = useMemoryStore()
                ? takeFromMemory(captchaId)
                : takeFromRedis(captchaId);
        if (answer == null) {
            throw AuthException.badRequest("CAPTCHA_EXPIRED", "验证码已过期，请刷新");
        }
        if (!answer.equalsIgnoreCase(captchaCode.trim())) {
            throw AuthException.badRequest("CAPTCHA_INVALID", "验证码错误");
        }
    }

    private boolean useMemoryStore() {
        return "memory".equalsIgnoreCase(authProperties.getCaptcha().getStore());
    }

    private String takeFromMemory(String captchaId) {
        StoredCode stored = memoryStore.remove(captchaId);
        if (stored == null || stored.expired(System.currentTimeMillis())) {
            return null;
        }
        return stored.answer();
    }

    private String takeFromRedis(String captchaId) {
        String key = KEY_PREFIX + captchaId;
        String stored = redisTemplate.opsForValue().get(key);
        if (stored != null) {
            redisTemplate.delete(key);
        }
        return stored;
    }

    private void purgeExpired() {
        long now = System.currentTimeMillis();
        memoryStore.entrySet().removeIf(entry -> entry.getValue().expired(now));
    }

    private static String randomCode() {
        StringBuilder sb = new StringBuilder(RANDOM_CODE_LENGTH);
        for (int i = 0; i < RANDOM_CODE_LENGTH; i++) {
            sb.append(CHARS.charAt(ThreadLocalRandom.current().nextInt(CHARS.length())));
        }
        return sb.toString();
    }

    private static String drawImage(String text) {
        int width = 26 * text.length() + 28;
        int height = 48;
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, width, height);
            g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 30));
            ThreadLocalRandom rnd = ThreadLocalRandom.current();
            for (int i = 0; i < text.length(); i++) {
                g.setColor(new Color(rnd.nextInt(110), rnd.nextInt(110), rnd.nextInt(140)));
                int x = 14 + i * 26;
                int y = 32 + rnd.nextInt(8);
                g.drawString(String.valueOf(text.charAt(i)), x, y);
            }
            for (int i = 0; i < 5; i++) {
                g.setColor(new Color(rnd.nextInt(180), rnd.nextInt(180), rnd.nextInt(200)));
                g.drawLine(rnd.nextInt(width), rnd.nextInt(height),
                        rnd.nextInt(width), rnd.nextInt(height));
            }
        } finally {
            g.dispose();
        }
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", baos);
            return "data:image/png;base64," + Base64.getEncoder().encodeToString(baos.toByteArray());
        } catch (IOException ex) {
            throw new UncheckedIOException("生成验证码图片失败", ex);
        }
    }
}
