package com.blog.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.common.exception.BlogException;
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
        if (requesterId == null) throw BlogException.unauthorized("请先登录");
        ArticleEntity article = articleMapper.selectById(articleId);
        if (article == null || !"published".equals(article.getStatus())
                || !"approved".equals(article.getModerationStatus())) {
            throw BlogException.notFound("文章不存在");
        }
        if (!"title_only".equals(article.getVisibility())) {
            throw BlogException.badRequest("仅限标题可见文章需要申请全文访问");
        }
        if (requesterId.equals(article.getUserId())) {
            throw BlogException.badRequest("作者无需申请访问自己的文章");
        }
        if (reason != null && reason.length() > 500) throw BlogException.badRequest("申请理由不能超过 500 个字符");
        if (templateType != null && !List.of("brief", "study", "academic").contains(templateType)) {
            throw BlogException.badRequest("申请类型无效");
        }
        AccessRequestEntity existing = accessRequestMapper.selectOne(
                new LambdaQueryWrapper<AccessRequestEntity>()
                        .eq(AccessRequestEntity::getArticleId, articleId)
                        .eq(AccessRequestEntity::getRequesterId, requesterId)
                        .in(AccessRequestEntity::getStatus, "pending", "approved")
                        .last("LIMIT 1"));
        if (existing != null) return existing;
        AccessRequestEntity request = new AccessRequestEntity();
        request.setArticleId(articleId);
        request.setRequesterId(requesterId);
        request.setReason(reason);
        request.setTemplateType(templateType);
        request.setStatus("pending");
        accessRequestMapper.insert(request);

        // 通知作者
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(article.getUserId());
        notification.setType("access_req");
        notification.setContent("有用户申请访问您的文章《" + article.getTitle() + "》");
        notification.setRelatedId(request.getId());
        notification.setArticleId(articleId);
        notification.setActorUserId(requesterId);
        notification.setIsRead(false);
        notificationMapper.insert(notification);

        return request;
    }

    /**
     * 审批通过
     */
    @Transactional(rollbackFor = Exception.class)
    public void approveRequest(Long requestId, Long reviewerId, String reviewerRole, String reply) {
        AccessRequestEntity request = requireReviewable(requestId, reviewerId, reviewerRole);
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
        notification.setArticleId(request.getArticleId());
        notification.setActorUserId(reviewerId);
        notification.setIsRead(false);
        notificationMapper.insert(notification);
    }

    /**
     * 审批拒绝
     */
    @Transactional(rollbackFor = Exception.class)
    public void rejectRequest(Long requestId, Long reviewerId, String reviewerRole, String reply) {
        AccessRequestEntity request = requireReviewable(requestId, reviewerId, reviewerRole);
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
        notification.setArticleId(request.getArticleId());
        notification.setActorUserId(reviewerId);
        notification.setIsRead(false);
        notificationMapper.insert(notification);
    }

    /**
     * 查询文章的访问申请列表（作者视角）
     */
    public Page<AccessRequestEntity> getArticleRequests(Long articleId, Long reviewerId, String reviewerRole,
                                                        int page, int size) {
        ArticleEntity article = articleMapper.selectById(articleId);
        if (article == null) throw BlogException.notFound("文章不存在");
        if (!"admin".equals(reviewerRole) && !article.getUserId().equals(reviewerId)) {
            throw BlogException.forbidden("无权查看该文章的访问申请");
        }
        int safePage = Math.max(1, page);
        int safeSize = Math.max(1, Math.min(100, size));
        return accessRequestMapper.selectPage(new Page<>(safePage, safeSize),
                new LambdaQueryWrapper<AccessRequestEntity>()
                        .eq(AccessRequestEntity::getArticleId, articleId)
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

    private AccessRequestEntity requireReviewable(Long requestId, Long reviewerId, String reviewerRole) {
        AccessRequestEntity request = accessRequestMapper.selectById(requestId);
        if (request == null) throw BlogException.notFound("访问申请不存在");
        ArticleEntity article = articleMapper.selectById(request.getArticleId());
        if (article == null) throw BlogException.notFound("文章不存在");
        if (!"admin".equals(reviewerRole) && !article.getUserId().equals(reviewerId)) {
            throw BlogException.forbidden("无权处理该访问申请");
        }
        if (!"pending".equals(request.getStatus())) {
            throw BlogException.badRequest("该访问申请已处理");
        }
        return request;
    }

}
