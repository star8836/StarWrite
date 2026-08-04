package com.blog.api.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.NotificationEntity;
import com.blog.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.Map;
import java.util.List;
import lombok.Data;

/**
 * 当前用户的通知读取接口。
 *
 * <p>通知由文章、评论、关注和群组等业务 Service 写入；本类仅提供分页读取、
 * 未读计数和已读操作。</p>
 */
@RestController
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    public R<Page<NotificationEntity>> list(@RequestParam(defaultValue = "1") int page,
                                             @RequestParam(defaultValue = "20") int size,
                                             @RequestParam(required = false) String type,
                                             @RequestParam(defaultValue = "false") boolean unreadOnly,
                                             @RequestParam(required = false) String keyword) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(notificationService.getUserNotifications(UserContext.getUserId(), page, size, type, unreadOnly, keyword));
    }

    @GetMapping("/unread-count")
    public R<Long> unreadCount() {
        return R.ok(notificationService.getUnreadCount(UserContext.getUserId()));
    }

    @GetMapping("/unread-counts")
    public R<Map<String, Long>> unreadCounts() {
        return R.ok(notificationService.getUnreadCounts(UserContext.getUserId()));
    }

    @PatchMapping("/{id}/read")
    public R<Void> markRead(@PathVariable Long id) {
        notificationService.markAsRead(UserContext.getUserId(), id);
        return R.ok();
    }

    @PatchMapping("/read-all")
    public R<Void> markAllRead(@RequestParam(required = false) String type) {
        notificationService.markAllAsRead(UserContext.getUserId(), type);
        return R.ok();
    }

    @PatchMapping("/batch/read")
    public R<Void> markBatchRead(@RequestBody BatchRequest request) {
        notificationService.markManyAsRead(UserContext.getUserId(), request.getIds());
        return R.ok();
    }

    @DeleteMapping("/{id}")
    public R<Void> delete(@PathVariable Long id) {
        notificationService.delete(UserContext.getUserId(), id);
        return R.ok();
    }

    @DeleteMapping("/batch")
    public R<Long> deleteBatch(@RequestBody BatchRequest request) {
        return R.ok(notificationService.deleteByIds(UserContext.getUserId(), request.getIds()));
    }

    @DeleteMapping
    public R<Long> clear(@RequestParam(defaultValue = "false") boolean readOnly,
                         @RequestParam(required = false) String type) {
        return R.ok(notificationService.deleteMany(UserContext.getUserId(), readOnly, type));
    }

    @Data
    public static class BatchRequest {
        private List<Long> ids;
    }
}
