package com.blog.api.controller;

import com.blog.api.service.MediaSignatureService;
import com.blog.common.context.UserContext;
import com.blog.dal.entity.ArticleEntity;
import com.blog.service.ArticleAccessService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Streams uploaded media, including single-range video requests. Article media
 * is checked on every request. Only valid short-lived, versioned URLs may use
 * public caching; unsigned article URLs are live-authorized and use no-store.
 */
@RestController
public class MediaController {
    private final JdbcTemplate jdbc;
    private final ArticleAccessService articleAccessService;
    private final MediaSignatureService mediaSignatureService;

    public MediaController(JdbcTemplate jdbc, ArticleAccessService articleAccessService,
                           MediaSignatureService mediaSignatureService) {
        this.jdbc = jdbc;
        this.articleAccessService = articleAccessService;
        this.mediaSignatureService = mediaSignatureService;
    }

    @Value("${app.upload-dir:uploads}")
    private String uploadDir;

    @Value("${app.media-cache-seconds:604800}")
    private long mediaCacheSeconds;

    @GetMapping("/uploads/{fileName:.+}")
    public ResponseEntity<StreamingResponseBody> media(
            @PathVariable String fileName,
            @RequestHeader(value = HttpHeaders.RANGE, required = false) String rangeHeader,
            @RequestParam(required = false) Long article,
            @RequestParam(required = false) String scope,
            @RequestParam(required = false) Long version,
            @RequestParam(required = false) Long expires,
            @RequestParam(required = false) String signature) throws IOException {
        Path root = Paths.get(uploadDir).toAbsolutePath().normalize();
        Path file = root.resolve(fileName).normalize();
        if (!file.startsWith(root) || !Files.isRegularFile(file)) {
            return ResponseEntity.notFound().build();
        }

        MediaAccess access = authorize(fileName, "/uploads/" + fileName,
                article, scope, version, expires, signature);
        if (!access.allowed()) return ResponseEntity.status(HttpStatus.FORBIDDEN).build();

        long fileLength = Files.size(file);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(detectMediaType(file));
        headers.set(HttpHeaders.ACCEPT_RANGES, "bytes");
        headers.setCacheControl(access.publicCache()
                ? CacheControl.maxAge(Duration.ofSeconds(Math.max(0,
                        Math.min(mediaCacheSeconds, access.maxAgeSeconds())))).cachePublic()
                : CacheControl.noStore());
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + file.getFileName() + "\"");

        long start = 0;
        long end = fileLength - 1;
        HttpStatus status = HttpStatus.OK;
        if (rangeHeader != null && !rangeHeader.isBlank()) {
            long[] range = parseSingleRange(rangeHeader, fileLength);
            if (range == null) {
                return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                        .header(HttpHeaders.CONTENT_RANGE, "bytes */" + fileLength)
                        .build();
            }
            start = range[0];
            end = range[1];
            status = HttpStatus.PARTIAL_CONTENT;
            headers.set(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + fileLength);
        }
        long responseLength = end - start + 1;
        headers.setContentLength(responseLength);
        long streamStart = start;
        StreamingResponseBody body = output -> {
            try (var input = Files.newInputStream(file)) {
                input.skipNBytes(streamStart);
                byte[] buffer = new byte[64 * 1024];
                long remaining = responseLength;
                while (remaining > 0) {
                    int read = input.read(buffer, 0, (int) Math.min(buffer.length, remaining));
                    if (read < 0) break;
                    output.write(buffer, 0, read);
                    remaining -= read;
                }
            } catch (IOException exception) {
                // Browsers routinely cancel an old range request while seeking.
                // That is not a server failure and the response is already committed.
                if (!isClientDisconnect(exception)) throw exception;
            }
        };
        return new ResponseEntity<>(body, headers, status);
    }

    private boolean isClientDisconnect(Throwable throwable) {
        Throwable current = throwable;
        while (current != null) {
            String message = current.getMessage();
            if (message != null) {
                String normalized = message.toLowerCase(java.util.Locale.ROOT);
                if (normalized.contains("connection reset")
                        || normalized.contains("broken pipe")
                        || normalized.contains("abort")) return true;
            }
            current = current.getCause();
        }
        return false;
    }

    private MediaAccess authorize(String fileName, String path, Long article, String scope,
                                  Long version, Long expires, String signature) {
        Set<Long> coverArticleIds = new LinkedHashSet<>(ids(
                "SELECT id FROM article WHERE cover_image=? OR history_cover_image=? "
                        + "UNION SELECT article_id FROM article_version WHERE cover_image=?",
                path, path, path));
        Set<Long> bodyArticleIds = new LinkedHashSet<>(ids(
                "SELECT id FROM article WHERE content LIKE ? OR history_content LIKE ? "
                        + "UNION SELECT article_id FROM article_version WHERE content LIKE ?",
                "%" + path + "%", "%" + path + "%", "%" + path + "%"));

        boolean hasSignatureParameters = article != null || scope != null || version != null
                || expires != null || signature != null;
        if (hasSignatureParameters) {
            boolean referenced = MediaSignatureService.SCOPE_VISIBLE.equals(scope)
                    ? coverArticleIds.contains(article)
                    : MediaSignatureService.SCOPE_FULL.equals(scope) && bodyArticleIds.contains(article);
            if (!referenced || !mediaSignatureService.verify(
                    fileName, article, scope, version, expires, signature)) {
                return MediaAccess.denied();
            }
            try {
                ArticleEntity allowed = MediaSignatureService.SCOPE_FULL.equals(scope)
                        ? articleAccessService.requireFull(article, UserContext.getUserId(), UserContext.getRole())
                        : articleAccessService.requireVisible(
                                article, UserContext.getUserId(), UserContext.getRole()).getArticle();
                if (mediaSignatureService.normalizedVersion(allowed.getMediaAccessVersion()) != version) {
                    return MediaAccess.denied();
                }
                boolean publicArticle = "public".equals(allowed.getVisibility())
                        && "public".equals(allowed.getPublishScope())
                        && "published".equals(allowed.getStatus())
                        && "approved".equals(allowed.getModerationStatus());
                return new MediaAccess(true, publicArticle,
                        publicArticle ? mediaSignatureService.remainingSeconds(expires) : 0);
            } catch (RuntimeException ignored) {
                return MediaAccess.denied();
            }
        }

        // Avatars and active group covers are genuinely public resources.
        String legacyAbsoluteSuffix = "%" + path;
        if (count("SELECT COUNT(*) FROM user WHERE avatar=? OR avatar LIKE ?", path, legacyAbsoluteSuffix) > 0
                || count("SELECT COUNT(*) FROM user_group WHERE (cover_image=? OR cover_image LIKE ?) AND status='active'",
                path, legacyAbsoluteSuffix) > 0) {
            return new MediaAccess(true, true, mediaCacheSeconds);
        }

        Long userId = UserContext.getUserId();
        String role = UserContext.getRole();
        for (Long articleId : coverArticleIds) {
            try {
                articleAccessService.requireVisible(articleId, userId, role);
                return new MediaAccess(true, false, 0);
            } catch (RuntimeException ignored) {
                // Try any other article referencing the same file.
            }
        }
        for (Long articleId : bodyArticleIds) {
            try {
                articleAccessService.requireFull(articleId, userId, role);
                return new MediaAccess(true, false, 0);
            } catch (RuntimeException ignored) {
                // Try any other article referencing the same file.
            }
        }

        // New uploads remain previewable by their uploader and administrators.
        boolean ownsUpload = userId != null && count(
                "SELECT COUNT(*) FROM media_upload WHERE path=? AND user_id=? AND status='active'",
                path, userId) > 0;
        return new MediaAccess(ownsUpload || "admin".equals(role), false, 0);
    }

    private long count(String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    private List<Long> ids(String sql, Object... args) {
        return jdbc.query(sql, (result, row) -> result.getLong(1), args);
    }

    private record MediaAccess(boolean allowed, boolean publicCache, long maxAgeSeconds) {
        private static MediaAccess denied() {
            return new MediaAccess(false, false, 0);
        }
    }

    private MediaType detectMediaType(Path file) {
        try {
            String detected = Files.probeContentType(file);
            if (detected != null) return MediaType.parseMediaType(detected);
        } catch (Exception ignored) {
            // Extension fallback below.
        }
        String name = file.getFileName().toString().toLowerCase();
        if (name.endsWith(".mp4")) return MediaType.valueOf("video/mp4");
        if (name.endsWith(".webm")) return MediaType.valueOf("video/webm");
        if (name.endsWith(".mov")) return MediaType.valueOf("video/quicktime");
        return MediaType.APPLICATION_OCTET_STREAM;
    }

    private long[] parseSingleRange(String header, long length) {
        if (!header.startsWith("bytes=") || header.contains(",")) return null;
        String value = header.substring(6).trim();
        int dash = value.indexOf('-');
        if (dash < 0) return null;
        try {
            if (dash == 0) {
                long suffix = Long.parseLong(value.substring(1));
                if (suffix <= 0) return null;
                return new long[]{Math.max(0, length - suffix), length - 1};
            }
            long start = Long.parseLong(value.substring(0, dash));
            long end = dash == value.length() - 1
                    ? length - 1 : Long.parseLong(value.substring(dash + 1));
            if (start < 0 || start >= length || end < start) return null;
            return new long[]{start, Math.min(end, length - 1)};
        } catch (NumberFormatException ignored) {
            return null;
        }
    }
}
