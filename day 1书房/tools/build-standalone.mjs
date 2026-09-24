/**
 * build-standalone.mjs —— 把本幕打成「单文件」study.html
 *
 * 为什么需要它：
 *   预览面板 / 双击打开时，页面根目录就是 study.html 所在文件夹，
 *   于是 `../assets/...` 与 `../styles.css` 都会被解析到根目录之外而 404，
 *   页面就会「有样式、没美术」——背景与立绘全空。
 *   所以这里把 styles.css、study.css、两个脚本、以及两张美术素材
 *   （场景 + 伯莎立绘）全部内联进 study.html，产物不依赖任何外部路径。
 *
 * 结构：
 *   study.src.html   —— 模块化源文件（改结构改这里）
 *   study.css        —— 样式（改样式改这里）
 *   study.js         —— 交互
 *   study-script.js  —— 剧情数据
 *   美术素材仍在项目根 assets/（唯一真源，不复制）
 *   构建产物         —— study.html（不要手改，跑本脚本重新生成）
 *
 * 用法: node tools/build-standalone.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const sceneDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const projectRoot = join(sceneDir, "..");

const read = (p) => readFileSync(p, "utf8");
const dataUri = (p, mime) => `data:${mime};base64,${readFileSync(p).toString("base64")}`;
const guard = (s) => s.replace(/<\/script>/gi, "<\\/script>");

const rootCss = read(join(projectRoot, "styles.css"));
const studyCss = read(join(sceneDir, "study.css"));
const scriptJs = guard(read(join(sceneDir, "study-script.js")));
const mainJs = guard(read(join(sceneDir, "study.js")));

const sceneUri = dataUri(join(projectRoot, "assets", "day1-study-scene-source.jpg"), "image/jpeg");
const berthaUri = dataUri(join(projectRoot, "assets", "day1-study-bertha-source.png"), "image/png");

const banner = `  <!-- ⚠️ 本文件由 tools/build-standalone.mjs 生成，请勿手改。
       已内联：../styles.css、./study.css、./study-script.js、./study.js，
       并把两张美术素材（场景 + 伯莎立绘）嵌成 data URI。
       改样式→study.css；改逻辑→study.js；改结构→study.src.html；改完执行：
         node tools/build-standalone.mjs
  -->`;

let out = read(join(sceneDir, "study.src.html"));
const swaps = [
  ['<link rel="stylesheet" href="../styles.css" />', `<style>\n${rootCss}\n  </style>`],
  ['<link rel="stylesheet" href="./study.css" />', `<style>\n${studyCss}\n  </style>`],
  ['<script src="./study-script.js"></script>', `<script>\n${scriptJs}\n  </script>`],
  ['<script src="./study.js"></script>', `<script>\n${mainJs}\n  </script>`],
  ["../assets/day1-study-scene-source.jpg", sceneUri],
  ["../assets/day1-study-bertha-source.png", berthaUri],
];
for (const [from, to] of swaps) {
  if (!out.includes(from)) throw new Error("study.src.html 中找不到待替换片段: " + from);
  out = out.split(from).join(to);
}
out = out.replace("<head>", "<head>\n" + banner);

writeFileSync(join(sceneDir, "study.html"), out);

// 自检：产物里不应再有任何会越出当前目录的引用
const leftovers = [...out.matchAll(/(?:src|href)="(\.\.\/[^"]+)"/g)].map((m) => m[1]);
console.log(`built study.html — ${(out.length / 1024).toFixed(0)} KB`);
console.log(leftovers.length ? "⚠️ 仍残留上级路径引用（应仅为导航链接）: " + leftovers.join(", ") : "✓ 无上级路径资源引用");
