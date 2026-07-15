package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.CommentEntity;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.UserMapper;
import com.blog.service.CommentService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CommentController {

    private final CommentService commentService;
    private final UserMapper userMapper;

    /**
     * 获取文章评论（含作者名和回复）
     */
    @GetMapping("/articles/{id}/comments")
    public R<Map<String, Object>> getComments(@PathVariable Long id,
                                               @RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "20") int size) {
        // 一次性获取文章所有评论（扁平列表）
        List<CommentEntity> allComments = commentService.getArticleAllComments(id);

        // 为每条评论补充作者名
        List<Map<String, Object>> flatList = new ArrayList<>();
        for (CommentEntity c : allComments) {
            Map<String, Object> m = new HashMap<>();
            m.put("id", c.getId());
            m.put("articleId", c.getArticleId());
            m.put("userId", c.getUserId());
            m.put("content", c.getContent());
            m.put("parentId", c.getParentId());
            m.put("createdAt", c.getCreatedAt());
            UserEntity user = userMapper.selectById(c.getUserId());
            m.put("authorName", user != null ? (user.getNickname() != null ? user.getNickname() : user.getUsername()) : "用户");
            flatList.add(m);
        }

        // 只统计顶级评论数
        long topCount = allComments.stream().filter(c -> c.getParentId() == null).count();

        Map<String, Object> result = new HashMap<>();
        result.put("records", flatList);
        result.put("total", topCount);
        return R.ok(result);
    }

    /**
     * 获取评论的回复
     */
    @GetMapping("/comments/{id}/replies")
    public R<List<Map<String, Object>>> getReplies(@PathVariable Long id) {
        List<CommentEntity> replies = commentService.getCommentReplies(id);
        List<Map<String, Object>> result = new ArrayList<>();
        for (CommentEntity r : replies) {
            Map<String, Object> m = new HashMap<>();
            m.put("id", r.getId());
            m.put("articleId", r.getArticleId());
            m.put("userId", r.getUserId());
            m.put("content", r.getContent());
            m.put("createdAt", r.getCreatedAt());
            UserEntity user = userMapper.selectById(r.getUserId());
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
        String content = (String) body.get("content");
        Number parentIdNum = (Number) body.get("parentId");
        Long parentId = parentIdNum != null ? parentIdNum.longValue() : null;
        return R.ok(commentService.createComment(id, UserContext.getUserId(), parentId, content));
    }

    /**
     * 删除评论
     */
    @DeleteMapping("/comments/{id}")
    public R<Void> deleteComment(@PathVariable Long id) {
        commentService.deleteComment(id);
        return R.ok();
    }
}
