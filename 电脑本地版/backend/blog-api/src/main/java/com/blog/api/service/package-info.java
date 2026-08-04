/**
 * 仅与 HTTP/运行环境紧密相关的应用服务。
 *
 * <p>包括 Cookie 会话、验证码、令牌撤销、Redis/内存双路径限流、滥用配额、
 * 上传媒体检查、孤儿文件清理和安全审计。纯领域业务位于
 * {@code com.blog.service}，避免与 Servlet API 耦合。</p>
 */
package com.blog.api.service;
