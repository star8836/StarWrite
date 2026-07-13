package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.common.util.JwtUtil;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.UserMapper;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final UserMapper userMapper;
    private final JwtUtil jwtUtil;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    @PostMapping("/register")
    public R<Map<String, Object>> register(@RequestBody RegisterRequest req) {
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
        // 设置默认值，避免字段为 null 导致数据库报错
        user.setRole("user");
        user.setIsBanned(false);
        user.setIsMuted(false);
        user.setShowBadge(true);
        // 第一个注册用户设为管理员
        Long totalUsers = userMapper.selectCount(null);
        user.setRole(totalUsers == 0 ? "admin" : "user");
        userMapper.insert(user);

        user.setPasswordHash(null);

        String token = jwtUtil.generate(user.getId(), user.getUsername(), user.getRole());
        return R.ok(Map.of("token", token, "user", user));
    }

    @PostMapping("/login")
    public R<Map<String, Object>> login(@RequestBody LoginRequest req) {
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
        user.setPasswordHash(null);
        return R.ok(Map.of("token", token, "user", user));
    }

    @GetMapping("/me")
    public R<UserEntity> me() {
        UserEntity user = userMapper.selectById(UserContext.getUserId());
        if (user == null) return R.unauthorized("未登录");
        user.setPasswordHash(null);
        return R.ok(user);
    }

    @Data
    public static class RegisterRequest {
        private String username;
        private String password;
        private String nickname;
        private String email;
    }

    @Data
    public static class LoginRequest {
        private String username;
        private String password;
    }
}
