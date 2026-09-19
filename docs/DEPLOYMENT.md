# 部署与发布

## 运行模型

MVP 为一个 Node.js 进程 + 一个持久化 SQLite 数据目录。同源提供前端和 API。不要只上传 `public/`；不要把 API 密钥放入网页。`npm run build` 仅组装运行文件，不做前端依赖安装或远程调用。

生产建议置于 HTTPS 反向代理后：

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
PUBLIC_ORIGIN=https://你的游戏域名
LLM_API_KEY=仅在服务端配置
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=你的可用模型
SITE_ACCESS_CODE=至少十二字符的私人测试口令
ALLOW_PUBLIC_AI=false
DATABASE_PATH=./data/verdict.sqlite
```

生产没有 `PUBLIC_ORIGIN`、使用非 HTTPS 源、设置不安全 Cookie，或者在没有口令且未明确允许公开计费接口的情况下启用 AI，都会拒绝启动。`ALLOW_PUBLIC_AI=true` 是主动选择向访客提供收费调用额度，并非默认推荐。无密钥时仍可公开界面预览。

本地 HTTP 仅允许 localhost/127.0.0.1，避免 DNS rebinding；需要远程真机访问时配置正式 HTTPS 环境，不关闭来源检查。提供方地址只允许 HTTPS（本机模型端点例外），拒绝 URL 内置凭据、查询串和片段。

## Docker（已提供配置，未在本次环境实际构建）

```bash
cp .env.example .env
# 编辑 .env：设置 HTTPS PUBLIC_ORIGIN；AI 模式配置密钥和访问口令。
docker compose up --build -d
```

Compose 只在宿主机 127.0.0.1:3000 发布端口，应由反向代理提供 HTTPS；应用容器内部监听 0.0.0.0。SQLite 目录使用持久卷。生产镜像不带 `.env`、测试存档或开发测试。按实际运维方案管理镜像补丁、资源限额、监控与备份。

## 会话、数据与限制

每个浏览器获得随机 HttpOnly/SameSite=Strict Cookie；SQLite 只保存令牌哈希，不保存原始会话令牌。生产 Cookie 为 Secure。游戏话语和内部审计存储在服务端；接口只返回当前玩家可以看到的投影，没有跨用户列表或公开存档接口。

存档在**最后一次成功行动之后闲置 7 天过期**。启动、创建新存档以及每小时执行一次清理；访问过期存档也会删除该记录。浏览器 Cookie 的有效期由发放时刻起算，已过期 Cookie 不能恢复存档。玩家可显式删除自己的存档并导出可见手记。该逻辑不等于磁盘取证级抹除，数据库备份、底层存储以及模型提供方记录需要部署者独立执行保留政策。

MVP 的处理锁和速率限制在单进程内，SQLite 提供持久化事务与版本检查。**不支持直接横向扩成多个进程共享本目录来保证每轮只计费一次。**多实例应迁移数据库/分布式锁、队列和外部限流后再部署。

反向代理前不盲目信任 `X-Forwarded-For`；因此同一代理后的请求可能共享 IP 额度。小规模内测适用，公开高并发应把限流放在可信网关并设计可信代理列表。文本有限长，单会话话语回合、全局/会话调用频率有保护，不构成所有攻击情况下的费用上限；仍应配置提供方项目预算。

## API 摘要

| 路径 | 用途 |
| --- | --- |
| `GET /api/health` | 本地服务状态、配置模式；不调用付费模型 |
| `POST /api/session` | 可选访问口令，新建/恢复浏览器会话 |
| `GET /api/session` | 本浏览器存档投影 |
| `POST /api/action` | `requestId + expectedRevision + action`，服务器权威结算 |
| `GET /api/export` | 导出当前玩家可见手记 JSON |
| `DELETE /api/session` | 删除自己的存档 |

写操作要求 JSON（删除无请求体）和 `X-Requested-With: UnsignedVerdict`，校验来源且不开放跨源 CORS。客户端无权提交完整状态、直接修改 Lens、跳过日期门槛或读服务器源文件。

请求重试使用同一 ID；服务端已提交但响应丢失时，重试返回当前快照而不重复行动。模型调用成功但进程在数据库提交前被杀死的极端窗口仍可能发生再次计费；目前不承诺跨进程崩溃的 exactly-once 外部调用。

## GitHub 发布

本项目现已提交至所有者确认的私有仓库 [Eric-YHS/unsigned-verdict](https://github.com/Eric-YHS/unsigned-verdict)，位于 `main` 分支根目录。发布校验和远程测试记录见 [发布报告](PUBLISH_REPORT.md)。GitHub 存储源码不等于已提供可访问的游戏服务。

原交付 ZIP 不包含 `.git`，Git bundle 保留最初的本地提交。下面的发布辅助用于将来向其他仓库导入副本；目标及公开范围仍需所有者确认。

`npm run publish:github -- --repo ...` 会克隆指定仓库，在新功能分支的未占用目录导入，再普通 push。不会强制推送、覆盖已有目录或默认分支，不创建远程仓库。要求本机已用可信方式登录 Git，并有全局作者名和邮箱。不要在 URL 中嵌入 token。

```bash
# 先查看帮助，或只在临时克隆里试建提交（--dry-run 不推送）。
npm run publish:github -- --help
npm run publish:github -- --repo https://github.com/OWNER/REPO.git --branch feat/unsigned-verdict-mvp --dry-run
```

脚本运行日志只有成功 push 返回之后才会打印 `Pushed`。辅助脚本本身的存在不构成发布证明；本项目的实际远程提交与复验以发布报告中的 GitHub 记录为准。
