/* 《未签的判决》· 跨幕状态契约 v1  ——  shared/uv-state.js
 * ---------------------------------------------------------------------------
 * 用途：书房 / 问话 / Day2客厅 三幕共用同一套"证据本"传递规则（URL 查询参数）。
 *
 * 为什么是 URL 参数：各幕是自足单文件，要求能 file:// 双击打开。
 *   localStorage 在 file:// 下按文件隔离、甚至被禁；URL 参数实测可用，最稳。
 *
 * 用法（三幕一致）：
 *   var s = UVState.decode(location.search);        // 读：拿本幕需要的前置状态
 *   if (s.found.indexOf('letter') >= 0) { ... }     // 用
 *   var next = UVState.encode({ found: s.found, testimony: 'full', from: 'questioning' });
 *   location.href = '../day2 consultation/consult.html?' + next;   // 写：跳下一幕
 *
 * 铁律：
 *   1. 缺参数 = 保守默认，绝不报错（玩家直接打开某一幕也能玩）。
 *   2. 未知 id 一律忽略（向前兼容，老链在新版不崩）。
 *   3. v 不匹配 → 宽容模式：尽力读已知字段，不抛异常。
 *   4. 校验/序列化只在本文件里做，各幕不得自己拼字符串（否则迟早各写各的）。
 */
(function (root) {
  "use strict";

  var VERSION = 1;

  /* 已知取值白名单 —— 新增证据/状态时只在这里加，三幕自动同步
     方案A（2026-09-25 定）：每条证词也作为 found 清单项随链携带——
       t-marriage = 证据1 的仆人证词（Day1 夜走廊）拿到
       t-mother   = 证据2 的仆人证词（Day2 夜走廊）拿到
       t-doctor   = 证据3 的「证词」（Day3 夜密谈，医生亲口承认自己受他供养）
     testimony 单值键保留兼容（仍写 full/lost），但跨夜覆盖后，
     Day3 白天改以 found 里的 t-* 判断每条证据是否齐备。 */
  var KNOWN = {
    /* relation = 第③条证据「Rochester 与医生的关系」的物证（Day3 夜花园信箱收）；
       t-doctor = 第③条的证词（Day3 夜密谈，医生亲口承认）。两者都在 Day3 夜写入。 */
    found: ["marriage", "letter", "note", "diary", "t-marriage", "t-mother", "relation", "t-doctor"],
    testimony: ["none", "partial", "full", "lost"],
    /* verdict = 第四天（鉴定日）的最终判词：fair = 医生没在认定书上写下「痴狂」，bad = 签了。
       由 day4 consultation/consult.js 用 verdictFair() 算出，交给结局页 ending.html 渲染。 */
    verdict: ["fair", "bad"],
    seen: ["cabinet", "bookshelf", "window", "shelves", "desk", "highcase", "shelf"],
    from: [
      "consultation", "study", "questioning",
      "day2-consultation", "day2-attic", "day2-corridor",
      /* Day3：白天会诊 / 夜（花园信箱调查 → 与医生密谈，两幕） */
      "day3-consultation", "day3-garden", "day3-doctor",
      /* Day4：鉴定日（白天会诊，终幕） */
      "day4-consultation"
    ]
  };

  var SCENES = {
    CONSULTATION: "consultation",
    STUDY: "study",
    QUESTIONING: "questioning",
    DAY2: "day2-consultation",
    DAY2_ATTIC: "day2-attic",
    DAY2_CORRIDOR: "day2-corridor",
    DAY3: "day3-consultation",
    DAY3_GARDEN: "day3-garden",
    DAY3_DOCTOR: "day3-doctor"
  };

  /* 保守默认：空物证、无证词、未判定 */
  function defaults() {
    return { v: VERSION, found: [], testimony: "none", seen: [], from: "", verdict: "" };
  }

  function toList(raw) {
    if (!raw) return [];
    return String(raw)
      .split(",")
      .map(function (x) { return x.trim(); })
      .filter(Boolean);
  }

  /* 只保留白名单内的值（未知 id 静默丢弃；白名单为空的键不做过滤） */
  function keepKnown(key, list) {
    var allow = KNOWN[key];
    if (!allow || !allow.length) return list;
    return list.filter(function (x) { return allow.indexOf(x) >= 0; });
  }

  function safeDecode(s) {
    try { return decodeURIComponent(String(s).replace(/\+/g, " ")); }
    catch (e) { return String(s); }
  }

  /**
   * 读：解析 location.search（或 '#...'）为状态对象。永不抛异常。
   * @param {string} search  建议传 location.search，也可传 location.hash
   * @returns {{v:number, found:string[], testimony:string, seen:string[], from:string, verdict:string, lenient:boolean}}
   */
  function decode(search) {
    var out = defaults();
    out.lenient = false;
    try {
      var qs = String(search || "").replace(/^[?#]/, "");
      if (!qs) return out;

      /* URLSearchParams 在 file:// 下可用；兜底手写解析 */
      var pairs = [];
      if (typeof URLSearchParams === "function") {
        new URLSearchParams(qs).forEach(function (v, k) { pairs.push([k, v]); });
      } else {
        qs.split("&").forEach(function (kv) {
          if (!kv) return;
          var i = kv.indexOf("=");
          pairs.push(i < 0 ? [kv, ""] : [kv.slice(0, i), kv.slice(i + 1)]);
        });
      }

      var map = {};
      pairs.forEach(function (p) { map[safeDecode(p[0])] = safeDecode(p[1]); });

      var v = parseInt(map.v, 10);
      if (!isNaN(v) && v !== VERSION) out.lenient = true;  /* 宽容模式，不阻断 */

      if (map.found !== undefined) out.found = keepKnown("found", toList(map.found));
      if (map.seen !== undefined) out.seen = keepKnown("seen", toList(map.seen));
      if (map.testimony !== undefined && KNOWN.testimony.indexOf(map.testimony) >= 0) {
        out.testimony = map.testimony;
      }
      if (map.verdict !== undefined && KNOWN.verdict.indexOf(map.verdict) >= 0) {
        out.verdict = map.verdict;
      }
      if (map.from !== undefined && KNOWN.from.indexOf(map.from) >= 0) {
        out.from = map.from;
      }
      return out;
    } catch (e) {
      out.lenient = true;
      return out;   /* 任何异常都退回保守默认 */
    }
  }

  /**
   * 写：把状态对象序列化为查询串（不含 '?'）。只输出非默认值，保持 URL 短。
   * @returns {string}
   */
  function encode(state) {
    var s = state || {};
    var parts = ["v=" + VERSION];

    var found = keepKnown("found", toList(Array.isArray(s.found) ? s.found.join(",") : s.found));
    if (found.length) parts.push("found=" + encodeURIComponent(found.join(",")));

    var testimony = (KNOWN.testimony.indexOf(s.testimony) >= 0) ? s.testimony : "none";
    if (testimony !== "none") parts.push("testimony=" + encodeURIComponent(testimony));

    var verdict = (KNOWN.verdict.indexOf(s.verdict) >= 0) ? s.verdict : "";
    if (verdict) parts.push("verdict=" + encodeURIComponent(verdict));

    var seen = keepKnown("seen", toList(Array.isArray(s.seen) ? s.seen.join(",") : s.seen));
    if (seen.length) parts.push("seen=" + encodeURIComponent(seen.join(",")));

    if (s.from && KNOWN.from.indexOf(s.from) >= 0) parts.push("from=" + encodeURIComponent(s.from));

    return parts.join("&");
  }

  /** 便捷：把状态拼到某个页面路径上 */
  function toUrl(pagePath, state) {
    return pagePath + "?" + encode(state);
  }

  /** 便捷：把状态挂到一个 <a> 上（场景出口按钮用） */
  function bindLink(anchor, pagePath, state) {
    if (!anchor) return;
    anchor.setAttribute("href", toUrl(pagePath, state));
  }

  /* 原地提示（探不到目标页时用）：优先用本幕的 #scene-note，没有就退回控制台。 */
  function notify(message) {
    var el = (typeof document !== "undefined") && document.getElementById
      ? document.getElementById("scene-note") : null;
    if (el) {
      el.textContent = message;
      el.classList.add("is-visible");
      return;
    }
    if (typeof console !== "undefined" && console.warn) console.warn(message);
  }

  /**
   * 跳：带探路，探不到就原地提示，绝不把玩家丢到 404 白页。
   * 各幕的返回 / 出口按钮一律走这里，不要再自己拼 location.href。
   *
   * @param {string} url  由 toUrl() 拼好的目标地址
   * @param {{message?:string, note?:HTMLElement}} [opts]
   */
  function go(url, opts) {
    opts = opts || {};
    var target = String(url);
    var message = opts.message || "下一幕还没搭好，先留在这里。";

    /* file:// 下 fetch 会被浏览器拦（不是网络问题），此时目标就是本地真实文件，直接跳。 */
    var isFile = typeof location !== "undefined" && location.protocol === "file:";
    if (isFile || typeof fetch !== "function") {
      window.location.href = target;
      return;
    }

    fetch(target, { method: "HEAD" })
      .then(function (res) {
        if (res && res.ok) window.location.href = target;
        else notify(message);
      })
      .catch(function () {
        /* 服务器不支持 HEAD（预览面板常见）→ 再试 GET */
        fetch(target, { method: "GET" })
          .then(function (res) {
            if (res && res.ok) window.location.href = target;
            else notify(message);
          })
          .catch(function () { window.location.href = target; });
      });
  }

  var api = {
    VERSION: VERSION,
    SCENES: SCENES,
    KNOWN: KNOWN,
    defaults: defaults,
    decode: decode,
    encode: encode,
    toUrl: toUrl,
    bindLink: bindLink,
    go: go
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.UVState = api;
})(typeof window !== "undefined" ? window : this);
