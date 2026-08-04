package com.blog.api.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Persistent quota checks for the single-node deployment.
 *
 * <p>Unlike the short-window in-memory rate limiter, these counters survive a
 * restart and make storage/publication limits enforceable on the database.</p>
 */
/**
 * 业务配额与反滥用服务。
 *
 * <p>按哈希后的 IP/设备限制注册数量，并按用户控制每日上传、总存储、文章创建和发布。
 * 原始 IP/设备标识不落库；写入与对应业务操作配合使用，形成可审计的配额账本。</p>
 */
@Service
public class AbusePreventionService {
    private final JdbcTemplate jdbc;

    @Value("${app.abuse.hash-secret}")
    private String hashSecret;
    @Value("${app.abuse.register-ip-limit-24h:3}")
    private int registerIpLimit;
    @Value("${app.abuse.register-device-limit-24h:2}")
    private int registerDeviceLimit;
    @Value("${app.quota.daily-upload-mb:160}")
    private long dailyUploadMb;
    @Value("${app.quota.total-upload-mb:500}")
    private long totalUploadMb;
    @Value("${app.quota.daily-article-creates:10}")
    private int dailyArticleCreates;
    @Value("${app.quota.daily-publications:5}")
    private int dailyPublications;

    public AbusePreventionService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void checkRegistration(String ip, String deviceId) {
        String ipHash = hash("ip", normalizeIp(ip));
        long ipCount = count("SELECT COUNT(*) FROM registration_audit " +
                "WHERE ip_hash=? AND created_at>=DATE_SUB(NOW(), INTERVAL 24 HOUR)", ipHash);
        if (registerIpLimit > 0 && ipCount >= registerIpLimit) {
            throw new QuotaExceededException("当前网络今日注册账号数量已达上限，请明日再试");
        }
        String normalizedDevice = normalizeDevice(deviceId);
        if (normalizedDevice != null && registerDeviceLimit > 0) {
            String deviceHash = hash("device", normalizedDevice);
            long deviceCount = count("SELECT COUNT(*) FROM registration_audit " +
                    "WHERE device_hash=? AND created_at>=DATE_SUB(NOW(), INTERVAL 24 HOUR)", deviceHash);
            if (deviceCount >= registerDeviceLimit) {
                throw new QuotaExceededException("当前设备今日注册账号数量已达上限，请明日再试");
            }
        }
    }

    public void recordRegistration(long userId, String ip, String deviceId) {
        String normalizedDevice = normalizeDevice(deviceId);
        jdbc.update("INSERT INTO registration_audit(user_id,ip_hash,device_hash) VALUES(?,?,?)",
                userId, hash("ip", normalizeIp(ip)),
                normalizedDevice == null ? null : hash("device", normalizedDevice));
    }

    public void checkUpload(long userId, long bytes) {
        long dailyBytes = count("SELECT COALESCE(SUM(file_size),0) FROM media_upload " +
                "WHERE user_id=? AND created_at>=CURDATE()", userId);
        if (dailyUploadMb > 0 && dailyBytes + bytes > megabytes(dailyUploadMb)) {
            throw new QuotaExceededException("您今日可上传的文件容量已用完，请明日再上传");
        }
        long totalBytes = count("SELECT COALESCE(SUM(file_size),0) FROM media_upload WHERE user_id=?", userId);
        if (totalUploadMb > 0 && totalBytes + bytes > megabytes(totalUploadMb)) {
            throw new QuotaExceededException("您使用的存储空间已达上限，请删除部分内容后再上传");
        }
    }

    public void recordUpload(long userId, String fileName, String mediaType, long bytes) {
        jdbc.update("INSERT INTO media_upload(user_id,file_name,path,media_type,file_size,status) VALUES(?,?,?,?,?,'active')",
                userId, fileName, "/uploads/" + fileName, mediaType, bytes);
    }

    public void checkArticleCreation(long userId) {
        long count = count("SELECT COUNT(*) FROM article WHERE user_id=? AND created_at>=CURDATE()", userId);
        if (dailyArticleCreates > 0 && count >= dailyArticleCreates) {
            throw new QuotaExceededException("您今日创建的文章数量已达上限，请明日再创建");
        }
    }

    public void checkPublication(long userId) {
        long count = count("SELECT COUNT(*) FROM publication_audit WHERE user_id=? AND created_at>=CURDATE()", userId);
        if (dailyPublications > 0 && count >= dailyPublications) {
            throw new QuotaExceededException("您今日发布文章的次数已达上限，请明日再发布新文章");
        }
    }

    public void recordPublication(long userId, long articleId) {
        jdbc.update("INSERT INTO publication_audit(user_id,article_id) VALUES(?,?)", userId, articleId);
    }

    private long count(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    private long megabytes(long value) {
        return Math.multiplyExact(value, 1024L * 1024L);
    }

    private String normalizeIp(String value) {
        return value == null || value.isBlank() ? "unknown" : value.trim().toLowerCase();
    }

    private String normalizeDevice(String value) {
        if (value == null) return null;
        String normalized = value.trim();
        if (normalized.length() < 16 || normalized.length() > 128 ||
                !normalized.matches("[A-Za-z0-9._:-]+")) return null;
        return normalized;
    }

    private String hash(String scope, String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest((scope + ":" + hashSecret + ":" + value)
                    .getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(bytes);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("服务器不支持安全哈希算法", exception);
        }
    }

    public static class QuotaExceededException extends RuntimeException {
        public QuotaExceededException(String message) {
            super(message);
        }
    }
}
