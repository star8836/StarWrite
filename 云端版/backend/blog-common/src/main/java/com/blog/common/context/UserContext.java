package com.blog.common.context;

/**
 * 当前登录用户上下文(ThreadLocal)
 */
/**
 * 当前请求的轻量身份上下文。
 *
 * <p>鉴权过滤器解析 JWT 后写入 ThreadLocal，Controller/Service 无需重复解析令牌。
 * 请求结束必须在 finally 中调用 {@link #clear()}，否则线程池复用可能造成身份串线。</p>
 */
public class UserContext {
    private static final ThreadLocal<Long> userIdHolder = new ThreadLocal<>();
    private static final ThreadLocal<String> usernameHolder = new ThreadLocal<>();
    private static final ThreadLocal<String> roleHolder = new ThreadLocal<>();

    public static void set(Long userId, String username, String role) {
        userIdHolder.set(userId);
        usernameHolder.set(username);
        roleHolder.set(role);
    }

    public static Long getUserId() {
        return userIdHolder.get();
    }

    public static String getUsername() {
        return usernameHolder.get();
    }

    public static String getRole() {
        return roleHolder.get();
    }

    public static void clear() {
        userIdHolder.remove();
        usernameHolder.remove();
        roleHolder.remove();
    }
}
