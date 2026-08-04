package com.blog.api.controller;

import com.blog.api.service.MediaSignatureService;
import com.blog.service.ArticleAccessService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class MediaControllerTest {
    @TempDir
    Path uploadDir;

    @SuppressWarnings({"unchecked", "rawtypes"})
    @Test
    void rangeRequestWithForgedSignatureIsForbiddenBeforeStreaming() throws Exception {
        Files.write(uploadDir.resolve("clip.mp4"), new byte[]{0, 1, 2, 3, 4, 5});
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.query(anyString(), any(org.springframework.jdbc.core.RowMapper.class), any(Object[].class)))
                .thenReturn(List.of(10L));
        ArticleAccessService access = mock(ArticleAccessService.class);
        MediaSignatureService signatures = mock(MediaSignatureService.class);
        when(signatures.verify(anyString(), anyLong(), anyString(), anyLong(), anyLong(), anyString()))
                .thenReturn(false);

        MediaController controller = new MediaController(jdbc, access, signatures);
        ReflectionTestUtils.setField(controller, "uploadDir", uploadDir.toString());
        ReflectionTestUtils.setField(controller, "mediaCacheSeconds", 604800L);

        var response = controller.media("clip.mp4", "bytes=0-2",
                10L, "full", 1L, 2_000_000_000L, "forged");

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        verify(access, never()).requireFull(anyLong(), any(), any());
    }
}
