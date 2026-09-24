/**
 * shoot-states.mjs —— 一次性把这一幕的几个关键状态截出来
 * 用法: node shoot-states.mjs
 */
import { fileURLToPath } from "node:url";
import { CDP } from "./cdp.mjs";

const PAGE = "http://127.0.0.1:8123/day%201%E4%B9%A6%E6%88%BF/study.html";
const OUT = fileURLToPath(new URL("../mock/", import.meta.url));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cdp = await CDP.launch({ port: 9334, width: 1536, height: 864 });
try {
  await cdp.open(PAGE);
  await sleep(1600);

  // 0) 首屏（未选中任何热点）
  await cdp.shot(OUT + "v2-open.png");
  console.log("saved v2-open.png");

  // 1) 点开写字台 → 收下 → 看抽屉的入袋反应
  await cdp.evaluate('document.querySelector(\'.hotspot[data-id="desk"]\').click()');
  await sleep(250);
  await cdp.evaluate('document.querySelector("#collect-button").click()');
  await sleep(700);
  await cdp.shot(OUT + "v2-desk-collected.png");
  console.log("saved v2-desk-collected.png");

  // 2) 高书柜 → 收下（两件齐，出出口按钮）
  await cdp.evaluate('document.querySelector(\'.hotspot[data-id="shelf"]\').click()');
  await sleep(250);
  await cdp.evaluate('document.querySelector("#collect-button").click()');
  await sleep(700);
  await cdp.shot(OUT + "v2-all-collected.png");
  console.log("saved v2-all-collected.png");

  // 3) 笔记面板 · 婚约（红圈 + 可信度）
  await cdp.evaluate('document.querySelector("#notes-button").click()');
  await sleep(800);
  await cdp.shot(OUT + "v2-notes-contract.png");
  console.log("saved v2-notes-contract.png");

  // 4) 笔记面板 · 往下滚，看父亲来信的撕口
  await cdp.evaluate('document.querySelector("#notes-detail").scrollTop = document.querySelector("#notes-detail").scrollHeight');
  await sleep(800);
  await cdp.shot(OUT + "v2-notes-letter.png");
  console.log("saved v2-notes-letter.png");

  // 5) 笔记面板 · 母亲之死（空目录）
  await cdp.evaluate('document.querySelectorAll(".index-item")[1].click()');
  await sleep(700);
  await cdp.shot(OUT + "v2-notes-empty.png");
  console.log("saved v2-notes-empty.png");
} finally {
  await cdp.close();
}
