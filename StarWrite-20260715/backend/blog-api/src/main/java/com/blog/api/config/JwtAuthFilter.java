package com.blog.api.config;

import com.blog.common.util.JwtUtil;
import com.blog.common.result.R;
import com.blog.api.service.AuthCookieService;
import com.blog.api.service.RateLimitService;
import com.blog.api.service.TokenSecurityService;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;

@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtUtil jwtUtil;
    private final AuthCookieService authCookieService;
    private final TokenSecurityService tokenSecurityService;
    private final RateLimitService rateLimitService;
    private final ObjectMapper objectMapper;

    @Value("${app.cors.allowed-origins:http://localhost:3000,http://127.0.0.1:3000}")
    private String allowedOrigins;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String token = authCookieService.resolve(request);
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        Claims claims = null;
        if (token != null && jwtUtil.isValid(token)) {
            Claims parsed = jwtUtil.parse(token);
            if (tokenSecurityService.isAllowed(parsed)) claims = parsed;
        }
        if (claims != null) {
            Long userId = Long.parseLong(claims.getSubject());
            String username = (String) claims.get("username");
            String role = (String) claims.get("role");
            com.blog.common.context.UserContext.set(userId, username, role);
        }

        try {
            if (claims == null && !isPublicRequest(request)) {
                writeError(response, 401, R.unauthorized("请先登录"));
                return;
            }
            if (isMutation(request) && !isTrustedOrigin(request)) {
                writeError(response, 403, R.forbidden("请求来源未获授权"));
                return;
            }
            if (claims != null && request.getRequestURI().startsWith("/api/v1/ai/")) {
                try {
                    rateLimitService.check("ai", claims.getSubject(), 60, Duration.ofMinutes(1));
                } catch (Exception exception) {
                    writeError(response, 429, R.fail(429, exception.getMessage()));
                    return;
                }
            }
            filterChain.doFilter(request, response);
        } finally {
            com.blog.common.context.UserContext.clear();
        }
    }

    private boolean isPublicRequest(HttpServletRequest request) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) return true;
        String method = request.getMethod();
        String path = request.getRequestURI();
        if (path.startsWith("/uploads/") || path.startsWith("/api-docs") || path.startsWith("/swagger-ui")) return "GET".equals(method);
        if (path.equals("/api/v1/auth/captcha") && "GET".equals(method)) return true;
        if ((path.equals("/api/v1/auth/login") || path.equals("/api/v1/auth/register") || path.equals("/api/v1/auth/logout")) && "POST".equals(method)) return true;
        if ((path.equals("/api/v1/users/reset-password-by-gesture") || path.equals("/api/v1/users/set-password-with-token")) && "POST".equals(method)) return true;
        if (!"GET".equals(method)) return false;
        if (path.equals("/api/v1/articles") || path.equals("/api/v1/articles/random") || path.equals("/api/v1/articles/search")) return true;
        if (path.matches("/api/v1/articles/\\d+(/tags)?")) return true;
        if (path.matches("/api/v1/articles/\\d+/comments") || path.matches("/api/v1/comments/\\d+/replies")) return true;
        if (path.equals("/api/v1/tags") || path.matches("/api/v1/tags/\\d+")) return true;
        if (path.equals("/api/v1/users/search") || path.matches("/api/v1/users/\\d+/(articles|profile|followers|following)")) return true;
        return false;
    }

    private boolean isMutation(HttpServletRequest request) {
        return !("GET".equals(request.getMethod()) || "HEAD".equals(request.getMethod()) || "OPTIONS".equals(request.getMethod()));
    }

    private boolean isTrustedOrigin(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin == null || origin.isBlank()) return true;
        return java.util.Arrays.stream(allowedOrigins.split(",")).map(String::trim).anyMatch(origin::equals);
    }

    private void writeError(HttpServletResponse response, int status, R<?> body) throws IOException {
        response.setStatus(status);
        response.setCharacterEncoding("UTF-8");
        response.setContentType("application/json;charset=UTF-8");
        objectMapper.writeValue(response.getWriter(), body);
    }
}
