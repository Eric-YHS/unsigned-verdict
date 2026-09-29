/* verify.mjs —— 本幕端到端验证：file:// 直开，跑完整交互链并截图。
 * 复用 书房 的零依赖 CDP 管线。
 * 用法: node tools/verify.mjs
 */
import { CDP } from "../../day 1书房/tools/cdp.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const sceneDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const fileUrl = "file://" + encodeURI(join(sceneDir, "问话.html"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cdp = await CDP.launch({ width: 1280, height: 720 });
const ev = async (expr) => (await cdp.evaluate(expr)).result.value;
const say = (t) =>
  ev(`(()=>{document.querySelector('#say-input').value=${JSON.stringify(t)};document.querySelector('#say-form').requestSubmit();})()`);
const log = [];

try {
  // ── A. 主路径：旁白 → 继续 → 越界回避 → 三条论点说服 → 收口 ──
  await cdp.open(fileUrl);
  await sleep(700);
  log.push("imgs(naturalWidth)=" + (await ev("JSON.stringify([...document.images].map(i=>i.naturalWidth))")));
  log.push("① speaker=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("① narration=" + (await ev("document.querySelector('#dialogue-text').classList.contains('is-narration')")));
  log.push("① 继续按钮可见=" + (await ev("String(!document.querySelector('#continue-button').hidden)")));
  log.push("① 操作区隐藏=" + (await ev("String(document.querySelector('#player-turn').hidden)")));
  log.push("① 证据本默认折起=" + (await ev("document.querySelector('#drawer').classList.contains('is-collapsed')")));
  await cdp.shot(join(sceneDir, "mock/01-narration.png"));

  await ev("document.querySelector('#continue-button').click()");
  await sleep(400);
  await cdp.shot(join(sceneDir, "mock/02-opening.png"));
  log.push("② speaker=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("② stageSpeaker=" + (await ev("document.querySelector('#q-stage').getAttribute('data-speaker')")));
  log.push("② 操作区可见=" + (await ev("String(!document.querySelector('#player-turn').hidden)")));
  log.push("② 说出按钮=" + (await ev("document.querySelector('#say-send').textContent")));
  log.push("② 施压按钮已移除=" + (await ev("String(document.querySelector('#press-button') === null)")));
  log.push("② 旧元素(引子/立场标签/芯片)=" + (await ev(
    "JSON.stringify([!!document.querySelector('#intro-overlay'),!!document.querySelector('#stance-tag'),document.querySelectorAll('.arg-chip').length])"
  )));

  await say("今晚月亮真圆");
  await sleep(900);
  log.push("③ 越界台词=" + (await ev("document.querySelector('#dialogue-text').textContent.slice(0,14)")));
  log.push("③ 提示=" + (await ev("document.querySelector('#bar-note').textContent")));
  log.push("③ stance=" + (await ev("window.__QUV.state().stance")));

  await say("他图的是我的嫁妆");
  await sleep(300);
  log.push("④ 伯莎说话时 speaker=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("④ 伯莎说话时 stage=" + (await ev("document.querySelector('#q-stage').getAttribute('data-speaker')")));
  await cdp.shot(join(sceneDir, "mock/06-bertha-turn.png"));
  await sleep(700);
  log.push("④ 神色提示=" + (await ev("document.querySelector('#bar-note').textContent")));

  await say("你看那封信，是他父亲逼他娶我");
  await sleep(900);
  await say("他哥哥承了家业，他一无所有");
  await sleep(900);
  const st1 = await ev("JSON.stringify(window.__QUV.state())");
  log.push("⑤ 收口状态=" + st1);
  log.push("⑤ 收口台词=" + (await ev("document.querySelector('#dialogue-text').textContent.slice(0,22)")));
  log.push("⑤ 离开按钮可见=" + (await ev("String(!document.querySelector('#leave-button').hidden)")));
  log.push("⑤ 输入锁定=" + (await ev("String(document.querySelector('#say-input').disabled)")));
  await cdp.shot(join(sceneDir, "mock/03-concede.png"));

  // 证据本展开：已坐实
  await ev("document.querySelector('#drawer-tab').click()");
  await sleep(400);
  log.push("⑥ 抽屉状态=" + (await ev("JSON.stringify([...document.querySelectorAll('#drawer-list li')].map(li=>li.querySelector('.drawer-state').textContent))")));
  log.push("⑥ 证据本条目=" + (await ev("JSON.stringify([...document.querySelectorAll('#drawer-list .drawer-name')].map(n=>n.textContent))")));
  await cdp.shot(join(sceneDir, "mock/07-drawer.png"));
  await ev("document.querySelector('#drawer-tab').click()");
  await sleep(300);

  await ev("document.querySelector('#notes-button').click()");
  await sleep(350);
  await cdp.shot(join(sceneDir, "mock/04-notes.png"));
  log.push("⑦ notesCount=" + (await ev("document.querySelector('#notes-count').textContent")));
  log.push("⑦ credit=" + (await ev("(document.querySelector('.credit-state')||{}).textContent")));
  log.push("⑦ footCredit=" + (await ev("document.querySelector('#foot-credit').textContent")));
  log.push("⑦ 笔记里有无老仆人证词=" + (await ev("String(document.body.textContent.includes('老仆人的证词'))")));
  log.push("leaveUrl=" + (await ev("window.UVState.toUrl('../day2 consultation/consult.html',{found:['marriage','letter'],testimony:'full',from:'questioning'})")));

  // ── B. 带参进入：found 回填 = 待证实（不是还没找到）──
  await cdp.open(fileUrl + "?v=1&found=marriage,letter&testimony=none&from=study");
  await sleep(600);
  log.push("⑧ 待证实条数=" + (await ev("document.querySelectorAll('#drawer-list li.is-pending').length")));
  log.push("⑧ 状态文案=" + (await ev("JSON.stringify([...document.querySelectorAll('#drawer-list .drawer-state')].map(s=>s.textContent))")));
  log.push("⑧ notesCount(带参)=" + (await ev("document.querySelector('#notes-count').textContent")));
  log.push("⑧ credit(带参)=" + (await ev("(()=>{document.querySelector('#notes-button').click();return document.querySelector('.credit-state').textContent;})()")));
  log.push("⑧ 待证实标记(笔记)=" + (await ev("document.querySelectorAll('.lead.pending').length")));

  // ── C. 施压路径 ──
  await cdp.open(fileUrl + "?v=1&found=marriage,letter&testimony=none&from=study");
  await sleep(500);
  await ev("document.querySelector('#continue-button').click()");
  await sleep(300);
  await ev("document.querySelector('#press-button').click()");
  await sleep(350);
  log.push("⑨ 施压状态=" + (await ev("JSON.stringify(window.__QUV.state())")));
  log.push("⑨ 施压台词=" + (await ev("document.querySelector('#dialogue-text').textContent.slice(0,20)")));
  await cdp.shot(join(sceneDir, "mock/05-press-lost.png"));

  console.log(log.join("\n"));
} finally {
  await cdp.close();
}
