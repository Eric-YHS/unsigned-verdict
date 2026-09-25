/* Day 2 · 白天 · 客厅会诊 —— 交互引擎
 * 无框架、IIFE。数据在 consult-script.js，UVState 在 ../shared/uv-state.js。
 *
 * 流程（与 Day 1 会诊 / 走廊问话同一套骨架）：
 *  ① 旁白落在对话框里 → 点「继续」
 *  ② 医生开场（设计文档指定台词）→ 出现操作区：输入 + 「说出」/「保持沉默」
 *  ③ 玩家每说一句：命中论点 → 加分；医生按"他当前的态度"挑一句回应。
 *     说得够多 且 证据可信 → 态度从 insane 升到 wavering / believes。
 *
 * 关键约束（改代码前先读）：
 *  - **医生的判断绝不上界面**。stance 只用来挑台词（称呼 / 口吻 / 提问对象），
 *    没有任何进度条、没有"怀疑/动摇"标签。玩家只能从他的措辞漂移里自己感觉。
 *  - 没有证词，说得再多也推不动：可信 = 手上有物证 且 仆人昨夜松了口。
 *  - 不做「选证据 × 选对谁说」的对抗式呈示，也不做证据面板；证据只以
 *    「点场景里的东西 → 全屏摊开一张文书卡」的方式呈现（同 Day 1 夜书房）。
 *  - 收下医生笔记后，Bertha 的念头走底部对话框（内心独白），不写在医生的纸上。
 *  - LLM 通道在 resolveTurn()：角色 prompt 未接时走脚本兜底台词，立场判定逻辑不变。
 */
(function () {
  "use strict";

  var D = window.D2_DATA || {};
  var UV = window.UVState || null;

  var stage = document.querySelector("#d2-stage");
  var speakerEl = document.querySelector("#speaker");
  var lineEl = document.querySelector("#dialogue-text");
  var playerTurn = document.querySelector("#player-turn");
  var playerPrompt = document.querySelector("#player-prompt");
  var sayForm = document.querySelector("#say-form");
  var sayInput = document.querySelector("#say-input");
  var saySend = document.querySelector("#say-send");
  var silenceBtn = document.querySelector("#silence-button");
  var continueBtn = document.querySelector("#continue-button");
  var endBtn = document.querySelector("#end-button");
  var barNote = document.querySelector("#bar-note");
  var noteEl = document.querySelector("#scene-note");

  var hotspot = document.querySelector("#hotspot");
  var notesPanel = document.querySelector("#notes-panel");
  var notesClose = document.querySelector("#notes-close");
  var notesEyebrow = document.querySelector("#notes-eyebrow");
  var notesTitle = document.querySelector("#notes-title");
  var notesDetailEl = document.querySelector("#notes-detail");

  // 全屏证据本详情（三个固定取证方向；与"摊开的医生笔记"那块面板分开用）
  var bookPanel = document.querySelector("#book-panel");
  var bookClose = document.querySelector("#book-close");
  var bookIndexEl = document.querySelector("#book-index");
  var bookDetailEl = document.querySelector("#book-detail");
  var bookFootCount = document.querySelector("#book-foot-count");
  var bookFootCredit = document.querySelector("#book-foot-credit");
  var detailLink = document.querySelector("#detail-link");
  var drawerEl = document.querySelector("#drawer");
  var drawerTab = document.querySelector("#drawer-tab");
  var drawerList = document.querySelector("#drawer-list");

  // ── 跨幕状态：昨夜的成果 ──
  // 正常从 URL 参数读；总装版里本页被塞在 iframe 中，URL 是 Blob URL（没有查询串），
  // 此时外壳会把同一串参数放在 fragment（#?v=1&found=...）上，所以退一步读 location.hash。
  var hashQuery = window.location.hash.match(/^#\?(.*)$/);
  var qs = location.search || (hashQuery ? "?" + hashQuery[1] : "");
  var st = UV ? UV.decode(qs) : { found: [], testimony: "none", from: "" };
  var found = new Set(st.found || []);
  var testimony = st.testimony || "none";

  // ── 本幕状态 ──
  var phase = "intro";            // intro | talk | wrap | ended
  var stance = "insane";          // insane | wavering | believes —— 只在内部，不上界面
  var argued = new Set();
  var score = 0;
  var noteTaken = false;
  var counterIdx = 0;
  var confessed = false;
  var hasSpoken = false;
  var busy = false;
  var deflIdx = 0;
  var notesOpen = false;
  var silentCount = 0;
  var pendingCounter = "";
  var pendingCue = "";

  function showNote(msg) {
    noteEl.textContent = msg;
    noteEl.classList.add("is-visible");
    window.clearTimeout(showNote._t);
    showNote._t = window.setTimeout(function () { noteEl.classList.remove("is-visible"); }, 3200);
  }

  function normalize(s) {
    return (s || "")
      .toLowerCase()
      .replace(/[\s.,!?，。！？、；：""''《》（）()\-—…·]/g, "");
  }

  function matchTopic(text) {
    var n = normalize(text);
    if (!n) return null;
    var list = D.topics || [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (t.needsNote && !noteTaken) continue;   // 还没读到笔记，谈不了"病史来源"
      for (var k = 0; k < t.keys.length; k++) {
        if (n.indexOf(normalize(t.keys[k])) >= 0) return t;
      }
    }
    return null;
  }

  function speakerKey(speaker) {
    if (speaker === "医生") return "doctor";
    if (speaker === "Rochester") return "rochester";
    if (speaker === "我" || speaker === "内心") return "bertha";
    if (speaker === "仆人") return "servant";
    return "none";
  }

  function setLine(speaker, text, narration) {
    speakerEl.textContent = speaker || "";
    lineEl.textContent = text || "";
    lineEl.classList.toggle("is-narration", !!narration);
    stage.setAttribute("data-speaker", speakerKey(speaker));
  }

  function lockInput() { sayInput.disabled = true; saySend.disabled = true; silenceBtn.disabled = true; }
  function unlockInput() { sayInput.disabled = false; saySend.disabled = false; silenceBtn.disabled = false; }

  // ── 可信度：物证 + 证词，缺一不可 ──
  function hasObject() { return found.has("marriage") || found.has("letter"); }
  function credible() { return hasObject() && testimony === "full"; }

  function updateStance() {
    if (!credible()) return;                       // 没有证词，永远推不动
    var penalty = testimony === "lost" ? (D.lostPenalty || 1) : 0;
    var needWaver = (D.threshold ? D.threshold.waver : 2) + penalty;
    var needBelieve = (D.threshold ? D.threshold.believe : 4) + penalty;
    if (score >= needBelieve) stance = "believes";
    else if (score >= needWaver) stance = "wavering";
  }

  // ── ① 旁白 → ② 医生开场 ──
  function startIntro() {
    setLine(D.intro ? D.intro.speaker : "旁白", D.intro ? D.intro.text : "", true);
    continueBtn.hidden = false;
    playerTurn.hidden = true;
  }
  function startTalk() {
    phase = "talk";
    continueBtn.hidden = true;
    setLine(D.opening ? D.opening.speaker : "医生", D.opening ? D.opening.line : "");
    playerTurn.hidden = false;
    unlockInput();
    try { sayInput.focus(); } catch (e) { /* 无焦点环境忽略 */ }
  }
  continueBtn.addEventListener("click", function () {
    if (phase === "intro") { startTalk(); return; }
    if (phase === "reply") {                       // 医生说完 → 让 Rochester 插一句
      if (pendingCounter) {
        setLine("Rochester", pendingCounter);
        barNote.textContent = pendingCue;
        pendingCounter = "";
        pendingCue = "";
        phase = "counter";
        continueBtn.hidden = false;
      } else {
        backToTalk();
      }
      return;
    }
    if (phase === "counter") { backToTalk(); return; }
    if (phase === "noteback") {                    // 独白之后，话头还给这场会诊
      backToTalk();
      setLine("医生", D.opening ? D.opening.line : "");
      return;
    }
    if (phase === "wrap") { finish(); return; }
  });

  // ── ③ 对话提交 ──
  function resolveTurn(text) {
    hasSpoken = true;
    var topic = matchTopic(text);

    if (!topic) {
      var defs = D.deflections && D.deflections.length ? D.deflections : ["……夫人，我们先回到方才那个问题。"];
      var def = defs[deflIdx % defs.length];
      deflIdx++;
      setLine("医生", def);
      barNote.textContent = "（他把话拨了回去。）";
      return;
    }
    if (argued.has(topic.id)) {
      setLine("医生", D.repeat || "这一点您方才说过了，夫人。");
      barNote.textContent = "";
      return;
    }

    argued.add(topic.id);
    score += 1;
    var before = stance;
    updateStance();

    var replies = topic.reply || {};
    var cues = topic.cue || {};
    setLine("医生", replies[stance] || replies.insane || "……");
    barNote.textContent = cues[stance] || "";

    // 他刚改口的那一次，Rochester 才会把自己那一段说出来
    if (stance !== before && stance === "wavering" && !confessed) {
      confessed = true;
      queueCounter(D.rochester ? D.rochester.confession : "", "（壁炉边那个人，第一次没看医生，看着的是地板。）");
    } else {
      var counters = (D.rochester && D.rochester.counters) || [];
      if (counters.length) {
        queueCounter(counters[counterIdx % counters.length], "");
        counterIdx++;
      }
    }
  }

  /* 医生说完先停一拍：等玩家点「继续」，Rochester 才插话。
     不能自动盖过去——医生那句话往往就是态度变化的证据，得让人读完。 */
  function queueCounter(text, cue) {
    pendingCounter = text || "";
    pendingCue = cue || "";
    phase = "reply";
    playerTurn.hidden = true;
    continueBtn.hidden = false;
  }

  function backToTalk() {
    phase = "talk";
    busy = false;
    playerTurn.hidden = false;
    continueBtn.hidden = true;
    unlockInput();
    try { sayInput.focus(); } catch (e) {}
  }

  sayForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (phase !== "talk" || busy) return;
    var text = sayInput.value.trim();
    if (!text) return;
    sayInput.value = "";
    busy = true;
    lockInput();
    setLine("我", text);
    window.setTimeout(function () {
      resolveTurn(text);
      if (phase === "talk") backToTalk();   // 没有 Rochester 插话时，直接把话头还给玩家
    }, 640);
  });

  // ── 沉默：在他眼里是症状，不是反抗 ──
  silenceBtn.addEventListener("click", function () {
    if (phase !== "talk" || busy) return;
    busy = true;
    lockInput();
    silentCount++;
    setLine("我", "（我没有开口。）", true);
    window.setTimeout(function () {
      setLine("医生", silentCount === 1
        ? "不愿意说话也没关系。我们有的是时间。"
        : "您今天比昨天更安静了。这也算一种症状，我记下来。");
      barNote.textContent = "（他在笔记上写了一行。）";
      busy = false;
      unlockInput();
    }, 640);
  });

  // ── 收场 ──
  function wrapUp() {
    phase = "wrap";
    playerTurn.hidden = true;
    setLine("医生", D.ending ? D.ending.line : "今天就到这里。");
    barNote.textContent = "";
    continueBtn.hidden = false;
    continueBtn.querySelector("span").textContent = "";
  }
  function finish() {
    phase = "ended";
    continueBtn.hidden = true;
    endBtn.hidden = false;
    setLine("内心", D.ending ? D.ending.thought : "", true);
  }
  endBtn.addEventListener("click", function () {
    var to = D.ending ? D.ending.to : "";
    var out = { found: Array.from(found), testimony: testimony, from: "day2-consultation" };
    if (to && UV) window.location.href = UV.toUrl(to, out);
    else showNote("阁楼那一幕尚未制作。");
  });
  document.querySelector("#wrap-button").addEventListener("click", function () {
    if (!hasSpoken) {
      barNote.textContent = "你还没开口。就这样结束今晨吗？";
      return;
    }
    wrapUp();
  });

  // ── 桌面上的可点之物：医生的手提包 ──
  hotspot.addEventListener("click", function () {
    openNotes();
    hotspot.classList.add("is-read");
  });

  // ── 文书卡（撕口纸 + 红笔圈 + 圈旁感叹号）──
  function docMarkup(doc) {
    var wrap = document.createElement("div");
    wrap.className = "doc" + (doc.torn ? " is-torn" : "");
    var tear = document.createElement("div");
    tear.className = "doc-tear";
    var sheet = document.createElement("div");
    sheet.className = "doc-sheet";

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
        if (p.bang) {
          var bang = document.createElement("i");
          bang.className = "mark-bang";
          bang.textContent = "!";
          em.appendChild(bang);
        }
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
    /* 婚约落款处的火漆印：男方的印，是字母 R（与书房/Day3 夜信件同一枚） */
    if (doc.kind === "marriage") {
      var seal = document.createElement("div");
      seal.className = "wax-seal";
      seal.textContent = "R";
      sheet.appendChild(seal);
    }
    tear.appendChild(sheet);
    wrap.appendChild(tear);
    return wrap;
  }

  // ── 证据本：抽屉 + 全屏详情（与其余各幕同一本账，走 shared/uv-book.js）──
  function renderDrawer() {
    if (!window.UVBook || !drawerList) return;
    window.UVBook.render(drawerList, found);
  }
  function flashDrawer() {
    if (!drawerEl) return;
    drawerEl.classList.remove("is-collapsed");
    if (drawerTab) drawerTab.setAttribute("aria-expanded", "true");
    drawerEl.classList.remove("is-flashing");
    void drawerEl.offsetWidth;
    drawerEl.classList.add("is-flashing");
    window.setTimeout(function () { drawerEl.classList.remove("is-flashing"); }, 2100);
  }

  var bookActive = null;
  function bookCard(doc, item) {
    var box = document.createElement("div");
    box.className = "lead";
    var name = document.createElement("p");
    name.className = "lead-name";
    name.textContent = item ? item.name : "";
    box.appendChild(name);
    var src = item ? item.source : "";
    if (src) {
      var f = document.createElement("p");
      f.className = "lead-found";
      f.textContent = "得自 · " + src;
      box.appendChild(f);
    }
    if (doc) box.appendChild(docMarkup(doc));
    return box;
  }
  function renderBook() {
    if (!window.UVBook) return;
    window.UVBook.renderNotes(
      { index: bookIndexEl, detail: bookDetailEl, footCount: bookFootCount, footCredit: bookFootCredit },
      found,
      {
        variant: "brief",
        activeId: bookActive,
        docMarkup: bookCard,
        onSelect: function (id) { bookActive = id; renderBook(); }
      }
    );
  }
  function openBook() { renderBook(); if (bookPanel) bookPanel.hidden = false; }
  function closeBook() { if (bookPanel) bookPanel.hidden = true; }
  if (detailLink) detailLink.addEventListener("click", openBook);
  if (bookClose) bookClose.addEventListener("click", closeBook);

  // 点桌面上的手提包：只摊开医生写的那张纸，外加「收下」
  function renderNoteNotes() {
    notesEyebrow.textContent = "客厅 · 他的手提包";
    notesTitle.textContent = "摊开的笔记";
    notesDetailEl.innerHTML = "";
    // 医生那张纸的正文也收在 shared/uv-book.js（DOCS.note.full），不再在本幕存副本
    var doc = window.UVBook ? window.UVBook.doc("note", "full") : (D.note ? D.note.doc : null);
    if (doc) notesDetailEl.appendChild(docMarkup(doc));

    if (!noteTaken) {
      var take = document.createElement("button");
      take.type = "button";
      take.className = "continue-button";
      take.style.marginTop = "18px";
      take.textContent = "收下这条线索";
      take.addEventListener("click", takeNote);
      notesDetailEl.appendChild(take);
    } else {
      var done = document.createElement("p");
      done.className = "detail-empty";
      done.textContent = "这张纸你已经读过了。";
      notesDetailEl.appendChild(done);
    }
  }

  // 收下 → 关卡片 → Bertha 的念头落进底部对话框（不写在医生的纸上）
  function takeNote() {
    noteTaken = true;
    found.add("note");
    renderDrawer();      // 抽屉要跟着翻——收下了就是收下了，不能还写着"还没有找到"
    flashDrawer();
    closeNotes();
    setLine("内心", D.note ? D.note.thought : "", true);
    barNote.textContent = "";
    playerTurn.hidden = true;
    continueBtn.hidden = false;
    phase = "noteback";
    showNote("收下了：医生的笔记摘要。");
  }

  function openNotes() {
    renderNoteNotes();
    notesPanel.hidden = false;
    notesOpen = true;
    try { notesClose.focus(); } catch (e) {}
  }
  function closeNotes() {
    notesPanel.hidden = true;
    notesOpen = false;
  }
  notesClose.addEventListener("click", function () {
    closeNotes();
    if (phase === "noteback") {                    // 合上笔记 → 话头还给这场会诊
      backToTalk();
      setLine("医生", D.opening ? D.opening.line : "");
    }
  });

  // ── 返回上一幕：带状态回去（found/testimony 原样带走），再探路防 404 ──
  var backBtn = document.querySelector("#back-button");
  backBtn.addEventListener("click", function (e) {
    if (window.parent !== window) {                // 总装版：交给外壳切回上一幕
      e.preventDefault();
      window.parent.postMessage({ type: "uv-goto", scene: "questioning", query: "" }, "*");
      return;
    }
    e.preventDefault();
    var out = { found: Array.from(found), testimony: testimony, from: "day2-consultation" };
    var to = backBtn.getAttribute("href") || "../day1晚上-问话/问话.html";
    var url = UV ? UV.toUrl(to, out) : to;
    if (UV && UV.go) UV.go(url, { message: "上一幕在项目文件夹里：day1晚上-问话/问话.html" });
    else window.location.href = url;
  });

  // ── 键盘 ──
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && notesOpen) closeNotes();
    if (ev.key === "Escape" && bookPanel && !bookPanel.hidden) closeBook();
  });

  // ── 给自动化测试留的只读窗口 ──
  window.__D2UV = {
    state: function () {
      return {
        phase: phase,
        stance: stance,
        score: score,
        argued: Array.from(argued),
        found: Array.from(found),
        testimony: testimony,
        noteTaken: noteTaken
      };
    }
  };

  // ── 启动 ──
  renderDrawer();   // 抽屉交给引擎驱动：收下东西就刷新，不再只渲染一次
  playerPrompt.textContent = hasObject()
    ? "他问得像一道题——答「我很好」是承认有病，答「我没疯」是症状。"
    : "你两手空空地坐在这里。说什么都只是疯话。";
  startIntro();
})();
