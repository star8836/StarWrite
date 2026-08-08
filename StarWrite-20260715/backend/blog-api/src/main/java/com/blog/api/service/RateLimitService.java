package com.blog.api.service;

import com.blog.common.exception.BlogException;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class RateLimitService {
    private final Map<String, Deque<Long>> buckets = new ConcurrentHashMap<>();

    public void check(String scope, String key, int limit, Duration window) {
        String bucketKey = scope + ':' + (key == null || key.isBlank() ? "unknown" : key);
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
        buckets.remove(scope + ':' + (key == null || key.isBlank() ? "unknown" : key));
    }
}
