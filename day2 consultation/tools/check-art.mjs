/* check-art.mjs —— 只查一件事：这两个 html 打开后，美术到底有没有画出来。
 * 用法: node tools/check-art.mjs
 */
import { CDP } from "../../day 1书房/tools/cdp.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdirSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const sceneDir = join(dirname(fileURLToPath(import.meta.url)), "..");

/* 隔离目录：把产物单独拷出去打开。这模拟「预览面板 / 换个地方双击」这类宿主——
 * 历史上「有版式、没美术」就是这个场景下 ../assets/* 解析到根外 404 导致的。 */
const iso = join(tmpdir(), "uv-isolate-" + Date.now());
mkdirSync(iso, { recursive: true });

const targets = [
  ["consult.html（生产版 · 原位）", join(sceneDir, "consult.html")],
  ["consult.html（拷到隔离目录）", join(iso, "consult.html")],
  ["mock/design.html（设计稿 · 原位）", join(sceneDir, "mock", "design.html")],
  ["mock/design.html（拷到隔离目录）", join(iso, "design.html")],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cdp = await CDP.launch({ width: 1440, height: 810, port: 9356 });
try {
  for (const [label, path] of targets) {
    if (label.includes("隔离")) {
      copyFileSync(join(sceneDir, label.startsWith("consult") ? "consult.html" : "mock/design.html"), path);
    }
    await cdp.open("file://" + encodeURI(path));
    await sleep(1200);
    const rows = await cdp.evaluate(`JSON.stringify([...document.images].map(i => ({
      cls: i.className || "(无)",
      w: i.naturalWidth,
      h: i.naturalHeight,
      box: Math.round(i.getBoundingClientRect().width) + "x" + Math.round(i.getBoundingClientRect().height),
      src: (i.getAttribute("src") || "").slice(0, 24)
    })))`);
    const list = JSON.parse(rows.result.value);
    console.log("\n=== " + label + " ===");
    for (const r of list) {
      const ok = r.w > 0 ? "OK " : "❌ 空";
      console.log(`  ${ok} ${r.cls.padEnd(26)} natural=${r.w}x${r.h}  显示=${r.box}  src=${r.src}...`);
    }
    console.log("  结论: " + (list.every((r) => r.w > 0) ? "美术全部加载" : "❌ 有图没加载"));
  }
} finally {
  await cdp.close();
  rmSync(iso, { recursive: true, force: true });
}
