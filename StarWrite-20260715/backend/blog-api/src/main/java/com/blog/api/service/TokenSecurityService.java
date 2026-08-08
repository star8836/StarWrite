package com.blog.api.service;

import io.jsonwebtoken.Claims;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Date;

@Slf4j
@Service
@RequiredArgsConstructor
public class TokenSecurityService {
    private final JdbcTemplate jdbcTemplate;

    public boolean isAllowed(Claims claims) {
        try {
            String jti = claims.getId();
            Long userId = Long.valueOf(claims.getSubject());
            Date issuedAt = claims.getIssuedAt();
            if (jti == null || issuedAt == null) return false;
            Integer activeUser = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user WHERE id = ? AND (is_banned = 0 OR is_banned IS NULL)", Integer.class, userId);
            if (activeUser == null || activeUser == 0) return false;
            Integer revoked = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM revoked_token WHERE jti = ? AND expires_at > NOW()", Integer.class, jti);
            if (revoked != null && revoked > 0) return false;
            return jdbcTemplate.query("SELECT valid_after FROM user_token_cutoff WHERE user_id = ?", rs -> {
                if (!rs.next()) return true;
                Timestamp cutoff = rs.getTimestamp(1);
                return cutoff == null || issuedAt.toInstant().isAfter(cutoff.toInstant());
            }, userId);
        } catch (Exception exception) {
            log.error("会话撤销状态校验失败，已拒绝本次请求", exception);
            return false;
        }
    }

    public void revoke(Claims claims) {
        if (claims == null || claims.getId() == null || claims.getExpiration() == null) return;
        jdbcTemplate.update("INSERT INTO revoked_token (jti, expires_at) VALUES (?, ?) ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at)",
                claims.getId(), Timestamp.from(claims.getExpiration().toInstant()));
        jdbcTemplate.update("DELETE FROM revoked_token WHERE expires_at <= NOW()");
    }

    @Transactional
    public void revokeAll(Long userId) {
        if (userId == null) return;
        jdbcTemplate.update("INSERT INTO user_token_cutoff (user_id, valid_after) VALUES (?, ?) ON DUPLICATE KEY UPDATE valid_after = VALUES(valid_after)",
                userId, Timestamp.from(Instant.now()));
    }
}
