package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import com.blog.service.ArticleService;
import com.blog.service.CommentService;
import com.blog.service.FollowService;
import com.blog.api.service.AuthCookieService;
import com.blog.api.service.EmailCodeService;
import com.blog.api.service.MailDeliveryService;
import com.blog.api.service.TokenSecurityService;
import com.blog.api.service.MediaCleanupService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 用户资料、账号安全、个人统计与管理视图接口。
 *
 * <p>包含改密、删号、手势找回等高风险操作。敏感字段在返回前清除，
 * 改密和删号后会截断旧 JWT 并清理浏览器会话。</p>
 */
@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final ArticleService articleService;
    private final UserMapper userMapper;
    private final LikeMapper likeMapper;
    private final CommentMapper commentMapper;
    private final AccessRequestMapper accessRequestMapper;
    private final FollowService followService;
    private final CommentService commentService;
    private final ReadLogMapper readLogMapper;
    private final TokenSecurityService tokenSecurityService;
    private final AuthCookieService authCookieService;
    private final EmailCodeService emailCodeService;
    private final MediaCleanupService mediaCleanupService;
    private final JdbcTemplate jdbc;

    /** 支持按账号名(username)和用户名/昵称(nickname)查找用户。 */
    @GetMapping("/search")
    public R<List<Map<String, Object>>> searchUsers(@RequestParam String keyword) {
        String value = keyword == null ? "" : keyword.trim();
        if (value.isEmpty()) return R.ok(List.of());
        Long currentUserId = UserContext.getUserId();
        List<UserEntity> users = userMapper.selectList(new LambdaQueryWrapper<UserEntity>()
                .and(w -> w.like(UserEntity::getUsername, value).or().like(UserEntity::getNickname, value))
                .ne(currentUserId != null, UserEntity::getId, currentUserId)
                .eq(UserEntity::getIsBanned, false)
                .last("LIMIT 30"));
        Map<Long, boolean[]> relations = followService.getRelations(currentUserId,
                users.stream().map(UserEntity::getId).toList());
        return R.ok(users.stream().map(u -> {
            Map<String, Object> item = new HashMap<>();
            item.put("id", u.getId());
            item.put("username", u.getUsername());
            item.put("nickname", u.getNickname());
            item.put("avatar", u.getAvatar());
            item.put("bio", u.getBio());
            boolean[] flags = relations.getOrDefault(u.getId(), new boolean[]{false, false});
            item.put("following", flags[0]);
            item.put("followedBy", flags[1]);
            return item;
        }).collect(Collectors.toList()));
    }

    /** 群邀请候选：只返回双向关注用户，支持服务端搜索和分页。 */
    @GetMapping("/me/mutuals")
    public R<Map<String, Object>> mutualFriends(@RequestParam(defaultValue = "1") int page,
                                                @RequestParam(defaultValue = "20") int size,
                                                @RequestParam(defaultValue = "") String keyword) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        Long userId = UserContext.getUserId();
        if (userId == null) return R.unauthorized("请先登录");
        String query = "%" + (keyword == null ? "" : keyword.trim()) + "%";
        Long total = jdbc.queryForObject("""
                SELECT COUNT(*) FROM user_follow mine
                  JOIN user_follow reverse_follow
                    ON reverse_follow.follower_id=mine.followee_id AND reverse_follow.followee_id=mine.follower_id
                  JOIN user u ON u.id=mine.followee_id
                 WHERE mine.follower_id=? AND u.is_banned=0
                   AND (u.username LIKE ? OR COALESCE(u.nickname,'') LIKE ?)
                """, Long.class, userId, query, query);
        List<Map<String, Object>> records = jdbc.queryForList("""
                SELECT u.id,u.username,u.nickname,u.avatar
                  FROM user_follow mine
                  JOIN user_follow reverse_follow
                    ON reverse_follow.follower_id=mine.followee_id AND reverse_follow.followee_id=mine.follower_id
                  JOIN user u ON u.id=mine.followee_id
                 WHERE mine.follower_id=? AND u.is_banned=0
                   AND (u.username LIKE ? OR COALESCE(u.nickname,'') LIKE ?)
              ORDER BY COALESCE(u.nickname,u.username),u.id LIMIT ? OFFSET ?
                """, userId, query, query, size, (page - 1) * size);
        Map<String, Object> result = new HashMap<>();
        result.put("records", records);
        result.put("total", total == null ? 0 : total);
        result.put("pages", total == null ? 0 : (total + size - 1) / size);
        return R.ok(result);
    }

    @GetMapping("/{id}/articles")
    public R<Page<ArticleEntity>> getUserArticles(@PathVariable Long id,
                                                   @RequestParam(defaultValue = "1") int page,
                                                   @RequestParam(defaultValue = "20") int size,
                                                   @RequestParam(required = false) String status) {
        return R.ok(articleService.getUserArticles(id, UserContext.getUserId(), page, size, status));
    }

    /**
     * 获取用户统计
     */
    @GetMapping("/me/stats")
    public R<Map<String, Object>> getMyStats() {
        Long userId = UserContext.getUserId();
        Map<String, Object> stats = new HashMap<>();
        stats.put("publishedCount", articleService.getUserPublishedCount(userId));
        stats.put("draftCount", articleService.getUserDraftCount(userId));
        stats.put("totalLikes", articleService.getUserTotalLikes(userId));
        stats.put("totalComments", articleService.getUserTotalComments(userId));
        return R.ok(stats);
    }

    @GetMapping("/me/liked-articles")
    public R<Map<String, Object>> getLikedArticles(@RequestParam(defaultValue = "1") int page,
                                                    @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        Long userId = UserContext.getUserId();
        Page<LikeEntity> likes = likeMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<LikeEntity>().eq(LikeEntity::getUserId, userId).orderByDesc(LikeEntity::getCreatedAt));
        List<Long> articleIds = likes.getRecords().stream().map(LikeEntity::getArticleId).collect(Collectors.toList());
        if (articleIds.isEmpty()) return R.ok(pageResult(List.of(), likes.getTotal(), likes.getPages()));
        List<ArticleEntity> articles = articleService.getArticlesByIds(articleIds);
        Map<Long, ArticleEntity> byId = articles.stream().collect(Collectors.toMap(ArticleEntity::getId, value -> value));
        List<Map<String, Object>> ordered = articleIds.stream().map(byId::get).filter(java.util.Objects::nonNull).map(a -> {
            Map<String, Object> m = new HashMap<>();
            m.put("id", a.getId()); m.put("title", a.getTitle()); m.put("content", a.getContent());
            m.put("likeCount", a.getLikeCount()); m.put("commentCount", a.getCommentCount()); m.put("createdAt", a.getCreatedAt());
            return m;
        }).toList();
        return R.ok(pageResult(ordered, likes.getTotal(), likes.getPages()));
    }

    @GetMapping("/me/comments")
    public R<Map<String, Object>> getMyComments(@RequestParam(defaultValue = "1") int page,
                                                @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        Long userId = UserContext.getUserId();
        Page<CommentEntity> commentPage = commentMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<CommentEntity>().eq(CommentEntity::getUserId, userId).orderByDesc(CommentEntity::getCreatedAt));
        List<CommentEntity> comments = commentPage.getRecords();
        Map<Long, UserEntity> authors = batchCommentAuthors(comments);
        List<Map<String, Object>> result = comments.stream().map(c -> {
            Map<String, Object> m = new HashMap<>();
            m.put("id", c.getId()); m.put("articleId", c.getArticleId()); m.put("content", c.getContent()); m.put("createdAt", c.getCreatedAt());
            // 补充评论者用户名
            UserEntity commenter = authors.get(c.getUserId());
            m.put("authorName", commenter != null ? (commenter.getNickname() != null ? commenter.getNickname() : commenter.getUsername()) : "用户");
            return m;
        }).collect(Collectors.toList());
        return R.ok(pageResult(result, commentPage.getTotal(), commentPage.getPages()));
    }

    @GetMapping("/me/received-comments")
    public R<Map<String, Object>> getReceivedComments(@RequestParam(defaultValue = "1") int page,
                                                       @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        Long userId = UserContext.getUserId();
        Long total = jdbc.queryForObject("""
                SELECT COUNT(*) FROM comment c JOIN article a ON a.id=c.article_id
                 WHERE a.user_id=? AND c.user_id<>? AND a.deleted_at IS NULL
                """, Long.class, userId, userId);
        List<Map<String, Object>> result = jdbc.queryForList("""
                SELECT c.id,c.article_id AS articleId,c.user_id AS userId,c.content,c.created_at AS createdAt,
                       COALESCE(u.nickname,u.username,'用户') AS authorName
                  FROM comment c JOIN article a ON a.id=c.article_id LEFT JOIN user u ON u.id=c.user_id
                 WHERE a.user_id=? AND c.user_id<>? AND a.deleted_at IS NULL
              ORDER BY c.created_at DESC LIMIT ? OFFSET ?
                """, userId, userId, size, (page - 1) * size);
        return R.ok(pageResult(result, total == null ? 0 : total, pages(total == null ? 0 : total, size)));
    }

    private Map<Long, UserEntity> batchCommentAuthors(List<CommentEntity> comments) {
        List<Long> userIds = comments.stream().map(CommentEntity::getUserId)
                .filter(java.util.Objects::nonNull).distinct().toList();
        if (userIds.isEmpty()) return Map.of();
        return userMapper.selectBatchIds(userIds).stream()
                .collect(Collectors.toMap(UserEntity::getId, user -> user));
    }

    @PutMapping("/me/profile")
    @Transactional(rollbackFor = Exception.class)
    public R<Map<String, Object>> updateProfile(@RequestBody Map<String, String> body) {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录");
        if (body.containsKey("nickname")) {
            String nickname = body.get("nickname");
            if (nickname != null && nickname.length() > 50) return R.fail("昵称不能超过 50 个字符");
            user.setNickname(nickname);
        }
        if (body.containsKey("avatar")) {
            String avatar = body.get("avatar");
            if (avatar != null && !avatar.isBlank() && !avatar.startsWith("/uploads/")) return R.fail("头像地址无效");
            String previousAvatar = user.getAvatar();
            user.setAvatar(avatar);
            if (previousAvatar != null && !previousAvatar.equals(avatar)) {
                mediaCleanupService.markPathForCleanup(userId, previousAvatar);
            }
        }
        if (body.containsKey("bio")) {
            String bio = body.get("bio");
            if (bio != null && bio.length() > 500) return R.fail("个人简介不能超过 500 个字符");
            user.setBio(bio);
        }
        userMapper.updateById(user);
        Map<String, Object> result = new HashMap<>();
        result.put("id", user.getId()); result.put("username", user.getUsername());
        result.put("nickname", user.getNickname()); result.put("avatar", user.getAvatar());
        return R.ok(result);
    }

    /**
     * 修改密码（旧密码验证）
     */
    @PostMapping("/me/change-password")
    public R<Void> changePassword(@RequestBody Map<String, String> body, HttpServletResponse response) {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录");
        String oldPassword = body.get("oldPassword");
        String newPassword = body.get("newPassword");
        if (oldPassword == null || newPassword == null) return R.fail("参数不完整");
        if (newPassword.length() < 8 || newPassword.length() > 72) return R.fail("新密码长度应为 8-72 位");
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
        if (!encoder.matches(oldPassword, user.getPasswordHash())) {
            return R.fail("旧密码错误");
        }
        user.setPasswordHash(encoder.encode(newPassword));
        userMapper.updateById(user);
        tokenSecurityService.revokeAll(userId);
        authCookieService.clear(response);
        return R.ok();
    }

    /** 永久注销当前账号，关联内容由数据库外键级联删除。 */
    @DeleteMapping("/me/account")
    @Transactional(rollbackFor = Exception.class)
    public R<Void> deleteMyAccount(@RequestBody Map<String, String> body, HttpServletResponse response) {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录或账号不存在");
        String password = body.get("password");
        String confirmation = body.get("confirmation");
        if (password == null || password.isBlank()) return R.fail("请输入当前密码");
        if (!"注销账号".equals(confirmation)) return R.fail("请输入“注销账号”确认操作");
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
        if (!encoder.matches(password, user.getPasswordHash())) return R.fail("当前密码错误");
        tokenSecurityService.revokeAll(userId);
        mediaCleanupService.markOwnerForCleanup(userId);
        readLogMapper.delete(new LambdaQueryWrapper<ReadLogEntity>().eq(ReadLogEntity::getUserId, userId));
        userMapper.deleteById(userId);
        authCookieService.clear(response);
        return R.ok();
    }

    @PostMapping("/me/email/code")
    public R<EmailCodeService.CodeIssued> requestEmailChangeCode(@RequestBody Map<String, String> body,
                                                                 HttpServletRequest request) {
        String newEmail = emailCodeService.normalizeEmail(body.get("email"));
        Long existing = userMapper.selectCount(new LambdaQueryWrapper<UserEntity>()
                .eq(UserEntity::getEmail, newEmail)
                .ne(UserEntity::getId, UserContext.getUserId()));
        if (existing > 0) return R.fail("该邮箱已绑定其他账号");
        return R.ok(emailCodeService.issue(EmailCodeService.Purpose.CHANGE_EMAIL, newEmail, request));
    }

    @PutMapping("/me/email")
    public R<Map<String, Object>> updateEmail(@RequestBody Map<String, String> body) {
        UserEntity user = userMapper.selectById(UserContext.getUserId());
        if (user == null) return R.unauthorized("未登录");
        boolean replacingExistingEmail = user.getEmail() != null && !user.getEmail().isBlank();
        if (replacingExistingEmail) {
            String password = body.get("password");
            if (password == null || !new BCryptPasswordEncoder().matches(password, user.getPasswordHash())) {
                return R.fail("更换已绑定邮箱需要验证当前密码");
            }
        }
        String newEmail = emailCodeService.normalizeEmail(body.get("email"));
        Long existing = userMapper.selectCount(new LambdaQueryWrapper<UserEntity>()
                .eq(UserEntity::getEmail, newEmail)
                .ne(UserEntity::getId, user.getId()));
        if (existing > 0) return R.fail("该邮箱已绑定其他账号");
        emailCodeService.verifyAndConsume(
                EmailCodeService.Purpose.CHANGE_EMAIL, newEmail, body.get("emailCode"));
        user.setEmail(newEmail);
        user.setEmailVerifiedAt(LocalDateTime.now());
        user.setGesturePattern(null);
        userMapper.updateById(user);
        tokenSecurityService.revokeAll(user.getId());
        Map<String, Object> result = new HashMap<>();
        result.put("email", newEmail);
        result.put("maskedEmail", MailDeliveryService.mask(newEmail));
        result.put("reauthenticationRequired", true);
        return R.ok(result);
    }

    /**
     * 获取当前用户信息（含权限状态）
     */
    @GetMapping("/me/info")
    public R<Map<String, Object>> getMyInfo() {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录");
        Map<String, Object> info = new HashMap<>();
        info.put("id", user.getId());
        info.put("username", user.getUsername());
        info.put("nickname", user.getNickname());
        info.put("avatar", user.getAvatar());
        info.put("role", user.getRole());
        info.put("isBanned", user.getIsBanned());
        info.put("isMuted", user.getIsMuted());
        info.put("showBadge", user.getShowBadge());
        info.put("email", user.getEmail());
        info.put("maskedEmail", MailDeliveryService.mask(user.getEmail()));
        info.put("emailVerified", user.getEmailVerifiedAt() != null);
        return R.ok(info);
    }

    /**
     * 切换红点显示
     */
    @PostMapping("/me/toggle-badge")
    public R<Void> toggleBadge(@RequestBody Map<String, Boolean> body) {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录");
        boolean show = body.getOrDefault("show", true);
        user.setShowBadge(show);
        userMapper.updateById(user);
        return R.ok();
    }

    /**
     * 获取用户公开资料（含粉丝数、关注数、文章数）
     */
    @GetMapping("/{id}/profile")
    public R<Map<String, Object>> getUserProfile(@PathVariable Long id) {
        UserEntity user = userMapper.selectById(id);
        if (user == null) return R.notFound("用户不存在");
        Map<String, Object> profile = new HashMap<>();
        profile.put("id", user.getId());
        profile.put("username", user.getUsername());
        profile.put("nickname", user.getNickname());
        profile.put("avatar", user.getAvatar());
        profile.put("bio", user.getBio());
        profile.put("followerCount", followService.getFollowerCount(id));
        profile.put("followingCount", followService.getFollowingCount(id));
        profile.put("articleCount", articleService.getUserPublishedCount(id));
        profile.put("showBadge", user.getShowBadge());
        return R.ok(profile);
    }

    /**
     * 当前用户提交的访问申请列表
     */
    @GetMapping("/me/access-requests")
    public R<Map<String, Object>> getMyAccessRequests(@RequestParam(defaultValue = "1") int page,
                                                       @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        Long userId = UserContext.getUserId();
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM access_request WHERE requester_id=?", Long.class, userId);
        List<Map<String, Object>> records = jdbc.queryForList("""
                SELECT r.id,r.article_id AS articleId,r.reason,r.template_type AS templateType,
                       r.status,r.reply,r.created_at AS createdAt,a.title AS articleTitle
                  FROM access_request r LEFT JOIN article a ON a.id=r.article_id
                 WHERE r.requester_id=? ORDER BY r.created_at DESC LIMIT ? OFFSET ?
                """, userId, size, (page - 1) * size);
        long count = total == null ? 0 : total;
        return R.ok(pageResult(records, count, pages(count, size)));
    }

    /**
     * 当前用户收到的访问申请（需要审批的） - 全部状态
     */
    @GetMapping("/me/received-access-requests")
    public R<Map<String, Object>> getReceivedAccessRequests(@RequestParam(required = false) String status,
                                                            @RequestParam(defaultValue = "1") int page,
                                                            @RequestParam(defaultValue = "20") int size) {
        validatePage(page, size);
        Long userId = UserContext.getUserId();
        boolean filtered = status != null && !status.isBlank();
        String where = filtered ? " AND r.status=?" : "";
        Object[] countArgs = filtered ? new Object[]{userId, status} : new Object[]{userId};
        Long total = jdbc.queryForObject("""
                SELECT COUNT(*) FROM access_request r JOIN article a ON a.id=r.article_id
                 WHERE a.user_id=? AND a.deleted_at IS NULL
                """ + where, Long.class, countArgs);
        List<Object> args = new java.util.ArrayList<>();
        args.add(userId); if (filtered) args.add(status); args.add(size); args.add((page - 1) * size);
        List<Map<String, Object>> records = jdbc.queryForList("""
                SELECT r.id,r.article_id AS articleId,r.requester_id AS requesterId,r.reason,
                       r.template_type AS templateType,r.status,r.created_at AS createdAt,
                       a.title AS articleTitle,COALESCE(u.nickname,u.username) AS requesterName,u.avatar AS requesterAvatar
                  FROM access_request r JOIN article a ON a.id=r.article_id LEFT JOIN user u ON u.id=r.requester_id
                 WHERE a.user_id=? AND a.deleted_at IS NULL
                """ + where + " ORDER BY r.created_at DESC LIMIT ? OFFSET ?", args.toArray());
        long count = total == null ? 0 : total;
        return R.ok(pageResult(records, count, pages(count, size)));
    }

    /**
     * 系统通知列表
     */
    private void validatePage(int page, int size) {
        if (page < 1 || size < 1 || size > 100) throw com.blog.common.exception.BlogException.badRequest("分页参数无效");
    }

    private long pages(long total, int size) {
        return (total + size - 1) / size;
    }

    private Map<String, Object> pageResult(List<?> records, long total, long pages) {
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("records", records);
        result.put("total", total);
        result.put("pages", pages);
        return result;
    }
}
