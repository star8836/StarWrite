package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.dal.entity.*;
import com.blog.dal.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class AccessRequestService {

    private final AccessRequestMapper accessRequestMapper;
    private final ArticleMapper articleMapper;
    private final NotificationMapper notificationMapper;

    /**
     * 提交访问申请
     */
    @Transactional(rollbackFor = Exception.class)
    public AccessRequestEntity submitRequest(Long articleId, Long requesterId, String reason, String templateType) {
        AccessRequestEntity request = new AccessRequestEntity();
        request.setArticleId(articleId);
        request.setRequesterId(requesterId);
        request.setReason(reason);
        request.setTemplateType(templateType);
        request.setStatus("pending");
        accessRequestMapper.insert(request);

        // 通知作者
        ArticleEntity article = articleMapper.selectById(articleId);
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(article.getUserId());
        notification.setType("access_req");
        notification.setContent("有用户申请访问您的文章《" + article.getTitle() + "》");
        notification.setRelatedId(request.getId());
        notification.setIsRead(false);
        notificationMapper.insert(notification);

        return request;
    }

    /**
     * 审批通过
     */
    @Transactional(rollbackFor = Exception.class)
    public void approveRequest(Long requestId, String reply) {
        AccessRequestEntity request = accessRequestMapper.selectById(requestId);
        request.setStatus("approved");
        request.setReply(reply);
        request.setReviewedAt(LocalDateTime.now());
        accessRequestMapper.updateById(request);

        // 通知申请者
        ArticleEntity article = articleMapper.selectById(request.getArticleId());
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(request.getRequesterId());
        notification.setType("access_resp");
        notification.setContent("您申请访问的文章《" + article.getTitle() + "》已通过审核");
        notification.setRelatedId(requestId);
        notification.setIsRead(false);
        notificationMapper.insert(notification);
    }

    /**
     * 审批拒绝
     */
    @Transactional(rollbackFor = Exception.class)
    public void rejectRequest(Long requestId, String reply) {
        AccessRequestEntity request = accessRequestMapper.selectById(requestId);
        request.setStatus("rejected");
        request.setReply(reply);
        request.setReviewedAt(LocalDateTime.now());
        accessRequestMapper.updateById(request);

        ArticleEntity article = articleMapper.selectById(request.getArticleId());
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(request.getRequesterId());
        notification.setType("access_resp");
        notification.setContent("您申请访问的文章《" + article.getTitle() + "》未通过审核");
        notification.setRelatedId(requestId);
        notification.setIsRead(false);
        notificationMapper.insert(notification);
    }

    /**
     * 查询文章的访问申请列表（作者视角）
     */
    public List<AccessRequestEntity> getArticleRequests(Long articleId) {
        return accessRequestMapper.selectList(
                new LambdaQueryWrapper<AccessRequestEntity>()
                        .eq(AccessRequestEntity::getArticleId, articleId)
                        .orderByDesc(AccessRequestEntity::getCreatedAt));
    }

    /**
     * 查询用户提交的申请
     */
    public List<AccessRequestEntity> getUserRequests(Long userId) {
        return accessRequestMapper.selectList(
                new LambdaQueryWrapper<AccessRequestEntity>()
                        .eq(AccessRequestEntity::getRequesterId, userId)
                        .orderByDesc(AccessRequestEntity::getCreatedAt));
    }


    /**
     * 检查用户是否有权访问文章（是否有已批准的申请）
     */
    public boolean hasAccess(Long articleId, Long userId) {
        if (articleId == null || userId == null) return false;
        return accessRequestMapper.selectCount(
                new LambdaQueryWrapper<AccessRequestEntity>()
                        .eq(AccessRequestEntity::getArticleId, articleId)
                        .eq(AccessRequestEntity::getRequesterId, userId)
                        .eq(AccessRequestEntity::getStatus, "approved")) > 0;
    }

}