/* handoff-test.mjs —— 验证 书房 → 走廊问话 的 file:// 跳转与参数传递（同一会话内等待导航完成）
 * 用法: node tools/handoff-test.mjs
 */
import { CDP } from "../../day 1书房/tools/cdp.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const sceneDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(sceneDir, "..");
const studyUrl = "file://" + encodeURI(join(root, "day 1书房", "study.html"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cdp = await CDP.launch({ width: 1280, height: 720 });
const ev = async (expr) => (await cdp.evaluate(expr)).result.value;

try {
  await cdp.open(studyUrl);
  await sleep(900);
  const clicked = await ev(
    `(async()=>{const s=ms=>new Promise(r=>setTimeout(r,ms));
      document.querySelector('.hotspot[data-id="desk"]').click();await s(350);
      document.querySelector('#doc-modal-collect').click();await s(450);
      document.querySelector('.hotspot[data-id="shelf"]').click();await s(350);
      document.querySelector('#doc-modal-collect').click();await s(550);
      const b=document.querySelector('#exit-button');
      const hidden=b.hidden; b.click();
      return 'exitHidden='+hidden;})()`
  );
  console.log("click:", clicked);

  await sleep(2000); // 等导航完成
  const after = await ev(
    `JSON.stringify({href: location.href, title: document.title, isQuestioning: !!document.querySelector('#q-stage'), drawerFound: document.querySelectorAll('#drawer-list li.is-found').length, chips: document.querySelectorAll('.arg-chip').length})`
  );
  console.log("after:", after);
} finally {
  await cdp.close();
}
