package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.FollowEntity;
import com.blog.dal.entity.NotificationEntity;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.FollowMapper;
import com.blog.dal.mapper.NotificationMapper;
import com.blog.dal.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.HashSet;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class FollowService {

    private final FollowMapper followMapper;
    private final UserMapper userMapper;
    private final NotificationMapper notificationMapper;

    /**
     * 关注用户
     */
    @Transactional(rollbackFor = Exception.class)
    public void follow(Long followerId, Long followeeId) {
        if (followerId == null || followeeId == null) {
            throw new IllegalArgumentException("用户未登录");
        }
        if (followerId.equals(followeeId)) {
            throw new IllegalArgumentException("不能关注自己");
        }
        // 检查是否已关注
        Long count = followMapper.selectCount(new LambdaQueryWrapper<FollowEntity>()
                .eq(FollowEntity::getFollowerId, followerId)
                .eq(FollowEntity::getFolloweeId, followeeId));
        if (count > 0) {
            return; // 已经关注
        }
        FollowEntity follow = new FollowEntity();
        follow.setFollowerId(followerId);
        follow.setFolloweeId(followeeId);
        followMapper.insert(follow);

        // 创建通知
        UserEntity follower = userMapper.selectById(followerId);
        String username = follower.getNickname() != null ? follower.getNickname() : follower.getUsername();
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(followeeId);
        notification.setType("follow");
        notification.setContent("用户" + username + "关注了你");
        notification.setRelatedId(followerId);
        notification.setActorUserId(followerId);
        notification.setIsRead(false);
        notificationMapper.insert(notification);
    }

    /**
     * 取消关注
     */
    @Transactional(rollbackFor = Exception.class)
    public void unfollow(Long followerId, Long followeeId) {
        followMapper.delete(new LambdaQueryWrapper<FollowEntity>()
                .eq(FollowEntity::getFollowerId, followerId)
                .eq(FollowEntity::getFolloweeId, followeeId));
    }

    /**
     * 是否已关注
     */
    public boolean isFollowing(Long followerId, Long followeeId) {
        if (followerId == null || followeeId == null) return false;
        return followMapper.selectCount(new LambdaQueryWrapper<FollowEntity>()
                .eq(FollowEntity::getFollowerId, followerId)
                .eq(FollowEntity::getFolloweeId, followeeId)) > 0;
    }

    public boolean isMutual(Long firstUserId, Long secondUserId) {
        return isFollowing(firstUserId, secondUserId) && isFollowing(secondUserId, firstUserId);
    }

    public Map<Long, boolean[]> getRelations(Long currentUserId, List<Long> targetUserIds) {
        Map<Long, boolean[]> result = new HashMap<>();
        if (targetUserIds == null) return result;
        targetUserIds.forEach(id -> result.put(id, new boolean[]{false, false}));
        if (currentUserId == null || targetUserIds.isEmpty()) return result;
        Set<Long> targets = new HashSet<>(targetUserIds);
        List<FollowEntity> relations = followMapper.selectList(new LambdaQueryWrapper<FollowEntity>()
                .and(w -> w.eq(FollowEntity::getFollowerId, currentUserId)
                                .in(FollowEntity::getFolloweeId, targets)
                        .or(n -> n.in(FollowEntity::getFollowerId, targets)
                                .eq(FollowEntity::getFolloweeId, currentUserId))));
        for (FollowEntity relation : relations) {
            if (currentUserId.equals(relation.getFollowerId())) {
                boolean[] flags = result.get(relation.getFolloweeId());
                if (flags != null) flags[0] = true;
            } else if (currentUserId.equals(relation.getFolloweeId())) {
                boolean[] flags = result.get(relation.getFollowerId());
                if (flags != null) flags[1] = true;
            }
        }
        return result;
    }

    /**
     * 获取粉丝列表（关注我的人）
     */
    public Map<String, Object> getFollowers(Long userId, int page, int size) {
        Page<FollowEntity> followPage = followMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<FollowEntity>()
                        .eq(FollowEntity::getFolloweeId, userId)
                        .orderByDesc(FollowEntity::getCreatedAt));
        List<FollowEntity> follows = followPage.getRecords();
        if (follows.isEmpty()) return pageResult(List.of(), followPage);

        List<Long> userIds = follows.stream()
                .map(FollowEntity::getFollowerId)
                .collect(Collectors.toList());
        List<UserEntity> users = userMapper.selectBatchIds(userIds);
        Map<Long, UserEntity> userMap = users.stream()
                .collect(Collectors.toMap(UserEntity::getId, u -> u));

        List<Map<String, Object>> result = new ArrayList<>();
        for (FollowEntity f : follows) {
            UserEntity user = userMap.get(f.getFollowerId());
            if (user == null) continue;
            Map<String, Object> m = new HashMap<>();
            m.put("id", user.getId());
            m.put("username", user.getUsername());
            m.put("nickname", user.getNickname());
            m.put("avatar", user.getAvatar());
            m.put("bio", user.getBio());
            m.put("followedAt", f.getCreatedAt());
            result.add(m);
        }
        return pageResult(result, followPage);
    }

    /**
     * 获取关注列表（我关注的人）
     */
    public Map<String, Object> getFollowing(Long userId, int page, int size) {
        Page<FollowEntity> followPage = followMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<FollowEntity>()
                        .eq(FollowEntity::getFollowerId, userId)
                        .orderByDesc(FollowEntity::getCreatedAt));
        List<FollowEntity> follows = followPage.getRecords();
        if (follows.isEmpty()) return pageResult(List.of(), followPage);

        List<Long> userIds = follows.stream()
                .map(FollowEntity::getFolloweeId)
                .collect(Collectors.toList());
        List<UserEntity> users = userMapper.selectBatchIds(userIds);
        Map<Long, UserEntity> userMap = users.stream()
                .collect(Collectors.toMap(UserEntity::getId, u -> u));

        List<Map<String, Object>> result = new ArrayList<>();
        for (FollowEntity f : follows) {
            UserEntity user = userMap.get(f.getFolloweeId());
            if (user == null) continue;
            Map<String, Object> m = new HashMap<>();
            m.put("id", user.getId());
            m.put("username", user.getUsername());
            m.put("nickname", user.getNickname());
            m.put("avatar", user.getAvatar());
            m.put("bio", user.getBio());
            m.put("followedAt", f.getCreatedAt());
            result.add(m);
        }
        return pageResult(result, followPage);
    }

    private Map<String, Object> pageResult(List<Map<String, Object>> records, Page<?> page) {
        Map<String, Object> result = new HashMap<>();
        result.put("records", records);
        result.put("total", page.getTotal());
        result.put("pages", page.getPages());
        return result;
    }

    /**
     * 粉丝数量
     */
    public long getFollowerCount(Long userId) {
        return followMapper.selectCount(new LambdaQueryWrapper<FollowEntity>()
                .eq(FollowEntity::getFolloweeId, userId));
    }

    /**
     * 关注数量
     */
    public long getFollowingCount(Long userId) {
        return followMapper.selectCount(new LambdaQueryWrapper<FollowEntity>()
                .eq(FollowEntity::getFollowerId, userId));
    }

    /**
     * 获取所有关注关系（管理员用）
     */
    public Map<String, Object> getAllFollows(int page, int size, Long userId, String direction) {
        LambdaQueryWrapper<FollowEntity> query = new LambdaQueryWrapper<FollowEntity>();
        if (userId != null) {
            if ("followers".equals(direction)) query.eq(FollowEntity::getFolloweeId, userId);
            else if ("following".equals(direction)) query.eq(FollowEntity::getFollowerId, userId);
            else query.and(w -> w.eq(FollowEntity::getFollowerId, userId).or().eq(FollowEntity::getFolloweeId, userId));
        }
        query.orderByDesc(FollowEntity::getCreatedAt);
        Page<FollowEntity> followPage = followMapper.selectPage(new Page<>(page, size), query);
        List<FollowEntity> follows = followPage.getRecords();
        if (follows.isEmpty()) return pageResult(List.of(), followPage);

        List<Long> userIds = new ArrayList<>();
        for (FollowEntity f : follows) {
            userIds.add(f.getFollowerId());
            userIds.add(f.getFolloweeId());
        }
        List<UserEntity> users = userMapper.selectBatchIds(userIds.stream().distinct().collect(Collectors.toList()));
        Map<Long, UserEntity> userMap = users.stream()
                .collect(Collectors.toMap(UserEntity::getId, u -> u));

        List<Map<String, Object>> result = new ArrayList<>();
        for (FollowEntity f : follows) {
            Map<String, Object> m = new HashMap<>();
            m.put("id", f.getId());
            UserEntity follower = userMap.get(f.getFollowerId());
            UserEntity followee = userMap.get(f.getFolloweeId());
            m.put("followerId", f.getFollowerId());
            m.put("followerName", follower != null ? (follower.getNickname() != null ? follower.getNickname() : follower.getUsername()) : null);
            m.put("followeeId", f.getFolloweeId());
            m.put("followeeName", followee != null ? (followee.getNickname() != null ? followee.getNickname() : followee.getUsername()) : null);
            m.put("createdAt", f.getCreatedAt());
            result.add(m);
        }
        return pageResult(result, followPage);
    }

    /**
     * 删除关注关系（管理员用）
     */
    @Transactional(rollbackFor = Exception.class)
    public void deleteFollow(Long id) {
        followMapper.deleteById(id);
    }
}
