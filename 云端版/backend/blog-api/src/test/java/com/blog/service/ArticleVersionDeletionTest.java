package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.entity.ArticleVersionEntity;
import com.blog.dal.mapper.*;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.io.Serializable;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ArticleVersionDeletionTest {
    private final ArticleMapper articleMapper = mock(ArticleMapper.class);
    private final ArticleVersionMapper versionMapper = mock(ArticleVersionMapper.class);
    private final CommentMapper commentMapper = mock(CommentMapper.class);
    private final LikeMapper likeMapper = mock(LikeMapper.class);
    private final ReadLogMapper readMapper = mock(ReadLogMapper.class);
    private final ArticleService service = new ArticleService(articleMapper, mock(ArticleTagMapper.class),
            mock(TagMapper.class), readMapper, likeMapper, mock(UserMapper.class), mock(FollowMapper.class),
            mock(NotificationMapper.class), versionMapper, commentMapper);

    @Test
    void singleVersionDoesNotDeleteWholeArticle() {
        ArticleEntity article = article();
        when(articleMapper.selectById(1L)).thenReturn(article);
        when(versionMapper.selectOne(any())).thenReturn(null);
        BlogException error = assertThrows(BlogException.class, () -> service.deleteCurrentVersion(1L));
        assertEquals(400, error.getCode());
        verify(articleMapper, never()).deleteById(any(Serializable.class));
    }

    @Test
    void historicalVersionIsPromotedAndInteractionsAreMigrated() {
        ArticleEntity article = article();
        ArticleVersionEntity replacement = new ArticleVersionEntity();
        replacement.setId(9L); replacement.setArticleId(1L); replacement.setTitle("历史");
        replacement.setContent("正文"); replacement.setVisibility("public");
        replacement.setViewCount(3); replacement.setLikeCount(1); replacement.setCommentCount(2);
        when(articleMapper.selectById(1L)).thenReturn(article);
        when(versionMapper.selectOne(any())).thenReturn(replacement);
        service.deleteCurrentVersion(1L);
        assertEquals("历史", article.getTitle());
        assertEquals(3, article.getViewCount());
        verify(commentMapper).moveVersionToCurrent(1L, 9L);
        verify(likeMapper).moveVersionToCurrent(1L, 9L);
        verify(readMapper).moveVersionToCurrent(1L, 9L);
        verify(versionMapper).deleteById(9L);
        verify(articleMapper).recalibrateInteractionCounts(1L);
    }

    @Test
    void failureIsPropagatedBeforeSnapshotDeletionAndMethodIsTransactional() throws Exception {
        ArticleEntity article = article();
        ArticleVersionEntity replacement = new ArticleVersionEntity();
        replacement.setId(9L);
        replacement.setArticleId(1L);
        replacement.setTitle("历史");
        replacement.setContent("正文");
        when(articleMapper.selectById(1L)).thenReturn(article);
        when(versionMapper.selectOne(any())).thenReturn(replacement);
        doThrow(new RuntimeException("database failure")).when(articleMapper).updateById(article);

        assertThrows(RuntimeException.class, () -> service.deleteCurrentVersion(1L));
        verify(versionMapper, never()).deleteById(9L);
        Transactional transaction = ArticleService.class
                .getMethod("deleteCurrentVersion", Long.class).getAnnotation(Transactional.class);
        assertNotNull(transaction);
        assertArrayEquals(new Class<?>[]{Exception.class}, transaction.rollbackFor());
    }

    private ArticleEntity article() {
        ArticleEntity article = new ArticleEntity();
        article.setId(1L); article.setUserId(1L); article.setTitle("当前");
        article.setViewCount(1); article.setLikeCount(0); article.setCommentCount(0);
        return article;
    }
}
