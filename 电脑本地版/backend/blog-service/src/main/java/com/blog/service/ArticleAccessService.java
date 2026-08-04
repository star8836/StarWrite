package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.entity.ArticleVersionEntity;
import com.blog.dal.mapper.ArticleMapper;
import com.blog.dal.mapper.ArticleVersionMapper;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
public class ArticleAccessService {
    private final ArticleMapper articleMapper;
    private final ArticleVersionMapper articleVersionMapper;
    private final AccessRequestService accessRequestService;
    private final GroupService groupService;

    @org.springframework.beans.factory.annotation.Autowired
    public ArticleAccessService(ArticleMapper articleMapper, ArticleVersionMapper articleVersionMapper,
                                AccessRequestService accessRequestService, GroupService groupService) {
        this.articleMapper = articleMapper;
        this.articleVersionMapper = articleVersionMapper;
        this.accessRequestService = accessRequestService;
        this.groupService = groupService;
    }

    /** 兼容既有单元测试。 */
    public ArticleAccessService(ArticleMapper articleMapper, ArticleVersionMapper articleVersionMapper,
                                AccessRequestService accessRequestService) {
        this(articleMapper, articleVersionMapper, accessRequestService, null);
    }

    public enum Level { FULL, TITLE_ONLY }

    @Getter
    public static final class Decision {
        private final ArticleEntity article;
        private final Level level;

        private Decision(ArticleEntity article, Level level) {
            this.article = article;
            this.level = level;
        }

        public boolean canReadFullText() {
            return level == Level.FULL;
        }
    }

    public Decision requireVisible(Long articleId, Long userId, String role) {
        ArticleEntity article = articleMapper.selectById(articleId);
        if (article == null) throw BlogException.notFound("文章不存在");
        if (article.getDeletedAt() != null && !"admin".equals(role)) throw BlogException.notFound("文章已进入回收站");

        boolean privileged = "admin".equals(role) || (userId != null && userId.equals(article.getUserId()));
        if (privileged) return new Decision(article, Level.FULL);

        // 未发布或审核未明确通过的资源对外统一表现为不存在，避免枚举文章 ID。
        if (!"published".equals(article.getStatus()) || !"approved".equals(article.getModerationStatus())) {
            throw BlogException.notFound("文章不存在");
        }
        if ("group".equals(article.getPublishScope())) {
            if (groupService == null || !groupService.canReadArticle(articleId, userId)) throw BlogException.forbidden("该文章仅群成员可见");
            return new Decision(article, Level.FULL);
        }
        if ("private".equals(article.getVisibility())) {
            throw BlogException.forbidden("无权访问该私密文章");
        }
        if ("title_only".equals(article.getVisibility())) {
            boolean approved = userId != null && accessRequestService.hasAccess(articleId, userId);
            return new Decision(article, approved ? Level.FULL : Level.TITLE_ONLY);
        }
        if (!"public".equals(article.getVisibility())) {
            throw BlogException.forbidden("文章可见范围无效");
        }
        return new Decision(article, Level.FULL);
    }

    public ArticleEntity requireFull(Long articleId, Long userId, String role) {
        Decision decision = requireVisible(articleId, userId, role);
        if (!decision.canReadFullText()) throw BlogException.forbidden("请先申请访问文章全文");
        return decision.getArticle();
    }

    public ArticleEntity requirePublishedFull(Long articleId, Long userId, String role) {
        ArticleEntity article = requireFull(articleId, userId, role);
        if (!"published".equals(article.getStatus()) || !"approved".equals(article.getModerationStatus())) {
            throw BlogException.badRequest("仅已发布并审核通过的文章允许互动");
        }
        return article;
    }

    public void requireVersion(Long articleId, Long versionId) {
        if (versionId == null || versionId == 0L) return;
        if (versionId < 0) throw BlogException.badRequest("版本编号无效");
        ArticleVersionEntity version = articleVersionMapper.selectById(versionId);
        if (version == null || !articleId.equals(version.getArticleId())) {
            throw BlogException.notFound("文章版本不存在");
        }
    }
}
