package com.blog.api.config;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.dal.entity.UserEntity;
import com.blog.dal.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class AdminBootstrap implements ApplicationRunner {
    private final UserMapper userMapper;

    @Value("${app.admin-username:}")
    private String adminUsername;

    @Override
    public void run(ApplicationArguments args) {
        if (adminUsername == null || adminUsername.isBlank()) return;
        UserEntity user = userMapper.selectOne(new LambdaQueryWrapper<UserEntity>().eq(UserEntity::getUsername, adminUsername.trim()));
        if (user == null) {
            log.warn("ADMIN_USERNAME 指定的账号尚不存在：{}", adminUsername);
            return;
        }
        if (!"admin".equals(user.getRole())) {
            user.setRole("admin");
            userMapper.updateById(user);
            log.info("已按 ADMIN_USERNAME 提升管理员账号：{}", adminUsername);
        }
    }
}
