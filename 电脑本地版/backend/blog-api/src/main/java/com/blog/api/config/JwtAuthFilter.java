package com.blog.api.config;

import com.blog.common.util.JwtUtil;
import com.blog.common.result.R;
import com.blog.api.service.AuthCookieService;
import com.blog.api.service.RateLimitService;
import com.blog.api.service.TokenSecurityService;
import com.blog.api.service.AccessBanService;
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
/**
 * API 请求的统一安全入口。
 *
 * <p>过滤顺序为：解析 HttpOnly Cookie/JWT -> 校验令牌撤销状态 -> 写入
 * {@code UserContext} -> 检查公开路由、写请求来源和 AI 限流 -> 进入控制器。
 * 控制器和 Service 因此只需从 {@code UserContext} 读取当前用户，不必重复解析 JWT。</p>
 */
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtUtil jwtUtil;
    private final AuthCookieService authCookieService;
    private final TokenSecurityService tokenSecurityService;
    private final RateLimitService rateLimitService;
    private final AccessBanService accessBanService;
    private final ObjectMapper objectMapper;

    @Value("${app.cors.allowed-origins:http://localhost:3000,http://127.0.0.1:3000}")
    private String allowedOrigins;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        // 登录令牌优先从服务端设置的 HttpOnly Cookie 中读取，前端请求必须携带 credentials。
        String token = authCookieService.resolve(request);
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        String blockedReason = accessBanService.blockedReason(request);
        if (blockedReason != null) {
            writeError(response, 403, R.forbidden(blockedReason));
            return;
        }
        Claims claims = null;
        if (token != null && jwtUtil.isValid(token)) {
            Claims parsed = jwtUtil.parse(token);
            if (tokenSecurityService.isAllowed(parsed)) claims = parsed;
        }
        if (claims != null) {
            // UserContext 基于 ThreadLocal；只在本次请求线程内暴露身份信息。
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
            // JWT Cookie 会被浏览器自动携带，因此所有写操作还要验证 Origin，降低跨站请求风险。
            if (isMutation(request) && !isTrustedOrigin(request)) {
                writeError(response, 403, R.forbidden("请求来源未获授权"));
                return;
            }
            applyGeneralRateLimit(request, claims);
            // AI 接口成本和延迟较高，按登录用户单独限流，避免普通业务接口受到影响。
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
            // Servlet 线程会被线程池复用；无论控制器成功还是抛错都必须清空身份，防止串号。
            com.blog.common.context.UserContext.clear();
        }
    }

    private boolean isPublicRequest(HttpServletRequest request) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) return true;
        String method = request.getMethod();
        String path = request.getRequestURI();
        if (path.startsWith("/uploads/") || path.startsWith("/api-docs") || path.startsWith("/swagger-ui")) {
            return "GET".equals(method) || "HEAD".equals(method);
        }
        if ((path.equals("/api/v1/auth/login") ||
                path.equals("/api/v1/auth/register") ||
                path.equals("/api/v1/auth/logout") ||
                path.equals("/api/v1/auth/password-reset") ||
                path.startsWith("/api/v1/auth/email-codes/")) && "POST".equals(method)) return true;
        if (path.equals("/api/v1/auth/session") && "GET".equals(method)) return true;
        if (!"GET".equals(method)) return false;
        if (path.equals("/api/v1/articles") || path.equals("/api/v1/articles/random") ||
                path.equals("/api/v1/articles/random-page") || path.equals("/api/v1/articles/search")) return true;
        if (path.matches("/api/v1/articles/\\d+(/tags|/versions)?")) return true;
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

    private void applyGeneralRateLimit(HttpServletRequest request, Claims claims) {
        String path = request.getRequestURI();
        String actor = claims == null ? request.getRemoteAddr() : claims.getSubject();
        if (path.contains("/search") || path.equals("/api/v1/articles") ||
                path.equals("/api/v1/articles/random") || path.equals("/api/v1/articles/random-page")) {
            rateLimitService.check("read", actor, 120, Duration.ofMinutes(1));
        }
        if (isMutation(request)) {
            int limit = path.contains("/messages") || path.contains("/comments") ? 30 : 60;
            rateLimitService.check("write", actor, limit, Duration.ofMinutes(1));
        }
    }

    private void writeError(HttpServletResponse response, int status, R<?> body) throws IOException {
        response.setStatus(status);
        response.setCharacterEncoding("UTF-8");
        response.setContentType("application/json;charset=UTF-8");
        objectMapper.writeValue(response.getWriter(), body);
    }
}
