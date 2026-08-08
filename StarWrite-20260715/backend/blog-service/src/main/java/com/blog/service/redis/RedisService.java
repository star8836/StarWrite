package com.blog.service.redis;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;

@Component
public class RedisService {

    private static final Logger log = LoggerFactory.getLogger(RedisService.class);

    @Autowired(required = false)
    private StringRedisTemplate redisTemplate;

    private boolean available = false;

    @PostConstruct
    public void init() {
        if (redisTemplate != null) {
            try {
                redisTemplate.getConnectionFactory().getConnection().ping();
                available = true;
                log.info("Redis 连接成功，缓存功能已启用");
            } catch (Exception e) {
                log.warn("Redis 连接失败，缓存功能降级: {}", e.getMessage());
            }
        } else {
            log.info("Redis 未配置，缓存功能跳过");
        }
    }

    public void set(String key, String value) {
        if (!available) return;
        try { redisTemplate.opsForValue().set(key, value); } catch (Exception ignored) {}
    }

    public void setex(String key, String value, long timeout, TimeUnit unit) {
        if (!available) return;
        try { redisTemplate.opsForValue().set(key, value, timeout, unit); } catch (Exception ignored) {}
    }

    public String get(String key) {
        if (!available) return null;
        try { return redisTemplate.opsForValue().get(key); } catch (Exception ignored) { return null; }
    }

    public Boolean del(String key) {
        if (!available) return false;
        try { return redisTemplate.delete(key); } catch (Exception ignored) { return false; }
    }

    public Boolean exists(String key) {
        if (!available) return false;
        try { return redisTemplate.hasKey(key); } catch (Exception ignored) { return false; }
    }

    public String getContinueCache(String contextHash) {
        return get("continue:" + contextHash);
    }

    public void setContinueCache(String contextHash, String content) {
        setex("continue:" + contextHash, content, 1800, TimeUnit.SECONDS);
    }
}
