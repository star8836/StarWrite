package com.blog.service.redis;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;
import java.time.Duration;
import java.util.Collections;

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

    public boolean isAvailable() {
        return available;
    }

    public boolean setIfAbsent(String key, String value, Duration ttl) {
        if (!available) return false;
        try {
            return Boolean.TRUE.equals(redisTemplate.opsForValue().setIfAbsent(key, value, ttl));
        } catch (Exception ignored) {
            return false;
        }
    }

    /**
     * Atomically consumes a short-lived value. OTP verification uses this so
     * that the same code cannot be accepted twice by concurrent requests.
     */
    public String getAndDelete(String key) {
        if (!available) return null;
        String script = "local v=redis.call('get',KEYS[1]); if v then redis.call('del',KEYS[1]); end; return v";
        try {
            return redisTemplate.execute(
                    new org.springframework.data.redis.core.script.DefaultRedisScript<>(script, String.class),
                    Collections.singletonList(key));
        } catch (Exception ignored) {
            return null;
        }
    }

    public boolean tryLock(String key, String ownerToken, Duration ttl) {
        if (!available) return true;
        try {
            return Boolean.TRUE.equals(redisTemplate.opsForValue()
                    .setIfAbsent("lock:" + key, ownerToken, ttl));
        } catch (Exception ignored) { return false; }
    }

    public boolean unlock(String key, String ownerToken) {
        if (!available) return true;
        String script = "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";
        try {
            Long result = redisTemplate.execute(
                    new org.springframework.data.redis.core.script.DefaultRedisScript<>(script, Long.class),
                    Collections.singletonList("lock:" + key), ownerToken);
            return result != null && result > 0;
        } catch (Exception ignored) { return false; }
    }

    public Long increment(String key, long delta, Duration ttl) {
        if (!available) return null;
        try {
            Long value = redisTemplate.opsForValue().increment(key, delta);
            if (value != null && value == delta) redisTemplate.expire(key, ttl);
            return value;
        } catch (Exception ignored) { return null; }
    }

    public String getContinueCache(String contextHash) {
        return get("continue:" + contextHash);
    }

    public void setContinueCache(String contextHash, String content) {
        setex("continue:" + contextHash, content, 1800, TimeUnit.SECONDS);
    }
}
