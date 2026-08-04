package com.blog.api.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequestWrapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

class JsonBodySizeFilterTest {

    @Test
    void rejectsChunkedJsonAfterActualBytesExceedLimit() throws Exception {
        JsonBodySizeFilter filter = new JsonBodySizeFilter(new ObjectMapper());
        ReflectionTestUtils.setField(filter, "maxJsonBytes", 4L);

        MockHttpServletRequest source = new MockHttpServletRequest();
        source.setMethod("POST");
        source.setContentType("application/json");
        source.setContent("12345".getBytes(StandardCharsets.UTF_8));
        HttpServletRequestWrapper chunked = new HttpServletRequestWrapper(source) {
            @Override
            public long getContentLengthLong() {
                return -1;
            }

            @Override
            public int getContentLength() {
                return -1;
            }
        };
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain chain = (request, servletResponse) -> request.getInputStream().readAllBytes();

        filter.doFilter(chunked, response, chain);

        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(response.getContentAsString(StandardCharsets.UTF_8)).contains("\"code\":413");
    }

    @Test
    void preservesJsonRequestsWithinLimit() throws Exception {
        JsonBodySizeFilter filter = new JsonBodySizeFilter(new ObjectMapper());
        ReflectionTestUtils.setField(filter, "maxJsonBytes", 4L);

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setMethod("POST");
        request.setContentType("application/json");
        request.setContent("1234".getBytes(StandardCharsets.UTF_8));
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain chain = (servletRequest, servletResponse) ->
                servletResponse.getWriter().write(
                        new String(servletRequest.getInputStream().readAllBytes(), StandardCharsets.UTF_8));

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(response.getContentAsString()).isEqualTo("1234");
    }
}
