/**
 * Web 与框架配置包。
 *
 * <p>这里组装 JWT/Cookie 鉴权、Origin 校验、通用限流、JSON 请求体大小保护、
 * CORS、静态媒体映射、MyBatis-Plus 分页和 Jackson 时间格式。理解一次请求的
 * 安全边界时，应优先阅读 {@code JwtAuthFilter} 与 {@code JsonBodySizeFilter}。</p>
 */
package com.blog.api.config;
