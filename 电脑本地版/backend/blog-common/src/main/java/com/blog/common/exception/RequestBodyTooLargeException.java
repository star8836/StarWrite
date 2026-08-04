package com.blog.common.exception;

import java.io.IOException;

/**
 * 输入流超过 JSON 硬上限时抛出的内部哨兵异常。
 *
 * <p>继承 IOException 以便 Servlet 读取链传播，最终由请求体过滤器稳定转换为 413。</p>
 */
public class RequestBodyTooLargeException extends IOException {
    public RequestBodyTooLargeException() {
        super("JSON request body exceeds configured byte limit");
    }
}
