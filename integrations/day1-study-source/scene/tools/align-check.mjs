/**
 * align-check.mjs —— 把 v1 设计稿和生产页各渲染一遍，逐块算像素差。
 * 用于在没有肉眼校验能力时，客观确认两版是否对齐。
 */
import { fileURLToPath } from "node:url";
import { CDP } from "./cdp.mjs";

const MOCK = "http://127.0.0.1:8123/day%201%E4%B9%A6%E6%88%BF/mock/study-mock.html";
const PROD = "http://127.0.0.1:8123/day%201%E4%B9%A6%E6%88%BF/study.html";
const OUT = fileURLToPath(new URL("../mock/", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cdp = await CDP.launch({ port: 9336, width: 1536, height: 864 });
try {
  await cdp.open(MOCK); await sleep(2000);
  await cdp.shot(OUT + "_cmp-v1.png");
  await cdp.open(PROD); await sleep(2000);
  await cdp.shot(OUT + "_cmp-v2.png");
} finally { await cdp.close(); }

const cdp2 = await CDP.launch({ port: 9337, width: 400, height: 300 });
try {
  await cdp2.open("http://127.0.0.1:8123/day%201%E4%B9%A6%E6%88%BF/tools/compare.html");
  await sleep(600);
  // 舞台 = 1536×604.8；避开顶部标题、右侧抽屉、底部面板，只比画面本身
  const regions = {
    "画面左半(书架/壁柜)": { x: 0,   y: 60,  w: 620, h: 500 },
    "画面中偏左(Bertha)": { x: 380, y: 100, w: 220, h: 400 },
    "画面中部(高书柜)":   { x: 600, y: 60,  w: 300, h: 300 },
    "画面右侧(窗/油灯)":  { x: 950, y: 60,  w: 460, h: 460 },
    "画面下沿(书桌)":     { x: 700, y: 440, w: 700, h: 160 },
    "整个舞台":           { x: 0,   y: 0,   w: 1536, h: 604 }
  };
  const r = await cdp2.evaluate(
    `window.compare("/day%201%E4%B9%A6%E6%88%BF/mock/_cmp-v1.png","/day%201%E4%B9%A6%E6%88%BF/mock/_cmp-v2.png",${JSON.stringify(regions)})`
  );
  console.log(JSON.stringify(r.result.value, null, 1));
} finally { await cdp2.close(); }
