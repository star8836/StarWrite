package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.common.util.JwtUtil;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.UserMapper;
import com.blog.api.service.AuthCookieService;
import com.blog.api.service.AbusePreventionService;
import com.blog.api.service.EmailCodeService;
import com.blog.api.service.RateLimitService;
import com.blog.api.service.TokenSecurityService;
import com.blog.api.service.AccessBanService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.time.Duration;
import java.time.LocalDateTime;

/**
 * 注册、登录、退出和当前会话接口。
 *
 * <p>密码使用 BCrypt；登录成功后 JWT 只写入 HttpOnly Cookie。注册链路同时校验
 * 验证码、IP/设备配额，并在事务中创建用户和登记审计记录。</p>
 */
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final UserMapper userMapper;
    private final JwtUtil jwtUtil;
    private final AuthCookieService authCookieService;
    private final AbusePreventionService abusePreventionService;
    private final EmailCodeService emailCodeService;
    private final RateLimitService rateLimitService;
    private final TokenSecurityService tokenSecurityService;
    private final AccessBanService accessBanService;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    @PostMapping("/email-codes/register")
    public R<EmailCodeService.CodeIssued> requestRegistrationCode(@RequestBody EmailCodeRequest req,
                                                                  HttpServletRequest request) {
        String email = emailCodeService.normalizeEmail(req.getEmail());
        if (userMapper.selectCount(new LambdaQueryWrapper<UserEntity>().eq(UserEntity::getEmail, email)) > 0) {
            return R.fail("该邮箱已绑定其他账号");
        }
        return R.ok(emailCodeService.issue(EmailCodeService.Purpose.REGISTER, email, request));
    }

    @PostMapping("/email-codes/login")
    public R<EmailCodeService.CodeIssued> requestLoginCode(@RequestBody LoginRequest req,
                                                           HttpServletRequest request) {
        UserEntity user = authenticatePassword(req);
        if (user == null) return R.unauthorized("用户名或密码错误");
        if (user.getEmail() == null || user.getEmail().isBlank()) {
            return R.fail(409, "该账号尚未绑定邮箱，请先用密码登录后在个人设置中绑定");
        }
        return R.ok(emailCodeService.issue(EmailCodeService.Purpose.LOGIN, user.getEmail(), request));
    }

    @PostMapping("/email-codes/password-reset")
    public R<Map<String, Object>> requestPasswordResetCode(@RequestBody EmailCodeRequest req,
                                                            HttpServletRequest request) {
        String account = req.getAccount() == null ? "" : req.getAccount().trim();
        rateLimitService.check("password-reset-account", account.toLowerCase(), 5, Duration.ofHours(1));
        UserEntity user = findByAccount(account);
        if (user == null || user.getEmail() == null || user.getEmail().isBlank()) {
            // Do not disclose whether an account exists or has an email.
            return R.ok(Map.of(
                    "message", "如果账号与邮箱匹配，验证码邮件会在几分钟内送达",
                    "maskedEmail", "已登记邮箱",
                    "expiresIn", 600,
                    "resendAfter", 60));
        }
        EmailCodeService.CodeIssued issued =
                emailCodeService.issue(EmailCodeService.Purpose.PASSWORD_RESET, user.getEmail(), request);
        return R.ok(Map.of(
                "message", "如果账号与邮箱匹配，验证码邮件会在几分钟内送达",
                "maskedEmail", issued.maskedEmail(),
                "expiresIn", issued.expiresIn(),
                "resendAfter", issued.resendAfter(),
                "developmentCode", issued.developmentCode() == null ? "" : issued.developmentCode()));
    }

    @PostMapping("/register")
    @Transactional
    public R<Map<String, Object>> register(@RequestBody RegisterRequest req, HttpServletRequest request, HttpServletResponse response) {
        // 先限流、再验证一次性邮箱验证码，把昂贵的 BCrypt 与数据库写入留给合法请求。
        String remoteAddress = request.getRemoteAddr();
        rateLimitService.check("register-ip", remoteAddress, 10, Duration.ofHours(1));
        if (req.getUsername() == null || !req.getUsername().matches("^[A-Za-z0-9]+$")) {
            return R.fail("账号只能由英文字母和数字组成");
        }
        if (req.getUsername().length() < 3 || req.getUsername().length() > 32) return R.fail("账号长度应为 3-32 位");
        if (req.getPassword() == null || req.getPassword().length() < 8 || req.getPassword().length() > 72) return R.fail("密码长度应为 8-72 位");
        if (req.getNickname() != null && req.getNickname().length() > 50) return R.fail("用户名不能超过 50 个字符");
        String normalizedEmail = emailCodeService.normalizeEmail(req.getEmail());
        if (normalizedEmail.isBlank()) return R.fail("请填写并验证邮箱");
        try {
            abusePreventionService.checkRegistration(remoteAddress, request.getHeader("X-Device-Id"));
        } catch (AbusePreventionService.QuotaExceededException exception) {
            return R.fail(429, exception.getMessage());
        }
        // 检查账号是否已存在（username 字段作为登录账号，必须唯一）
        Long count = userMapper.selectCount(new LambdaQueryWrapper<UserEntity>()
                .eq(UserEntity::getUsername, req.getUsername()));
        if (count > 0) {
            return R.fail("账号已存在");
        }
        if (userMapper.selectCount(new LambdaQueryWrapper<UserEntity>().eq(UserEntity::getEmail, normalizedEmail)) > 0) {
            return R.fail("该邮箱已绑定其他账号");
        }
        emailCodeService.verifyAndConsume(EmailCodeService.Purpose.REGISTER, normalizedEmail, req.getEmailCode());
        UserEntity user = new UserEntity();
        user.setUsername(req.getUsername()); // 登录用账号，唯一
        user.setPasswordHash(passwordEncoder.encode(req.getPassword()));
        user.setEmail(normalizedEmail);
        user.setEmailVerifiedAt(LocalDateTime.now());
        // 昵称：如果传了就用，没传则默认用账号名（允许重复）
        user.setNickname(req.getNickname() != null && !req.getNickname().isBlank() ? req.getNickname() : req.getUsername());
        user.setAvatar(req.getAvatar() != null && !req.getAvatar().isBlank() ? req.getAvatar() : null);
        // 设置默认值，避免字段为 null 导致数据库报错
        user.setRole("user");
        user.setIsBanned(false);
        user.setIsMuted(false);
        user.setShowBadge(true);
        userMapper.insert(user);
        abusePreventionService.recordRegistration(
                user.getId(), remoteAddress, request.getHeader("X-Device-Id"));

        sanitizeUser(user);

        String token = jwtUtil.generate(user.getId(), user.getUsername(), user.getRole());
        authCookieService.set(response, token);
        accessBanService.recordIdentity(user.getId(), request);
        return R.ok(Map.of("user", user));
    }

    @PostMapping("/login")
    public R<Map<String, Object>> login(@RequestBody LoginRequest req, HttpServletRequest request, HttpServletResponse response) {
        String accountKey = String.valueOf(req.getUsername()).toLowerCase();
        rateLimitService.check("login-ip", request.getRemoteAddr(), 30, Duration.ofMinutes(10));
        rateLimitService.check("login-account", accountKey, 10, Duration.ofMinutes(10));
        UserEntity user = authenticatePassword(req);
        if (user == null) {
            return R.unauthorized("用户名或密码错误");
        }
        // 检查是否被封禁
        if (Boolean.TRUE.equals(user.getIsBanned())) {
            if (user.getBannedUntil() != null && !user.getBannedUntil().isAfter(LocalDateTime.now())) {
                user.setIsBanned(false);
                user.setBannedUntil(null);
                userMapper.updateById(user);
            } else {
                return R.fail(user.getBannedUntil() == null ? "您的账号已被永久封禁" : "您的账号已被封禁至 " + user.getBannedUntil());
            }
        }
        boolean hasEmail = user.getEmail() != null && !user.getEmail().isBlank();
        boolean trustedDevice = hasEmail && emailCodeService.isTrustedLoginDevice(
                user.getId(), request.getHeader("X-Device-Id"));
        if (hasEmail && !trustedDevice) {
            if (req.getEmailCode() == null || req.getEmailCode().isBlank()) {
                EmailCodeService.CodeIssued issued =
                        emailCodeService.issue(EmailCodeService.Purpose.LOGIN, user.getEmail(), request);
                Map<String, Object> challenge = new java.util.HashMap<>();
                challenge.put("verificationRequired", true);
                challenge.put("maskedEmail", issued.maskedEmail());
                challenge.put("expiresIn", issued.expiresIn());
                challenge.put("resendAfter", issued.resendAfter());
                if (issued.developmentCode() != null) challenge.put("developmentCode", issued.developmentCode());
                return R.ok(challenge);
            }
            emailCodeService.verifyAndConsume(EmailCodeService.Purpose.LOGIN, user.getEmail(), req.getEmailCode());
            emailCodeService.trustLoginDevice(user.getId(), request.getHeader("X-Device-Id"));
            if (user.getEmailVerifiedAt() == null) {
                user.setEmailVerifiedAt(LocalDateTime.now());
                userMapper.updateById(user);
            }
        }
        String token = jwtUtil.generate(user.getId(), user.getUsername(), user.getRole());
        rateLimitService.clear("login-account", accountKey);
        authCookieService.set(response, token);
        accessBanService.recordIdentity(user.getId(), request);
        sanitizeUser(user);
        Map<String, Object> result = new java.util.HashMap<>();
        result.put("user", user);
        result.put("emailBindingRequired", !hasEmail);
        return R.ok(result);
    }

    @PostMapping("/password-reset")
    public R<Void> resetPasswordByEmail(@RequestBody PasswordResetRequest req) {
        UserEntity user = findByAccount(req.getAccount());
        if (user == null || user.getEmail() == null || user.getEmail().isBlank()) {
            return R.fail("账号、验证码或邮箱不匹配");
        }
        if (req.getNewPassword() == null || req.getNewPassword().length() < 8 || req.getNewPassword().length() > 72) {
            return R.fail("新密码长度应为 8-72 位");
        }
        emailCodeService.verifyAndConsume(
                EmailCodeService.Purpose.PASSWORD_RESET, user.getEmail(), req.getEmailCode());
        user.setPasswordHash(passwordEncoder.encode(req.getNewPassword()));
        user.setPasswordResetToken(null);
        user.setPasswordResetExpire(null);
        userMapper.updateById(user);
        tokenSecurityService.revokeAll(user.getId());
        return R.ok();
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

    /**
     * Public, quiet session probe. Anonymous visitors receive 200 + null so
     * expected guest traffic no longer pollutes 401 monitoring.
     */
    @GetMapping("/session")
    public R<UserEntity> session() {
        Long userId = UserContext.getUserId();
        if (userId == null) return R.ok(null);
        UserEntity user = userMapper.selectById(userId);
        if (user == null) return R.ok(null);
        sanitizeUser(user);
        return R.ok(user);
    }

    private void sanitizeUser(UserEntity user) {
        user.setPasswordHash(null);
        user.setGesturePattern(null);
        user.setPasswordResetToken(null);
        user.setPasswordResetExpire(null);
    }

    private UserEntity authenticatePassword(LoginRequest req) {
        if (req == null || req.getUsername() == null || req.getPassword() == null) return null;
        UserEntity user = userMapper.selectOne(new LambdaQueryWrapper<UserEntity>()
                .eq(UserEntity::getUsername, req.getUsername()));
        return user != null && passwordEncoder.matches(req.getPassword(), user.getPasswordHash()) ? user : null;
    }

    private UserEntity findByAccount(String account) {
        if (account == null || account.isBlank()) return null;
        String normalized = account.trim().toLowerCase();
        return userMapper.selectOne(new LambdaQueryWrapper<UserEntity>()
                .eq(UserEntity::getUsername, account.trim())
                .or()
                .eq(UserEntity::getEmail, normalized)
                .last("LIMIT 1"));
    }

    @Data
    public static class RegisterRequest {
        private String username;
        private String password;
        private String nickname;
        private String email;
        private String avatar;
        private String emailCode;
    }

    @Data
    public static class LoginRequest {
        private String username;
        private String password;
        private String emailCode;
    }

    @Data
    public static class EmailCodeRequest {
        private String email;
        private String account;
    }

    @Data
    public static class PasswordResetRequest {
        private String account;
        private String emailCode;
        private String newPassword;
    }
}
