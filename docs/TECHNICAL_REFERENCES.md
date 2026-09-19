# 技术参考（实现时查阅的官方来源）

以下为技术文档，不替代用户的游戏设计，也不意味着本项目做了实时服务可用性或第三方政策认证。

- OpenAI Structured Outputs：<https://platform.openai.com/docs/guides/structured-outputs>。用于结构化回复请求；本地另作 Schema 和业务条件校验，处理拒答和截断。
- Node.js SQLite：<https://nodejs.org/api/sqlite.html>。使用 `DatabaseSync`；实测运行时 22.16.0。
- GitHub Actions setup-node releases：<https://github.com/actions/setup-node/releases>。
- GitHub Actions checkout：<https://github.com/actions/checkout>。
- GitHub Actions setup-python：<https://github.com/actions/setup-python>。

工作流只授予 contents:read，未设置部署令牌或模型密钥，也不会在 CI 中运行付费意图评估。Actions 的 major 标签会随维护更新；有供应链固定要求时，由仓库维护者审核并改为完整提交 SHA。
