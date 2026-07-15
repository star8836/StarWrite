package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.HashSet;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ArticleService {

    private final ArticleMapper articleMapper;
    private final ArticleTagMapper articleTagMapper;
    private final TagMapper tagMapper;
    private final ReadLogMapper readLogMapper;
    private final LikeMapper likeMapper;
    private final UserMapper userMapper;
    private final FollowMapper followMapper;
    private final NotificationMapper notificationMapper;

    /**
     * 分页查询公开文章（推荐流）
     * 包含 public 和 title_only 类型的文章
     */
    public Page<ArticleEntity> getPublicArticles(int page, int size, String sort, Integer days, String from, String to, List<Long> tagIds) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved");
        // 时间过滤
        applyTimeFilter(wrapper, days, from, to);
        applyTagFilter(wrapper, tagIds);
        // 排序
        if ("likes".equals(sort)) {
            wrapper.orderByDesc(ArticleEntity::getLikeCount);
        } else if ("comments".equals(sort)) {
            wrapper.orderByDesc(ArticleEntity::getCommentCount);
        } else {
            wrapper.orderByDesc(ArticleEntity::getCreatedAt);
        }
        return articleMapper.selectPage(new Page<>(page, size), wrapper);
    }

    /**
     * 真随机流（支持时间过滤和自定义时间范围）
     */
    public List<ArticleEntity> getRandomArticles(int limit, Integer days, String from, String to, List<Long> tagIds) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved");
        // 自定义时间范围
        if (from != null && to != null) {
            wrapper.ge(ArticleEntity::getCreatedAt, LocalDateTime.parse(from))
                    .le(ArticleEntity::getCreatedAt, LocalDateTime.parse(to));
        } else if (days != null && days > 0) {
            wrapper.ge(ArticleEntity::getCreatedAt, LocalDateTime.now().minusDays(days));
        }
        applyTagFilter(wrapper, tagIds);
        if (days == null && from == null && (tagIds == null || tagIds.isEmpty())) {
            return articleMapper.selectRandomPublic(limit);
        }
        List<ArticleEntity> candidates = articleMapper.selectList(wrapper);
        java.util.Collections.shuffle(candidates);
        return candidates.stream().limit(limit).collect(Collectors.toList());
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
        ArticleEntity article = articleMapper.selectById(id);
        if (article != null) {
            article.setViewCount(article.getViewCount() + 1);
            articleMapper.updateById(article);
        }
    }

    /**
     * 创建文章
     */
    @Transactional(rollbackFor = Exception.class)
    public ArticleEntity createArticle(ArticleEntity article, List<Long> tagIds) {
        articleMapper.insert(article);
        if (tagIds != null && !tagIds.isEmpty()) {
            for (Long tagId : tagIds) {
                ArticleTagEntity at = new ArticleTagEntity();
                at.setArticleId(article.getId());
                at.setTagId(tagId);
                articleTagMapper.insert(at);
            }
        }
        return article;
    }

    /**
     * 更新文章
     */
    @Transactional(rollbackFor = Exception.class)
    public ArticleEntity updateArticle(ArticleEntity article, List<Long> tagIds) {
        articleMapper.updateById(article);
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

    /**
     * 删除文章
     */
    @Transactional(rollbackFor = Exception.class)
    public void deleteArticle(Long id) {
        articleTagMapper.delete(new LambdaQueryWrapper<ArticleTagEntity>()
                .eq(ArticleTagEntity::getArticleId, id));
        articleMapper.deleteById(id);
    }

    /**
     * 获取用户文章列表
     */
    public Page<ArticleEntity> getUserArticles(Long userId, Long viewerId, int page, int size) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .eq(ArticleEntity::getUserId, userId);
        if (!userId.equals(viewerId)) {
            wrapper.eq(ArticleEntity::getStatus, "published")
                    .eq(ArticleEntity::getModerationStatus, "approved")
                    .in(ArticleEntity::getVisibility, "public", "title_only");
        }
        wrapper.orderByDesc(ArticleEntity::getCreatedAt);
        Page<ArticleEntity> result = articleMapper.selectPage(new Page<>(page, size), wrapper);
        result.setRecords(enrichArticlesWithStatus(result.getRecords(), viewerId));
        return result;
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
                        .eq(ArticleEntity::getStatus, "published"));
    }

    /**
     * 用户草稿数量
     */
    public Long getUserDraftCount(Long userId) {
        return articleMapper.selectCount(
                new LambdaQueryWrapper<ArticleEntity>()
                        .eq(ArticleEntity::getUserId, userId)
                        .eq(ArticleEntity::getStatus, "draft"));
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
    public boolean toggleLike(Long userId, Long articleId) {
        LambdaQueryWrapper<LikeEntity> wrapper = new LambdaQueryWrapper<LikeEntity>()
                .eq(LikeEntity::getUserId, userId)
                .eq(LikeEntity::getArticleId, articleId);
        LikeEntity existing = likeMapper.selectOne(wrapper);
        ArticleEntity article = articleMapper.selectById(articleId);
        if (existing != null) {
            likeMapper.deleteById(existing.getId());
            article.setLikeCount(Math.max(0, article.getLikeCount() - 1));
            articleMapper.updateById(article);
            return false; // 取消点赞
        } else {
            LikeEntity like = new LikeEntity();
            like.setUserId(userId);
            like.setArticleId(articleId);
            likeMapper.insert(like);
            article.setLikeCount(article.getLikeCount() + 1);
            articleMapper.updateById(article);
            // 发送点赞通知（给作者，非自己点赞时）
            if (!article.getUserId().equals(userId)) {
                UserEntity liker = userMapper.selectById(userId);
                String likerName = liker != null ? (liker.getNickname() != null ? liker.getNickname() : liker.getUsername()) : "用户";
                NotificationEntity notif = new NotificationEntity();
                notif.setUserId(article.getUserId());
                notif.setType("like");
                notif.setContent(likerName + " 赞了您的文章《" + article.getTitle() + "》");
                notif.setRelatedId(like.getId());
                notif.setIsRead(false);
                notificationMapper.insert(notif);
            }
            return true;  // 点赞
        }
    }

    /**
     * 查询用户点赞状态
     */
    public boolean isLiked(Long userId, Long articleId) {
        if (userId == null) return false;
        return likeMapper.selectCount(new LambdaQueryWrapper<LikeEntity>()
                .eq(LikeEntity::getUserId, userId)
                .eq(LikeEntity::getArticleId, articleId)) > 0;
    }

    /**
     * 记录阅读日志
     */
    public void recordRead(Long userId, Long articleId, String ip) {
        ReadLogEntity log = new ReadLogEntity();
        log.setUserId(userId);
        log.setArticleId(articleId);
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
                .eq(ReadLogEntity::getArticleId, articleId));
        if (count == 0) {
            ReadLogEntity log = new ReadLogEntity();
            log.setUserId(userId);
            log.setArticleId(articleId);
            log.setIpAddress("mark-read");
            readLogMapper.insert(log);
        }
    }

    /**
     * 获取当前用户关注的作者发布的最新文章（按时间降序，前50篇）
     */
    public List<ArticleEntity> getFollowingArticles(Long userId) {
        List<Long> followingIds = followMapper.selectList(
                new LambdaQueryWrapper<FollowEntity>()
                        .eq(FollowEntity::getFollowerId, userId))
                .stream().map(FollowEntity::getFolloweeId).collect(Collectors.toList());
        if (followingIds.isEmpty()) return List.of();
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getUserId, followingIds)
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved")
                .orderByDesc(ArticleEntity::getCreatedAt);
        return enrichArticlesWithStatus(articleMapper.selectList(wrapper).stream().limit(50).collect(Collectors.toList()), userId);
    }

    /**
     * 为文章列表补充作者信息和标签
     */
    public List<ArticleEntity> enrichArticles(List<ArticleEntity> articles) {
        return articles.stream().map(this::enrichArticle).collect(Collectors.toList());
    }

    /**
     * 为文章列表补充作者信息、标签、关注状态、已读状态
     */
    public List<ArticleEntity> enrichArticlesWithStatus(List<ArticleEntity> articles, Long currentUserId) {
        if (currentUserId == null) return enrichArticles(articles);
        try {
            Set<Long> followingIds = followMapper.selectList(
                    new LambdaQueryWrapper<FollowEntity>()
                            .eq(FollowEntity::getFollowerId, currentUserId))
                    .stream().map(FollowEntity::getFolloweeId).collect(Collectors.toSet());
            Set<Long> readArticleIds = readLogMapper.selectList(
                    new LambdaQueryWrapper<ReadLogEntity>()
                            .eq(ReadLogEntity::getUserId, currentUserId))
                    .stream().map(ReadLogEntity::getArticleId).collect(Collectors.toSet());
            return articles.stream().map(a -> {
                ArticleEntity enriched = enrichArticle(a);
                enriched.setFollowing(followingIds.contains(a.getUserId()));
                enriched.setRead(readArticleIds.contains(a.getId()));
                return enriched;
            }).collect(Collectors.toList());
        } catch (Exception e) {
            return enrichArticles(articles);
        }
    }

    /**
     * 为单篇文章补充作者信息和标签
     */
    public ArticleEntity enrichArticle(ArticleEntity article) {
        // 作者名
        UserEntity author = userMapper.selectById(article.getUserId());
        if (author != null) {
            article.setAuthorName(author.getNickname() != null ? author.getNickname() : author.getUsername());
        }
        // 标签
        article.setTags(getArticleTags(article.getId()).stream().map(TagEntity::getName).collect(Collectors.toList()));
        return article;
    }


    /**
     * 搜索文章（按标题或作者）
     */
    public Page<ArticleEntity> searchArticles(String keyword, String type, int page, int size, Integer days, String from, String to, List<Long> tagIds) {
        LambdaQueryWrapper<ArticleEntity> wrapper = new LambdaQueryWrapper<ArticleEntity>()
                .in(ArticleEntity::getVisibility, "public", "title_only")
                .eq(ArticleEntity::getStatus, "published")
                .eq(ArticleEntity::getModerationStatus, "approved");

        if (keyword != null && !keyword.isBlank()) {
            if ("title".equals(type)) {
                wrapper.like(ArticleEntity::getTitle, keyword);
            } else if ("author".equals(type)) {
                // 查询匹配的用户ID
                List<UserEntity> matchedUsers = userMapper.selectList(
                        new LambdaQueryWrapper<UserEntity>()
                                .like(UserEntity::getNickname, keyword)
                                .or(w -> w.like(UserEntity::getUsername, keyword)));
                if (!matchedUsers.isEmpty()) {
                    List<Long> userIds = matchedUsers.stream()
                            .map(UserEntity::getId)
                            .collect(Collectors.toList());
                    wrapper.in(ArticleEntity::getUserId, userIds);
                } else {
                    // 没有匹配的用户，返回空结果
                    wrapper.eq(ArticleEntity::getUserId, -1L);
                }
            }
        }

        applyTimeFilter(wrapper, days, from, to);
        applyTagFilter(wrapper, tagIds);

        Page<ArticleEntity> result = articleMapper.selectPage(new Page<>(page, size), wrapper);
        // 补充作者信息和标签
        result.setRecords(enrichArticles(result.getRecords()));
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
