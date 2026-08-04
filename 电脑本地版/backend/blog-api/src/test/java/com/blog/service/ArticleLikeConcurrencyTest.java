package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.dal.entity.ArticleEntity;
import com.blog.dal.entity.LikeEntity;
import com.blog.dal.mapper.*;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ArticleLikeConcurrencyTest {
    private final ArticleMapper articleMapper = mock(ArticleMapper.class);
    private final LikeMapper likeMapper = mock(LikeMapper.class);
    private final ArticleVersionMapper versionMapper = mock(ArticleVersionMapper.class);
    private final ArticleService service = new ArticleService(articleMapper, mock(ArticleTagMapper.class),
            mock(TagMapper.class), mock(ReadLogMapper.class), likeMapper, mock(UserMapper.class),
            mock(FollowMapper.class), mock(NotificationMapper.class), versionMapper, mock(CommentMapper.class));

    @Test
    void missingArticleDoesNotCauseNullPointer() {
        when(articleMapper.selectById(99L)).thenReturn(null);
        BlogException error = assertThrows(BlogException.class, () -> service.toggleLike(1L, 99L, 0L));
        assertEquals(404, error.getCode());
    }

    @Test
    void duplicateConcurrentInsertDoesNotDoubleIncrementCount() {
        ArticleEntity article = new ArticleEntity();
        article.setId(1L);
        article.setUserId(2L);
        when(articleMapper.selectById(1L)).thenReturn(article);
        when(likeMapper.insert(any(LikeEntity.class))).thenThrow(new DuplicateKeyException("duplicate"));
        assertTrue(service.toggleLike(8L, 1L, 0L));
        verify(articleMapper, never()).adjustLikeCount(anyLong(), anyInt());
        verify(versionMapper, never()).adjustLikeCount(anyLong(), anyLong(), anyInt());
    }
}
