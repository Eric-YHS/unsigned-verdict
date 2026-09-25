# 第一天 · 夜 · 书房

Bertha 第一人称调查幕。白天医生抵达、Rochester 讲完了他的版本；入夜，她一个人进书房找物证。

- 入口：会诊页 `consultation/consult.html` 末尾的「入夜 · 前往书房」
- 本页：`study.html`（**单文件，可直接双击打开**）
- 出口：暂时停在书房（走廊幕未建）

---

## 一、这一幕在剧情里的位置

按权威细案，Day 1 夜包含两件事：**书房找物证** + **走廊找仆人要证词**。
本幕只做前者。所以本幕结束时是一个刻意的不完整状态：

> **物证齐了两件，但没有一件能自己站住。**

细案里那道坎是「**物证碎片 + 证词 = 完整证据；缺证词，医生就当疯话处理**」。
本幕把玩家送到这道坎的前一步，然后推向走廊。

## 二、机制

三层，都很轻：

| 层 | 是什么 | 在哪 |
| --- | --- | --- |
| 场景热点 | 5 处，点了就出货，无前置道具、无惊动风险 | 舞台 |
| 证据本抽屉 | 只提示**本幕**要找什么（2 件 + 打勾），不显示原文 | 舞台右上，可收起 |
| 笔记面板 | 全局三类目录 + 原文摘录 + 可信度 + 她的疑问 | 右上角按钮 / `Tab` 全屏 |
| 物证卡 | 点物证热点直接弹卡，就是那份文书本身 | 舞台上一层模态 |

**划界原则**：抽屉只做「本幕待办」，原文一律归面板 / 物证卡。三者内容零重叠，所以可以并存。

操作：点热点 → 底部调查栏出观察文本 →「收下这条线索」→ 入笔记 + 抽屉打勾。
键盘：`1`–`5` 选热点，`Tab` 开关笔记，`Esc` 合上。

## 三、两件物证

都在 `study-script.js` 的 `STUDY_EVIDENCE[0].leads` 里。

**① 婚约副本**（写字台 · 抽屉最上层）
完整契约正文，全中文。核心是「**嫁妆**，计叁万英镑……不加任何条件，亦不受任何限制」，那个词被红笔圈了两道。
不是残页。契约本身完全合法——1830s 英格兰的 coverture 之下，妻子的动产婚后绝对归夫，这不是黑幕，是明法。**这正是它作为证据的力度：它无从辩驳。**

**② 他父亲的来信（残）**（高书柜 · 顶层）
只写着命令，不给理由：「事已定下——你去牙买加，娶她。那边的事都已说妥，你不必再问。」
下缘是撕开的，**撕口做成了看得见的形状**（`clip-path` 撕裂路径 + 沿锯齿的纤维高光），不是靠一行文字说明。
撕掉的那半张正是「为什么非得是我」——物证给不出答案，只有活人给得出。

这两件都是「**证据待核实，暂不可信**」，面板底部给出了原因：
> 纸上的字说明不了他为什么娶我。要让医生采信，得有一个人肯替这些纸开口；否则他只会说，是我自己写的。

## 四、非物证线索（只进调查栏，不进笔记）

- **书架 · 左侧**：教区账册里庄园估值一年比一年低——废奴之后就没停过（旁证「为钱结婚」）
- **壁柜 · 左下**：他的厚呢外套挂在里面，口袋是空的
- **窗 · 右侧**：玻璃水汽下，碎石路上有一段新脚印，从侧门一直通到马厩（埋 Day 3 信箱线的伏笔）

## 五、文件与构建

```
day 1书房/
  study.html              ★ 构建产物：单文件，CSS / JS / 美术素材全部内联，可直接双击打开
  study.src.html            模块化源文件（改结构改这里）
  study.css                 本幕样式（改样式改这里）
  study.js                  交互引擎
  study-script.js           内容脚本（热点 / 物证 / 笔记三类目录 / 可信度文案）
```

> 构建 / 出图工具已收口到**项目级** `../tools/`（2026-09-25 清理：各幕自己的 `tools/` 与
> `mock/` 设计稿目录已撤销，不再保留副本）：
> `../tools/build-standalone.mjs`、`../tools/cdp.mjs`、`../tools/state-test-day1.mjs`、
> `../tools/state-test-day2.mjs`。

**为什么要打包成单文件**：预览面板 / 双击打开时，页面根目录就是 `study.html` 所在文件夹，
于是 `../assets/...` 和 `../styles.css` 都会被解析到根目录之外而 **404**——
页面会「有样式、没美术」：背景与立绘全空。内联后产物**不引用任何外部路径**，
在预览面板、`file://`、任意服务器下都长一样。

```bash
N=/Users/luoxiwen/.workbuddy/binaries/node/versions/22.22.2-3/bin/node
cd "day 1书房"
"$N" ../tools/build-standalone.mjs study.src.html study.html   # 改完 css/js/src 后重新生成
```

> ⚠️ 不要手改 `study.html`：它是生成物。改样式 → `study.css`；改逻辑 → `study.js`；
> 改结构 → `study.src.html`；然后重新构建。

美术素材真源仍在项目根 `assets/`（构建时才读进来，不复制）：

```
assets/day1-study-scene-source.jpg     书房底图 1536×923 ★当前引用
assets/day1-study-bertha-source.png    伯莎立绘 303×547（带 alpha）★当前引用
```

> 2026-09-25 清理：`day1-study-scene-clean.png`、`day1-study-bertha.png` 两个早期方案
> 素材（共约 1.6MB，从未被任何 css / src.html 引用）已移出仓库。

## 六、出图管线（本机无 PIL / numpy / cv2 / ImageMagick）

`../tools/cdp.mjs`：Node 22 内置 WebSocket 直连无头 Chrome DevTools Protocol。
图像处理全部交给浏览器 canvas：页面里 `drawImage` / 调色 / 合成，再用 `Runtime.evaluate` 取回 dataURL 写盘。

```bash
N=/Users/luoxiwen/.workbuddy/binaries/node/versions/22.22.2-3/bin/node
cd "day 1书房"
"$N" ../tools/cdp.mjs shot <url> <out.png> [--w 1536] [--h 864] [--wait 2500]
"$N" ../tools/cdp.mjs png  <url> <out.png> --expr "返回 dataURL 的表达式"
"$N" ../tools/cdp.mjs eval <url> --expr "表达式"
```

调试时先起静态服务器：`python3 -m http.server 8123 --bind 127.0.0.1`（项目根目录）。
验证单文件产物是否真的自足，直接打 `file://` 即可，不需要服务器。

**三个已踩过的坑**：
1. `saveDataUrl` 必须把表达式 `await` 进同一个 async IIFE，否则拿到的是 Promise，会写出 0 字节文件。
2. 路径含中文与空格时，`new URL(...).pathname` 是百分号编码的，必须过 `fileURLToPath()`。
3. 页面根目录若被当成 `study.html` 所在文件夹，`../` 引用一律 404 → 见「五、文件与构建」。

**验证美术素材真的在位**（不靠肉眼）：用 canvas 直读像素。

```bash
"$N" cdp.mjs eval "<url>" --expr "(()=>{const im=document.querySelector('.scene-art');const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);return [...c.getContext('2d').getImageData(1180,220,1,1).data].join(',')})()"
```

## 七、风格一致性

- **舞台几何**：16:9 + 底部 30% 面板 + `object-fit: cover`，与人物档案页、会诊页同规则
- **取景**：场景层按舞台可见横带居中裁切，取景被锁死，不随视口漂移
- **调色**：场景 `brightness(.86) saturate(.92) contrast(1.04)`；伯莎 `brightness(.62) contrast(1.1) saturate(.86) sepia(.18)` + `scaleX(-1)` 镜像（原设计稿 `mock/study-mock-v1.png` 已于 2026-09-25 随设计稿目录清理）
- **人物**：`styles.css` 的 `.character-emphasis` 默认 `opacity:0` + `inset:0`，本幕显式复位（`inset:auto` / `opacity:1` / 按宽度定比例）
- **UI token**：`#121211` 面板 / `#e6cba4` 说话人 / `#cf9a63` 强调 / `#8f2e19` 锈红 / DM Mono + Noto Serif SC，全部沿用根 `styles.css`

## 八、待办

- 走廊幕（仆人证词）——本幕的出口本该接这里
- 跨幕状态传递：本幕 `found` 集合应交给 Day 2 白天会诊（细案里的 `?obj=&testimony=` 方案）
