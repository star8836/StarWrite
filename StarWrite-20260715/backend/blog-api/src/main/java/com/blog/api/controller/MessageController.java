package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.MessageEntity;
import com.blog.service.MessageService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/messages")
@RequiredArgsConstructor
public class MessageController {
    private final MessageService messageService;

    @GetMapping("/conversations")
    public R<List<Map<String, Object>>> conversations() {
        Long currentUserId = UserContext.getUserId();
        if (currentUserId == null) return R.unauthorized("请先登录");
        return R.ok(messageService.conversationList(currentUserId));
    }

    @GetMapping("/with/{userId}")
    public R<List<Map<String, Object>>> conversation(@PathVariable Long userId) {
        Long currentUserId = UserContext.getUserId();
        if (currentUserId == null) return R.unauthorized("请先登录");
        return R.ok(messageService.conversation(currentUserId, userId));
    }

    @GetMapping("/relationship/{userId}")
    public R<Map<String, Object>> relationship(@PathVariable Long userId) {
        Long currentUserId = UserContext.getUserId();
        if (currentUserId == null) return R.unauthorized("请先登录");
        return R.ok(messageService.relationship(currentUserId, userId));
    }

    @PostMapping("/to/{userId}")
    public R<MessageEntity> send(@PathVariable Long userId, @RequestBody Map<String, String> body) {
        return R.ok(messageService.send(UserContext.getUserId(), userId, body.get("content")));
    }
}
