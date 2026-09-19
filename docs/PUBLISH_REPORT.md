# GitHub 发布与远程复验记录

日期：2026-09-19（Asia/Singapore）。

## 发布目标

源码位于私有仓库 [Eric-YHS/unsigned-verdict](https://github.com/Eric-YHS/unsigned-verdict) 的 `main` 分支根目录，包含前端、服务端、共享状态校验、测试、原始需求、部署文档及六张界面截图。这里的“发布”指提交源码，不代表游戏服务已部署上线。

## 来源与完整性

源代码来自已交付 Git bundle 的提交 `cb48545fe6d2924587cab83820d3cd27bd58edeb`。42 个 UTF-8 文件经过两层 SHA-256 校验后恢复；游戏逻辑、模型适配器、测试与原始需求没有在发布过程中重新实现或改写。

- 压缩快照 SHA-256：`aee0430b73e6fa7e9716189ebb3d2211699d8c7f877bb243840a3f82f64ae559`
- 解压 JSON SHA-256：`44df3c376acd55a085ec555f44ed77f701b663c14c42a5b07c21de53dd500877`
- 恢复源码并生成截图的远程提交：[`431d412`](https://github.com/Eric-YHS/unsigned-verdict/commit/431d412be72376218b15f967ff4f8457bedde979)

六张 PNG 截图由同一源码在 GitHub Actions 的 Chromium 普通导航模式下重新生成，不声称与原本地截图逐字节一致。常规 CI 配置另行加入。README、部署说明和首次测试报告增加实际发布状态，本报告为新增文件。

导入使用临时分支。正式项目文件树不包含一次性导入工作流或分块文件；它们仅保留在 Git 历史中，便于审计。没有上传实际 `.env`、模型密钥、数据库、玩家存档、`node_modules` 或构建缓存。`.env.example` 仅为配置模板。

## 已实际完成的远程测试

原始运行：[Import verified MVP snapshot / run 35452053174](https://github.com/Eric-YHS/unsigned-verdict/actions/runs/35452053174)，结果为 **success**。

环境：GitHub 托管 Ubuntu 24.04、Node.js 22.16.0、Python 3.13.15、Playwright 1.57.0 / Chromium。

| 检查 | 实际结果 |
| --- | --- |
| 两层 SHA-256 与 42 文件恢复 | 通过 |
| `npm run check` | 20 个 JavaScript 模块通过 |
| `npm test` | 70 通过，0 失败，0 跳过 |
| `npm run build` | 通过，生成独立 `dist/` 运行目录 |
| 浏览器桥接模式，含响应丢失注入 | 7 通过，0 跳过 |
| 浏览器普通 HTTP 导航 | 6 通过，1 按设计跳过，0 失败 |
| 六张截图生成、源码提交与推送 | 通过 |

普通导航中跳过的是 `test_06_lost_response_retries_without_double_advancing`，因为该测试的故障注入接口只在桥接测试环境中提供；同一个测试已在前一个桥接步骤通过。这不是七项普通导航测试全部通过，也不是新增十三个独立测试。

普通导航实际覆盖桌面和移动端布局、刷新续接、文本转义与真实引用、五天流程和结局重开、证据选择、键盘操作，并通过浏览器直接访问同源 HTTP 服务。生产环境的 Secure Cookie、HTTPS 反向代理和网络拓扑不在这次测试范围内。

正式分支的后续检查由 `.github/workflows/ci.yml` 执行，包含 Node.js 22.16.0 / 24 双版本检查及普通浏览器测试；每次运行的状态以 [MVP checks](https://github.com/Eric-YHS/unsigned-verdict/actions/workflows/ci.yml) 为准。

## 尚未验证的边界

没有配置真实模型 API 密钥，因此未执行真实 LLM 联调、意图准确率测量或真人游玩时长测量。不以测试替身的状态机通过推断 AI 叙事质量已通过。Docker、生产 HTTPS 部署和公网访问仍未验证。Figma 设计未读取，当前界面属于独立视觉实现。

首次本地测试日志保留在 `docs/test-results/`，不会将它们冒充本次 GitHub Actions 的日志。完整远程原始记录位于上述 Actions 运行页面。
