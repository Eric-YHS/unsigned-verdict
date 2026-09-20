# 缺陷复核与健壮性修复

复核基线：`Eric-YHS/unsigned-verdict` 的 `main`，提交 `b0f2b6835987f275de76dd2b4e6737f2c07dd674`。

本次只修复存档、请求、界面和测试设施，不调整 v3 的五天、四类证据、三个可改变 Lens 的 NPC、三个结局，也不改变证据双路径、逐级 Lens、真实引用和反制的规则。

## 按原审查编号核对

| 编号 | 复核结论 | 修复与回归验证 |
| --- | --- | --- |
| 1 | 确认：版本 99 仍返回 200；删除 npcs/messages/fragments 或写入坏 JSON 后返回 500。 | 增加持久化状态完整校验、schemaVersion 与 SQL revision 校验。损坏/未知版本返回可区分的 422，原始字节不变；提供已认证的备份下载及独立删档入口。11 类损坏/未知版本、正常 v1、版本冲突及失败写入均有回归测试。 |
| 2 | 确认：点当前房间使 revision、actions 和旁白各增加一次。 | 服务端在修改状态前拒绝同地点 move；前端禁用当前房间。测试断言存档、计数、消息和幂等表不变。 |
| 3 | “永久 busy”在当前基线不成立：硬取 pendingEnvelope.action 实际在 try 内，finally 会复位。空引用本身仍有防御价值。 | 重试入口先判断 envelope；把创建请求标识及渲染也纳入 try/finally。浏览器注入通常不可达的空重试按钮，验证可继续编辑，状态不变且无未捕获异常。 |
| 4 | 确认长锁风险，但 120 秒不是完整最坏值：一次 speak 还可能顺序调用 analyze 与 counter。requestTimeout 不是处理器执行期限。 | 增加整轮共享 ACTION_TIMEOUT_MS：默认 30 秒、最大 60 秒，含分析、反制、所有重试和响应体读取。单次尝试默认 15 秒。超时取消 fetch、显式回退、保留玩家原话、释放锁；迟到结果不再改变状态。挂起分析和“分析成功后反制挂起”均有实测。 |
| 5 | 确认非 2xx 路径未消费/取消响应体；未据此声称测得某个固定泄漏持续时间。 | 重试和不重试的错误均取消 body；成功流有字节上限、读取期限和中止清理。覆盖 401/408/429/500/501/503、挂起响应体和超大响应。 |
| 6 | 确认所有 API 共用 IP 读取桶、health 同桶、新建 12/h/IP 易互相影响。 | 已认证存档分别限流；匿名/宽松 IP 保护另算；health 独立。新建默认 60/h/IP、全局 200/h，均可配置。伪造 cookie 不能获得独立配额；Retry-After 返回实际窗口剩余时间。 |
| 7 | 确认无显式 fatal 清理，但“捕获后继续提供服务”不是安全的解决办法；也不能仅据退出推断 SQLite WAL 已损坏。 | SIGINT/SIGTERM 对健康请求有界排空；uncaughtException/unhandledRejection 同步清理数据库、非零退出，交给进程管理器重启，不吞错继续服务。五个独立子进程测试验证 fatal、两个信号和排空超时，并重新打开数据库检查。 |
| 8 | 确认幂等重放后再次取存档缺少 null 守卫。 | 在请求体读取后、重放返回前重新检查，过期返回 401 SESSION_EXPIRED 并清 cookie；测试在 replay 内注入过期，确认不是 500。 |
| 9 | 确认已知路径错误方法与 HEAD health 返回 404。 | 已知 API 方法不支持时返回 405 + Allow；GET 型 API 支持无响应体 HEAD。未知路径仍为 404。 |
| 10 | 确认正文和已选材料刷新会丢失，是体验缺口。 | 使用本标签页 sessionStorage 保存草稿/材料/对象，以故事 ID + 首条消息 ID 隔离重开世代；发送成功后清正文，重开或删档清全部。拒绝存储或配额不足不影响游戏，并提示手动复制。断线重试不清空后来新写的草稿。 |
| 11 | 确认未选择的 details 会随重渲染收起。 | 渲染前保存当前展开状态，显式展开和显式折叠均保持，包括已选材料；更换故事后清空。 |
| 12 | 确认成功自动同步后仍显示刷新按钮，提示不准确。 | 成功同步明确写“已同步”，保留草稿并移除冗余按钮；自动同步失败才显示刷新。两条浏览器路径分别验证。 |
| 13 | 确认导出原先只有 JSON，缺少可读手记。 | 默认 JSON API 向后兼容；增加 Markdown 下载，包含材料、对话、引用锚点和结局。界面区分可读手记与原始记录；玩家文本转义，两种普通导出都不含 audit/令牌。 |
| 14 | 确认开发环境 COOKIE_SECURE=true 无效。 | 空值自动按环境决定；显式 true/false 实际控制 cookie，生产仍禁止 false；非法值拒绝启动。实际响应的建档/删档 Set-Cookie 都有验证。 |
| 15 | 确认 E2E 自动覆盖 docs/screenshots。 | 默认输出到已忽略的 test-results/screenshots；只有 VERDICT_UPDATE_SCREENSHOTS=1 才更新参考图。测试前后验证参考图哈希；CI 在普通导航和桥接测试后检查 git diff 为空。 |

## 存档恢复的边界

仍使用状态版本 1，结构正常的既有存档直接兼容。未知版本不能擅自把版本号改成 1；缺字段也不能靠填充默认值伪造游戏进度。后续真有新版本时，必须增加经过测试的显式迁移。

`GET /api/session/backup` 返回当前浏览器持有的会话对应的原始存档字节，作为技术恢复备份；不能读取其他玩家的存档。它可能含内部审计字段，应私下保存，不等同于用于分享的普通手记导出。下载不会删除或修改存档；删除需要玩家明确确认。原有闲置七天过期规则保持不变。

恢复 UI 解决的是不可理解的循环 500 和无恢复入口，不声称自动还原已经丢失的字段或无损迁移未知未来版本。

## 运维参数与关闭策略

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| LLM_TIMEOUT_MS | 15000 | 单次上游尝试时限；不能延长整轮总预算。 |
| ACTION_TIMEOUT_MS | 30000 | 整轮分析与反制共用，允许 1000–60000 毫秒。 |
| RATE_SESSION_PER_MINUTE | 240 | 一个有效存档的普通 API 配额；匿名请求按 IP。 |
| RATE_IP_PER_MINUTE | 2400 | 所有普通 API 的宽松出口保护。 |
| RATE_HEALTH_PER_MINUTE | 120 | 独立健康检查配额。 |
| RATE_NEW_SESSIONS_PER_HOUR | 60 | 每个出口的新建会话配额。 |
| RATE_GLOBAL_NEW_SESSIONS_PER_HOUR | 200 | 全站新建会话上限。 |
| COOKIE_SECURE | 空 | 开发默认 false、生产默认 true；显式 true 在开发 HTTPS 也生效。 |

API 只信任 socket IP，不盲信客户端的 X-Forwarded-For。反向代理部署或大型校园仍应按容量调整新建/IP 上限；本改动不是取消防滥用保护，也不宣称消除了所有共享出口配额竞争。已有 token 的正常读取互不消耗各自的会话桶。全局付费 AI 保护仍保留。

HTTP 请求体接收时限 30 秒；正常关闭期限为接收时限 + 配置的整轮时限 + 5 秒清理余量，Compose stop_grace_period 为 100 秒。只有健康的信号关闭走排空；程序异常不在不可信状态下继续处理请求。同步数据库关闭是尽力清理，不能提供断电或磁盘故障的绝对保证。

## 验证记录

本地基线复现：版本 99 → 200，三个必需字段删除/坏 JSON → 500，同房间 → revision +1 / 消息 +1，HEAD health → 404，PATCH session → 404，开发 Secure=true → false，两个失败上游响应体的取消计数 → 0。50ms 单次超时、两次尝试的注入实验耗时约 100ms。

修复后的本地 `npm run check`、`npm test`（102 项）和 `npm run build` 已通过；桥接浏览器模式用于响应丢失与重复请求注入。当前本地浏览器禁止普通页面导航（ERR_BLOCKED_BY_ADMINISTRATOR），未绕过此限制；sessionStorage 刷新、浏览器下载及正常 Cookie 流程由 GitHub CI 普通导航运行验证。各次执行的最终状态以该提交的 Actions 日志为准。

浏览器用例共 15 个：普通导航跳过两个仅桥接的故障注入用例；桥接跳过四个需要正常 origin/存储/下载/路由的用例。两种运行有重叠，不是 24 个独立场景。测试输出不回写已提交的历史截图和首次验收日志。

真实模型质量、真实网络尾延迟、生产 TLS/代理拓扑和 Docker 运行仍不由本次替身及浏览器测试证明。本次未使用真实模型 API 密钥或调用付费模型。

## 技术依据

- [Node.js HTTP requestTimeout](https://nodejs.org/docs/latest-v22.x/api/http.html#serverrequesttimeout)：限制接收完整请求，不是响应处理器的总执行时长。
- [Node.js uncaughtException](https://nodejs.org/docs/latest-v22.x/api/process.html#event-uncaughtexception)：同步清理后退出，不应恢复普通运行；推荐独立进程监控。
- [Undici 的 response body 清理要求](https://github.com/nodejs/undici#garbage-collection)：消费或取消响应体，不依赖 GC 回收连接。
