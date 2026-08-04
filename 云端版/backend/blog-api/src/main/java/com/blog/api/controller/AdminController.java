package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import com.blog.service.FollowService;
import com.blog.service.ArticleService;
import com.blog.service.GroupService;
import com.blog.api.service.TokenSecurityService;
import com.blog.api.service.AuditLogService;
import com.blog.api.service.BroadcastService;
import com.blog.api.service.AccessBanService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.time.LocalDateTime;

/**
 * 管理员接口（需要 role=admin）
 */
/**
 * 管理后台聚合接口。
 *
 * <p>覆盖用户限制、文章下架/置顶、群组治理、站内广播和关注关系修正；
 * 每个入口都校验管理员角色，关键操作还写入独立安全审计日志。</p>
 */
@RestController
@RequestMapping("/api/v1/admin")
@RequiredArgsConstructor
public class AdminController {

    private final UserMapper userMapper;
    private final ArticleMapper articleMapper;
    private final ArticleTagMapper articleTagMapper;
    private final CommentMapper commentMapper;
    private final NotificationMapper notificationMapper;
    private final FollowService followService;
    private final TokenSecurityService tokenSecurityService;
    private final AuditLogService auditLogService;
    private final GroupService groupService;
    private final BroadcastService broadcastService;
    private final ArticleService articleService;
    private final AccessBanService accessBanService;

    @GetMapping("/access-bans")
    public R<List<Map<String, Object>>> accessBans() {
        checkAdmin();
        return R.ok(accessBanService.activeBans());
    }

    @PostMapping("/users/{id}/access-ban")
    public R<Map<String, Object>> banUserAccess(@PathVariable Long id, @RequestBody Map<String, Object> body,
                                                HttpServletRequest request) {
        checkAdmin();
        UserEntity target = userMapper.selectById(id);
        if (target == null) return R.notFound("用户不存在");
        if ("admin".equals(target.getRole())) return R.fail("不能封禁管理员的IP或设备");
        String type = String.valueOf(body.getOrDefault("type", "device"));
        Integer duration = body.get("durationMinutes") instanceof Number number ? number.intValue() : null;
        Map<String, Object> identity = accessBanService.identity(id);
        if ("ip".equals(type) && accessBanService.clientIp(request).equals(String.valueOf(identity.getOrDefault("ipAddress", "")))) {
            return R.fail("不能封禁当前管理员正在使用的IP");
        }
        Map<String, Object> result;
        try {
            result = accessBanService.banUserIdentity(id, type, duration, String.valueOf(body.getOrDefault("reason", "管理员手动封禁")), UserContext.getUserId());
        } catch (IllegalArgumentException exception) {
            return R.fail(exception.getMessage());
        }
        tokenSecurityService.revokeAll(id);
        auditLogService.record("ACCESS_" + type.toUpperCase() + "_BAN", id, "SUCCESS");
        return R.ok(result);
    }

    @DeleteMapping("/access-bans/{id}")
    public R<Void> revokeAccessBan(@PathVariable Long id) {
        checkAdmin();
        accessBanService.revoke(id);
        auditLogService.record("ACCESS_BAN_REVOKE", id, "SUCCESS");
        return R.ok();
    }

    private void checkAdmin() {
        if (!"admin".equals(UserContext.getRole())) {
            throw new com.blog.common.exception.BlogException(403, "无权访问");
        }
    }

    @GetMapping("/groups")
    public R<Map<String, Object>> groups(@RequestParam(required = false) Long userId,
                                         @RequestParam(defaultValue = "1") int page,
                                         @RequestParam(defaultValue = "20") int size) {
        checkAdmin();
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(groupService.adminGroups(userId, page, size));
    }

    @GetMapping("/groups/{id}")
    public R<Map<String, Object>> group(@PathVariable Long id) {
        checkAdmin();
        return R.ok(groupService.detail(id, UserContext.getUserId(), true));
    }

    @GetMapping("/groups/{id}/articles")
    public R<Map<String, Object>> groupArticles(@PathVariable Long id,
                                                @RequestParam(defaultValue = "1") int page,
                                                @RequestParam(defaultValue = "20") int size) {
        checkAdmin();
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(groupService.articlePage(id, UserContext.getUserId(), true, page, size));
    }

    @DeleteMapping("/groups/{id}")
    public R<Void> deleteGroup(@PathVariable Long id) {
        checkAdmin();
        groupService.delete(id, UserContext.getUserId(), true);
        auditLogService.record("GROUP_DELETE", id, "SUCCESS");
        return R.ok();
    }

    /**
     * 仪表盘统计
     */
    @GetMapping("/stats")
    public R<Map<String, Object>> stats() {
        checkAdmin();
        Map<String, Object> stats = new HashMap<>();
        stats.put("userCount", userMapper.selectCount(null));
        stats.put("articleCount", articleMapper.selectCount(null));
        stats.put("publishedCount", articleMapper.selectCount(
                new LambdaQueryWrapper<ArticleEntity>().eq(ArticleEntity::getStatus, "published")));
        stats.put("commentCount", commentMapper.selectCount(null));
        stats.put("newUsers7d", userMapper.selectCount(new LambdaQueryWrapper<UserEntity>()
                .ge(UserEntity::getCreatedAt, LocalDateTime.now().minusDays(7))));
        stats.put("newArticles7d", articleMapper.selectCount(new LambdaQueryWrapper<ArticleEntity>()
                .ge(ArticleEntity::getCreatedAt, LocalDateTime.now().minusDays(7))));
        return R.ok(stats);
    }

    /**
     * 用户列表
     */
    @GetMapping("/users")
    public R<Page<UserEntity>> users(@RequestParam(defaultValue = "1") int page,
                                     @RequestParam(defaultValue = "10") int size,
                                     @RequestParam(required = false) String keyword,
                                     @RequestParam(defaultValue = "all") String status) {
        checkAdmin();
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        if (!List.of("all", "active", "banned", "muted", "admin").contains(status)) return R.fail("状态筛选无效");
        LambdaQueryWrapper<UserEntity> query = new LambdaQueryWrapper<UserEntity>();
        String value = keyword == null ? "" : keyword.trim();
        if (!value.isEmpty()) {
            query.and(w -> {
                if (value.matches("\\d+")) w.eq(UserEntity::getId, Long.parseLong(value)).or();
                w.like(UserEntity::getUsername, value)
                        .or().like(UserEntity::getNickname, value)
                        .or().like(UserEntity::getEmail, value);
            });
        }
        switch (status) {
            case "active" -> query.eq(UserEntity::getIsBanned, false).eq(UserEntity::getIsMuted, false);
            case "banned" -> query.eq(UserEntity::getIsBanned, true);
            case "muted" -> query.eq(UserEntity::getIsMuted, true);
            case "admin" -> query.eq(UserEntity::getRole, "admin");
            default -> { }
        }
        query.orderByDesc(UserEntity::getCreatedAt);
        Page<UserEntity> result = userMapper.selectPage(new Page<>(page, size), query);
        result.getRecords().forEach(this::clearExpiredRestrictions);
        result.getRecords().forEach(u -> { u.setPasswordHash(null); u.setGesturePattern(null); u.setPasswordResetToken(null); u.setPasswordResetExpire(null); });
        return R.ok(result);
    }

    /**
     * 封禁/解封用户
     */
    @PostMapping("/users/{id}/ban")
    public R<Void> banUser(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        checkAdmin();
        UserEntity user = userMapper.selectById(id);
        if (user == null) return R.notFound("用户不存在");
        boolean banned = (boolean) body.getOrDefault("banned", true);
        if ("admin".equals(user.getRole()) && banned) return R.fail("不能封禁管理员账号");
        user.setIsBanned(banned);
        user.setBannedUntil(banned ? expiryFrom(body.get("durationMinutes")) : null);
        userMapper.updateById(user);
        if (banned) tokenSecurityService.revokeAll(id);
        auditLogService.record(banned ? "USER_BAN" : "USER_UNBAN", id, "SUCCESS");

        // 发送系统通知
        NotificationEntity notif = new NotificationEntity();
        notif.setUserId(id);
        notif.setType("system");
        notif.setContent(banned ? restrictionMessage("封禁", user.getBannedUntil()) : "您的账号已被解封");
        notif.setIsRead(false);
        notificationMapper.insert(notif);
        return R.ok();
    }

    /**
     * 禁言/解禁用户
     */
    @PostMapping("/users/{id}/mute")
    public R<Void> muteUser(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        checkAdmin();
        UserEntity user = userMapper.selectById(id);
        if (user == null) return R.notFound("用户不存在");
        boolean muted = (boolean) body.getOrDefault("muted", true);
        if ("admin".equals(user.getRole()) && muted) return R.fail("不能禁言管理员账号");
        user.setIsMuted(muted);
        user.setMutedUntil(muted ? expiryFrom(body.get("durationMinutes")) : null);
        userMapper.updateById(user);
        auditLogService.record(muted ? "USER_MUTE" : "USER_UNMUTE", id, "SUCCESS");

        NotificationEntity notif = new NotificationEntity();
        notif.setUserId(id);
        notif.setType("system");
        notif.setContent(muted ? restrictionMessage("禁言", user.getMutedUntil()) : "您已被解除禁言");
        notif.setIsRead(false);
        notificationMapper.insert(notif);
        return R.ok();
    }

    /**
     * 下架文章
     */
    @PostMapping("/articles/{id}/unpublish")
    public R<Void> unpublishArticle(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        checkAdmin();
        ArticleEntity article = articleMapper.selectById(id);
        if (article == null) return R.notFound("文章不存在");
        article.setStatus("draft");
        articleMapper.updateById(article);
        articleService.bumpMediaAccessVersion(id);
        auditLogService.record("ARTICLE_UNPUBLISH", id, "SUCCESS");

        NotificationEntity notif = new NotificationEntity();
        notif.setUserId(article.getUserId());
        notif.setType("system");
        notif.setContent("您的文章《" + article.getTitle() + "》已被管理员下架");
        notif.setRelatedId(article.getId());
        notif.setIsRead(false);
        notificationMapper.insert(notif);
        return R.ok();
    }

    @PostMapping("/articles/{id}/pin")
    public R<Void> pinArticle(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        checkAdmin();
        ArticleEntity article = articleMapper.selectById(id);
        if (article == null) return R.notFound("文章不存在");
        boolean pinned = Boolean.TRUE.equals(body.get("pinned"));
        String type = pinned ? String.valueOf(body.getOrDefault("type", "permanent")) : null;
        if (pinned && !List.of("permanent", "until", "once").contains(type)) return R.fail("不支持的置顶类型");
        article.setGlobalPinned(pinned);
        article.setPinType(type);
        article.setPinnedFrom(null);
        article.setPinnedUntil(null);
        if (pinned && "until".equals(type)) {
            Object from = body.get("from");
            Object until = body.get("until");
            if (until == null || String.valueOf(until).isBlank()) return R.fail("请选择置顶截止时间");
            try {
                article.setPinnedFrom(from == null || String.valueOf(from).isBlank() ? LocalDateTime.now() : LocalDateTime.parse(String.valueOf(from)));
                article.setPinnedUntil(LocalDateTime.parse(String.valueOf(until)));
                if (!article.getPinnedUntil().isAfter(article.getPinnedFrom())) return R.fail("置顶结束时间必须晚于开始时间");
            }
            catch (Exception e) { return R.fail("置顶时间格式不正确"); }
        }
        articleMapper.updateById(article);
        auditLogService.record(pinned ? "ARTICLE_PIN" : "ARTICLE_UNPIN", id, "SUCCESS");
        return R.ok();
    }

    /**
     * 发送系统通知给所有用户
     */
    @GetMapping("/broadcasts/preview")
    public R<Map<String, Object>> broadcastPreview() {
        checkAdmin();
        return R.ok(Map.of("recipientCount", broadcastService.recipientCount()));
    }

    @PostMapping("/broadcasts")
    public R<Map<String, Object>> createBroadcast(@RequestBody Map<String, String> body) {
        checkAdmin();
        Map<String, Object> job = broadcastService.create(UserContext.getUserId(), body.get("content"));
        auditLogService.record("BROADCAST_CREATE", job.get("id"), "QUEUED");
        broadcastService.run(((Number) job.get("id")).longValue());
        return R.ok(job);
    }

    @GetMapping("/broadcasts")
    public R<Map<String, Object>> broadcasts(@RequestParam(defaultValue = "1") int page,
                                              @RequestParam(defaultValue = "10") int size) {
        checkAdmin();
        return R.ok(broadcastService.page(UserContext.getUserId(), page, size));
    }

    @GetMapping("/broadcasts/{id}")
    public R<Map<String, Object>> broadcast(@PathVariable Long id) {
        checkAdmin();
        return R.ok(broadcastService.get(UserContext.getUserId(), id));
    }

    @PostMapping("/broadcasts/{id}/cancel")
    public R<Void> cancelBroadcast(@PathVariable Long id) {
        checkAdmin();
        broadcastService.requestCancel(UserContext.getUserId(), id);
        auditLogService.record("BROADCAST_CANCEL", id, "REQUESTED");
        return R.ok();
    }

    /** 兼容旧客户端：创建异步广播任务，不再同步逐用户写入。 */
    @PostMapping("/notify-all")
    public R<Void> notifyAll(@RequestBody Map<String, String> body) {
        checkAdmin();
        Map<String, Object> job = broadcastService.create(UserContext.getUserId(), body.get("content"));
        broadcastService.run(((Number) job.get("id")).longValue());
        return R.ok();
    }

    /**
     * 管理员删除用户所有文章
     */
    @PostMapping("/users/{id}/delete-articles")
    public R<Void> deleteUserArticles(@PathVariable Long id) {
        checkAdmin();
        while (true) {
            List<ArticleEntity> articles = articleMapper.selectPage(
                    new Page<>(1, 100, false),
                    new LambdaQueryWrapper<ArticleEntity>()
                            .eq(ArticleEntity::getUserId, id)
                            .orderByAsc(ArticleEntity::getId)).getRecords();
            if (articles.isEmpty()) break;
            for (ArticleEntity article : articles) {
                articleTagMapper.delete(new LambdaQueryWrapper<ArticleTagEntity>()
                        .eq(ArticleTagEntity::getArticleId, article.getId()));
                articleMapper.deleteById(article.getId());
            }
        }
        return R.ok();
    }

    /** 永久删除普通用户及其通过外键关联的数据。 */
    @DeleteMapping("/users/{id}")
    public R<Void> deleteUser(@PathVariable Long id, @RequestBody(required = false) Map<String, Object> body) {
        checkAdmin();
        if (id.equals(UserContext.getUserId())) return R.fail("不能删除当前管理员账号");
        UserEntity user = userMapper.selectById(id);
        if (user == null) return R.notFound("用户不存在");
        if ("admin".equals(user.getRole())) return R.fail("不能删除管理员账号");
        String confirmation = body == null ? null : String.valueOf(body.get("confirmation"));
        if (!"DELETE".equals(confirmation)) return R.fail("请确认删除操作");
        tokenSecurityService.revokeAll(id);
        userMapper.deleteById(id);
        auditLogService.record("USER_DELETE", id, "SUCCESS");
        return R.ok();
    }


    /**
     * 获取所有关注关系（管理员）
     */
    @GetMapping("/follows")
    public R<Map<String, Object>> getFollows(@RequestParam(defaultValue = "1") int page,
                                             @RequestParam(defaultValue = "50") int size,
                                             @RequestParam(required = false) Long userId,
                                             @RequestParam(defaultValue = "all") String direction) {
        checkAdmin();
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        if (!List.of("all", "followers", "following").contains(direction)) return R.fail("关注方向无效");
        return R.ok(followService.getAllFollows(page, size, userId, direction));
    }

    /**
     * 删除关注关系（管理员）
     */
    @DeleteMapping("/follows/{id}")
    public R<Void> deleteFollow(@PathVariable Long id) {
        checkAdmin();
        followService.deleteFollow(id);
        auditLogService.record("FOLLOW_DELETE", id, "SUCCESS");
        return R.ok();
    }

    private LocalDateTime expiryFrom(Object value) {
        if (!(value instanceof Number number) || number.longValue() <= 0) return null;
        return LocalDateTime.now().plusMinutes(number.longValue());
    }

    private String restrictionMessage(String action, LocalDateTime until) {
        return until == null ? "您的账号已被永久" + action : "您的账号已被" + action + "至 " + until;
    }

    private void clearExpiredRestrictions(UserEntity user) {
        boolean changed = false;
        LocalDateTime now = LocalDateTime.now();
        if (Boolean.TRUE.equals(user.getIsBanned()) && user.getBannedUntil() != null && !user.getBannedUntil().isAfter(now)) {
            user.setIsBanned(false);
            user.setBannedUntil(null);
            changed = true;
        }
        if (Boolean.TRUE.equals(user.getIsMuted()) && user.getMutedUntil() != null && !user.getMutedUntil().isAfter(now)) {
            user.setIsMuted(false);
            user.setMutedUntil(null);
            changed = true;
        }
        if (changed) userMapper.updateById(user);
    }

}
