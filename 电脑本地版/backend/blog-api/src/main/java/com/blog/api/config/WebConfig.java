package com.blog.api.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Web 层跨域与上传资源映射。
 *
 * <p>CORS 只允许配置中的前端来源并携带 Cookie。上传文件由受控媒体端点读取，
 * 以便私密文章和群组文章的图片、视频继续遵循正文权限。</p>
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Value("${app.cors.allowed-origins:http://localhost:3000,http://127.0.0.1:3000,http://192.168.0.101:3000,http://192.168.0.102:3000,http://192.168.0.103:3000,http://192.168.0.104:3000,http://192.168.0.105:3000}")
    private String allowedOrigins;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        String[] configuredOrigins = java.util.Arrays.stream(allowedOrigins.split(","))
                .map(String::trim).filter(value -> !value.isBlank()).toArray(String[]::new);
        registry.addMapping("/**")
                .allowedOrigins(configuredOrigins)
                .allowedMethods("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS")
                .allowedHeaders("*")
                .allowCredentials(true)
                .maxAge(3600);
    }
}
