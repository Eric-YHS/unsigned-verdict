# Day 2 合并后 CI：发布工具克隆稳定性补充

## 实际发现

PR #3 的集成验证 35682921778、标准 PR CI 35683114266 全部通过，随后合并为 7533600。
主分支运行 35683279580 的 Node.js 24 和双模式浏览器通过；Node.js 22.16.0 为 160/161，唯一失败是原有 `tests/tooling.test.mjs` 的本地发布辅助工具测试。

该测试期望拒绝覆盖已有路径，但在断言前的 `git clone` 阶段，Git 2.55.0 报本地 `.git/objects/...` 文件复制失败。它不是游戏 API、证据、存档或 Day 2 场景断言失败，不能通过删断言或只重跑到绿色来处理。

## 处理与证据边界

发布工具改用 `git clone --no-local`：即使用户 Git 配置将 URL 重写为本地路径，也使用 Git 传输而不是文件系统对象复制优化。正常 HTTPS/SSH GitHub 地址的权限、目标和拒绝覆盖规则不变。

Git 官方文档明确提示本地克隆优化可能与源仓库并发修改竞争；receive-pack 默认可以触发后台维护。本次日志证明失败发生在对象复制路径，但不能单凭这份日志证明具体哪个后台进程移动了对象，因此不将该推断写成已复现的确定根因。

测试只在自己创建的临时全局配置中关闭 `gc.auto`、`maintenance.auto`、`receive.autogc`，不修改操作者真实 Git 配置。增加 Git trace 断言确认使用 `--no-local`，在首次推送后同步 repack，再验证后续克隆、拒绝重名分支、拒绝覆盖文件、dry-run 不推送、主分支不变和 `git fsck --full`。

## 验证范围

本地 Node.js 22.16.0 / Git 2.47.3 上，专项测试连续 10 轮通过，每轮 2 项。所有拒绝覆盖断言保留，没有添加失败重试、跳过或放宽断言。完整仓库测试仍为 161 项，最终远程结果以本补充 PR 和合并后主分支 CI 为准。

本补充只更改发布工具、对应测试和此说明，不改游戏运行时、Day 2 内容、玩家存档或部署配置。

技术依据（Git 官方文档）：
- https://git-scm.com/docs/git-clone ：`--local` / `--no-local` 与并发修改警告。
- https://git-scm.com/docs/git-config ：`receive.autogc`、`maintenance.auto`、`gc.auto`。
