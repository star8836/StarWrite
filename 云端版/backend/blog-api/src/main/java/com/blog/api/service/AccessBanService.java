package com.blog.api.service;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class AccessBanService {
    private final JdbcTemplate jdbcTemplate;

    public String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        String value = forwarded == null || forwarded.isBlank() ? request.getRemoteAddr() : forwarded.split(",", 2)[0].trim();
        return normalize(value, 45);
    }

    public String deviceId(HttpServletRequest request) {
        return normalize(request.getHeader("X-Device-Id"), 160);
    }

    public void recordIdentity(long userId, HttpServletRequest request) {
        jdbcTemplate.update("INSERT INTO user_access_identity (user_id, ip_address, device_id, updated_at) VALUES (?, ?, ?, NOW()) " +
                        "ON DUPLICATE KEY UPDATE ip_address=VALUES(ip_address), device_id=VALUES(device_id), updated_at=NOW()",
                userId, clientIp(request), deviceId(request));
    }

    public Map<String, Object> identity(long userId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT user_id AS userId, ip_address AS ipAddress, device_id AS deviceId, updated_at AS updatedAt FROM user_access_identity WHERE user_id=?", userId);
        return rows.isEmpty() ? Map.of("userId", userId) : rows.get(0);
    }

    public String blockedReason(HttpServletRequest request) {
        String ip = clientIp(request);
        String device = deviceId(request);
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM security_access_ban WHERE active=1 AND (expires_at IS NULL OR expires_at>NOW()) " +
                        "AND ((ban_type='ip' AND ban_value=?) OR (ban_type='device' AND ban_value=?))",
                Integer.class, ip, device);
        return count != null && count > 0 ? "当前IP或设备已被管理员封禁" : null;
    }

    public Map<String, Object> banUserIdentity(long userId, String type, Integer durationMinutes, String reason, long adminId) {
        if (!List.of("ip", "device").contains(type)) throw new IllegalArgumentException("不支持的封禁类型");
        Map<String, Object> identity = identity(userId);
        String key = "ip".equals(type) ? "ipAddress" : "deviceId";
        String value = normalize(identity.get(key) == null ? null : String.valueOf(identity.get(key)), "ip".equals(type) ? 45 : 160);
        if (value.isBlank()) throw new IllegalArgumentException("该用户尚无可用的" + ("ip".equals(type) ? "IP" : "设备") + "记录");
        LocalDateTime expires = durationMinutes == null || durationMinutes <= 0 ? null : LocalDateTime.now().plusMinutes(durationMinutes);
        jdbcTemplate.update("UPDATE security_access_ban SET active=0 WHERE ban_type=? AND ban_value=? AND active=1", type, value);
        jdbcTemplate.update("INSERT INTO security_access_ban (ban_type,ban_value,reason,expires_at,active,created_by) VALUES (?,?,?,?,1,?)",
                type, value, normalize(reason, 255), expires == null ? null : Timestamp.valueOf(expires), adminId);
        return Map.of("type", type, "value", value);
    }

    public List<Map<String, Object>> activeBans() {
        return jdbcTemplate.queryForList("SELECT b.id,b.ban_type AS banType,b.ban_value AS banValue,b.reason,b.expires_at AS expiresAt,b.created_at AS createdAt,b.created_by AS createdBy,u.nickname AS creatorName " +
                "FROM security_access_ban b LEFT JOIN user u ON u.id=b.created_by WHERE b.active=1 AND (b.expires_at IS NULL OR b.expires_at>NOW()) ORDER BY b.created_at DESC LIMIT 100");
    }

    public void revoke(long id) {
        jdbcTemplate.update("UPDATE security_access_ban SET active=0 WHERE id=?", id);
    }

    private String normalize(String value, int max) {
        if (value == null) return "";
        String result = value.trim();
        return result.length() > max ? result.substring(0, max) : result;
    }
}
