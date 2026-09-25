# Day 3 白天 · 会诊场景设计（v8 · 已落地）

依据：`/Users/luoxiwen/unsigned-verdict/docs/requirements.original.md` 第 3017 行起「Day 3·深入与压制加强」。
遵循已拍板口径：不做对抗式「选证据 × 选对谁说」，玩家推进靠自由输入 + 脚本台词；**证据本沿用 Day 1 夜的代码，不重新设计**；美术素材全部复用 `assets/`；医生的立场前端不可见。

> ## v8（**已落地**）：把设计稿抬成生产幕，并把与 Day 1/Day 2 断开的地方接回去
>
> 用户指出四件事，全部实测复现，根因见 **第十三节**：
> 1. **跳转不了** —— `day3 consultation/consult.html` 根本不存在（只有 `mock/`）。走廊的出口一直指着它。
> 2. **「继续」按钮跑到了画面正中** —— 本幕同时引 `问话.css` 与 `consultation/consult.css`，
>    **两份都定义 `.dialogue-actions`**，属性互补拼出一个两份表里都没有的组合（实测右距 725px，应为 76px）。
> 3. **证据本与 Day 1/Day 2 断开** —— 本幕自带**第三套**证据数据与渲染器，没走 `shared/uv-book.js`，也没读 URL 的 `found`。
> 4. **「设计稿 · 证词 ⇄」徽章** —— v7 的预览脚手架，删掉（它本来就不是剧本的一部分）。
>
> 结论一句话：**Day 3 白天 = Day 1 白天的骨架 + Day 3 的脚本**。本幕不该有自己的样式表内容，
> 也不该有自己的证据本。执行清单见 13.4 / 13.9。
>
> **执行结果（2026-09-25 落地）**：13.4 / 13.9 已全部执行完。新建 `consult.src.html` / `consult.css`（0 条规则）/
> `day3-script.js` / `llm.js` / `consult.js` / 构建产物 `consult.html`（0.47MB，外部引用 0）；走廊出口一字未改。
> 实测三条已对齐：按钮 `flex-direction:row` + 右距 76px（与 Day1 逐项相同）、`--bar-height:30%` + 舞台高 605 +
> `object-position:50% 50%` + 仆人下摆裁 66px、证据本走 `UVBook` 且 `found` 从 URL 读。另修一处自查出的 bug：
> 医生台词判据从 `NL.askDoctor` 改为 `NL.askDoctor && NL.isLive()`（否则 llm.js 加载但未配 endpoint 时会覆盖脚本台词）。
> 未做：`tools/build-combined.mjs` 标题改写、三幕总装重出。Day 3 夜 `garden.html` 仍待制作。
>
> **v8.1 补丁（2026-09-25，用户截图报障）**：玩家回合的 `[输入框][说出][保持沉默][结束今晨的会诊]` 挤在对话栏左侧、输入框露原生白底。
> 根因是 **id 与框架表错配**：本幕用 `<input id="say-input">`（第 59 行），但所引的 `consultation/consult.css` 只定义了 `#player-input`
> → `#say-input` 命中 0 条规则，没有 `flex:1`，退回浏览器固有宽 153px，整排被 `flex-start` 挤到左边。
> 修法：把该表 `:53/:54/:55/:69` 的 `#player-input` 扩成 `#player-input, #say-input`（Day1 页面无 `#say-input`，零影响），重建本幕。
> 实测改后 `#say-input` flex-grow=1、宽 1073px、内边距 8px 11px，末位按钮右距视口右 **76px** —— 与 Day 2 白天输入行**逐项相同**。
> （Day 1 白天输入框宽 1214px 是因为它本就没有「结束今晨的会诊」按钮，属功能差异，非缺陷。）

> **v7 改了什么**：
> ① **接上对白引擎**——设计稿原先只是静态排版：`.speak-button` 没绑事件、`player-turn` 写死常显，
>    所以点「说出」毫无反应。现在照搬 `consultation/consult.js` 的引擎（队列 / 继续 / 玩家回合 /
>    插入节拍），Day 3 的 14 拍台词与三条证词分支全部可跑通。见第七·B 节。
> ② **说话人强调**——`data-speaker` 之前是硬编码的 `"doctor"`，从没被改写。
>    现在由引擎每拍改写，Day 1 会诊那个「说话人亮起来」的效果回来了。见第七·B 节。
> ③ **修掉一个跨幕泄漏**：`问话.css` 里给仆人做的取景平移用的是裸类名，
>    会跟着这份样式表漏进本幕，把仆人图层推歪 150px（画面上出现"双影"）。
>    已把那条限定回 `.q-stage`，并在本幕覆盖层加了复位。见第七·C 节。
>
> **v6 改了什么**：样式表改成「引进来」而不是「抄一份」（`mock.css` 只有 4 条规则）；
> 场景里没有任何可点击物；还没找到的证据不进证据本。见第五、六、十节。

---

## 一、结论先行

Day 3 白天承担三件事：

1. **证据②闭环**——用 Day 2 夜阁楼拿到的母亲日记 + 仆人证词，在客厅正面推翻「家族遗传论」。
2. **证明「没有证词的物证不算证据」**——这是全剧的核心规则，今天必须让玩家当场撞上。
3. **埋第③条证据的钩子**——Rochester 与医生低声交谈，把玩家引向夜里的信箱与花园。

---

## 二、取证规则的最终口径（已拍板）

| 命题 | 口径 |
| --- | --- |
| 物证 | **一定拿得到**。它是调查的产物，不拿就卡流程，所以不设"没找到"分支 |
| 证词 | **未必拿得到**。取决于昨夜是否说服仆人 |
| 可信度 | **物证 ＋ 证词 = 医生才采信**；只有物证 → 被当成疯话/症状处理 |
| 面板职责 | 不是"展示我有多少证据"，而是**显示每条还缺什么**，以及缺了会怎样 |
| **在册范围** | **还没找到的证据根本不进证据本**——连"未发现"都不写。它不提示"这里有东西等你找" |

这条规则对 Day 2 / Day 3 / Day 4 通用，Day 3 白天是它第一次被玩家撞见的地方。

---

## 三、场景设定

| 项 | Day 3 白天 |
| --- | --- |
| 时间地点 | 第三天 · 上午 · Thornfield 客厅（复用 Day 1 底图 `dossier-scene-clean.png`） |
| 在场 | Rochester、医生、仆人（门边）、Bertha |
| 空间信号 | Rochester 不再退到壁炉边——他把椅子挪到医生身侧，压制变成物理距离 |
| 玩家手牌 | ① 父亲的信 / 婚约副本（物证 ✓，证词 ✗）② 母亲的日记（物证 ✓，证词取决于昨夜） |
| 场景可点物 | **无**。医生的笔记不做热点——它不是证据，就不该有交互（见第六节） |
| 唯一变量 | **仆人证词**：`sympathy` / `neutral` / `loyal` |

---

## 四、输入契约

```
day3.html?testimony=sympathy
```

| 参数 | 取值 | 含义 |
| --- | --- | --- |
| `testimony` | `sympathy` / `neutral` / `loyal` | 仆人是否愿意作证（默认 `neutral`） |

物证不进参数——按口径恒为真。等 Day 2 夜幕跑通后改读 sessionStorage。

---

## 五、证据本：抽屉 + 详情

**样式表是「引进来」的，不是「抄一份」的。** 本幕 head 里只有三条 link：

```
styles.css                    全站基底
day1晚上-问话/问话.css         ← 抽屉 / 笔记面板 / 文书卡 / 红笔圈 / 色板，全部在这儿
consultation/consult.css       ← Day 1 白天会诊页框架（舞台 / 对话栏 / 玩家回合）
mock.css                       ← 本幕自己的覆盖层，30 行、3 条规则（见第十节）
```

顺序有意义：`问话.css` 与 `consult.css` 都定义了 `.dialogue-bar`／`.character-emphasis` 等框架选择器，
把会诊页那份放在后面，框架以会诊页为准；`问话.css` 独有的抽屉／笔记／文书选择器无人争，原样生效。
这样 Day 1 夜改了抽屉，**三幕一起动**，不会再出现"两幕各写各的"。

位置锚点 `top:12.5% / right:2.2%` 与 Day 1 夜逐像素相同（实测：展开态 `l1290 t108 w200`，两侧完全对齐）。

```
.evidence-drawer.is-collapsed
├── .drawer-tab        收起态：右边缘一枚竖排页签（「证据本」）
└── .drawer-body       展开态：纸面淡出式折叠，不整块滑走
    ├── .rail-title    证据本
    ├── .rail-sub      今天要说的 · 客厅
    ├── #drawer-list   在册证据（只列已找到的）
    └── .drawer-detail-link   详情 ›
```

**抽屉一行都不改**：不另加计数行、不另加规则说明、不改底色深浅、不改 z-index。
Day 1 是什么样，这里就是什么样——"每条缺什么"由列表项自己的 `.is-pending` / `.is-settled` 说，
不再有第二处地方重复这件事。

### 在册内容

| 槽位 | 名称 | 状态文案 | class |
| --- | --- | --- | --- |
| 01 | Rochester 的经济动机 | 物证 ✓ · 缺仆人证词 | `is-pending`（琥珀） |
| 02 | 家族遗传论虚构 | 物证 ✓ · 证词 ✓ | `is-settled`（金 + 绿） |
| ~~03~~ | ~~Rochester 与医生的关系~~ | **不出现**——今夜才找得到 | `found: false` 直接过滤 |

规则写在数据里：每条证据带一个 `found` 标记，渲染前 `filter(e => e.found)`。
拿到第③条时翻成 `true` 就现形，不用改渲染代码。

抽屉里**没有任何计数行**——Day 1 的抽屉本来就没有，这里也就不加。
「合计在册 · N 件凭据」「物证＋证词齐备 · 1 / 2」只出现在全屏笔记面板的页脚（那是 Day 1 原生的），
计数口径同样只算在册的：找不到的条目不参与分母，否则等于告诉玩家"还有一条藏着"。

### 详情入口

`.drawer-detail-link`（「详情 ›」，斜体下划线）→ 打开全屏**笔记面板**：

- 左栏「取证方向」：在册证据的可切换索引（`N 件凭据 · 齐备 / 缺证词`）
- 右栏详情：每条凭据的 `.lead` 卡（含文书卡本体）+ `.credit` 可信度块 + `.doubt` 她的疑问
- 页脚：`合计在册 · 3 件凭据` ／ `物证＋证词齐备 · 1 / 2`

**不显示医生立场**——立场前端不可见，玩家只能从台词的称呼、口吻、提问方式里感知。

---

## 六、医生的笔记：不做可点击观察点（已删）

**决定**：删掉热点、弹窗、病历册内页样式（`.doc.is-notebook`）、提示条与相关脚本，一个不剩。

**理由**：它不是证据。证据本装的是"能替她说话的东西"，而医生的笔记本质上是**对手的笔录**——
给它交互，等于告诉玩家"这里有东西可以拿"，而实际上拿了也没用（它既不进证据本，也改变不了任何分支）。
一个点了没后果的可点物，比没有更糟。

它的信息功能由**第 1 拍旁白**承担就够了：

> 第三天上午。壁炉的火压得很低。医生在笔记上添了新的一行，写到一半停住了。

**留给以后**：那一页的内容（"反复出现而不可动摇——宜记为系统性被害观念"）如果还想用，
正确的位置是**医生的一句台词**，而不是一张能点开的纸。台词有说话人、有场合、能被反驳；
一张画得很精致的病历纸，只会把「他其实已经把她的真话记成症状」这件最重要的事**提前剧透**——
这条要在 Day 3 夜由玩家自己拼出来。

---

## 七、对话框与舞台几何

### 改动

| 项 | 原来 | 现在 | 为什么 |
| --- | --- | --- | --- |
| `--bar-height` | 30%（259px） | **24%（207px）** | 栏里四行内容实际只要 ~170px，30% 的黑边明显压过画面 |
| 美术对齐 | `object-position: center center` | **`center bottom`** | 见下 |

### 为什么必须同时改对齐

仆人立绘的像素一直画到对齐图的最下沿（alpha bbox = `y 176..738 / 740`）。
`center center` 会在上下各裁掉约 68px，于是**她的裙摆刚好被栏顶切掉 65px**。
改成 `center bottom` 后，裁切全部落在顶端：四人的头顶只上移约 16px，裙摆反而完整落在栏沿之上。

这条与栏高无关，只要栏高 ≥ **14.4%**（= 1 − 740/864）就成立。
实测（1536×864）：舞台 `0..657`，对话栏 `657..864`，仆人像素 `y 93..655`。

### 台词容量（写剧本时的硬约束）

栏高 24% 下，台词区的可用高度是 **68px = 两行**（17px / line-height 1.78）。1536 宽时每行约 81 个汉字。

- **安全上限：单条台词 ≤ 140 字**（两行以内）
- 提示行 `.player-prompt` 只有一行，≤ 90 字
- 超过就得拆句，或把 `--bar-height` 抬到 26–28%

24% 是"能坐下两行台词"的最小值：22% 只剩一行，20% 连一行都紧张。所以这不是随手调小，是压到临界。

---

## 七·B、说话人强调与对白引擎（v7 新增）

### 说话人亮起来 = 改写一个属性，其余交给 CSS

四人立绘的对位图层在 `consult.css` 里默认 `opacity: 0`，谁在说话就把 `stage.dataset.speaker`
改成谁，对应图层升到 `opacity: 1` —— 底图里本来四个人都画着，**图层带 `brightness(1.12)`，
亮起来的那一层就是"说话人变亮"**。规则早就写好了，缺的只是改属性的那行 JS。

```
引擎每拍做一次：stage.dataset.speaker = emphasisKey(beat)
  narration / ending      → "none"      四人全不亮（旁白不指人）
  monologue（内心）        → "bertha"    Bertha 亮
  dialogue speaker=谁      → 谁亮
玩家回合（playerturn）不指人 —— 保持上一拍，正好是"等她开口"的静止画面。
```

一拍的完整变化：`speaker` 署名、`dialogue-text` 正文（旁白/内心用 `.is-narration` 斜体、不加引号）、
三个区（继续 / 玩家回合 / 收束）互斥显隐、`data-speaker`。**全部照抄 `consult.js` 的 `render()`**。

### 引擎照搬，只换两处

| 项 | Day 1 白天 | Day 3 白天 |
| --- | --- | --- |
| 队列 / 推进 / 插入节拍 | `consult.js` | 同 |
| 玩家回合 | 自由输入 + 沉默 | 同 |
| NPC 即时回应 | `window.Narrative.askDoctor` | **设计稿不联网**：`MOCK_REPLY` 脚本兜底，生产版换成 `day3-llm.js` |
| 存档 key | `unsiged.day1.*` | `unsiged.day3.*` |

「说出」的即时反馈：按钮变 `……` 并禁用 → 520ms 后插入
`[Bertha 复述玩家原话, 医生回应]`，然后回到"继续"节奏。
空输入点「说出」不推进，只弹提示条 `先写下你要说的话，或者选择保持沉默。`

### 分支预览（设计稿专用）

URL 参数 `?testimony=sympathy|neutral|loyal`（默认 `sympathy`），与第四节契约一致。
右上角有一枚 `.mode-badge` 样式的徽章（**复用 Day 1 已有的类，不新增任何 CSS 规则**），
点一下切到下一个分支并重载。**上线前删掉这一个元素**。

它同时驱动两件事：仆人 / 医生说什么（分支节拍），以及**证据②在证据本里是齐备还是缺证词** ——
`neutral` / `loyal` 时证据本第 02 条会自己翻成「物证 ✓ · 缺仆人证词」，与第九节的矩阵逐条对应。

---

## 七·C、跨幕样式泄漏（v7 修）

`问话.css` 里有一条给仆人做取景补偿的规则：

```css
/* 修前 —— 裸类名，会跟着这份样式表一起被别的幕引走 */
.emphasis-servant { transform: translateX(clamp(-190px, -8cqw, -150px)); }
```

它是为 Day 1 夜写的（那边展开的证据本压在仆人身上，要把她往画面里挪）。
但本幕 `link` 了同一份样式表，于是这条也生效了：`emphasis-servant` 的
`getBoundingClientRect().left = -150`，对位图层整体左移 150px，
和底图上那个仆人错开 —— 画面上就成了**两个仆人**。

**修法（两道）**：

1. 根因：把那条限定成 `.q-stage .emphasis-servant`。夜戏行为逐像素不变，但它再也漏不出去。
   回填的护栏：`day1晚上-问话/tools/state-test.mjs` 50 项全过。
2. 免疫：本幕覆盖层加 `#screen .character-emphasis { transform: none }` ——
   本幕的取景不依赖另一幕的文件"写得对"。

**教训**：跨幕共享样式表时，任何一条**场景专属的取景补偿**都必须带自己舞台的前缀。
判断标准很简单——这条规则换到别的幕还成立吗？不成立，就得加前缀。

---

## 八、对白节拍（已落到设计稿，14 拍）

| # | 类型 | 说话人 | 内容 |
| --- | --- | --- | --- |
| 1 | narration | — | 第三天上午。壁炉的火压得很低。医生在笔记上添了新的一行，写到一半停住了。 |
| 2 | narration | — | Rochester 没有站在壁炉边。他把椅子挪到了医生身旁。 |
| 3 | dialogue | Rochester | "这两天她还算安静。不过您大概也听说了——她母亲最后，是那样。" |
| 4 | dialogue | 医生 | "Bertha 夫人，聊到你的母亲。你还记得她最后那几年吗？" |
| 5 | monologue | Bertha | 他头一次主动提起母亲。这不是关心，是铺一条路，看我怎么走。 |
| 6 | **playerturn** | 玩家 | 自由输入 / 保持沉默（沉默也是一次作答） |
| 7 | dialogue | 医生 | LLM 回应或脚本兜底（Day 3 语境：不再纯怜悯，多一分犹疑） |
| 8 | dialogue | Bertha | "医生，我母亲不是疯死的——她是被关死的。遗传是 Rochester 编的。"（原文） |
| 9 | dialogue | 仆人 | 仅 `sympathy` 时："她说的是真的。她母亲从牙买加的庄园来，被关起来，慢慢死的——和她现在一样。"（原文改写） |
| 10 | dialogue | 医生 | 分支见下表；齐备时："被关死的？这……Edward 说的是遗传……"（原文） |
| 11 | dialogue | Rochester | "医生，别听她的。她又开始编故事了。这是病的征兆——她连母亲的死都要重新解释。"（原文） |
| 12 | monologue | Bertha | 他不需要反驳证据。他只要把证据叫成症状。 |
| 13 | narration | — | Rochester 俯身对医生低声说了两句。医生点头。我一个字也没听见。 |
| 14 | ending | — | 医生："今天就到这里。明天上午，我会给出结论。" → 按钮「入夜 · 前往信箱与花园」 |

这 14 拍已经写进设计稿（`mock/day3-mock.html` 末尾那段 script 的 `HEAD_BEATS` / `TAIL_BEATS`），
第 9–10 拍是分支，插在第 8 拍之后。玩家回合选「保持沉默」时插入的是另一对节拍
（Bertha 内心「我没有开口……」+ 医生「你不说话，我也不逼你……」），然后同样接回第 8 拍。

**台账**：单条台词 ≤ 140 字（栏高 24% 只放得下两行）；提示行 ≤ 90 字。

---

## 九、分支矩阵（唯一变量 = 仆人证词）

| 证词状态 | 仆人反应 | 医生反应 | 后果 |
| --- | --- | --- | --- |
| `sympathy` | 上台作证 | "被关死的？这……Edward 说的是遗传……" | 证据②成立，Day 4 成功条件 +1 |
| `neutral` | 低声说一句模糊的话，或沉默 | "一本日记不足以推翻一份病史。" | 证据②停在半成，要求更多凭据 |
| `loyal` | 直接反咬："夫人的记性，这两年差得厉害。" | "我明白了。" | 证据②被压回，Rochester 压制成功 |

物证在三行里都是拿到的——差别**只**在有没有人肯替它背书。

仆人立场**由前面几幕累积决定，本幕不凭空翻转**：她在 Day 1 夜被说服成什么样，Day 3 白天就是什么样。
这一幕只负责"兑现"她的立场，不负责重新摇号。

---

## 十、与 Day 1 / Day 2 的差异

这一幕的版式**没有任何一样是新设计的**，全部来自已有两幕：

| 组成 | 来源 | 方式 |
| --- | --- | --- |
| 舞台 / 对话栏 / 玩家回合 / 标题 | Day 1 白天会诊 | `link consultation/consult.css` |
| 抽屉 / 笔记面板 / 文书卡 / 红笔圈 / 色板 | Day 1 夜·走廊问话 | `link day1晚上-问话/问话.css` |
| 客厅底图 + 四张人物对齐图 | `assets/` | 直接用 |
| 台词 / 分支 / 证据状态 | Day 3 自己 | `day3-script.js` |

**本幕样式表 `mock.css` 只剩 4 条规则**（41 行，含注释与文件头）：

1. `#screen { --bar-height: 24% }` —— 30% 的黑边压过画面；24% 是"能坐下两行台词"的最小值
2. `#screen .scene-art, #screen .character-emphasis { object-position: center bottom }` —— 见第七节，不改就切人
3. `#screen .character-emphasis { transform: none }` —— 复位；本幕不做取景平移，见第七·C 节
4. 窄屏断点跟着放大对话栏

除此之外一行不写。**要改外观，去改 Day 1 那两份**，三幕一起动。

**JS 也一样**：对白引擎整体照搬 `consultation/consult.js`（队列 / 推进 / 玩家回合 / 插入节拍 / `data-speaker`），
本幕只换台词、分支数据与 NPC 回应的来源。没有第二套写法。

**新建 / 改动**：

1. `day3-script.js` —— 全量台词 + 三套证词分支 + 证据数据（含 `found` 标记）
2. `day3.js` —— 引擎：`testimony` 参数读取、玩家回合、分支判定、抽屉开合、笔记面板、结果写入 `unsiged.day3.*`
3. `day3.html` —— 页面结构（三条 link + 舞台 + 抽屉 + 对话栏 + 笔记面板）
4. `llm.js` —— 复制一份并改 Persona：Day 3 语境 + 约束（不许否认与 Rochester 有旧交、不许提前自曝中立性问题）
5. ending 文案与目标换成 Day 3 夜（**合并一幕**：信箱 + 花园私聊）

> 生产版同样**不要复制 CSS**：把三条 link 留着，构建脚本（`tools/build-standalone.mjs`）会在打包时内联它们。
> 契约：本幕唯一的样式增量写进 `mock.css` 那 3 条，别的地方一律不动。

---

## 十一、实施顺序

1. 静态设计稿（**已到 v7，对白可跑通**）
   - 模块化源：`day3 consultation/mock/day3-mock.html` + `mock.css`（编辑都改这里）
     设计稿的**数据与交互都内联在 html 末尾那段 script 里**，生产版会拆成 `day3-script.js` + `day3.js`
   - 样式**只 link 不复制**（三条 link，见第五、十节）
   - **自足单文件**：`node tools/build-standalone.mjs mock/day3-mock.html mock/day3-mock.standalone.html`
     —— 预览/交付一律用这份。源文件引 `../../assets`、`../../consultation/consult.css`，
     直接预览会 404（就是"有版式、没美术"那个坑），必须内联后再看。
   - 截图（`--pre` 会在截图前先跑一段脚本摆出交互状态；`--pre` 里返回 Promise 会被 await，
     所以可以写 async 循环）：
     ```
     U=file:///.../mock/day3-mock.standalone.html
     node tools/cdp.mjs shot $U mock/v7-01-narration.png  --w 1536 --h 864
     node tools/cdp.mjs shot $U mock/v7-02-rochester.png  --w 1536 --h 864 --pre 'for(let i=0;i<2;i++)document.getElementById("continue-button").click()'
     node tools/cdp.mjs shot $U mock/v7-03-playerturn.png --w 1536 --h 864 --pre 'for(let i=0;i<5;i++)document.getElementById("continue-button").click()'
     node tools/cdp.mjs shot $U mock/v7-06-drawer.png    --w 1536 --h 864 --pre 'document.getElementById("drawer-tab").click()'
     node tools/cdp.mjs shot $U mock/v7-07-notes.png     --w 1536 --h 864 --pre 'document.getElementById("detail-link").click()'
     # 说出后 / 仆人作证：等动画，用 async --pre（见本次提交的命令行）
     ```
     状态：旁白（无人亮）／Rochester（他亮）／玩家回合／说出后（Bertha 亮）／仆人（她亮）／抽屉展开／全屏笔记面板。
     ⚠️ Chrome 残留进程会占着 9333 端口让后续截图卡死 —— `cdp.mjs` 已改成自动挑空闲端口，
     真卡住时先看 `lsof -nP -iTCP:9333 -sTCP:LISTEN`。
   - **对齐自检**（改了美术对齐或跨幕样式后必跑）：三人各自的强调态截图与"无人亮"那张做像素差分，
     差异区间应落在该人物 alpha bbox 之内。仆人若出现"双影"，就是又有取景 hack 漏进来了（见第七·C 节）。
2. 写 `day3-script.js` 全量台词与分支 —— **单条台词控制在 140 字以内**
3. 写 `day3.js` 引擎
4. 接线：Day 2 夜 → Day 3 白天 → Day 3 夜（单幕）

---

## 十二、已确认

- 物证恒可得，证词决定是否可信 —— 证据本负责显示"缺什么"
- **还没找到的证据不进证据本**，连"未发现"都不写；计数只算在册的
- 母亲真相（证据②）在 **Day 2 夜** 发现，Day 3 白天只做呈示与压制
- Day 3 夜「信箱 + 花园私聊」**合并一幕**
- 证据本沿用 Day 1 夜的代码与美术，不重新设计；位置锚点不变，**样式一行不改**
- **本幕样式表只 link 已有两份，不复制**；`mock.css` 仅 3 条覆盖（栏高 / 底对齐 / 窄屏）
- 证据本**默认收起**，点开才展开；抽屉里有「详情 ›」跳全屏笔记面板
- **医生的笔记不做热点**——它不是证据，就不给交互；信息由第 1 拍旁白承担
- 场景里**没有任何可点击物**（除抽屉与详情入口这两个 UI）
- 医生立场前端不可见
- **说话人强调沿用 Day 1 会诊**：引擎每拍改写 `stage.dataset.speaker`，对应图层亮起；
  旁白 / 内心不指人（旁白 `none`，内心指 Bertha）；玩家回合保持上一拍不动
- **对白引擎照搬 `consult.js`**，本幕只换台词、分支数据与 NPC 回应来源
- 玩家回合**不挂**脚本台词候选条，纯自由输入 + 沉默
- 仆人立场**自由选择但跨幕连贯**：`sympathy` → 开口作证；`loyal` → 白天直接反咬；`neutral` → 模棱两可或沉默
- 结尾的低声交谈钩子**只给一句旁白**，不做可点击观察点
- 对话框 30% → 24%，美术改底对齐；单条台词 ≤ 140 字
- 说话人强调照 Day 1 会诊：每拍改写 `data-speaker`，对位图层亮起；玩家回合不指人
- 「说出」= 立即反馈（按钮 `……` + 禁用）→ 插入 `[Bertha 原话, 医生回应]` → 回到继续节奏
- 分支预览徽章（右上 `.mode-badge`）**只是设计稿脚手架，上线前删掉**

（设计稿无待确认项，可直接进入 `day3-script.js`。）

### 待你拍板的两条旧账（与本次改动无关）

1. 项目记忆里写着"终版：不做任何证据本面板"，但代码实况是 Day 1 书房、Day 1 夜问话**两幕都实装了抽屉**。
   那条记忆要不要改成"只适用于 Day 2"？
2. `day2 consultation/consult.css` 那 284 行是自带 `:root` 与整套文书卡的自足版（`.d2-*` 前缀），
   将来大概率会和 Day 1 漂移。要不要也收编成 link 模式？

---

## 十三、v8 改造方案：把设计稿抬成生产幕，与 Day 1 / Day 2 对齐

> 本节是**施工方案**，尚未执行。上面各节描述的是当前设计稿（v7）的状态。

### 13.1 四个问题的根因（全部实测，不靠目测）

| # | 现象 | 根因 | 证据 |
| --- | --- | --- | --- |
| 1 | 页面跳转不了 | `day3 consultation/consult.html` **根本不存在**。走廊的出口早就指着它，探不到就原地提示「下一幕：day3 consultation/consult.html（尚未搭建）」 | `day2晚上/corridor-script.js` `exit.to = "../day3 consultation/consult.html"`；`ls day3 consultation/` 只有 `mock/` `tools/` |
| 2 | 「继续」按钮跑到画面正中 | 本幕同时引 `问话.css` 与 `consultation/consult.css`，**两份都定义了 `.dialogue-actions`**，属性互补 → 拼出一个两份表里都没有的组合 | 见下表 |
| 3 | 证据本与 Day 1/Day 2 断开 | 本幕自带**第三套**证据数据与渲染器（`EVIDENCE` + `renderDrawer` + `renderNotes`），没走 `shared/uv-book.js`，也没读 URL 里的 `found` | `mock/day3-mock.html` 第 107–201、271–458 行 |
| 4 | 「设计稿 · 证词 ⇄」徽章 | v7 为预览三条分支加的脚手架，复用了 `.mode-badge` | `mock/day3-mock.html` 第 36 行 |

**按钮的实测（1536×864）：**

| | `flex-direction` | `align-items` | `justify-content` | 按钮 x | 距右边缘 | 距栏中心 |
| --- | --- | --- | --- | --- | --- | --- |
| Day 1 白天 | row | center | flex-end | 1373–1460 | **76** | +649 |
| Day 2 白天 | column | flex-end | normal | 1374–1460 | **76** | +649 |
| **Day 3 设计稿** | column | **center** | flex-end | **725–811** | **725** | **0（正中）** |

三个属性来自两份表：`flex-direction: column` 来自 `问话.css`，`align-items: center` 与 `justify-content: flex-end` 来自 `consultation/consult.css`。
**没有任何一份文件写过这个组合**——它是两份表叠加出来的第三种布局。
这是「只 link 不复制」策略的**第二次翻车**（第一次是 v7 修掉的那条取景平移泄漏，见第七·C 节）。
教训记在这里：**跨幕共用一个选择器时，两份表不能都定义它**；要么收进共享表，要么只留一份。

### 13.2 另外两处「自己发挥」（同样该删）

| 项 | Day 1 白天 | Day 2 白天 | Day 3 设计稿 | v8 |
| --- | --- | --- | --- | --- |
| `--bar-height` | 30% | 30% | 24% | 30% |
| `object-position` | `50% 50%` | `50% 50%` | `50% 100%` | `50% 50%` |
| 舞台高（1536×864） | 605 | 605 | 657 | 605 |
| 仆人下摆被裁 | 66px | 66px | 40px | 66px（与另两幕相同） |

24% 与底对齐是 v2/v3 为「不切仆人」加的。实测结果是：**Day 1/Day 2 白天同样切仆人 66px**，
所以「切人」不是 Day 3 的问题，是三幕共同的取景口径。要么三幕一起改，要么三幕一致地不改——
**不能只有 Day 3 不一样**。见待拍板项 A。

### 13.3 目标结构

```
corridor.html ──[离开走廊]──▶ day3 consultation/consult.html ──[入夜]──▶ day3晚上/garden.html
        （已指好，一字不改）           （新建 · 自足单文件）                  （待制作）

Day 3 白天会诊页 = 四份共享样式 + 本幕脚本
  styles.css                  页面基底
  consultation/consult.css    ← Day 1 白天框架（舞台 / 对话框 / 玩家回合 / data-speaker）
  shared/evidence-drawer.css  ← 抽屉（全幕共享，2026-09-25 从 问话.css 抽出）
  shared/book-panel.css       ← 全屏证据本详情（三分类 + 文书卡 + 可信度 + 她的疑问）
  ./consult.css               ← 本幕覆盖：0 条规则（只有注释）

  shared/uv-state.js          URL 状态契约
  shared/uv-book.js           同一本账：抽屉与详情都从 found 渲染
  ./day3-script.js            Day 3 的台词 / 反制池 / 每条分类的独有文案
  ./consult.js                引擎（照 day2 consultation/consult.js 改）
```

**不再引 `问话.css`** —— 那条 `.dialogue-actions` 冲突随之消失，按钮自己就回到右下角。

### 13.4 文件清单

**新建（`day3 consultation/`）：**

| 文件 | 内容 | 依据 |
| --- | --- | --- |
| `consult.src.html` | 与 `consultation/consult.html` 同构；额外挂 `#book-panel`（三分类）与 `#bar-note`；**不挂** `#branch-badge` | Day 1 的 `consult.html` + Day 2 的 `#book-panel` |
| `consult.html` | 构建产物（自足单文件）← **走廊的目标就是它** | `node tools/build-standalone.mjs consult.src.html consult.html` |
| `day3-script.js` | 台词节拍 + Rochester 反制池 + 每条分类的「可信度 / 她的疑问」 | `mock/day3-mock.html` 的 `HEAD_BEATS` / `TAIL_BEATS` / `BRANCH_BEATS` + 设计文档第八、九节 |
| `consult.js` | 引擎：读 URL 状态 → `UVBook.render/renderNotes` → 队列推进 → 立场判定 → 出口 | `day2 consultation/consult.js` |
| `consult.css` | **0 条规则**，只写一段注释说明"这里为什么是空的" | — |

**改动（3 个文件）：**

1. `shared/uv-state.js` —— `KNOWN.from` 增 `"day3-consultation"`；`SCENES` 增 `DAY3: "day3-consultation"`
2. `consultation/consult.css` —— 补一条 `.bar-note`（Day 1 页面上没有这个元素，加了不影响它；Day 2/夜戏各有一份同款，收进共享表更省事）
3. `tools/build-combined.mjs` —— 外壳标题别再写死"Day1 夜 → Day2 早"；用三幕重出总装

**走廊一个字都不用改**——它指的路一直是对的，只是那条路的尽头没有房子。

### 13.5 本幕与 Day 1 早间会诊的唯一差别：link 清单

```html
<link rel="stylesheet" href="../../styles.css" />
<link rel="stylesheet" href="../../consultation/consult.css" />     <!-- Day 1 白天框架，逐字复用 -->
<link rel="stylesheet" href="../../shared/evidence-drawer.css" />   <!-- 抽屉 -->
<link rel="stylesheet" href="../../shared/book-panel.css" />        <!-- 全屏证据本 -->
<link rel="stylesheet" href="./consult.css" />                      <!-- 空的 -->

<script src="../shared/uv-state.js"></script>
<script src="../shared/uv-book.js"></script>
<script src="./day3-script.js"></script>
<script src="./consult.js"></script>
```

`mock.css` 的 4 条规则 → 生产幕 **0 条**。要改外观就去改共享那两份，三幕一起动。

### 13.6 证据本：改接共享层，状态自然接上

渲染与 Day 1/Day 2 用**同一段代码**：

```js
UVBook.render(drawerList, found);                                    // 抽屉：只列在册
UVBook.renderNotes({ index, detail, footCount, footCredit }, found, { // 详情：三分类
  variant: "brief", docMarkup: bookCard, credited: creditedSet,
  decorate: day3Decorate,                                            // Day 3 独有的可信度 / 她的疑问
  onSelect: ...
});
```

三条取证方向在 Day 3 白天的状态（全部由 URL 的 `found` 推导，不写死第几天）：

| 方向 | 物证 | 证词键 | 进 Day 3 白天时 | 证据本显示 |
| --- | --- | --- | --- | --- |
| ① 结婚动机 | 婚约副本 + 父亲的来信（Day 1 夜书房） | `t-marriage`（Day 1 夜走廊） | 两条都在 `found` | 已解锁 · 物证 ✓ · 证词 ✓ |
| ② 母亲疯癫的真相 | 医生的笔记（Day 2 上午）+ 母亲的日记（Day 2 夜阁楼） | `t-mother`（Day 2 夜走廊） | 物证有；证词看昨夜 | 已解锁 · 物证 ✓ · 缺仆人证词 / ✓ |
| ③ Rochester 与医生的关系 | —（Day 3 夜信箱） | 无 | **不在 `found` 里** | 详情面板「待解锁」；**抽屉里一条都不出现** |

标题一律用共享层的（`结婚动机` / `母亲疯癫的真相` / `Rochester与医生的关系`），
不再用设计稿里那套（`Rochester 的经济动机` / `家族遗传论虚构`）——三幕要读起来是同一本账。

**Day 3 独有的文案**（可信度说明、她的疑问）走 `UVBook.renderNotes` 的 `decorate` 钩子挂在详情末尾。
共享层当初就留了这个口子（`uv-book.js` 第 313–314 行），不用改共享层。

### 13.7 剧情适配：Day 3 的立场判定改为「按齐备的分类数」

Day 2 是单开关：`可信 = 手上有物证 && testimony === "full"`。
Day 3 手上是**两条各自独立齐备**的证据，用单开关会丢掉「哪一条站得住」这层信息：

| 齐备的分类数 | 医生 stance | 他的表现 |
| --- | --- | --- |
| 0 | `insane` | 只怜悯、只记录；玩家说什么都被折成症状 |
| 1 | `wavering` | 「被关死的？这……Edward 说的是遗传……」 |
| 2 | `believes` | 动摇到不敢下结论；夜里才会自己去想旧交这件事 |

**齐备 = `found` 里有该分类的 `t-*`**（`t-marriage` / `t-mother`）——与 `uv-book.js` 里 `settled()` 同一套判定，不另立标准。

**Rochester 反制池**（取自剧情设计 §三 Day 3）：

| 触发 | 他说的 |
| --- | --- |
| 默认（循环） | 「医生，别听她的。她又开始编故事了。这是病的征兆——她连母亲的死都要重新解释。」 |
| 默认（循环） | 「她又开始记错了。这是病的征兆。」 |
| 用①经济动机说通时（一次性） | 双面性自述：「我不是长子。哥哥继承一切。我什么都没有。父亲说，去殖民地，娶个有钱妻子。我没选择，我也是被困住的。」<br>+ 旁白「壁炉边那个人，第一次没看医生，看着的是地板。」 |

那句双面性自述是**必须出现**的（剧情设计 §二 明写"找到证据1后触发"），而且它只能在这里出现一次——
到 Day 4 鉴定日就没有"理解"的余地了。

### 13.8 收场与出口

- 收束台词：医生「今天就到这里。明天上午，我会给出结论。」
- 内心独白按齐备数分三档（不写在医生的纸上）
- 出口按钮：**入夜 · 前往花园与信箱** → `UVState.go("../day3晚上/garden.html?" + UVState.encode(out))`
  - 探不到就原地提示（与 Day 1/Day 2 同款的优雅降级，绝不把玩家丢到 404 白页）
  - Day 3 夜（信箱 + 花园私聊，**合并一幕**）尚未制作；路径命名沿用 `day2晚上/` 的约定

### 13.9 验收清单（做完逐条跑）

1. `day2晚上/corridor.html` 点「离开走廊」→ 落到 Day 3 会诊；`file://` 与预览面板两条路都试
2. 「继续」按钮：右距 76px，且 `flex-direction/align-items/justify-content` 与 Day 1 白天**逐字相同**
3. `--bar-height: 30%`、`object-position: 50% 50%`、舞台高 605、仆人裁切 66px
4. 抽屉内容 = URL `found` 里的物证；不传参数时给「还没有任何证据」
5. 详情面板三分类：①②随 `found` 解锁、③恒为「待解锁」；页脚计数与 Day 1/Day 2 同口径
6. 页面上**不存在** `#branch-badge`
7. 生产幕 `consult.css` 规则数 = **0**（`grep -c '^[^/*[:space:]].*{'`）
8. `grep -c 'src="\.\./'` 产物 = 0；file:// 打开 naturalWidth > 0
9. 三幕总装（重出 `preview/`）能连贯走完：问话 → Day 2 早 → Day 2 夜 → Day 3 早
10. 说话人强调逐拍采样：`data-speaker` 与亮起的人一致（v7 已有的自检，回归跑一遍）

### 13.10 待拍板

**A. 舞台/对话框参数的口径**（13.2）

| 选项 | 结果 |
| --- | --- |
| A1（推荐）**完全照 Day 1/Day 2**：30% + `center center` | 三幕逐像素同构；仆人下摆与另两幕一样被裁 66px |
| A2 三幕一起改成 24% + 底对齐 | 谁都不切人，但要动已验收的 Day 1/Day 2 |
| A3 只有 Day 3 用 24% + 底对齐 | 保持现状 —— 正是要被删掉的"自己发挥" |

**B. Day 3 的立场判定**（13.7）

| 选项 | 结果 |
| --- | --- |
| B1（推荐）按齐备的分类数 0/1/2 分三档 | 与"两条证据各自独立齐备"的事实吻合；玩家的每一条证据都算数 |
| B2 照抄 Day 2 的单开关 | 实现最省，但两条证据在感受上被压成一条 |
