# Linux 云端部署说明

以下示例假定服务器已有 Java 17、Maven 3.9+、Node.js 20+、MySQL 8、Redis 和 Nginx。不要把真实密钥写入仓库文件。

## 1. 数据库

创建 `blog_platform` 数据库并导入根目录 `blog_platform.sql`。该脚本不包含默认账号或真实业务数据。

## 2. 后端

在服务器终端设置环境变量；请把占位文字替换为真实值：

```bash
export DB_URL='jdbc:mysql://127.0.0.1:3306/blog_platform?useUnicode=true&characterEncoding=utf-8&serverTimezone=Asia/Shanghai&useSSL=false'
export DB_USERNAME='请输入您的MySQL用户名'
export DB_PASSWORD='请输入您的MySQL密码'
export JWT_SECRET='请输入至少48位随机JWT密钥'
export DEEPSEEK_API_KEY='请输入您的API Key'
export ADMIN_USERNAME='请输入您已注册的管理员用户名'
export CORS_ALLOWED_ORIGINS='https://请输入您的域名'
export COOKIE_SECURE='true'
export UPLOAD_DIR='/请输入您的上传目录'
```

构建并启动：

```bash
cd backend
mvn clean package -DskipTests
java -jar blog-api/target/blog-api-1.0.0.jar
```

生产环境建议通过 systemd 保存上述环境变量并托管 Java 进程，不要把它们写入仓库。

## 3. 前端

`frontend/.env.production` 已设置 `NEXT_PUBLIC_API_URL=/api/v1`，适用于由 Nginx 把 `/api/v1/` 反向代理到后端的同域部署。

```bash
cd frontend
npm ci
npm run build
npm run start
```

## 4. Nginx 关键代理

在站点的 `server` 块中按实际域名和证书路径配置：

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location /api/v1/ {
    proxy_pass http://127.0.0.1:8080/api/v1/;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location /uploads/ {
    alias /请输入您的上传目录/;
}
```

上线前必须启用 HTTPS、保持 `COOKIE_SECURE=true`，并确认防火墙不直接暴露 MySQL、Redis、3000 和 8080 端口。
