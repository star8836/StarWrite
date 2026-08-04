# StarWrite 电脑本地版

适合 Windows 或开发机运行。

## 快速开始

```bash
# 1. 初始化数据库
mysql -u root -p < database/blog_platform.sql

# 2. 配置后端
cd backend
copy local.env.example.bat local.env.bat
# 编辑 local.env.bat 填写您的数据库密码、JWT 密钥等

# 3. 安装 ffmpeg 工具（可选，视频转码需要）
cd backend/tools/ffmpeg
npm install

# 4. 启动后端（需 JDK 17、Maven 3.9+）
cd backend
mvn clean package -DskipTests
java -jar blog-api/target/blog-api-1.0.0.jar

# 5. 启动前端（需 Node.js 20+）
cd frontend
npm install
npm run dev
```

打开 `http://localhost:3000`。

详细说明见 `文档/本地运行说明.md`。
