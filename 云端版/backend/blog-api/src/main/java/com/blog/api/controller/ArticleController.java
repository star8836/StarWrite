package com.blog.api.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.exception.BlogException;
import com.blog.common.result.R;
import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.entity.TagEntity;
import com.blog.service.ArticleAccessService;
import com.blog.service.ArticleService;
import com.blog.service.GroupService;
import com.blog.service.ai.AIService;
import com.blog.api.service.AbusePreventionService;
import com.blog.api.service.MediaSignatureService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 文章领域的 REST 总入口。
 *
 * <p>连接发布/草稿/历史版本、搜索推荐、可见性、点赞阅读和合集封面。
 * Controller 处理输入边界与审核编排，版本链和跨表迁移由 ArticleService 事务保证。</p>
 */
@RestController
@RequestMapping("/api/v1/articles")
@RequiredArgsConstructor
public class ArticleController {

    private final ArticleAccessService articleAccessService;
    private final ArticleService articleService;
    private final AIService aiService;
    private final AbusePreventionService abusePreventionService;
    private final GroupService groupService;
    private final MediaSignatureService mediaSignatureService;

    @Value("${ai.moderation.fail-closed:false}")
    private boolean moderationFailClosed;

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

    @GetMapping("/random-page")
    public R<Page<ArticleEntity>> getRandomArticlePage(@RequestParam(defaultValue = "1") int page,
                                                        @RequestParam(defaultValue = "20") int size,
                                                        @RequestParam long seed,
                                                        @RequestParam(required = false) Integer days,
                                                        @RequestParam(required = false) String from,
                                                        @RequestParam(required = false) String to,
                                                        @RequestParam(required = false) List<Long> tagIds) {
        Page<ArticleEntity> result = articleService.getRandomArticlePage(page, size, seed, days, from, to, tagIds);
        result.setRecords(articleService.enrichArticlesWithStatus(result.getRecords(), UserContext.getUserId()));
        return R.ok(result);
    }

    /**
     * 文章详情
     */
    @GetMapping("/{id}")
    public R<ArticleEntity> getArticle(@PathVariable Long id, HttpServletRequest request) {
        Long userId = UserContext.getUserId();
        ArticleAccessService.Decision access = articleAccessService.requireVisible(id, userId, UserContext.getRole());
        ArticleEntity article = access.getArticle();
        article.setGroupIds(groupService.articleGroupIds(id));
        if (!access.canReadFullText()) {
            article.setContent("该文章仅展示标题和摘要，请申请访问后查看全文");
            return R.ok(mediaSignatureService.signArticle(
                    articleService.enrichArticle(article), article, false));
        }
        if (!"admin".equals(UserContext.getRole()) && !article.getUserId().equals(userId)) {
            articleService.incrementViewCount(id);
            article.setViewCount(article.getViewCount() + 1);
        }
        if (!"admin".equals(UserContext.getRole())) articleService.recordRead(userId, id, request.getRemoteAddr());
        return R.ok(mediaSignatureService.signArticle(
                articleService.enrichArticle(article), article, true));
    }

    /**
     * 获取文章的标签
     */
    @GetMapping("/{id}/tags")
    public R<List<TagEntity>> getArticleTags(@PathVariable Long id) {
        articleAccessService.requireVisible(id, UserContext.getUserId(), UserContext.getRole());
        return R.ok(articleService.getArticleTags(id));
    }

    /**
     * 创建文章（草稿不审核，发布需审核）
     */
    @PostMapping
    public R<?> createArticle(@RequestBody ArticleRequest req) {
        boolean administrator = "admin".equals(UserContext.getRole());
        String validationError = validateArticleRequest(req, administrator);
        if (validationError != null) return R.fail(validationError);
        Long userId = UserContext.getUserId();
        boolean publishing = "published".equals(req.getStatus()) || "scheduled".equals(req.getStatus());
        if (!administrator) {
            try {
                abusePreventionService.checkArticleCreation(userId);
                if (publishing) abusePreventionService.checkPublication(userId);
            } catch (AbusePreventionService.QuotaExceededException exception) {
                return R.fail(429, exception.getMessage());
            }
        }
        ArticleEntity article = new ArticleEntity();
        article.setUserId(userId);
        article.setTitle(req.getTitle() == null ? "" : req.getTitle());
        article.setContent(req.getContent() == null ? "" : req.getContent());
        article.setSummary(req.getSummary());
        article.setCoverImage(req.getCoverImage());
        article.setVisibility(req.getVisibility() != null ? req.getVisibility() : "public");
        article.setPublishScope(req.getPublishScope() != null ? req.getPublishScope() : "public");
        article.setStatus(req.getStatus() != null ? req.getStatus() : "draft");
        article.setScheduledAt(req.getScheduledAt());

        // 如果状态为 published，需要 AI 审核
        if (publishing) {
            ModerationDecision moderation = moderate(article.getTitle(), article.getContent());
            if (!moderation.approved()) {
                article.setStatus("draft");
                article.setModerationStatus(moderation.serviceAvailable() ? "rejected" : "pending");
                article.setModerationReason(moderation.reason());
                articleService.createArticle(article, req.getTagIds());
                return R.fail(moderation.serviceAvailable() ? 400 : 503,
                        moderation.serviceAvailable() ? "文章未通过审核：" + moderation.reason() : moderation.reason());
            }
            article.setModerationStatus("approved");
        } else {
            article.setModerationStatus("pending");
        }

        ArticleEntity created = articleService.createArticle(article, req.getTagIds());
        groupService.assignArticle(created.getId(), userId, article.getPublishScope(), req.getGroupIds());
        if (publishing && !administrator) abusePreventionService.recordPublication(userId, created.getId());
        return R.ok(created);
    }

    /**
     * 更新文章（发布时重新审核）
     */
    @PutMapping("/{id}")
    public R<?> updateArticle(@PathVariable Long id, @RequestBody ArticleRequest req) {
        boolean administrator = "admin".equals(UserContext.getRole());
        String validationError = validateArticleRequest(req, administrator);
        if (validationError != null) return R.fail(validationError);
        ArticleEntity exist = articleService.getArticleById(id);
        if (exist == null) return R.notFound("文章不存在");
        if (!exist.getUserId().equals(UserContext.getUserId())) {
            return R.forbidden("无权修改");
        }
        boolean publicationEvent = ("published".equals(req.getStatus()) || "scheduled".equals(req.getStatus()))
                && (!"published".equals(exist.getStatus()) || Boolean.TRUE.equals(req.getHistoryMode()));
        if (publicationEvent && !administrator) {
            try {
                abusePreventionService.checkPublication(UserContext.getUserId());
            } catch (AbusePreventionService.QuotaExceededException exception) {
                return R.fail(429, exception.getMessage());
            }
        }

        // 如果改为发布状态，需要审核
        if ("published".equals(req.getStatus()) || "scheduled".equals(req.getStatus())) {
            ModerationDecision moderation = moderate(req.getTitle(), req.getContent());
            if (!moderation.approved()) {
                exist.setTitle(req.getTitle());
                exist.setContent(req.getContent());
                exist.setSummary(req.getSummary());
                exist.setCoverImage(req.getCoverImage());
                exist.setVisibility(req.getVisibility());
                exist.setStatus("draft");
                exist.setModerationStatus(moderation.serviceAvailable() ? "rejected" : "pending");
                exist.setModerationReason(moderation.reason());
                articleService.updateArticle(exist, req.getTagIds());
                return R.fail(moderation.serviceAvailable() ? 400 : 503,
                        moderation.serviceAvailable() ? "文章未通过审核：" + moderation.reason() : moderation.reason());
            }
            exist.setModerationStatus("approved");
        }

        exist.setTitle(req.getTitle() == null ? "" : req.getTitle());
        exist.setContent(req.getContent() == null ? "" : req.getContent());
        exist.setSummary(req.getSummary());
        exist.setCoverImage(req.getCoverImage());
        exist.setVisibility(req.getVisibility());
        exist.setPublishScope(req.getPublishScope() != null ? req.getPublishScope() : "public");
        exist.setStatus(req.getStatus());
        exist.setScheduledAt(req.getScheduledAt());
        if ("published".equals(req.getStatus())) {
            ArticleEntity updated = Boolean.TRUE.equals(req.getHistoryMode())
                    ? articleService.updateArticleWithHistory(exist, exist, req.getTagIds())
                    : articleService.publishWithoutHistory(exist, req.getTagIds());
            groupService.assignArticle(id, UserContext.getUserId(), exist.getPublishScope(), req.getGroupIds());
            if (publicationEvent && !administrator) {
                abusePreventionService.recordPublication(UserContext.getUserId(), id);
            }
            return R.ok(updated);
        }
        ArticleEntity updated = articleService.updateArticle(exist, req.getTagIds());
        groupService.assignArticle(id, UserContext.getUserId(), exist.getPublishScope(), req.getGroupIds());
        return R.ok(updated);
    }

    private String validateArticleRequest(ArticleRequest req, boolean administrator) {
        if (req == null) return "文章内容不能为空";
        boolean publishing = "published".equals(req.getStatus()) || "scheduled".equals(req.getStatus());
        if (publishing && (req.getTitle() == null || req.getTitle().isBlank())) return "请输入文章标题";
        if (req.getTitle() != null && req.getTitle().length() > 200) return "文章标题不能超过 200 个字符";
        if (req.getSummary() != null && req.getSummary().length() > 300) return "文章摘要不能超过 300 个字符";
        if (publishing && (req.getContent() == null || req.getContent().isBlank())) return "文章正文不能为空";
        if (!administrator && req.getContent() != null && req.getContent().length() > 500_000) return "文章正文过长，请拆分后发布";
        if (req.getCoverImage() != null && req.getCoverImage().length() > 500) return "封面地址过长";
        if (req.getVisibility() != null && !List.of("public", "private", "title_only").contains(req.getVisibility())) {
            return "文章可见范围无效";
        }
        if (req.getStatus() != null && !List.of("draft", "published", "scheduled").contains(req.getStatus())) {
            return "文章状态无效";
        }
        if ("scheduled".equals(req.getStatus()) && (req.getScheduledAt() == null
                || !req.getScheduledAt().isAfter(java.time.LocalDateTime.now().plusMinutes(1)))) {
            return "定时发布时间至少应晚于当前时间 1 分钟";
        }
        if (req.getPublishScope() != null && !List.of("public", "group").contains(req.getPublishScope())) return "发布频道无效";
        if ("group".equals(req.getPublishScope()) && publishing
                && (req.getGroupIds() == null || req.getGroupIds().isEmpty())) return "请选择至少一个发布群组";
        return null;
    }

    @GetMapping("/{id}/versions")
    public R<List<ArticleEntity>> getVersions(@PathVariable Long id) {
        ArticleEntity article = articleAccessService.requireFull(id, UserContext.getUserId(), UserContext.getRole());
        List<ArticleEntity> versions = articleService.getVersions(id);
        versions.forEach(version -> mediaSignatureService.signArticle(version, article, true));
        return R.ok(versions);
    }

    @PostMapping("/{id}/draft-collection")
    public R<?> createDraftCollection(@PathVariable Long id, @RequestBody DraftCollectionRequest req) {
        ArticleEntity edited = new ArticleEntity();
        edited.setTitle(req.getTitle()); edited.setContent(req.getContent()); edited.setSummary(req.getSummary());
        edited.setCoverImage(req.getCoverImage()); edited.setVisibility(req.getVisibility());
        ArticleEntity draft = articleService.createVersionDraft(id, UserContext.getUserId(), req.getCollectionName(),
                req.getVersionIds(), req.getEditedVersionId(), edited, req.getTagIds());
        return draft == null ? R.forbidden("无权保存该文章的版本") : R.ok(draft);
    }

    @PutMapping("/{id}/versions/order")
    public R<Void> reorderVersions(@PathVariable Long id, @RequestBody VersionOrderRequest req) {
        ArticleEntity article = articleService.getArticleById(id);
        if (article == null) return R.notFound("文章不存在");
        if (!article.getUserId().equals(UserContext.getUserId()) && !"admin".equals(UserContext.getRole())) return R.forbidden("无权修改");
        articleService.reorderVersions(id, req.getVersionIds() == null ? List.of() : req.getVersionIds());
        return R.ok();
    }

    @PutMapping("/{id}/versions/{versionId}/name")
    public R<Void> renameVersion(@PathVariable Long id, @PathVariable Long versionId, @RequestBody VersionNameRequest req) {
        ArticleEntity article = articleService.getArticleById(id);
        if (article == null) return R.notFound("文章不存在");
        if (!article.getUserId().equals(UserContext.getUserId()) && !"admin".equals(UserContext.getRole())) return R.forbidden("无权修改");
        articleService.renameVersion(id, versionId, req.getName());
        return R.ok();
    }

    @PutMapping("/{id}/versions/{versionId}")
    public R<Void> updateVersionContent(@PathVariable Long id, @PathVariable Long versionId,
                                        @RequestBody ArticleRequest req) {
        ArticleEntity article = articleService.getArticleById(id);
        if (article == null) return R.notFound("Article not found");
        if (!article.getUserId().equals(UserContext.getUserId())) return R.forbidden("No permission to edit");

        ModerationDecision moderation = moderate(req.getTitle(), req.getContent());
        if (!moderation.approved()) {
            return R.fail(moderation.serviceAvailable() ? 400 : 503,
                    moderation.serviceAvailable() ? "文章未通过审核：" + moderation.reason() : moderation.reason());
        }

        ArticleEntity changes = new ArticleEntity();
        changes.setTitle(req.getTitle());
        changes.setContent(req.getContent());
        changes.setSummary(req.getSummary());
        changes.setCoverImage(req.getCoverImage());
        changes.setVisibility(req.getVisibility());
        articleService.updateVersionContent(id, versionId, changes, req.getTagIds());
        return R.ok();
    }

    @PutMapping("/{id}/history-showcase")
    public R<ArticleEntity> updateHistoryShowcase(@PathVariable Long id, @RequestBody HistoryShowcaseRequest req) {
        ArticleEntity article = articleService.getArticleById(id);
        if (article == null) return R.notFound("文章不存在");
        if (!article.getUserId().equals(UserContext.getUserId()) && !"admin".equals(UserContext.getRole())) return R.forbidden("无权修改");
        return R.ok(articleService.updateHistoryShowcase(id, req.getTitle(), req.getContent(), req.getCoverImage()));
    }

    @PostMapping("/{id}/versions/{versionId}/view")
    public R<Void> recordVersionView(@PathVariable Long id, @PathVariable Long versionId) {
        articleAccessService.requireFull(id, UserContext.getUserId(), UserContext.getRole());
        articleAccessService.requireVersion(id, versionId);
        if (!"admin".equals(UserContext.getRole())) articleService.incrementVersionViewCount(id, versionId);
        return R.ok();
    }

    @DeleteMapping("/{id}/versions/current")
    public R<Void> deleteCurrentVersion(@PathVariable Long id) {
        ArticleEntity article = articleService.getArticleById(id);
        if (article == null) return R.notFound("文章不存在");
        if (!article.getUserId().equals(UserContext.getUserId()) && !"admin".equals(UserContext.getRole())) return R.forbidden("无权删除");
        articleService.deleteCurrentVersion(id);
        return R.ok();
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
        exist.setDeletedAt(java.time.LocalDateTime.now());
        articleService.updateArticle(exist, null);
        return R.ok();
    }

    @PatchMapping("/{id}/visibility")
    public R<Void> updateVisibility(@PathVariable Long id, @RequestParam String visibility) {
        if (!List.of("public", "private", "title_only").contains(visibility)) {
            throw BlogException.badRequest("文章可见范围无效");
        }
        ArticleEntity exist = articleService.getArticleById(id);
        if (exist == null) return R.notFound("文章不存在");
        if (!exist.getUserId().equals(UserContext.getUserId())) {
            return R.forbidden("无权修改");
        }
        if (!List.of("public", "private", "title_only").contains(visibility)) {
            return R.fail("文章可见范围无效");
        }
        exist.setVisibility(visibility);
        articleService.updateArticle(exist, null);
        return R.ok();
    }

    @PostMapping("/{id}/like")
    public R<Boolean> likeArticle(@PathVariable Long id, @RequestParam(defaultValue = "0") Long versionId) {
        articleAccessService.requirePublishedFull(id, UserContext.getUserId(), UserContext.getRole());
        articleAccessService.requireVersion(id, versionId);
        return R.ok(articleService.toggleLike(UserContext.getUserId(), id, versionId));
    }

    @GetMapping("/{id}/like-status")
    public R<Boolean> likeStatus(@PathVariable Long id, @RequestParam(defaultValue = "0") Long versionId) {
        articleAccessService.requireFull(id, UserContext.getUserId(), UserContext.getRole());
        articleAccessService.requireVersion(id, versionId);
        return R.ok(articleService.isLiked(UserContext.getUserId(), id, versionId));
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
    public R<Page<ArticleEntity>> getFollowingArticles(@RequestParam(defaultValue = "1") int page,
                                                        @RequestParam(defaultValue = "20") int size) {
        Long userId = UserContext.getUserId();
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        if (userId == null) return R.ok(new Page<>(page, size, 0));
        return R.ok(articleService.getFollowingArticles(userId, page, size));
    }

    /**
     * 标记文章为已读
     */
    @PostMapping("/{id}/mark-read")
    public R<Void> markAsRead(@PathVariable Long id) {
        articleAccessService.requireFull(id, UserContext.getUserId(), UserContext.getRole());
        if (!"admin".equals(UserContext.getRole())) articleService.markAsRead(UserContext.getUserId(), id);
        return R.ok();
    }

    @Data
    public static class ArticleRequest {
        private String title;
        private String content;
        private String summary;
        private String coverImage;
        private String visibility;
        private String publishScope;
        private List<Long> groupIds;
        private String status;
        private List<Long> tagIds;
        private Boolean historyMode;
        private java.time.LocalDateTime scheduledAt;
    }

    @Data
    public static class DraftCollectionRequest {
        private String collectionName;
        private List<Long> versionIds;
        private Long editedVersionId;
        private String title;
        private String content;
        private String summary;
        private String coverImage;
        private String visibility;
        private List<Long> tagIds;
    }

    @Data
    public static class VersionOrderRequest { private List<Long> versionIds; }
    @Data
    public static class VersionNameRequest { private String name; }
    @Data
    public static class HistoryShowcaseRequest { private String title; private String content; private String coverImage; }

    private ModerationDecision moderate(String title, String content) {
        Map<String, Object> result = aiService.moderateContent(title, content);
        boolean serviceAvailable = Boolean.TRUE.equals(result.get("serviceAvailable"));
        // The same fail-open/fail-closed policy used by comments and messages also
        // applies to article publication. An upstream outage must never be written
        // as the invalid database enum value "error" or surface as a generic 500.
        boolean approved = serviceAvailable
                ? Boolean.TRUE.equals(result.get("approved"))
                : !moderationFailClosed;
        String reason = result.get("reason") instanceof String value && !value.isBlank()
                ? value : (serviceAvailable ? "内容未通过审核" : "审核服务暂不可用，请稍后重试");
        return new ModerationDecision(approved, serviceAvailable, reason);
    }

    private record ModerationDecision(boolean approved, boolean serviceAvailable, String reason) {}
}
