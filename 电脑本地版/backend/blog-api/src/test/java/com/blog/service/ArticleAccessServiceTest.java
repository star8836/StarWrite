package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.entity.ArticleVersionEntity;
import com.blog.dal.mapper.ArticleMapper;
import com.blog.dal.mapper.ArticleVersionMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ArticleAccessServiceTest {
    private final ArticleMapper articles = mock(ArticleMapper.class);
    private final ArticleVersionMapper versions = mock(ArticleVersionMapper.class);
    private final AccessRequestService requests = mock(AccessRequestService.class);
    private final GroupService groups = mock(GroupService.class);
    private final ArticleAccessService access = new ArticleAccessService(articles, versions, requests);
    private final ArticleAccessService groupAccess = new ArticleAccessService(articles, versions, requests, groups);

    @Test
    void draftCannotBeReadByAnotherUser() {
        when(articles.selectById(10L)).thenReturn(article(10L, 1L, "draft", "pending", "public"));
        BlogException error = assertThrows(BlogException.class, () -> access.requireVisible(10L, 2L, "user"));
        assertEquals(404, error.getCode());
    }

    @Test
    void privateArticleCannotBeReadByAnotherUser() {
        when(articles.selectById(10L)).thenReturn(article(10L, 1L, "published", "approved", "private"));
        BlogException error = assertThrows(BlogException.class, () -> access.requireVisible(10L, 2L, "user"));
        assertEquals(403, error.getCode());
    }

    @Test
    void authorAndAdministratorCanReadPrivateArticle() {
        when(articles.selectById(10L)).thenReturn(article(10L, 1L, "published", "approved", "private"));
        assertTrue(access.requireFull(10L, 1L, "user").getId().equals(10L));
        assertTrue(access.requireFull(10L, 99L, "admin").getId().equals(10L));
    }

    @Test
    void groupMediaRequiresCurrentMembership() {
        ArticleEntity article = article(10L, 1L, "published", "approved", "public");
        article.setPublishScope("group");
        when(articles.selectById(10L)).thenReturn(article);
        when(groups.canReadArticle(10L, 2L)).thenReturn(true);
        assertTrue(groupAccess.requireFull(10L, 2L, "user").getId().equals(10L));
        BlogException denied = assertThrows(BlogException.class,
                () -> groupAccess.requireFull(10L, 3L, "user"));
        assertEquals(403, denied.getCode());
    }

    @Test
    void titleOnlyRequiresApprovalForFullText() {
        when(articles.selectById(10L)).thenReturn(article(10L, 1L, "published", "approved", "title_only"));
        assertEquals(ArticleAccessService.Level.TITLE_ONLY, access.requireVisible(10L, null, null).getLevel());
        when(requests.hasAccess(10L, 2L)).thenReturn(true);
        assertTrue(access.requireVisible(10L, 2L, "user").canReadFullText());
    }

    @Test
    void versionMustBelongToArticle() {
        ArticleVersionEntity version = new ArticleVersionEntity();
        version.setId(9L); version.setArticleId(99L);
        when(versions.selectById(9L)).thenReturn(version);
        BlogException error = assertThrows(BlogException.class, () -> access.requireVersion(10L, 9L));
        assertEquals(404, error.getCode());
    }

    private ArticleEntity article(Long id, Long owner, String status, String moderation, String visibility) {
        ArticleEntity article = new ArticleEntity();
        article.setId(id); article.setUserId(owner); article.setStatus(status);
        article.setModerationStatus(moderation); article.setVisibility(visibility);
        article.setPublishScope("public");
        article.setMediaAccessVersion(1L);
        return article;
    }
}
