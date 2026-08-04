package com.blog.service.ai;

import com.blog.service.redis.RedisService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AIServiceModerationTest {
    @Test
    void upstreamFailureNeverApprovesContent() {
        RestTemplate rest = mock(RestTemplate.class);
        when(rest.postForEntity(anyString(), any(), eq(Map.class))).thenThrow(new RuntimeException("upstream"));
        AIService service = new AIService(rest, mock(RedisService.class), new ObjectMapper());
        ReflectionTestUtils.setField(service, "apiKey", "test-key");
        ReflectionTestUtils.setField(service, "apiUrl", "https://example.invalid");
        ReflectionTestUtils.setField(service, "model", "test");
        Map<String, Object> result = service.moderateContent("标题", "正常正文");
        assertEquals(false, result.get("approved"));
        assertEquals(false, result.get("serviceAvailable"));
        assertEquals("error", result.get("moderationStatus"));
    }

    @Test
    void articleModerationSendsOnlyTitleAndReadableText() {
        RestTemplate rest = mock(RestTemplate.class);
        Map<String, Object> response = Map.of("choices", List.of(Map.of(
                "message", Map.of("content", "{\"approved\":true,\"reason\":\"\"}"))));
        when(rest.postForEntity(anyString(), any(), eq(Map.class))).thenReturn(ResponseEntity.ok(response));
        AIService service = new AIService(rest, mock(RedisService.class), new ObjectMapper());
        ReflectionTestUtils.setField(service, "apiKey", "test-key");
        ReflectionTestUtils.setField(service, "apiUrl", "https://example.invalid");
        ReflectionTestUtils.setField(service, "model", "test");

        Map<String, Object> result = service.moderateContent("视频标题", "正文文字\n"
                + "[[image:/uploads/cover.png]]\n"
                + "[[video:/uploads/movie.mp4|poster:/uploads/poster.jpg]]");

        assertEquals(true, result.get("approved"));
        @SuppressWarnings("rawtypes")
        var entityCaptor = org.mockito.ArgumentCaptor.forClass(HttpEntity.class);
        verify(rest).postForEntity(anyString(), entityCaptor.capture(), eq(Map.class));
        @SuppressWarnings("unchecked")
        Map<String, Object> body = (Map<String, Object>) entityCaptor.getValue().getBody();
        @SuppressWarnings("unchecked")
        List<Map<String, String>> messages = (List<Map<String, String>>) body.get("messages");
        String submittedText = messages.get(1).get("content");
        assertTrue(submittedText.contains("视频标题"));
        assertTrue(submittedText.contains("正文文字"));
        assertFalse(submittedText.contains("/uploads/"));
        assertFalse(submittedText.contains("[[image:"));
        assertFalse(submittedText.contains("[[video:"));
    }

    @Test
    void interactiveModerationRequiresLowAndSafeTogether() {
        AIService service = serviceReturning("{\"approved\":true,\"riskLevel\":\"medium\",\"category\":\"harassment\",\"reason\":\"存在攻击风险\"}");
        Map<String, Object> result = service.moderateInteractiveContent("comment", "测试内容");
        assertEquals(false, result.get("approved"));
        assertEquals(true, result.get("serviceAvailable"));
    }

    @Test
    void interactiveModerationAllowsOnlyExplicitSafeResult() {
        AIService service = serviceReturning("{\"approved\":true,\"riskLevel\":\"low\",\"category\":\"safe\",\"reason\":\"\"}");
        Map<String, Object> result = service.moderateInteractiveContent("private_message", "你好");
        assertEquals(true, result.get("approved"));
    }

    private AIService serviceReturning(String json) {
        RestTemplate rest = mock(RestTemplate.class);
        Map<String, Object> response = Map.of("choices", List.of(Map.of("message", Map.of("content", json))));
        when(rest.postForEntity(anyString(), any(), eq(Map.class))).thenReturn(ResponseEntity.ok(response));
        AIService service = new AIService(rest, mock(RedisService.class), new ObjectMapper());
        ReflectionTestUtils.setField(service, "apiKey", "test-key");
        ReflectionTestUtils.setField(service, "apiUrl", "https://example.invalid");
        ReflectionTestUtils.setField(service, "model", "test");
        return service;
    }
}
