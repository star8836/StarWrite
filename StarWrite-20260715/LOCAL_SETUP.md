# Windows 本地运行说明

## 1. 准备环境

安装 Java 17、Maven 3.9+、Node.js 20+、MySQL 8 和 Redis，并确保 `java`、`mvn`、`node`、`npm` 都可从命令行运行。

## 2. 初始化数据库

先创建数据库并导入根目录的 `blog_platform.sql`：

```sql
CREATE DATABASE blog_platform CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```powershell
mysql -u root -p blog_platform < blog_platform.sql
```

公开 SQL 只创建表和预设标签，不创建默认管理员。首次启动后请注册自己的账号；如需管理员权限，将该用户名写入 `ADMIN_USERNAME` 后重启后端。

## 3. 填写私密配置

复制 `backend/local.env.example.bat` 为 `backend/local.env.bat`，只修改副本。至少填写：

- `DB_PASSWORD=请输入您的MySQL密码`
- `JWT_SECRET=请输入至少48位随机JWT密钥`
- `DEEPSEEK_API_KEY=请输入您的API Key`

`local.env.bat` 已被 Git 忽略，禁止上传或分享。

## 4. 启动

双击根目录 `start-StarWrite.bat`。脚本会构建并启动后端，再启动前端开发服务器。也可以分别执行：

```powershell
cd backend
call local.env.bat
mvn clean package -DskipTests
java -jar blog-api\target\blog-api-1.0.0.jar
```

```powershell
cd frontend
npm ci
npm run dev
```

访问 `http://localhost:3000`。停止服务可关闭两个终端窗口，或双击 `stop-StarWrite.bat`。
