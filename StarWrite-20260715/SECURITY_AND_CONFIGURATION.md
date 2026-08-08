# 隐私与配置说明

## 已移除或排除

- 真实 MySQL 密码、API Key、JWT 密钥及 GitHub 凭据。
- 固定默认管理员账号、邮箱和密码哈希。
- 本机用户名、JDK/Maven 绝对路径、服务器 IP 和域名。
- 用户、文章、评论、聊天、通知、头像及其他上传数据。
- `node_modules`、`.next`、`target`、日志、IDE 配置和其他构建产物。

## 配置位置

后端统一从环境变量读取配置，入口是 `backend/blog-api/src/main/resources/application.yml`。

| 环境变量 | 用途 | 应填写内容 |
| --- | --- | --- |
| `DB_URL` | MySQL JDBC 地址 | 您自己的数据库地址 |
| `DB_USERNAME` | MySQL 用户名 | `请输入您的MySQL用户名` |
| `DB_PASSWORD` | MySQL 密码 | `请输入您的MySQL密码` |
| `JWT_SECRET` | 登录令牌签名密钥 | 至少 48 位随机字符 |
| `DEEPSEEK_API_KEY` | AI 服务密钥 | `请输入您的API Key` |
| `ADMIN_USERNAME` | 要提升为管理员的已注册账号 | 您自己的用户名 |
| `CORS_ALLOWED_ORIGINS` | 允许访问后端的前端地址 | 本地地址或 HTTPS 域名 |
| `COOKIE_SECURE` | 是否仅通过 HTTPS 发送 Cookie | 云端设为 `true` |
| `UPLOAD_DIR` | 上传文件目录 | 本地相对路径或服务器绝对路径 |

Windows 使用 `backend/local.env.bat`，该文件由 `backend/local.env.example.bat` 复制得到且已被忽略。Linux 建议使用 systemd 的 `EnvironmentFile`，文件权限设为仅服务账号可读。

若某个密钥曾经提交到公开仓库，仅删除文件并不安全；必须立即在服务商控制台撤销并重新生成。
