package com.blog.api.controller;

import com.blog.api.service.AbusePreventionService;
import com.blog.api.service.MediaSignatureService;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.ArticleEntity;
import com.blog.service.ArticleAccessService;
import com.blog.service.ArticleService;
import com.blog.service.GroupService;
import com.blog.service.ai.AIService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ArticleControllerModerationTest {
    private ArticleService articleService;
    private AIService aiService;
    private AbusePreventionService abusePreventionService;
    private GroupService groupService;
    private ArticleController controller;

    @BeforeEach
    void setUp() {
        articleService = mock(ArticleService.class);
        aiService = mock(AIService.class);
        abusePreventionService = mock(AbusePreventionService.class);
        groupService = mock(GroupService.class);
        controller = new ArticleController(
                mock(ArticleAccessService.class), articleService, aiService,
                abusePreventionService, groupService, mock(MediaSignatureService.class));
        UserContext.set(42L, "author", "user");
        when(articleService.createArticle(any(ArticleEntity.class), anyList())).thenAnswer(invocation -> {
            ArticleEntity article = invocation.getArgument(0);
            article.setId(88L);
            return article;
        });
        when(aiService.moderateContent(any(), any())).thenReturn(Map.of(
                "approved", false,
                "serviceAvailable", false,
                "reason", "审核服务暂不可用，请稍后重试"));
    }

    @AfterEach
    void tearDown() {
        UserContext.clear();
    }

    @Test
    void upstreamOutageUsesConfiguredFailOpenPolicy() {
        ReflectionTestUtils.setField(controller, "moderationFailClosed", false);

        R<?> response = controller.createArticle(publishedRequest());

        assertEquals(200, response.getCode());
        ArgumentCaptor<ArticleEntity> article = ArgumentCaptor.forClass(ArticleEntity.class);
        verify(articleService).createArticle(article.capture(), anyList());
        assertEquals("published", article.getValue().getStatus());
        assertEquals("approved", article.getValue().getModerationStatus());
        verify(abusePreventionService).recordPublication(42L, 88L);
    }

    @Test
    void failClosedOutagePersistsDatabaseCompatiblePendingDraft() {
        ReflectionTestUtils.setField(controller, "moderationFailClosed", true);

        R<?> response = controller.createArticle(publishedRequest());

        assertEquals(503, response.getCode());
        ArgumentCaptor<ArticleEntity> article = ArgumentCaptor.forClass(ArticleEntity.class);
        verify(articleService).createArticle(article.capture(), anyList());
        assertEquals("draft", article.getValue().getStatus());
        assertEquals("pending", article.getValue().getModerationStatus());
        verify(groupService, never()).assignArticle(any(), any(), any(), any());
        verify(abusePreventionService, never()).recordPublication(any(Long.class), any(Long.class));
    }

    private ArticleController.ArticleRequest publishedRequest() {
        ArticleController.ArticleRequest request = new ArticleController.ArticleRequest();
        request.setTitle("媒体发布测试");
        request.setContent("只审核这些文字。[[video:/uploads/movie.mp4|poster:/uploads/poster.jpg]]");
        request.setStatus("published");
        request.setVisibility("private");
        request.setPublishScope("public");
        request.setTagIds(List.of());
        request.setGroupIds(List.of());
        return request;
    }
}
