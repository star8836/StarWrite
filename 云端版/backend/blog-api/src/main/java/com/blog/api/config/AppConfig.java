package com.blog.api.config;

import com.blog.common.util.JwtUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestTemplate;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.beans.factory.annotation.Value;
import java.time.Duration;

/**
 * 外部调用所需的通用 Bean 装配。
 *
 * <p>RestTemplate 的连接/读取超时由配置注入并设置最低值，避免 AI 服务无响应时
 * 长期占用 Tomcat 工作线程。</p>
 */
@Configuration
@RequiredArgsConstructor
public class AppConfig {

    private final JwtUtil jwtUtil;

    @Bean
    public RestTemplate restTemplate(RestTemplateBuilder builder,
                                     @Value("${ai.deepseek.connect-timeout-ms:5000}") long connectTimeoutMs,
                                     @Value("${ai.deepseek.read-timeout-ms:45000}") long readTimeoutMs) {
        return builder
                .connectTimeout(Duration.ofMillis(Math.max(1000, connectTimeoutMs)))
                .readTimeout(Duration.ofMillis(Math.max(1000, readTimeoutMs)))
                .build();
    }

}
