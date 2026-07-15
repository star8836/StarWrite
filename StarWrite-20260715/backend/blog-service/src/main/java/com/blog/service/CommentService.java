package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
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

    /**
     * 获取文章评论列表
     */
    public Page<CommentEntity> getArticleComments(Long articleId, int page, int size) {
        return commentMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<CommentEntity>()
                        .eq(CommentEntity::getArticleId, articleId)
                        .isNull(CommentEntity::getParentId) // 只取顶级评论
                        .orderByDesc(CommentEntity::getCreatedAt));
    }

    /**
     * 获取文章全部评论（扁平列表，不分页，按时间升序）
     */
    public List<CommentEntity> getArticleAllComments(Long articleId) {
        return commentMapper.selectList(
                new LambdaQueryWrapper<CommentEntity>()
                        .eq(CommentEntity::getArticleId, articleId)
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
    public CommentEntity createComment(Long articleId, Long userId, Long parentId, String content) {
        CommentEntity comment = new CommentEntity();
        comment.setArticleId(articleId);
        comment.setUserId(userId);
        comment.setParentId(parentId);
        comment.setContent(content);
        commentMapper.insert(comment);

        // 更新文章评论数
        var article = articleMapper.selectById(articleId);
        if (article != null) {
            article.setCommentCount(article.getCommentCount() + 1);
            articleMapper.updateById(article);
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
            commentMapper.deleteById(id);
            var article = articleMapper.selectById(comment.getArticleId());
            if (article != null) {
                article.setCommentCount(Math.max(0, article.getCommentCount() - 1));
                articleMapper.updateById(article);
            }
        }
    }
}
