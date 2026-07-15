package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.dal.entity.MessageEntity;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.MessageMapper;
import com.blog.dal.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class MessageService {
    private final MessageMapper messageMapper;
    private final UserMapper userMapper;
    private final FollowService followService;

    public Map<String, Object> relationship(Long currentUserId, Long otherUserId) {
        boolean following = followService.isFollowing(currentUserId, otherUserId);
        boolean followedBy = followService.isFollowing(otherUserId, currentUserId);
        long sentCount = messageMapper.selectCount(new LambdaQueryWrapper<MessageEntity>()
                .eq(MessageEntity::getSenderId, currentUserId)
                .eq(MessageEntity::getReceiverId, otherUserId));
        UserEntity other = userMapper.selectById(otherUserId);
        Map<String, Object> result = new HashMap<>();
        result.put("following", following);
        result.put("followedBy", followedBy);
        result.put("mutual", following && followedBy);
        result.put("sentCount", sentCount);
        result.put("remainingMessages", followedBy ? null : Math.max(0, 3 - sentCount));
        result.put("canSend", followedBy || (following && sentCount < 3));
        if (other != null) {
            result.put("userId", other.getId());
            result.put("username", other.getUsername());
            result.put("nickname", other.getNickname());
            result.put("avatar", other.getAvatar());
        }
        return result;
    }

    public List<Map<String, Object>> conversation(Long currentUserId, Long otherUserId) {
        List<MessageEntity> messages = messageMapper.selectList(new LambdaQueryWrapper<MessageEntity>()
                .and(w -> w.eq(MessageEntity::getSenderId, currentUserId).eq(MessageEntity::getReceiverId, otherUserId))
                .or(w -> w.eq(MessageEntity::getSenderId, otherUserId).eq(MessageEntity::getReceiverId, currentUserId))
                .orderByAsc(MessageEntity::getCreatedAt));
        messages.stream().filter(m -> otherUserId.equals(m.getSenderId()) && !Boolean.TRUE.equals(m.getIsRead())).forEach(m -> {
            m.setIsRead(true);
            messageMapper.updateById(m);
        });
        return messages.stream().map(m -> {
            Map<String, Object> item = new HashMap<>();
            item.put("id", m.getId());
            item.put("senderId", m.getSenderId());
            item.put("receiverId", m.getReceiverId());
            item.put("content", m.getContent());
            item.put("mutualAtSend", m.getMutualAtSend());
            item.put("isRead", m.getIsRead());
            item.put("createdAt", m.getCreatedAt());
            return item;
        }).collect(Collectors.toList());
    }

    /** 展示与当前用户有过消息往来的会话，按最后消息时间倒序。 */
    public List<Map<String, Object>> conversationList(Long currentUserId) {
        List<MessageEntity> all = messageMapper.selectList(new LambdaQueryWrapper<MessageEntity>()
                .and(w -> w.eq(MessageEntity::getSenderId, currentUserId)
                        .or().eq(MessageEntity::getReceiverId, currentUserId))
                .orderByDesc(MessageEntity::getCreatedAt));
        Set<Long> contactedIds = all.stream()
                .map(message -> currentUserId.equals(message.getSenderId()) ? message.getReceiverId() : message.getSenderId())
                .collect(Collectors.toCollection(HashSet::new));
        Map<Long, MessageEntity> latestByUser = new LinkedHashMap<>();
        for (MessageEntity message : all) {
            Long otherId = currentUserId.equals(message.getSenderId()) ? message.getReceiverId() : message.getSenderId();
            latestByUser.putIfAbsent(otherId, message);
        }
        Map<Long, Long> unreadByUser = all.stream()
                .filter(message -> currentUserId.equals(message.getReceiverId()) && !Boolean.TRUE.equals(message.getIsRead()))
                .collect(Collectors.groupingBy(MessageEntity::getSenderId, Collectors.counting()));
        List<UserEntity> users = contactedIds.isEmpty() ? List.of() : userMapper.selectBatchIds(contactedIds);
        Map<Long, UserEntity> userById = users.stream().collect(Collectors.toMap(UserEntity::getId, user -> user));
        return latestByUser.entrySet().stream().map(entry -> {
            Long otherId = entry.getKey();
            MessageEntity latest = entry.getValue();
            UserEntity other = userById.get(otherId);
            Map<String, Object> item = new HashMap<>();
            item.put("userId", otherId);
            item.put("username", other == null ? "" : other.getUsername());
            item.put("nickname", other == null ? null : other.getNickname());
            item.put("avatar", other == null ? null : other.getAvatar());
            item.put("lastMessage", latest.getContent());
            item.put("lastMessageAt", latest.getCreatedAt());
            item.put("lastMessageMine", currentUserId.equals(latest.getSenderId()));
            item.put("unreadCount", unreadByUser.getOrDefault(otherId, 0L));
            item.put("mutual", followService.isMutual(currentUserId, otherId));
            return item;
        }).collect(Collectors.toList());
    }

    @Transactional(rollbackFor = Exception.class)
    public MessageEntity send(Long senderId, Long receiverId, String content) {
        if (senderId == null) throw new IllegalArgumentException("请先登录");
        if (receiverId == null || senderId.equals(receiverId)) throw new IllegalArgumentException("不能给自己发送消息");
        UserEntity receiver = userMapper.selectById(receiverId);
        if (receiver == null) throw new IllegalArgumentException("用户不存在");
        boolean followedBy = followService.isFollowing(receiverId, senderId);
        if (!followedBy && !followService.isFollowing(senderId, receiverId)) {
            throw new IllegalArgumentException("请先关注对方后再发送消息");
        }
        if (!followedBy) {
            long sentCount = messageMapper.selectCount(new LambdaQueryWrapper<MessageEntity>()
                    .eq(MessageEntity::getSenderId, senderId)
                    .eq(MessageEntity::getReceiverId, receiverId));
            if (sentCount >= 3) {
                throw new IllegalArgumentException("对方未关注您前，您只能发送三条消息");
            }
        }
        String value = content == null ? "" : content.trim();
        if (value.isEmpty()) throw new IllegalArgumentException("消息不能为空");
        if (value.length() > 2000) throw new IllegalArgumentException("消息不能超过2000字");
        MessageEntity message = new MessageEntity();
        message.setSenderId(senderId);
        message.setReceiverId(receiverId);
        message.setContent(value);
        message.setMutualAtSend(followService.isMutual(senderId, receiverId));
        message.setIsRead(false);
        messageMapper.insert(message);
        return message;
    }
}
