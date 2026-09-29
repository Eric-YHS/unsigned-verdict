/* 第四天 · 鉴定日 —— 最终判决页逻辑
 * ---------------------------------------------------------------------------
 * 只有一件事：把会诊幕交过来的 verdict（fair / bad）渲染成本页的
 * 标题 + 正文（一句话）+ 两列小结（点亮达成的那一列）。
 *
 * 文案来源：day4-script.js 的 window.D4_DATA.ending（与会诊幕同一份，避免两处漂移）。
 * 状态来源：shared/uv-state.js 的 verdict 键（第 6 键，2026-09-26 加）。
 * 只有好 / 坏两种结局，不存在中性态；缺省兜底为 fair，避免空白页。
 */
(function () {
  "use strict";

  var UV = window.UVState || null;
  var D = window.D4_DATA || {};
  var end = D.ending || {};
  var page = end.page || {};
  var titles = end.titles || {};
  var verdicts = end.verdict || {};

  /* 读状态：正常从 ? 读；总装版里塞在 iframe 的 fragment 上，退一步读 # */
  var qs = window.location.search || window.location.hash || "";
  var st = UV ? UV.decode(qs) : { verdict: "" };
  /* 只有好 / 坏两种结局，不存在中性态；缺省兜底为 fair，避免空白页 */
  var verdict = (st && st.verdict) || "";
  if (verdict !== "fair" && verdict !== "bad") verdict = "fair";

  function $(sel) { return document.querySelector(sel); }
  function setText(sel, txt) { var el = $(sel); if (el) el.textContent = txt == null ? "" : String(txt); }

  var screenEl = $("#screen");
  if (screenEl) screenEl.setAttribute("data-verdict", verdict);

  setText("#v-eyebrow", page.eyebrow || "");
  setText("#v-sub", page.sub || "");

  var t = titles[verdict] || {};
  setText("#v-title", t.zh || "");
  setText("#v-title-en", t.en || "");

  /* 正文：只一句话 */
  var bodyEl = $("#v-body");
  if (bodyEl) {
    bodyEl.innerHTML = "";
    var bodyText = verdicts[verdict] || "";
    if (bodyText) {
      var p = document.createElement("p");
      p.className = "verdict-line";
      p.textContent = bodyText;
      bodyEl.appendChild(p);
    }
  }

  /* 两列小结：data-key 与 verdict 相同的一列点亮 */
  var pathsEl = $("#v-paths");
  if (pathsEl) {
    pathsEl.innerHTML = "";
    (page.cols || []).forEach(function (c) {
      var li = document.createElement("li");
      li.className = "verdict-path" + (c.key === verdict ? " is-current" : "");
      li.setAttribute("data-key", c.key || "");
      var label = document.createElement("p");
      label.className = "path-label";
      label.textContent = c.label || "";
      li.appendChild(label);
      /* desc 已精简掉：仅当文案里仍写了 desc 才渲染 */
      if (c.desc) {
        var desc = document.createElement("p");
        desc.className = "path-desc";
        desc.textContent = c.desc;
        li.appendChild(desc);
      }
      pathsEl.appendChild(li);
    });
  }

  var restart = $("#v-restart");
  if (restart) {
    restart.textContent = page.restart || "再来一次";
    restart.setAttribute("href", "../index.html");
    restart.addEventListener("click", function (e) {
      /* 回开头 = 不带任何状态，重开一局 */
      if (UV && UV.go) {
        e.preventDefault();
        UV.go("../index.html", { message: "回到开头。" });
      }
    });
  }

})();
