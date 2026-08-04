package com.blog.api.service;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccessBanServiceTest {
    @Mock
    private JdbcTemplate jdbcTemplate;
    @Mock
    private HttpServletRequest request;

    private AccessBanService service;

    @BeforeEach
    void setUp() {
        service = new AccessBanService(jdbcTemplate);
    }

    @Test
    void blocksMatchingIpOrDeviceAndAllowsUnmatchedRequests() {
        when(request.getHeader("X-Forwarded-For")).thenReturn("203.0.113.9, 10.0.0.2");
        when(request.getHeader("X-Device-Id")).thenReturn("device-test-1234567890");
        when(jdbcTemplate.queryForObject(anyString(), eq(Integer.class), eq("203.0.113.9"), eq("device-test-1234567890")))
                .thenReturn(1, 0);

        assertNotNull(service.blockedReason(request));
        assertNull(service.blockedReason(request));
    }

    @Test
    void bansTheLatestRecordedDeviceForAUser() {
        when(jdbcTemplate.queryForList(anyString(), eq(17L))).thenReturn(List.of(Map.of(
                "userId", 17L,
                "ipAddress", "203.0.113.9",
                "deviceId", "device-test-1234567890"
        )));

        Map<String, Object> result = service.banUserIdentity(17L, "device", 30, "abuse", 2L);

        assertEquals("device", result.get("type"));
        assertEquals("device-test-1234567890", result.get("value"));
        verify(jdbcTemplate).update(
                eq("UPDATE security_access_ban SET active=0 WHERE ban_type=? AND ban_value=? AND active=1"),
                eq("device"), eq("device-test-1234567890"));
        verify(jdbcTemplate).update(
                eq("INSERT INTO security_access_ban (ban_type,ban_value,reason,expires_at,active,created_by) VALUES (?,?,?,?,1,?)"),
                eq("device"), eq("device-test-1234567890"), eq("abuse"), any(), eq(2L));
    }
}
