package com.blog.common.result;

import lombok.Data;

/**
 * 全站统一响应信封。
 *
 * <p>{@code code} 表示结果类别，{@code message} 面向用户，{@code data} 承载业务数据，
 * {@code timestamp} 便于排查时关联客户端与服务端日志。前端 api.ts 因此只需集中解析一次。</p>
 */
@Data
public class R<T> {
    private int code;
    private String message;
    private T data;
    private long timestamp;

    private R() {
        this.timestamp = System.currentTimeMillis();
    }

    public static <T> R<T> ok(T data) {
        R<T> r = new R<>();
        r.code = 200;
        r.message = "success";
        r.data = data;
        return r;
    }

    public static <T> R<T> ok() {
        return ok(null);
    }

    public static <T> R<T> fail(int code, String message) {
        R<T> r = new R<>();
        r.code = code;
        r.message = message;
        return r;
    }

    public static <T> R<T> fail(String message) {
        return fail(400, message);
    }

    public static <T> R<T> unauthorized(String message) {
        return fail(401, message);
    }

    public static <T> R<T> forbidden(String message) {
        return fail(403, message);
    }

    public static <T> R<T> notFound(String message) {
        return fail(404, message);
    }
}
