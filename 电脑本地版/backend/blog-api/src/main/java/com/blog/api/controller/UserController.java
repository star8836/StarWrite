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
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final ArticleService articleService;
    private final UserMapper userMapper;
    private final LikeMapper likeMapper;
    private final CommentMapper commentMapper;
    private final NotificationMapper notificationMapper;
    private final AccessRequestMapper accessRequestMapper;
    private final FollowService followService;
    private final CommentService commentService;

    /** 支持按账号名(username)和用户名/昵称(nickname)查找用户。 */
    @GetMapping("/search")
    public R<List<Map<String, Object>>> searchUsers(@RequestParam String keyword) {
        String value = keyword == null ? "" : keyword.trim();
        if (value.isEmpty()) return R.ok(List.of());
        Long currentUserId = UserContext.getUserId();
        List<UserEntity> users = userMapper.selectList(new LambdaQueryWrapper<UserEntity>()
                .and(w -> w.like(UserEntity::getUsername, value).or().like(UserEntity::getNickname, value))
                .eq(UserEntity::getIsBanned, false)
                .last("LIMIT 30"));
        return R.ok(users.stream().map(u -> {
            Map<String, Object> item = new HashMap<>();
            item.put("id", u.getId());
            item.put("username", u.getUsername());
            item.put("nickname", u.getNickname());
            item.put("avatar", u.getAvatar());
            item.put("bio", u.getBio());
            item.put("following", followService.isFollowing(currentUserId, u.getId()));
            item.put("followedBy", followService.isFollowing(u.getId(), currentUserId));
            return item;
        }).collect(Collectors.toList()));
    }

    @GetMapping("/{id}/articles")
    public R<Page<ArticleEntity>> getUserArticles(@PathVariable Long id,
                                                   @RequestParam(defaultValue = "1") int page,
                                                   @RequestParam(defaultValue = "20") int size) {
        return R.ok(articleService.getUserArticles(id, page, size));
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
    public R<List<Map<String, Object>>> getLikedArticles() {
        Long userId = UserContext.getUserId();
        List<LikeEntity> likes = likeMapper.selectList(
                new LambdaQueryWrapper<LikeEntity>().eq(LikeEntity::getUserId, userId).orderByDesc(LikeEntity::getCreatedAt));
        List<Long> articleIds = likes.stream().map(LikeEntity::getArticleId).collect(Collectors.toList());
        if (articleIds.isEmpty()) return R.ok(List.of());
        List<ArticleEntity> articles = articleService.getArticlesByIds(articleIds);
        List<Map<String, Object>> result = articles.stream().map(a -> {
            Map<String, Object> m = new HashMap<>();
            m.put("id", a.getId()); m.put("title", a.getTitle()); m.put("content", a.getContent());
            m.put("likeCount", a.getLikeCount()); m.put("commentCount", a.getCommentCount()); m.put("createdAt", a.getCreatedAt());
            return m;
        }).collect(Collectors.toList());
        return R.ok(result);
    }

    @GetMapping("/me/comments")
    public R<List<Map<String, Object>>> getMyComments() {
        Long userId = UserContext.getUserId();
        List<CommentEntity> comments = commentMapper.selectList(
                new LambdaQueryWrapper<CommentEntity>().eq(CommentEntity::getUserId, userId).orderByDesc(CommentEntity::getCreatedAt));
        List<Map<String, Object>> result = comments.stream().map(c -> {
            Map<String, Object> m = new HashMap<>();
            m.put("id", c.getId()); m.put("articleId", c.getArticleId()); m.put("content", c.getContent()); m.put("createdAt", c.getCreatedAt());
            // 补充评论者用户名
            UserEntity commenter = userMapper.selectById(c.getUserId());
            m.put("authorName", commenter != null ? (commenter.getNickname() != null ? commenter.getNickname() : commenter.getUsername()) : "用户");
            return m;
        }).collect(Collectors.toList());
        return R.ok(result);
    }

    @GetMapping("/me/received-comments")
    public R<List<Map<String, Object>>> getReceivedComments() {
        Long userId = UserContext.getUserId();
        List<ArticleEntity> userArticles = articleService.getUserAllArticles(userId);
        List<Long> articleIds = userArticles.stream().map(ArticleEntity::getId).collect(Collectors.toList());
        if (articleIds.isEmpty()) return R.ok(List.of());
        List<CommentEntity> comments = commentMapper.selectList(
                new LambdaQueryWrapper<CommentEntity>().in(CommentEntity::getArticleId, articleIds).ne(CommentEntity::getUserId, userId).orderByDesc(CommentEntity::getCreatedAt));
        List<Map<String, Object>> result = comments.stream().map(c -> {
            Map<String, Object> m = new HashMap<>();
            m.put("id", c.getId()); m.put("articleId", c.getArticleId()); m.put("content", c.getContent()); m.put("createdAt", c.getCreatedAt());
            // 补充评论者用户名
            UserEntity commenter = userMapper.selectById(c.getUserId());
            m.put("authorName", commenter != null ? (commenter.getNickname() != null ? commenter.getNickname() : commenter.getUsername()) : "用户");
            return m;
        }).collect(Collectors.toList());
        return R.ok(result);
    }

    @PutMapping("/me/profile")
    public R<Map<String, Object>> updateProfile(@RequestBody Map<String, String> body) {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录");
        if (body.containsKey("nickname")) user.setNickname(body.get("nickname"));
        if (body.containsKey("avatar")) user.setAvatar(body.get("avatar"));
        if (body.containsKey("bio")) user.setBio(body.get("bio"));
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
    public R<Void> changePassword(@RequestBody Map<String, String> body) {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录");
        String oldPassword = body.get("oldPassword");
        String newPassword = body.get("newPassword");
        if (oldPassword == null || newPassword == null) return R.fail("参数不完整");
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
        if (!encoder.matches(oldPassword, user.getPasswordHash())) {
            return R.fail("旧密码错误");
        }
        user.setPasswordHash(encoder.encode(newPassword));
        userMapper.updateById(user);
        return R.ok();
    }

    /**
     * 设置手势密码
     */
    @PostMapping("/me/set-gesture")
    public R<Void> setGesture(@RequestBody Map<String, String> body) {
        Long userId = UserContext.getUserId();
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.unauthorized("未登录");
        String pattern = body.get("pattern");
        if (pattern == null || pattern.length() < 3) return R.fail("手势点位至少3个");
        user.setGesturePattern(pattern);
        userMapper.updateById(user);
        return R.ok();
    }

    /**
     * 手势验证 + 重置密码
     */
    @PostMapping("/reset-password-by-gesture")
    public R<String> resetPasswordByGesture(@RequestBody Map<String, String> body) {
        String username = body.get("username");
        String gesturePattern = body.get("gesturePattern");
        if (username == null || gesturePattern == null) return R.fail("参数不完整");
        UserEntity user = userMapper.selectOne(new LambdaQueryWrapper<UserEntity>().eq(UserEntity::getUsername, username));
        if (user == null) return R.fail("用户不存在");
        if (user.getGesturePattern() == null) return R.fail("未设置手势密保");
        if (!gesturePattern.equals(user.getGesturePattern())) return R.fail("手势验证失败");

        // 生成临时token，返回给前端用于设置新密码
        String resetToken = UUID.randomUUID().toString();
        user.setPasswordResetToken(resetToken);
        user.setPasswordResetExpire(LocalDateTime.now().plusMinutes(30));
        userMapper.updateById(user);
        return R.ok(resetToken);
    }

    /**
     * 手势验证后设置新密码
     */
    @PostMapping("/set-password-with-token")
    public R<Void> setPasswordWithToken(@RequestBody Map<String, String> body) {
        String token = body.get("token");
        String newPassword = body.get("newPassword");
        if (token == null || newPassword == null) return R.fail("参数不完整");
        UserEntity user = userMapper.selectOne(new LambdaQueryWrapper<UserEntity>().eq(UserEntity::getPasswordResetToken, token));
        if (user == null || user.getPasswordResetExpire() == null) return R.fail("令牌无效");
        if (user.getPasswordResetExpire().isBefore(LocalDateTime.now())) return R.fail("令牌已过期");
        BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
        user.setPasswordHash(encoder.encode(newPassword));
        user.setPasswordResetToken(null);
        user.setPasswordResetExpire(null);
        userMapper.updateById(user);
        return R.ok();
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
        info.put("hasGesture", user.getGesturePattern() != null);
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
    public R<List<Map<String, Object>>> getMyAccessRequests() {
        Long userId = UserContext.getUserId();
        List<AccessRequestEntity> requests = accessRequestMapper.selectList(
                new LambdaQueryWrapper<AccessRequestEntity>()
                        .eq(AccessRequestEntity::getRequesterId, userId)
                        .orderByDesc(AccessRequestEntity::getCreatedAt));
        List<Map<String, Object>> result = requests.stream().map(r -> {
            Map<String, Object> m = new HashMap<>();
            m.put("id", r.getId());
            m.put("articleId", r.getArticleId());
            m.put("reason", r.getReason());
            m.put("templateType", r.getTemplateType());
            m.put("status", r.getStatus());
            m.put("reply", r.getReply());
            m.put("createdAt", r.getCreatedAt());
            // 获取文章标题
            ArticleEntity article = articleService.getArticleById(r.getArticleId());
            m.put("articleTitle", article != null ? article.getTitle() : null);
            return m;
        }).collect(Collectors.toList());
        return R.ok(result);
    }

    /**
     * 当前用户收到的访问申请（需要审批的） - 全部状态
     */
    @GetMapping("/me/received-access-requests")
    public R<List<Map<String, Object>>> getReceivedAccessRequests(@RequestParam(required = false) String status) {
        Long userId = UserContext.getUserId();
        // 先查出用户的所有文章
        List<ArticleEntity> userArticles = articleService.getUserAllArticles(userId);
        if (userArticles.isEmpty()) return R.ok(List.of());
        List<Long> articleIds = userArticles.stream().map(ArticleEntity::getId).collect(Collectors.toList());
        // 查出这些文章的申请
        LambdaQueryWrapper<AccessRequestEntity> wrapper = new LambdaQueryWrapper<AccessRequestEntity>()
                .in(AccessRequestEntity::getArticleId, articleIds)
                .orderByDesc(AccessRequestEntity::getCreatedAt);
        if (status != null && !status.isBlank()) {
            wrapper.eq(AccessRequestEntity::getStatus, status);
        }
        List<AccessRequestEntity> requests = accessRequestMapper.selectList(wrapper);
        List<Map<String, Object>> result = requests.stream().map(r -> {
            Map<String, Object> m = new HashMap<>();
            m.put("id", r.getId());
            m.put("articleId", r.getArticleId());
            m.put("requesterId", r.getRequesterId());
            m.put("reason", r.getReason());
            m.put("templateType", r.getTemplateType());
            m.put("status", r.getStatus());
            m.put("createdAt", r.getCreatedAt());
            // 获取文章标题
            ArticleEntity article = articleService.getArticleById(r.getArticleId());
            m.put("articleTitle", article != null ? article.getTitle() : null);
            // 获取申请者信息
            UserEntity requester = userMapper.selectById(r.getRequesterId());
            if (requester != null) {
                m.put("requesterName", requester.getNickname() != null ? requester.getNickname() : requester.getUsername());
                m.put("requesterAvatar", requester.getAvatar());
            }
            return m;
        }).collect(Collectors.toList());
        return R.ok(result);
    }

    /**
     * 系统通知列表
     */
    @GetMapping("/me/notifications")
    public R<List<NotificationEntity>> getNotifications() {
        Long userId = UserContext.getUserId();
        List<NotificationEntity> list = notificationMapper.selectList(
                new LambdaQueryWrapper<NotificationEntity>()
                        .eq(NotificationEntity::getUserId, userId)
                        .orderByDesc(NotificationEntity::getCreatedAt));
        return R.ok(list);
    }
}
