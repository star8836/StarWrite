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

/**
 * 启动期管理员引导器。
 *
 * <p>仅当环境变量配置了管理员用户名时才执行，只提升已经存在的账号，
 * 不在源码中创建带默认密码的高权限用户。</p>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AdminBootstrap implements ApplicationRunner {
    private final UserMapper userMapper;

    @Value("${app.admin-username:}")
    private String adminUsername;

    @Override
    public void run(ApplicationArguments args) {
        // 空配置代表显式关闭引导；生产部署应注入环境变量，而不是修改代码常量。
        if (adminUsername == null || adminUsername.isBlank()) return;
        UserEntity user = userMapper.selectOne(new LambdaQueryWrapper<UserEntity>().eq(UserEntity::getUsername, adminUsername.trim()));
        if (user == null) {
            log.warn("ADMIN_USERNAME 指定的账号尚不存在：{}", adminUsername);
            return;
        }
        if (!"admin".equals(user.getRole())) {
            user.setRole("admin");
            userMapper.updateById(user);
            // 日志只记录账号名，不输出密码、Cookie 或 JWT。
            log.info("已按 ADMIN_USERNAME 提升管理员账号：{}", adminUsername);
        }
    }
}
