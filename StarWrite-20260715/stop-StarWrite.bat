@echo off
chcp 65001 >nul
echo 正在停止 StarWrite 本地服务……
powershell -NoProfile -Command "$connections = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 3000, 8080 }; $connections | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
echo 前端和后端已停止。
timeout /t 2 /nobreak >nul
