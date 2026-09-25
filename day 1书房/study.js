/* Day 1 · 夜 · 书房 —— 交互引擎
 * 无框架、IIFE、脚本兜底（study-script.js 的数据 + 本文件的逻辑）。
 *
 * 两层机制：
 *   物证（婚约 / 父亲的信）→ 点热点直接弹证据卡 → 「收下」进笔记 + 抽屉打勾
 *   观察（书架 / 壁柜 / 窗）→ 只读，底部栏出文本 + 独白，不出现「收下」按钮、不进证据本
 * 两件物证齐了 → 出口。没有前置道具，没有惊动风险。
 */
(function () {
  "use strict";

  const stage = document.querySelector("#study-stage");
  const targetEl = document.querySelector("#target");
  const gainEl = document.querySelector("#gain");
  const observeEl = document.querySelector("#observe");
  const monologueEl = document.querySelector("#monologue");
  const barNoteEl = document.querySelector("#bar-note");
  const resetButton = document.querySelector("#reset-button");
  const exitButton = document.querySelector("#exit-button");
  const noteEl = document.querySelector("#scene-note");

  const drawer = document.querySelector("#drawer");
  const drawerTab = document.querySelector("#drawer-tab");
  const drawerList = document.querySelector("#drawer-list");

  const detailLink = document.querySelector("#detail-link");
  const notesPanel = document.querySelector("#notes-panel");
  const notesClose = document.querySelector("#notes-close");
  const notesIndexEl = document.querySelector("#notes-index");
  const notesDetailEl = document.querySelector("#notes-detail");
  const footCountEl = document.querySelector("#foot-count");
  const footCreditEl = document.querySelector("#foot-credit");

  /* 物证卡模态层：点击物证热点直接弹出 */
  const docModal = document.querySelector("#doc-modal");
  const docModalBackdrop = document.querySelector("#doc-modal-backdrop");
  const docModalStage = document.querySelector("#doc-modal-stage");
  const docModalLabel = document.querySelector("#doc-modal-label");
  const docModalClose = document.querySelector("#doc-modal-close");
  const docModalBack = document.querySelector("#doc-modal-back");
  const docModalCollect = document.querySelector("#doc-modal-collect");

  const hotspots = window.STUDY_HOTSPOTS || [];
  const targets = window.STUDY_TARGETS || [];
  const evidence = window.STUDY_EVIDENCE || [];
  const credit = window.STUDY_CREDIT || { state: "", note: "" };
  const opening = window.STUDY_OPENING || {};
  const exitConf = window.STUDY_EXIT || {};

  /* 跨幕状态：入站先合并。返回书房不该把已收的证据清空——
     本幕以前从不读 URL，每次都从空 Set 起，这就是"状态全丢"的根因。 */
  const UV = window.UVState;
  const hashQuery = window.location.hash.match(/^#\?(.*)$/);
  const qs = location.search || (hashQuery ? "?" + hashQuery[1] : "");
  const st = UV ? UV.decode(qs) : { found: [], testimony: "none", from: "" };
  let incoming = st.testimony || "none";

  const found = new Set(st.found || []);   // 已收进证据本的物证 id（含前几幕带来的）
  const visited = new Set();    // 已看过的热点（含只给观察文本的）

  function outgoingFound() { return Array.from(found); }
  let active = null;            // 当前热点
  let activeEvidence = null;    // 当前热点指向的物证 id
  let notesOpen = false;
  let noteTimer;
  let flashTimer;

  /* ── 提示条 ─────────────────────────────────────── */
  function showNote(message) {
    noteEl.textContent = message;
    noteEl.classList.add("is-visible");
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => noteEl.classList.remove("is-visible"), 3200);
  }

  /* ── 场景热点 ───────────────────────────────────── */
  hotspots.forEach((spot, i) => {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "hotspot";
    el.style.setProperty("--x", spot.x);
    el.style.setProperty("--y", spot.y);
    el.dataset.id = spot.id;
    el.title = spot.label + (i < 9 ? "（快捷键 " + (i + 1) + "）" : "");
    el.innerHTML = '<i aria-hidden="true"></i><b></b>';
    el.querySelector("b").textContent = spot.label;
    el.addEventListener("click", () => select(spot));
    stage.appendChild(el);
  });

  function hotspotEl(id) {
    return stage.querySelector('.hotspot[data-id="' + id + '"]');
  }

  function select(spot) {
    active = spot.id;
    activeEvidence = spot.evidence || null;
    stage.querySelectorAll(".hotspot").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.id === spot.id);
    });
    targetEl.textContent = spot.label;
    gainEl.textContent = spot.gain || "";
    observeEl.textContent = spot.observe;
    monologueEl.textContent = spot.monologue ? "「" + spot.monologue + "」" : "";

    // 观察热点（无 evidence）只读：它们只是她看见、拿不走的东西，不弹「收下」按钮。
    // 物证走模态层收下，底部「收下」按钮已移除（HTML 中不再存在）。
    resetButton.hidden = false;
    if (activeEvidence) {
      barNoteEl.textContent = found.has(activeEvidence) ? "这条已经收进证据本了。" : "";
    } else {
      const el = hotspotEl(spot.id);
      if (el) el.classList.add("is-seen");
      barNoteEl.textContent = visited.has(spot.id)
        ? "看过了。它没有进证据本——它替不了那些纸说话。"
        : "（观察 · 不计入证据）";
    }
    visited.add(spot.id);

    // 物证热点：直接弹出证据卡
    if (activeEvidence) openDoc(spot);
  }

  function resetBar() {
    active = null;
    activeEvidence = null;
    stage.querySelectorAll(".hotspot").forEach((el) => el.classList.remove("is-active"));
    targetEl.textContent = opening.target || "";
    gainEl.textContent = "";
    observeEl.textContent = opening.observe || "";
    monologueEl.textContent = opening.monologue ? "「" + opening.monologue + "」" : "";
    barNoteEl.textContent = opening.hint || "";
    resetButton.hidden = true;
  }

  /* ── 返回书架 ───────────────────────────────────── */
  resetButton.addEventListener("click", resetBar);

  /* 返回会诊：带状态回去，并先探路（探不到就原地提示，不丢 404 白页） */
  const backButton = document.querySelector("#back-button");
  if (backButton) {
    backButton.addEventListener("click", (event) => {
      event.preventDefault();
      const out = { found: outgoingFound(), testimony: incoming, from: "study" };
      const url = UV ? UV.toUrl("../consultation/consult.html", out) : "../consultation/consult.html";
      if (UV && UV.go) UV.go(url, { message: "会诊页不在这份预览里，先留在这儿。" });
      else window.location.href = url;
    });
  }

  /* 离开书房 → 直接进走廊问话（走契约 v1，一律 toUrl + 探路） */
  exitButton.addEventListener("click", () => {
    const out = { found: outgoingFound(), testimony: incoming, from: "study" };
    const url = UV ? UV.toUrl("../day1晚上-问话/问话.html", out) : "../day1晚上-问话/问话.html";
    if (UV && UV.go) UV.go(url, { message: "走廊问话那一幕还没搭好，先留在这儿。" });
    else window.location.href = url;
  });

  /* 物证名统一取 shared/uv-book.js 的四条主线（改名字只改那一处） */
  function itemName(id) {
    if (window.UVBook) {
      const it = window.UVBook.items.find((i) => i.id === id);
      if (it) return it.name;
    }
    const t = targets.find((x) => x.id === id);
    return t ? t.name : id;
  }

  /* ── 物证卡模态层 ───────────────────────────────── */
  function openDoc(spot) {
    const evId = spot.evidence;
    if (!evId) return;
    const item = evidence.find((e) => e.leads.some((l) => l.id === evId));
    const lead = item && item.leads.find((l) => l.id === evId);
    // 文书正文统一从 shared/uv-book.js 取（书房摊开的是中文原文版 full）
    const doc = window.UVBook ? window.UVBook.doc(evId, "full") : (lead && lead.doc);
    if (!doc) return;
    docModalStage.innerHTML = "";
    docModalStage.appendChild(docMarkup(doc));
    docModalLabel.textContent = ((lead && lead.name) || itemName(evId)) + " · 得自 " + spot.label;
    const done = found.has(evId);
    docModalCollect.hidden = done;
    docModalBack.textContent = done ? "合上" : "放回原处";
    docModal.hidden = false;
    docModal.classList.add("is-open");
    (done ? docModalBack : docModalCollect).focus();
  }

  function closeDoc() {
    docModal.classList.remove("is-open");
    docModal.hidden = true;
    if (active) {
      const el = hotspotEl(active);
      if (el) el.focus();
    }
  }

  docModalCollect.addEventListener("click", () => {
    if (!activeEvidence || !active) return;
    if (found.has(activeEvidence)) { closeDoc(); return; }
    found.add(activeEvidence);
    visited.add(active);
    const el = hotspotEl(active);
    if (el) el.classList.add("is-done");
    barNoteEl.textContent = "收进证据了。";
    renderDrawer();
    renderNotes();
    flashDrawer();
    maybeExit();
    closeDoc();
    showNote("收进证据了。");
  });
  docModalBack.addEventListener("click", closeDoc);
  docModalClose.addEventListener("click", closeDoc);
  docModalBackdrop.addEventListener("click", closeDoc);

  function maybeExit() {
    const all = targets.every((t) => found.has(t.id));
    exitButton.hidden = !all;
    if (all) barNoteEl.textContent = exitConf.hint || "";
  }

  /* ── 证据本抽屉（四条物证主线 · 与问话/阁楼/走廊/会诊同一套 shared/uv-book.js）── */
  function renderDrawer() {
    if (window.UVBook) { window.UVBook.render(drawerList, found); return; }
    // 兜底（共享模块缺失时）：只列本幕能拿到的物证
    drawerList.innerHTML = "";
    targets.forEach((t) => {
      const li = document.createElement("li");
      const done = found.has(t.id);
      li.className = done ? "is-found" : "";
      const slot = document.createElement("span");
      slot.className = "drawer-slot";
      slot.textContent = t.slot;
      const name = document.createElement("span");
      name.className = "drawer-name";
      name.textContent = t.name;
      const state = document.createElement("span");
      state.className = "drawer-state";
      state.textContent = done ? "已收进证据 ✓ · 待证实" : "还没有找到";
      li.append(slot, name, state);
      drawerList.appendChild(li);
    });
  }

  function flashDrawer() {
    drawer.classList.remove("is-collapsed");
    drawerTab.setAttribute("aria-expanded", "true");
    drawer.classList.remove("is-flashing");
    void drawer.offsetWidth;
    drawer.classList.add("is-flashing");
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => drawer.classList.remove("is-flashing"), 2100);
  }

  drawerTab.addEventListener("click", () => {
    const collapsed = drawer.classList.toggle("is-collapsed");
    drawerTab.setAttribute("aria-expanded", String(!collapsed));
  });

  /* ── 全屏笔记面板 ───────────────────────────────── */
  function totalLeads() {
    return evidence.reduce((n, item) => n + item.leads.length, 0);
  }

  function docMarkup(doc) {
    const wrap = document.createElement("div");
    wrap.className = "doc" + (doc.torn ? " is-torn" : "");
    const tear = document.createElement("div");
    tear.className = "doc-tear";
    const sheet = document.createElement("div");
    sheet.className = "doc-sheet";

    const title = document.createElement("p");
    title.className = "doc-title";
    title.textContent = doc.title || "";
    sheet.appendChild(title);

    if (doc.meta) {
      const meta = document.createElement("p");
      meta.className = "doc-meta";
      meta.textContent = doc.meta;
      sheet.appendChild(meta);
    }

    const body = document.createElement("div");
    body.className = "doc-body";
    (doc.body || []).forEach((para, i) => {
      const p = document.createElement("p");
      if (i === 0 && doc.kind === "letter") p.className = "is-salute";
      p.append(document.createTextNode(para.text || ""));
      if (para.mark) {
        const em = document.createElement("em");
        em.className = "mark-circled";
        em.textContent = para.mark;
        p.appendChild(em);
      }
      if (para.after) p.append(document.createTextNode(para.after));
      body.appendChild(p);
    });
    sheet.appendChild(body);

    if (doc.sign) {
      const sign = document.createElement("p");
      sign.className = "doc-sign";
      sign.textContent = doc.sign;
      sheet.appendChild(sign);
    }

    /* 婚约落款处的火漆印：男方的印，是字母 R（全游戏同一枚，
       与 Day3 夜花园信箱里那些信的落款一致）。 */
    if (doc.kind === "contract") {
      const seal = document.createElement("div");
      seal.className = "wax-seal";
      seal.textContent = "R";
      sheet.appendChild(seal);
    }

    tear.appendChild(sheet);
    wrap.appendChild(tear);
    return wrap;
  }

  function leadMarkup(lead) {
    const box = document.createElement("div");
    box.className = "lead";
    const name = document.createElement("p");
    name.className = "lead-name";
    name.textContent = lead.name;
    box.appendChild(name);
    if (lead.found) {
      const f = document.createElement("p");
      f.className = "lead-found";
      f.textContent = "得自 · " + lead.found;
      box.appendChild(f);
    }
    if (lead.doc) box.appendChild(docMarkup(lead.doc));
    return box;
  }

  function creditMarkup() {
    const box = document.createElement("div");
    box.className = "credit";
    const label = document.createElement("p");
    label.className = "credit-label";
    label.textContent = "可信度";
    const state = document.createElement("p");
    state.className = "credit-state";
    state.textContent = credit.state;
    const note = document.createElement("p");
    note.className = "credit-note";
    note.textContent = credit.note;
    box.append(label, state, note);
    return box;
  }

  /* 全屏详情：固定三个取证方向（结婚动机 / 母亲疯癫的真相 / Rochester与医生的关系），
     未解锁的整行显示「待解锁」。索引与详情都由 shared/uv-book.js 渲染，
     本幕只补两块自己的东西：可信度块与「她的疑问」。 */
  let notesActive = null;

  const CATEGORY_DOUBT = {
    motive: "后面撕掉了。为什么非得是我——那半张上写着。",
    maternal: "她是怎么死的，我从来只听过一个版本——他讲的那个。"
  };

  function renderNotes() {
    if (!window.UVBook) return;
    window.UVBook.renderNotes(
      { index: notesIndexEl, detail: notesDetailEl, footCount: footCountEl, footCredit: footCreditEl },
      found,
      {
        variant: "full",
        activeId: notesActive,
        docMarkup: function (doc, item) {
          return leadMarkup({
            name: item ? item.name : "",
            found: item ? item.source : "",
            doc: doc
          });
        },
        decorate: function (cat, detailEl) {
          detailEl.appendChild(creditMarkup());
          const q = CATEGORY_DOUBT[cat.id];
          if (!q) return;
          const doubt = document.createElement("div");
          doubt.className = "doubt";
          const label = document.createElement("p");
          label.className = "doubt-label";
          label.textContent = "她的疑问";
          const text = document.createElement("p");
          text.className = "doubt-text";
          text.textContent = "「" + q + "」";
          doubt.append(label, text);
          detailEl.appendChild(doubt);
        },
        onSelect: function (catId) {
          notesActive = catId;
          renderNotes();
        }
      }
    );
  }

  function openNotes() {
    renderNotes();
    notesPanel.hidden = false;
    notesOpen = true;
    notesClose.focus();
  }

  function closeNotes() {
    notesPanel.hidden = true;
    notesOpen = false;
    detailLink.focus();
  }

  detailLink.addEventListener("click", () => (notesOpen ? closeNotes() : openNotes()));
  notesClose.addEventListener("click", closeNotes);

  /* ── 键盘 ───────────────────────────────────────── */
  document.addEventListener("keydown", (event) => {
    if (!docModal.hidden) {
      if (event.key === "Escape") closeDoc();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      notesOpen ? closeNotes() : openNotes();
      return;
    }
    if (event.key === "Escape" && notesOpen) {
      closeNotes();
      return;
    }
    if (notesOpen) return;
    const n = Number(event.key);
    if (n >= 1 && n <= hotspots.length) {
      select(hotspots[n - 1]);
      hotspotEl(hotspots[n - 1].id).focus();
    }
  });

  /* ── 启动 ───────────────────────────────────────── */
  renderDrawer();
  resetBar();
  maybeExit();
})();
