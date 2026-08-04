package com.blog.api.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.blog.common.exception.RequestBodyTooLargeException;
import com.blog.common.result.R;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * JSON 请求体的流式大小保护器。
 *
 * <p>先利用 Content-Length 快速拒绝，再包装输入流处理分块传输或伪造长度，
 * 让超大 AI 文本在进入 Jackson 反序列化之前就被中止。multipart 文件走独立上传上限。</p>
 */
@Component
public class JsonBodySizeFilter extends OncePerRequestFilter {
    private final ObjectMapper objectMapper;

    @Value("${app.max-json-bytes:4194304}")
    private long maxJsonBytes;

    public JsonBodySizeFilter(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String contentType = request.getContentType();
        long contentLength = request.getContentLengthLong();
        if (!isJson(contentType)) {
            filterChain.doFilter(request, response);
            return;
        }
        if (contentLength > maxJsonBytes) {
            writePayloadTooLarge(response);
            return;
        }

        // Content-Length 可能缺失或不可信，真正的硬边界由包装后的输入流逐字节计数。
        HttpServletRequest limitedRequest = new LimitedBodyRequest(request, maxJsonBytes);
        try {
            filterChain.doFilter(limitedRequest, response);
        } catch (Exception exception) {
            if (!causedByPayloadTooLarge(exception) || response.isCommitted()) {
                rethrow(exception);
                return;
            }
            response.reset();
            writePayloadTooLarge(response);
        }
    }

    private boolean isJson(String contentType) {
        if (contentType == null) return false;
        String normalized = contentType.toLowerCase(Locale.ROOT);
        int separator = normalized.indexOf(';');
        if (separator >= 0) normalized = normalized.substring(0, separator).trim();
        return MediaType.APPLICATION_JSON_VALUE.equals(normalized) || normalized.endsWith("+json");
    }

    private boolean causedByPayloadTooLarge(Throwable throwable) {
        Throwable current = throwable;
        while (current != null) {
            if (current instanceof RequestBodyTooLargeException) return true;
            current = current.getCause();
        }
        return false;
    }

    private void rethrow(Exception exception) throws ServletException, IOException {
        if (exception instanceof IOException ioException) throw ioException;
        if (exception instanceof ServletException servletException) throw servletException;
        if (exception instanceof RuntimeException runtimeException) throw runtimeException;
        throw new ServletException(exception);
    }

    private void writePayloadTooLarge(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getWriter(), R.fail(413, "请求内容过大，请缩短文本或分段处理"));
    }

    private static final class LimitedBodyRequest extends HttpServletRequestWrapper {
        private final long limit;

        private LimitedBodyRequest(HttpServletRequest request, long limit) {
            super(request);
            this.limit = limit;
        }

        @Override
        public ServletInputStream getInputStream() throws IOException {
            return new LimitedServletInputStream(super.getInputStream(), limit);
        }

        @Override
        public BufferedReader getReader() throws IOException {
            String encoding = getCharacterEncoding();
            Charset charset = encoding == null ? StandardCharsets.UTF_8 : Charset.forName(encoding);
            return new BufferedReader(new InputStreamReader(getInputStream(), charset));
        }
    }

    private static final class LimitedServletInputStream extends ServletInputStream {
        private final ServletInputStream delegate;
        private final long limit;
        private long count;

        private LimitedServletInputStream(ServletInputStream delegate, long limit) {
            this.delegate = delegate;
            this.limit = limit;
        }

        @Override
        public int read() throws IOException {
            int value = delegate.read();
            if (value >= 0 && ++count > limit) throw new RequestBodyTooLargeException();
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            if (length == 0) return 0;
            long remaining = Math.max(0, limit - count);
            // “剩余额度 + 1”用于探测越界，同时避免一次从底层读取整块超大数据。
            int allowedRead = (int) Math.min(length, Math.min(Integer.MAX_VALUE, remaining + 1));
            int read = delegate.read(buffer, offset, allowedRead);
            if (read > 0 && (count += read) > limit) throw new RequestBodyTooLargeException();
            return read;
        }

        @Override
        public long skip(long amount) throws IOException {
            if (amount <= 0) return 0;
            byte[] buffer = new byte[(int) Math.min(8192, amount)];
            long skipped = 0;
            while (skipped < amount) {
                int read = read(buffer, 0, (int) Math.min(buffer.length, amount - skipped));
                if (read < 0) break;
                skipped += read;
            }
            return skipped;
        }

        @Override
        public boolean isFinished() {
            return delegate.isFinished();
        }

        @Override
        public boolean isReady() {
            return delegate.isReady();
        }

        @Override
        public void setReadListener(ReadListener readListener) {
            delegate.setReadListener(readListener);
        }

        @Override
        public int available() throws IOException {
            return delegate.available();
        }

        @Override
        public void close() throws IOException {
            delegate.close();
        }
    }
}
