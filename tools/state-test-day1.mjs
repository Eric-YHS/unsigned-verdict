/* 走廊问话 · 状态机自测（无浏览器）
 * ────────────────────────────────────────────────────────────
 * 为什么需要它：tools/verify.mjs 走真实 Chrome（CDP），在没装 Chrome 的环境里跑不通；
 * 而本幕最容易"看着改好了、其实没生效"的就是**证据本状态**这条链。
 * 这里用 Node + 极简 DOM 桩把 问话.js 真跑一遍：旁白 → 继续 → 三次命中论点 → 仆人松口，
 * 逐步断言抽屉状态 / 小标题 / 大面板小签 / 可信度是否同步翻转。
 *
 * 跑法：node tools/state-test-day1.mjs
 *
 * 2026-09-25 收口：本脚本原先放在 day1晚上-问话/tools/ 下，随幕级 tools/ 一并撤销，
 * 现在统一收在项目级 tools/。DIR 显式指向幕目录，故文件内所有 read() 相对路径不变。
 */
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* 脚本已收口到项目级 tools/，但所有断言路径仍是「幕目录相对」，
   所以 DIR 显式指回幕目录，而不是脚本所在目录的上一级。 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "day1晚上-问话");
const read = (f) => fs.readFileSync(path.join(DIR, f), "utf8");

// ── 极简 DOM 桩：只覆盖 问话.js 用到的 API ──────────────────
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
  // 本桩不解析 HTML，但 `innerHTML = ""` 必须像真 DOM 一样清空子节点，
  // 否则多次 renderDrawer / renderNotes 会让旧节点一直堆叠（踩过的桩缺陷）。
  let html = "";
  Object.defineProperty(el, "innerHTML", {
    get() { return html; },
    set(v) { html = v == null ? "" : String(v); if (html === "") el._children.length = 0; },
  });
  el.className = "";
  return el;
}

// 页面里真实存在的元素（id -> 初始 class），querySelector 每次都返回同一个对象
const INIT = {
  "#q-stage": "q-stage", "#speaker": "speaker", "#dialogue-text": "dialogue-text",
  "#player-turn": "player-turn", "#say-form": "player-input-row", "#say-input": "",
  "#say-send": "speak-button", "#continue-button": "continue-button",
  "#leave-button": "ending-button", "#bar-note": "bar-note", "#scene-note": "scene-note",
  "#detail-link": "drawer-detail-link", "#notes-panel": "notes-panel",
  "#notes-close": "notes-close", "#notes-index": "", "#notes-detail": "",
  "#foot-count": "", "#foot-credit": "", "#drawer": "evidence-drawer is-collapsed",
  "#drawer-tab": "drawer-tab", "#drawer-list": "", "#rail-sub": "rail-sub",
};
const els = {};
const byId = (sel) => (els[sel] = els[sel] || makeEl("div"));

const timers = [];
let tid = 0;
const sandbox = {
  console,
  document: {
    querySelector(sel) { return byId(sel); },
    createElement: (t) => makeEl(t),
    createTextNode: (t) => ({ textContent: t, _text: t }),
    addEventListener() {},
  },
  /* hash 也要给：问话.js 会读 window.location.hash 兼容 #?... 形式的老链接。
     桩里漏掉它，整个自测会在第一行就 TypeError 挂掉（2026-09-25 补）。 */
  location: { search: "?v=1&found=marriage,letter&from=study", hash: "", href: "" },
  setTimeout: (fn, ms) => { timers.push({ id: ++tid, fn, ms: ms || 0 }); return tid; },
  clearTimeout: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
};
sandbox.window = sandbox;
/* window.parent 要指回自己：问话.js 用它判断"是否被总装外壳装在 iframe 里"。
   指回自己 = 独立页面这一路，正好是下面几条断言想测的分支（离开时直接改写 location.href）。
   同样漏了 self（某些代码用 self 代替 window）。 */
sandbox.parent = sandbox;
sandbox.self = sandbox;
const ctx = vm.createContext(sandbox);

// 初始化元素 class
for (const [sel, cls] of Object.entries(INIT)) byId(sel).className = cls;

const flush = () => { let guard = 0; while (timers.length && guard++ < 50) timers.shift().fn(); };

// 用真实的跨幕状态契约（不是假桩）：顺带把 URL 编解码这一环也测了
// uv-book.js 必须一并加载：抽屉与全屏详情都由它渲染，缺了它 renderNotes() 会直接 return，
// 于是"可信度/页脚"整段空转——自测会假绿成"面板渲染了但没内容"（2026-09-25 补）。
vm.runInContext(read("../shared/uv-state.js"), ctx, { filename: "uv-state.js" });
vm.runInContext(read("../shared/uv-book.js"), ctx, { filename: "uv-book.js" });
vm.runInContext(read("问话-script.js"), ctx, { filename: "问话-script.js" });
vm.runInContext(read("问话.js"), ctx, { filename: "问话.js" });

// ── 断言工具 ────────────────────────────────────────────────
let pass = 0, failn = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { failn++; console.log("  ✗ " + name + (extra ? "  → " + extra : "")); }
};
const drawerRows = () =>
  byId("#drawer-list")._children.map((li) => ({
    cls: li.className,
    slot: li._children[0].textContent,
    name: li._children[1].textContent,
    state: li._children[2].textContent,
  }));
const leadCards = () => byId("#notes-detail")._children.filter((c) => c.className.startsWith("lead"));
const detailHTML = () => byId("#notes-detail")._children.map((c) => c.innerHTML || "").join("\n");
const Q = sandbox.window.__QUV;

console.log("\n【① 初始化：手上两件凭据，都还是「物证 ✓ · 缺仆人证词」】");
let rows = drawerRows();
ok("抽屉 2 行", rows.length === 2, "got " + rows.length);
ok("编号 01 / 02", rows.map((r) => r.slot).join(",") === "01,02", rows.map((r) => r.slot).join(","));
ok("两行都是「物证 ✓ · 缺仆人证词」", rows.every((r) => r.state === "物证 ✓ · 缺仆人证词"), JSON.stringify(rows.map((r) => r.state)));
ok("行 class = is-pending", rows.every((r) => r.cls === "is-pending"), rows.map((r) => r.cls).join("|"));
ok("抽屉小标题 = 今夜要坐实的 · 结婚动机",
  byId("#rail-sub").textContent === "今夜要坐实的 · 结婚动机", byId("#rail-sub").textContent);
ok("大面板小签 = pending", leadCards().every((c) => c.className === "lead pending"), JSON.stringify(leadCards().map((c) => c.className)));
ok("可信度 = 待证实 · 暂不可信", detailHTML().includes("待证实 · 暂不可信"));
ok("页脚 可信 · 0 件", byId("#foot-credit").textContent === "可信 · 0 件", byId("#foot-credit").textContent);

console.log("\n【② 旁白 → 点「继续」：舞台 data-speaker 切换，但不该有任何明暗规则】");
ok("初始 data-speaker=none", byId("#q-stage")._attrs["data-speaker"] === "none", byId("#q-stage")._attrs["data-speaker"]);
byId("#continue-button").fire("click");
ok("点继续后 phase=talk", Q.state().phase === "talk", Q.state().phase);
ok("说话人署名 = 老仆人", byId("#speaker").textContent === "老仆人", byId("#speaker").textContent);
ok("输入区出现", byId("#player-turn").hidden === false);
ok("data-speaker=servant", byId("#q-stage")._attrs["data-speaker"] === "servant", byId("#q-stage")._attrs["data-speaker"]);

console.log("\n【③ 没说话就想走 → 只给温和提醒，不放行】");
byId("#leave-button").fire("click");
ok("仍在原页（未跳转）", sandbox.location.href === "", sandbox.location.href);
ok("温和提醒", byId("#bar-note").textContent.includes("别急着走"), byId("#bar-note").textContent);

console.log("\n【④ 三次命中论点 → 仆人松口，证据状态必须同步翻成「物证 ✓ · 证词 ✓」】");
const say = (kw) => { byId("#say-input").value = kw; byId("#say-form").fire("submit"); flush(); };
say("嫁妆");
ok("第 1 轮 argued=1", Q.state().argued.length === 1, JSON.stringify(Q.state().argued));
ok("她说的是「白纸黑字写在信里了」",
  byId("#dialogue-text").textContent.includes("白纸黑字写在信里了"), byId("#dialogue-text").textContent);
const r1 = drawerRows();
ok("01 婚约：仍是「物证 ✓ · 缺仆人证词」（她没提婚约条款）",
  r1[0].state === "物证 ✓ · 缺仆人证词", r1[0].state);
ok("02 父亲的信：已单独翻成「物证 ✓ · 证词 ✓」",
  r1[1].state === "物证 ✓ · 证词 ✓", r1[1].state);
ok("02 行 class = is-settled", r1[1].cls === "is-settled", r1[1].cls);
ok("01 行 class 不是 is-settled", r1[0].cls !== "is-settled", r1[0].cls);
say("嫁妆");
ok("重复论点被挡（不累计）", Q.state().argued.length === 1, JSON.stringify(Q.state().argued));
say("那封信");
say("牙买加");
const st = Q.state();
ok("testimony=full", st.testimony === "full", st.testimony);
ok("stance=willing", st.stance === "willing", st.stance);
ok("ended=true", st.ended === true);

// 用户定的规则：翻牌的触发条件就是「她说出他为钱娶你」这句话本身，不是别的计数
ok("翻牌那一刻，她说的正是「他娶您，是为了您的嫁妆」",
  byId("#dialogue-text").textContent.includes("是为了您的嫁妆"), byId("#dialogue-text").textContent);
ok("这句话在数据里就是 concede 的证词内核",
  read("问话-script.js").includes("他娶您，是为了您的嫁妆"));
ok("testimony=full 只在 concede() 里产生（别处改不动）",
  /function concede\(\)[\s\S]{0,400}?testimony = D\.concede/.test(read("问话.js")));

rows = drawerRows();
ok("两行都翻成「物证 ✓ · 证词 ✓」", rows.every((r) => r.state === "物证 ✓ · 证词 ✓"), JSON.stringify(rows.map((r) => r.state)));
ok("行 class = is-settled", rows.every((r) => r.cls === "is-settled"), rows.map((r) => r.cls).join("|"));
ok("抽屉小标题 = 今夜已证实 · 结婚动机",
  byId("#rail-sub").textContent === "今夜已证实 · 结婚动机", byId("#rail-sub").textContent);
ok("大面板小签 = settled", leadCards().every((c) => c.className === "lead settled"), JSON.stringify(leadCards().map((c) => c.className)));
ok("可信度 = 已核实 · 可交医生", detailHTML().includes("已核实 · 可交医生"));
ok("页脚 可信 · 2 件（两条都坐实）", byId("#foot-credit").textContent === "可信 · 2 件", byId("#foot-credit").textContent);
ok("输入已锁", byId("#say-input").disabled === true);
ok("提示条 = 她说出来了。", byId("#scene-note").textContent === "她说出来了。", byId("#scene-note").textContent);

console.log("\n【⑤ 说出真相后离开走廊 → 带走 testimony=full】");
byId("#leave-button").fire("click");
ok("出口 URL 带上 testimony=full", sandbox.location.href.includes("testimony=full"), sandbox.location.href || "(空)");
ok("出口 URL 保留 found=marriage,letter", sandbox.location.href.includes("found=marriage%2Cletter") || sandbox.location.href.includes("found=marriage,letter"), sandbox.location.href);
ok("出口 from=questioning", sandbox.location.href.includes("from=questioning"), sandbox.location.href);

console.log("\n【⑥ 回归护栏：说话人强调统一走 shared/stage-actors.css】");
const css = read("问话.css");
const stageCss = read("../shared/stage-actors.css");
ok("幕级 CSS 不再自定义 data-speaker 明暗", /\.q-stage\[data-speaker/.test(css) === false);
ok("共享 CSS 同时覆盖 Bertha / Rochester / doctor / servant",
  ["bertha","rochester","doctor","servant"].every((id) => stageCss.includes('[data-speaker="' + id + '"]')));
ok("共享 CSS 有明确 active / rest 两档且不是 1.08 的微弱差",
  stageCss.includes("--uv-actor-active") && stageCss.includes("--uv-actor-rest") &&
  stageCss.includes("opacity:1 !important") && stageCss.includes("opacity:.56 !important"));

console.log("\n【⑦ 与 Day 3 证据本口径一致：状态文字逐字相同】");
/* 原读 day3 mock（设计稿），2026-09-25 起改读**生产幕** consult.html：
   mock 已随设计稿定案清理，而口径本就该对齐真正交付的那一幕。 */
const day3 = read("../day3 consultation/consult.html");
ok("day3 里有「物证 ✓ · 缺仆人证词」", day3.includes("物证 ✓ · 缺仆人证词"));
ok("day3 里有「物证 ✓ · 证词 ✓」", day3.includes("物证 ✓ · 证词 ✓"));
const jsSrc = read("问话.js");
ok("走廊状态文字与 day3 逐字一致",
  jsSrc.includes("物证 ✓ · 缺仆人证词") && jsSrc.includes("物证 ✓ · 证词 ✓"));
ok("走廊已无旧词「待证实」/「已证实」",
  !jsSrc.includes("\"待证实\"") && !jsSrc.includes("\"已证实 ✓\""),
  [jsSrc.includes("\"待证实\""), jsSrc.includes("\"已证实 ✓\"")].join("|"));
const cssSrc = read("问话.css");
ok("大面板小签与 day3 逐字一致",
  cssSrc.includes('content: "物证 ✓ · 缺仆人证词"') && cssSrc.includes('content: "物证 ✓ · 证词 ✓"'));

console.log("\n【⑧ 逐条坐实：她说「写在信里了」只翻「父亲的信」，婚约不动】");
const sc = read("问话-script.js");
ok("「父亲的信」挂了 byTopics: dowry + letter",
  /id: "letter"[\s\S]{0,400}?byTopics: \["dowry", "letter"\]/.test(sc));
// 婚约与「父亲的信」是相邻的两个 lead；只切 marriage 那一段来判，
// 别再用「id: "marriage" 后 300 字符」——文书数据收编进 uv-book.js 后，
// letter 的 byTopics 会落进这 300 字符里，误判成"婚约也能逐条坐实"（2026-09-25 修）。
// 注意：文件上半部的 topics 里也有一个 id: "letter"（话题键），
// 所以必须从 marriage 之后开始找 lead 的 letter，否则会取到前面的话题（2026-09-25 修）。
const mi = sc.indexOf('id: "marriage"');
const li = sc.indexOf('id: "letter"', mi + 1);
ok("婚约（marriage）没有 byTopics → 只能靠 concede 坐实",
  mi >= 0 && li > mi && !sc.slice(mi, li).includes("byTopics"),
  mi >= 0 && li > mi ? sc.slice(mi, li).slice(0, 80) : "marker not found");
ok("引擎里 leadState 会查 byTopics ∩ argued",
  /lead\.byTopics && lead\.byTopics\.some/.test(read("问话.js")));
// 已坐实件数不再由本幕自己算：详情页交给 shared/uv-book.js，
// 本幕把"逐条坐实"的结果作为 credited 集合传进去（口径与 Day2 夜走廊一致）。
ok("详情面板走共享层 UVBook.renderNotes",
  read("问话.js").includes("window.UVBook.renderNotes"));
ok("逐条坐实的凭据以 credited 集合交给共享层（可信计数会涨）",
  /credited:\s*\(function/.test(read("问话.js")));

console.log("\n" + (failn === 0 ? "全部通过" : "有失败") + "：" + pass + " passed, " + failn + " failed\n");
process.exit(failn === 0 ? 0 : 1);
