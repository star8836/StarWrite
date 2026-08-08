# StarWrite 2026-07-15 统一版

本目录同时用于本地开发和云端部署。经逐文件校验，本地版与云端版的核心源码完全一致，因此不再重复保存两套代码；两种环境只通过配置和启动方式区分。

## 目录结构

- `frontend/`：Next.js 14 前端。
- `backend/`：Spring Boot 3 / Java 17 多模块后端。
- `blog_platform.sql`：数据库表结构和通用预设标签，不含用户、文章或聊天数据。
- `LOCAL_SETUP.md`：Windows 本地运行步骤。
- `CLOUD_DEPLOYMENT.md`：Linux、Nginx 等生产环境部署步骤。
- `SECURITY_AND_CONFIGURATION.md`：所有需要自行填写的配置和安全要求。

## 快速开始

1. 安装 Java 17、Maven 3.9+、Node.js 20+、MySQL 8 和 Redis。
2. 导入 `blog_platform.sql`。
3. 复制 `backend/local.env.example.bat` 为 `backend/local.env.bat`，填写 MySQL 密码、API Key 和 JWT 密钥。
4. Windows 双击 `start-StarWrite.bat`；其他系统按对应文档启动。
5. 浏览器访问 `http://localhost:3000`。

真实密钥文件、日志、构建产物、依赖目录、上传文件和 IDE 私有配置均未纳入本目录。
