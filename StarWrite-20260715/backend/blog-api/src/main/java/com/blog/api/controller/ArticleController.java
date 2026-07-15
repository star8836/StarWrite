package com.blog.api.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.entity.TagEntity;
import com.blog.service.AccessRequestService;
import com.blog.service.ArticleService;
import com.blog.service.ai.AIService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/articles")
@RequiredArgsConstructor
public class ArticleController {

    private final AccessRequestService accessRequestService;
    private final ArticleService articleService;
    private final AIService aiService;

    /**
     * 推荐流（仅展示审核通过的文章）
     */
    @GetMapping
    public R<Page<ArticleEntity>> getArticles(@RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "20") int size,
                                               @RequestParam(required = false) String sort,
                                               @RequestParam(required = false) Integer days,
                                               @RequestParam(required = false) String from,
                                               @RequestParam(required = false) String to,
                                               @RequestParam(required = false) List<Long> tagIds) {
        Page<ArticleEntity> result = articleService.getPublicArticles(page, size, sort, days, from, to, tagIds);
        result.setRecords(articleService.enrichArticlesWithStatus(result.getRecords(), UserContext.getUserId()));
        return R.ok(result);
    }

    /**
     * 真随机流
     */
    @GetMapping("/random")
    public R<List<ArticleEntity>> getRandomArticles(@RequestParam(defaultValue = "20") int limit,
                                                     @RequestParam(required = false) Integer days,
                                                     @RequestParam(required = false) String from,
                                                     @RequestParam(required = false) String to,
                                                     @RequestParam(required = false) List<Long> tagIds) {
        List<ArticleEntity> articles = articleService.getRandomArticles(limit, days, from, to, tagIds);
        return R.ok(articleService.enrichArticlesWithStatus(articles, UserContext.getUserId()));
    }

    /**
     * 文章详情
     */
    @GetMapping("/{id}")
    public R<ArticleEntity> getArticle(@PathVariable Long id, HttpServletRequest request) {
        ArticleEntity article = articleService.getArticleById(id);
        if (article == null) {
            return R.notFound("文章不存在");
        }
        Long userId = UserContext.getUserId();
        String role = UserContext.getRole();
        if ("private".equals(article.getVisibility()) && !article.getUserId().equals(userId)) {
            return R.forbidden("该文章为私密状态");
        }
        // title_only 处理：只有作者、管理员、或有已批准访问申请的用户能看到完整内容
        if ("title_only".equals(article.getVisibility()) && !article.getUserId().equals(userId)) {
            boolean hasAccess = "admin".equals(role) || accessRequestService.hasAccess(id, userId);
            if (!hasAccess) {
                article.setContent("该文章仅限标题可见，请申请访问以查看完整内容");
                article = articleService.enrichArticle(article);
                // 通过扩展字段标记受限状态（使用非数据库字段）
                // 用 summary 字段传递受限标记
                return R.ok(article);
            }
        }
        if (!article.getUserId().equals(userId)) {
            articleService.incrementViewCount(id);
            article.setViewCount(article.getViewCount() + 1);
        }
        articleService.recordRead(userId, id, request.getRemoteAddr());
        return R.ok(articleService.enrichArticle(article));
    }

    /**
     * 获取文章的标签
     */
    @GetMapping("/{id}/tags")
    public R<List<TagEntity>> getArticleTags(@PathVariable Long id) {
        return R.ok(articleService.getArticleTags(id));
    }

    /**
     * 创建文章（草稿不审核，发布需审核）
     */
    @PostMapping
    public R<?> createArticle(@RequestBody ArticleRequest req) {
        ArticleEntity article = new ArticleEntity();
        article.setUserId(UserContext.getUserId());
        article.setTitle(req.getTitle());
        article.setContent(req.getContent());
        article.setSummary(req.getSummary());
        article.setCoverImage(req.getCoverImage());
        article.setVisibility(req.getVisibility() != null ? req.getVisibility() : "public");
        article.setStatus(req.getStatus() != null ? req.getStatus() : "draft");

        // 如果状态为 published，需要 AI 审核
        if ("published".equals(article.getStatus())) {
            Map<String, Object> moderation = aiService.moderateContent(article.getTitle(), article.getContent());
            boolean approved = Boolean.TRUE.equals(moderation.get("approved"));
            if (!approved) {
                Object reasonValue = moderation.get("reason");
                String reason = reasonValue instanceof String && !((String) reasonValue).isBlank()
                        ? (String) reasonValue : "内容包含违规信息";
                article.setModerationStatus("rejected");
                article.setModerationReason(reason);
                articleService.createArticle(article, req.getTagIds());
                return R.fail(400, "文章未通过审核：" + reason);
            }
            article.setModerationStatus("approved");
        } else {
            article.setModerationStatus("pending");
        }

        return R.ok(articleService.createArticle(article, req.getTagIds()));
    }

    /**
     * 更新文章（发布时重新审核）
     */
    @PutMapping("/{id}")
    public R<?> updateArticle(@PathVariable Long id, @RequestBody ArticleRequest req) {
        ArticleEntity exist = articleService.getArticleById(id);
        if (exist == null) return R.notFound("文章不存在");
        if (!exist.getUserId().equals(UserContext.getUserId())) {
            return R.forbidden("无权修改");
        }

        // 如果改为发布状态，需要审核
        if ("published".equals(req.getStatus())) {
            Map<String, Object> moderation = aiService.moderateContent(req.getTitle(), req.getContent());
            boolean approved = Boolean.TRUE.equals(moderation.get("approved"));
            if (!approved) {
                Object reasonValue = moderation.get("reason");
                String reason = reasonValue instanceof String && !((String) reasonValue).isBlank()
                        ? (String) reasonValue : "内容包含违规信息";
                exist.setTitle(req.getTitle());
                exist.setContent(req.getContent());
                exist.setSummary(req.getSummary());
                exist.setCoverImage(req.getCoverImage());
                exist.setVisibility(req.getVisibility());
                exist.setStatus("draft"); // 设为草稿
                exist.setModerationStatus("rejected");
                exist.setModerationReason(reason);
                articleService.updateArticle(exist, req.getTagIds());
                return R.fail(400, "文章未通过审核：" + reason);
            }
            exist.setModerationStatus("approved");
        }

        exist.setTitle(req.getTitle());
        exist.setContent(req.getContent());
        exist.setSummary(req.getSummary());
        exist.setCoverImage(req.getCoverImage());
        exist.setVisibility(req.getVisibility());
        exist.setStatus(req.getStatus());
        return R.ok(articleService.updateArticle(exist, req.getTagIds()));
    }

    @DeleteMapping("/{id}")
    public R<Void> deleteArticle(@PathVariable Long id) {
        ArticleEntity exist = articleService.getArticleById(id);
        if (exist == null) return R.notFound("文章不存在");
        Long userId = UserContext.getUserId();
        String role = UserContext.getRole();
        if (!exist.getUserId().equals(userId) && !"admin".equals(role)) {
            return R.forbidden("无权删除");
        }
        articleService.deleteArticle(id);
        return R.ok();
    }

    @PatchMapping("/{id}/visibility")
    public R<Void> updateVisibility(@PathVariable Long id, @RequestParam String visibility) {
        ArticleEntity exist = articleService.getArticleById(id);
        if (exist == null) return R.notFound("文章不存在");
        if (!exist.getUserId().equals(UserContext.getUserId())) {
            return R.forbidden("无权修改");
        }
        exist.setVisibility(visibility);
        articleService.updateArticle(exist, null);
        return R.ok();
    }

    @PostMapping("/{id}/like")
    public R<Boolean> likeArticle(@PathVariable Long id) {
        return R.ok(articleService.toggleLike(UserContext.getUserId(), id));
    }

    @GetMapping("/{id}/like-status")
    public R<Boolean> likeStatus(@PathVariable Long id) {
        return R.ok(articleService.isLiked(UserContext.getUserId(), id));
    }



    /**
     * 搜索文章
     */
    @GetMapping("/search")
    public R<Page<ArticleEntity>> searchArticles(@RequestParam(defaultValue = "1") int page,
                                                  @RequestParam(defaultValue = "20") int size,
                                                  @RequestParam String keyword,
                                                  @RequestParam(defaultValue = "title") String type,
                                                  @RequestParam(required = false) Integer days,
                                                  @RequestParam(required = false) String from,
                                                  @RequestParam(required = false) String to,
                                                  @RequestParam(required = false) List<Long> tagIds) {
        Page<ArticleEntity> result = articleService.searchArticles(keyword, type, page, size, days, from, to, tagIds);
        result.setRecords(articleService.enrichArticlesWithStatus(result.getRecords(), UserContext.getUserId()));
        return R.ok(result);
    }

    /**
     * 获取关注的作者的最新文章
     */
    @GetMapping("/following")
    public R<List<ArticleEntity>> getFollowingArticles() {
        Long userId = UserContext.getUserId();
        if (userId == null) return R.ok(List.of());
        return R.ok(articleService.getFollowingArticles(userId));
    }

    /**
     * 标记文章为已读
     */
    @PostMapping("/{id}/mark-read")
    public R<Void> markAsRead(@PathVariable Long id) {
        articleService.markAsRead(UserContext.getUserId(), id);
        return R.ok();
    }

    @Data
    public static class ArticleRequest {
        private String title;
        private String content;
        private String summary;
        private String coverImage;
        private String visibility;
        private String status;
        private List<Long> tagIds;
    }
}
