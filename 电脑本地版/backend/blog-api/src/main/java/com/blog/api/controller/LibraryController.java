package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.exception.BlogException;
import com.blog.common.result.R;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import com.blog.service.ArticleAccessService;
import com.blog.service.ArticleService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.web.bind.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;
import java.util.stream.Collectors;

/**
 * 用户内容资料库：收藏、举报及管理员举报处理。
 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class LibraryController {
    private static final Set<String> REPORT_TYPES = Set.of("article", "comment", "user");
    private static final Set<String> REPORT_REASONS = Set.of("spam", "abuse", "copyright", "privacy", "misinformation", "other");

    private final BookmarkMapper bookmarkMapper;
    private final ContentReportMapper reportMapper;
    private final ArticleMapper articleMapper;
    private final CommentMapper commentMapper;
    private final UserMapper userMapper;
    private final NotificationMapper notificationMapper;
    private final ArticleAccessService articleAccessService;
    private final ArticleService articleService;
    private final JdbcTemplate jdbc;

    @PostMapping("/articles/{articleId}/bookmark")
    public R<Boolean> toggleBookmark(@PathVariable Long articleId) {
        Long userId = requireUser();
        articleAccessService.requireVisible(articleId, userId, UserContext.getRole());
        LambdaQueryWrapper<BookmarkEntity> query = new LambdaQueryWrapper<BookmarkEntity>()
                .eq(BookmarkEntity::getUserId, userId).eq(BookmarkEntity::getArticleId, articleId);
        BookmarkEntity existing = bookmarkMapper.selectOne(query);
        if (existing != null) {
            bookmarkMapper.deleteById(existing.getId());
            return R.ok(false);
        }
        BookmarkEntity bookmark = new BookmarkEntity();
        bookmark.setUserId(userId);
        bookmark.setArticleId(articleId);
        bookmark.setFolderId(defaultBookmarkFolder(userId));
        try {
            bookmarkMapper.insert(bookmark);
        } catch (DuplicateKeyException ignored) {
            return R.ok(true);
        }
        return R.ok(true);
    }

    @GetMapping("/articles/{articleId}/bookmark-status")
    public R<Boolean> bookmarkStatus(@PathVariable Long articleId) {
        Long userId = requireUser();
        return R.ok(bookmarkMapper.selectCount(new LambdaQueryWrapper<BookmarkEntity>()
                .eq(BookmarkEntity::getUserId, userId).eq(BookmarkEntity::getArticleId, articleId)) > 0);
    }

    @GetMapping("/users/me/bookmarks")
    public R<Map<String, Object>> bookmarks(@RequestParam(defaultValue = "1") int page,
                                             @RequestParam(defaultValue = "20") int size,
                                             @RequestParam(required = false) Long folderId) {
        validatePage(page, size);
        Long userId = requireUser();
        Page<BookmarkEntity> bookmarkPage = bookmarkMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<BookmarkEntity>().eq(BookmarkEntity::getUserId, userId)
                        .eq(folderId != null, BookmarkEntity::getFolderId, folderId)
                        .orderByDesc(BookmarkEntity::getCreatedAt));
        List<Long> articleIds = bookmarkPage.getRecords().stream().map(BookmarkEntity::getArticleId).toList();
        Map<Long, ArticleEntity> articles = articleIds.isEmpty() ? Map.of() : articleMapper.selectBatchIds(articleIds)
                .stream().collect(Collectors.toMap(ArticleEntity::getId, value -> value));
        List<ArticleEntity> records = articleIds.stream().map(articles::get).filter(Objects::nonNull)
                .filter(article -> article.getDeletedAt() == null).toList();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("records", articleService.enrichArticlesWithStatus(records, userId));
        result.put("total", bookmarkPage.getTotal());
        result.put("pages", bookmarkPage.getPages());
        return R.ok(result);
    }

    @PostMapping("/reports")
    public R<ContentReportEntity> report(@RequestBody Map<String, Object> body) {
        Long userId = requireUser();
        String type = String.valueOf(body.getOrDefault("targetType", "")).trim();
        String reason = String.valueOf(body.getOrDefault("reason", "")).trim();
        Long targetId = number(body.get("targetId"));
        String details = String.valueOf(body.getOrDefault("details", "")).trim();
        if (!REPORT_TYPES.contains(type) || targetId == null) throw BlogException.badRequest("举报对象无效");
        if (!REPORT_REASONS.contains(reason)) throw BlogException.badRequest("请选择有效的举报原因");
        if (details.length() > 1000) throw BlogException.badRequest("补充说明不能超过 1000 字");
        requireReportTarget(type, targetId, userId);
        ContentReportEntity previous = reportMapper.selectOne(new LambdaQueryWrapper<ContentReportEntity>()
                .eq(ContentReportEntity::getReporterId, userId)
                .eq(ContentReportEntity::getTargetType, type)
                .eq(ContentReportEntity::getTargetId, targetId));
        if (previous != null) throw BlogException.badRequest("您已举报过该内容，可在处理完成后查看结果");
        ContentReportEntity report = new ContentReportEntity();
        report.setReporterId(userId);
        report.setTargetType(type);
        report.setTargetId(targetId);
        report.setReason(reason);
        report.setDetails(details);
        report.setStatus("pending");
        reportMapper.insert(report);
        return R.ok(report);
    }

    @GetMapping("/users/me/reports")
    public R<Page<ContentReportEntity>> myReports(@RequestParam(defaultValue = "1") int page,
                                                   @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        return R.ok(reportMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<ContentReportEntity>().eq(ContentReportEntity::getReporterId, requireUser())
                        .orderByDesc(ContentReportEntity::getCreatedAt)));
    }

    @GetMapping("/admin/reports")
    public R<Page<ContentReportEntity>> adminReports(@RequestParam(defaultValue = "1") int page,
                                                      @RequestParam(defaultValue = "20") int size,
                                                      @RequestParam(required = false) String status) {
        requireAdmin();
        validatePage(page, size);
        return R.ok(reportMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<ContentReportEntity>()
                        .eq(status != null && !status.isBlank(), ContentReportEntity::getStatus, status)
                        .orderByAsc(ContentReportEntity::getStatus)
                        .orderByDesc(ContentReportEntity::getCreatedAt)));
    }

    @PatchMapping("/admin/reports/{id}")
    public R<Void> resolveReport(@PathVariable Long id, @RequestBody Map<String, String> body) {
        requireAdmin();
        ContentReportEntity report = reportMapper.selectById(id);
        if (report == null) throw BlogException.notFound("举报不存在");
        String status = body.getOrDefault("status", "");
        if (!Set.of("resolved", "rejected").contains(status)) throw BlogException.badRequest("处理状态无效");
        String resolution = body.getOrDefault("resolution", "").trim();
        if (resolution.isBlank()) throw BlogException.badRequest("请填写处理说明，便于举报人理解结果");
        if (resolution.length() > 1000) throw BlogException.badRequest("处理说明不能超过 1000 字");
        report.setStatus(status);
        report.setResolution(resolution);
        reportMapper.updateById(report);
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(report.getReporterId());
        notification.setType("system");
        notification.setContent(("resolved".equals(status) ? "您提交的举报已处理：" : "您提交的举报未予采纳：") + resolution);
        notification.setIsRead(false);
        notificationMapper.insert(notification);
        return R.ok();
    }

    private void requireReportTarget(String type, Long id, Long userId) {
        if ("article".equals(type)) articleAccessService.requireVisible(id, userId, UserContext.getRole());
        if ("comment".equals(type)) {
            CommentEntity comment = commentMapper.selectById(id);
            if (comment == null) throw BlogException.notFound("评论不存在");
            articleAccessService.requireVisible(comment.getArticleId(), userId, UserContext.getRole());
        }
        if ("user".equals(type) && userMapper.selectById(id) == null) throw BlogException.notFound("用户不存在");
    }

    private Long requireUser() {
        Long userId = UserContext.getUserId();
        if (userId == null) throw BlogException.unauthorized("请先登录");
        return userId;
    }

    private Long defaultBookmarkFolder(Long userId) {
        jdbc.update("""
                INSERT INTO bookmark_folder(user_id,name,is_default)
                SELECT ?,'默认收藏夹',1
                 WHERE NOT EXISTS(SELECT 1 FROM bookmark_folder WHERE user_id=? AND is_default=1)
                """, userId, userId);
        return jdbc.queryForObject(
                "SELECT id FROM bookmark_folder WHERE user_id=? AND is_default=1 ORDER BY id LIMIT 1",
                Long.class, userId);
    }

    private void requireAdmin() {
        if (!"admin".equals(UserContext.getRole())) throw BlogException.forbidden("仅管理员可操作");
    }

    private void validatePage(int page, int size) {
        if (page < 1 || size < 1 || size > 100) throw BlogException.badRequest("分页参数无效");
    }

    private Long number(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }
}
