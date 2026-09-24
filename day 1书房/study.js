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

  const found = new Set();      // 已收进笔记的物证 id
  const visited = new Set();    // 已看过的热点（含只给观察文本的）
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

    // 观察热点（无 evidence）只读：它们只是伯莎看见、拿不走的东西，不弹「收下」按钮。
    // 物证走模态层收下，底部「收下」按钮已移除（HTML 中不再存在）。
    resetButton.hidden = false;
    if (activeEvidence) {
      barNoteEl.textContent = found.has(activeEvidence) ? "这条已经在笔记里了。" : "";
    } else {
      const el = hotspotEl(spot.id);
      if (el) el.classList.add("is-seen");
      barNoteEl.textContent = visited.has(spot.id)
        ? "看过了。它没有进笔记——它替不了那些纸说话。"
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

  /* 离开书房 → 直接进走廊问话（带状态参数，契约 v1） */
  exitButton.addEventListener("click", () => {
    const foundIds = targets.filter((t) => found.has(t.id)).map((t) => t.id);
    const qs =
      "v=1&found=" + encodeURIComponent(foundIds.join(",")) +
      "&testimony=none&from=study";
    window.location.href = "../day1晚上-问话/问话.html?" + qs;
  });

  /* ── 物证卡模态层 ───────────────────────────────── */
  function openDoc(spot) {
    const evId = spot.evidence;
    if (!evId) return;
    const item = evidence.find((e) => e.leads.some((l) => l.id === evId));
    const lead = item && item.leads.find((l) => l.id === evId);
    if (!lead || !lead.doc) return;
    docModalStage.innerHTML = "";
    docModalStage.appendChild(docMarkup(lead.doc));
    docModalLabel.textContent = lead.name + " · 得自 " + spot.label;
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
    barNoteEl.textContent = "收进笔记了。";
    renderDrawer();
    renderNotes();
    flashDrawer();
    maybeExit();
    closeDoc();
    showNote("收进笔记了。");
  });
  docModalBack.addEventListener("click", closeDoc);
  docModalClose.addEventListener("click", closeDoc);
  docModalBackdrop.addEventListener("click", closeDoc);

  function maybeExit() {
    const all = targets.every((t) => found.has(t.id));
    exitButton.hidden = !all;
    if (all) barNoteEl.textContent = exitConf.hint || "";
  }

  /* ── 证据本抽屉 ─────────────────────────────────── */
  function renderDrawer() {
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
      state.textContent = done ? "已收进笔记 ✓ · 待证实" : "还没有找到";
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

    // 婚约落款处的火漆印
    if (doc.kind === "contract") {
      const seal = document.createElement("div");
      seal.className = "wax-seal";
      seal.textContent = "罗";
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

  let currentEvidence = evidence.length ? evidence[0].id : null;

  function renderIndex() {
    notesIndexEl.innerHTML = "";
    evidence.forEach((item) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "index-item" + (item.id === currentEvidence ? " is-active" : "");
      btn.dataset.id = item.id;
      const slot = document.createElement("span");
      slot.className = "index-slot";
      slot.textContent = item.slot;
      const name = document.createElement("span");
      name.className = "index-name";
      name.textContent = item.title;
      const count = document.createElement("span");
      count.className = "index-count";
      count.textContent = item.leads.length
        ? item.leads.length + " 件凭据 · 待核实"
        : "还没有任何凭据";
      btn.append(slot, name, count);
      btn.addEventListener("click", () => {
        currentEvidence = item.id;
        renderNotes();
      });
      li.appendChild(btn);
      notesIndexEl.appendChild(li);
    });
  }

  function renderNotes() {
    renderIndex();
    notesDetailEl.innerHTML = "";
    const item = evidence.find((e) => e.id === currentEvidence);
    if (!item) return;

    const head = document.createElement("div");
    head.className = "detail-head";
    const slot = document.createElement("span");
    slot.className = "detail-slot";
    slot.textContent = item.slot;
    const title = document.createElement("h3");
    title.className = "detail-title";
    title.textContent = item.title;
    head.append(slot, title);
    notesDetailEl.appendChild(head);

    if (!item.leads.length) {
      const empty = document.createElement("p");
      empty.className = "detail-empty";
      empty.textContent = "还没有任何凭据。";
      notesDetailEl.appendChild(empty);
    } else {
      item.leads.forEach((lead) => notesDetailEl.appendChild(leadMarkup(lead)));
      notesDetailEl.appendChild(creditMarkup());
    }

    if (item.question) {
      const doubt = document.createElement("div");
      doubt.className = "doubt";
      const label = document.createElement("p");
      label.className = "doubt-label";
      label.textContent = "她的疑问";
      const text = document.createElement("p");
      text.className = "doubt-text";
      text.textContent = "「" + item.question + "」";
      doubt.append(label, text);
      notesDetailEl.appendChild(doubt);
    }

    footCountEl.textContent = "合计在册 · " + found.size + " 件凭据 / " + totalLeads() + " 件";
    footCreditEl.textContent = "可信 · 0 件";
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
