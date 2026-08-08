package com.blog.api.controller;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.NotificationEntity;
import com.blog.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    public R<Page<NotificationEntity>> list(@RequestParam(defaultValue = "1") int page,
                                             @RequestParam(defaultValue = "20") int size) {
        return R.ok(notificationService.getUserNotifications(UserContext.getUserId(), page, size));
    }

    @GetMapping("/unread-count")
    public R<Long> unreadCount() {
        return R.ok(notificationService.getUnreadCount(UserContext.getUserId()));
    }

    @PatchMapping("/{id}/read")
    public R<Void> markRead(@PathVariable Long id) {
        notificationService.markAsRead(id);
        return R.ok();
    }

    @PatchMapping("/read-all")
    public R<Void> markAllRead() {
        notificationService.markAllAsRead(UserContext.getUserId());
        return R.ok();
    }
}
