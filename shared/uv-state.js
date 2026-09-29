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

  /* 已知取值白名单 —— 新增证据/状态时只在这里加，三幕自动同步 */
  var KNOWN = {
    found: ["marriage", "letter", "note"],
    testimony: ["none", "partial", "full", "lost"],
    seen: ["cabinet", "bookshelf", "window", "shelves", "desk", "highcase", "shelf"],
    from: ["consultation", "study", "questioning", "day2-consultation", "day2-attic"]
  };

  var SCENES = {
    CONSULTATION: "consultation",
    STUDY: "study",
    QUESTIONING: "questioning",
    DAY2: "day2-consultation",
    DAY2_ATTIC: "day2-attic"
  };

  /* 保守默认：空物证、无证词 */
  function defaults() {
    return { v: VERSION, found: [], testimony: "none", seen: [], from: "" };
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
   * @returns {{v:number, found:string[], testimony:string, seen:string[], from:string, lenient:boolean}}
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

  var api = {
    VERSION: VERSION,
    SCENES: SCENES,
    KNOWN: KNOWN,
    defaults: defaults,
    decode: decode,
    encode: encode,
    toUrl: toUrl,
    bindLink: bindLink
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.UVState = api;
})(typeof window !== "undefined" ? window : this);
