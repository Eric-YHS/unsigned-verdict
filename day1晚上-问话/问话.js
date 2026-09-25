/* Day 1 · 夜 · 走廊问话 —— 交互引擎
 * 无框架、IIFE。数据在 问话-script.js，UVState 在 ../shared/uv-state.js。
 *
 * 流程（与早上的会诊同一套骨架）：
 *  ① 旁白落在对话框里 → 点「继续」
 *  ② 老仆人先开口 → 出现操作区：输入 + 「说出」
 *  ③ 玩家输入一句话：Scope Gate 判定"是否和钱相关"。命中论点 → 仆人回应 + 说服力 +1；
 *     越界 → 回避。说服力达阈值 → 仆人站「愿意帮」（必说"为嫁妆"）。
 *  - 立场**不在界面上显形**（没有"中立/动摇"标签）：只由上面的确定性逻辑决定，
 *    玩家从她的神色（topic.cue）里自己猜。
 *  - LLM 通道（resolveTurn 里）对状态只读，未接 prompt 时回退脚本台词。
 */
(function () {
  "use strict";

  var D = window.Q_DATA || {};
  var UV = window.UVState || null;

  var stage = document.querySelector("#q-stage");
  var speakerEl = document.querySelector("#speaker");
  var lineEl = document.querySelector("#dialogue-text");
  var playerTurn = document.querySelector("#player-turn");
  var sayForm = document.querySelector("#say-form");
  var sayInput = document.querySelector("#say-input");
  var saySend = document.querySelector("#say-send");
  var continueBtn = document.querySelector("#continue-button");
  var leaveBtn = document.querySelector("#leave-button");
  var barNote = document.querySelector("#bar-note");
  var noteEl = document.querySelector("#scene-note");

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

  // ── 跨场景状态（读 URL；总装版里读 URL fragment #?v=1&found=...）──
  var hashQuery = window.location.hash.match(/^#\?(.*)$/);
  var qs = location.search || (hashQuery ? "?" + hashQuery[1] : "");
  var st = UV ? UV.decode(qs) : { found: [], testimony: "none", from: "" };
  var found = new Set(st.found || []);

  // ── 本幕状态 ──
  var phase = "narration";       // narration | talk
  var argued = new Set();        // 已提出的论点 id
  var stance = "neutral";        // neutral | shaken | willing（只在内部，不上界面）
  var testimony = "none";        // none | full | lost
  /* 从 URL 带进来的账本优先：她昨夜已经作过证（found 里有 t-marriage），
     或者 testimony 单值键本来就是 full —— 一开场就该按……
     「物证 ✓ · 证词 ✓」显示，不能又变回「缺仆人证词」（2026-09-25 与全局判据对齐）。 */
  if (st && st.testimony && st.testimony !== "none") testimony = st.testimony;
  else if (found.has("t-marriage")) testimony = "full";
  var ended = false;             // 终局已定
  var busy = false;              // 玩家→仆人 回合切换中
  var deflIdx = 0;
  var notesOpen = false;
  var hasTalked = false;     // 是否已和老仆人说过话（离开走廊前置条件）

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
      for (var k = 0; k < t.keys.length; k++) {
        if (n.indexOf(normalize(t.keys[k])) >= 0) return t;
      }
    }
    return null;
  }

  function setLine(speaker, text, narration) {
    speakerEl.textContent = speaker || "";
    lineEl.textContent = text || "";
    lineEl.classList.toggle("is-narration", !!narration);
    stage.setAttribute(
      "data-speaker",
      speaker === "老仆人" ? "servant" : speaker === "我" ? "bertha" : "none"
    );
  }

  function lockInput() {
    sayInput.disabled = true;
    saySend.disabled = true;
  }
  function unlockInput() {
    sayInput.disabled = false;
    saySend.disabled = false;
  }
  function showLeave() { leaveBtn.hidden = false; }

  // ── ① 旁白 → ② 开口（都发生在底部对话框里）──
  function startNarration() {
    var intro = D.intro || {};
    setLine(intro.speaker || "旁白", intro.text || "", true);
    continueBtn.hidden = false;
    playerTurn.hidden = true;
  }
  function startTalk() {
    phase = "talk";
    continueBtn.hidden = true;
    setLine(D.opening ? D.opening.speaker : "老仆人", D.opening ? D.opening.line : "");
    playerTurn.hidden = false;
    unlockInput();
    showLeave();
    try { sayInput.focus(); } catch (e) { /* 忽略：无焦点环境 */ }
  }
  continueBtn.addEventListener("click", function () {
    if (phase === "talk") return;
    startTalk();
  });

  // ── ③ 对话提交（回合制：玩家先开口 → 仆人回应）──
  // resolveTurn()：LLM 钩子所在。角色 prompt 暂未写 → 走脚本兜底台词；
  // 将来接上 LLM 后，只替换"仆人怎么说"，立场判定逻辑不变。
  function resolveTurn(text) {
    hasTalked = true;
    leaveBtn.classList.remove("is-locked");
    var topic = matchTopic(text);
    if (!topic) {
      var defs = D.deflections && D.deflections.length ? D.deflections : ["……夫人，这我不便多说。"];
      var def = defs[deflIdx % defs.length];
      deflIdx++;
      setLine("老仆人", def);
      barNote.textContent = "（她把话绕开了，没有接。）";
      return;
    }
    if (argued.has(topic.id)) {
      setLine("老仆人", D.repeat || "这点您说过了，夫人。");
      return;
    }
    argued.add(topic.id);
    setLine("老仆人", topic.reply || "……");
    if (stance === "neutral") stance = "shaken";
    barNote.textContent = topic.cue || "";
    renderDrawer();
    if (argued.size >= (D.threshold || 3)) concede();
  }

  sayForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (phase !== "talk" || ended || busy) return;
    var text = sayInput.value.trim();
    if (!text) return;
    sayInput.value = "";
    busy = true;
    lockInput();
    setLine("我", text); // 镜头切到她自己，先亮她
    window.setTimeout(function () {
      resolveTurn(text);
      busy = false;
      if (!ended) { unlockInput(); try { sayInput.focus(); } catch (err) {} }
    }, 620);
  });

  // ── 说服力达标 → 愿意帮（固定内核：为嫁妆）──
  // 方案A：concede 同时把 t-marriage 塞进 found 随链携带——
  // testimony 是单值键，Day2 夜再拿证词会覆盖它；t-marriage 才是「婚约这条」的账本。
  function concede() {
    ended = true;
    stance = "willing";
    testimony = D.concede ? D.concede.testimony : "full";
    if (D.concede && D.concede.foundItem) found.add(D.concede.foundItem);
    setLine(D.concede ? D.concede.speaker : "老仆人", D.concede ? D.concede.line : "");
    lockInput();
    showLeave();
    barNote.textContent = "（她说出来了——为嫁妆。）";
    renderDrawer();
    renderNotes();
    flashDrawer();
    showNote("她说出来了。");
  }

  // ── 离开走廊 → Day 2（必须先和老仆人说上话）──
  /* 跳转前先探一下目标在不在。
     预览面板这类「单文件伺服」的宿主会把 ../day2 consultation/consult.html 解析到根外，
     直接跳就是一个 404 白页（用户看到的是"跳转不了"）。
     够不着就不跳，留在原地说明该去哪儿接着玩。file:// 下 fetch 被 CORS 拦，探不了，直接跳。 */
  function leaveUrls(out) {
    var targets = [];
    if (D.exit && D.exit.to) targets.push(D.exit.to);
    targets.push("./day2-consult.html");        // 万一产物被并到同一目录
    return targets.map(function (t) {
      return UV
        ? UV.toUrl(t, out)
        : t + "?v=1&found=" + encodeURIComponent(out.found.join(",")) +
          "&testimony=" + encodeURIComponent(out.testimony) + "&from=questioning";
    });
  }
  function tryGo(urls) {
    if (!/^https?:/.test(location.protocol)) { window.location.href = urls[0]; return; }
    var i = 0;
    (function next() {
      if (i >= urls.length) {
        var msg = "这里打不开下一幕：预览是单文件伺服，够不到别处的页面。" +
          "请在项目文件夹里双击打开「day1晚上-问话/问话.html」。";
        barNote.textContent = msg;
        showNote("下一幕在项目文件夹里：day2 consultation/consult.html");
        return;
      }
      var u = urls[i++];
      fetch(u, { method: "HEAD" }).then(function (r) {
        if (r.ok) window.location.href = u;
        else next();
      }).catch(next);
    })();
  }

  leaveBtn.addEventListener("click", function () {
    if (!hasTalked) {
      barNote.textContent = "别急着走——她还在廊下。再问她几句，也许就肯说了。";
      return;
    }
    var out = { found: Array.from(found), testimony: testimony, from: "questioning" };
    var urls = leaveUrls(out);

    /* 总装版里（本页被塞在外壳的 iframe 中）：不跳 URL，把状态交给外壳切幕。
       外壳拿到 query 后用一个新 iframe 载 Day 2，并把 query 放在 iframe 的 name 上，
       Day 2 那边读 window.name 就能拿到昨夜的成果。 */
    if (window.parent !== window) {
      var qs = (urls[0].split("?")[1] || "");
      window.parent.postMessage({ type: "uv-goto", scene: "day2", query: "?" + qs }, "*");
      return;
    }
    tryGo(urls);
  });

  // ── 返回书房 ──
  // 以前是静态 <a href="../day 1书房/study.html">：不带任何状态，
  // 书房那边又从不读 URL，于是一返回就把昨夜收的东西全清空了。
  var backBtn = document.querySelector("#back-button");
  if (backBtn) {
    backBtn.addEventListener("click", function (e) {
      e.preventDefault();
      var out = { found: Array.from(found), testimony: testimony, from: "questioning" };
      var url = UV ? UV.toUrl("../day 1书房/study.html", out) : "../day 1书房/study.html";
      if (UV && UV.go) UV.go(url, { message: "书房那一幕不在这份预览里，先留在这儿。" });
      else window.location.href = url;
    });
  }

  // ── 证据本抽屉（默认折起成竖排页签，不挡人物）──
  function leadOnHand(lead) { return found.has(lead.id); }
  // 状态三分：没找到 → 还没有；物证在手、还缺仆人一句 → 物证 ✓ · 缺仆人证词；
  // 拿到了她的旁证/证词 → 物证 ✓ · 证词 ✓（与 Day 3 证据本的口径一致）
  //
  // 翻牌有两条路，互不冲突：
  //   ① 正式作证（concede）：testimony=full，两条一起翻。
  //   ② 逐条坐实：她在某个话题里开口承认了这条凭据（lead.byTopics 命中 argued），
  //      只有那一条翻。例：她说「写在信里了」→ 只翻「父亲的信」，婚约不动。
  function leadState(lead) {
    if (!leadOnHand(lead)) return { cls: "", text: "还没有" };
    if (testimony === "full") return { cls: "is-settled", text: "物证 ✓ · 证词 ✓" };
    if (lead.byTopics && lead.byTopics.some(function (t) { return argued.has(t); })) {
      return { cls: "is-settled", text: "物证 ✓ · 证词 ✓" };
    }
    return { cls: "is-pending", text: "物证 ✓ · 缺仆人证词" };
  }
  /* 四条主线各自的抽屉状态：本线的 leads（婚约/信）用翻牌三分，
     其余两条（笔记/日记）还没到手，显示「还没有找到」。 */
  function drawerState(id) {
    var lead = (D.evidence && D.evidence.leads || []).filter(function (l) { return l.id === id; })[0];
    if (lead) return leadState(lead);
    if (!found.has(id)) return { cls: "", text: "还没有找到" };
    return { cls: "is-found", text: "已收进证据 ✓" };
  }
  function renderDrawer() {
    var ev = D.evidence;
    if (!ev) return;
    // 昨夜还是"要坐实的"，她说出真话那一刻，标题和条目一起翻成"已证实"
    if (railSubEl) {
      var motive = String(ev.title || "").split(/\s*[·・]\s*/)[0];
      railSubEl.textContent = (testimony === "full" ? "今夜已证实 · " : "今夜要坐实的 · ") + motive;
    }
    if (window.UVBook) { window.UVBook.render(drawerList, found, drawerState); return; }
    /* 兜底：共享模块缺失时只列本线 leads（不应发生） */
    drawerList.innerHTML = "";
    ev.leads.forEach(function (lead, idx) {
      var s = leadState(lead);
      var li = document.createElement("li");
      if (s.cls) li.className = s.cls;
      var slot = document.createElement("span");
      slot.className = "drawer-slot";
      slot.textContent = String(idx + 1).padStart(2, "0");
      var name = document.createElement("span");
      name.className = "drawer-name";
      name.textContent = lead.name;
      var state = document.createElement("span");
      state.className = "drawer-state";
      state.textContent = s.text;
      li.append(slot, name, state);
      drawerList.appendChild(li);
    });
  }
  drawerTab.addEventListener("click", function () {
    var collapsed = drawer.classList.toggle("is-collapsed");
    drawerTab.setAttribute("aria-expanded", String(!collapsed));
  });
  // 折起时也要看得见"有东西进来了"：页签自己闪一下（书房同法，只是那里闪的是纸面）
  var flashTimer = 0;
  function flashDrawer() {
    drawer.classList.remove("is-flashing");
    void drawer.offsetWidth;
    drawer.classList.add("is-flashing");
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(function () { drawer.classList.remove("is-flashing"); }, 2100);
  }

  // ── 全屏笔记面板 ──
  // 文书卡与书房同一套结构：.doc > .doc-tear > .doc-sheet（撕口靠 clip-path + 纤维高光）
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
  function leadCard(lead) {
    var box = document.createElement("div");
    var lc = leadState(lead).cls;               // "" | is-pending | is-settled
    box.className = "lead" + (lc === "is-pending" ? " pending" : lc === "is-settled" ? " settled" : "");
    var name = document.createElement("p");
    name.className = "lead-name";
    name.textContent = lead.name;
    box.appendChild(name);
    if (lead.found) {
      var f = document.createElement("p");
      f.className = "lead-found";
      f.textContent = "得自 · " + lead.found;
      box.appendChild(f);
    }
    if (lead.doc) box.appendChild(docMarkup(lead.doc));
    return box;
  }
  function presentCount() {
    var ev = D.evidence;
    if (!ev) return 0;
    return ev.leads.filter(leadOnHand).length;
  }
  // 已坐实的件数（逐条坐实时也要跟着涨，不能只有 concede 才动）
  function settledCount() {
    var ev = D.evidence;
    if (!ev) return 0;
    return ev.leads.filter(function (l) {
      return leadOnHand(l) && leadState(l).cls === "is-settled";
    }).length;
  }
  function creditState() {
    if (testimony === "full") {
      return { s: "已核实 · 可交医生", note: "婚约与那封信，今夜有了旁证。", ok: true };
    }
    if (testimony === "lost") {
      return { s: "此人靠不住 · 这一条断了", note: "他倒向 Rochester，什么都不会认。", ok: false };
    }
    return { s: "待证实 · 暂不可信", note: "还缺一个肯开口的人。", ok: false };
  }
  /* 全屏详情：三个固定取证方向（结婚动机 / 母亲疯癫的真相 / Rochester与医生的关系），
     由 shared/uv-book.js 渲染；本幕只补自己的可信度块与「她的疑问」（挂在结婚动机下）。 */
  var notesActive = null;

  function leadById(id) {
    return (D.evidence && D.evidence.leads || []).filter(function (l) { return l.id === id; })[0];
  }
  function notesCard(doc, item) {
    var lead = leadById(item ? item.id : "");
    var box = document.createElement("div");
    var lc = lead ? leadState(lead).cls : "";
    box.className = "lead" + (lc === "is-pending" ? " pending" : lc === "is-settled" ? " settled" : "");
    var name = document.createElement("p");
    name.className = "lead-name";
    name.textContent = item ? item.name : (lead ? lead.name : "");
    box.appendChild(name);
    var src = (lead && lead.found) || (item && item.source) || "";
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
        variant: "brief",
        activeId: notesActive,
        docMarkup: notesCard,
        // 逐条坐实的凭据（她在某个话题里单独认了它）也算"可信"
        credited: (function () {
          var s = new Set();
          (D.evidence && D.evidence.leads || []).forEach(function (l) {
            if (leadOnHand(l) && leadState(l).cls === "is-settled") s.add(l.id);
          });
          return s;
        })(),
        decorate: function (cat, detailEl) {
          if (cat.id !== "motive") return;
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

  // ── 键盘 ──
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Tab") {
      ev.preventDefault();
      notesOpen ? closeNotes() : openNotes();
      return;
    }
    if (ev.key === "Escape" && notesOpen) { closeNotes(); return; }
  });

  // ── 给自动化测试留的只读窗口（不影响玩法）──
  window.__QUV = {
    state: function () {
      return {
        phase: phase,
        stance: stance,
        testimony: testimony,
        argued: Array.from(argued),
        ended: ended,
        found: Array.from(found),
      };
    },
  };

  // ── 启动 ──
  renderDrawer();
  renderNotes();
  startNarration();
})();
