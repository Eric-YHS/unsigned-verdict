/* handoff-test.mjs —— 交接验证：Day1 夜·走廊问话 → 点「离开走廊」→ Day2 白天会诊
 * 确认三件事：① 跳转发生 ② 参数带过去了 ③ 落地后美术与台词都正常。
 * 用法: node tools/handoff-test.mjs
 */
import { CDP } from "../../day 1书房/tools/cdp.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const sceneDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const projectRoot = join(sceneDir, "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 从书房出来：手上已有婚约 + 信，还没有证词
const qUrl =
  "file://" + encodeURI(join(projectRoot, "day1晚上-问话", "问话.html")) +
  "?v=1&found=marriage,letter&testimony=none&from=study";

const cdp = await CDP.launch({ width: 1440, height: 810, port: 9349 });
const ev = async (expr) => (await cdp.evaluate(expr)).result.value;
const say = (t) =>
  ev(`(()=>{const i=document.querySelector('#say-input');i.value=${JSON.stringify(t)};document.querySelector('#say-form').requestSubmit();})()`);
const log = [];

try {
  await cdp.open(qUrl);
  await sleep(1500);
  log.push("起点 images=" + (await ev("JSON.stringify([...document.images].map(i=>i.naturalWidth))")));

  // 开场旁白 → 继续 → 仆人开口
  await ev("document.querySelector('#continue-button').click()");
  await sleep(900);
  log.push("输入区可见=" + (await ev("String(!document.querySelector('#player-turn').hidden)")));
  log.push("仆人=" + (await ev("document.querySelector('#dialogue-text').textContent").then((s) => String(s).slice(0, 24) + "…")));

  // 三个不同论点 → 说服力达标 → 她说出"为嫁妆"
  for (const line of ["他娶我，是为了我的嫁妆，对不对？", "他父亲写来的那封信，你认得笔迹。", "他哥哥继承了全部家业，他什么都没有。"]) {
    await say(line);
    await sleep(1600);
  }
  log.push("已论点=" + (await ev("JSON.stringify(window.__QUV.state().argued)")));
  log.push("证词=" + (await ev("window.__QUV.state().testimony")));
  log.push("提示条=" + (await ev("document.querySelector('#bar-note').textContent")));

  // 点「离开走廊」
  await ev("document.querySelector('#leave-button').click()");
  await sleep(2500);

  log.push("跳转后 URL=" + decodeURIComponent(await ev("location.href")));
  log.push("标题=" + (await ev("document.title")));
  log.push("落地页 images=" + (await ev("JSON.stringify([...document.images].map(i=>i.naturalWidth))")));
  log.push("落地页 speaker=" + (await ev("document.querySelector('#speaker').textContent")));
  log.push("收到的 found=" + (await ev("JSON.stringify(window.__D2UV.state().found)")));
  log.push("收到的 testimony=" + (await ev("window.__D2UV.state().testimony")));

  // 落地后能不能正常玩：继续 → 医生开场 → 说一句
  await ev("document.querySelector('#continue-button').click()");
  await sleep(400);
  log.push("医生=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  await say("他娶我是为了钱。");
  await sleep(1200);
  log.push("医生回应=" + (await ev("document.querySelector('#dialogue-text').textContent")));
  log.push("态度=" + (await ev("window.__D2UV.state().stance")));
} catch (e) {
  log.push("❌ 异常: " + (e && e.stack ? e.stack : e));
} finally {
  console.log(log.join("\n"));
  await cdp.close();
}
