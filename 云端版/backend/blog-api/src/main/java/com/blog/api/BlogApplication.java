package com.blog.api;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.EnableAsync;

/**
 * Spring Boot 唯一启动入口。
 *
 * <p>组件扫描从 {@code com.blog} 根包开始，因此四个 Maven 模块中的
 * Controller、Service、Mapper 与公共组件都会被装配；定时媒体清理也在此启用。</p>
 */
@SpringBootApplication
@EnableScheduling
@EnableAsync
@ComponentScan(basePackages = {"com.blog"})
@MapperScan(basePackages = {"com.blog.dal.mapper"})
public class BlogApplication {
    public static void main(String[] args) {
        SpringApplication.run(BlogApplication.class, args);
    }
}
