package com.blog.common.exception;

import lombok.Getter;

@Getter
/**
 * 可预期业务错误。
 *
 * <p>异常携带与 HTTP 语义一致的业务码，通过静态工厂统一创建常见错误，
 * 最终由全局异常处理器转换为 {@code R}，避免 Controller 重复拼装响应。</p>
 */
public class BlogException extends RuntimeException {
    private final int code;

    public BlogException(int code, String message) {
        super(message);
        this.code = code;
    }

    public BlogException(String message) {
        this(400, message);
    }

    public static BlogException badRequest(String message) {
        return new BlogException(400, message);
    }

    public static BlogException unauthorized(String message) {
        return new BlogException(401, message);
    }

    public static BlogException forbidden(String message) {
        return new BlogException(403, message);
    }

    public static BlogException notFound(String message) {
        return new BlogException(404, message);
    }
}
