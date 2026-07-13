# StarWrite 本地版本

本目录用于本地开发和运行，包含 Next.js 前端、Spring Boot 后端及脱敏数据库初始化脚本。

## 快速开始

1. 安装 Java 17、Maven 3.9、Node.js 18、MySQL 8 和 Redis。
2. 创建 `blog_platform` 数据库并导入 `database/blog_platform.sql`。
3. 按 `backend/.env.example` 设置系统环境变量，不要直接提交真实值。
4. 将 `frontend/.env.example` 复制为 `frontend/.env.local`。
5. 按 `文档/本地运行说明.md` 启动前后端。

数据库脚本没有默认管理员和真实数据。首次运行后请自行注册账号。
