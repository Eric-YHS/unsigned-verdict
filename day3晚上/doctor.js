/* Day 3 · 夜 · 花园（密谈与私聊）—— 交互引擎
 * 无框架、IIFE。数据在 doctor-data.js，UVState 在 ../shared/uv-state.js。
 * 引擎整份沿用 Day2 夜走廊问话（day2晚上/corridor.js），本幕改六处：
 *  ① 数据源 DOC_DATA；② 前半段是「目睹密谈」线性四拍（Rochester 退场、Bertha 现身）；
 *  ③ 私聊**无阈值**：命中核心词（中立/公正/旧识…）立刻进入承诺三拍——
 *     承诺是脚本固定内核，必达，不交给模型；
 *  ④ 文书卡支持 doc.pages / doc.seal（信箱里那两封信各占一张纸，火漆印由数据给）；
 *  ⑤ 抽屉状态：一律走 shared/uv-book.js 的默认判据（物证 + 证词）。
 *     他承认的那一刻把 t-doctor 写进 found，relation 那条随即从
 *     「物证 ✓ · 缺医生证词」翻成「物证 ✓ · 证词 ✓」——第③条的「证词」就是他自己那句话。
 *  ⑥ 返回花园（带状态）；Day 4 未制作 → 出口走本地提示，不跳白页。
 *
 * 镜头：舞台明暗恒定（不写"非说话方压暗"），说话人只由 data-speaker + 对话栏署名提示。
 */
(function () {
  "use strict";

  var D = window.DOC_DATA || {};
  var UV = window.UVState || null;

  var stage = document.querySelector("#q-stage");
  var speakerEl = document.querySelector("#speaker");
  var lineEl = document.querySelector("#dialogue-text");
  var playerTurn = document.querySelector("#player-turn");
  var playerPrompt = document.querySelector("#player-prompt");
  var sayForm = document.querySelector("#say-form");
  var sayInput = document.querySelector("#say-input");
  var saySend = document.querySelector("#say-send");
  var continueBtn = document.querySelector("#continue-button");
  var leaveBtn = document.querySelector("#leave-button");
  var barNote = document.querySelector("#bar-note");
  var noteEl = document.querySelector("#scene-note");
  var situationEl = document.querySelector("#q-situation");

  var detailLink = document.querySelector("#detail-link");
  var notesPanel = document.querySelector("#notes-panel");
  var notesClose = document.querySelector("#notes-close");
  var notesIndexEl = document.querySelector("#notes-index");
  var notesDetailEl = document.querySelector("#notes-detail");
  var footCountEl = document.querySelector("#foot-count");
  var footCreditEl = document.querySelector("#foot-credit");
  var drawer = document.querySelector("#drawer");
  var drawerTab = document.querySelector("#drawer-tab");
  var drawerList = document.querySelector("#drawer-list");
  var railSubEl = document.querySelector("#rail-sub");

  var rochFig = document.querySelector(".emphasis-rochester");
  var berthaFig = document.querySelector(".emphasis-bertha");

  // ── 跨场景状态（读 URL；总装版里读 URL fragment #?v=1&found=...）──
  var hashQuery = window.location.hash.match(/^#\?(.*)$/);
  var qs = location.search || (hashQuery ? "?" + hashQuery[1] : "");
  var st = UV ? UV.decode(qs) : { found: [], testimony: "none", from: "" };
  var found = new Set(st.found || []);

  // ── 本幕状态 ──
  var phase = "beats";        // beats | talk | concede | done
  var beatIdx = -1;
  var concedeIdx = -1;
  var talked = new Set();     // 已问过的过程话题
  var hasTalked = false;      // 是否已开口问过（离开前的提醒）
  var promised = false;       // 他有没有说出口（内部，不上界面）
  var deflIdx = 0;
  var busy = false;
  var notesOpen = false;

  function fig(name) {
    if (name === "rochester") return rochFig;
    if (name === "bertha") return berthaFig;
    return null;
  }

  function showNote(msg) {
    noteEl.textContent = msg;
    noteEl.classList.add("is-visible");
    window.clearTimeout(showNote._t);
    showNote._t = window.setTimeout(function () { noteEl.classList.remove("is-visible"); }, 3200);
  }

  function setLine(speaker, text, narration) {
    speakerEl.textContent = speaker || "";
    lineEl.textContent = text || "";
    lineEl.classList.toggle("is-narration", !!narration);
    stage.setAttribute(
      "data-speaker",
      speaker === "Rochester" ? "rochester" : speaker === "医生" ? "doctor" : speaker === "我" ? "bertha" : "none"
    );
  }

  function lockInput() { sayInput.disabled = true; saySend.disabled = true; }
  function unlockInput() { sayInput.disabled = false; saySend.disabled = false; }

  /* ── ① 目睹密谈：线性拍（点「继续」推进）── */
  function nextBeat() {
    beatIdx++;
    var b = (D.beats || [])[beatIdx];
    if (!b || b.player) { startTalk(); return; }
    setLine(b.speaker || "", b.text || "", b.narration);
    (b.exit || []).forEach(function (k) { var el = fig(k); if (el) el.classList.add("is-gone"); });
    (b.enter || []).forEach(function (k) { var el = fig(k); if (el) el.classList.remove("is-away"); });
    if (b.note) barNote.textContent = b.note;
  }

  /* ── ② 私聊开场 ──────────────────────────────────── */
  function startTalk() {
    phase = "talk";
    continueBtn.hidden = true;
    playerTurn.hidden = false;
    /* 旁白区保留上一拍的收束句（她走出阴影那句），**不再拿引导语去覆盖**，
       否则同一句话会在旁白区和输入框上方各出现一次。
       引导语只放在输入框上方（#player-prompt），与 Day2 夜走廊一致。 */
    if (!lineEl.textContent.trim()) setLine("", "该问了。", true);
    if (playerPrompt) playerPrompt.textContent = D.prompt || "";
    if (barNote && D.talkNote) barNote.textContent = D.talkNote;
    unlockInput();
    leaveBtn.hidden = false;
    renderDrawer();
    try { sayInput.focus(); } catch (e) { /* 无焦点环境忽略 */ }
  }

  continueBtn.addEventListener("click", function () {
    if (phase === "beats") { nextBeat(); return; }
    if (phase === "concede") { nextConcede(); return; }
  });

  /* ── ③ 对话提交（回合制：她先开口 → 他回应）── */
  function normalize(s) {
    return (s || "").toLowerCase().replace(/[\s.,!?，。！？、；：""''《》（）()\-—…·]/g, "");
  }
  function hit(list, text) {
    var n = normalize(text);
    if (!n) return null;
    for (var i = 0; i < list.length; i++) {
      if (n.indexOf(normalize(list[i])) >= 0) return list[i];
    }
    return null;
  }
  function matchTopic(text) {
    var list = D.topics || [];
    for (var i = 0; i < list.length; i++) {
      if (hit(list[i].keys || [], text)) return list[i];
    }
    return null;
  }

  function resolveTurn(text) {
    hasTalked = true;
    /* 核心之问：不数够几句，问到就成立（用户拍板：无阈值） */
    if (hit(D.core || [], text)) { concedeStart(); return; }
    var topic = matchTopic(text);
    if (!topic) {
      var defs = (D.deflections && D.deflections.length) ? D.deflections : ["……夫人，夜深了。"];
      setLine("医生", defs[deflIdx % defs.length]);
      deflIdx++;
      barNote.textContent = "（他把话绕开了，没有接。）";
      return;
    }
    if (talked.has(topic.id)) { setLine("医生", D.repeat || "这个您刚问过了。"); return; }
    talked.add(topic.id);
    setLine("医生", topic.reply || "……");
    barNote.textContent = topic.cue || "";
    renderDrawer();
  }

  sayForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (phase !== "talk" || busy) return;
    var text = sayInput.value.trim();
    if (!text) return;
    sayInput.value = "";
    busy = true;
    lockInput();
    setLine("我", text);          // 先亮她自己
    window.setTimeout(function () {
      resolveTurn(text);
      busy = false;
      if (phase === "talk") { unlockInput(); try { sayInput.focus(); } catch (err) { /* 忽略 */ } }
    }, 620);
  });

  /* ── 承诺三拍（脚本固定内核 · 必达）── */
  function concedeStart() {
    phase = "concede";
    promised = true;
    /* 第③条的「证词」= 他自己这句话。写进 found 随链带走：
       抽屉里 relation 那条当场翻牌，Day4 也照 found 判齐备。 */
    found.add("t-doctor");
    concedeIdx = -1;
    playerTurn.hidden = true;
    continueBtn.hidden = false;
    barNote.textContent = (D.concede && D.concede.cue) || "";
    nextConcede();
    renderDrawer();
    renderNotes();
    flashDrawer();
    showNote("他说出来了。");
  }

  function nextConcede() {
    concedeIdx++;
    var lines = (D.concede && D.concede.lines) || [];
    var line = lines[concedeIdx];
    if (!line) { finishScene(); return; }
    setLine((D.concede && D.concede.speaker) || "医生", line);
    if (concedeIdx >= lines.length - 1) {
      barNote.textContent = (D.exit && D.exit.hint) || "";
    }
  }

  function finishScene() {
    phase = "done";
    continueBtn.hidden = true;
    leaveBtn.hidden = false;
    playerTurn.hidden = true;
    var msg = (D.exit && D.exit.note) || "下一幕尚未制作。";
    barNote.textContent = (D.exit && D.exit.hint) || msg;
    showNote(msg);
    if (situationEl) situationEl.textContent = "夜已经深了。园子里只剩一盏灯。";
  }

  /* ── 回房去（Day 4 未制作 → 本地提示，不跳白页）── */
  leaveBtn.addEventListener("click", function () {
    if (!hasTalked && phase === "talk") {
      barNote.textContent = "别急着走——他还在灯下。问一句，也许今晚就过去了。";
      return;
    }
    var msg = (D.exit && D.exit.note) || "下一幕尚未制作。";
    if (D.exit && D.exit.to) {
      var out = { found: Array.from(found), testimony: st.testimony || "none", from: "day3-doctor" };
      var url = UV ? UV.toUrl(D.exit.to, out) : D.exit.to;
      if (window.parent !== window) {
        window.parent.postMessage({ type: "uv-goto", scene: "day4", query: "?" + (url.split("?")[1] || "") }, "*");
        return;
      }
      window.location.href = url;
      return;
    }
    showNote(msg);
    barNote.textContent = msg;
  });

  /* ── 返回花园（带状态回去，别让刚收的信丢了）── */
  var backBtn = document.querySelector("#back-button");
  backBtn.addEventListener("click", function (e) {
    e.preventDefault();
    var out = { found: Array.from(found), testimony: st.testimony || "none", from: "day3-doctor" };
    var url = UV ? UV.toUrl("./garden.html", out) : "./garden.html";
    if (window.parent !== window) {
      window.parent.postMessage({ type: "uv-goto", scene: "day3-garden", query: "?" + (url.split("?")[1] || "") }, "*");
      return;
    }
    window.location.href = url;
  });

  /* ── 证据本抽屉（默认折起成竖排页签）──
     状态判据不在这里写第二份：shared/uv-book.js 的 drawerState() 已经按
     「物证 + 证词」算好（缺哪一样就报哪一样），本幕不传 stateFor。 */
  function renderDrawer() {
    if (railSubEl) {
      railSubEl.textContent = (promised ? "今夜已说出口 · " : "今夜要问的 · ") + "他的中立";
    }
    if (window.UVBook) { window.UVBook.render(drawerList, found); return; }
    drawerList.innerHTML = "";
  }

  drawerTab.addEventListener("click", function () {
    var collapsed = drawer.classList.toggle("is-collapsed");
    drawerTab.setAttribute("aria-expanded", String(!collapsed));
  });

  var flashTimer = 0;
  function flashDrawer() {
    drawer.classList.remove("is-collapsed");
    drawerTab.setAttribute("aria-expanded", "true");
    drawer.classList.remove("is-flashing");
    void drawer.offsetWidth;
    drawer.classList.add("is-flashing");
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(function () { drawer.classList.remove("is-flashing"); }, 2100);
  }

  /* ── 文书卡（支持 doc.pages 多页与 doc.seal 落款印）── */
  function docMarkup(doc) {
    if (doc && doc.pages && doc.pages.length) {
      var wrapAll = document.createElement("div");
      wrapAll.className = "doc-pages";
      doc.pages.forEach(function (pg) {
        var page = docMarkup({
          title: pg.title, meta: pg.meta, body: pg.body, sign: pg.sign,
          mood: pg.mood, kind: pg.kind, seal: pg.seal
        });
        page.classList.add("doc-page");
        wrapAll.appendChild(page);
      });
      return wrapAll;
    }

    var wrap = document.createElement("div");
    wrap.className = "doc" + (doc.torn ? " is-torn" : "");
    var tear = document.createElement("div");
    tear.className = "doc-tear";
    var sheet = document.createElement("div");
    sheet.className = "doc-sheet" + (doc.mood ? " is-" + doc.mood : "");

    var title = document.createElement("p");
    title.className = "doc-title";
    title.textContent = doc.title || "";
    sheet.appendChild(title);
    if (doc.meta) {
      var meta = document.createElement("p");
      meta.className = "doc-meta";
      meta.textContent = doc.meta;
      sheet.appendChild(meta);
    }
    var body = document.createElement("div");
    body.className = "doc-body";
    (doc.body || []).forEach(function (p, i) {
      var el = document.createElement("p");
      if (i === 0 && doc.kind === "letter") el.className = "is-salute";
      el.appendChild(document.createTextNode(p.text || ""));
      if (p.mark) {
        var em = document.createElement("em");
        em.className = "mark-circled";
        em.textContent = p.mark;
        el.appendChild(em);
      }
      if (p.after) el.appendChild(document.createTextNode(p.after));
      body.appendChild(el);
    });
    sheet.appendChild(body);
    if (doc.sign) {
      var sign = document.createElement("p");
      sign.className = "doc-sign";
      sign.textContent = doc.sign;
      sheet.appendChild(sign);
    }
    /* 落款印由数据给：罗切斯特那封信是 R；医生那封没有印，他是手签的。 */
    if (doc.seal || doc.kind === "marriage" || doc.kind === "contract") {
      var seal = document.createElement("div");
      seal.className = "wax-seal";
      seal.textContent = doc.seal || "R";
      sheet.appendChild(seal);
      /* 有印的这页才需要为印章留出底部空白（见本幕 CSS 的 .doc-pages 条款） */
      wrap.classList.add("has-seal");
    }
    tear.appendChild(sheet);
    wrap.appendChild(tear);
    return wrap;
  }

  function creditState() {
    var c = D.credit || {};
    return promised
      ? (c.full || { s: "已说出口", note: "", ok: true })
      : (c.none || { s: "还差他自己承认", note: "", ok: false });
  }

  /* ── 全屏详情：三个固定取证方向（shared/uv-book.js 渲染）──
     本幕补两块自己的：可信度块 + 她的疑问，只挂在第③条下。 */
  var notesActive = null;

  function notesCard(doc, item) {
    var box = document.createElement("div");
    box.className = "lead";
    var name = document.createElement("p");
    name.className = "lead-name";
    name.textContent = item ? item.name : "";
    box.appendChild(name);
    var src = (item && item.source) || "";
    if (src) {
      var f = document.createElement("p");
      f.className = "lead-found";
      f.textContent = "得自 · " + src;
      box.appendChild(f);
    }
    if (doc) box.appendChild(docMarkup(doc));
    return box;
  }

  function renderNotes() {
    if (!window.UVBook) return;
    window.UVBook.renderNotes(
      { index: notesIndexEl, detail: notesDetailEl, footCount: footCountEl, footCredit: footCreditEl },
      found,
      {
        variant: "full",     // 信箱里那两封信要各占一张纸摊开（DOCS.relation.full.pages）
        activeId: notesActive,
        docMarkup: notesCard,
        decorate: function (cat, detailEl) {
          if (cat.id !== "relation") return;
          var cr = creditState();
          var credit = document.createElement("div");
          credit.className = "credit" + (cr.ok ? " is-ok" : "");
          credit.innerHTML =
            '<p class="credit-label">可信度</p>' +
            '<p class="credit-state">' + cr.s + "</p>" +
            '<p class="credit-note">' + cr.note + "</p>";
          detailEl.appendChild(credit);
          if (D.evidence && D.evidence.question) {
            var doubt = document.createElement("div");
            doubt.className = "doubt";
            doubt.innerHTML = '<p class="doubt-label">她的疑问</p><p class="doubt-text">「' + D.evidence.question + "」</p>";
            detailEl.appendChild(doubt);
          }
        },
        onSelect: function (catId) { notesActive = catId; renderNotes(); }
      }
    );
  }
  function openNotes() { renderNotes(); notesPanel.hidden = false; notesOpen = true; notesClose.focus(); }
  function closeNotes() { notesPanel.hidden = true; notesOpen = false; detailLink.focus(); }
  detailLink.addEventListener("click", function () { notesOpen ? closeNotes() : openNotes(); });
  notesClose.addEventListener("click", closeNotes);

  /* ── 键盘 ── */
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Tab") {
      ev.preventDefault();
      notesOpen ? closeNotes() : openNotes();
      return;
    }
    if (ev.key === "Escape" && notesOpen) { closeNotes(); return; }
  });

  /* ── 给自动化测试留的只读窗口（不影响玩法）── */
  window.__DUV = {
    state: function () {
      return {
        phase: phase,
        beat: beatIdx,
        promised: promised,
        talked: Array.from(talked),
        found: Array.from(found),
        incoming: Array.from(st.found || []),
        from: st.from || "",
        drawerCollapsed: drawer.classList.contains("is-collapsed"),
        notesOpen: notesOpen,
        rochesterIn: !(rochFig && rochFig.classList.contains("is-gone")),
        berthaIn: !(berthaFig && berthaFig.classList.contains("is-away"))
      };
    }
  };

  /* ── 启动 ── */
  renderDrawer();
  renderNotes();
  nextBeat();
})();
