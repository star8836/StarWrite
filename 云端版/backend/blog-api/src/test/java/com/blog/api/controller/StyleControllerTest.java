package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.exception.BlogException;
import com.blog.dal.entity.StyleTemplateEntity;
import com.blog.dal.mapper.StyleTemplateMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.Serializable;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class StyleControllerTest {
    @AfterEach void clear() { UserContext.clear(); }

    @Test
    void cannotDeleteAnotherUsersTemplateEvenAsRegularEndpointCaller() {
        StyleTemplateMapper mapper = mock(StyleTemplateMapper.class);
        StyleTemplateEntity template = new StyleTemplateEntity();
        template.setId(7L); template.setUserId(99L);
        when(mapper.selectById(7L)).thenReturn(template);
        UserContext.set(1L, "owner", "user");
        BlogException error = org.junit.jupiter.api.Assertions.assertThrows(
                BlogException.class, () -> new StyleController(mapper).delete(7L));
        assertEquals(403, error.getCode());
        verify(mapper, never()).deleteById(any(Serializable.class));
    }

    @Test
    void createAlwaysUsesAuthenticatedUser() {
        StyleTemplateMapper mapper = mock(StyleTemplateMapper.class);
        UserContext.set(5L, "creator", "user");
        StyleTemplateEntity input = new StyleTemplateEntity();
        input.setUserId(99L); input.setName("简洁"); input.setType("custom");
        new StyleController(mapper).create(input);
        assertEquals(5L, input.getUserId());
        verify(mapper).insert(input);
    }
}
