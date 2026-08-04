package com.blog.api.service;

import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Base64;
import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 内存型算术验证码服务。
 *
 * <p>挑战具有短 TTL、一次性消费语义，并对签发与验证分别限速。它适合单实例或
 * 会话固定的基础部署；多实例若需全局一致，应把 challenge 与计数迁移到 Redis。</p>
 */
@Service
public class CaptchaService {
    private static final long EXPIRES_MS = Duration.ofMinutes(5).toMillis();
    private static final long RATE_WINDOW_MS = Duration.ofMinutes(10).toMillis();
    private final SecureRandom random = new SecureRandom();
    private final Map<String, Challenge> challenges = new ConcurrentHashMap<>();
    private final Map<String, Deque<Long>> deviceIssueAttempts = new ConcurrentHashMap<>();
    private final Map<String, Deque<Long>> networkIssueAttempts = new ConcurrentHashMap<>();
    private final Map<String, Deque<Long>> deviceRegisterAttempts = new ConcurrentHashMap<>();
    private final Map<String, Deque<Long>> networkRegisterAttempts = new ConcurrentHashMap<>();

    public CaptchaPayload issue(String clientId, String remoteAddress) {
        if (!allow(deviceIssueAttempts, clientId, 20)) {
            throw new IllegalStateException("验证码请求过于频繁，请稍后再试");
        }
        if (!allow(networkIssueAttempts, remoteAddress, 100)) {
            throw new IllegalStateException("当前网络的验证码请求过于频繁，请稍后再试");
        }
        cleanupExpired();
        int left = 10 + random.nextInt(40);
        int right = 1 + random.nextInt(9);
        boolean subtract = random.nextBoolean();
        String expression = left + (subtract ? " − " : " + ") + right + " = ?";
        String answer = String.valueOf(subtract ? left - right : left + right);
        String id = UUID.randomUUID().toString();
        challenges.put(id, new Challenge(answer, clientId, System.currentTimeMillis() + EXPIRES_MS));
        return new CaptchaPayload(id, renderPng(expression), EXPIRES_MS / 1000);
    }

    public boolean verify(String id, String answer, String clientId, String remoteAddress) {
        if (!allow(deviceRegisterAttempts, clientId, 10)) {
            throw new IllegalStateException("注册尝试过于频繁，请 10 分钟后再试");
        }
        if (!allow(networkRegisterAttempts, remoteAddress, 50)) {
            throw new IllegalStateException("当前网络的注册尝试过于频繁，请 10 分钟后再试");
        }
        if (id == null || answer == null) return false;
        Challenge challenge = challenges.remove(id);
        return challenge != null
                && challenge.expiresAt() >= System.currentTimeMillis()
                && challenge.clientId().equals(clientId)
                && challenge.answer().equals(answer.trim());
    }

    private boolean allow(Map<String, Deque<Long>> buckets, String address, int limit) {
        String key = address == null ? "unknown" : address;
        long now = System.currentTimeMillis();
        Deque<Long> entries = buckets.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        synchronized (entries) {
            while (!entries.isEmpty() && entries.peekFirst() < now - RATE_WINDOW_MS) entries.removeFirst();
            if (entries.size() >= limit) return false;
            entries.addLast(now);
            if (buckets.size() > 10_000) {
                buckets.entrySet().removeIf(entry -> {
                    Deque<Long> values = entry.getValue();
                    synchronized (values) {
                        return values.isEmpty() || values.peekLast() < now - RATE_WINDOW_MS;
                    }
                });
            }
            return true;
        }
    }

    private void cleanupExpired() {
        long now = System.currentTimeMillis();
        challenges.entrySet().removeIf(entry -> entry.getValue().expiresAt() < now);
    }

    private String renderPng(String expression) {
        try {
            int width = 180, height = 58;
            BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
            Graphics2D graphics = image.createGraphics();
            graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            graphics.setPaint(new GradientPaint(0, 0, new Color(248, 244, 236), width, height, new Color(230, 224, 214)));
            graphics.fillRect(0, 0, width, height);
            for (int index = 0; index < 12; index++) {
                graphics.setColor(new Color(90 + random.nextInt(100), 80 + random.nextInt(100), 70 + random.nextInt(100), 90));
                graphics.drawLine(random.nextInt(width), random.nextInt(height), random.nextInt(width), random.nextInt(height));
            }
            graphics.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 25));
            graphics.setColor(new Color(53, 48, 42));
            AffineTransform original = graphics.getTransform();
            graphics.rotate((random.nextDouble() - .5) * .12, width / 2.0, height / 2.0);
            graphics.drawString(expression, 17, 38);
            graphics.setTransform(original);
            for (int index = 0; index < 80; index++) {
                graphics.setColor(new Color(110, 100, 90, 100));
                graphics.fillOval(random.nextInt(width), random.nextInt(height), 1 + random.nextInt(2), 1 + random.nextInt(2));
            }
            graphics.dispose();
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            ImageIO.write(image, "png", output);
            return "data:image/png;base64," + Base64.getEncoder().encodeToString(output.toByteArray());
        } catch (Exception exception) {
            throw new IllegalStateException("验证码生成失败", exception);
        }
    }

    private record Challenge(String answer, String clientId, long expiresAt) {}
    public record CaptchaPayload(String id, String image, long expiresIn) {}
}
