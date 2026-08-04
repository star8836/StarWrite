package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import com.blog.common.exception.BlogException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class CommentService {

    private final CommentMapper commentMapper;
    private final ArticleMapper articleMapper;
    private final UserMapper userMapper;
    private final NotificationMapper notificationMapper;
    private final ArticleVersionMapper articleVersionMapper;
    private final UserContentModerationService contentModerationService;

    public CommentEntity validateReplyTarget(Long articleId, Long versionId, Long parentId) {
        CommentEntity parent = commentMapper.selectById(parentId);
        if (parent == null) throw BlogException.notFound("父评论不存在");
        long expectedVersion = versionId == null ? 0L : versionId;
        long parentVersion = parent.getVersionId() == null ? 0L : parent.getVersionId();
        if (!articleId.equals(parent.getArticleId()) || expectedVersion != parentVersion) {
            throw BlogException.badRequest("禁止跨文章或跨版本回复");
        }
        if (parent.getParentId() != null) {
            throw BlogException.badRequest("暂不支持对回复继续嵌套回复");
        }
        if (parent.getWithdrawnAt() != null) {
            throw BlogException.badRequest("已撤回的评论不能回复");
        }
        return parent;
    }

    /**
     * 获取文章评论列表
     */
    public Page<CommentEntity> getArticleComments(Long articleId, Long versionId, int page, int size) {
        return commentMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<CommentEntity>()
                        .eq(CommentEntity::getArticleId, articleId)
                        .eq(CommentEntity::getVersionId, versionId == null ? 0L : versionId)
                        .isNull(CommentEntity::getParentId)
                        .orderByDesc(CommentEntity::getCreatedAt));
    }

    /**
     * 获取文章全部评论（扁平列表，不分页，按时间升序）
     */
    public List<CommentEntity> getArticleAllComments(Long articleId, Long versionId) {
        // versionId=0 表示当前版本；每个历史快照按自己的 versionId 拥有独立评论树。
        return commentMapper.selectList(
                new LambdaQueryWrapper<CommentEntity>()
                        .eq(CommentEntity::getArticleId, articleId)
                        .eq(CommentEntity::getVersionId, versionId == null ? 0L : versionId)
                        .orderByAsc(CommentEntity::getCreatedAt));
    }

    /**
     * 获取评论的回复
     */
    public List<CommentEntity> getCommentReplies(Long commentId) {
        return commentMapper.selectList(
                new LambdaQueryWrapper<CommentEntity>()
                        .eq(CommentEntity::getParentId, commentId)
                        .orderByAsc(CommentEntity::getCreatedAt));
    }

    /**
     * 发表评论（支持回复评论）
     */
    @Transactional(rollbackFor = Exception.class)
    public CommentEntity createComment(Long articleId, Long versionId, Long userId, Long parentId, String content) {
        contentModerationService.requireAllowed(UserContentModerationService.Scene.COMMENT, content);
        CommentEntity comment = new CommentEntity();
        comment.setArticleId(articleId);
        comment.setVersionId(versionId == null ? 0L : versionId);
        comment.setUserId(userId);
        comment.setParentId(parentId);
        comment.setContent(content);
        commentMapper.insert(comment);

        var article = articleMapper.selectById(articleId);
        if (article != null && (versionId == null || versionId == 0L)) {
            articleMapper.adjustCommentCount(articleId, 1);
        } else if (article != null) {
            articleVersionMapper.adjustCommentCount(articleId, versionId, 1);
        }

        UserEntity commenter = userMapper.selectById(userId);
        String commenterName = commenter != null ? (commenter.getNickname() != null ? commenter.getNickname() : commenter.getUsername()) : "用户";

        // 如果是回复评论，通知被回复的评论作者 + 文章作者
        if (parentId != null) {
            CommentEntity parentComment = commentMapper.selectById(parentId);
            if (parentComment != null) {
                // 通知被回复的评论作者（如果回复者不是本人）
                if (!parentComment.getUserId().equals(userId)) {
                    NotificationEntity replyNotif = new NotificationEntity();
                    replyNotif.setUserId(parentComment.getUserId());
                    replyNotif.setType("comment");
                    replyNotif.setContent(commenterName + " 回复了您的评论");
                    replyNotif.setRelatedId(comment.getId());
                    replyNotif.setArticleId(articleId);
                    replyNotif.setCommentId(comment.getId());
                    replyNotif.setActorUserId(userId);
                    replyNotif.setIsRead(false);
                    notificationMapper.insert(replyNotif);
                }
                // 通知文章作者（如果文章作者不是被回复者也不是回复者本人）
                if (article != null && !article.getUserId().equals(userId) && !article.getUserId().equals(parentComment.getUserId())) {
                    NotificationEntity articleNotif = new NotificationEntity();
                    articleNotif.setUserId(article.getUserId());
                    articleNotif.setType("comment");
                    articleNotif.setContent(commenterName + " 回复了《" + article.getTitle() + "》的评论");
                    articleNotif.setRelatedId(comment.getId());
                    articleNotif.setArticleId(articleId);
                    articleNotif.setCommentId(comment.getId());
                    articleNotif.setActorUserId(userId);
                    articleNotif.setIsRead(false);
                    notificationMapper.insert(articleNotif);
                }
            }
        } else {
            // 普通评论，通知文章作者
            if (article != null && !article.getUserId().equals(userId)) {
                NotificationEntity notification = new NotificationEntity();
                notification.setUserId(article.getUserId());
                notification.setType("comment");
                notification.setContent(commenterName + " 评论了您的文章《" + article.getTitle() + "》");
                notification.setRelatedId(comment.getId());
                notification.setArticleId(articleId);
                notification.setCommentId(comment.getId());
                notification.setActorUserId(userId);
                notification.setIsRead(false);
                notificationMapper.insert(notification);
            }
        }

        return comment;
    }

    /**
     * 删除评论
     */
    @Transactional(rollbackFor = Exception.class)
    public void deleteComment(Long id) {
        CommentEntity comment = commentMapper.selectById(id);
        if (comment != null) {
            List<CommentEntity> removed = commentMapper.selectList(new LambdaQueryWrapper<CommentEntity>()
                    .eq(CommentEntity::getId, id).or().eq(CommentEntity::getParentId, id));
            List<Long> removedIds = removed.stream().map(CommentEntity::getId).toList();
            commentMapper.delete(new LambdaQueryWrapper<CommentEntity>()
                    .eq(CommentEntity::getId, id).or().eq(CommentEntity::getParentId, id));
            if (!removedIds.isEmpty()) {
                notificationMapper.delete(new LambdaQueryWrapper<NotificationEntity>()
                        .eq(NotificationEntity::getType, "comment").in(NotificationEntity::getRelatedId, removedIds));
            }
            int delta = -removed.size();
            var article = articleMapper.selectById(comment.getArticleId());
            if (article != null && (comment.getVersionId() == null || comment.getVersionId() == 0L)) {
                articleMapper.adjustCommentCount(comment.getArticleId(), delta);
            } else if (article != null) {
                articleVersionMapper.adjustCommentCount(comment.getArticleId(), comment.getVersionId(), delta);
            }
        }
    }

    public CommentEntity updateComment(Long id, Long userId, String content) {
        CommentEntity comment = commentMapper.selectById(id);
        if (comment == null) throw BlogException.notFound("评论不存在");
        if (!comment.getUserId().equals(userId)) throw BlogException.forbidden("只能编辑自己的评论");
        if (comment.getWithdrawnAt() != null) throw BlogException.badRequest("已撤回的评论不能编辑");
        String value = content == null ? "" : content.trim();
        if (value.isEmpty() || value.length() > 2000) throw BlogException.badRequest("评论应为 1 到 2000 字");
        contentModerationService.requireAllowed(UserContentModerationService.Scene.COMMENT, value);
        comment.setContent(value);
        comment.setEditedAt(java.time.LocalDateTime.now());
        commentMapper.updateById(comment);
        return comment;
    }

    public CommentEntity withdrawComment(Long id, Long userId) {
        CommentEntity comment = commentMapper.selectById(id);
        if (comment == null) throw BlogException.notFound("评论不存在");
        if (!comment.getUserId().equals(userId)) throw BlogException.forbidden("只能撤回自己的评论");
        if (comment.getCreatedAt() == null || comment.getCreatedAt().isBefore(java.time.LocalDateTime.now().minusMinutes(2))) {
            throw BlogException.badRequest("评论发布超过 2 分钟，只能编辑或删除");
        }
        if (comment.getWithdrawnAt() != null) return comment;
        comment.setContent("该评论已撤回");
        comment.setWithdrawnAt(java.time.LocalDateTime.now());
        commentMapper.updateById(comment);
        return comment;
    }
}
