package com.blog.common.exception;

import lombok.Getter;

@Getter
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
