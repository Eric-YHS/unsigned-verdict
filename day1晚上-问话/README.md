# Day 1 晚上 · 走廊问话

《未签的判决》Day 1 夜的第二幕：Bertha 在偏僻走廊拦下老仆人，靠言语说服她
说出"Rochester 为嫁妆娶她"的真相。**接在书房之后**（书房"离开书房"按钮 → 本幕）。

## 一句话机制
- Bertha **默认带着物证**（婚约 + 父亲的信）来 —— 本幕**没有"是否出示物证"环节**。
- 仆人立场由**玩家输入是否有说服力**决定（像辩论）：每命中一个"钱相关"论点 → 说服力 +1。
- 两种可抵达立场：**愿意帮 Bertha**（`full`）/ **中立·沉默**（`none`）。
- **铁约束**：「愿意帮」分支必须说出 **"他娶您，是为了您的嫁妆。不是爱。"**
- 必须先和老仆人说上话，才能「离开走廊」；没说之前点离开，只给一句温和的提醒。

## 文件
| 文件 | 作用 |
|---|---|
| `问话.src.html` | 结构源（改结构改这里） |
| `问话.css` | 样式（几何沿用 consultation：16:9 屏 / 上方 70% 舞台 / 下方 30% 对话栏） |
| `问话.js` | 交互引擎（回合制对话、Scope Gate、立场判定、笔记/抽屉、URL 参数） |
| `问话-script.js` | 剧情 / 数据（话题白名单、仆人台词、证据本、出口） |
| `tools/build-standalone.mjs` | 构建自足单文件 `问话.html` |
| `tools/verify.mjs` | 端到端验证（file:// 直开、跑完整交互链、截图到 `mock/`） |
| `tools/handoff-test.mjs` | 验证「书房 → 本幕」跳转与参数传递 |
| `问话.html` | **构建产物（勿手改）** |

> ⚠️ 交付铁律：产物必须**自足单文件**——预览面板/双击打开时页面根目录=文件所在文件夹，
> `../assets/*`、`../styles.css`、`../shared/uv-state.js` 都会 404 → "有样式、没美术"。
> 所以构建脚本把 CSS/脚本/三张美术全部内联（走廊背景 + Bertha 立绘 + 仆人立绘，data URI）。

## 构建 / 验证
```bash
cd "day1晚上-问话"
node tools/build-standalone.mjs      # 生成 问话.html（约 5.7 MB，美术全内联）
node tools/verify.mjs                # 跑到 mock/ 截图 + 断言
node tools/handoff-test.mjs          # 验 书房→问话 跳转带参
```

## 美术
- 背景：`../assets/day1-questioning-corridor-source.jpg`（720×426，仅此尺寸）
  → 用 `brightness(.6)+颗粒+暗角` 把放大的糊读成"夜雾"；背景不承担可读信息。
- 立绘：`../assets/bertha-aligned.png` / `servant-aligned.png`（1536×740 透明对位图）
  → `object-fit:cover` 整层铺进舞台（与客厅同法），Bertha 在左、仆人在右，正面相对。

## 跨幕状态（契约 v1 · `../shared/uv-state.js`，三幕共用）
- 进：`?v=1&found=marriage,letter&testimony=none&from=study`（书房出口发）
- 出：`../day2 consultation/consult.html?v=1&found=…&testimony=full&from=questioning`
- 物证 id：**`marriage`（婚约）/ `letter`（父亲的信）**；证词：`none|partial|full|lost`。
- 各幕只走 `UVState.decode/encode`，不自己拼查询串。

## 待办
- Day 2 客厅主场景尚未建（`day2 consultation/` 目前只有 mock），本幕出口先指向其 `consult.html`。
- 逐角色系统 prompt 未写；本幕台词为脚本兜底，LLM 接口已在 `问话.js` 的 `resolveTurn` 处留好。
