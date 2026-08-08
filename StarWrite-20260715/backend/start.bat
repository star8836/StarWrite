@echo off
chcp 65001 >nul
cd /d "%~dp0"

if exist "local.env.bat" call "local.env.bat"
if not defined DB_PASSWORD echo 警告：尚未设置 DB_PASSWORD。
if not defined JWT_SECRET echo 警告：尚未设置 JWT_SECRET。
if not defined DEEPSEEK_API_KEY echo 警告：尚未设置 DEEPSEEK_API_KEY，AI 功能将不可用。

where java >nul 2>nul || (echo 未找到 Java 17，请安装并加入 PATH。 & exit /b 1)
where mvn >nul 2>nul || (echo 未找到 Maven，请安装并加入 PATH。 & exit /b 1)

call mvn clean package -DskipTests
if errorlevel 1 exit /b %errorlevel%
java -jar blog-api\target\blog-api-1.0.0.jar
