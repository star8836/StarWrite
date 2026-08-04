package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.service.ai.AIService;
import com.blog.service.redis.RedisService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class UserContentModerationServiceTest {
    private final AIService aiService = mock(AIService.class);
    private final RedisService redisService = mock(RedisService.class);
    private UserContentModerationService service;

    @BeforeEach
    void setUp() {
        service = new UserContentModerationService(aiService, redisService, new ObjectMapper());
        ReflectionTestUtils.setField(service, "enabled", true);
        ReflectionTestUtils.setField(service, "failClosed", true);
        ReflectionTestUtils.setField(service, "cacheSeconds", 3600L);
    }

    @Test
    void allowsOnlyApprovedContent() {
        when(aiService.moderateInteractiveContent("comment", "正常交流"))
                .thenReturn(Map.of("approved", true, "serviceAvailable", true, "reason", ""));
        assertDoesNotThrow(() -> service.requireAllowed(UserContentModerationService.Scene.COMMENT, "正常交流"));
    }

    @Test
    void rejectsUnsafeContentBeforePersistence() {
        when(aiService.moderateInteractiveContent("private_message", "危险内容"))
                .thenReturn(Map.of("approved", false, "serviceAvailable", true, "reason", "包含违法有害信息"));
        BlogException error = assertThrows(BlogException.class,
                () -> service.requireAllowed(UserContentModerationService.Scene.PRIVATE_MESSAGE, "危险内容"));
        assertEquals(422, error.getCode());
        assertTrue(error.getMessage().contains("未通过安全审核"));
    }

    @Test
    void failsClosedWhenAiIsUnavailable() {
        when(aiService.moderateInteractiveContent("comment", "待审核内容"))
                .thenReturn(Map.of("approved", false, "serviceAvailable", false, "reason", "审核服务暂不可用"));
        BlogException error = assertThrows(BlogException.class,
                () -> service.requireAllowed(UserContentModerationService.Scene.COMMENT, "待审核内容"));
        assertEquals(503, error.getCode());
    }

    @Test
    void allowsSendingWhenAiIsUnavailableAndFailOpenIsConfigured() {
        ReflectionTestUtils.setField(service, "failClosed", false);
        when(aiService.moderateInteractiveContent("private_message", "你好"))
                .thenReturn(Map.of("approved", false, "serviceAvailable", false, "reason", "审核服务暂不可用"));

        assertDoesNotThrow(() ->
                service.requireAllowed(UserContentModerationService.Scene.PRIVATE_MESSAGE, "你好"));
    }
}
