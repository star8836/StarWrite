package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.service.ai.AIService;
import com.blog.service.redis.RedisService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Slf4j
@Service
@RequiredArgsConstructor
public class UserContentModerationService {

    public enum Scene {
        COMMENT("comment"),
        PRIVATE_MESSAGE("private_message");

        private final String value;
        Scene(String value) { this.value = value; }
    }

    private final AIService aiService;
    private final RedisService redisService;
    private final ObjectMapper objectMapper;

    @Value("${ai.moderation.enabled:true}")
    private boolean enabled;

    @Value("${ai.moderation.fail-closed:false}")
    private boolean failClosed;

    @Value("${ai.moderation.cache-seconds:86400}")
    private long cacheSeconds;

    public void requireAllowed(Scene scene, String content) {
        if (!enabled) return;
        String normalized = content == null ? "" : content.strip().replaceAll("\\s+", " ");
        String cacheKey = "moderation:v1:" + scene.value + ":" + sha256(normalized);
        Map<String, Object> result = readCache(cacheKey);
        if (result == null) {
            result = aiService.moderateInteractiveContent(scene.value, normalized);
            writeCache(cacheKey, result);
        }

        boolean available = Boolean.TRUE.equals(result.get("serviceAvailable"));
        if (!available) {
            if (failClosed) throw new BlogException(503, "内容安全审核暂不可用，请稍后重试");
            log.warn("内容审核服务不可用，按配置放行 scene={}", scene.value);
            return;
        }
        if (!Boolean.TRUE.equals(result.get("approved"))) {
            String reason = result.get("reason") instanceof String value && !value.isBlank()
                    ? value : "内容可能包含违法或不良信息";
            throw new BlogException(422, "内容未通过安全审核：" + reason);
        }
    }

    private Map<String, Object> readCache(String key) {
        String cached = redisService.get(key);
        if (cached == null || cached.isBlank()) return null;
        try {
            return objectMapper.readValue(cached, new TypeReference<>() {});
        } catch (Exception ignored) {
            redisService.del(key);
            return null;
        }
    }

    private void writeCache(String key, Map<String, Object> result) {
        if (!Boolean.TRUE.equals(result.get("serviceAvailable"))) return;
        try {
            redisService.setex(key, objectMapper.writeValueAsString(result),
                    Math.max(60, cacheSeconds), TimeUnit.SECONDS);
        } catch (Exception ignored) {
            // 缓存失败不影响审核结论。
        }
    }

    private String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("无法计算审核缓存键", e);
        }
    }
}
