# StarWrite 云端版本

本目录适用于 Linux/宝塔面板部署，包含前端、后端、脱敏数据库脚本和 Nginx 示例。

## 环境要求

- Java 17 与 Maven 3.9+
- Node.js 18 与 npm
- MySQL 8
- Redis
- Nginx
- PM2

## 部署原则

- 真实数据库密码、JWT 密钥和 API Key 只通过服务器环境变量提供。
- `frontend/.env.example` 应复制为 `.env.local` 后再构建。
- 上传目录应使用持久化目录，升级时不得覆盖。
- 部署前必须备份数据库和上传目录。

完整步骤见 `文档/宝塔部署说明.md`。
