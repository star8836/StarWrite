package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.NotificationEntity;
import com.blog.dal.mapper.NotificationMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import com.blog.common.exception.BlogException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class NotificationService {
    public static final int MAX_BATCH_IDS = 100;

    private final NotificationMapper notificationMapper;
    private final JdbcTemplate jdbc;

    public Page<NotificationEntity> getUserNotifications(Long userId, int page, int size, String type, boolean unreadOnly, String keyword) {
        LambdaQueryWrapper<NotificationEntity> query = new LambdaQueryWrapper<NotificationEntity>()
                        .eq(NotificationEntity::getUserId, userId)
                        .eq(unreadOnly, NotificationEntity::getIsRead, false)
                        .like(keyword != null && !keyword.isBlank(), NotificationEntity::getContent, keyword);
        applyTypeFilter(query, type);
        applyPreferences(query, userId);
        return notificationMapper.selectPage(new Page<>(page, size), query.orderByDesc(NotificationEntity::getCreatedAt));
    }

    public long getUnreadCount(Long userId) {
        LambdaQueryWrapper<NotificationEntity> query = new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getUserId, userId)
                .eq(NotificationEntity::getIsRead, false);
        applyPreferences(query, userId);
        return notificationMapper.selectCount(query);
    }

    public Map<String, Long> getUnreadCounts(Long userId) {
        Map<String, Long> counts = new LinkedHashMap<>();
        for (String key : List.of("all", "system", "comment", "like", "follow", "group", "access")) counts.put(key, 0L);
        List<String> disabled = getDisabledTypes(userId);
        jdbc.query("SELECT type, COUNT(*) AS total FROM notification WHERE user_id=? AND is_read=0 GROUP BY type",
                resultSet -> {
                    String type = resultSet.getString("type");
                    long total = resultSet.getLong("total");
                    String category = categoryOf(type);
                    if (disabled.contains(category)) return;
                    counts.compute("all", (key, value) -> value + total);
                    counts.compute(category, (key, value) -> value + total);
                    if ("follow".equals(category) || "group".equals(category)) {
                        counts.compute("system", (key, value) -> value + total);
                    }
                }, userId);
        return counts;
    }

    private String categoryOf(String type) {
        if (type == null) return "system";
        if ("comment".equals(type)) return "comment";
        if ("like".equals(type)) return "like";
        if ("follow".equals(type) || type.startsWith("follow_")) return "follow";
        if (type.startsWith("group_")) return "group";
        if ("access_req".equals(type) || "access_resp".equals(type)) return "access";
        return "system";
    }

    public void markAsRead(Long userId, Long id) {
        NotificationEntity notification = notificationMapper.selectById(id);
        if (notification != null && notification.getUserId().equals(userId)) {
            notification.setIsRead(true);
            notificationMapper.updateById(notification);
        } else if (notification != null) {
            throw BlogException.forbidden("无权操作该通知");
        }
    }

    public void markAllAsRead(Long userId) {
        markAllAsRead(userId, null);
    }

    public void markAllAsRead(Long userId, String type) {
        NotificationEntity entity = new NotificationEntity();
        entity.setIsRead(true);
        LambdaQueryWrapper<NotificationEntity> query = new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getUserId, userId)
                .eq(NotificationEntity::getIsRead, false);
        applyTypeFilter(query, type);
        notificationMapper.update(entity, query);
    }

    public void delete(Long userId, Long id) {
        int deleted = notificationMapper.delete(new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getId, id)
                .eq(NotificationEntity::getUserId, userId));
        if (deleted == 0 && notificationMapper.selectById(id) != null) {
            throw BlogException.forbidden("无权删除该通知");
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public void markManyAsRead(Long userId, List<Long> ids) {
        List<Long> safeIds = validateOwnedBatch(userId, ids);
        NotificationEntity entity = new NotificationEntity();
        entity.setIsRead(true);
        notificationMapper.update(entity, new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getUserId, userId)
                .in(NotificationEntity::getId, safeIds));
    }

    @Transactional(rollbackFor = Exception.class)
    public long deleteByIds(Long userId, List<Long> ids) {
        List<Long> safeIds = validateOwnedBatch(userId, ids);
        return notificationMapper.delete(new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getUserId, userId)
                .in(NotificationEntity::getId, safeIds));
    }

    public long deleteMany(Long userId, boolean readOnly, String type) {
        LambdaQueryWrapper<NotificationEntity> query = new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getUserId, userId)
                .eq(readOnly, NotificationEntity::getIsRead, true);
        applyTypeFilter(query, type);
        long count = notificationMapper.selectCount(query);
        notificationMapper.delete(query);
        return count;
    }

    private List<Long> validateOwnedBatch(Long userId, List<Long> ids) {
        if (ids == null || ids.isEmpty()) throw BlogException.badRequest("请选择要操作的通知");
        LinkedHashSet<Long> unique = new LinkedHashSet<>();
        for (Long id : ids) {
            if (id == null || id <= 0) throw BlogException.badRequest("通知编号无效");
            unique.add(id);
        }
        if (unique.size() > MAX_BATCH_IDS) {
            throw BlogException.badRequest("单次最多操作 " + MAX_BATCH_IDS + " 条通知");
        }
        long owned = notificationMapper.selectCount(new LambdaQueryWrapper<NotificationEntity>()
                .eq(NotificationEntity::getUserId, userId)
                .in(NotificationEntity::getId, unique));
        if (owned != unique.size()) {
            throw BlogException.forbidden("所选通知包含不存在或不属于当前用户的记录");
        }
        return List.copyOf(unique);
    }

    private void applyPreferences(LambdaQueryWrapper<NotificationEntity> query, Long userId) {
        List<String> disabled = getDisabledTypes(userId);
        if (disabled.contains("system")) query.ne(NotificationEntity::getType, "system");
        if (disabled.contains("comment")) query.ne(NotificationEntity::getType, "comment");
        if (disabled.contains("like")) query.ne(NotificationEntity::getType, "like");
        if (disabled.contains("follow")) query.ne(NotificationEntity::getType, "follow")
                .notLikeRight(NotificationEntity::getType, "follow_");
        if (disabled.contains("group")) query.notLikeRight(NotificationEntity::getType, "group_");
        if (disabled.contains("access")) query.notIn(NotificationEntity::getType, "access_req", "access_resp");
    }

    private void applyTypeFilter(LambdaQueryWrapper<NotificationEntity> query, String type) {
        if (type == null || type.isBlank() || "all".equals(type)) return;
        switch (type) {
            case "follow" -> query.and(w -> w.eq(NotificationEntity::getType, "follow")
                    .or().likeRight(NotificationEntity::getType, "follow_"));
            case "group" -> query.likeRight(NotificationEntity::getType, "group_");
            case "access" -> query.in(NotificationEntity::getType, "access_req", "access_resp");
            case "system_all" -> query.and(w -> w.eq(NotificationEntity::getType, "system")
                    .or().eq(NotificationEntity::getType, "follow")
                    .or().likeRight(NotificationEntity::getType, "follow_")
                    .or().likeRight(NotificationEntity::getType, "group_"));
            default -> query.eq(NotificationEntity::getType, type);
        }
    }

    private List<String> getDisabledTypes(Long userId) {
        return jdbc.queryForList(
                "SELECT notification_type FROM notification_preference WHERE user_id=? AND enabled=0",
                String.class, userId);
    }
}
