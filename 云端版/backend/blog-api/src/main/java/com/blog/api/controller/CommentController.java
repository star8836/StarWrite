package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.CommentEntity;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.UserMapper;
import com.blog.dal.mapper.CommentMapper;
import com.blog.service.CommentService;
import com.blog.service.ArticleAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;
import java.time.LocalDateTime;

/**
 * 按文章版本隔离的评论接口。
 *
 * <p>{@code versionId=0} 表示当前版本，正数表示历史快照；回复创建前还会验证
 * 父评论属于同一文章和版本，防止跨文章伪造 parentId。</p>
 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CommentController {

    private final CommentService commentService;
    private final UserMapper userMapper;
    private final CommentMapper commentMapper;
    private final ArticleAccessService articleAccessService;

    /**
     * 获取文章评论（含作者名和回复）
     */
    @GetMapping("/articles/{id}/comments")
    public R<Map<String, Object>> getComments(@PathVariable Long id,
                                               @RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "20") int size,
                                               @RequestParam(defaultValue = "0") Long versionId) {
        if (page < 1 || size < 1 || size > 100) return R.fail("page 必须大于等于 1，size 必须在 1 到 100 之间");
        articleAccessService.requireFull(id, UserContext.getUserId(), UserContext.getRole());
        articleAccessService.requireVersion(id, versionId);
        Page<CommentEntity> commentPage = commentService.getArticleComments(id, versionId, page, size);
        List<CommentEntity> roots = commentPage.getRecords();
        List<Long> rootIds = roots.stream().map(CommentEntity::getId).toList();
        List<CommentEntity> replies = rootIds.isEmpty() ? List.of() : commentMapper.selectList(
                new LambdaQueryWrapper<CommentEntity>()
                        .in(CommentEntity::getParentId, rootIds)
                        .orderByAsc(CommentEntity::getCreatedAt));
        List<CommentEntity> allComments = new ArrayList<>(roots);
        allComments.addAll(replies);

        Set<Long> userIds = allComments.stream().map(CommentEntity::getUserId).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Long, UserEntity> users = userIds.isEmpty() ? Map.of() : userMapper.selectBatchIds(userIds).stream()
                .collect(Collectors.toMap(UserEntity::getId, user -> user));
        List<Map<String, Object>> flatList = new ArrayList<>();
        for (CommentEntity c : allComments) {
            Map<String, Object> m = new HashMap<>();
            m.put("id", c.getId());
            m.put("articleId", c.getArticleId());
            m.put("versionId", c.getVersionId());
            m.put("userId", c.getUserId());
            m.put("content", c.getContent());
            m.put("parentId", c.getParentId());
            m.put("createdAt", c.getCreatedAt());
            m.put("editedAt", c.getEditedAt());
            m.put("withdrawnAt", c.getWithdrawnAt());
            UserEntity user = users.get(c.getUserId());
            m.put("authorName", user != null ? (user.getNickname() != null ? user.getNickname() : user.getUsername()) : "用户");
            flatList.add(m);
        }

        // 只统计顶级评论数
        Map<String, Object> result = new HashMap<>();
        result.put("records", flatList);
        result.put("rootTotal", commentPage.getTotal());
        result.put("total", commentMapper.selectCount(new LambdaQueryWrapper<CommentEntity>()
                .eq(CommentEntity::getArticleId, id)
                .eq(CommentEntity::getVersionId, versionId == null ? 0L : versionId)));
        return R.ok(result);
    }

    /**
     * 获取评论的回复
     */
    @GetMapping("/comments/{id}/replies")
    public R<List<Map<String, Object>>> getReplies(@PathVariable Long id) {
        CommentEntity parent = commentMapper.selectById(id);
        if (parent == null) return R.notFound("评论不存在");
        articleAccessService.requireFull(parent.getArticleId(), UserContext.getUserId(), UserContext.getRole());
        List<CommentEntity> replies = commentService.getCommentReplies(id);
        Set<Long> userIds = replies.stream().map(CommentEntity::getUserId).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Long, UserEntity> users = userIds.isEmpty() ? Map.of() : userMapper.selectBatchIds(userIds).stream()
                .collect(Collectors.toMap(UserEntity::getId, user -> user));
        List<Map<String, Object>> result = new ArrayList<>();
        for (CommentEntity r : replies) {
            Map<String, Object> m = new HashMap<>();
            m.put("id", r.getId());
            m.put("articleId", r.getArticleId());
            m.put("userId", r.getUserId());
            m.put("content", r.getContent());
            m.put("createdAt", r.getCreatedAt());
            m.put("editedAt", r.getEditedAt());
            m.put("withdrawnAt", r.getWithdrawnAt());
            UserEntity user = users.get(r.getUserId());
            m.put("authorName", user != null ? (user.getNickname() != null ? user.getNickname() : user.getUsername()) : "用户");
            result.add(m);
        }
        return R.ok(result);
    }

    /**
     * 发表评论
     */
    @PostMapping("/articles/{id}/comments")
    public R<CommentEntity> createComment(@PathVariable Long id,
                                           @RequestBody Map<String, Object> body) {
        Long currentUserId = UserContext.getUserId();
        if (currentUserId == null) return R.unauthorized("请先登录");
        UserEntity currentUser = userMapper.selectById(currentUserId);
        if (currentUser != null && Boolean.TRUE.equals(currentUser.getIsMuted())) {
            if (currentUser.getMutedUntil() != null && !currentUser.getMutedUntil().isAfter(LocalDateTime.now())) {
                currentUser.setIsMuted(false);
                currentUser.setMutedUntil(null);
                userMapper.updateById(currentUser);
            } else {
                String suffix = currentUser.getMutedUntil() == null ? "" : "至 " + currentUser.getMutedUntil();
                return R.fail("您已被禁言" + suffix + "，暂时无法发表评论");
            }
        }
        String content = (String) body.get("content");
        if (content == null || content.isBlank()) return R.fail("评论内容不能为空");
        if (content.length() > 2000) return R.fail("评论不能超过2000字");
        Number parentIdNum = (Number) body.get("parentId");
        Number versionIdNum = (Number) body.get("versionId");
        Long versionId = versionIdNum != null ? versionIdNum.longValue() : 0L;
        Long parentId = parentIdNum != null ? parentIdNum.longValue() : null;
        articleAccessService.requirePublishedFull(id, currentUserId, UserContext.getRole());
        articleAccessService.requireVersion(id, versionId);
        if (parentId != null) {
            CommentEntity parent = commentService.validateReplyTarget(id, versionId, parentId);
            if (parent == null) return R.notFound("父评论不存在");
            long normalizedVersion = versionId == null ? 0L : versionId;
            long parentVersion = parent.getVersionId() == null ? 0L : parent.getVersionId();
            if (parent.getParentId() != null) {
                return R.fail("暂不支持对回复继续嵌套回复");
            }
            if (!id.equals(parent.getArticleId()) || normalizedVersion != parentVersion) {
                return R.fail("禁止跨文章或跨版本回复");
            }
        }
        return R.ok(commentService.createComment(id, versionId, currentUserId, parentId, content));
    }

    /**
     * 删除评论
     */
    @DeleteMapping("/comments/{id}")
    public R<Void> deleteComment(@PathVariable Long id) {
        CommentEntity comment = commentMapper.selectById(id);
        if (comment == null) return R.notFound("评论不存在");
        if (!comment.getUserId().equals(UserContext.getUserId()) && !"admin".equals(UserContext.getRole())) {
            return R.fail(403, "无权删除该评论");
        }
        commentService.deleteComment(id);
        return R.ok();
    }

    @PatchMapping("/comments/{id}")
    public R<CommentEntity> updateComment(@PathVariable Long id, @RequestBody Map<String, String> body) {
        return R.ok(commentService.updateComment(id, UserContext.getUserId(), body.get("content")));
    }

    @PostMapping("/comments/{id}/withdraw")
    public R<CommentEntity> withdrawComment(@PathVariable Long id) {
        return R.ok(commentService.withdrawComment(id, UserContext.getUserId()));
    }
}
