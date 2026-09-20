# 复核修复的远程验证记录

日期：2026-09-20（Asia/Singapore）。逐项结论与配置说明见 [REVIEW_FIXES.md](REVIEW_FIXES.md)。

## 已实际完成的验证

基线：`b0f2b6835987f275de76dd2b4e6737f2c07dd674`。

经验证的修复提交：[`118c698`](https://github.com/Eric-YHS/unsigned-verdict/commit/118c6987f6dff41c4a1f6e82373e57477392bda9)。

远程运行：[`Verify reviewed hardening patch / 35505077997`](https://github.com/Eric-YHS/unsigned-verdict/actions/runs/35505077997)，全部步骤 **success**。GitHub 托管 Ubuntu 24.04，Node.js 22.16.0，Python 3.13.15，Playwright 1.57.0 / Chromium。

| 检查 | 已确认结果 |
| --- | --- |
| 基线、传输包及修改后文件 SHA-256 校验 | 21 个指定文件全部通过 |
| `npm run check` | 26 个 JavaScript 模块通过 |
| `npm test` | 102 通过，0 失败，0 跳过 |
| `npm run build` | 通过 |
| 普通浏览器导航 | 13 通过，2 按设计跳过，0 失败 |
| 桥接浏览器故障注入 | 11 通过，4 按设计跳过，0 失败 |
| 参考截图未改写、只提交指定文件 | 通过 |

浏览器共有 **15 个不同用例**，两种模式重复运行部分用例。普通模式跳过 #06/#14（响应丢失注入）；桥接模式跳过 #09/#12/#13/#15（需要正常 origin、存储、下载或浏览器路由）。每个用例均至少在一种适用模式下实际通过，不将 24 次通过计为 24 个独立场景。

普通导航已验证：草稿与材料刷新恢复、重开与删档清理、同房间禁用、空重试安全、证据展开保持、409 自动同步成功/失败两条路径、损坏存档恢复页面、原始备份下载、Markdown/JSON 导出、存储访问被拒、桌面/移动端布局。桥接测试验证断线后的幂等重试以及不误删后来新写的草稿。

`public`、`server`、`tests` 三个远程子树分别与本地经测试的 Git 对象一致：

```text
public d5aded58e510be86a56372c01ae4845da9228cd5
server c320b02deb4409137c572de17d6b270f83d8426c
tests  afb8d8616dfb2a2dc76eaaebabe1619cef839c2f
```

## 正式分支与后续检查

正式文件树移除 `.review-import/` 及一次性导入工作流，仅在 Git 历史保留审计记录。标准 CI 增加普通导航与故障注入双模式，并要求测试结束后 `git diff --exit-code` 通过；Node.js 22.16.0/24 分别运行语法、单元/接口/子进程测试和构建。每次正式提交的实际结果以 [MVP checks](https://github.com/Eric-YHS/unsigned-verdict/actions/workflows/ci.yml) 为准；本记录不预先宣称尚未执行的后续运行结果。

## 限制

这次操作是源码提交，不是部署或生产数据库修改。没有上传实际 `.env`、令牌、数据库、玩家存档或字体文件。没有真实模型密钥，也没有调用付费模型；不据此声称真实模型质量、生产网络尾延迟、TLS/代理或 Docker 部署已验证。
