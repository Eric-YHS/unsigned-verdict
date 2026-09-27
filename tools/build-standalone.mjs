/**
 * build-standalone.mjs —— 把源 html 打成「自足单文件」
 *
 * 为什么必须这么做（项目反复踩过的「没有美术素材」坑）：
 *   预览面板 / 双击打开 / 任何以「该 html 所在文件夹为根」的宿主，
 *   都会让 ../../assets/*、../styles.css 解析到根外 → 404，
 *   表现为「有版式、没美术」。所以交付与预览用的 html 必须内联全部资源。
 *
 * 本脚本内联四类东西（缺一不可，历史上就是漏了某一类才反复踩坑）：
 *   1. <link rel=stylesheet>  → 读回来塞进 <style>（并剥掉远程字体 @import）
 *   2. <script src>           → 读回来塞进同一节点（去掉 src 属性，避免二次执行）
 *   3. <img src>              → 借 Chrome canvas 重编码成 data URI
 *        人物图层（带 alpha）→ webp q=.86 ；场景底图（不透明）→ jpeg q=.86
 *        这样产物约 0.4MB，而直接内联原始 PNG 会到 14MB（预览面板会卡到画不出东西）
 *   4. 产物里不留任何会越出当前目录的资源引用（导航链接除外）
 *
 * 用法: node tools/build-standalone.mjs <源.html> <输出.html>
 *   · node tools/build-standalone.mjs consult.src.html consult.html
 *   · node tools/build-standalone.mjs mock/design.html mock/design.html   （原地自足化）
 *
 * ⚠️ 本目录只保留这一个构建脚本。改完源必须重跑它，产物不要手改。
 */
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { resolve, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { CDP } from "./cdp.mjs";

const [, , srcArg, outArg] = process.argv;
if (!srcArg || !outArg) {
  console.error("用法: node tools/build-standalone.mjs <源.html> <输出.html>");
  process.exit(1);
}
const src = resolve(srcArg);
const out = resolve(outArg);
const buildSrc = src + ".uv-build.html";
const authored = readFileSync(src, "utf8");
const inert = authored.replace(
  /<script\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)><\/script>/gi,
  (_m, before, _q, href, after) =>
    '<script type="application/x-uv-build" data-uv-src="' +
    href.replace(/&/g, "&amp;").replace(/"/g, "&quot;") +
    '"' + before + after + '></script>'
);
writeFileSync(buildSrc, inert, "utf8");

const BUILDER = `(async () => {
  const readText = async (href) => {
    try {
      const res = await fetch(href);
      if (res && res.ok) return await res.text();
    } catch (error) { /* 退到 XHR */ }
    return await new Promise((done, fail) => {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", href);
      xhr.onload = () => done(xhr.responseText);
      xhr.onerror = () => fail(new Error("读取失败: " + href));
      xhr.send();
    });
  };

  /* 1. CSS 内联 */
  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
  let css = "";
  for (const link of links) {
    let text = await readText(link.href);
    text = text.replace(/@import\\s+url\\([^)]*\\)\\s*;?/g, "");
    css += "\\n/* ==== " + link.getAttribute("href") + " ==== */\\n" + text;
    link.remove();
  }
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  /* 2. JS 内联：构建页里的外链脚本已改成惰性节点，不先执行剧情逻辑。 */
  const scripts = Array.from(document.querySelectorAll("script[data-uv-src]"));
  for (const s of scripts) {
    const raw = s.getAttribute("data-uv-src") || "";
    const href = new URL(raw, location.href).href;
    let code = await readText(href);
    code = code.replace(/<\\/script/gi, "<\\\\/script");
    s.removeAttribute("type");
    s.removeAttribute("data-uv-src");
    s.textContent = "\\n" + code + "\\n";
  }

  /* 3. 美术重编码成 data URI */
  const imgs = Array.from(document.querySelectorAll("img[src]"));
  for (const img of imgs) {
    const raw = img.getAttribute("src") || "";
    if (raw.startsWith("data:")) continue;
    const hasAlpha = /aligned|stage|cutout|bertha|rochester|doctor|servant/.test(raw);
    const loaded = await new Promise((done, fail) => {
      const probe = new Image();
      probe.onload = () => done(probe);
      probe.onerror = () => fail(new Error("图片加载失败: " + raw));
      probe.src = img.src;
    });
    const canvas = document.createElement("canvas");
    canvas.width = loaded.naturalWidth;
    canvas.height = loaded.naturalHeight;
    canvas.getContext("2d").drawImage(loaded, 0, 0);
    img.setAttribute("src", hasAlpha ? canvas.toDataURL("image/webp", 0.86) : canvas.toDataURL("image/jpeg", 0.86));
  }

  window.__standalone = "<!doctype html>\\n" + document.documentElement.outerHTML;
  return window.__standalone.length;
})()`;

const port = 9400 + [...src].reduce((n, ch) => (n * 33 + ch.charCodeAt(0)) % 200, 0);
const cdp = await CDP.launch({ width: 1536, height: 864, port });

try {
  await cdp.open(pathToFileURL(buildSrc).href);
  await new Promise((r) => setTimeout(r, 600));
  const buildPreflight = await cdp.evaluate(`({
    href: location.href,
    title: document.title,
    html: document.documentElement.outerHTML.length,
    lazyScripts: document.querySelectorAll('script[data-uv-src]').length,
    liveScripts: document.querySelectorAll('script[src]').length,
    links: document.querySelectorAll('link[rel="stylesheet"]').length,
    images: Array.from(document.images).map(i => [i.getAttribute('src'), i.naturalWidth, i.naturalHeight])
  })`);
  console.log("build-preflight", relative(process.cwd(), src), JSON.stringify(buildPreflight.result && buildPreflight.result.value));

  const head = await cdp.evaluate(BUILDER);
  const total = head.result && head.result.value;
  if (!total || total < 0) throw new Error("构建失败: " + JSON.stringify(head.result));

  const CHUNK = 512 * 1024;
  const parts = [];
  for (let offset = 0; offset < total; offset += CHUNK) {
    const slice = await cdp.evaluate(`window.__standalone.slice(${offset}, ${offset + CHUNK})`);
    parts.push(slice.result.value);
  }

  let html = parts.join("");
  const banner = `  <!-- ⚠️ 本文件由 tools/build-standalone.mjs 生成，请勿手改。
       已内联全部样式、脚本与美术素材（data URI）。改源后执行：
         node tools/build-standalone.mjs ${relative(resolve(out, ".."), src)} ${relative(resolve(out, ".."), out)}
  -->`;
  html = html.replace("<head>", "<head>\n" + banner);
  writeFileSync(out, html, "utf8");

  const mb = (Buffer.byteLength(html, "utf8") / 1024 / 1024).toFixed(2);
  const leftovers = [...html.matchAll(/(?:src|href)="(\.\.\/[^"]+)"/g)].map((m) => m[1]);
  const navOnly = leftovers.every((u) => /\.html$/.test(u));
  console.log(`built ${relative(process.cwd(), out)} — ${mb} MB`);
  console.log(
    leftovers.length
      ? (navOnly ? "✓ 上级路径引用仅为场景间导航: " : "⚠️ 残留非导航上级引用: ") + leftovers.join(", ")
      : "✓ 无任何上级路径引用"
  );
} finally {
  await cdp.close();
  rmSync(buildSrc, { force: true });
}
