/**
 * build-standalone.mjs —— 把「走廊问话」打成自足单文件 问话.html
 *
 * 为什么需要它（这就是之前反复踩的「没有美术素材」坑）：
 *   预览面板 / 双击打开时，页面根目录就是 问话.html 所在文件夹，
 *   于是 `../assets/...`、`../styles.css`、`../shared/uv-state.js` 都会解析到根目录之外而 404，
 *   页面就会「有样式、没美术」——背景与两张立绘全空。
 *   所以这里把 CSS、脚本、以及三张美术素材全部内联，产物不依赖任何外部路径。
 *
 * 结构：
 *   问话.src.html        —— 模块化源文件（改结构改这里）
 *   问话.css             —— 样式（改样式改这里）
 *   问话.js              —— 交互逻辑
 *   问话-script.js       —— 剧情 / 数据
 *   ../shared/uv-state.js —— 跨幕 URL 参数契约（三幕共用）
 *   美术素材仍在项目根 assets/（唯一真源，不复制）
 *   构建产物              —— 问话.html（不要手改，跑本脚本重新生成）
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
const sceneCss = read(join(sceneDir, "问话.css"));
const stateJs = guard(read(join(projectRoot, "shared", "uv-state.js")));
const scriptJs = guard(read(join(sceneDir, "问话-script.js")));
const mainJs = guard(read(join(sceneDir, "问话.js")));

const A = join(projectRoot, "assets");
const corridorUri = dataUri(join(A, "day1-questioning-corridor-source.jpg"), "image/jpeg");
const berthaUri = dataUri(join(A, "bertha-aligned.png"), "image/png");
const servantUri = dataUri(join(A, "servant-aligned.png"), "image/png");

const banner = `  <!-- ⚠️ 本文件由 tools/build-standalone.mjs 生成，请勿手改。
       已内联：../styles.css、./问话.css、../shared/uv-state.js、./问话-script.js、./问话.js，
       并把三张美术素材（走廊背景 + 伯莎立绘 + 仆人立绘）嵌成 data URI。
       改样式→问话.css；改逻辑→问话.js；改结构→问话.src.html；改完执行：
         node tools/build-standalone.mjs
  -->`;

let out = read(join(sceneDir, "问话.src.html"));
const swaps = [
  ['<link rel="stylesheet" href="../styles.css" />', `<style>\n${rootCss}\n  </style>`],
  ['<link rel="stylesheet" href="./问话.css" />', `<style>\n${sceneCss}\n  </style>`],
  ['<script src="../shared/uv-state.js"></script>', `<script>\n${stateJs}\n  </script>`],
  ['<script src="./问话-script.js"></script>', `<script>\n${scriptJs}\n  </script>`],
  ['<script src="./问话.js"></script>', `<script>\n${mainJs}\n  </script>`],
  ["../assets/day1-questioning-corridor-source.jpg", corridorUri],
  ["../assets/bertha-aligned.png", berthaUri],
  ["../assets/servant-aligned.png", servantUri],
];
for (const [from, to] of swaps) {
  if (!out.includes(from)) throw new Error("问话.src.html 中找不到待替换片段: " + from);
  out = out.split(from).join(to);
}
out = out.replace("<head>", "<head>\n" + banner);

writeFileSync(join(sceneDir, "问话.html"), out);

// 自检：产物里不应再有任何会越出当前目录的引用（导航链接除外）
const leftovers = [...out.matchAll(/(?:src|href)="(\.\.\/[^"]+)"/g)].map((m) => m[1]);
const navOnly = leftovers.every((u) => /\.html$/.test(u));
console.log(`built 问话.html — ${(out.length / 1024 / 1024).toFixed(2)} MB`);
console.log(
  leftovers.length
    ? (navOnly ? "✓ 上级路径引用仅为场景间导航链接: " : "⚠️ 仍残留非导航的上级路径引用: ") + leftovers.join(", ")
    : "✓ 无任何上级路径引用"
);
