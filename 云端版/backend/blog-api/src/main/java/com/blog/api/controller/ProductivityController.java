package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.exception.BlogException;
import com.blog.common.result.R;
import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.mapper.ArticleMapper;
import com.blog.service.ArticleAccessService;
import com.blog.service.ArticleService;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 写作产品的资料库能力：收藏夹、浏览历史、通知偏好和回收站。
 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ProductivityController {
    private final JdbcTemplate jdbc;
    private final ArticleMapper articleMapper;
    private final ArticleService articleService;
    private final ArticleAccessService articleAccessService;

    @GetMapping("/users/me/bookmark-folders")
    public R<List<Map<String, Object>>> bookmarkFolders() {
        Long userId = requireUser();
        ensureDefaultFolder(userId);
        return R.ok(jdbc.queryForList("""
                SELECT f.id,f.name,f.is_default AS isDefault,f.created_at AS createdAt,
                       COUNT(b.id) AS itemCount
                  FROM bookmark_folder f
             LEFT JOIN user_bookmark b ON b.folder_id=f.id
                 WHERE f.user_id=?
              GROUP BY f.id,f.name,f.is_default,f.created_at
              ORDER BY f.is_default DESC,f.created_at ASC
                """, userId));
    }

    @PostMapping("/users/me/bookmark-folders")
    public R<Map<String, Object>> createBookmarkFolder(@RequestBody Map<String, String> body) {
        Long userId = requireUser();
        String name = String.valueOf(body.getOrDefault("name", "")).trim();
        if (name.isBlank() || name.length() > 80) throw BlogException.badRequest("收藏夹名称应为 1-80 个字");
        try {
            jdbc.update("INSERT INTO bookmark_folder(user_id,name,is_default) VALUES(?,?,0)", userId, name);
        } catch (org.springframework.dao.DuplicateKeyException exception) {
            throw BlogException.badRequest("已存在同名收藏夹");
        }
        Long id = jdbc.queryForObject("SELECT id FROM bookmark_folder WHERE user_id=? AND name=?", Long.class, userId, name);
        return R.ok(Map.of("id", id, "name", name, "isDefault", false, "itemCount", 0));
    }

    @PatchMapping("/users/me/bookmark-folders/{id}")
    public R<Void> renameBookmarkFolder(@PathVariable Long id, @RequestBody Map<String, String> body) {
        Long userId = requireUser();
        String name = String.valueOf(body.getOrDefault("name", "")).trim();
        if (name.isBlank() || name.length() > 80) throw BlogException.badRequest("收藏夹名称应为 1-80 个字");
        int changed = jdbc.update("UPDATE bookmark_folder SET name=? WHERE id=? AND user_id=? AND is_default=0", name, id, userId);
        if (changed == 0) throw BlogException.badRequest("默认收藏夹不能改名，或收藏夹不存在");
        return R.ok();
    }

    @DeleteMapping("/users/me/bookmark-folders/{id}")
    public R<Void> deleteBookmarkFolder(@PathVariable Long id) {
        Long userId = requireUser();
        Long defaultId = ensureDefaultFolder(userId);
        if (id.equals(defaultId)) throw BlogException.badRequest("默认收藏夹不能删除");
        int exists = count("SELECT COUNT(*) FROM bookmark_folder WHERE id=? AND user_id=?", id, userId);
        if (exists == 0) throw BlogException.notFound("收藏夹不存在");
        jdbc.update("UPDATE user_bookmark SET folder_id=? WHERE folder_id=? AND user_id=?", defaultId, id, userId);
        jdbc.update("DELETE FROM bookmark_folder WHERE id=? AND user_id=?", id, userId);
        return R.ok();
    }

    @PutMapping("/articles/{articleId}/bookmark-folder")
    public R<Void> moveBookmark(@PathVariable Long articleId, @RequestBody Map<String, Object> body) {
        Long userId = requireUser();
        Number folder = (Number) body.get("folderId");
        if (folder == null || count("SELECT COUNT(*) FROM bookmark_folder WHERE id=? AND user_id=?", folder.longValue(), userId) == 0) {
            throw BlogException.badRequest("收藏夹不存在");
        }
        int changed = jdbc.update("UPDATE user_bookmark SET folder_id=? WHERE user_id=? AND article_id=?",
                folder.longValue(), userId, articleId);
        if (changed == 0) throw BlogException.notFound("文章尚未收藏");
        return R.ok();
    }

    @GetMapping("/articles/{articleId}/bookmark-info")
    public R<Map<String, Object>> bookmarkInfo(@PathVariable Long articleId) {
        Long userId = requireUser();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT folder_id AS folderId FROM user_bookmark WHERE user_id=? AND article_id=? LIMIT 1",
                userId, articleId);
        if (rows.isEmpty()) return R.ok(Map.of("bookmarked", false));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("bookmarked", true);
        result.put("folderId", rows.get(0).get("folderId"));
        return R.ok(result);
    }

    @PostMapping("/articles/{articleId}/history")
    public R<Void> recordHistory(@PathVariable Long articleId) {
        Long userId = requireUser();
        articleAccessService.requireVisible(articleId, userId, UserContext.getRole());
        jdbc.update("""
                INSERT INTO browsing_history(user_id,article_id,viewed_at) VALUES(?,?,NOW())
                ON DUPLICATE KEY UPDATE viewed_at=VALUES(viewed_at)
                """, userId, articleId);
        return R.ok();
    }

    @GetMapping("/users/me/history")
    public R<Map<String, Object>> history(@RequestParam(defaultValue = "1") int page,
                                          @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        Long userId = requireUser();
        long total = countLong("SELECT COUNT(*) FROM browsing_history WHERE user_id=?", userId);
        List<Map<String, Object>> records = jdbc.queryForList("""
                SELECT a.id,a.title,a.summary,a.cover_image AS coverImage,a.created_at AS createdAt,
                       h.viewed_at AS viewedAt
                  FROM browsing_history h JOIN article a ON a.id=h.article_id
                 WHERE h.user_id=? AND a.deleted_at IS NULL
              ORDER BY h.viewed_at DESC LIMIT ? OFFSET ?
                """, userId, size, (page - 1) * size);
        return R.ok(page(records, total, page, size));
    }

    @DeleteMapping("/users/me/history")
    public R<Void> clearHistory() {
        jdbc.update("DELETE FROM browsing_history WHERE user_id=?", requireUser());
        return R.ok();
    }

    @GetMapping("/notifications/preferences")
    public R<Map<String, Boolean>> notificationPreferences() {
        Long userId = requireUser();
        Map<String, Boolean> result = new LinkedHashMap<>();
        List.of("system", "comment", "like", "follow", "group", "access").forEach(type -> result.put(type, true));
        jdbc.query("SELECT notification_type,enabled FROM notification_preference WHERE user_id=?", rs -> {
            while (rs.next()) result.put(rs.getString(1), rs.getBoolean(2));
        }, userId);
        return R.ok(result);
    }

    @PutMapping("/notifications/preferences")
    public R<Void> updateNotificationPreferences(@RequestBody Map<String, Boolean> body) {
        Long userId = requireUser();
        for (String type : List.of("system", "comment", "like", "follow", "group", "access")) {
            if (!body.containsKey(type)) continue;
            jdbc.update("""
                    INSERT INTO notification_preference(user_id,notification_type,enabled) VALUES(?,?,?)
                    ON DUPLICATE KEY UPDATE enabled=VALUES(enabled)
                    """, userId, type, Boolean.TRUE.equals(body.get(type)));
        }
        return R.ok();
    }

    @GetMapping("/users/me/trash")
    public R<Map<String, Object>> trash(@RequestParam(defaultValue = "1") int page,
                                        @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        Long userId = requireUser();
        long total = countLong("SELECT COUNT(*) FROM article WHERE user_id=? AND deleted_at IS NOT NULL", userId);
        List<Map<String, Object>> records = jdbc.queryForList("""
                SELECT id,title,summary,cover_image AS coverImage,status,deleted_at AS deletedAt,created_at AS createdAt
                  FROM article WHERE user_id=? AND deleted_at IS NOT NULL
              ORDER BY deleted_at DESC LIMIT ? OFFSET ?
                """, userId, size, (page - 1) * size);
        return R.ok(page(records, total, page, size));
    }

    @PostMapping("/articles/{id}/restore")
    public R<Void> restoreArticle(@PathVariable Long id) {
        int changed = jdbc.update("UPDATE article SET deleted_at=NULL WHERE id=? AND user_id=? AND deleted_at IS NOT NULL",
                id, requireUser());
        if (changed == 0) throw BlogException.notFound("回收站中没有这篇文章");
        return R.ok();
    }

    @DeleteMapping("/articles/{id}/permanent")
    public R<Void> permanentlyDeleteArticle(@PathVariable Long id) {
        Long userId = requireUser();
        ArticleEntity article = articleMapper.selectById(id);
        if (article == null || !userId.equals(article.getUserId()) || article.getDeletedAt() == null) {
            throw BlogException.notFound("回收站中没有这篇文章");
        }
        articleService.deleteArticle(id);
        return R.ok();
    }

    @GetMapping("/admin/audit-events")
    public R<Map<String, Object>> auditEvents(@RequestParam(defaultValue = "1") int page,
                                              @RequestParam(defaultValue = "30") int size) {
        requireAdmin();
        validatePage(page, size);
        long total = countLong("SELECT COUNT(*) FROM audit_event");
        List<Map<String, Object>> records = jdbc.queryForList("""
                SELECT id,actor_id AS actorId,actor_name AS actorName,actor_role AS actorRole,
                       action,target,result,created_at AS createdAt
                  FROM audit_event ORDER BY created_at DESC LIMIT ? OFFSET ?
                """, size, (page - 1) * size);
        return R.ok(page(records, total, page, size));
    }

    private Long ensureDefaultFolder(Long userId) {
        jdbc.update("""
                INSERT INTO bookmark_folder(user_id,name,is_default)
                SELECT ?,'默认收藏夹',1 FROM DUAL
                 WHERE NOT EXISTS(SELECT 1 FROM bookmark_folder WHERE user_id=? AND is_default=1)
                """, userId, userId);
        Long id = jdbc.queryForObject("SELECT id FROM bookmark_folder WHERE user_id=? AND is_default=1 LIMIT 1", Long.class, userId);
        jdbc.update("UPDATE user_bookmark SET folder_id=? WHERE user_id=? AND folder_id IS NULL", id, userId);
        return id;
    }

    private Map<String, Object> page(List<Map<String, Object>> records, long total, int page, int size) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("records", records);
        result.put("total", total);
        result.put("pages", (total + size - 1) / size);
        result.put("current", page);
        return result;
    }

    private int count(String sql, Object... args) {
        Integer value = jdbc.queryForObject(sql, Integer.class, args);
        return value == null ? 0 : value;
    }

    private long countLong(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    private Long requireUser() {
        Long id = UserContext.getUserId();
        if (id == null) throw BlogException.unauthorized("请先登录");
        return id;
    }

    private void requireAdmin() {
        if (!"admin".equals(UserContext.getRole())) throw BlogException.forbidden("仅管理员可操作");
    }

    private void validatePage(int page, int size) {
        if (page < 1 || size < 1 || size > 100) throw BlogException.badRequest("分页参数无效");
    }
}
