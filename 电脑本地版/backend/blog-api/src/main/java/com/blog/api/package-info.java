/**
 * StarWrite 后端的应用入口模块。
 *
 * <p>阅读顺序建议：先看 {@code config} 理解请求如何进入系统，再看
 * {@code controller} 了解 REST 接口，最后跟进 {@code com.blog.service}
 * 中的业务事务。该模块只负责 Web 边界、启动配置和协议适配，不应承载可复用的核心业务规则。</p>
 */
package com.blog.api;
