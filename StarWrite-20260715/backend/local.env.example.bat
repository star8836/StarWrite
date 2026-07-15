@echo off
rem 复制本文件为 local.env.bat，填写真实值。禁止提交 local.env.bat。
set DB_URL=jdbc:mysql://localhost:3306/blog_platform?useUnicode=true^&characterEncoding=utf-8^&serverTimezone=Asia/Shanghai^&allowPublicKeyRetrieval=true^&useSSL=false
set DB_USERNAME=请输入您的MySQL用户名
set DB_PASSWORD=请输入您的MySQL密码
set JWT_SECRET=请输入至少48位随机JWT密钥
set DEEPSEEK_API_KEY=请输入您的API Key
set ADMIN_USERNAME=请输入您已注册的管理员用户名
set CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
set COOKIE_SECURE=false
set UPLOAD_DIR=uploads
