# 未签的判决 · The Unsigned Verdict

哥特式第一人称叙事游戏原型。故事发生在 1842 年的英国庄园：女主角被丈夫以"家族遗传性疯癫"为由，等待一纸将她永久关进阁楼的精神鉴定。玩家要在 **4 天 3 夜** 里找齐 **3 条证据**、取得证词，改变医生手中那支尚未落笔的笔——结局有 **2 种**。

> 他们替我命名。这一次，我能否让自己的版本成为事实？

---

## 当前进度

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| 首页（标题入口） | ✅ 已完成 | 点击"开始这四天"进入人物档案 |
| 人物档案 | ✅ 已完成 | 4 名角色横向展示，点击查看介绍 |
| 第一次会诊 | 🚧 对话原型 | 可跑通对话流程，尚未接入完整规则 |
| 4 天 3 夜主线 | ⬜ 未开始 | — |
| 证据收集系统 | ⬜ 未开始 | — |
| 双结局判定 | ⬜ 未开始 | — |

---

## 目录结构

```
unsigned-verdict/
├── index.html          # 首页 + 人物档案（两屏，纯静态）
├── styles.css          # 全局样式
├── app.js              # 两屏切换 + 角色数据
├── assets/             # 运行时素材
│   ├── manor.png                 # 首页背景（庄园）
│   ├── dossier-scene-clean.png   # 人物档案背景（空客厅）
│   ├── bertha-aligned.png        # 已对齐到场景的人物图 ×4
│   ├── rochester-aligned.png
│   ├── doctor-aligned.png
│   └── servant-aligned.png
├── consultation/       # 第一次会诊（对话原型）
│   ├── consult.html
│   ├── consult.css
│   ├── consult.js          # 对话流程控制
│   ├── consult-script.js   # 台词与分支脚本
│   └── llm.js              # 可选 LLM 接入层（默认关闭）
└── tools/              # 素材处理脚本
    ├── repair_scene.py         # 人物图对齐到场景（需 cv2 / numpy）
    └── scene-alignment.json    # 对齐矩阵与误差记录
```

---

## 本地运行

**方式一：直接打开**

双击 `index.html` 即可。项目无构建步骤、无框架依赖。

**方式二：本地服务器（推荐）**

```bash
cd unsigned-verdict
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

从 `index.html` 首页点"开始这四天"进入人物档案，在任一角色卡片上点"第一次会诊 →"进入会诊页。

> 直接访问人物档案：在 URL 后加 `?screen=dossier`

---

## 人物

| # | 角色 | 定位 |
| --- | --- | --- |
| 01 | Bertha Mason | 被叙述的人。玩家视角，等候鉴定的妻子 |
| 02 | Edward Rochester | 既定叙述的主人。她的丈夫，已先讲完"疯妻"的故事 |
| 03 | The Physician | 尚未落笔的裁决者。受罗切斯特邀请而来，自认中立 |
| 04 | The House Servant | 被迫沉默的见证者。知道真相但害怕成为下一个被说成"记错了"的人 |

---

## 会诊页与 LLM 接入

会诊页**默认使用本地脚本驱动**（`consult-script.js` 中的台词与分支），**不会**发起任何网络请求。

如需接入真实大模型，编辑 `consultation/llm.js`，填入三项配置后显式启用：

```js
{
  enabled: true,
  endpoint: "https://your-endpoint/v1/chat/completions",
  apiKey: "你的密钥",
  model: "模型名"
}
```

⚠️ **密钥请通过环境变量或未提交的文件注入，不要写进仓库**。`apiKey` 默认为空字符串，仓库中不含任何凭据。

---

## 素材说明

- 全部美术素材为 **AI 生成**，时代参考 1840 年代英国庄园，写实年代电影质感。
- 人物图已通过 `tools/repair_scene.py` 对齐到场景坐标，对齐矩阵与像素误差记录在 `tools/scene-alignment.json`，便于后续复算。
- 角色原型取自公有领域文学形象，剧情为原创改编。

---

## 已知问题

- **字体**：`styles.css` 从 Google Fonts 引入 Noto Serif SC 与 DM Mono。国内网络可能加载缓慢，已配置中文衬线降级链（思源宋体 → 宋体 → SimSun → Georgia），加载失败时不会崩版。
- **会诊页**：目前只有第一次会诊，尚未接入证据呈示与结局判定逻辑。
- **移动端**：人物档案页在窄屏下的布局仍在调整。

---

## 本仓库不包含

以下内容属于开发过程产物，未纳入版本管理：

- 旧版 React + TypeScript 完整原型（`src/`、`packages/`、`server/`）
- 动效实验版（氛围 + 镜头动效，已废弃）
- 验证脚本 `verify_*.cjs`（含本机绝对路径与 Playwright 依赖）
- 31 张开发验证截图
