/* verify-combined.mjs —— 验证「总装版」在预览面板那种单文件伺服环境下能不能连贯走完
 *
 * A. 扁平目录 http 伺服（模拟预览面板：目录里只有总装.html）
 *    ① 开场是问话幕  ② 收到子页的切幕消息后换成 Day 2，且状态经 URL fragment 传下去
 * B. file:// 下单独验 Day 2 的 fragment 兜底读取（总装里 URL 是 Blob URL，只能靠 hash 收状态）
 *
 * 用法: node tools/verify-combined.mjs
 */
import { CDP } from "./cdp.mjs";
import { createServer } from "node:http";
import { readFileSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const combined = join(root, "preview", "总装-day1夜-day2早.html");
const consult = join(root, "day2 consultation", "consult.html");
const shotDir = join(root, "preview", "shots");
mkdirSync(shotDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const flat = join(tmpdir(), "uv-combined-" + Date.now());
mkdirSync(flat, { recursive: true });
copyFileSync(combined, join(flat, "combined.html"));
const server = createServer((req, res) => {
  try {
    const body = readFileSync(join(flat, decodeURIComponent(req.url.split("?")[0])));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404");
  }
});
await new Promise((r) => server.listen(8131, "127.0.0.1", r));

const cdp = await CDP.launch({ width: 1440, height: 810, port: 9371 });
const ev = async (expr) => {
  const r = await cdp.evaluate(expr);
  if (r.exception) return "EXC";
  return String(r.result && r.result.value);
};

try {
  console.log("=== A. 扁平目录 http 伺服（模拟预览面板）===");
  await cdp.open("http://127.0.0.1:8131/combined.html");
  await sleep(2400);
  console.log("iframe 数=" + await ev("document.querySelectorAll('#stage iframe').length"));
  await cdp.shot(join(shotDir, "combined-01-问话幕.png"));

  // 模拟子页发来的切幕消息（问话幕点「离开走廊」时发的就是这条）
  await ev(`window.dispatchEvent(new MessageEvent('message',{data:{type:'uv-goto',scene:'day2',query:'?v=1&found=marriage,letter&testimony=full&from=questioning'}}))`);
  await sleep(3000);
  console.log("切换后 iframe 数=" + await ev("document.querySelectorAll('#stage iframe').length"));
  console.log("切换后 iframe.src 前缀=" + await ev("document.querySelector('#stage iframe').src.slice(0,40)"));
  await cdp.shot(join(shotDir, "combined-02-Day2.png"));
  console.log("（截图应显示 Day2 客厅与人物；若是一片空白/404 则说明没切成功）");

  await cdp.open("http://127.0.0.1:8131/combined.html?scene=day2&v=1&found=marriage,letter&testimony=full&from=questioning");
  await sleep(2400);
  console.log("直开 Day2 时 iframe.src 前缀=" + await ev("document.querySelector('#stage iframe').src.slice(0,40)"));
  await cdp.shot(join(shotDir, "combined-03-直开Day2.png"));

  console.log("\n=== B. Day 2 的 URL fragment 兜底读取（file://）===");
  await cdp.open("file://" + encodeURI(consult));
  await sleep(1000);
  await ev(`location.hash='#?v=1&found=marriage,letter&testimony=full&from=questioning';location.reload()`);
  await sleep(1800);
  console.log("URL 查询串（应为空）=" + await ev("location.search"));
  console.log("读到的物证=" + await ev("JSON.stringify(window.__D2UV.state().found)"));
  console.log("读到的证词=" + await ev("window.__D2UV.state().testimony"));
} finally {
  await cdp.close();
  server.close();
  rmSync(flat, { recursive: true, force: true });
}
