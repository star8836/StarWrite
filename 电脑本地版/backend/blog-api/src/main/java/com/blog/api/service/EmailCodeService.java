package com.blog.api.service;

import com.blog.common.exception.BlogException;
import com.blog.service.redis.RedisService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Redis-backed, one-time email verification codes with multi-dimensional
 * abuse controls. No plaintext code is stored in Redis.
 */
@Service
public class EmailCodeService {
    private static final Duration CODE_TTL = Duration.ofMinutes(10);
    private static final Duration RESEND_WINDOW = Duration.ofSeconds(60);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final RedisService redis;
    private final RateLimitService rateLimit;
    private final MailDeliveryService mailDelivery;
    private final Map<String, LocalChallenge> localChallenges = new ConcurrentHashMap<>();

    @Value("${app.email.require-redis:false}")
    private boolean requireRedis;
    @Value("${app.email.code-secret:${JWT_SECRET:change-this-in-production}}")
    private String codeSecret;

    public EmailCodeService(RedisService redis,
                            RateLimitService rateLimit,
                            MailDeliveryService mailDelivery) {
        this.redis = redis;
        this.rateLimit = rateLimit;
        this.mailDelivery = mailDelivery;
    }

    public CodeIssued issue(Purpose purpose, String email, HttpServletRequest request) {
        String normalizedEmail = normalizeEmail(email);
        validateEmail(normalizedEmail);
        String ip = clientIp(request);
        String device = normalizedDevice(request.getHeader("X-Device-Id"));
        String emailKey = fingerprint("email", normalizedEmail);
        String ipKey = fingerprint("ip", ip);
        String deviceKey = fingerprint("device", device);

        // Burst, hourly and daily caps stop one actor from flooding one or many inboxes.
        rateLimit.check("email-code-cooldown-" + purpose.key, emailKey, 1, RESEND_WINDOW);
        rateLimit.check("email-code-email-hour-" + purpose.key, emailKey, 5, Duration.ofHours(1));
        rateLimit.check("email-code-email-day-" + purpose.key, emailKey, 15, Duration.ofDays(1));
        rateLimit.check("email-code-ip-hour", ipKey, 12, Duration.ofHours(1));
        rateLimit.check("email-code-ip-day", ipKey, 40, Duration.ofDays(1));
        rateLimit.check("email-code-device-hour", deviceKey, 8, Duration.ofHours(1));
        rateLimit.check("email-code-device-day", deviceKey, 24, Duration.ofDays(1));

        if (requireRedis && !redis.isAvailable()) {
            throw new BlogException(503, "验证码安全服务暂不可用，请稍后再试");
        }

        String code = "%06d".formatted(RANDOM.nextInt(1_000_000));
        String key = challengeKey(purpose, normalizedEmail);
        String hash = hash(purpose.key + ":" + normalizedEmail + ":" + code);
        if (redis.isAvailable()) {
            redis.setex(key, hash, CODE_TTL.toSeconds(), java.util.concurrent.TimeUnit.SECONDS);
        } else {
            localChallenges.put(key, new LocalChallenge(hash, System.currentTimeMillis() + CODE_TTL.toMillis()));
            pruneLocalChallenges();
        }

        MailDeliveryService.DeliveryResult delivery =
                mailDelivery.sendVerificationCode(normalizedEmail, code, purpose.label, (int) CODE_TTL.toMinutes());
        return new CodeIssued(MailDeliveryService.mask(normalizedEmail),
                CODE_TTL.toSeconds(), RESEND_WINDOW.toSeconds(), delivery.developmentCode());
    }

    public void verifyAndConsume(Purpose purpose, String email, String code) {
        String normalizedEmail = normalizeEmail(email);
        validateEmail(normalizedEmail);
        if (code == null || !code.matches("\\d{6}")) {
            throw new BlogException(400, "请输入 6 位邮箱验证码");
        }
        String emailKey = fingerprint("email", normalizedEmail);
        rateLimit.check("email-code-verify-" + purpose.key, emailKey, 8, Duration.ofMinutes(10));
        String key = challengeKey(purpose, normalizedEmail);
        String expected;
        if (redis.isAvailable()) {
            String current = redis.get(key);
            if (!constantTimeEquals(current, hash(purpose.key + ":" + normalizedEmail + ":" + code))) {
                throw new BlogException(400, "邮箱验证码错误或已失效");
            }
            expected = redis.getAndDelete(key);
        } else {
            if (requireRedis) throw new BlogException(503, "验证码安全服务暂不可用，请稍后再试");
            LocalChallenge challenge = localChallenges.get(key);
            if (challenge == null || challenge.expiresAt < System.currentTimeMillis() ||
                    !constantTimeEquals(challenge.hash, hash(purpose.key + ":" + normalizedEmail + ":" + code))) {
                throw new BlogException(400, "邮箱验证码错误或已失效");
            }
            expected = localChallenges.remove(key) == null ? null : challenge.hash;
        }
        if (expected == null) throw new BlogException(400, "邮箱验证码已被使用，请重新获取");
        rateLimit.clear("email-code-verify-" + purpose.key, emailKey);
    }

    public void trustLoginDevice(long userId, String deviceId) {
        String normalized = normalizedDevice(deviceId);
        if ("unknown".equals(normalized)) return;
        redis.setex("email-login:trusted:" + userId + ":" + fingerprint("device", normalized),
                "1", 30, java.util.concurrent.TimeUnit.DAYS);
    }

    public boolean isTrustedLoginDevice(long userId, String deviceId) {
        String normalized = normalizedDevice(deviceId);
        return !"unknown".equals(normalized) && Boolean.TRUE.equals(
                redis.exists("email-login:trusted:" + userId + ":" + fingerprint("device", normalized)));
    }

    public String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }

    private void validateEmail(String email) {
        if (email.length() > 254 ||
                !email.matches("^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$")) {
            throw new BlogException(400, "请输入有效的邮箱地址");
        }
    }

    private String challengeKey(Purpose purpose, String email) {
        return "email-code:" + purpose.key + ":" + fingerprint("email", email);
    }

    private String normalizedDevice(String deviceId) {
        if (deviceId == null || deviceId.isBlank() || deviceId.length() > 160) return "unknown";
        return deviceId.trim();
    }

    private String clientIp(HttpServletRequest request) {
        // Only trust proxy forwarding when the deployment proxy has overwritten the header.
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) return forwarded.split(",")[0].trim();
        return request.getRemoteAddr() == null ? "unknown" : request.getRemoteAddr();
    }

    private String fingerprint(String scope, String value) {
        return hash(scope + ":" + value).substring(0, 32);
    }

    private String hash(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(
                    (codeSecret + ":" + value).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private boolean constantTimeEquals(String left, String right) {
        if (left == null || right == null) return false;
        return MessageDigest.isEqual(left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
    }

    private void pruneLocalChallenges() {
        if (localChallenges.size() < 5_000) return;
        long now = System.currentTimeMillis();
        localChallenges.entrySet().removeIf(entry -> entry.getValue().expiresAt < now);
    }

    public enum Purpose {
        REGISTER("register", "注册"),
        LOGIN("login", "登录验证"),
        PASSWORD_RESET("password-reset", "找回密码"),
        CHANGE_EMAIL("change-email", "更换邮箱");

        private final String key;
        private final String label;
        Purpose(String key, String label) {
            this.key = key;
            this.label = label;
        }
    }

    public record CodeIssued(String maskedEmail, long expiresIn, long resendAfter, String developmentCode) {}
    private record LocalChallenge(String hash, long expiresAt) {}
}
