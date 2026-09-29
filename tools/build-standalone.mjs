/**
 * Build an authored scene into a self-contained HTML file.
 *
 * Text resources are read by Node. Chrome is used only to transcode image files.
 * Runtime game scripts never execute during packaging, so a scene cannot navigate
 * or mutate the DOM while it is being built.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { CDP } from "./cdp.mjs";

const [, , srcArg, outArg] = process.argv;
if (!srcArg || !outArg) {
  console.error("用法: node tools/build-standalone.mjs <源.html> <输出.html>");
  process.exit(1);
}

const src = resolve(srcArg);
const out = resolve(outArg);
const baseDir = dirname(src);
let html = readFileSync(src, "utf8");

function localPath(raw) {
  if (/^(?:data:|https?:|blob:)/i.test(raw)) return null;
  return resolve(baseDir, decodeURIComponent(raw.split(/[?#]/, 1)[0]));
}

function attr(tag, name) {
  const doubleQuoted = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"));
  if (doubleQuoted) return doubleQuoted[1];
  const singleQuoted = tag.match(new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, "i"));
  return singleQuoted ? singleQuoted[1] : "";
}

/* 1. Inline local stylesheets in authored order. */
const cssParts = [];
const links = [...html.matchAll(/<link\b[^>]*\brel\s*=\s*(["'])stylesheet\1[^>]*>/gi)];
for (const m of links) {
  const href = attr(m[0], "href");
  const file = localPath(href);
  if (!file || !existsSync(file)) throw new Error("样式不存在: " + href);
  let css = readFileSync(file, "utf8");
  css = css.replace(/@import\s+url\([^)]*\)\s*;?/gi, "");
  cssParts.push("\n/* ==== " + href + " ==== */\n" + css);
  html = html.replace(m[0], "");
}
if (cssParts.length) {
  html = html.replace("</head>", "<style>" + cssParts.join("") + "\n</style>\n</head>");
}

/* 2. Inline scripts without executing them. */
const scripts = [...html.matchAll(/<script\b([^>]*?)\bsrc\s*=\s*(["'])([^"']+)\2([^>]*)><\/script>/gi)];
for (const m of scripts) {
  const raw = m[3];
  const file = localPath(raw);
  if (!file || !existsSync(file)) throw new Error("脚本不存在: " + raw);
  const code = readFileSync(file, "utf8").replace(/<\/script/gi, "<\\/script");
  const openAttrs = (m[1] + " " + m[4])
    .replace(/\s*src\s*=\s*(["'])(.*?)\1/i, "")
    .trim();
  const replacement = "<script" + (openAttrs ? " " + openAttrs : "") + ">\n" + code + "\n</script>";
  html = html.replace(m[0], replacement);
}

/* 3. Chrome only handles image decoding/encoding. Open the inert authored page
 * with all external scripts disabled by request interception: no game code runs.
 */
const port = 9400 + [...src].reduce((n, ch) => (n * 33 + ch.charCodeAt(0)) % 200, 0);
const cdp = await CDP.launch({ width: 1536, height: 864, port });

async function imageDataUrl(file, alpha) {
  const href = pathToFileURL(file).href;
  const expr = `(async () => {
    const image = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("图片加载失败"));
      i.src = ${JSON.stringify(href)};
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);
    window.__uvAsset = canvas.toDataURL(${JSON.stringify(alpha ? "image/webp" : "image/jpeg")}, 0.86);
    return window.__uvAsset.length;
  })()`;
  const head = await cdp.evaluate(expr);
  const total = head.result && head.result.value;
  if (!Number.isFinite(total) || total < 32) throw new Error("图片重编码失败: " + file);
  const parts = [];
  const CHUNK = 512 * 1024;
  for (let offset = 0; offset < total; offset += CHUNK) {
    const part = await cdp.evaluate(`window.__uvAsset.slice(${offset}, ${offset + CHUNK})`);
    parts.push(part.result.value);
  }
  return parts.join("");
}

try {
  /* A blank same-origin file page gives canvas permission for local images,
   * while containing no runtime game script at all. */
  const blank = resolve(baseDir, ".uv-build-blank.html");
  writeFileSync(blank, "<!doctype html><meta charset=utf-8><title>builder</title>", "utf8");
  try {
    await cdp.open(pathToFileURL(blank).href);

    const images = [...html.matchAll(/<img\b[^>]*\bsrc\s*=\s*(["'])([^"']+)\1[^>]*>/gi)];
    const cache = new Map();
    for (const m of images) {
      const raw = m[2];
      if (/^data:/i.test(raw)) continue;
      const file = localPath(raw);
      if (!file || !existsSync(file)) throw new Error("图片不存在: " + raw);
      const alpha = /aligned|stage|cutout|bertha|rochester|doctor|servant/i.test(raw);
      const key = file + "|" + alpha;
      let data = cache.get(key);
      if (!data) {
        data = await imageDataUrl(file, alpha);
        cache.set(key, data);
      }
      const updated = m[0].replace(raw, data);
      html = html.replace(m[0], updated);
    }
  } finally {
    try { (await import("node:fs")).rmSync(resolve(baseDir, ".uv-build-blank.html"), { force: true }); } catch {}
  }
} finally {
  await cdp.close();
}

// Keep generated deliverables git-diff clean. Removed external resource
// nodes can otherwise leave indentation-only lines in the serialized HTML.
html = html.replace(/[ \t]+$/gm, "");

const banner = `  <!-- ⚠️ 本文件由 tools/build-standalone.mjs 生成，请勿手改。
       已内联全部样式、脚本与美术素材（data URI）。改源后执行：
         node tools/build-standalone.mjs ${relative(dirname(out), src)} ${relative(dirname(out), out)}
  -->`;
html = html.replace("<head>", "<head>\n" + banner);
writeFileSync(out, html, "utf8");

const mb = (Buffer.byteLength(html, "utf8") / 1024 / 1024).toFixed(2);
const leftovers = [...html.matchAll(/(?:src|href)="(\.\.\/[^"]+)"/g)].map((m) => m[1]);
const navOnly = leftovers.every((u) => /\.html(?:[?#].*)?$/.test(u));
console.log(`built ${relative(process.cwd(), out)} — ${mb} MB`);
console.log(
  leftovers.length
    ? (navOnly ? "✓ 上级路径引用仅为场景间导航: " : "⚠️ 残留非导航上级引用: ") + leftovers.join(", ")
    : "✓ 无任何上级路径引用"
);
if (Buffer.byteLength(html, "utf8") < 100_000) throw new Error("构建产物异常过小: " + out);
