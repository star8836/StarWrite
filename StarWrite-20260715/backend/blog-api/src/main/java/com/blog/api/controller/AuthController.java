package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.common.util.JwtUtil;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.UserMapper;
import com.blog.api.service.CaptchaService;
import com.blog.api.service.CaptchaClientService;
import com.blog.api.service.AuthCookieService;
import com.blog.api.service.RateLimitService;
import com.blog.api.service.TokenSecurityService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.time.Duration;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final UserMapper userMapper;
    private final JwtUtil jwtUtil;
    private final CaptchaService captchaService;
    private final CaptchaClientService captchaClientService;
    private final AuthCookieService authCookieService;
    private final RateLimitService rateLimitService;
    private final TokenSecurityService tokenSecurityService;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    @GetMapping("/captcha")
    public R<CaptchaService.CaptchaPayload> captcha(HttpServletRequest request, HttpServletResponse response) {
        try {
            String clientId = captchaClientService.resolve(request, response);
            return R.ok(captchaService.issue(clientId, request.getRemoteAddr()));
        } catch (IllegalStateException exception) {
            return R.fail(429, exception.getMessage());
        }
    }

    @PostMapping("/register")
    public R<Map<String, Object>> register(@RequestBody RegisterRequest req, HttpServletRequest request, HttpServletResponse response) {
        try {
            String clientId = captchaClientService.resolve(request, response);
            if (!captchaService.verify(req.getCaptchaId(), req.getCaptchaAnswer(), clientId, request.getRemoteAddr())) {
                return R.fail("验证码错误或已失效，请刷新后重试");
            }
        } catch (IllegalStateException exception) {
            return R.fail(429, exception.getMessage());
        }
        if (req.getUsername() == null || !req.getUsername().matches("^[A-Za-z0-9]+$")) {
            return R.fail("账号只能由英文字母和数字组成");
        }
        if (req.getUsername().length() < 3 || req.getUsername().length() > 32) return R.fail("账号长度应为 3-32 位");
        if (req.getPassword() == null || req.getPassword().length() < 8 || req.getPassword().length() > 72) return R.fail("密码长度应为 8-72 位");
        if (req.getNickname() != null && req.getNickname().length() > 50) return R.fail("用户名不能超过 50 个字符");
        // 检查账号是否已存在（username 字段作为登录账号，必须唯一）
        Long count = userMapper.selectCount(new LambdaQueryWrapper<UserEntity>()
                .eq(UserEntity::getUsername, req.getUsername()));
        if (count > 0) {
            return R.fail("账号已存在");
        }
        UserEntity user = new UserEntity();
        user.setUsername(req.getUsername()); // 登录用账号，唯一
        user.setPasswordHash(passwordEncoder.encode(req.getPassword()));
        if (req.getEmail() != null && !req.getEmail().isBlank()) {
            user.setEmail(req.getEmail());
        } else {
            user.setEmail(null);
        }
        // 昵称：如果传了就用，没传则默认用账号名（允许重复）
        user.setNickname(req.getNickname() != null && !req.getNickname().isBlank() ? req.getNickname() : req.getUsername());
        user.setAvatar(req.getAvatar() != null && !req.getAvatar().isBlank() ? req.getAvatar() : null);
        // 设置默认值，避免字段为 null 导致数据库报错
        user.setRole("user");
        user.setIsBanned(false);
        user.setIsMuted(false);
        user.setShowBadge(true);
        userMapper.insert(user);

        sanitizeUser(user);

        String token = jwtUtil.generate(user.getId(), user.getUsername(), user.getRole());
        authCookieService.set(response, token);
        return R.ok(Map.of("user", user));
    }

    @PostMapping("/login")
    public R<Map<String, Object>> login(@RequestBody LoginRequest req, HttpServletRequest request, HttpServletResponse response) {
        String accountKey = String.valueOf(req.getUsername()).toLowerCase();
        rateLimitService.check("login-ip", request.getRemoteAddr(), 30, Duration.ofMinutes(10));
        rateLimitService.check("login-account", accountKey, 10, Duration.ofMinutes(10));
        UserEntity user = userMapper.selectOne(
                new LambdaQueryWrapper<UserEntity>()
                        .eq(UserEntity::getUsername, req.getUsername()));
        if (user == null || !passwordEncoder.matches(req.getPassword(), user.getPasswordHash())) {
            return R.unauthorized("用户名或密码错误");
        }
        // 检查是否被封禁
        if (user.getIsBanned() != null && user.getIsBanned()) {
            return R.fail("您的账号已被封禁");
        }
        String token = jwtUtil.generate(user.getId(), user.getUsername(), user.getRole());
        rateLimitService.clear("login-account", accountKey);
        authCookieService.set(response, token);
        sanitizeUser(user);
        return R.ok(Map.of("user", user));
    }

    @PostMapping("/logout")
    public R<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        String token = authCookieService.resolve(request);
        if (token != null && jwtUtil.isValid(token)) tokenSecurityService.revoke(jwtUtil.parse(token));
        authCookieService.clear(response);
        return R.ok();
    }

    @GetMapping("/me")
    public R<UserEntity> me() {
        UserEntity user = userMapper.selectById(UserContext.getUserId());
        if (user == null) return R.unauthorized("未登录");
        sanitizeUser(user);
        return R.ok(user);
    }

    private void sanitizeUser(UserEntity user) {
        user.setPasswordHash(null);
        user.setGesturePattern(null);
        user.setPasswordResetToken(null);
        user.setPasswordResetExpire(null);
    }

    @Data
    public static class RegisterRequest {
        private String username;
        private String password;
        private String nickname;
        private String email;
        private String avatar;
        private String captchaId;
        private String captchaAnswer;
    }

    @Data
    public static class LoginRequest {
        private String username;
        private String password;
    }
}
