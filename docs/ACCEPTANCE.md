# MVP 验收矩阵

需求引用对应 `requirements.original.md` 中的章节。自动化的“通过”指代码契约，不等于真实模型语义与玩家体验已达标。

| 需求 | 实现位置 | 自动化证据 | 尚待实测 |
| --- | --- | --- | --- |
| 5 天 Bertha 单视角，§2/§6 | catalog、engine、UI | 日期门槛、全流程浏览器测试 | 实际局长 |
| 4 类证据均可达，§5.2/§7.2 | content、engine | 4 类获取链、每类至少一位有效对象 | 询问措辞的模型鲁棒性 |
| 物证先行 + 主动询问证词，§4.1 | physicalReady、testimony guard | 无物证、错误证人、被动供给、混合非法提议拒绝 | 模型是否恰当提示而不泄密 |
| 自由输入语义理解，§4.3 | prompts、ModelNarrator | 请求协议、Schema、失败回退测试 | 真实模型 >80% 准确率未测 |
| 3 NPC 三态、无隐藏分数，§4/§5 | enum、recordLens、UI | 逐态变化、低置信度中性、不强制收敛 | 反应可感知性 |
| 不同材料对不同人物作用不同 | content.effective、语义分析 | 错用不惩罚，允许不改变 | 角色表现自然性 |
| Rochester 不可改变且动态反制 | counter prompt、engine | 对手不可说服、3 策略合同、每日冷却 | 真实策略多样性 |
| 每次 Rochester 发言 ≥1 条真实引用 | realQuotes、UI | 直接/自动发言、伪造 ID 修复、浏览器回看 | 正文是否合理利用引用 |
| 隔离但无死路 | availableNpc、advance | 次日解除、替代证人、终日医生可接触 | 节奏是否足够紧张 |
| 3 结局同等地位 | determineEnding、endingScreen | 通过真实合法行动到达三条分支、部分说服兜底 | 模型下的路径分布 |
| 断线/异常不破坏存档 | HTTP、Store、客户端 | 幂等、并发、SQLite 重启恢复、丢失响应重试 | 多实例部署不在范围 |
| 安全与隐私 | headers、会话、投影 | CSRF、会话隔离、XSS、路径白名单、删除/到期 | 外部渗透测试未做 |
| 响应式与可操作性 | app、styles | 1440 桌面、390 手机、键盘、截图 | 更多设备与辅助技术 |

测试用叙事器为显式队列，仅在 `tests/fixtures/narrator.mjs`；不会被 `server/index.mjs` 或运行构建导入。合法路径测试证明**在相应合规 AI 提议下存在可达路径**，不意味着任意模型或任意措辞都会得到同一结果。
