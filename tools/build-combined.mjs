/**
 * build-combined.mjs —— 把已建成的两幕「总装」成一个 HTML，用于预览与分享
 *
 * 为什么需要它：
 *   预览面板 / 静态伺服会把每个 html 放在**各自的目录**里（实测：static-html/<id-a>/问话.html
 *   与 static-html/<id-b>/consult.html，id 不同）。于是任何 ../xxx 形式的跨幕跳转都会 404，
 *   上一幕的「离开走廊」点了就是一片 Not Found。
 *   总装版把两幕放进同一个文件，切幕 = 页面内部换 iframe，不碰 URL → 预览里也能连贯走完。
 *
 * 做法：
 *   1. 两幕各自已是自足单文件（CSS/JS/美术全内联），这里只把它们 base64 成 data URI；
 *   2. 外壳只有一个 <iframe> 容器，切幕时重建 iframe；
 *   3. 跨幕状态经 iframe 的 name 传递：外壳把 "?v=1&found=..." 写进 iframe.name，
 *      子页面读 location.search 拿不到（data URI 没有查询串）时会退一步读 window.name。
 *
 * 用法:
 *   node tools/build-combined.mjs <幕1.html:key> <幕2.html:key> <输出.html>
 * 例:
 *   node tools/build-combined.mjs \
 *     "day1晚上-问话/问话.html:questioning" \
 *     "day2 consultation/consult.html:day2" \
 *     "preview/总装-day1夜-day2早.html"
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";

const args = process.argv.slice(2);
if (args.length < 3) {
  console.error("用法: node tools/build-combined.mjs <幕1.html:key> <幕2.html:key> <输出.html>");
  process.exit(1);
}

const scenes = args.slice(0, -1).map((spec) => {
  const [file, key] = spec.split(":");
  if (!file || !key) throw new Error("幕参数要写成 <文件.html:key>，例如 问话.html:questioning");
  const html = readFileSync(resolve(file), "utf8");
  const base64 = Buffer.from(html, "utf8").toString("base64");
  return { key, base64, kb: ((base64.length * 0.75) / 1024).toFixed(0) };
});
const outFile = resolve(args[args.length - 1]);
mkdirSync(dirname(outFile), { recursive: true });

const shell = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>未签的判决 · Day1 夜 走廊问话 → Day2 早 客厅会诊（总装预览版）</title>
  <style>
    html, body { margin: 0; height: 100%; background: #0d0c0b; overflow: hidden; }
    #stage { position: fixed; inset: 0; }
    #stage iframe { display: block; width: 100%; height: 100%; border: 0; }
  </style>
</head>
<body>
  <div id="stage"></div>
  <script>
    /* 两幕本体（base64 编码的 utf8 字节），在浏览器里解码成 Blob URL。
       用 Blob URL 而不是 data URI 是为了让 iframe 与外壳同 origin，
       这样子页面向父窗口 postMessage 就不会被浏览器以 "target origin null" 拒绝。 */
    var SCENES = {
${scenes.map((s) => `      ${JSON.stringify(s.key)}: ${JSON.stringify(s.base64)}`).join(",\n")}
    };
    var START = { scene: ${JSON.stringify(scenes[0].key)}, query: "?v=1&found=marriage,letter&testimony=none&from=study" };

    function makeBlobUrl(base64) {
      var bin = atob(base64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var html = new TextDecoder("utf-8").decode(bytes);
      var blob = new Blob([html], { type: "text/html;charset=utf-8" });
      return URL.createObjectURL(blob);
    }

    var host = document.getElementById("stage");
    var current = null;

    function show(scene, query) {
      var src = SCENES[scene];
      if (!src) return;
      host.innerHTML = "";
      var f = document.createElement("iframe");
      f.setAttribute("title", scene);
      /* 状态从 URL fragment 传进子页面（#?v=1&found=...），
         子页面读 location.hash。Blob URL 同 origin，fragment 在加载时同步可用。 */
      f.src = makeBlobUrl(src) + (query ? "#" + query.slice(1) : "");
      host.appendChild(f);
      current = scene;
      try { history.replaceState(null, "", location.pathname + "?scene=" + scene + (query || "")); } catch (e) {}
    }

    window.addEventListener("message", function (e) {
      var d = e.data;
      if (d && d.type === "uv-goto") show(d.scene, d.query || "");
    });

    var p = new URLSearchParams(location.search);
    var sceneParam = p.get("scene");
    p.delete("scene");
    var q = p.toString();
    show(sceneParam || START.scene, q ? "?" + q : START.query);
  <\/script>
</body>
</html>
`;

writeFileSync(outFile, shell, "utf8");
const mb = (Buffer.byteLength(shell, "utf8") / 1024 / 1024).toFixed(2);
console.log("built " + outFile + " — " + mb + " MB");
for (const s of scenes) console.log("  幕 " + s.key + "：" + s.kb + " KB（base64 编码）");
