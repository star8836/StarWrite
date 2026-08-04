# StarWrite 博客写作平台

StarWrite 是一个支持文章多版本管理、图文/视频内容、群组、聊天、关注、评论和收藏的博客写作平台。

## 目录

- `电脑本地版/`：适合 Windows 或开发机运行的完整项目。
- `云端版/`：适合 Linux、宝塔面板、Nginx、PM2 部署的服务器版本。
- `今日更新内容.md`：更新记录。
- `隐私与配置说明.md`：公开仓库的脱敏规则和配置方法。

## 功能特性

- 文章版本管理：可在旧版本基础上继续创作，历史版本滑动切换。
- 富文本创作：正文可直接插入图片、视频，支持视频自动转码为 H.264。
- 编辑器实时预览：`[[image:...]]` / `[[video:...]]` 可一键预览真实媒体。
- 群组、私信、关注动态、评论、收藏、通知、举报等社区功能。
- 邮箱验证码注册/登录/找回密码。
- AI 续写、预测、纠错、风格改写（需配置 DeepSeek API Key）。
- PWA 离线壳与移动端适配。

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | Next.js 16、React 19、TypeScript、Tailwind CSS |
| 后端 | Spring Boot 3.5、Java 17、MyBatis-Plus、Flyway |
| 数据库 | MySQL 8.0+ |
| 缓存/限流 | Redis（可选，缺省时降级为内存实现） |
| 视频 | ffmpeg / ffprobe（建议包含 libx264） |

## 运行环境

| 组件 | 版本要求 |
| --- | --- |
| JDK | 17 |
| Maven | 3.9+ |
| Node.js | 20+（建议 24） |
| MySQL | 8.0+ |
| Redis | 可选 |
| ffmpeg / ffprobe | 建议带 libx264 |

## 快速开始（本地）

1. 初始化数据库：

   ```bash
   mysql -u root -p < 电脑本地版/database/blog_platform.sql
   ```

2. 配置后端环境变量：

   ```bash
   cd 电脑本地版/backend
   copy local.env.example.bat local.env.bat
   ```

   编辑 `local.env.bat`，把数据库密码、JWT 密钥等替换为您的值。

3. 准备 ffmpeg（二选一）：

   ```bash
   cd 电脑本地版/backend/tools/ffmpeg
   npm install
   ```

   或安装系统 ffmpeg/ffprobe。

4. 启动后端：

   ```bash
   cd 电脑本地版/backend
   mvn clean package -DskipTests
   java -jar blog-api/target/blog-api-1.0.0.jar
   ```

5. 启动前端：

   ```bash
   cd 电脑本地版/frontend
   npm install
   npm run dev
   ```

6. 打开 `http://localhost:3000`。

## 服务器部署

服务器部署使用 `云端版/`，完整步骤见：

- `云端版/文档/宝塔部署说明.md`
- `云端版/deploy/`：systemd、Nginx、PM2、环境变量示例

包含 Linux ffmpeg/ffprobe 的完整发布包以 GitHub Release 附件形式提供。

## 隐私声明

本仓库不包含真实数据库密码、API Key、JWT 密钥、邮箱授权码、线上 IP、域名、真实用户数据或上传文件。所有敏感配置均使用环境变量和“请填写您的……”占位符。
