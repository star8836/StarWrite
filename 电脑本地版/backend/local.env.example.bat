@echo off
rem Copy this file to local.env.bat and fill in local values. Never commit local.env.bat.
set DB_URL=jdbc:mysql://localhost:3306/blog_platform?useUnicode=true^&characterEncoding=utf-8^&serverTimezone=Asia/Shanghai^&allowPublicKeyRetrieval=true^&useSSL=false
set DB_USERNAME=root
set DB_PASSWORD=replace-with-your-database-password
set JWT_SECRET=replace-with-at-least-48-random-characters
set DEEPSEEK_API_KEY=replace-with-a-new-api-key
set ADMIN_USERNAME=replace-with-an-existing-account
set CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://192.168.0.101:3000,http://192.168.0.102:3000,http://192.168.0.103:3000,http://192.168.0.104:3000,http://192.168.0.105:3000
set COOKIE_SECURE=false
