package com.blog.api.service;

import com.blog.common.exception.BlogException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 分批执行全站广播，避免管理请求同步遍历全部用户而超时。 */
@Slf4j
@Service
@RequiredArgsConstructor
public class BroadcastService {
    private static final int BATCH_SIZE = 500;
    private final JdbcTemplate jdbc;

    @Transactional
    public Map<String, Object> create(Long administratorId, String content) {
        String normalized = content == null ? "" : content.trim();
        if (normalized.isBlank()) throw BlogException.badRequest("广播内容不能为空");
        if (normalized.length() > 1000) throw BlogException.badRequest("广播内容不能超过 1000 个字");
        int recipients = recipientCount();
        jdbc.update("INSERT INTO broadcast_job(administrator_id,content,status,total_count) VALUES(?,?,'pending',?)",
                administratorId, normalized, recipients);
        Long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        return get(administratorId, id);
    }

    public int recipientCount() {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM user", Integer.class);
        return count == null ? 0 : count;
    }

    public Map<String, Object> get(Long administratorId, Long id) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id,administrator_id AS administratorId,content,status,total_count AS totalCount,
                       sent_count AS sentCount,failed_count AS failedCount,cancel_requested AS cancelRequested,
                       created_at AS createdAt,completed_at AS completedAt
                  FROM broadcast_job WHERE id=? AND administrator_id=?
                """, id, administratorId);
        if (rows.isEmpty()) throw BlogException.notFound("广播任务不存在");
        return normalize(rows.get(0));
    }

    public Map<String, Object> page(Long administratorId, int page, int size) {
        if (page < 1 || size < 1 || size > 50) throw BlogException.badRequest("分页参数无效");
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM broadcast_job WHERE administrator_id=?", Long.class, administratorId);
        List<Map<String, Object>> records = jdbc.queryForList("""
                SELECT id,administrator_id AS administratorId,content,status,total_count AS totalCount,
                       sent_count AS sentCount,failed_count AS failedCount,cancel_requested AS cancelRequested,
                       created_at AS createdAt,completed_at AS completedAt
                  FROM broadcast_job WHERE administrator_id=? ORDER BY created_at DESC LIMIT ? OFFSET ?
                """, administratorId, size, (page - 1) * size);
        records.replaceAll(this::normalize);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("records", records);
        result.put("total", total == null ? 0 : total);
        result.put("pages", total == null ? 0 : (total + size - 1) / size);
        return result;
    }

    public void requestCancel(Long administratorId, Long id) {
        int changed = jdbc.update("""
                UPDATE broadcast_job SET cancel_requested=1
                 WHERE id=? AND administrator_id=? AND status IN ('pending','running')
                """, id, administratorId);
        if (changed == 0) throw BlogException.badRequest("任务已结束或不存在，无法取消");
    }

    @Async
    public void run(Long jobId) {
        try {
            int claimed = jdbc.update("UPDATE broadcast_job SET status='running' WHERE id=? AND status='pending'", jobId);
            if (claimed == 0) return;
            Map<String, Object> row = jdbc.queryForMap("SELECT content FROM broadcast_job WHERE id=?", jobId);
            String content = String.valueOf(row.get("content"));
            long cursor = 0L;
            while (true) {
                Boolean cancelled = jdbc.queryForObject("SELECT cancel_requested FROM broadcast_job WHERE id=?", Boolean.class, jobId);
                if (Boolean.TRUE.equals(cancelled)) {
                    jdbc.update("UPDATE broadcast_job SET status='cancelled',completed_at=NOW() WHERE id=?", jobId);
                    return;
                }
                List<Long> recipients = jdbc.queryForList(
                        "SELECT id FROM user WHERE id>? ORDER BY id LIMIT ?", Long.class, cursor, BATCH_SIZE);
                if (recipients.isEmpty()) break;
                int sent = 0;
                int failed = 0;
                for (Long userId : recipients) {
                    try {
                        jdbc.update("INSERT INTO notification(user_id,type,content,is_read,created_at) VALUES(?,'system',?,0,NOW())",
                                userId, content);
                        sent++;
                    } catch (RuntimeException exception) {
                        failed++;
                        log.warn("广播任务 {} 向用户 {} 写入失败", jobId, userId, exception);
                    }
                }
                cursor = recipients.get(recipients.size() - 1);
                jdbc.update("UPDATE broadcast_job SET sent_count=sent_count+?,failed_count=failed_count+? WHERE id=?",
                        sent, failed, jobId);
            }
            jdbc.update("UPDATE broadcast_job SET status='completed',completed_at=NOW() WHERE id=?", jobId);
        } catch (RuntimeException exception) {
            log.error("广播任务 {} 执行失败", jobId, exception);
            jdbc.update("UPDATE broadcast_job SET status='failed',completed_at=NOW() WHERE id=?", jobId);
        }
    }

    private Map<String, Object> normalize(Map<String, Object> source) {
        Map<String, Object> result = new LinkedHashMap<>(source);
        for (String key : List.of("createdAt", "completedAt")) {
            Object value = result.get(key);
            if (value instanceof Timestamp timestamp) result.put(key, timestamp.toLocalDateTime());
            else if (value instanceof LocalDateTime) result.put(key, value);
        }
        return result;
    }
}
