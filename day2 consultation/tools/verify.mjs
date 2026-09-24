/* verify.mjs —— Day 2 白天会诊端到端验证：file:// 直开，跑完整交互链并截图。
 * 复用 day 1书房 的零依赖 CDP 管线。
 * 用法: node tools/verify.mjs
 */
import { CDP } from "../../day 1书房/tools/cdp.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdirSync } from "node:fs";

const sceneDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const shotDir = join(sceneDir, "mock");
mkdirSync(shotDir, { recursive: true });

// 带着「昨夜拿到了婚约 + 信，仆人松了口」进 Day 2
const base = "file://" + encodeURI(join(sceneDir, "consult.html"));
const fileUrl = base + "?v=1&found=marriage,letter&testimony=full&from=questioning";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cdp = await CDP.launch({ width: 1440, height: 810, port: 9348 });
const ev = async (expr) => (await cdp.evaluate(expr)).result.value;
const say = (t) =>
  ev(`(()=>{const i=document.querySelector('#say-input');i.value=${JSON.stringify(t)};document.querySelector('#say-form').requestSubmit();})()`);
const log = [];

try {
  await cdp.open(fileUrl);
  await sleep(900);

  // A. 美术是否真的加载了（file:// 内联的 data URI）
  log.push("imgs(naturalWidth)=" + (await ev("JSON.stringify([...document.images].map(i=>i.naturalWidth))")));
  log.push("① speaker=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("① 是旁白=" + (await ev("String(document.querySelector('#dialogue-text').classList.contains('is-narration'))")));
  log.push("① 无证据本DOM=" + (await ev("String(!document.querySelector('#drawer'))")));
  await cdp.shot(join(shotDir, "01-narration.png"));

  // B. 继续 → 医生开场
  await ev("document.querySelector('#continue-button').click()");
  await sleep(400);
  log.push("② speaker=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("② 台词=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  log.push("② 操作区出现=" + (await ev("String(!document.querySelector('#player-turn').hidden)")));
  await cdp.shot(join(shotDir, "02-opening.png"));

  // C. 越界 → 回避
  await say("今天天气不错");
  await sleep(900);
  log.push("③ 越界后=" + (await ev("document.querySelector('#dialogue-text').textContent")));

  // D. 命中论点：钱
  await say("他娶我是为了钱，为了我家的产业。");
  await sleep(1200);
  log.push("④ 医生=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  log.push("④ 内部态度=" + (await ev("window.__D2UV.state().stance")));
  log.push("④ 神色=" + (await ev("document.querySelector('#bar-note').textContent")));
  await cdp.shot(join(shotDir, "04-doctor-reply.png"));
  await ev("document.querySelector('#continue-button').click()");   // → Rochester 插话
  await sleep(400);
  log.push("④ Rochester=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  await ev("document.querySelector('#continue-button').click()");   // → 话头还给玩家
  await sleep(300);
  log.push("④ 回到输入框=" + (await ev("String(!document.querySelector('#player-turn').hidden)")));

  // E. 再命中两条，把态度推到"开始动摇"
  await say("他哥哥继承了家业，他是小儿子，什么都没有。");
  await sleep(1200);
  log.push("⑤ 内部态度=" + (await ev("window.__D2UV.state().stance")));
  await ev("document.querySelector('#continue-button').click()");
  await sleep(400);
  log.push("⑤ 说话人=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("⑤ 台词=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  await cdp.shot(join(shotDir, "05-counter.png"));
  await ev("document.querySelector('#continue-button').click()");
  await sleep(300);

  // F. 点桌面上的手提包 → 笔记（红笔圈 + 感叹号）
  await ev("document.querySelector('#hotspot').click()");
  await sleep(600);
  log.push("⑥ 面板打开=" + (await ev("String(!document.querySelector('#notes-panel').hidden)")));
  log.push("⑥ 标题=" + (await ev("document.querySelector('#notes-title').textContent")));
  log.push("⑥ 红笔圈=" + (await ev("String(!!document.querySelector('.mark-circled'))")));
  log.push("⑥ 感叹号=" + (await ev("document.querySelector('.mark-bang') ? document.querySelector('.mark-bang').textContent : '无'")));
  await cdp.shot(join(shotDir, "06-note.png"));

  // G. 收下 → 独白应落进底部对话框，而不是留在卡片上
  await ev("[...document.querySelectorAll('#notes-detail button')].find(b=>b.textContent.indexOf('收下')>=0).click()");
  await sleep(700);
  log.push("⑦ speaker=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("⑦ 是独白=" + (await ev("String(document.querySelector('#dialogue-text').classList.contains('is-narration'))")));
  log.push("⑦ 正文=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  log.push("⑦ 证据本多了笔记=" + (await ev("JSON.stringify(window.__D2UV.state().found)")));
  await cdp.shot(join(shotDir, "07-thought.png"));

  // H. 无证据面板（用户拍板：证据只以文书卡呈现）
  await ev("document.querySelector('#continue-button').click()");   // 独白后回到会诊
  await sleep(300);
  log.push("⑧ 无证据本DOM=" + (await ev("String(!document.querySelector('#drawer') && !document.querySelector('.drawer-tab'))")));
  log.push("⑧ 卡片已关=" + (await ev("String(document.querySelector('#notes-panel').hidden)")));
  await cdp.shot(join(shotDir, "08-no-panel.png"));

  // I. 收场
  await sleep(300);
  await ev("document.querySelector('#wrap-button').click()");
  await sleep(500);
  log.push("⑨ 收场=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  await ev("document.querySelector('#continue-button').click()");
  await sleep(400);
  log.push("⑨ 出口按钮=" + (await ev("document.querySelector('#end-button').textContent")));
  log.push("⑨ 独白=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  await cdp.shot(join(shotDir, "09-ending.png"));

  // J. 空手进本幕（没有证词）时，态度应该推不动
  await cdp.open(base + "?v=1&found=&testimony=none&from=questioning");
  await sleep(800);
  await ev("document.querySelector('#continue-button').click()");
  await sleep(300);
  await say("他娶我是为了钱。");
  await sleep(1200);
  await say("他哥哥继承了家业。");
  await sleep(1200);
  log.push("⑩ 空手时的态度=" + (await ev("window.__D2UV.state().stance")));
  log.push("⑩ 空手时的回应=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  await cdp.shot(join(shotDir, "10-empty-handed.png"));
} catch (e) {
  log.push("❌ 异常: " + (e && e.stack ? e.stack : e));
} finally {
  console.log(log.join("\n"));
  await cdp.close();
}
