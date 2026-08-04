package com.blog.api.service;

import com.blog.common.context.UserContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import lombok.RequiredArgsConstructor;

/**
 * 安全操作审计。
 *
 * <p>使用独立 logger 输出操作者、角色、动作、目标与结果，便于生产环境将
 * {@code SECURITY_AUDIT} 路由到单独文件或日志平台。</p>
 */
@Service
@RequiredArgsConstructor
public class AuditLogService {
    private static final Logger audit = LoggerFactory.getLogger("SECURITY_AUDIT");
    private final JdbcTemplate jdbc;

    public void record(String action, Object target, String result) {
        audit.info("actorId={} actor={} role={} action={} target={} result={}",
                UserContext.getUserId(), safe(UserContext.getUsername()), safe(UserContext.getRole()),
                safe(action), safe(target), safe(result));
        jdbc.update("INSERT INTO audit_event(actor_id,actor_name,actor_role,action,target,result) VALUES(?,?,?,?,?,?)",
                UserContext.getUserId(), safe(UserContext.getUsername()), safe(UserContext.getRole()),
                safe(action), safe(target), safe(result));
    }

    private String safe(Object value) {
        return String.valueOf(value == null ? "" : value).replaceAll("[\\r\\n\\t]", "_");
    }
}
