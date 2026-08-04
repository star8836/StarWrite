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

/**
 * JWT 会话 Cookie 的唯一读写入口。
 *
 * <p>Cookie 使用 HttpOnly、SameSite=Lax 和根路径；生产由配置启用 Secure。
 * 集中封装可确保登录、退出、改密和删号采用完全一致的失效规则。</p>
 */
@Service
public class AuthCookieService {
    public static final String COOKIE_NAME = "starwrite_session";

    @Value("${app.cookie-secure:false}")
    private boolean secure;

    @Value("${jwt.expiration:86400000}")
    private long expiration;

    public void set(HttpServletResponse response, String token) {
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, token)
                .httpOnly(true).secure(secure).sameSite("Lax").path("/")
                .maxAge(Duration.ofMillis(expiration)).build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    public void clear(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(COOKIE_NAME, "")
                .httpOnly(true).secure(secure).sameSite("Lax").path("/")
                .maxAge(Duration.ZERO).build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    public String resolve(HttpServletRequest request) {
        String authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (authorization != null && authorization.startsWith("Bearer ")) return authorization.substring(7);
        if (request.getCookies() == null) return null;
        return Arrays.stream(request.getCookies()).filter(cookie -> COOKIE_NAME.equals(cookie.getName()))
                .map(Cookie::getValue).findFirst().orElse(null);
    }
}
