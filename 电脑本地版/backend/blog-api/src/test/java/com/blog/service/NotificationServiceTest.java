package com.blog.service;

import com.blog.common.exception.BlogException;
import com.blog.dal.mapper.NotificationMapper;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.stream.LongStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class NotificationServiceTest {
    private final NotificationMapper mapper = mock(NotificationMapper.class);
    private final NotificationService service = new NotificationService(mapper, mock(JdbcTemplate.class));

    @Test
    void rejectsBatchContainingAnotherUsersNotification() {
        when(mapper.selectCount(any())).thenReturn(1L);
        BlogException error = assertThrows(BlogException.class,
                () -> service.deleteByIds(7L, List.of(10L, 11L)));
        assertEquals(403, error.getCode());
    }

    @Test
    void limitsBatchSizeBeforeQuerying() {
        List<Long> ids = LongStream.rangeClosed(1, NotificationService.MAX_BATCH_IDS + 1L)
                .boxed().toList();
        BlogException error = assertThrows(BlogException.class,
                () -> service.markManyAsRead(7L, ids));
        assertEquals(400, error.getCode());
    }
}
