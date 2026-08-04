package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.exception.BlogException;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class GroupService {
    private final GroupMapper groupMapper;
    private final GroupMemberMapper memberMapper;
    private final GroupInvitationMapper invitationMapper;
    private final ArticleGroupMapper articleGroupMapper;
    private final ArticleMapper articleMapper;
    private final UserMapper userMapper;
    private final UserRemarkMapper userRemarkMapper;
    private final GroupRemarkMapper groupRemarkMapper;
    private final MessageMapper messageMapper;
    private final NotificationMapper notificationMapper;
    private final ArticleService articleService;
    private final FollowService followService;
    private final JdbcTemplate jdbc;

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> create(Long ownerId, String name, String coverImage, List<Long> inviteeIds) {
        String groupName = normalizeName(name);
        List<Long> invitees = inviteeIds == null ? List.of() : inviteeIds.stream()
                .filter(Objects::nonNull).filter(id -> !id.equals(ownerId)).distinct().limit(100).toList();
        if (invitees.size() < 2) throw BlogException.badRequest("组群申请至少需要邀请 2 位双向关注好友");
        if (userMapper.selectBatchIds(invitees).size() != invitees.size()) throw BlogException.badRequest("邀请名单中存在无效用户");
        if (invitees.stream().anyMatch(inviteeId -> !followService.isMutual(ownerId, inviteeId))) {
            throw BlogException.badRequest("只能邀请与您双向关注的好友");
        }

        GroupEntity group = new GroupEntity();
        group.setName(groupName);
        group.setCoverImage(normalizeCover(coverImage));
        group.setOwnerId(ownerId);
        group.setStatus("forming");
        groupMapper.insert(group);
        addMember(group.getId(), ownerId, "owner");

        UserEntity owner = userMapper.selectById(ownerId);
        String ownerName = displayName(owner);
        for (Long inviteeId : invitees) {
            GroupInvitationEntity invitation = new GroupInvitationEntity();
            invitation.setGroupId(group.getId());
            invitation.setInviterId(ownerId);
            invitation.setInviteeId(inviteeId);
            invitation.setStatus("pending");
            invitation.setCreatedAt(LocalDateTime.now());
            invitationMapper.insert(invitation);

            MessageEntity message = new MessageEntity();
            message.setSenderId(ownerId);
            message.setReceiverId(inviteeId);
            message.setContent(ownerName + " 邀请你加入群组「" + groupName + "」");
            message.setMessageType("group_invite");
            message.setRelatedId(invitation.getId());
            message.setMutualAtSend(false);
            message.setIsRead(false);
            messageMapper.insert(message);
        }
        return detail(group.getId(), ownerId, false);
    }

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> respond(Long userId, Long invitationId, boolean accept) {
        GroupInvitationEntity invitation = invitationMapper.selectById(invitationId);
        if (invitation == null || !userId.equals(invitation.getInviteeId())) throw BlogException.notFound("群邀请不存在");
        if (!"pending".equals(invitation.getStatus())) throw BlogException.badRequest("该邀请已处理");
        GroupEntity group = groupMapper.selectById(invitation.getGroupId());
        if (group == null || "dissolved".equals(group.getStatus())) throw BlogException.badRequest("该群已解散");
        invitation.setStatus(accept ? "accepted" : "rejected");
        invitation.setRespondedAt(LocalDateTime.now());
        invitationMapper.updateById(invitation);
        if (accept) addMember(group.getId(), userId, "member");

        long accepted = invitationMapper.selectCount(new LambdaQueryWrapper<GroupInvitationEntity>()
                .eq(GroupInvitationEntity::getGroupId, group.getId()).eq(GroupInvitationEntity::getStatus, "accepted"));
        boolean activated = "forming".equals(group.getStatus()) && accepted >= 2;
        if (activated) {
            group.setStatus("active");
            groupMapper.updateById(group);
            notifyMembers(group.getId(), "group_formed", "群组「" + group.getName() + "」已组建成功", group.getId());
        } else {
            notifyOne(group.getOwnerId(), "group_invite_response",
                    displayName(userMapper.selectById(userId)) + (accept ? " 已同意" : " 已拒绝") + "加入群组「" + group.getName() + "」",
                    group.getId());
        }
        Map<String, Object> result = new HashMap<>();
        result.put("accepted", accept);
        result.put("activated", activated);
        result.put("group", detail(group.getId(), userId, false));
        return result;
    }

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> invite(Long groupId, Long actorId, List<Long> inviteeIds) {
        GroupEntity group = requireManager(groupId, actorId);
        if (!"active".equals(group.getStatus())) throw BlogException.badRequest("群组尚未正式成立");
        List<Long> invitees = inviteeIds == null ? List.of() : inviteeIds.stream()
                .filter(Objects::nonNull).filter(id -> !id.equals(actorId)).distinct().limit(100).toList();
        if (invitees.isEmpty()) throw BlogException.badRequest("请至少选择一位好友");
        if (userMapper.selectBatchIds(invitees).size() != invitees.size()) throw BlogException.badRequest("邀请名单中存在无效用户");
        UserEntity actor = userMapper.selectById(actorId);
        String actorName = displayName(actor);
        for (Long inviteeId : invitees) {
            if (!followService.isMutual(actorId, inviteeId)) throw BlogException.badRequest("只能邀请与您双向关注的好友");
            if (isMember(groupId, inviteeId)) throw BlogException.badRequest(displayName(userMapper.selectById(inviteeId)) + " 已经是群成员");
            long pending = invitationMapper.selectCount(new LambdaQueryWrapper<GroupInvitationEntity>()
                    .eq(GroupInvitationEntity::getGroupId, groupId)
                    .eq(GroupInvitationEntity::getInviteeId, inviteeId)
                    .eq(GroupInvitationEntity::getStatus, "pending"));
            if (pending > 0) throw BlogException.badRequest(displayName(userMapper.selectById(inviteeId)) + " 已有待处理邀请");

            GroupInvitationEntity invitation = new GroupInvitationEntity();
            invitation.setGroupId(groupId);
            invitation.setInviterId(actorId);
            invitation.setInviteeId(inviteeId);
            invitation.setStatus("pending");
            invitation.setCreatedAt(LocalDateTime.now());
            invitationMapper.insert(invitation);

            MessageEntity message = new MessageEntity();
            message.setSenderId(actorId);
            message.setReceiverId(inviteeId);
            message.setContent(actorName + " 邀请你加入群组「" + group.getName() + "」");
            message.setMessageType("group_invite");
            message.setRelatedId(invitation.getId());
            message.setMutualAtSend(false);
            message.setIsRead(false);
            messageMapper.insert(message);
        }
        return detail(groupId, actorId, false);
    }

    public List<Map<String, Object>> myGroups(Long userId) {
        List<GroupMemberEntity> memberships = memberMapper.selectList(new LambdaQueryWrapper<GroupMemberEntity>()
                .eq(GroupMemberEntity::getUserId, userId));
        Set<Long> ids = memberships.stream().map(GroupMemberEntity::getGroupId).collect(Collectors.toSet());
        groupMapper.selectList(new LambdaQueryWrapper<GroupEntity>().eq(GroupEntity::getOwnerId, userId)
                .eq(GroupEntity::getStatus, "forming")).forEach(group -> ids.add(group.getId()));
        if (ids.isEmpty()) return List.of();
        return groupMapper.selectBatchIds(ids).stream()
                .filter(group -> !"dissolved".equals(group.getStatus()))
                .sorted(Comparator.comparing(GroupEntity::getUpdatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(group -> summary(group, userId)).toList();
    }

    public List<Map<String, Object>> pendingInvitations(Long userId) {
        return invitationMapper.selectList(new LambdaQueryWrapper<GroupInvitationEntity>()
                .eq(GroupInvitationEntity::getInviteeId, userId)
                .eq(GroupInvitationEntity::getStatus, "pending")
                .orderByDesc(GroupInvitationEntity::getCreatedAt)).stream().filter(invitation -> {
            GroupEntity group = groupMapper.selectById(invitation.getGroupId());
            return group != null && !"dissolved".equals(group.getStatus());
        }).map(invitation -> {
            GroupEntity group = groupMapper.selectById(invitation.getGroupId());
            UserEntity inviter = userMapper.selectById(invitation.getInviterId());
            Map<String, Object> item = new HashMap<>();
            item.put("id", invitation.getId());
            item.put("groupId", invitation.getGroupId());
            item.put("groupName", group == null ? "已解散群组" : group.getName());
            item.put("inviterId", invitation.getInviterId());
            item.put("inviterName", remarkOrName(userId, inviter));
            item.put("createdAt", invitation.getCreatedAt());
            return item;
        }).toList();
    }

    public long pendingInvitationCount(Long userId) {
        if (userId == null) return 0;
        return invitationMapper.selectCount(new LambdaQueryWrapper<GroupInvitationEntity>()
                .eq(GroupInvitationEntity::getInviteeId, userId)
                .eq(GroupInvitationEntity::getStatus, "pending"));
    }

    public Map<String, Object> detail(Long groupId, Long viewerId, boolean administrator) {
        GroupEntity group = groupMapper.selectById(groupId);
        if (group == null || "dissolved".equals(group.getStatus())) throw BlogException.notFound("群组不存在");
        if (!administrator && !isMember(groupId, viewerId) && !viewerId.equals(group.getOwnerId())) {
            throw BlogException.forbidden("您不是该群成员");
        }
        Map<String, Object> result = summary(group, viewerId);
        List<GroupMemberEntity> members = memberMapper.selectList(new LambdaQueryWrapper<GroupMemberEntity>()
                .eq(GroupMemberEntity::getGroupId, groupId).orderByAsc(GroupMemberEntity::getJoinedAt));
        Map<Long, UserEntity> users = userMapper.selectBatchIds(members.stream().map(GroupMemberEntity::getUserId).toList())
                .stream().collect(Collectors.toMap(UserEntity::getId, user -> user));
        result.put("members", members.stream().map(member -> {
            UserEntity user = users.get(member.getUserId());
            Map<String, Object> item = new HashMap<>();
            item.put("id", member.getUserId());
            item.put("username", user == null ? "" : user.getUsername());
            item.put("originalName", displayName(user));
            item.put("displayName", administrator ? displayName(user) : remarkOrName(viewerId, user));
            item.put("avatar", user == null ? null : user.getAvatar());
            item.put("role", member.getRole());
            item.put("joinedAt", member.getJoinedAt());
            return item;
        }).toList());
        return result;
    }

    public Map<String, Object> articlePage(Long groupId, Long viewerId, boolean administrator, int page, int size) {
        detail(groupId, viewerId, administrator);
        Long total = jdbc.queryForObject("""
                SELECT COUNT(*) FROM article a
                JOIN article_group ag ON ag.article_id=a.id
                WHERE ag.group_id=? AND a.status='published'
                  AND a.moderation_status='approved' AND a.deleted_at IS NULL
                """, Long.class, groupId);
        List<Long> ids = jdbc.queryForList("""
                SELECT a.id FROM article a
                JOIN article_group ag ON ag.article_id=a.id
                WHERE ag.group_id=? AND a.status='published'
                  AND a.moderation_status='approved' AND a.deleted_at IS NULL
                ORDER BY a.current_version_published_at DESC,a.created_at DESC
                LIMIT ? OFFSET ?
                """, Long.class, groupId, size, (page - 1) * size);
        List<ArticleEntity> records;
        if (ids.isEmpty()) {
            records = List.of();
        } else {
            Map<Long, ArticleEntity> byId = articleMapper.selectBatchIds(ids).stream()
                    .collect(Collectors.toMap(ArticleEntity::getId, value -> value));
            records = ids.stream().map(byId::get).filter(Objects::nonNull).toList();
            records = articleService.enrichArticlesWithStatus(records, administrator ? null : viewerId);
        }
        long count = total == null ? 0 : total;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("records", records);
        result.put("total", count);
        result.put("pages", count == 0 ? 0 : (count + size - 1) / size);
        return result;
    }

    @Transactional(rollbackFor = Exception.class)
    public void assignArticle(Long articleId, Long authorId, String scope, List<Long> groupIds) {
        articleGroupMapper.delete(new LambdaQueryWrapper<ArticleGroupEntity>().eq(ArticleGroupEntity::getArticleId, articleId));
        List<Long> ids = groupIds == null ? List.of() : groupIds.stream().filter(Objects::nonNull).distinct().toList();
        if ("group".equals(scope) && ids.isEmpty()) throw BlogException.badRequest("请选择至少一个发布群组");
        for (Long groupId : ids) {
            GroupEntity group = groupMapper.selectById(groupId);
            if (group == null || !"active".equals(group.getStatus()) || !isMember(groupId, authorId)) {
                throw BlogException.forbidden("只能发布到自己已加入且组建成功的群");
            }
            ArticleGroupEntity relation = new ArticleGroupEntity();
            relation.setArticleId(articleId);
            relation.setGroupId(groupId);
            articleGroupMapper.insert(relation);
        }
    }

    public boolean canReadArticle(Long articleId, Long userId) {
        if (userId == null) return false;
        List<Long> groupIds = articleGroupMapper.selectList(new LambdaQueryWrapper<ArticleGroupEntity>()
                .eq(ArticleGroupEntity::getArticleId, articleId)).stream().map(ArticleGroupEntity::getGroupId).toList();
        if (groupIds.isEmpty()) return false;
        return memberMapper.selectCount(new LambdaQueryWrapper<GroupMemberEntity>()
                .eq(GroupMemberEntity::getUserId, userId).in(GroupMemberEntity::getGroupId, groupIds)) > 0;
    }

    public List<Long> articleGroupIds(Long articleId) {
        return articleGroupMapper.selectList(new LambdaQueryWrapper<ArticleGroupEntity>()
                .eq(ArticleGroupEntity::getArticleId, articleId)).stream().map(ArticleGroupEntity::getGroupId).toList();
    }

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> rename(Long groupId, Long actorId, String name) {
        requireManager(groupId, actorId);
        GroupEntity group = groupMapper.selectById(groupId);
        group.setName(normalizeName(name));
        groupMapper.updateById(group);
        notifyMembers(groupId, "group_renamed", "群组已更名为「" + group.getName() + "」", groupId);
        return detail(groupId, actorId, false);
    }

    @Transactional(rollbackFor = Exception.class)
    public Map<String, Object> updateCover(Long groupId, Long actorId, String coverImage) {
        GroupEntity group = requireOwner(groupId, actorId);
        group.setCoverImage(normalizeCover(coverImage));
        groupMapper.updateById(group);
        return detail(groupId, actorId, false);
    }

    @Transactional(rollbackFor = Exception.class)
    public void setRole(Long groupId, Long actorId, Long targetId, boolean admin) {
        GroupEntity group = requireOwner(groupId, actorId);
        if (group.getOwnerId().equals(targetId)) throw BlogException.badRequest("群主权限不能修改");
        GroupMemberEntity member = findMember(groupId, targetId);
        if (member == null) throw BlogException.notFound("群成员不存在");
        member.setRole(admin ? "admin" : "member");
        memberMapper.updateById(member);
        notifyOne(targetId, "group_role", admin ? "您已被设为群管理员" : "您的群管理员权限已被取消", groupId);
    }

    @Transactional(rollbackFor = Exception.class)
    public void kick(Long groupId, Long actorId, Long targetId) {
        GroupEntity group = requireManager(groupId, actorId);
        if (group.getOwnerId().equals(targetId)) throw BlogException.badRequest("不能移出群主");
        GroupMemberEntity actor = findMember(groupId, actorId);
        GroupMemberEntity target = findMember(groupId, targetId);
        if (target == null) throw BlogException.notFound("群成员不存在");
        if (!group.getOwnerId().equals(actorId) && !"member".equals(target.getRole())) throw BlogException.forbidden("普通管理员不能移出其他管理员");
        memberMapper.deleteById(target.getId());
        notifyOne(targetId, "group_kicked", "您已被移出群组「" + group.getName() + "」", groupId);
        dissolveIfTooSmall(group);
    }

    @Transactional(rollbackFor = Exception.class)
    public void leave(Long groupId, Long userId) {
        GroupEntity group = groupMapper.selectById(groupId);
        if (group == null) throw BlogException.notFound("群组不存在");
        if (group.getOwnerId().equals(userId)) throw BlogException.badRequest("群主不能直接退群，请先删除群组");
        GroupMemberEntity member = findMember(groupId, userId);
        if (member == null) throw BlogException.badRequest("您不在该群中");
        memberMapper.deleteById(member.getId());
        dissolveIfTooSmall(group);
    }

    @Transactional(rollbackFor = Exception.class)
    public void delete(Long groupId, Long actorId, boolean administrator) {
        GroupEntity group = groupMapper.selectById(groupId);
        if (group == null) throw BlogException.notFound("群组不存在");
        if (!administrator && !group.getOwnerId().equals(actorId)) throw BlogException.forbidden("只有群主可以删除群组");
        group.setStatus("dissolved");
        groupMapper.updateById(group);
        cancelPendingInvitations(groupId);
        notifyMembers(groupId, "group_deleted", "群组「" + group.getName() + "」已被删除", groupId);
    }

    private void cancelPendingInvitations(Long groupId) {
        List<GroupInvitationEntity> pending = invitationMapper.selectList(
                new LambdaQueryWrapper<GroupInvitationEntity>()
                        .eq(GroupInvitationEntity::getGroupId, groupId)
                        .eq(GroupInvitationEntity::getStatus, "pending"));
        LocalDateTime cancelledAt = LocalDateTime.now();
        for (GroupInvitationEntity invitation : pending) {
            invitation.setStatus("cancelled");
            invitation.setRespondedAt(cancelledAt);
            invitationMapper.updateById(invitation);
            for (MessageEntity message : messageMapper.selectList(new LambdaQueryWrapper<MessageEntity>()
                    .eq(MessageEntity::getMessageType, "group_invite")
                    .eq(MessageEntity::getRelatedId, invitation.getId()))) {
                message.setMessageType("group_invite_cancelled");
                messageMapper.updateById(message);
            }
        }
    }

    public Map<String, Object> adminGroups(Long userId, int page, int size) {
        LambdaQueryWrapper<GroupEntity> query = new LambdaQueryWrapper<GroupEntity>()
                .ne(GroupEntity::getStatus, "dissolved");
        if (userId != null) {
            query.and(w -> w.eq(GroupEntity::getOwnerId, userId)
                    .or().inSql(GroupEntity::getId, "SELECT group_id FROM group_member WHERE user_id=" + userId));
        }
        Page<GroupEntity> result = groupMapper.selectPage(new Page<>(page, size), query.orderByDesc(GroupEntity::getUpdatedAt));
        Map<String, Object> response = new HashMap<>();
        response.put("records", result.getRecords().stream().map(group -> summary(group, null)).toList());
        response.put("total", result.getTotal());
        response.put("pages", result.getPages());
        return response;
    }

    public String getUserRemark(Long ownerId, Long targetId) {
        UserRemarkEntity value = userRemarkMapper.selectOne(new LambdaQueryWrapper<UserRemarkEntity>()
                .eq(UserRemarkEntity::getOwnerId, ownerId).eq(UserRemarkEntity::getTargetUserId, targetId));
        return value == null ? "" : value.getRemark();
    }

    @Transactional(rollbackFor = Exception.class)
    public void setUserRemark(Long ownerId, Long targetId, String value) {
        if (ownerId.equals(targetId)) throw BlogException.badRequest("不能给自己设置备注");
        if (userMapper.selectById(targetId) == null) throw BlogException.notFound("用户不存在");
        UserRemarkEntity existing = userRemarkMapper.selectOne(new LambdaQueryWrapper<UserRemarkEntity>()
                .eq(UserRemarkEntity::getOwnerId, ownerId).eq(UserRemarkEntity::getTargetUserId, targetId));
        String remark = normalizeRemark(value);
        if (remark.isEmpty()) {
            if (existing != null) userRemarkMapper.deleteById(existing.getId());
        } else if (existing == null) {
            UserRemarkEntity created = new UserRemarkEntity();
            created.setOwnerId(ownerId); created.setTargetUserId(targetId); created.setRemark(remark);
            userRemarkMapper.insert(created);
        } else {
            existing.setRemark(remark); userRemarkMapper.updateById(existing);
        }
    }

    @Transactional(rollbackFor = Exception.class)
    public void setGroupRemark(Long ownerId, Long groupId, String value) {
        if (!isMember(groupId, ownerId)) throw BlogException.forbidden("您不是该群成员");
        GroupRemarkEntity existing = groupRemarkMapper.selectOne(new LambdaQueryWrapper<GroupRemarkEntity>()
                .eq(GroupRemarkEntity::getOwnerId, ownerId).eq(GroupRemarkEntity::getGroupId, groupId));
        String remark = normalizeRemark(value);
        if (remark.isEmpty()) {
            if (existing != null) groupRemarkMapper.deleteById(existing.getId());
        } else if (existing == null) {
            GroupRemarkEntity created = new GroupRemarkEntity();
            created.setOwnerId(ownerId); created.setGroupId(groupId); created.setRemark(remark);
            groupRemarkMapper.insert(created);
        } else {
            existing.setRemark(remark); groupRemarkMapper.updateById(existing);
        }
    }

    private Map<String, Object> summary(GroupEntity group, Long viewerId) {
        Map<String, Object> result = new HashMap<>();
        result.put("id", group.getId());
        result.put("name", group.getName());
        result.put("coverImage", group.getCoverImage());
        String remark = viewerId == null ? "" : groupRemark(group.getId(), viewerId);
        result.put("remark", remark);
        result.put("displayName", remark.isBlank() ? group.getName() : remark);
        result.put("ownerId", group.getOwnerId());
        result.put("status", group.getStatus());
        result.put("memberCount", memberMapper.selectCount(new LambdaQueryWrapper<GroupMemberEntity>()
                .eq(GroupMemberEntity::getGroupId, group.getId())));
        result.put("acceptedCount", invitationMapper.selectCount(new LambdaQueryWrapper<GroupInvitationEntity>()
                .eq(GroupInvitationEntity::getGroupId, group.getId()).eq(GroupInvitationEntity::getStatus, "accepted")));
        GroupMemberEntity membership = viewerId == null ? null : findMember(group.getId(), viewerId);
        result.put("myRole", membership == null ? null : membership.getRole());
        result.put("createdAt", group.getCreatedAt());
        return result;
    }

    private String groupRemark(Long groupId, Long ownerId) {
        GroupRemarkEntity remark = groupRemarkMapper.selectOne(new LambdaQueryWrapper<GroupRemarkEntity>()
                .eq(GroupRemarkEntity::getOwnerId, ownerId).eq(GroupRemarkEntity::getGroupId, groupId));
        return remark == null ? "" : remark.getRemark();
    }

    private String remarkOrName(Long viewerId, UserEntity user) {
        if (user == null) return "用户";
        String remark = getUserRemark(viewerId, user.getId());
        return remark.isBlank() ? displayName(user) : remark;
    }

    private void addMember(Long groupId, Long userId, String role) {
        if (findMember(groupId, userId) != null) return;
        GroupMemberEntity member = new GroupMemberEntity();
        member.setGroupId(groupId); member.setUserId(userId); member.setRole(role); member.setJoinedAt(LocalDateTime.now());
        memberMapper.insert(member);
    }

    private GroupMemberEntity findMember(Long groupId, Long userId) {
        if (groupId == null || userId == null) return null;
        return memberMapper.selectOne(new LambdaQueryWrapper<GroupMemberEntity>()
                .eq(GroupMemberEntity::getGroupId, groupId).eq(GroupMemberEntity::getUserId, userId));
    }

    private boolean isMember(Long groupId, Long userId) { return findMember(groupId, userId) != null; }

    private GroupEntity requireOwner(Long groupId, Long actorId) {
        GroupEntity group = groupMapper.selectById(groupId);
        if (group == null) throw BlogException.notFound("群组不存在");
        if (!group.getOwnerId().equals(actorId)) throw BlogException.forbidden("只有群主可以执行此操作");
        return group;
    }

    private GroupEntity requireManager(Long groupId, Long actorId) {
        GroupEntity group = groupMapper.selectById(groupId);
        GroupMemberEntity member = findMember(groupId, actorId);
        if (group == null || member == null || !List.of("owner", "admin").contains(member.getRole())) {
            throw BlogException.forbidden("需要群管理员权限");
        }
        return group;
    }

    private void dissolveIfTooSmall(GroupEntity group) {
        if (!"active".equals(group.getStatus())) return;
        long count = memberMapper.selectCount(new LambdaQueryWrapper<GroupMemberEntity>().eq(GroupMemberEntity::getGroupId, group.getId()));
        if (count < 3) {
            group.setStatus("dissolved");
            groupMapper.updateById(group);
            notifyMembers(group.getId(), "group_dissolved", "群组「" + group.getName() + "」因人数少于 3 人已自动解散", group.getId());
        }
    }

    private void notifyMembers(Long groupId, String type, String content, Long relatedId) {
        memberMapper.selectList(new LambdaQueryWrapper<GroupMemberEntity>().eq(GroupMemberEntity::getGroupId, groupId))
                .forEach(member -> notifyOne(member.getUserId(), type, content, relatedId));
    }

    private void notifyOne(Long userId, String type, String content, Long relatedId) {
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(userId); notification.setType(type); notification.setContent(content);
        notification.setRelatedId(relatedId); notification.setIsRead(false);
        notificationMapper.insert(notification);
    }

    private String displayName(UserEntity user) {
        if (user == null) return "用户";
        return user.getNickname() == null || user.getNickname().isBlank() ? user.getUsername() : user.getNickname();
    }

    private String normalizeName(String value) {
        String name = value == null ? "" : value.trim();
        if (name.length() < 2 || name.length() > 80) throw BlogException.badRequest("群名称需为 2-80 个字符");
        return name;
    }

    private String normalizeRemark(String value) {
        String remark = value == null ? "" : value.trim();
        if (remark.length() > 50) throw BlogException.badRequest("备注不能超过 50 个字符");
        return remark;
    }

    private String normalizeCover(String value) {
        String cover = value == null ? "" : value.trim();
        if (cover.isEmpty()) return null;
        if (cover.length() > 500 || !cover.startsWith("/uploads/")) throw BlogException.badRequest("群封面地址无效");
        return cover;
    }
}
