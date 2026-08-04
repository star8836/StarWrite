package com.blog.api.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 上传媒体的补偿式清理任务。
 *
 * <p>删除用户/内容时先把 media_upload 标记为 pending_delete；定时任务再次检查
 * 文章、历史版本和头像引用后才删除磁盘文件。失败进入 delete_error，后续轮次重试，
 * 避免数据库事务无法回滚文件系统操作所造成的永久不一致。</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class MediaCleanupService {
    private final JdbcTemplate jdbc;

    @Value("${app.upload-dir:uploads}")
    private String uploadDir;
    @Value("${app.media-cleanup.enabled:true}")
    private boolean enabled;

    public void markOwnerForCleanup(Long ownerId) {
        if (ownerId == null) return;
        jdbc.update("UPDATE media_upload SET status='pending_delete',last_error=NULL WHERE user_id=? AND status<>'deleted'", ownerId);
    }

    public void markPathForCleanup(Long ownerId, String path) {
        if (ownerId == null || path == null || !path.startsWith("/uploads/")) return;
        jdbc.update("UPDATE media_upload SET status='pending_delete',last_error=NULL WHERE user_id=? AND path=? AND status<>'deleted'",
                ownerId, path);
    }

    /**
     * 只扫描 media_upload 中有登记的文件。
     *
     * <p>旧版本遗留、未登记的媒体故意不自动删除，以免升级时误伤已有生产数据。</p>
     */
    @Scheduled(cron = "${app.media-cleanup.orphan-scan-cron:0 20 3 * * *}")
    public void scanTrackedOrphans() {
        if (!enabled) return;
        List<Map<String, Object>> candidates = jdbc.queryForList(
                "SELECT id,path FROM media_upload WHERE status='active' AND created_at<? LIMIT 500",
                Timestamp.valueOf(LocalDateTime.now().minusDays(1)));
        for (Map<String, Object> candidate : candidates) {
            Long id = ((Number) candidate.get("id")).longValue();
            String path = (String) candidate.get("path");
            if (path != null && !isReferenced(path)) {
                jdbc.update("UPDATE media_upload SET status='pending_delete' WHERE id=? AND status='active'", id);
            }
        }
    }

    @Scheduled(fixedDelayString = "${app.media-cleanup.interval-ms:300000}")
    public void cleanPendingFiles() {
        if (!enabled) return;
        List<Map<String, Object>> pending = jdbc.queryForList(
                "SELECT id,file_name,path FROM media_upload WHERE status IN ('pending_delete','delete_error') ORDER BY id LIMIT 100");
        Path root = Paths.get(uploadDir).toAbsolutePath().normalize();
        for (Map<String, Object> row : pending) {
            Long id = ((Number) row.get("id")).longValue();
            String path = (String) row.get("path");
            String fileName = (String) row.get("file_name");
            if (path != null && isReferenced(path)) {
                // 删除前的二次引用检查相当于补偿任务的安全闸门：重新被引用就恢复 active。
                jdbc.update("UPDATE media_upload SET status='active',reference_count=1,last_error=NULL WHERE id=?", id);
                continue;
            }
            try {
                Path target = root.resolve(fileName).normalize();
                if (!target.startsWith(root)) throw new IllegalArgumentException("非法媒体路径");
                Files.deleteIfExists(target);
                jdbc.update("UPDATE media_upload SET status='deleted',reference_count=0,deleted_at=NOW(),last_error=NULL WHERE id=?", id);
            } catch (Exception exception) {
                log.warn("媒体清理失败，稍后重试: id={}, type={}", id, exception.getClass().getSimpleName());
                jdbc.update("UPDATE media_upload SET status='delete_error',last_error=? WHERE id=?",
                        "文件删除失败，等待补偿任务重试", id);
            }
        }
    }

    private boolean isReferenced(String path) {
        Long references = jdbc.queryForObject(
                "SELECT " +
                        "(SELECT COUNT(*) FROM article WHERE cover_image=? OR content LIKE CONCAT('%',?,'%') OR history_cover_image=? OR history_content LIKE CONCAT('%',?,'%'))+" +
                        "(SELECT COUNT(*) FROM article_version WHERE cover_image=? OR content LIKE CONCAT('%',?,'%'))+" +
                        "(SELECT COUNT(*) FROM user WHERE avatar=?)",
                Long.class, path, path, path, path, path, path, path);
        return references != null && references > 0;
    }
}
