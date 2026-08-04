@echo off
chcp 65001 >nul
cd /d "%~dp0"
set JAVA_HOME=C:\Users\stoge\.jdks\ms-17.0.19
set PATH=%JAVA_HOME%\bin;%PATH%
if exist "C:\MediaToolkit\ffmpeg.exe" set PATH=C:\MediaToolkit;%PATH%
if exist "%~dp0local.env.bat" call "%~dp0local.env.bat"
if not defined DB_PASSWORD echo Warning: DB_PASSWORD is not set.
if not defined JWT_SECRET echo Warning: JWT_SECRET is not set; sessions will reset after restart.
if not defined DEEPSEEK_API_KEY echo Warning: DEEPSEEK_API_KEY is not set; AI features will be unavailable.

:: 关键：设置 MAVEN 的 JDK，让 mvn.cmd 用 JDK 17 而不是 11
set M2_HOME=D:\develop\apache-maven-3.9.4
if exist "%M2_HOME%\bin\mvn.cmd" (
    echo Setting %M2_HOME%\bin\mvn.cmd JAVA_HOME to JDK 17...
)

echo ========================================
echo Compiling + packaging...
echo ========================================
call mvn clean package -DskipTests

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Build failed. Trying alternative approach...
    goto :compile_only
)

echo.
echo ========================================
echo Starting server...
echo ========================================
java -jar blog-api\target\blog-api-1.0.0.jar
pause
exit /b 0

:compile_only
echo ========================================
echo Trying compile-only approach...
echo ========================================
call mvn clean compile -DskipTests
if %ERRORLEVEL% NEQ 0 (
    echo Compilation also failed. Please run from IDEA instead.
    echo Open IDEA, right-click BlogApplication.java -^> Run
    pause
    exit /b 1
)

:: Find jars for classpath
echo Finding dependencies...
call mvn dependency:build-classpath -Dmdep.outputFile=target\cp.txt -DskipTests 2>nul

set /P CP=<target\cp.txt
echo.
echo Starting server from compiled classes...
java ^
    -cp "blog-api\target\classes;blog-common\target\classes;blog-dal\target\classes;blog-service\target\classes;%CP%" ^
    com.blog.api.BlogApplication

pause
