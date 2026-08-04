package com.blog.api.service;

import org.junit.jupiter.api.Test;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class MediaSignatureServiceTest {
    private static final Instant NOW = Instant.parse("2026-07-29T10:00:00Z");

    @Test
    void signatureCoversFileArticleScopeVersionAndExpiry() {
        MediaSignatureService service = serviceAt(NOW);
        Map<String, String> query = query(service.signPath(
                "/uploads/example.mp4", 42L, 7L, MediaSignatureService.SCOPE_FULL));

        assertTrue(service.verify("example.mp4", 42L, "full", 7L,
                Long.valueOf(query.get("expires")), query.get("signature")));
        assertFalse(service.verify("other.mp4", 42L, "full", 7L,
                Long.valueOf(query.get("expires")), query.get("signature")));
        assertFalse(service.verify("example.mp4", 43L, "full", 7L,
                Long.valueOf(query.get("expires")), query.get("signature")));
        assertFalse(service.verify("example.mp4", 42L, "visible", 7L,
                Long.valueOf(query.get("expires")), query.get("signature")));
        assertFalse(service.verify("example.mp4", 42L, "full", 8L,
                Long.valueOf(query.get("expires")), query.get("signature")));
    }

    @Test
    void expiredAndForgedSignaturesAreRejected() {
        MediaSignatureService issuer = serviceAt(NOW);
        Map<String, String> query = query(issuer.signPath(
                "/uploads/example.jpg", 5L, 2L, MediaSignatureService.SCOPE_VISIBLE));
        long expires = Long.parseLong(query.get("expires"));

        MediaSignatureService expiredVerifier = serviceAt(NOW.plusSeconds(121));
        assertFalse(expiredVerifier.verify("example.jpg", 5L, "visible", 2L,
                expires, query.get("signature")));
        assertFalse(issuer.verify("example.jpg", 5L, "visible", 2L,
                expires, query.get("signature") + "forged"));
    }

    @Test
    void contentUrlsAreShortLivedAndArticleScoped() {
        MediaSignatureService service = serviceAt(NOW);
        String signed = service.signContent(
                "before [[image:/uploads/a.png]] [[video:/uploads/b.mp4|poster:/uploads/p.jpg]]",
                9L, 3L);

        assertEquals(3, signed.split("article=9", -1).length - 1);
        assertEquals(3, signed.split("version=3", -1).length - 1);
        assertFalse(signed.contains("[[image:/uploads/a.png]]"));
    }

    private MediaSignatureService serviceAt(Instant instant) {
        return new MediaSignatureService("test-signing-secret", 120,
                Clock.fixed(instant, ZoneOffset.UTC));
    }

    private Map<String, String> query(String url) {
        String raw = URI.create("http://localhost" + url).getRawQuery();
        return Arrays.stream(raw.split("&"))
                .map(pair -> pair.split("=", 2))
                .collect(Collectors.toMap(pair -> pair[0], pair -> pair[1]));
    }
}
