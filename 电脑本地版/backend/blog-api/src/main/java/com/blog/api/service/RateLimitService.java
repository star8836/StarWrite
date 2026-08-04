package com.blog.api.service;

import com.blog.common.exception.BlogException;
import com.blog.service.redis.RedisService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Redis 优先、内存兜底的窗口限流器。
 *
 * <p>Redis 可用时用原子 INCR + TTL 在多实例间共享计数；开发环境可降级为进程内
 * 滑动窗口。生产配置 {@code require-redis=true} 后会故障关闭，Redis 异常时返回 503，
 * 而不是悄悄让多实例绕过安全限制。</p>
 */
@Service
public class RateLimitService {
    private final Map<String, Deque<Long>> buckets = new ConcurrentHashMap<>();
    private final RedisService redisService;

    @Value("${app.rate-limit.require-redis:false}")
    private boolean requireRedis;

    public RateLimitService(RedisService redisService) {
        this.redisService = redisService;
    }

    public void check(String scope, String key, int limit, Duration window) {
        String bucketKey = scope + ':' + (key == null || key.isBlank() ? "unknown" : key);
        Long distributedCount = redisService.increment("rate-limit:" + bucketKey, 1, window);
        if (distributedCount != null) {
            // Redis 的单线程命令语义保证同一键的计数递增具有原子性。
            if (distributedCount > limit) throw new BlogException(429, "请求过于频繁，请稍后再试");
            return;
        }
        if (requireRedis) {
            throw new BlogException(503, "安全限流服务暂不可用，请稍后再试");
        }

        // 本地兜底只保证单 JVM 内一致，多实例生产环境不应把它当作全局限流。
        long now = System.currentTimeMillis();
        long earliest = now - window.toMillis();
        Deque<Long> attempts = buckets.computeIfAbsent(bucketKey, ignored -> new ArrayDeque<>());
        synchronized (attempts) {
            while (!attempts.isEmpty() && attempts.peekFirst() < earliest) attempts.removeFirst();
            if (attempts.size() >= limit) throw new BlogException(429, "请求过于频繁，请稍后再试");
            attempts.addLast(now);
        }
        if (buckets.size() > 10_000) buckets.entrySet().removeIf(entry -> {
            Deque<Long> values = entry.getValue();
            synchronized (values) { return values.isEmpty() || values.peekLast() < now - Duration.ofHours(1).toMillis(); }
        });
    }

    public void clear(String scope, String key) {
        String bucketKey = scope + ':' + (key == null || key.isBlank() ? "unknown" : key);
        redisService.del("rate-limit:" + bucketKey);
        buckets.remove(bucketKey);
    }
}
