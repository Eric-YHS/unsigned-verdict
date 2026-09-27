/* Day 2 · 夜（阁楼 + 走廊）—— 状态机自测（无浏览器）
 * ────────────────────────────────────────────────────────────
 * 这一幕有两套引擎：
 *   · attic.js      —— 调查幕（点热点 → 文书卡 → 收下物证），沿用书房 study.js
 *   · corridor.js   —— 问话幕（对话 → 命中论点 → 仆人松口），沿用 Day1 问话.js
 * 两者共用 ../shared/uv-state.js（跨幕状态契约 v1 + 方案A）。
 *
 * 本自测用 Node + 极简 DOM 桩把两套引擎真跑一遍，断言：
 *   ① 阁楼读入 Day2 白天的物证（marriage/letter/t-marriage/note），收下日记后**合并**传出；
 *   ② 阁楼日记是 3 页（calm→uneasy→frantic），满足"言辞温和→暴躁像疯了一样"；
 *   ③ 阁楼出口把合并后的 found 带给走廊（from=day2-attic）→ 走廊里日记已"在手"；
 *   ④ 走廊旁白→继续→三次命中论点→仆人松口，证据本翻成「物证 ✓ · 证词 ✓」，
 *      且 concede 把 t-mother 塞进 found 随链带走（方案A）；
 *   ⑤ 走廊出口 URL 带 found=...,diary,t-mother + testimony=full + from=day2-corridor；
 *   ⑥ 回归护栏：幕级 CSS 不私自定义 speaker 明暗；走廊统一消费 shared/stage-actors.css。
 *
 * 跑法：node tools/state-test-day2.mjs
 *
 * 2026-09-25 收口：本脚本原先放在 day2晚上/tools/ 下，随幕级 tools/ 一并撤销，
 * 现在统一收在项目级 tools/。DIR 显式指向幕目录，故文件内所有 read() 相对路径不变。
 */
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* 脚本已收口到项目级 tools/，但所有断言路径仍是「幕目录相对」，
   所以 DIR 显式指回幕目录，而不是脚本所在目录的上一级。 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "day2晚上");
const read = (f) => fs.readFileSync(path.join(DIR, f), "utf8");

// ── 极简 DOM 桩：覆盖两套引擎用到的 API ──────────────────────────
function makeEl(tag = "div") {
  const el = {
    tagName: tag,
    _children: [],
    _attrs: {},
    _handlers: {},
    textContent: "",
    value: "",
    hidden: false,
    disabled: false,
    offsetWidth: 0,
    dataset: {},
    style: { setProperty() {} },
    appendChild(c) { el._children.push(c); return c; },
    append(...cs) { cs.forEach((c) => el._children.push(c)); },
    setAttribute(k, v) { el._attrs[k] = v; },
    getAttribute(k) { return el._attrs[k]; },
    focus() {},
    addEventListener(t, fn) { (el._handlers[t] = el._handlers[t] || []).push(fn); },
    fire(t, ev) { (el._handlers[t] || []).forEach((fn) => fn(Object.assign({ preventDefault() {} }, ev))); },
  };
  let cls = "";
  Object.defineProperty(el, "className", {
    get() { return cls; },
    set(v) { cls = v || ""; el.classList._s = new Set(cls.split(/\s+/).filter(Boolean)); },
  });
  el.classList = {
    _s: new Set(),
    add(c) { el.classList._s.add(c); cls = [...el.classList._s].join(" "); },
    remove(c) { el.classList._s.delete(c); cls = [...el.classList._s].join(" "); },
    contains(c) { return el.classList._s.has(c); },
    toggle(c, force) {
      const on = force === undefined ? !el.classList._s.has(c) : !!force;
      on ? el.classList.add(c) : el.classList.remove(c);
      return on;
    },
  };
  // 本桩不解析 HTML；但 element.querySelector 要能按 class / [data-id] / tag 找子节点
  // （引擎用它定位热点按钮、取标签节点）。innerHTML="" 时必须清空子节点。
  let html = "";
  Object.defineProperty(el, "innerHTML", {
    get() { return html; },
    set(v) { html = v == null ? "" : String(v); if (html === "") el._children.length = 0; },
  });
  el.querySelector = (sel) => {
    if (sel.startsWith("#")) return el; // 元素内不会用 #，保险兜底
    const m = sel.match(/^\.([\w-]+)(?:\[data-id="([^"]+)"\])?$/);
    const kids = el._children.filter((c) => {
      if (m) return c.classList && c.classList.contains(m[1]) && (!m[2] || (c.dataset && c.dataset.id === m[2]));
      return c.tagName === sel; // 例如 "b"
    });
    return kids[0] || makeEl("div");
  };
  el.querySelectorAll = (sel) => {
    const m = sel.match(/^\.([\w-]+)(?:\[data-id="([^"]+)"\])?$/);
    if (m) return el._children.filter((c) => c.classList && c.classList.contains(m[1]) && (!m[2] || (c.dataset && c.dataset.id === m[2])));
    return el._children.filter((c) => c.tagName === sel);
  };
  el.className = "";
  return el;
}

// 单独跑一个引擎：加载 uv-state.js + 给定脚本文件，返回沙箱与断言助手
function createHarness(files, initMap, locationInit) {
  const els = {};
  const byId = (sel) => (els[sel] = els[sel] || makeEl("div"));
  const timers = [];
  let tid = 0;
  const sandbox = {
    console,
    document: {
      querySelector: (sel) => byId(sel),
      createElement: (t) => makeEl(t),
      createTextNode: (t) => ({ textContent: t, _text: t }),
      addEventListener() {},
    },
    location: Object.assign({ search: "", hash: "", href: "" }, locationInit),
    setTimeout: (fn, ms) => { timers.push({ id: ++tid, fn, ms: ms || 0 }); return tid; },
    clearTimeout: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
  };
  sandbox.window = sandbox;
  sandbox.parent = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const [sel, cls] of Object.entries(initMap)) byId(sel).className = cls;
  vm.runInContext(read("../shared/uv-state.js"), ctx, { filename: "uv-state.js" });
  vm.runInContext(read("../shared/uv-book.js"), ctx, { filename: "uv-book.js" });
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  const flush = () => { let g = 0; while (timers.length && g++ < 50) timers.shift().fn(); };
  return { sandbox, els, byId, flush };
}

// ── 断言工具 ────────────────────────────────────────────────────
let pass = 0, failn = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { failn++; console.log("  ✗ " + name + (extra ? "  → " + extra : "")); }
};

// 桩的 element.querySelector 只查直接子节点；文书卡结构是 doc > doc-tear > doc-sheet，
// 这里给一个递归深搜，按 class 找到嵌套节点。
function findDeep(el, cls) {
  if (el && el.classList && el.classList.contains(cls)) return el;
  const kids = (el && el._children) || [];
  for (const c of kids) {
    const r = findDeep(c, cls);
    if (r) return r;
  }
  return null;
}

// ============================================================
console.log("\n【① 阁楼：读入 Day2 白天的物证，收下母亲日记后合并传出】");
// 模拟从 Day2 白天（会诊）进入：手里已有婚约/信/早上的证词/笔记本
const ATTIC_SEARCH = "?v=1&found=marriage,letter,t-marriage,note&from=day2-consultation";
const attic = createHarness(
  ["attic-script.js", "attic.js"],
  {
    "#attic-stage": "attic-stage", "#target": "", "#gain": "", "#observe": "",
    "#monologue": "", "#bar-note": "", "#reset-button": "", "#exit-button": "",
    "#scene-note": "", "#drawer": "evidence-drawer", "#drawer-tab": "drawer-tab",
    "#drawer-list": "", "#detail-link": "", "#notes-panel": "", "#notes-close": "",
    "#notes-index": "", "#notes-detail": "", "#foot-count": "", "#foot-credit": "",
    "#doc-modal": "", "#doc-modal-backdrop": "", "#doc-modal-stage": "",
    "#doc-modal-label": "", "#doc-modal-close": "", "#doc-modal-back": "",
    "#doc-modal-collect": "", "#back-button": "",
  },
  { search: ATTIC_SEARCH, hash: "", href: "" }
);
const A = attic.sandbox.window.__AUV;

ok("初始抽屉 3 行（带入的婚约/信/笔记；还没拿到的不出现）",
  attic.byId("#drawer-list")._children.length === 3,
  "got " + attic.byId("#drawer-list")._children.length);
ok("带入物证 4 件（marriage/letter/t-marriage/note）",
  JSON.stringify(A.state().incoming) === JSON.stringify(["marriage", "letter", "t-marriage", "note"]),
  JSON.stringify(A.state().incoming));
ok("收下日记前 found 不含 diary", !A.state().found.includes("diary"));
ok("收下日记前出口按钮隐藏（物证未齐）", attic.byId("#exit-button").hidden === true);

// 点「地板·纸堆」热点 → 弹证据卡 → 点「收下这条线索」
const stage = attic.byId("#attic-stage");
const papersBtn = stage.querySelector('.hotspot[data-id="papers"]');
ok("热点「地板·纸堆」已挂载到舞台", !!papersBtn && papersBtn.classList.contains("hotspot"));
papersBtn.fire("click");
ok("点击后证据卡模态层打开", attic.byId("#doc-modal").hidden === false);
ok("证据卡是 3 页（doc-pages）",
  attic.byId("#doc-modal-stage")._children[0].className === "doc-pages",
  attic.byId("#doc-modal-stage")._children[0].className);

attic.byId("#doc-modal-collect").fire("click");
const afterFound = A.state().found;
ok("收下后 found 含 diary", afterFound.includes("diary"));
ok("收下后 found 仍带 Day2 白天的 4 件（合并而非丢弃）",
  ["marriage", "letter", "t-marriage", "note"].every((x) => afterFound.includes(x)),
  JSON.stringify(afterFound));
ok("收下后出口按钮出现（物证齐了）", attic.byId("#exit-button").hidden === false);
/* 2026-09-25 起抽屉状态走共享判据 UVBook.drawerState：
   「物证到手 + 该方向证词在账」才算坐实，否则明确写出缺什么。
   本场景 found = marriage/letter/t-marriage/note/diary：
     · 婚约、父亲的信 属「结婚动机」，昨夜 t-marriage 已到手 → 物证 ✓ · 证词 ✓
     · 笔记、日记 属「母亲疯癫的真相」，t-mother 要等走廊问话 → 物证 ✓ · 缺仆人证词
   旧断言只查「已收进 evidence ✓」，统一判据后那条已不成立（且它取的是第一行=婚约，
   并非注释所写的笔记），这里改成逐行断言，把两档口径都钉住。 */
const drawerRows = attic.byId("#drawer-list")._children;
const rowText = (i) => drawerRows[i]._children[2].textContent;
ok("婚约行 = 物证 ✓ · 证词 ✓（t-marriage 昨夜已到手）",
  rowText(0) === "物证 ✓ · 证词 ✓", rowText(0));
ok("医生的笔记行 = 物证 ✓ · 缺仆人证词（t-mother 尚未到手）",
  rowText(2) === "物证 ✓ · 缺仆人证词", rowText(2));

console.log("\n【② 阁楼：日记三页字迹渐变（温和 → 暴躁像疯了一样）】");
// 重新打开文书卡读取页结构（已收下后 docModalCollect 隐藏，但结构仍在 DOM 里）
const pagesWrap = attic.byId("#doc-modal-stage")._children[0];
const sheets = pagesWrap._children;
ok("共 3 页", sheets.length === 3, "got " + sheets.length);
const moods = sheets.map((p) => {
  const s = findDeep(p, "doc-sheet");
  const cls = s ? s.className : "";
  if (cls.includes("is-frantic")) return "frantic";
  if (cls.includes("is-uneasy")) return "uneasy";
  if (cls.includes("is-calm")) return "calm";
  return "?";
});
ok("三页情绪 = calm, uneasy, frantic",
  JSON.stringify(moods) === JSON.stringify(["calm", "uneasy", "frantic"]),
  JSON.stringify(moods));
const BOOK = read("../shared/uv-book.js");   // 文书正文已收编进共享层
ok("文书里第一页是平和语气（船/星星/木兰花种）",
  BOOK.includes("今夜风平，船行到半路了"));
ok("文书里最后一页是狂乱语气（放我出去 / 谁疯了）",
  BOOK.includes("放我出去") && BOOK.includes("到底谁疯了"));
ok("日记里的女主姓名用伯莎（旧译名已清）",
  BOOK.includes("接伯莎过来") && !BOOK.includes("安托瓦内特") && !BOOK.includes("Antoinett"));

console.log("\n【③ 阁楼：出口把合并物证带给走廊（from=day2-attic）】");
attic.byId("#exit-button").fire("click");
const atticExit = attic.sandbox.location.href;
ok("出口指向走廊 corridor.html", atticExit.includes("corridor.html"), atticExit);
ok("出口 URL 带 from=day2-attic", atticExit.includes("from=day2-attic"));
ok("出口 found 含 diary 与 Day2 白天物证",
  ["marriage", "letter", "t-marriage", "note", "diary"].every((x) => atticExit.includes(x)),
  atticExit);

console.log("\n【④ 走廊：从阁楼带下来的日记已「在手」，初始=物证 ✓ · 缺仆人证词】");
// 用阁楼的出口 URL 作为走廊入口，验证承接关系（用户要求 day2晚上 连 day2早上）
const CORR_SEARCH = atticExit.slice(atticExit.indexOf("?"));
const corridor = createHarness(
  ["corridor-script.js", "corridor.js"],
  {
    "#q-stage": "q-stage", "#speaker": "speaker", "#dialogue-text": "dialogue-text",
    "#player-turn": "player-input-row", "#say-form": "player-input-row", "#say-input": "",
    "#say-send": "speak-button", "#continue-button": "continue-button",
    "#leave-button": "ending-button", "#bar-note": "bar-note", "#scene-note": "scene-note",
    "#detail-link": "drawer-detail-link", "#notes-panel": "notes-panel",
    "#notes-close": "notes-close", "#notes-index": "", "#notes-detail": "",
    "#foot-count": "", "#foot-credit": "", "#drawer": "evidence-drawer is-collapsed",
    "#drawer-tab": "drawer-tab", "#drawer-list": "", "#rail-sub": "rail-sub",
    "#back-button": "",
  },
  { search: CORR_SEARCH, hash: "", href: "" }
);
const Q = corridor.sandbox.window.__QUV;

let rows = corridor.byId("#drawer-list")._children.map((li) => ({
  cls: li.className, slot: li._children[0].textContent,
  name: li._children[1].textContent, state: li._children[2].textContent,
}));
ok("抽屉 4 行（婚约/信/笔记/日记；还没拿到的不出现）",
  rows.length === 4, "got " + rows.length);
ok("日记那行 = 物证 ✓ · 缺仆人证词（日记在手、还缺仆人一句）",
  rows[3].state === "物证 ✓ · 缺仆人证词", rows[3].state);
ok("日记那行 class = is-pending", rows[3].cls === "is-pending", rows[3].cls);
ok("婚约那行因昨夜证词已坐实 = 物证 ✓ · 证词 ✓（按 t-marriage，不看单值 testimony）",
  rows[0].state === "物证 ✓ · 证词 ✓", rows[0].state);
ok("小标题 = 今夜要坐实的 · 母亲真相",
  corridor.byId("#rail-sub").textContent === "今夜要坐实的 · 母亲真相",
  corridor.byId("#rail-sub").textContent);
ok("页脚 可信 · 2 件（婚约＋信，昨夜证词已到手）",
  corridor.byId("#foot-credit").textContent === "可信 · 2 件",
  corridor.byId("#foot-credit").textContent);

console.log("\n【⑤ 走廊：旁白 → 继续 → 没说话想走被拦】");
ok("初始 data-speaker=none", corridor.byId("#q-stage")._attrs["data-speaker"] === "none",
  corridor.byId("#q-stage")._attrs["data-speaker"]);
corridor.byId("#leave-button").fire("click");
ok("未对话就想走 → 不放行（href 仍空）", corridor.sandbox.location.href === "",
  corridor.sandbox.location.href);
ok("温和提醒出现", corridor.byId("#bar-note").textContent.includes("别急着走"),
  corridor.byId("#bar-note").textContent);

corridor.byId("#continue-button").fire("click");
ok("点继续后 phase=talk", Q.state().phase === "talk", Q.state().phase);
ok("说话人署名 = 老仆人", corridor.byId("#speaker").textContent === "老仆人",
  corridor.byId("#speaker").textContent);
ok("data-speaker=servant（共享舞台会据此强调实际说话人）",
  corridor.byId("#q-stage")._attrs["data-speaker"] === "servant",
  corridor.byId("#q-stage")._attrs["data-speaker"]);

console.log("\n【⑥ 走廊：命中论点 → 证据本翻「物证 ✓ · 证词 ✓」；三次后仆人松口】");
const say = (kw) => { corridor.byId("#say-input").value = kw; corridor.byId("#say-form").fire("submit"); corridor.flush(); };
say("日记"); // diary-pages（属于 byTopics → 该条证据立刻单独坐实）
ok("第 1 轮 argued=1", Q.state().argued.length === 1, JSON.stringify(Q.state().argued));
ok("她说「您真的找到了」",
  corridor.byId("#dialogue-text").textContent.includes("您真的找到了"),
  corridor.byId("#dialogue-text").textContent);
let r1 = corridor.byId("#drawer-list")._children.map((li) => li._children[2].textContent);
ok("命中 diary-pages（byTopics）后，日记那条即翻「物证 ✓ · 证词 ✓」",
  r1[3] === "物证 ✓ · 证词 ✓", r1[3]);
// foot-credit 只在 renderNotes（打开笔记面板 / concede）时刷新；这里打开面板验证逐条坐实计数
corridor.byId("#detail-link").fire("click");
ok("页脚 可信 · 3 件（婚约＋信＋逐条坐实的日记）",
  corridor.byId("#foot-credit").textContent === "可信 · 3 件",
  corridor.byId("#foot-credit").textContent);
ok("详情索引固定三行（结婚动机 / 母亲疯癫的真相 / 待解锁）",
  JSON.stringify(
    corridor.byId("#notes-index")._children.map((btn) => btn._children[1].textContent)
  ) === JSON.stringify(["结婚动机", "母亲疯癫的真相", "待解锁"]),
  JSON.stringify(
    corridor.byId("#notes-index")._children.map((btn) => btn._children[1].textContent)
  ));
ok("此刻 testimony 还不是 full（还没松口）", Q.state().testimony !== "full", Q.state().testimony);

say("关");      // locked
say("多久");    // how-long → 累计 3 个不同论点 → concede()
const st = Q.state();
ok("testimony=full", st.testimony === "full", st.testimony);
ok("stance=willing", st.stance === "willing", st.stance);
ok("ended=true", st.ended === true);
ok("翻牌那一刻她说「您母亲不是疯死的」",
  corridor.byId("#dialogue-text").textContent.includes("您母亲不是疯死的"),
  corridor.byId("#dialogue-text").textContent);
ok("这句话在数据里就是 concede 的证词内核",
  read("corridor-script.js").includes("您母亲不是疯死的"));
ok("concede 把 t-mother 写进 found（方案A：证词随链携带）", st.found.includes("t-mother"),
  JSON.stringify(st.found));

rows = corridor.byId("#drawer-list")._children.map((li) => ({
  cls: li.className, state: li._children[2].textContent,
}));
ok("日记行翻成「物证 ✓ · 证词 ✓」", rows[3].state === "物证 ✓ · 证词 ✓", rows[3].state);
ok("日记行 class = is-settled", rows[3].cls === "is-settled", rows[3].cls);
ok("医生的笔记那行也跟着坐实（同属母亲疯癫的真相，t-mother 已到手）",
  rows[2].state === "物证 ✓ · 证词 ✓", rows[2].state);
ok("小标题翻成 今夜已证实 · 母亲真相",
  corridor.byId("#rail-sub").textContent === "今夜已证实 · 母亲真相",
  corridor.byId("#rail-sub").textContent);
ok("页脚 可信 · 4 件（物证＋证词齐备的都算上）",
  corridor.byId("#foot-credit").textContent === "可信 · 4 件",
  corridor.byId("#foot-credit").textContent);
ok("输入已锁", corridor.byId("#say-input").disabled === true);
ok("提示条 = 她说出来了。", corridor.byId("#scene-note").textContent === "她说出来了。",
  corridor.byId("#scene-note").textContent);

console.log("\n【⑦ 走廊：离开 → 带走 testimony=full + t-mother，from=day2-corridor】");
corridor.byId("#leave-button").fire("click");
const corrExit = corridor.sandbox.location.href;
ok("出口 URL 带 testimony=full", corrExit.includes("testimony=full"), corrExit || "(空)");
ok("出口 URL 带 t-mother（证词随链）", corrExit.includes("t-mother"), corrExit);
ok("出口 URL 保留 diary（物证在手）", corrExit.includes("diary"), corrExit);
ok("出口 from=day2-corridor", corrExit.includes("from=day2-corridor"), corrExit);

console.log("\n【⑧ 走廊：返回阁楼也带状态（不丢物证/证词）】");
corridor.byId("#back-button").fire("click");
const backHref = corridor.sandbox.location.href;
ok("返回指向 attic.html", backHref.includes("attic.html"), backHref);
ok("返回 URL 带 t-mother", backHref.includes("t-mother"), backHref);
ok("返回 URL 带 from=day2-corridor", backHref.includes("from=day2-corridor"), backHref);

console.log("\n【⑨ 回归护栏：幕级样式不抢 speaker 状态，走廊消费共享强调规则】");
const atticCss = read("attic.css");
const corrCss = read("corridor.css");
const sharedStageCss = read("../shared/stage-actors.css");
ok("attic.css 无旧 data-speaker 压暗规则", !/\.attic-stage\[data-speaker/.test(atticCss));
ok("corridor.css 无本幕私有 .q-stage[data-speaker 规则", !/\.q-stage\[data-speaker/.test(corrCss));
ok("共享舞台存在 servant speaker 强调", sharedStageCss.includes('[data-speaker="servant"] > .emphasis-servant'));
ok("走廊状态文字与 Day1 同套口径（物证 ✓ · 缺仆人证词）",
  read("corridor.js").includes("物证 ✓ · 缺仆人证词"));
ok("走廊状态文字（物证 ✓ · 证词 ✓）", read("corridor.js").includes("物证 ✓ · 证词 ✓"));

console.log("\n【⑩ 与 Day3 证据本口径一致（day3 mock 存在才校验）】");
/* 原读 day3 mock（设计稿），2026-09-25 起改读**生产幕** consult.html：
   mock 已随设计稿定案清理，而口径本就该对齐真正交付的那一幕。 */
const day3Mock = "../day3 consultation/consult.html";
if (fs.existsSync(path.join(DIR, day3Mock))) {
  const d3 = read(day3Mock);
  ok("day3 里有「物证 ✓ · 缺仆人证词」", d3.includes("物证 ✓ · 缺仆人证词"));
  ok("day3 里有「物证 ✓ · 证词 ✓」", d3.includes("物证 ✓ · 证词 ✓"));
} else {
  console.log("  · 跳过：day3 mock 不存在（被 gitignore），不代表失败");
}

console.log("\n【⑪ 空账：一件证据都没有时，抽屉只给一行提示，详情三个方向全「待解锁」】");
const empty = createHarness(
  ["attic-script.js", "attic.js"],
  {
    "#attic-stage": "attic-stage", "#target": "", "#gain": "", "#observe": "",
    "#monologue": "", "#bar-note": "", "#reset-button": "", "#exit-button": "",
    "#scene-note": "", "#drawer": "evidence-drawer", "#drawer-tab": "drawer-tab",
    "#drawer-list": "", "#detail-link": "", "#notes-panel": "", "#notes-close": "",
    "#notes-index": "", "#notes-detail": "", "#foot-count": "", "#foot-credit": "",
    "#doc-modal": "", "#doc-modal-backdrop": "", "#doc-modal-stage": "",
    "#doc-modal-label": "", "#doc-modal-close": "", "#doc-modal-back": "",
    "#doc-modal-collect": "", "#back-button": "",
  },
  { search: "", hash: "", href: "" }
);
const emptyRows = empty.byId("#drawer-list")._children;
ok("抽屉只有 1 行（空态提示）", emptyRows.length === 1, "got " + emptyRows.length);
ok("这一行是「还没有任何证据」",
  emptyRows[0].textContent === "还没有任何证据", emptyRows[0].textContent);
ok("这一行带 drawer-empty 类", emptyRows[0].className === "drawer-empty", emptyRows[0].className);
empty.byId("#detail-link").fire("click");
const emptyIdx = empty.byId("#notes-index")._children.map((btn) => btn._children[1].textContent);
ok("三个取证方向全部「待解锁」",
  JSON.stringify(emptyIdx) === JSON.stringify(["待解锁", "待解锁", "待解锁"]),
  JSON.stringify(emptyIdx));
ok("详情里未解锁的不给任何证据内容",
  empty.byId("#notes-detail")._children.length === 1 &&
  empty.byId("#notes-detail")._children[0].textContent === "待解锁");
ok("页脚 合计在册 · 0 件凭据",
  empty.byId("#foot-count").textContent === "合计在册 · 0 件凭据",
  empty.byId("#foot-count").textContent);

console.log("\n" + (failn === 0 ? "全部通过" : "有失败") + "：" + pass + " passed, " + failn + " failed\n");
process.exit(failn === 0 ? 0 : 1);
