package com.blog.api.config;

import com.blog.common.util.JwtUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestTemplate;

@Configuration
@RequiredArgsConstructor
public class AppConfig {

    private final JwtUtil jwtUtil;

    @Bean
    public RestTemplate restTemplate() {
        return new RestTemplate();
    }

}
