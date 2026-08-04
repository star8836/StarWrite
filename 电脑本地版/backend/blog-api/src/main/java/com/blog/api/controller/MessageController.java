package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.MessageEntity;
import com.blog.service.MessageService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 私信与会话偏好接口。
 *
 * <p>覆盖消息读取/发送、置顶、静音、隐藏、拉黑与清空。“可发送条数”、互关状态
 * 和双方拉黑关系由 Service 实时校验，不能只依赖前端按钮状态。</p>
 */
@RestController
@RequestMapping("/api/v1/messages")
@RequiredArgsConstructor
public class MessageController {
    private final MessageService messageService;

    @GetMapping("/conversations")
    public R<Map<String, Object>> conversations(@RequestParam(defaultValue = "1") int page,
                                                 @RequestParam(defaultValue = "20") int size,
                                                 @RequestParam(defaultValue = "") String keyword) {
        Long currentUserId = UserContext.getUserId();
        if (currentUserId == null) return R.unauthorized("请先登录");
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(messageService.conversationList(currentUserId, page, size, keyword));
    }

    @GetMapping("/with/{userId}/search")
    public R<Map<String, Object>> searchConversation(@PathVariable Long userId,
                                                      @RequestParam String keyword,
                                                      @RequestParam(defaultValue = "1") int page,
                                                      @RequestParam(defaultValue = "20") int size) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(messageService.searchConversation(UserContext.getUserId(), userId, keyword, page, size));
    }

    @GetMapping("/with/{userId}")
    public R<Map<String, Object>> conversation(@PathVariable Long userId,
                                                @RequestParam(defaultValue = "1") int page,
                                                @RequestParam(defaultValue = "30") int size) {
        Long currentUserId = UserContext.getUserId();
        if (currentUserId == null) return R.unauthorized("请先登录");
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(messageService.conversationPage(currentUserId, userId, page, size));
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

    @PatchMapping("/preferences/{userId}")
    public R<Map<String, Object>> updatePreference(@PathVariable Long userId, @RequestBody Map<String, Object> body) {
        return R.ok(messageService.updatePreference(UserContext.getUserId(), userId, body));
    }

    @DeleteMapping("/with/{userId}")
    public R<Void> clearConversation(@PathVariable Long userId) {
        messageService.clearConversation(UserContext.getUserId(), userId);
        return R.ok();
    }

    @GetMapping("/blocked")
    public R<Map<String, Object>> blockedUsers(@RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "20") int size) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(messageService.blockedUsers(UserContext.getUserId(), page, size));
    }

    @GetMapping("/unread-count")
    public R<Long> unreadCount() {
        return R.ok(messageService.unreadCount(UserContext.getUserId()));
    }
}
