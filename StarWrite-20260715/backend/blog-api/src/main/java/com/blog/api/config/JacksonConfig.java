package com.blog.api.config;

import com.fasterxml.jackson.databind.Module;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 注册 JavaTimeModule，使 Jackson 能序列化 LocalDateTime 等 Java 8 时间类型。
 * Spring Boot 自动配置会扫描所有 Module Bean 并挂载到默认 ObjectMapper。
 */
@Configuration
public class JacksonConfig {

    @Bean
    public Module javaTimeModule() {
        return new JavaTimeModule();
    }
}
