import { CDP } from "./cdp.mjs";
import { fileURLToPath } from "node:url";

const PAGE = "http://127.0.0.1:8123/day%201%E4%B9%A6%E6%88%BF/study.html";
const OUT = fileURLToPath(new URL("../mock/", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cdp = await CDP.launch({ width: 1536, height: 864 });
await cdp.open(PAGE);
await sleep(2400);

const click = (sel) => cdp.evaluate(`document.querySelector(${JSON.stringify(sel)}).click();`);
const shot = async (name) => { await cdp.shot(OUT + name); console.log("shot", name); };

// 0) 开场
await shot("v3-open.png");

// 1) 点写字台 → 弹婚约卡
await click('.hotspot[data-id="desk"]');
await sleep(900);
await shot("v3-modal-contract.png");

// 2) 收下 → 卡关闭
await click("#doc-modal-collect");
await sleep(700);
await shot("v3-after-collect.png");

// 3) 点高书柜 → 弹父亲来信（撕口）
await click('.hotspot[data-id="shelf"]');
await sleep(900);
await shot("v3-modal-letter.png");

// 4) 不收，合上 → 打开笔记面板看「结婚动机」
await click("#doc-modal-back");
await sleep(500);
await click("#notes-button");
await sleep(800);
await shot("v3-notes-motive.png");

// 5) 笔记面板里点婚约凭据，确认卡也能在面板内渲染（含火漆印）
await click('.index-item[data-id="motive"]');
await sleep(500);
await shot("v3-notes-motive-detail.png");

await cdp.close();
console.log("done");
