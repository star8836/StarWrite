package com.blog.api.service;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Arrays;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * 验证码浏览器标识管理。
 *
 * <p>为每个浏览器签发独立 HttpOnly Cookie，使验证码同时绑定 challengeId、
 * 客户端标识和来源地址，降低验证码被跨会话转用的风险。</p>
 */
@Service
public class CaptchaClientService {
    private static final String COOKIE_NAME = "starwrite_captcha_client";
    private static final Pattern VALID_ID = Pattern.compile("^[A-Za-z0-9_-]{20,64}$");

    @Value("${app.cookie-secure:false}")
    private boolean secure;

    public String resolve(HttpServletRequest request, HttpServletResponse response) {
        String existing = findCookie(request);
        if (existing != null) return existing;

        String clientId = UUID.randomUUID().toString();
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, clientId)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .path("/api/v1/auth")
                .maxAge(Duration.ofDays(365))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        return clientId;
    }

    private String findCookie(HttpServletRequest request) {
        if (request.getCookies() == null) return null;
        return Arrays.stream(request.getCookies())
                .filter(cookie -> COOKIE_NAME.equals(cookie.getName()))
                .map(Cookie::getValue)
                .filter(value -> value != null && VALID_ID.matcher(value).matches())
                .findFirst()
                .orElse(null);
    }
}
