> **当前产品规则（2026-09-23）：四天三晚，第四天白昼最终鉴定。** 这次以设计者最新反馈及四天细案为准，替代旧 v3 五天时序。保留四类材料与三种结局，不扩大为第四个可探索夜晚；失败后的夜景属于结局尾声。入口只保留原版庄园首页，人物档案可选。连续文字移到“播放与辅助设置”，不再并列展示两套模式。详见 `docs/STORY_ALIGNMENT.md`。
>
> 未标记时序的旧 v1 存档仍按原五天规则续玩并显示兼容提示，避免改写已发生的台词和进度。重新开始使用新时序；原始记录可先导出。历史审查报告中的旧天数和旧测试统计只记录当时版本，不是当前设计规范。

# 未签的判决 · The Unsigned Verdict

**四天三晚里，让自己的版本被听见。**

按需求文档已锁版的 **MVP v3：4 天 3 晚、4 类证据话语弹药、3 个可改变 Lens 的 NPC、Rochester AI 反制、3 结局**实现。采用原生 Web 界面、Node.js 服务端和 SQLite，**零生产依赖**。

![开局界面](docs/screenshots/welcome-desktop.png)

## 先说明交付边界

代码、规则引擎、服务端模型接口、界面及自动化测试均已实现。**没有 API 密钥时是明确标识的界面预览，不会用关键词匹配冒充意图理解，也不会自动补全证词或改变 Lens。**完整 AI 玩法需要配置模型后重开。

本次没有调用真实付费模型；意图识别准确率、对话手感及 15–25 分钟局长仍需真实模型和玩家验证。测试用脚本化叙事器只在 `tests/` 中，生产服务器不会加载它。界面为原创哥特风格实现，未访问或逐像素复刻 Figma。本项目已提交至私有仓库 [Eric-YHS/unsigned-verdict](https://github.com/Eric-YHS/unsigned-verdict) 的 `main` 分支；源码上传不等于网站已部署，发布与远程复验记录见 [发布报告](docs/PUBLISH_REPORT.md)。

## 本地启动

需要 **Node.js 22.16.0 或更高版本**。本次实测 22.16.0；该版本可能显示内置 SQLite 的实验性提示，不影响本项目测试运行。无需 `npm install`。

```bash
git clone https://github.com/Eric-YHS/unsigned-verdict.git
cd unsigned-verdict
npm start
```

私有仓库克隆需要你的 GitHub 账户已在本机授权；解压源码包运行时可省略 `git clone`。

浏览器打开：

```text
http://127.0.0.1:3000
```

Windows、macOS、Linux 都可运行 Node 项目；本次实际验证环境是 Linux。不要用 `file://` 直接打开 HTML，它需要同源 API。

### 开启真实 AI

```bash
# Windows PowerShell 对应：Copy-Item .env.example .env
cp .env.example .env
```

仅在服务端 `.env` 配置：

```dotenv
LLM_API_KEY=在本机填写你的模型密钥
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
LLM_RESPONSE_FORMAT=json_schema
```

重启 `npm start`，重新开始游戏。模型名是可替换的配置示例，不代表已确认你的账户权限或该提供方的实时可用性。接口使用 Chat Completions 的结构化 JSON 输出；兼容提供方需支持相同请求字段。仅在明确了解兼容性时设为 `json_object`，服务端仍严格校验结果。**不是所有“OpenAI-compatible”服务都支持这里的全部字段。**

密钥不会进入浏览器、存档、构建产物或 Git；不要写入 `public/`，不要在聊天里发送密钥。健康检查的 `mode: ai` 只表示配置存在，不表示模型连通成功。

AI 模式会将本局对话及相关游戏材料发给你配置的模型提供方，开始前界面会提示。`store:false` 是请求字段，不是对第三方日志、滥用监测或保留政策的承诺；部署者需要核实所选提供方政策。

## 玩法

白天在客厅见医生，夜晚到书房或阁楼调查，走廊寻找老仆人，第三夜起可以前往花园。通过左侧按钮主动推进时段，**没有倒计时催促，也不会因天数变化自动说服人物**。

先调查物证，再向相关见证者主动询问。获得证词后，材料才可以作为完整证据参与说服。右侧可选择“带入这次对话”，再选择交谈对象，使用自己的话发声。材料也可以在自由输入中被提及，不强制勾选。

人物卡、神态和对话记录呈现 Lens 变化；它是“别人怎么看我”，不是玩家的健康值、正确率或进度条。Rochester 可以改变别人的解释、暂时隔离接触，且每一次发言都会附上可追溯的玩家原话。第四天在客厅请求最终鉴定，三种结局以同等视觉地位呈现。

## 功能落点

| 模块 | 实现 |
| --- | --- |
| 叙事流程 | 四天三晚昼夜、五处地点、第一人称、手动鉴定与重开 |
| 证据 | 四类，地点/日期限制、物证与主动证词双路径、错用不扣分 |
| NPC | 医生、玛丽、仆人各三态 Lens；Rochester 不可被说服 |
| AI | 意图分析、角色回应、历史上下文、独立对手调用、结构化结果校验 |
| 反制 | 重新说服、隔离、替代叙事；真实原话引用；每日冷却 |
| 结局 | 成功证明 / 逃跑无证明 / 失败放火；包含部分说服的兜底 |
| 存档 | SQLite、浏览器专属会话、重试幂等、版本冲突保护、导出与删除 |
| 界面 | 中文响应式界面、键盘操作、手机布局、减少动画设置 |

## 测试与构建

```bash
npm run check
npm test
npm run build
```

`dist/` 是不含密钥或存档的运行包。它不是可以直接部署到 GitHub Pages 的纯静态站点；仍需要 Node 服务器。

浏览器测试是可选开发依赖，不是游戏运行依赖：

```bash
python -m pip install -r tests/e2e/requirements.txt
python -m playwright install chromium
python tests/e2e/smoke.py
```

受浏览器管理策略限制的渲染环境可运行：

```bash
VERDICT_OFFLINE_BRIDGE=1 python tests/e2e/smoke.py
```

后一种模式把同样的界面脚本离线加载到浏览器，并调用真实本地 HTTP API，但**不验证浏览器自身的 Cookie/CSP 执行**，详见 [测试报告](docs/TEST_REPORT.md)。

手工编写的 30 条意图测试样例可用于后续真实模型评估，必须显式选择联网调用：

```bash
npm run eval:intents                    # 只显示说明，不调用模型
npm run eval:intents -- --live --limit 6 # 有费用风险，需先配置密钥
```

这不是已获得 >80% 准确率的报告；预期标签还需要独立人工复核。

## 目录

```text
public/                原生前端、样式、图标；无远程字体或图片依赖
shared/                公共展示数据、JSON Schema
server/engine.mjs      权威状态转换、证据/Lens/反制/结局规则
server/content.mjs     仅服务端可见的证据、角色与结局文本
server/prompts.mjs     主叙事与 Rochester 提示词
server/narrator.mjs    可替换模型接口；明确区分 AI 与无 AI 预览
server/http.mjs        会话 API、安全头、并发与速率保护
server/store.mjs       SQLite 持久化、过期清理、幂等请求记录
scripts/               检查、构建、可选模型评估、安全发布辅助
tests/                引擎、HTTP、提供方适配器与浏览器测试
docs/                 原需求、版本取舍、验收矩阵、测试报告、截图
```

## 部署与 GitHub

生产部署见 [部署说明](docs/DEPLOYMENT.md)。附 `Dockerfile`、`compose.yaml` 和 GitHub Actions 检查配置。GitHub 上已执行源码校验和自动化复验，详见 [发布报告](docs/PUBLISH_REPORT.md)；Docker 和生产 HTTPS 部署仍未验证。

当前项目位于已确认的私有仓库根目录，默认分支为 `main`，不需要再运行发布辅助。以下命令仅供将来向其他已确认的仓库导入副本使用：辅助不会创建远程仓库、不覆盖已有目录、不推送默认分支、不强制推送。

```bash
npm run publish:github -- --help
# 本地已有 Git 登录与作者配置时，显式指定目标：
npm run publish:github -- --repo https://github.com/OWNER/REPO.git --branch feat/unsigned-verdict-mvp
```

默认导入到目标仓库的 `unsigned-verdict/` 子目录；`--directory .` 只允许在不会覆盖现有文件时使用。已有目标分支会拒绝推送。子目录导入后，需将工作流放到仓库根 `.github/workflows/` 并调整工作目录，GitHub 才会执行它。发布前检查原需求文档是否适合目标仓库的公开范围。

## 设计与内容说明

[版本取舍](docs/IMPLEMENTATION_DECISIONS.md) 清楚列出 v3 与附录之间的冲突，以及为避免死路而补充的时段、隔离和兜底规则。[验收矩阵](docs/ACCEPTANCE.md) 对应每项机制及验证状态。

游戏中的精神医学、婚姻财产和人物说法是给定设计的虚构设定与角色立场，不构成现实医疗或法律意见。故事含精神压迫、禁闭及非写实火灾结局。没有将结局包装成现实应对建议。未替项目所有者选择开源许可证；发布前由所有者决定授权方式。


## 角色动画（2026-09-24）

剧情舞台使用可交互的 **2D 分层骨骼角色动画**，而非整张人物贴图或背景缩放。
人物的肩/肘/腕、髋/膝/踝、头部和面部独立驱动；医生记录、沉思、拒签，
Rochester 指责，仆人犹疑/作证与第一人称翻日记等动作接入已确认剧情。
所有动作服从同一播放时钟、暂停、减少动态、引用阅读和网络忙态。
实现、范围与测试命令见 [角色动画说明](docs/CHARACTER_ANIMATION.md)。


## 第一天夜间书房搜证

第一夜进入书房可在原作者画面上查看五处热点，翻阅婚约副本与父亲残信；确认收下才存入服务器，随后可带着材料去走廊找仆人。物证不自动成为证词。来源、审查发现、旧存档兼容及验证说明见 [Day 1 书房集成审查](docs/DAY1_STUDY_REVIEW.md)。当前界面/服务版本为 `2026.09.24.3`，更新代码后需重启正确目录的游戏进程。
