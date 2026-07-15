@echo off
chcp 65001 >nul
cd /d "%~dp0"

where java >nul 2>nul || (echo 未找到 Java 17，请安装并加入 PATH。 & pause & exit /b 1)
where mvn >nul 2>nul || (echo 未找到 Maven，请安装并加入 PATH。 & pause & exit /b 1)
where npm >nul 2>nul || (echo 未找到 Node.js/npm，请安装并加入 PATH。 & pause & exit /b 1)

if not exist "backend\local.env.bat" (
  echo 请先复制 backend\local.env.example.bat 为 backend\local.env.bat，并填写私密配置。
  pause
  exit /b 1
)

start "StarWrite 后端" cmd /k "cd /d ""%~dp0backend"" && call local.env.bat && mvn clean package -DskipTests && java -jar blog-api\target\blog-api-1.0.0.jar"
start "StarWrite 前端" cmd /k "cd /d ""%~dp0frontend"" && if not exist node_modules npm ci && npm run dev"

timeout /t 7 /nobreak >nul
start "" "http://localhost:3000"
