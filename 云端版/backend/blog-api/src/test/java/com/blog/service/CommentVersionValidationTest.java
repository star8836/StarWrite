package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.dal.entity.CommentEntity;
import com.blog.dal.mapper.*;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CommentVersionValidationTest {
    private final CommentMapper commentMapper = mock(CommentMapper.class);
    private final CommentService service = new CommentService(commentMapper, mock(ArticleMapper.class),
            mock(UserMapper.class), mock(NotificationMapper.class), mock(ArticleVersionMapper.class),
            mock(UserContentModerationService.class));

    @Test
    void rejectsReplyAcrossArticles() {
        CommentEntity parent = parent(2L, 9L);
        when(commentMapper.selectById(7L)).thenReturn(parent);
        BlogException error = assertThrows(BlogException.class,
                () -> service.validateReplyTarget(1L, 9L, 7L));
        assertEquals(400, error.getCode());
    }

    @Test
    void rejectsReplyAcrossVersions() {
        CommentEntity parent = parent(1L, 8L);
        when(commentMapper.selectById(7L)).thenReturn(parent);
        BlogException error = assertThrows(BlogException.class,
                () -> service.validateReplyTarget(1L, 9L, 7L));
        assertEquals(400, error.getCode());
    }

    private CommentEntity parent(Long articleId, Long versionId) {
        CommentEntity parent = new CommentEntity();
        parent.setId(7L);
        parent.setArticleId(articleId);
        parent.setVersionId(versionId);
        return parent;
    }
}
