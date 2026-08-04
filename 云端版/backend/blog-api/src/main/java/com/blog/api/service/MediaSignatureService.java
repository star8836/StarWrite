package com.blog.api.service;

import com.blog.dal.entity.ArticleEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Creates short-lived, article-scoped media URLs. The HMAC covers the file,
 * article, access scope, access version and expiry.
 */
@Service
public class MediaSignatureService {
    public static final String SCOPE_VISIBLE = "visible";
    public static final String SCOPE_FULL = "full";
    private static final Pattern UPLOAD_PATH =
            Pattern.compile("/uploads/([A-Za-z0-9._-]+)(?![A-Za-z0-9._?&=-])");

    private final byte[] secret;
    private final long ttlSeconds;
    private final Clock clock;

    @Autowired
    public MediaSignatureService(
            @Value("${app.media-signing-secret}") String secret,
            @Value("${app.media-signature-seconds:120}") long ttlSeconds) {
        this(secret, ttlSeconds, Clock.systemUTC());
    }

    MediaSignatureService(String secret, long ttlSeconds, Clock clock) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("app.media-signing-secret must not be empty");
        }
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.ttlSeconds = Math.max(15, Math.min(600, ttlSeconds));
        this.clock = clock;
    }

    public String signPath(String path, Long articleId, long accessVersion, String scope) {
        if (path == null || !path.startsWith("/uploads/")) return path;
        String fileName = path.substring("/uploads/".length()).split("\\?", 2)[0];
        if (!fileName.matches("[A-Za-z0-9._-]+")) return path;
        long expires = Instant.now(clock).getEpochSecond() + ttlSeconds;
        String signature = signature(fileName, articleId, scope, accessVersion, expires);
        return "/uploads/" + fileName
                + "?article=" + articleId
                + "&scope=" + scope
                + "&version=" + accessVersion
                + "&expires=" + expires
                + "&signature=" + signature;
    }

    public String signContent(String content, Long articleId, long accessVersion) {
        if (content == null || content.isBlank()) return content;
        Matcher matcher = UPLOAD_PATH.matcher(content);
        StringBuffer result = new StringBuffer();
        while (matcher.find()) {
            String signed = signPath("/uploads/" + matcher.group(1), articleId, accessVersion, SCOPE_FULL);
            matcher.appendReplacement(result, Matcher.quoteReplacement(signed));
        }
        matcher.appendTail(result);
        return result.toString();
    }

    public ArticleEntity signArticle(ArticleEntity payload, ArticleEntity accessArticle, boolean fullText) {
        if (payload == null || accessArticle == null) return payload;
        long version = normalizedVersion(accessArticle.getMediaAccessVersion());
        payload.setCoverImage(signPath(payload.getCoverImage(), accessArticle.getId(), version, SCOPE_VISIBLE));
        payload.setHistoryCoverImage(signPath(payload.getHistoryCoverImage(), accessArticle.getId(), version, SCOPE_VISIBLE));
        if (fullText) {
            payload.setContent(signContent(payload.getContent(), accessArticle.getId(), version));
            payload.setHistoryContent(signContent(payload.getHistoryContent(), accessArticle.getId(), version));
        }
        return payload;
    }

    public boolean verify(String fileName, Long articleId, String scope, Long accessVersion,
                          Long expires, String suppliedSignature) {
        if (fileName == null || articleId == null || accessVersion == null || expires == null
                || suppliedSignature == null || suppliedSignature.isBlank()
                || (!SCOPE_VISIBLE.equals(scope) && !SCOPE_FULL.equals(scope))) return false;
        long now = Instant.now(clock).getEpochSecond();
        if (expires < now || expires > now + 600) return false;
        String expected = signature(fileName, articleId, scope, accessVersion, expires);
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.US_ASCII),
                suppliedSignature.getBytes(StandardCharsets.US_ASCII));
    }

    public long remainingSeconds(Long expires) {
        if (expires == null) return 0;
        return Math.max(0, expires - Instant.now(clock).getEpochSecond());
    }

    public long normalizedVersion(Long value) {
        return value == null || value < 1 ? 1 : value;
    }

    private String signature(String fileName, Long articleId, String scope, long accessVersion, long expires) {
        String payload = fileName + "|" + articleId + "|" + scope + "|" + accessVersion + "|" + expires;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("Unable to sign media URL", exception);
        }
    }
}
