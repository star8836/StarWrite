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

/**
 * JWT 的服务端撤销层。
 *
 * <p>JWT 本身无状态，本服务用 revoked_token 撤销单个 JTI，用 user_token_cutoff
 * 一次性截断某用户在指定时间前签发的全部令牌；封禁用户也会被实时拒绝。
 * 数据库检查失败时采用 fail-closed，避免安全存储故障反而放行会话。</p>
 */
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
            Number issuedAtMillis = claims.get("iat_ms", Number.class);
            Instant preciseIssuedAt = issuedAtMillis == null
                    ? issuedAt.toInstant()
                    : Instant.ofEpochMilli(issuedAtMillis.longValue());
            Integer activeUser = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM user WHERE id = ? AND (is_banned = 0 OR is_banned IS NULL)", Integer.class, userId);
            if (activeUser == null || activeUser == 0) return false;
            // 单令牌黑名单处理退出；用户级 cutoff 处理改密、封禁、删号等批量失效。
            Integer revoked = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM revoked_token WHERE jti = ? AND expires_at > NOW()", Integer.class, jti);
            if (revoked != null && revoked > 0) return false;
            return jdbcTemplate.query("SELECT valid_after FROM user_token_cutoff WHERE user_id = ?", rs -> {
                if (!rs.next()) return true;
                Timestamp cutoff = rs.getTimestamp(1);
                return cutoff == null || preciseIssuedAt.isAfter(cutoff.toInstant());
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
