@echo off
chcp 65001 >nul
cd /d "%~dp0"

if "%DB_PASSWORD%"=="" echo [提示] 请先设置 DB_PASSWORD 环境变量。
if "%JWT_SECRET%"=="" echo [提示] 请先设置 JWT_SECRET 环境变量。
if "%DEEPSEEK_API_KEY%"=="" echo [提示] 请先设置 DEEPSEEK_API_KEY 环境变量。

where java >nul 2>nul || (echo 未找到 Java 17，请先安装并配置 PATH。 & exit /b 1)
where mvn >nul 2>nul || (echo 未找到 Maven，请先安装并配置 PATH。 & exit /b 1)

call mvn clean package -DskipTests
if errorlevel 1 exit /b 1

java -jar blog-api\target\blog-api-1.0.0.jar
