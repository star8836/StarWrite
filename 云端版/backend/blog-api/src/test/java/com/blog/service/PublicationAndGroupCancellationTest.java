package com.blog.service;

import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.entity.GroupEntity;
import com.blog.dal.entity.GroupInvitationEntity;
import com.blog.dal.entity.MessageEntity;
import com.blog.dal.mapper.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class PublicationAndGroupCancellationTest {

    @Test
    void unapprovedPublishedArticleDoesNotNotifyFollowers() {
        FollowMapper followMapper = mock(FollowMapper.class);
        NotificationMapper notificationMapper = mock(NotificationMapper.class);
        ArticleService service = new ArticleService(
                mock(ArticleMapper.class), mock(ArticleTagMapper.class), mock(TagMapper.class),
                mock(ReadLogMapper.class), mock(LikeMapper.class), mock(UserMapper.class),
                followMapper, notificationMapper, mock(ArticleVersionMapper.class), mock(CommentMapper.class));

        ArticleEntity article = new ArticleEntity();
        article.setUserId(7L);
        article.setStatus("published");
        article.setModerationStatus("rejected");
        article.setPublishScope("public");

        service.createArticle(article, List.of());

        verifyNoInteractions(followMapper, notificationMapper);
    }

    @Test
    void deletingGroupCancelsPendingInvitationsAndTheirChatActions() {
        GroupMapper groupMapper = mock(GroupMapper.class);
        GroupMemberMapper memberMapper = mock(GroupMemberMapper.class);
        GroupInvitationMapper invitationMapper = mock(GroupInvitationMapper.class);
        MessageMapper messageMapper = mock(MessageMapper.class);
        GroupService service = new GroupService(
                groupMapper, memberMapper, invitationMapper, mock(ArticleGroupMapper.class),
                mock(ArticleMapper.class), mock(UserMapper.class), mock(UserRemarkMapper.class),
                mock(GroupRemarkMapper.class), messageMapper, mock(NotificationMapper.class),
                mock(ArticleService.class), mock(FollowService.class), mock(JdbcTemplate.class));

        GroupEntity group = new GroupEntity();
        group.setId(10L);
        group.setOwnerId(1L);
        group.setName("测试群组");
        group.setStatus("forming");
        when(groupMapper.selectById(10L)).thenReturn(group);

        GroupInvitationEntity invitation = new GroupInvitationEntity();
        invitation.setId(20L);
        invitation.setGroupId(10L);
        invitation.setStatus("pending");
        when(invitationMapper.selectList(any())).thenReturn(List.of(invitation));

        MessageEntity message = new MessageEntity();
        message.setId(30L);
        message.setMessageType("group_invite");
        message.setRelatedId(20L);
        when(messageMapper.selectList(any())).thenReturn(List.of(message));
        when(memberMapper.selectList(any())).thenReturn(List.of());

        service.delete(10L, 1L, false);

        assertEquals("dissolved", group.getStatus());
        assertEquals("cancelled", invitation.getStatus());
        assertEquals("group_invite_cancelled", message.getMessageType());
        verify(invitationMapper).updateById(invitation);
        verify(messageMapper).updateById(message);
    }
}
