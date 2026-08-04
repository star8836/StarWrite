package com.blog.common.util;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;

@Slf4j
/**
 * JWT 签发与验签工具。
 *
 * <p>令牌包含用户身份、角色、签发/过期时间和唯一 JTI。生产必须配置高熵密钥；
 * 未配置时生成临时密钥方便本地启动，但重启会让已有会话失效。</p>
 */
@Component
public class JwtUtil {

    @Value("${jwt.secret:}")
    private String secret;

    @Value("${jwt.expiration:86400000}")
    private long expiration; // 默认24小时

    @PostConstruct
    public void initializeSecret() {
        if (secret != null && !secret.isBlank()) return;
        byte[] generated = new byte[48];
        new SecureRandom().nextBytes(generated);
        secret = Base64.getEncoder().encodeToString(generated);
        log.warn("未配置 JWT_SECRET，本次启动已使用临时随机密钥；重启后现有登录会话将失效");
    }

    private SecretKey getKey() {
        return Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    }

    public String generate(Long userId, String username, String role) {
        Date now = new Date();
        return Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(String.valueOf(userId))
                .claim("username", username)
                .claim("role", role)
                // JWT 标准 iat 只有秒级精度；毫秒签发时间用于与改密/封禁 cutoff 精确比较。
                .claim("iat_ms", now.getTime())
                .issuedAt(now)
                .expiration(new Date(now.getTime() + expiration))
                .signWith(getKey())
                .compact();
    }

    public Claims parse(String token) {
        return Jwts.parser()
                .verifyWith(getKey())
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public Long getUserId(String token) {
        return Long.parseLong(parse(token).getSubject());
    }

    public boolean isValid(String token) {
        try {
            parse(token);
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
