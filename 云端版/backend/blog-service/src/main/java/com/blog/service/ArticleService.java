package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.dao.DuplicateKeyException;
import com.blog.common.exception.BlogException;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.HashSet;
import java.util.Set;
import java.util.Map;
import java.util.HashMap;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
public class ArticleService {

    private final ArticleMapper articleMapper;
    private final ArticleTagMapper articleTagMapper;
    private final TagMapper tagMapper;
    private final ReadLogMapper readLogMapper;
    private final LikeMapper likeMapper;
    private final UserMapper userMapper;
    private final FollowMapper followMapper;
    private final NotificationMapper notificationMapper;
    private final ArticleVersionMapper articleVersionMapper;
    private final CommentMapper commentMapper;
    private final UserRemarkMapper userRemarkMapper;

    @org.springframework.beans.factory.annotation.Autowired
    public ArticleService(ArticleMapper articleMapper, ArticleTagMapper articleTagMapper, TagMapper tagMapper,
                          ReadLogMapper readLogMapper, LikeMapper likeMapper, UserMapper userMapper,
                          FollowMapper followMapper, NotificationMapper notificationMapper,
                          ArticleVersionMapper articleVersionMapper, CommentMapper commentMapper,
                          UserRemarkMapper userRemarkMapper) {
        this.articleMapper = articleMapper;
        this.articleTagMapper = articleTagMapper;
        this.tagMapper = tagMapper;
        this.readLogMapper = readLogMapper;
        this.likeMapper = likeMapper;
        this.userMapper = userMapper;
        this.followMapper = followMapper;
        this.notificationMapper = notificationMapper;
        this.articleVersionMapper = articleVersionMapper;
        this.commentMapper = commentMapper;
        this.userRemarkMapper = userRemarkMapper;
    }

    /** 兼容直接构造服务的既有单元测试。Spring 运行时仍使用完整依赖构造器。 */
    public ArticleService(ArticleMapper articleMapper, ArticleTagMapper articleTagMapper, TagMapper tagMapper,
                          ReadLogMapper readLogMapper, LikeMapper likeMapper, UserMapper userMapper,
                          FollowMapper followMapper, NotificationMapper notificationMapper,
                          ArticleVersionMapper articleVersionMapper, CommentMapper commentMapper) {
        this(articleMapper, articleTagMapper, tagMapper, readLogMapper, likeMapper, userMapper, followMapper,
                notificationMapper, articleVersionMapper, commentMapper, null);
    }

    /**
     * 分页查询公开文章（推荐流）
     * 包含 public 和 title_only 类型的文章
     */
    public Page<ArticleEntity> getPublicArticles(int page, int size, String sort, Integer days, String from, String to, List<Long> tagIds) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getPublishScope, "public")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved")
                .isNull(ArticleEntity::getDeletedAt);
        // 时间过滤
        applyTimeFilter(wrapper, days, from, to);
        applyTagFilter(wrapper, tagIds);
        // 排序
        if ("default".equals(sort)) {
            // 综合热度：互动质量占 65%，阅读占 25%，7 天时间衰减占 10%。
            // 对数可避免单篇爆款完全淹没新内容，时间衰减为新作品保留曝光机会。
            wrapper.last("ORDER BY global_pinned DESC, (LOG10(view_count + 1) * 0.25 + " +
                    "LOG10(like_count * 4 + 1) * 0.35 + " +
                    "LOG10(comment_count * 6 + 1) * 0.30 + " +
                    "EXP(-TIMESTAMPDIFF(HOUR, COALESCE(current_version_published_at,created_at), NOW()) / 168.0) * 0.10) DESC, COALESCE(current_version_published_at,created_at) DESC");
        } else if ("likes".equals(sort)) {
            wrapper.orderByDesc(ArticleEntity::getGlobalPinned).orderByDesc(ArticleEntity::getLikeCount);
        } else if ("comments".equals(sort)) {
            wrapper.orderByDesc(ArticleEntity::getGlobalPinned).orderByDesc(ArticleEntity::getCommentCount);
        } else {
            wrapper.orderByDesc(ArticleEntity::getGlobalPinned).orderByDesc(ArticleEntity::getCurrentVersionPublishedAt);
        }
        Page<ArticleEntity> result = articleMapper.selectPage(
                new Page<>(Math.max(1, page), Math.max(1, Math.min(100, size))), wrapper);
        restrictTitleOnlyBodies(result.getRecords());
        return result;
    }

    /**
     * 真随机流（支持时间过滤和自定义时间范围）
     */
    public List<ArticleEntity> getRandomArticles(int limit, Integer days, String from, String to, List<Long> tagIds) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getPublishScope, "public")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved")
                .isNull(ArticleEntity::getDeletedAt);
        // 自定义时间范围
        if (from != null && to != null) {
            wrapper.ge(ArticleEntity::getCreatedAt, LocalDateTime.parse(from))
                    .le(ArticleEntity::getCreatedAt, LocalDateTime.parse(to));
        } else if (days != null && days > 0) {
            wrapper.ge(ArticleEntity::getCreatedAt, LocalDateTime.now().minusDays(days));
        }
        applyTagFilter(wrapper, tagIds);
        if (days == null && from == null && (tagIds == null || tagIds.isEmpty())) {
            List<ArticleEntity> result = articleMapper.selectRandomPublic(Math.max(1, Math.min(limit, 100)));
            restrictTitleOnlyBodies(result);
            return result;
        }
        int safeLimit = Math.max(1, Math.min(limit, 100));
        wrapper.last("ORDER BY RAND() LIMIT " + safeLimit);
        List<ArticleEntity> result = articleMapper.selectList(wrapper);
        restrictTitleOnlyBodies(result);
        return result;
    }

    /** 使用稳定种子的随机分页，同一浏览会话翻页时不会重复重取前 N 条。 */
    public Page<ArticleEntity> getRandomArticlePage(int page, int size, long seed, Integer days,
                                                     String from, String to, List<Long> tagIds) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getPublishScope, "public")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved")
                .isNull(ArticleEntity::getDeletedAt);
        applyTimeFilter(wrapper, days, from, to);
        applyTagFilter(wrapper, tagIds);
        long safeSeed = Math.abs(seed % 2_147_483_647L);
        wrapper.last("ORDER BY CRC32(CONCAT(id,'-'," + safeSeed + "))");
        Page<ArticleEntity> result = articleMapper.selectPage(
                new Page<>(Math.max(1, page), Math.max(1, Math.min(100, size))), wrapper);
        restrictTitleOnlyBodies(result.getRecords());
        return result;
    }

    /**
     * 获取文章详情（不增加阅读数）
     */
    public ArticleEntity getArticleById(Long id) {
        return articleMapper.selectById(id);
    }

    /**
     * 增加阅读数（仅非作者访问时调用）
     */
    public void incrementViewCount(Long id) {
        articleMapper.incrementViewCount(id);
    }

    public void incrementVersionViewCount(Long articleId, Long versionId) {
        if (versionId == null || versionId < 0) return;
        if (versionId == 0L) { incrementViewCount(articleId); return; }
        articleVersionMapper.incrementViewCount(articleId, versionId);
    }

    /**
     * 创建文章
     */
    @Transactional(rollbackFor = Exception.class)
    public ArticleEntity createArticle(ArticleEntity article, List<Long> tagIds) {
        if ("published".equals(article.getStatus()) && article.getCurrentVersionPublishedAt() == null) {
            article.setCurrentVersionPublishedAt(LocalDateTime.now());
        }
        articleMapper.insert(article);
        if (tagIds != null && !tagIds.isEmpty()) {
            for (Long tagId : tagIds) {
                ArticleTagEntity at = new ArticleTagEntity();
                at.setArticleId(article.getId());
                at.setTagId(tagId);
                articleTagMapper.insert(at);
            }
        }
        if ("published".equals(article.getStatus())
                && "approved".equals(article.getModerationStatus())
                && !"group".equals(article.getPublishScope())) {
            notifyFollowersOfPublication(article, false);
        }
        return article;
    }

    @Transactional(rollbackFor = Exception.class)
    /**
     * 将当前稿件以及用户勾选的历史版本复制为一个新的草稿合集。
     * 原发布链保持不变，草稿以独立文章承载，便于稍后选择性继续编辑和发布。
     */
    public ArticleEntity createVersionDraft(Long sourceArticleId, Long userId, String collectionName,
                                            List<Long> selectedVersionIds, Long editedVersionId,
                                            ArticleEntity edited, List<Long> tagIds) {
        ArticleEntity source = articleMapper.selectById(sourceArticleId);
        if (source == null || !source.getUserId().equals(userId)) return null;

        Set<Long> selected = selectedVersionIds == null ? Set.of() : selectedVersionIds.stream()
                .filter(java.util.Objects::nonNull).filter(id -> id >= 0).collect(Collectors.toSet());
        List<ArticleEntity> chosen = getVersions(sourceArticleId).stream()
                .filter(item -> item.getVersionId() != null && item.getVersionId() >= 0)
                .filter(item -> selected.isEmpty() ? item.getVersionId().equals(editedVersionId) : selected.contains(item.getVersionId()))
                .collect(Collectors.toCollection(ArrayList::new));
        if (chosen.isEmpty()) {
            ArticleEntity fallback = new ArticleEntity();
            fallback.setVersionId(editedVersionId == null ? 0L : editedVersionId);
            fallback.setVersionName("当前文章");
            chosen.add(fallback);
        }

        for (ArticleEntity item : chosen) {
            if (editedVersionId != null && editedVersionId.equals(item.getVersionId())) {
                item.setTitle(edited.getTitle()); item.setContent(edited.getContent()); item.setSummary(edited.getSummary());
                item.setCoverImage(edited.getCoverImage()); item.setVisibility(edited.getVisibility());
            }
        }
        ArticleEntity primary = chosen.get(0);
        ArticleEntity draft = new ArticleEntity();
        draft.setUserId(userId);
        draft.setTitle(primary.getTitle() == null ? edited.getTitle() : primary.getTitle());
        draft.setContent(primary.getContent() == null ? edited.getContent() : primary.getContent());
        draft.setSummary(primary.getSummary() == null ? edited.getSummary() : primary.getSummary());
        draft.setCoverImage(primary.getCoverImage() == null ? edited.getCoverImage() : primary.getCoverImage());
        draft.setVisibility(primary.getVisibility() == null ? "public" : primary.getVisibility());
        draft.setStatus("draft");
        draft.setModerationStatus("pending");
        draft.setCurrentVersionName(primary.getVersionName());
        draft.setCurrentVersionOrder(chosen.size());
        draft.setHistoryTitle(collectionName == null || collectionName.isBlank() ? "未命名草稿合集" : collectionName.trim());
        draft.setHistoryContent("包含 " + chosen.size() + " 个已选版本的草稿合集");
        createArticle(draft, tagIds);

        int order = chosen.size() - 1;
        for (int index = 1; index < chosen.size(); index++) {
            ArticleEntity item = chosen.get(index);
            ArticleVersionEntity version = new ArticleVersionEntity();
            version.setArticleId(draft.getId()); version.setUserId(userId);
            version.setTitle(item.getTitle()); version.setSummary(item.getSummary()); version.setContent(item.getContent());
            version.setCoverImage(item.getCoverImage()); version.setVisibility(item.getVisibility());
            version.setVersionNo(index); version.setDisplayOrder(order--); version.setDisplayName(item.getVersionName());
            version.setViewCount(0); version.setLikeCount(0); version.setCommentCount(0);
            version.setCreatedAt(item.getCreatedAt() == null ? LocalDateTime.now() : item.getCreatedAt());
            articleVersionMapper.insert(version);
        }
        return enrichArticle(draft);
    }

    /**
     * 更新文章
     */
    @Transactional(rollbackFor = Exception.class)
    public ArticleEntity updateArticle(ArticleEntity article, List<Long> tagIds) {
        articleMapper.updateById(article);
        articleMapper.update(null, new LambdaUpdateWrapper<ArticleEntity>()
                .eq(ArticleEntity::getId, article.getId())
                .setSql("media_access_version = media_access_version + 1"));
        // 重新关联标签
        if (tagIds != null) {
            articleTagMapper.delete(new LambdaQueryWrapper<ArticleTagEntity>()
                    .eq(ArticleTagEntity::getArticleId, article.getId()));
            for (Long tagId : tagIds) {
                ArticleTagEntity at = new ArticleTagEntity();
                at.setArticleId(article.getId());
                at.setTagId(tagId);
                articleTagMapper.insert(at);
            }
        }
        return articleMapper.selectById(article.getId());
    }

    @Transactional(rollbackFor = Exception.class)
    /**
     * 发布连续版本：先归档当前线上版本，再把编辑内容设为新的“当前版本”。
     * 新版本的阅读、点赞和评论从零开始，并按一次新发布通知关注者。
     */
    public ArticleEntity updateArticleWithHistory(ArticleEntity existing, ArticleEntity article, List<Long> tagIds) {
        ArticleEntity persisted = articleMapper.selectById(article.getId());
        if (persisted != null && "published".equals(persisted.getStatus())) snapshotVersion(persisted);
        Integer maxOrder = articleVersionMapper.selectList(new LambdaQueryWrapper<ArticleVersionEntity>()
                .eq(ArticleVersionEntity::getArticleId, article.getId())).stream()
                .map(ArticleVersionEntity::getDisplayOrder).filter(java.util.Objects::nonNull)
                .max(Integer::compareTo).orElse(0);
        article.setCurrentVersionOrder(Math.max(maxOrder, persisted != null && persisted.getCurrentVersionOrder() != null ? persisted.getCurrentVersionOrder() : 0) + 1);
        article.setCurrentVersionPublishedAt(LocalDateTime.now());
        article.setCurrentVersionName(null);
        article.setViewCount(0);
        article.setLikeCount(0);
        article.setCommentCount(0);
        ArticleEntity published = updateArticle(article, tagIds);
        if ("published".equals(published.getStatus())
                && "approved".equals(published.getModerationStatus())
                && !"group".equals(published.getPublishScope())) {
            notifyFollowersOfPublication(published, true);
        }
        return published;
    }

    public ArticleEntity publishWithoutHistory(ArticleEntity article, List<Long> tagIds) {
        article.setCurrentVersionPublishedAt(LocalDateTime.now());
        return updateArticle(article, tagIds);
    }

    /**
     * 把当前版本固化到 article_version，并把 version_id=0 的互动记录迁移到新快照。
     * 迁移后，0 永远代表新的当前版本；历史版本仍保留各自独立的评论区和统计。
     */
    private void snapshotVersion(ArticleEntity source) {
        long count = articleVersionMapper.selectCount(new LambdaQueryWrapper<ArticleVersionEntity>()
                .eq(ArticleVersionEntity::getArticleId, source.getId()));
        ArticleVersionEntity version = new ArticleVersionEntity();
        version.setArticleId(source.getId());
        version.setUserId(source.getUserId());
        version.setTitle(source.getTitle());
        version.setSummary(source.getSummary());
        version.setContent(source.getContent());
        version.setCoverImage(source.getCoverImage());
        version.setVisibility(source.getVisibility());
        version.setVersionNo((int) count + 1);
        version.setDisplayOrder(source.getCurrentVersionOrder() != null ? source.getCurrentVersionOrder() : (int) count + 1);
        version.setDisplayName(source.getCurrentVersionName());
        version.setViewCount(source.getViewCount() == null ? 0 : source.getViewCount());
        version.setLikeCount(source.getLikeCount() == null ? 0 : source.getLikeCount());
        version.setCommentCount(source.getCommentCount() == null ? 0 : source.getCommentCount());
        version.setCreatedAt(existingTime(source));
        version.setPublishedAt(existingTime(source));
        articleVersionMapper.insert(version);
        Long archivedVersionId = version.getId();
        commentMapper.update(null, new LambdaUpdateWrapper<CommentEntity>()
                .eq(CommentEntity::getArticleId, source.getId()).eq(CommentEntity::getVersionId, 0L)
                .set(CommentEntity::getVersionId, archivedVersionId));
        likeMapper.update(null, new LambdaUpdateWrapper<LikeEntity>()
                .eq(LikeEntity::getArticleId, source.getId()).eq(LikeEntity::getVersionId, 0L)
                .set(LikeEntity::getVersionId, archivedVersionId));
        readLogMapper.update(null, new LambdaUpdateWrapper<ReadLogEntity>()
                .eq(ReadLogEntity::getArticleId, source.getId()).eq(ReadLogEntity::getVersionId, 0L)
                .set(ReadLogEntity::getVersionId, archivedVersionId));
    }

    private LocalDateTime existingTime(ArticleEntity source) {
        return source.getCurrentVersionPublishedAt() != null ? source.getCurrentVersionPublishedAt() : source.getCreatedAt();
    }

    /**
     * 将历史快照、当前文章和可选的“版本合集封面”统一映射成前端可滑动的 ArticleEntity 列表。
     * 合集封面使用 versionId=-1，仅展示聚合统计；当前版本固定使用 versionId=0。
     */
    public List<ArticleEntity> getVersions(Long articleId) {
        ArticleEntity current = articleMapper.selectById(articleId);
        if (current == null) return List.of();
        current = enrichArticle(current);
        current.setVersionId(0L);
        current.setVersionName(current.getCurrentVersionName() == null || current.getCurrentVersionName().isBlank() ? "最新版" : current.getCurrentVersionName());
        LocalDateTime currentPublishedAt = current.getCurrentVersionPublishedAt() != null ? current.getCurrentVersionPublishedAt() : current.getCreatedAt();
        current.setCreatedAt(currentPublishedAt);
        current.setUpdatedAt(currentPublishedAt);
        List<ArticleVersionEntity> snapshots = articleVersionMapper.selectList(
                new LambdaQueryWrapper<ArticleVersionEntity>().eq(ArticleVersionEntity::getArticleId, articleId)
                        .orderByDesc(ArticleVersionEntity::getDisplayOrder).orderByDesc(ArticleVersionEntity::getId));
        List<ArticleEntity> result = new java.util.ArrayList<>();
        for (ArticleVersionEntity v : snapshots) {
            ArticleEntity item = new ArticleEntity();
            item.setId(articleId); item.setVersionId(v.getId()); item.setVersionNo(v.getVersionNo());
            item.setUserId(v.getUserId()); item.setTitle(v.getTitle()); item.setSummary(v.getSummary());
            item.setContent(v.getContent()); item.setCoverImage(v.getCoverImage()); item.setVisibility(v.getVisibility());
            LocalDateTime versionTime = v.getPublishedAt() != null ? v.getPublishedAt() : v.getCreatedAt();
            item.setCreatedAt(versionTime); item.setUpdatedAt(versionTime);
            item.setVersionName(v.getDisplayName() == null || v.getDisplayName().isBlank() ? "历史版本 " + v.getVersionNo() : v.getDisplayName());
            item.setViewCount(v.getViewCount()); item.setLikeCount(v.getLikeCount()); item.setCommentCount(v.getCommentCount());
            item.setAuthorName(current.getAuthorName()); item.setAuthorAvatar(current.getAuthorAvatar()); item.setTags(current.getTags());
            item.setCurrentVersionOrder(v.getDisplayOrder());
            result.add(item);
        }
        result.add(current);
        result.sort((left, right) -> Integer.compare(
                right.getCurrentVersionOrder() == null ? 0 : right.getCurrentVersionOrder(),
                left.getCurrentVersionOrder() == null ? 0 : left.getCurrentVersionOrder()));
        int totalViews = result.stream().mapToInt(item -> item.getViewCount() == null ? 0 : item.getViewCount()).sum();
        int totalLikes = result.stream().mapToInt(item -> item.getLikeCount() == null ? 0 : item.getLikeCount()).sum();
        int totalComments = result.stream().mapToInt(item -> item.getCommentCount() == null ? 0 : item.getCommentCount()).sum();
        if ((current.getHistoryTitle() != null && !current.getHistoryTitle().isBlank())
                || (current.getHistoryContent() != null && !current.getHistoryContent().isBlank())
                || (current.getHistoryCoverImage() != null && !current.getHistoryCoverImage().isBlank())) {
            ArticleEntity showcase = new ArticleEntity();
            showcase.setId(articleId); showcase.setVersionId(-1L); showcase.setHistoryShowcase(true);
            showcase.setVersionName("版本合集");
            showcase.setTitle(current.getHistoryTitle() == null || current.getHistoryTitle().isBlank() ? current.getTitle() + " · 版本合集" : current.getHistoryTitle());
            showcase.setContent(current.getHistoryContent() == null ? "" : current.getHistoryContent());
            showcase.setCoverImage(current.getHistoryCoverImage());
            showcase.setAuthorName(current.getAuthorName()); showcase.setAuthorAvatar(current.getAuthorAvatar());
            showcase.setCreatedAt(current.getCreatedAt()); showcase.setUpdatedAt(current.getUpdatedAt());
            showcase.setViewCount(totalViews); showcase.setLikeCount(totalLikes); showcase.setCommentCount(totalComments);
            showcase.setAggregateViewCount(totalViews); showcase.setAggregateLikeCount(totalLikes); showcase.setAggregateCommentCount(totalComments);
            result.add(0, showcase);
        }
        return result;
    }

    /** 新文章和连续新版本都属于一次发布事件，只使用不同通知类型和文案。 */
    private void notifyFollowersOfPublication(ArticleEntity article, boolean newVersion) {
        if (article == null || article.getUserId() == null
                || !"published".equals(article.getStatus())
                || !"approved".equals(article.getModerationStatus())) return;
        UserEntity author = userMapper.selectById(article.getUserId());
        String authorName = author == null ? "您关注的作者" : (author.getNickname() != null ? author.getNickname() : author.getUsername());
        for (FollowEntity follow : followMapper.selectList(new LambdaQueryWrapper<FollowEntity>()
                .eq(FollowEntity::getFolloweeId, article.getUserId()))) {
            NotificationEntity notification = new NotificationEntity();
            notification.setUserId(follow.getFollowerId());
            notification.setType(newVersion ? "follow_new_version" : "follow_new_article");
            notification.setContent(authorName + (newVersion ? " 发布了《" + article.getTitle() + "》的新版本" : " 发布了新文章《" + article.getTitle() + "》"));
            notification.setRelatedId(article.getId());
            notification.setIsRead(false);
            notificationMapper.insert(notification);
        }
    }

    /** 定时任务真正切换为已发布后再通知关注者，避免用户在预约时提前收到通知。 */
    public void notifyFollowersOfScheduledPublication(ArticleEntity article) {
        notifyFollowersOfPublication(article, false);
    }

    @Transactional(rollbackFor = Exception.class)
    public ArticleEntity updateHistoryShowcase(Long articleId, String title, String content, String coverImage) {
        ArticleEntity article = articleMapper.selectById(articleId);
        if (article == null) return null;
        article.setHistoryTitle(title == null ? null : title.trim());
        article.setHistoryContent(content);
        article.setHistoryCoverImage(coverImage);
        articleMapper.updateById(article);
        bumpMediaAccessVersion(articleId);
        return articleMapper.selectById(articleId);
    }

    @Transactional(rollbackFor = Exception.class)
    public void renameVersion(Long articleId, Long versionId, String name) {
        String normalized = name == null ? null : name.trim();
        if (normalized != null && normalized.length() > 100) normalized = normalized.substring(0, 100);
        if (versionId == 0L) {
            ArticleEntity current = articleMapper.selectById(articleId);
            if (current != null) { current.setCurrentVersionName(normalized); articleMapper.updateById(current); }
            return;
        }
        ArticleVersionEntity version = articleVersionMapper.selectById(versionId);
        if (version != null && articleId.equals(version.getArticleId())) {
            version.setDisplayName(normalized);
            articleVersionMapper.updateById(version);
        }
    }

    /** Save edits without creating a new publication or changing its metrics/time. */
    @Transactional(rollbackFor = Exception.class)
    public void updateVersionContent(Long articleId, Long versionId, ArticleEntity changes, List<Long> tagIds) {
        if (versionId == null || versionId == 0L) {
            ArticleEntity current = articleMapper.selectById(articleId);
            if (current == null) return;
            current.setTitle(changes.getTitle());
            current.setSummary(changes.getSummary());
            current.setContent(changes.getContent());
            current.setCoverImage(changes.getCoverImage());
            current.setVisibility(changes.getVisibility());
            current.setModerationStatus("approved");
            updateArticle(current, tagIds);
            return;
        }

        ArticleVersionEntity version = articleVersionMapper.selectById(versionId);
        if (version == null || !articleId.equals(version.getArticleId())) return;
        version.setTitle(changes.getTitle());
        version.setSummary(changes.getSummary());
        version.setContent(changes.getContent());
        version.setCoverImage(changes.getCoverImage());
        version.setVisibility(changes.getVisibility());
        articleVersionMapper.updateById(version);

        if (tagIds != null) {
            articleTagMapper.delete(new LambdaQueryWrapper<ArticleTagEntity>()
                    .eq(ArticleTagEntity::getArticleId, articleId));
            for (Long tagId : tagIds) {
                ArticleTagEntity relation = new ArticleTagEntity();
                relation.setArticleId(articleId);
                relation.setTagId(tagId);
                articleTagMapper.insert(relation);
            }
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public void reorderVersions(Long articleId, List<Long> versionIds) {
        int order = versionIds.size();
        for (Long id : versionIds) {
            if (id == null) continue;
            if (id == 0) {
                ArticleEntity current = articleMapper.selectById(articleId);
                if (current != null) { current.setCurrentVersionOrder(order--); articleMapper.updateById(current); }
                continue;
            }
            ArticleVersionEntity version = articleVersionMapper.selectById(id);
            if (version != null && articleId.equals(version.getArticleId())) {
                version.setDisplayOrder(order--);
                articleVersionMapper.updateById(version);
            }
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public void deleteCurrentVersion(Long articleId) {
        ArticleEntity article = articleMapper.selectById(articleId);
        if (article == null) throw BlogException.notFound("文章不存在");
        ArticleVersionEntity replacement = articleVersionMapper.selectOne(
                new LambdaQueryWrapper<ArticleVersionEntity>().eq(ArticleVersionEntity::getArticleId, articleId)
                        .orderByDesc(ArticleVersionEntity::getDisplayOrder).last("LIMIT 1"));
        if (replacement == null) throw BlogException.badRequest("文章只有当前版本，请使用删除文章功能");
        if (!articleId.equals(replacement.getArticleId())) throw BlogException.badRequest("待提升版本不属于当前文章");

        List<Long> currentCommentIds = commentMapper.selectList(new LambdaQueryWrapper<CommentEntity>()
                .eq(CommentEntity::getArticleId, articleId).eq(CommentEntity::getVersionId, 0L))
                .stream().map(CommentEntity::getId).toList();
        List<Long> currentLikeIds = likeMapper.selectList(new LambdaQueryWrapper<LikeEntity>()
                .eq(LikeEntity::getArticleId, articleId).eq(LikeEntity::getVersionId, 0L))
                .stream().map(LikeEntity::getId).toList();
        if (!currentCommentIds.isEmpty()) notificationMapper.delete(new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getType, "comment").in(NotificationEntity::getRelatedId, currentCommentIds));
        if (!currentLikeIds.isEmpty()) notificationMapper.delete(new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getType, "like").in(NotificationEntity::getRelatedId, currentLikeIds));
        commentMapper.delete(new LambdaQueryWrapper<CommentEntity>().eq(CommentEntity::getArticleId, articleId).eq(CommentEntity::getVersionId, 0L));
        likeMapper.delete(new LambdaQueryWrapper<LikeEntity>().eq(LikeEntity::getArticleId, articleId).eq(LikeEntity::getVersionId, 0L));
        readLogMapper.delete(new LambdaQueryWrapper<ReadLogEntity>().eq(ReadLogEntity::getArticleId, articleId).eq(ReadLogEntity::getVersionId, 0L));

        commentMapper.moveVersionToCurrent(articleId, replacement.getId());
        likeMapper.moveVersionToCurrent(articleId, replacement.getId());
        readLogMapper.moveVersionToCurrent(articleId, replacement.getId());

        article.setTitle(replacement.getTitle()); article.setSummary(replacement.getSummary());
        article.setContent(replacement.getContent()); article.setCoverImage(replacement.getCoverImage());
        article.setVisibility(replacement.getVisibility());
        article.setCurrentVersionOrder(replacement.getDisplayOrder());
        article.setCurrentVersionPublishedAt(replacement.getPublishedAt() != null ? replacement.getPublishedAt() : replacement.getCreatedAt());
        article.setCurrentVersionName(replacement.getDisplayName());
        article.setViewCount(replacement.getViewCount() == null ? 0 : replacement.getViewCount());
        article.setLikeCount(replacement.getLikeCount() == null ? 0 : replacement.getLikeCount());
        article.setCommentCount(replacement.getCommentCount() == null ? 0 : replacement.getCommentCount());
        articleMapper.updateById(article);
        bumpMediaAccessVersion(articleId);
        articleVersionMapper.deleteById(replacement.getId());
        articleMapper.recalibrateInteractionCounts(articleId);
    }

    /**
     * 删除文章
     */
    @Transactional(rollbackFor = Exception.class)
    public void deleteArticle(Long id) {
        articleTagMapper.delete(new LambdaQueryWrapper<ArticleTagEntity>()
                .eq(ArticleTagEntity::getArticleId, id));
        articleMapper.deleteById(id);
    }

    public void bumpMediaAccessVersion(Long articleId) {
        articleMapper.update(null, new LambdaUpdateWrapper<ArticleEntity>()
                .eq(ArticleEntity::getId, articleId)
                .setSql("media_access_version = media_access_version + 1"));
    }

    /**
     * 获取用户文章列表
     */
    public Page<ArticleEntity> getUserArticles(Long userId, Long viewerId, int page, int size, String status) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .eq(ArticleEntity::getUserId, userId)
                .isNull(ArticleEntity::getDeletedAt);
        if (!userId.equals(viewerId)) {
            wrapper.eq(ArticleEntity::getStatus, "published")
                    .eq(ArticleEntity::getModerationStatus, "approved")
                    .eq(ArticleEntity::getPublishScope, "public")
                    .in(ArticleEntity::getVisibility, "public", "title_only");
        } else if (status != null && !status.isBlank()) {
            if (!List.of("published", "draft", "scheduled").contains(status)) {
                throw BlogException.badRequest("文章状态筛选无效");
            }
            wrapper.eq(ArticleEntity::getStatus, status);
        }
        wrapper.orderByDesc(ArticleEntity::getCreatedAt);
        Page<ArticleEntity> result = articleMapper.selectPage(new Page<>(page, size), wrapper);
        if (!userId.equals(viewerId)) restrictTitleOnlyBodies(result.getRecords());
        result.setRecords(enrichArticlesWithStatus(result.getRecords(), viewerId));
        return result;
    }

    private void restrictTitleOnlyBodies(List<ArticleEntity> articles) {
        if (articles == null) return;
        articles.stream().filter(article -> "title_only".equals(article.getVisibility()))
                .forEach(article -> article.setContent(null));
    }

    /**
     * 获取用户所有文章（不分页）
     */
    public List<ArticleEntity> getUserAllArticles(Long userId) {
        return articleMapper.selectList(
                new LambdaQueryWrapper<ArticleEntity>()
                        .eq(ArticleEntity::getUserId, userId));
    }

    /**
     * 用户已发布文章数量
     */
    public Long getUserPublishedCount(Long userId) {
        return articleMapper.selectCount(
                new LambdaQueryWrapper<ArticleEntity>()
                        .eq(ArticleEntity::getUserId, userId)
                        .eq(ArticleEntity::getStatus, "published")
                        .isNull(ArticleEntity::getDeletedAt));
    }

    /**
     * 用户草稿数量
     */
    public Long getUserDraftCount(Long userId) {
        return articleMapper.selectCount(
                new LambdaQueryWrapper<ArticleEntity>()
                        .eq(ArticleEntity::getUserId, userId)
                        .eq(ArticleEntity::getStatus, "draft")
                        .isNull(ArticleEntity::getDeletedAt));
    }

    /**
     * 用户获得的总点赞数
     */
    public Long getUserTotalLikes(Long userId) {
        // 查询用户所有文章的 like_count 总和
        return articleMapper.selectTotalLikesByUserId(userId);
    }

    /**
     * 用户获得的总评论数
     */
    public Long getUserTotalComments(Long userId) {
        return articleMapper.selectTotalCommentsByUserId(userId);
    }

    /**
     * 根据ID列表批量查询文章
     */
    public List<ArticleEntity> getArticlesByIds(List<Long> ids) {
        return articleMapper.selectBatchIds(ids);
    }

    /**
     * 获取文章的标签
     */
    public List<TagEntity> getArticleTags(Long articleId) {
        List<ArticleTagEntity> relations = articleTagMapper.selectList(
                new LambdaQueryWrapper<ArticleTagEntity>()
                        .eq(ArticleTagEntity::getArticleId, articleId));
        List<Long> tagIds = relations.stream().map(ArticleTagEntity::getTagId).collect(Collectors.toList());
        if (tagIds.isEmpty()) return List.of();
        return tagMapper.selectBatchIds(tagIds);
    }

    /**
     * 点赞/取消点赞
     */
    @Transactional(rollbackFor = Exception.class)
    public boolean toggleLike(Long userId, Long articleId, Long versionId) {
        long selectedVersionId = versionId == null ? 0L : versionId;
        LambdaQueryWrapper<LikeEntity> wrapper = new LambdaQueryWrapper<LikeEntity>()
                .eq(LikeEntity::getUserId, userId)
                .eq(LikeEntity::getArticleId, articleId)
                .eq(LikeEntity::getVersionId, selectedVersionId);
        LikeEntity existing = likeMapper.selectOne(wrapper);
        ArticleEntity article = articleMapper.selectById(articleId);
        if (article == null) throw BlogException.notFound("文章不存在");
        if (existing != null) {
            likeMapper.deleteById(existing.getId());
            changeLikeCount(article, selectedVersionId, -1);
            notificationMapper.delete(new LambdaQueryWrapper<NotificationEntity>()
                    .eq(NotificationEntity::getType, "like").eq(NotificationEntity::getRelatedId, existing.getId()));
            return false; // 取消点赞
        } else {
            LikeEntity like = new LikeEntity();
            like.setUserId(userId);
            like.setArticleId(articleId);
            like.setVersionId(selectedVersionId);
            try {
                likeMapper.insert(like);
            } catch (DuplicateKeyException duplicate) {
                return true;
            }
            changeLikeCount(article, selectedVersionId, 1);
            // 发送点赞通知（给作者，非自己点赞时）
            if (!article.getUserId().equals(userId)) {
                UserEntity liker = userMapper.selectById(userId);
                String likerName = liker != null ? (liker.getNickname() != null ? liker.getNickname() : liker.getUsername()) : "用户";
                NotificationEntity notif = new NotificationEntity();
                notif.setUserId(article.getUserId());
                notif.setType("like");
                notif.setContent(likerName + " 赞了您的文章《" + article.getTitle() + "》");
                notif.setRelatedId(like.getId());
                notif.setArticleId(article.getId());
                notif.setActorUserId(userId);
                notif.setIsRead(false);
                notificationMapper.insert(notif);
            }
            return true;  // 点赞
        }
    }

    private void changeLikeCount(ArticleEntity article, Long versionId, int delta) {
        if (versionId == null || versionId == 0L) {
            articleMapper.adjustLikeCount(article.getId(), delta);
            return;
        }
        articleVersionMapper.adjustLikeCount(article.getId(), versionId, delta);
    }

    /**
     * 查询用户点赞状态
     */
    public boolean isLiked(Long userId, Long articleId, Long versionId) {
        if (userId == null) return false;
        return likeMapper.selectCount(new LambdaQueryWrapper<LikeEntity>()
                .eq(LikeEntity::getUserId, userId)
                .eq(LikeEntity::getArticleId, articleId)
                .eq(LikeEntity::getVersionId, versionId == null ? 0L : versionId)) > 0;
    }

    /**
     * 记录阅读日志
     */
    public void recordRead(Long userId, Long articleId, String ip) {
        LambdaQueryWrapper<ReadLogEntity> duplicate = new LambdaQueryWrapper<ReadLogEntity>()
                .eq(ReadLogEntity::getArticleId, articleId).eq(ReadLogEntity::getVersionId, 0L)
                .ge(ReadLogEntity::getCreatedAt, LocalDateTime.now().minusHours(12));
        if (userId != null) duplicate.eq(ReadLogEntity::getUserId, userId);
        else duplicate.isNull(ReadLogEntity::getUserId).eq(ReadLogEntity::getIpAddress, ip);
        if (readLogMapper.selectCount(duplicate) > 0) return;
        ReadLogEntity log = new ReadLogEntity();
        log.setUserId(userId);
        log.setArticleId(articleId);
        log.setVersionId(0L);
        log.setIpAddress(ip);
        readLogMapper.insert(log);
    }

    /**
     * 标记文章为已读（取消优先展示）
     */
    public void markAsRead(Long userId, Long articleId) {
        if (userId == null) return;
        long count = readLogMapper.selectCount(new LambdaQueryWrapper<ReadLogEntity>()
                .eq(ReadLogEntity::getUserId, userId)
                .eq(ReadLogEntity::getArticleId, articleId)
                .eq(ReadLogEntity::getVersionId, 0L));
        if (count == 0) {
            ReadLogEntity log = new ReadLogEntity();
            log.setUserId(userId);
            log.setArticleId(articleId);
            log.setVersionId(0L);
            log.setIpAddress("mark-read");
            readLogMapper.insert(log);
        }
    }

    /**
     * 获取当前用户关注的作者发布的最新文章（按时间降序，前50篇）
     */
    public Page<ArticleEntity> getFollowingArticles(Long userId, int page, int size) {
        List<Long> followingIds = followMapper.selectList(
                new LambdaQueryWrapper<FollowEntity>()
                        .eq(FollowEntity::getFollowerId, userId))
                .stream().map(FollowEntity::getFolloweeId).collect(Collectors.toList());
        if (followingIds.isEmpty()) return new Page<>(page, size, 0);
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getUserId, followingIds)
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getPublishScope, "public")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved")
                .isNull(ArticleEntity::getDeletedAt)
                .orderByDesc(ArticleEntity::getCurrentVersionPublishedAt);
        Page<ArticleEntity> result = articleMapper.selectPage(new Page<>(page, size), wrapper);
        restrictTitleOnlyBodies(result.getRecords());
        result.setRecords(enrichArticlesWithStatus(result.getRecords(), userId));
        return result;
    }

    /**
     * 为文章列表补充作者信息和标签
     */
    public List<ArticleEntity> enrichArticles(List<ArticleEntity> articles) {
        if (articles == null || articles.isEmpty()) return List.of();
        Set<Long> userIds = articles.stream().map(ArticleEntity::getUserId).filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        Map<Long, UserEntity> users = userIds.isEmpty() ? Map.of() : userMapper.selectBatchIds(userIds).stream()
                .collect(Collectors.toMap(UserEntity::getId, user -> user));
        Set<Long> articleIds = articles.stream().map(ArticleEntity::getId).filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        List<ArticleTagEntity> relations = articleIds.isEmpty() ? List.of() : articleTagMapper.selectList(
                new LambdaQueryWrapper<ArticleTagEntity>().in(ArticleTagEntity::getArticleId, articleIds));
        Set<Long> tagIds = relations.stream().map(ArticleTagEntity::getTagId).collect(Collectors.toSet());
        Map<Long, String> tagNames = tagIds.isEmpty() ? Map.of() : tagMapper.selectBatchIds(tagIds).stream()
                .collect(Collectors.toMap(TagEntity::getId, TagEntity::getName));
        Map<Long, List<String>> articleTags = new HashMap<>();
        for (ArticleTagEntity relation : relations) {
            String name = tagNames.get(relation.getTagId());
            if (name != null) articleTags.computeIfAbsent(relation.getArticleId(), ignored -> new ArrayList<>()).add(name);
        }
        Map<Long, Long> versionCounts = new HashMap<>();
        if (!articleIds.isEmpty()) {
            for (ArticleVersionEntity version : articleVersionMapper.selectList(
                    new LambdaQueryWrapper<ArticleVersionEntity>().in(ArticleVersionEntity::getArticleId, articleIds))) {
                versionCounts.merge(version.getArticleId(), 1L, Long::sum);
            }
        }
        LocalDateTime now = LocalDateTime.now();
        for (ArticleEntity article : articles) {
            if (Boolean.TRUE.equals(article.getGlobalPinned()) && "until".equals(article.getPinType())
                    && ((article.getPinnedFrom() != null && article.getPinnedFrom().isAfter(now))
                    || (article.getPinnedUntil() != null && !article.getPinnedUntil().isAfter(now)))) article.setGlobalPinned(false);
            UserEntity author = users.get(article.getUserId());
            if (author != null) {
                article.setAuthorName(author.getNickname() != null ? author.getNickname() : author.getUsername());
                article.setAuthorAvatar(author.getAvatar());
            }
            article.setTags(articleTags.getOrDefault(article.getId(), List.of()));
            int count = Math.toIntExact(versionCounts.getOrDefault(article.getId(), 0L)) + 1;
            if ((article.getHistoryTitle() != null && !article.getHistoryTitle().isBlank())
                    || (article.getHistoryContent() != null && !article.getHistoryContent().isBlank())
                    || (article.getHistoryCoverImage() != null && !article.getHistoryCoverImage().isBlank())) count++;
            article.setVersionCount(count);
        }
        return articles;
    }

    /**
     * 为文章列表补充作者信息、标签、关注状态、已读状态
     */
    public List<ArticleEntity> enrichArticlesWithStatus(List<ArticleEntity> articles, Long currentUserId) {
        List<ArticleEntity> enrichedArticles = enrichArticles(articles);
        if (currentUserId == null) return enrichedArticles;
        try {
            Set<Long> authorIds = enrichedArticles.stream().map(ArticleEntity::getUserId)
                    .filter(Objects::nonNull).collect(Collectors.toSet());
            Map<Long, String> remarks = authorIds.isEmpty() || userRemarkMapper == null ? Map.of() : userRemarkMapper.selectList(
                    new LambdaQueryWrapper<UserRemarkEntity>()
                            .eq(UserRemarkEntity::getOwnerId, currentUserId)
                            .in(UserRemarkEntity::getTargetUserId, authorIds))
                    .stream().collect(Collectors.toMap(UserRemarkEntity::getTargetUserId, UserRemarkEntity::getRemark));
            Set<Long> followingIds = followMapper.selectList(
                    new LambdaQueryWrapper<FollowEntity>()
                            .eq(FollowEntity::getFollowerId, currentUserId))
                    .stream().map(FollowEntity::getFolloweeId).collect(Collectors.toSet());
            Set<Long> readArticleIds = readLogMapper.selectList(
                    new LambdaQueryWrapper<ReadLogEntity>()
                            .eq(ReadLogEntity::getUserId, currentUserId))
                    .stream().filter(log -> log.getVersionId() == null || log.getVersionId() == 0L)
                    .map(ReadLogEntity::getArticleId).collect(Collectors.toSet());
            return enrichedArticles.stream().map(enriched -> {
                enriched.setFollowing(followingIds.contains(enriched.getUserId()));
                enriched.setRead(readArticleIds.contains(enriched.getId()));
                String remark = remarks.get(enriched.getUserId());
                if (remark != null && !remark.isBlank()) enriched.setAuthorName(remark);
                if (Boolean.TRUE.equals(enriched.getGlobalPinned()) && "once".equals(enriched.getPinType()) && readArticleIds.contains(enriched.getId())) enriched.setGlobalPinned(false);
                return enriched;
            }).collect(Collectors.toList());
        } catch (Exception e) {
            return enrichedArticles;
        }
    }

    /**
     * 为单篇文章补充作者信息和标签
     */
    public ArticleEntity enrichArticle(ArticleEntity article) {
        if (Boolean.TRUE.equals(article.getGlobalPinned()) && "until".equals(article.getPinType())
                && ((article.getPinnedFrom() != null && article.getPinnedFrom().isAfter(LocalDateTime.now()))
                || (article.getPinnedUntil() != null && !article.getPinnedUntil().isAfter(LocalDateTime.now())))) article.setGlobalPinned(false);
        // 作者名
        UserEntity author = userMapper.selectById(article.getUserId());
        if (author != null) {
            article.setAuthorName(author.getNickname() != null ? author.getNickname() : author.getUsername());
            article.setAuthorAvatar(author.getAvatar());
        }
        // 标签
        article.setTags(getArticleTags(article.getId()).stream().map(TagEntity::getName).collect(Collectors.toList()));
        int count = Math.toIntExact(articleVersionMapper.selectCount(
                new LambdaQueryWrapper<ArticleVersionEntity>().eq(ArticleVersionEntity::getArticleId, article.getId()))) + 1;
        if ((article.getHistoryTitle() != null && !article.getHistoryTitle().isBlank())
                || (article.getHistoryContent() != null && !article.getHistoryContent().isBlank())
                || (article.getHistoryCoverImage() != null && !article.getHistoryCoverImage().isBlank())) count++;
        article.setVersionCount(count);
        return article;
    }


    /**
     * 搜索文章（按标题或作者）
     */
    public Page<ArticleEntity> searchArticles(String keyword, String type, int page, int size, Integer days,
                                               String from, String to, List<Long> tagIds) {
        int safePage = Math.max(1, page);
        int safeSize = Math.max(1, Math.min(100, size));
        String safeType = List.of("title", "content", "author").contains(type) ? type : "title";
        String safeKeyword = keyword == null ? "" : keyword.trim();
        if (safeKeyword.length() > 200) throw BlogException.badRequest("搜索关键词不能超过 200 个字符");
        LocalDateTime fromTime = null;
        LocalDateTime toTime = null;
        try {
            if (from != null && !from.isBlank()) fromTime = LocalDateTime.parse(from);
            if (to != null && !to.isBlank()) toTime = LocalDateTime.parse(to);
        } catch (Exception exception) {
            throw BlogException.badRequest("日期格式无效");
        }
        if (fromTime == null && days != null && days > 0) {
            fromTime = LocalDateTime.now().minusDays(Math.min(days, 3650));
        }
        List<Long> normalizedTags = tagIds == null ? List.of() : tagIds.stream()
                .filter(Objects::nonNull).distinct().limit(50).toList();
        long total = articleMapper.countPublishedSearch(
                safeKeyword, safeType, fromTime, toTime, normalizedTags);
        List<ArticleEntity> records = articleMapper.searchPublished(
                safeKeyword, safeType, fromTime, toTime, normalizedTags,
                (long) (safePage - 1) * safeSize, safeSize);
        records.forEach(item -> {
            if (item.getVersionId() == null) item.setVersionId(0L);
            // 列表/搜索响应不携带受限文章正文，批准访问后由详情接口返回全文。
            if ("title_only".equals(item.getVisibility())) item.setContent(null);
        });
        Page<ArticleEntity> result = new Page<>(safePage, safeSize, total);
        result.setRecords(records);
        return result;
    }

    /** 文章需同时包含用户选中的全部标签。 */
    private void applyTagFilter(LambdaQueryWrapper<ArticleEntity> wrapper, List<Long> tagIds) {
        if (tagIds == null || tagIds.isEmpty()) return;
        List<Long> normalized = tagIds.stream().filter(java.util.Objects::nonNull).distinct().collect(Collectors.toList());
        if (normalized.isEmpty()) return;
        List<ArticleTagEntity> relations = articleTagMapper.selectList(
                new LambdaQueryWrapper<ArticleTagEntity>().in(ArticleTagEntity::getTagId, normalized));
        java.util.Map<Long, Long> counts = relations.stream().collect(Collectors.groupingBy(
                ArticleTagEntity::getArticleId, Collectors.mapping(ArticleTagEntity::getTagId, Collectors.toSet())
        )).entrySet().stream().collect(Collectors.toMap(java.util.Map.Entry::getKey, e -> (long) e.getValue().size()));
        List<Long> articleIds = counts.entrySet().stream()
                .filter(e -> e.getValue() == normalized.size())
                .map(java.util.Map.Entry::getKey)
                .collect(Collectors.toList());
        if (articleIds.isEmpty()) wrapper.eq(ArticleEntity::getId, -1L);
        else wrapper.in(ArticleEntity::getId, articleIds);
    }

    private void applyTimeFilter(LambdaQueryWrapper<ArticleEntity> wrapper, Integer days, String from, String to) {
        if (from != null && !from.isBlank() && to != null && !to.isBlank()) {
            wrapper.ge(ArticleEntity::getCreatedAt, LocalDateTime.parse(from))
                    .le(ArticleEntity::getCreatedAt, LocalDateTime.parse(to));
        } else if (days != null && days > 0) {
            wrapper.ge(ArticleEntity::getCreatedAt, LocalDateTime.now().minusDays(days));
        }
    }

}
