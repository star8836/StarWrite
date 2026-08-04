package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.MessageEntity;
import com.blog.dal.entity.ConversationPreferenceEntity;
import com.blog.dal.entity.GroupEntity;
import com.blog.dal.entity.GroupInvitationEntity;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.entity.UserRemarkEntity;
import com.blog.dal.mapper.ConversationPreferenceMapper;
import com.blog.dal.mapper.GroupInvitationMapper;
import com.blog.dal.mapper.GroupMapper;
import com.blog.dal.mapper.MessageMapper;
import com.blog.dal.mapper.UserMapper;
import com.blog.dal.mapper.UserRemarkMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class MessageService {
    private final MessageMapper messageMapper;
    private final UserMapper userMapper;
    private final FollowService followService;
    private final ConversationPreferenceMapper preferenceMapper;
    private final UserRemarkMapper userRemarkMapper;
    private final UserContentModerationService contentModerationService;
    private final GroupInvitationMapper groupInvitationMapper;
    private final GroupMapper groupMapper;
    private final JdbcTemplate jdbc;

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
        ConversationPreferenceEntity preference = findPreference(currentUserId, otherUserId);
        result.put("blocked", preference != null && Boolean.TRUE.equals(preference.getIsBlocked()));
        result.put("blockedByOther", isBlocked(otherUserId, currentUserId));
        if (other != null) {
            result.put("userId", other.getId());
            result.put("username", other.getUsername());
            result.put("originalName", other.getNickname() != null ? other.getNickname() : other.getUsername());
            result.put("nickname", remarkOrName(currentUserId, other));
            result.put("avatar", other.getAvatar());
        }
        return result;
    }

    /** 按最新消息向前翻页，返回时恢复为时间升序，适合聊天窗口向上加载。 */
    public Map<String, Object> conversationPage(Long currentUserId, Long otherUserId, int page, int size) {
        ConversationPreferenceEntity preference = findPreference(currentUserId, otherUserId);
        LambdaQueryWrapper<MessageEntity> query = new LambdaQueryWrapper<MessageEntity>()
                .and(group -> group
                        .and(w -> w.eq(MessageEntity::getSenderId, currentUserId).eq(MessageEntity::getReceiverId, otherUserId))
                        .or(w -> w.eq(MessageEntity::getSenderId, otherUserId).eq(MessageEntity::getReceiverId, currentUserId)))
                .gt(preference != null && preference.getClearedAt() != null, MessageEntity::getCreatedAt,
                        preference == null ? null : preference.getClearedAt())
                .orderByDesc(MessageEntity::getCreatedAt);
        Page<MessageEntity> result = messageMapper.selectPage(new Page<>(page, size), query);
        List<MessageEntity> selected = new java.util.ArrayList<>(result.getRecords());
        java.util.Collections.reverse(selected);
        selected.stream().filter(m -> otherUserId.equals(m.getSenderId()) && !Boolean.TRUE.equals(m.getIsRead())).forEach(m -> {
            m.setIsRead(true);
            messageMapper.updateById(m);
        });
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("records", decorateMessages(selected));
        payload.put("total", result.getTotal());
        payload.put("pages", result.getPages());
        return payload;
    }

    private List<Map<String, Object>> decorateMessages(List<MessageEntity> messages) {
        Set<Long> invitationIds = messages.stream()
                .filter(message -> "group_invite".equals(message.getMessageType()))
                .map(MessageEntity::getRelatedId)
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet());
        List<GroupInvitationEntity> invitations = invitationIds.isEmpty()
                ? List.of() : groupInvitationMapper.selectBatchIds(invitationIds);
        Map<Long, String> invitationStatuses = invitations.stream()
                .collect(Collectors.toMap(GroupInvitationEntity::getId, GroupInvitationEntity::getStatus));
        Set<Long> pendingGroupIds = invitations.stream()
                .filter(invitation -> "pending".equals(invitation.getStatus()))
                .map(GroupInvitationEntity::getGroupId)
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, GroupEntity> pendingGroups = pendingGroupIds.isEmpty() ? Map.of()
                : groupMapper.selectBatchIds(pendingGroupIds).stream()
                .collect(Collectors.toMap(GroupEntity::getId, group -> group));
        invitations.stream().filter(invitation -> "pending".equals(invitation.getStatus())).forEach(invitation -> {
            GroupEntity group = pendingGroups.get(invitation.getGroupId());
            if (group == null || "dissolved".equals(group.getStatus())) {
                invitationStatuses.put(invitation.getId(), "cancelled");
            }
        });
        return messages.stream().map(message -> {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", message.getId());
            item.put("senderId", message.getSenderId());
            item.put("receiverId", message.getReceiverId());
            item.put("content", message.getContent());
            item.put("messageType", message.getMessageType());
            item.put("relatedId", message.getRelatedId());
            if ("group_invite".equals(message.getMessageType())) {
                item.put("invitationStatus",
                        invitationStatuses.getOrDefault(message.getRelatedId(), "cancelled"));
                item.put("invitationHandled",
                        !"pending".equals(invitationStatuses.get(message.getRelatedId())));
            }
            item.put("mutualAtSend", message.getMutualAtSend());
            item.put("isRead", message.getIsRead());
            item.put("createdAt", message.getCreatedAt());
            return item;
        }).collect(Collectors.toList());
    }

    public long unreadCount(Long currentUserId) {
        return messageMapper.selectCount(new LambdaQueryWrapper<MessageEntity>()
                .eq(MessageEntity::getReceiverId, currentUserId)
                .eq(MessageEntity::getIsRead, false));
    }

    /**
     * Database-paged conversation aggregation. Only one latest row per peer is
     * materialized; unread counts are calculated by a window function.
     */
    public Map<String, Object> conversationList(Long currentUserId, int page, int size, String keyword) {
        String value = keyword == null ? "" : keyword.trim();
        String pattern = "%" + value + "%";
        String visibleCte = """
                WITH visible AS (
                  SELECT m.*,
                         IF(m.sender_id=?,m.receiver_id,m.sender_id) AS other_id,
                         ROW_NUMBER() OVER (
                           PARTITION BY IF(m.sender_id=?,m.receiver_id,m.sender_id)
                           ORDER BY m.created_at DESC,m.id DESC
                         ) AS rn,
                         SUM(CASE WHEN m.receiver_id=? AND m.is_read=0 THEN 1 ELSE 0 END) OVER (
                           PARTITION BY IF(m.sender_id=?,m.receiver_id,m.sender_id)
                         ) AS unread_count
                    FROM user_message m
               LEFT JOIN conversation_preference cp
                      ON cp.user_id=?
                     AND cp.other_user_id=IF(m.sender_id=?,m.receiver_id,m.sender_id)
                   WHERE (m.sender_id=? OR m.receiver_id=?)
                     AND (cp.cleared_at IS NULL OR m.created_at>cp.cleared_at)
                     AND COALESCE(cp.is_hidden,0)=0
                )
                """;
        String filter = """
                 WHERE v.rn=1
                   AND (?='' OR u.username LIKE ? OR u.nickname LIKE ?
                        OR r.remark LIKE ? OR v.content LIKE ?)
                """;
        Object[] common = { currentUserId, currentUserId, currentUserId, currentUserId,
                currentUserId, currentUserId, currentUserId, currentUserId };
        Object[] filterArgs = { value, pattern, pattern, pattern, pattern };
        Long total = jdbc.queryForObject(visibleCte + """
                SELECT COUNT(*) FROM visible v
                JOIN user u ON u.id=v.other_id
                LEFT JOIN user_remark r ON r.owner_id=? AND r.target_user_id=v.other_id
                """ + filter, Long.class, appendBeforeFilter(common, currentUserId, filterArgs));

        List<Map<String, Object>> records = jdbc.queryForList(visibleCte + """
                SELECT v.other_id AS userId,u.username,
                       COALESCE(NULLIF(r.remark,''),NULLIF(u.nickname,''),u.username) AS nickname,
                       COALESCE(NULLIF(u.nickname,''),u.username) AS originalName,
                       u.avatar,v.content AS lastMessage,v.created_at AS lastMessageAt,
                       (v.sender_id=?) AS lastMessageMine,
                       CASE WHEN COALESCE(cp.is_muted,0)=1 THEN 0 ELSE v.unread_count END AS unreadCount,
                       COALESCE(cp.is_muted,0) AS muted,COALESCE(cp.is_pinned,0) AS pinned,
                       COALESCE(cp.is_blocked,0) AS blocked,
                       (EXISTS(SELECT 1 FROM user_follow f1 WHERE f1.follower_id=? AND f1.followee_id=v.other_id)
                        AND EXISTS(SELECT 1 FROM user_follow f2 WHERE f2.follower_id=v.other_id AND f2.followee_id=?)) AS mutual
                  FROM visible v
                  JOIN user u ON u.id=v.other_id
             LEFT JOIN user_remark r ON r.owner_id=? AND r.target_user_id=v.other_id
             LEFT JOIN conversation_preference cp ON cp.user_id=? AND cp.other_user_id=v.other_id
                """ + filter + """
              ORDER BY COALESCE(cp.is_pinned,0) DESC,v.created_at DESC
                 LIMIT ? OFFSET ?
                """, append(common,
                currentUserId, currentUserId, currentUserId, currentUserId, currentUserId,
                value, pattern, pattern, pattern, pattern,
                size, (page - 1) * size));
        long count = total == null ? 0 : total;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("records", records);
        result.put("total", count);
        result.put("pages", count == 0 ? 0 : (count + size - 1) / size);
        return result;
    }

    public Map<String, Object> searchConversation(Long currentUserId, Long otherUserId,
                                                   String keyword, int page, int size) {
        String value = keyword == null ? "" : keyword.trim();
        if (value.isEmpty()) throw new IllegalArgumentException("请输入消息关键词");
        ConversationPreferenceEntity preference = findPreference(currentUserId, otherUserId);
        LambdaQueryWrapper<MessageEntity> query = new LambdaQueryWrapper<MessageEntity>()
                .and(group -> group
                        .and(w -> w.eq(MessageEntity::getSenderId, currentUserId).eq(MessageEntity::getReceiverId, otherUserId))
                        .or(w -> w.eq(MessageEntity::getSenderId, otherUserId).eq(MessageEntity::getReceiverId, currentUserId)))
                .gt(preference != null && preference.getClearedAt() != null, MessageEntity::getCreatedAt,
                        preference == null ? null : preference.getClearedAt())
                .like(MessageEntity::getContent, value)
                .orderByDesc(MessageEntity::getCreatedAt);
        Page<MessageEntity> result = messageMapper.selectPage(new Page<>(page, size), query);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("records", result.getRecords());
        payload.put("total", result.getTotal());
        payload.put("pages", result.getPages());
        return payload;
    }

    private Object[] append(Object[] first, Object... rest) {
        Object[] result = java.util.Arrays.copyOf(first, first.length + rest.length);
        System.arraycopy(rest, 0, result, first.length, rest.length);
        return result;
    }

    private Object[] appendBeforeFilter(Object[] common, Object joinArg, Object[] filterArgs) {
        return append(common, joinArg,
                filterArgs[0], filterArgs[1], filterArgs[2], filterArgs[3], filterArgs[4]);
    }

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> updatePreference(Long currentUserId, Long otherUserId, Map<String, Object> changes) {
        if (currentUserId == null) throw new IllegalArgumentException("请先登录");
        if (otherUserId == null || currentUserId.equals(otherUserId)) throw new IllegalArgumentException("不能操作自己");
        if (userMapper.selectById(otherUserId) == null) throw new IllegalArgumentException("用户不存在");
        ConversationPreferenceEntity preference = getOrCreatePreference(currentUserId, otherUserId);
        if (changes.containsKey("muted")) preference.setIsMuted(Boolean.TRUE.equals(changes.get("muted")));
        if (changes.containsKey("pinned")) preference.setIsPinned(Boolean.TRUE.equals(changes.get("pinned")));
        if (changes.containsKey("hidden")) preference.setIsHidden(Boolean.TRUE.equals(changes.get("hidden")));
        if (changes.containsKey("blocked")) preference.setIsBlocked(Boolean.TRUE.equals(changes.get("blocked")));
        preferenceMapper.updateById(preference);
        return preferencePayload(preference);
    }

    @Transactional(rollbackFor = Exception.class)
    public void clearConversation(Long currentUserId, Long otherUserId) {
        ConversationPreferenceEntity preference = getOrCreatePreference(currentUserId, otherUserId);
        preference.setClearedAt(LocalDateTime.now());
        preference.setIsHidden(true);
        preferenceMapper.updateById(preference);
    }

    public Map<String, Object> blockedUsers(Long currentUserId, int page, int size) {
        Page<ConversationPreferenceEntity> blockedPage = preferenceMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<ConversationPreferenceEntity>()
                        .eq(ConversationPreferenceEntity::getUserId, currentUserId)
                        .eq(ConversationPreferenceEntity::getIsBlocked, true)
                        .orderByDesc(ConversationPreferenceEntity::getUpdatedAt));
        List<ConversationPreferenceEntity> blocked = blockedPage.getRecords();
        Map<String, Object> result = new HashMap<>();
        result.put("total", blockedPage.getTotal());
        result.put("pages", blockedPage.getPages());
        if (blocked.isEmpty()) { result.put("records", List.of()); return result; }
        Map<Long, UserEntity> users = userMapper.selectBatchIds(blocked.stream().map(ConversationPreferenceEntity::getOtherUserId).collect(Collectors.toList()))
                .stream().collect(Collectors.toMap(UserEntity::getId, value -> value));
        result.put("records", blocked.stream().map(preference -> {
            UserEntity user = users.get(preference.getOtherUserId());
            Map<String, Object> item = preferencePayload(preference);
            item.put("username", user == null ? "" : user.getUsername());
            item.put("nickname", user == null ? null : user.getNickname());
            item.put("avatar", user == null ? null : user.getAvatar());
            return item;
        }).collect(Collectors.toList()));
        return result;
    }

    @Transactional(rollbackFor = Exception.class)
    public MessageEntity send(Long senderId, Long receiverId, String content) {
        if (senderId == null) throw new IllegalArgumentException("请先登录");
        if (receiverId == null || senderId.equals(receiverId)) throw new IllegalArgumentException("不能给自己发送消息");
        UserEntity receiver = userMapper.selectById(receiverId);
        if (receiver == null) throw new IllegalArgumentException("用户不存在");
        if (isBlocked(senderId, receiverId)) throw new IllegalArgumentException("您已拉黑对方，请先解除拉黑");
        if (isBlocked(receiverId, senderId)) throw new IllegalArgumentException("消息无法发送");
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
        contentModerationService.requireAllowed(UserContentModerationService.Scene.PRIVATE_MESSAGE, value);
        MessageEntity message = new MessageEntity();
        message.setSenderId(senderId);
        message.setReceiverId(receiverId);
        message.setContent(value);
        message.setMessageType("text");
        message.setMutualAtSend(followService.isMutual(senderId, receiverId));
        message.setIsRead(false);
        messageMapper.insert(message);
        unhideConversation(senderId, receiverId);
        unhideConversation(receiverId, senderId);
        return message;
    }

    private ConversationPreferenceEntity findPreference(Long userId, Long otherUserId) {
        if (userId == null || otherUserId == null) return null;
        return preferenceMapper.selectOne(new LambdaQueryWrapper<ConversationPreferenceEntity>()
                .eq(ConversationPreferenceEntity::getUserId, userId)
                .eq(ConversationPreferenceEntity::getOtherUserId, otherUserId));
    }

    private ConversationPreferenceEntity getOrCreatePreference(Long userId, Long otherUserId) {
        ConversationPreferenceEntity existing = findPreference(userId, otherUserId);
        if (existing != null) return existing;
        ConversationPreferenceEntity created = new ConversationPreferenceEntity();
        created.setUserId(userId);
        created.setOtherUserId(otherUserId);
        created.setIsMuted(false);
        created.setIsPinned(false);
        created.setIsHidden(false);
        created.setIsBlocked(false);
        preferenceMapper.insert(created);
        return created;
    }

    private boolean isBlocked(Long ownerId, Long otherUserId) {
        ConversationPreferenceEntity preference = findPreference(ownerId, otherUserId);
        return preference != null && Boolean.TRUE.equals(preference.getIsBlocked());
    }

    private void unhideConversation(Long ownerId, Long otherUserId) {
        ConversationPreferenceEntity preference = findPreference(ownerId, otherUserId);
        if (preference != null && Boolean.TRUE.equals(preference.getIsHidden())) {
            preference.setIsHidden(false);
            preferenceMapper.updateById(preference);
        }
    }

    private Map<String, Object> preferencePayload(ConversationPreferenceEntity preference) {
        Map<String, Object> result = new HashMap<>();
        result.put("userId", preference.getOtherUserId());
        result.put("muted", Boolean.TRUE.equals(preference.getIsMuted()));
        result.put("pinned", Boolean.TRUE.equals(preference.getIsPinned()));
        result.put("hidden", Boolean.TRUE.equals(preference.getIsHidden()));
        result.put("blocked", Boolean.TRUE.equals(preference.getIsBlocked()));
        result.put("clearedAt", preference.getClearedAt());
        return result;
    }

    private String remarkOrName(Long ownerId, UserEntity user) {
        UserRemarkEntity remark = userRemarkMapper.selectOne(new LambdaQueryWrapper<UserRemarkEntity>()
                .eq(UserRemarkEntity::getOwnerId, ownerId)
                .eq(UserRemarkEntity::getTargetUserId, user.getId()));
        if (remark != null && remark.getRemark() != null && !remark.getRemark().isBlank()) return remark.getRemark();
        return user.getNickname() != null && !user.getNickname().isBlank() ? user.getNickname() : user.getUsername();
    }
}
