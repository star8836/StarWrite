@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "JAVA_HOME=C:\Users\stoge\.jdks\ms-17.0.19"
set "PATH=%JAVA_HOME%\bin;%PATH%"
if exist "C:\MediaToolkit\ffmpeg.exe" set "PATH=C:\MediaToolkit;%PATH%"
if exist "%~dp0local.env.bat" call "%~dp0local.env.bat"
java -jar blog-api\target\blog-api-1.0.0.jar
