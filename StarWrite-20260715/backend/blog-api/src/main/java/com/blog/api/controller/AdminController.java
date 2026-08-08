package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import com.blog.service.FollowService;
import com.blog.api.service.TokenSecurityService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 管理员接口（需要 role=admin）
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

    private void checkAdmin() {
        if (!"admin".equals(UserContext.getRole())) {
            throw new com.blog.common.exception.BlogException(403, "无权访问");
        }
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
        return R.ok(stats);
    }

    /**
     * 用户列表
     */
    @GetMapping("/users")
    public R<List<UserEntity>> users() {
        checkAdmin();
        List<UserEntity> users = userMapper.selectList(
                new LambdaQueryWrapper<UserEntity>()
                        .orderByDesc(UserEntity::getCreatedAt));
        users.forEach(u -> { u.setPasswordHash(null); u.setGesturePattern(null); u.setPasswordResetToken(null); u.setPasswordResetExpire(null); });
        return R.ok(users);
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
        user.setIsBanned(banned);
        userMapper.updateById(user);
        if (banned) tokenSecurityService.revokeAll(id);

        // 发送系统通知
        NotificationEntity notif = new NotificationEntity();
        notif.setUserId(id);
        notif.setType("system");
        notif.setContent(banned ? "您的账号已被封禁，请联系管理员" : "您的账号已被解封");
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
        user.setIsMuted(muted);
        userMapper.updateById(user);

        NotificationEntity notif = new NotificationEntity();
        notif.setUserId(id);
        notif.setType("system");
        notif.setContent(muted ? "您已被禁言，无法发表评论" : "您已被解除禁言");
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

        NotificationEntity notif = new NotificationEntity();
        notif.setUserId(article.getUserId());
        notif.setType("system");
        notif.setContent("您的文章《" + article.getTitle() + "》已被管理员下架");
        notif.setRelatedId(article.getId());
        notif.setIsRead(false);
        notificationMapper.insert(notif);
        return R.ok();
    }

    /**
     * 发送系统通知给所有用户
     */
    @PostMapping("/notify-all")
    public R<Void> notifyAll(@RequestBody Map<String, String> body) {
        checkAdmin();
        String content = body.get("content");
        if (content == null || content.isBlank()) return R.fail("内容不能为空");
        List<UserEntity> users = userMapper.selectList(null);
        for (UserEntity user : users) {
            NotificationEntity notif = new NotificationEntity();
            notif.setUserId(user.getId());
            notif.setType("system");
            notif.setContent(content);
            notif.setIsRead(false);
            notificationMapper.insert(notif);
        }
        return R.ok();
    }

    /**
     * 管理员删除用户所有文章
     */
    @PostMapping("/users/{id}/delete-articles")
    public R<Void> deleteUserArticles(@PathVariable Long id) {
        checkAdmin();
        List<ArticleEntity> articles = articleMapper.selectList(
                new LambdaQueryWrapper<ArticleEntity>().eq(ArticleEntity::getUserId, id));
        for (ArticleEntity a : articles) {
            articleTagMapper.delete(new LambdaQueryWrapper<ArticleTagEntity>()
                    .eq(ArticleTagEntity::getArticleId, a.getId()));
            articleMapper.deleteById(a.getId());
        }
        return R.ok();
    }


    /**
     * 获取所有关注关系（管理员）
     */
    @GetMapping("/follows")
    public R<Map<String, Object>> getFollows() {
        checkAdmin();
        List<Map<String, Object>> follows = followService.getAllFollows();
        Map<String, Object> result = new HashMap<>();
        result.put("follows", follows);
        result.put("total", follows.size());
        return R.ok(result);
    }

    /**
     * 删除关注关系（管理员）
     */
    @DeleteMapping("/follows/{id}")
    public R<Void> deleteFollow(@PathVariable Long id) {
        checkAdmin();
        followService.deleteFollow(id);
        return R.ok();
    }

}
