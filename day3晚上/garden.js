/* Day 3 · 夜 · 花园（信箱调查）—— 交互引擎
 * 无框架、IIFE、脚本兜底（garden-data.js 的数据 + 本文件的逻辑）。
 * 引擎整份沿用 Day2 夜阁楼（day2晚上/attic.js），本幕只改五处：
 *  ① 跨幕状态：从 URL 读入前两夜/今晨的 found（marriage/letter/note/diary/t-*），
 *     收下信件后 **合并** 传出——契约 v1 + 方案A，与阁楼同款。
 *  ② 数据源换成 window.GARDEN_*（同一套字段，只是名字）。
 *  ③ 文书卡支持 doc.seal（落款火漆印由数据给：罗切斯特那封是 R，医生那封是手签）。
 *  ④ 返回按钮回 Day3 白天会诊（带状态）；出口指向同目录的 ./doctor.html。
 *  ⑤ 观察热点/开场/收束文案换成花园一夜的（在 garden-data.js 里）。
 *
 * 机制（与阁楼/书房一致）：
 *   物证（往来信件）→ 点热点弹证据卡 → 「收下」进笔记 + 抽屉打勾；已收下的
 *     热点 **仍可反复点开**（卡片此时只给「合上」，不重复记账）。
 *   观察（喷泉 / 园灯 / 门房窗 / 花圃）→ 只读，不进证据本。
 *   物证收齐 → 出口按钮亮起，带全部状态去 ./doctor.html（灯下那两个人）。
 */
(function () {
  "use strict";

  var UV = window.UVState || null;

  const stage = document.querySelector("#attic-stage");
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

  const hotspots = window.GARDEN_HOTSPOTS || [];
  const targets = window.GARDEN_TARGETS || [];
  const evidence = window.GARDEN_EVIDENCE || [];
  const credit = window.GARDEN_CREDIT || { state: "", note: "" };
  const opening = window.GARDEN_OPENING || {};
  const exitConf = window.GARDEN_EXIT || {};

  /* ── 跨幕状态：从 URL 读入前置物证（书房/问话/Day2白天一路带过来的）── */
  var hashQuery = window.location.hash.match(/^#\?(.*)$/);
  var qs = location.search || (hashQuery ? "?" + hashQuery[1] : "");
  /* 没有演示种子：URL 上有什么就是什么。单独打开本幕时是一本空账，
     这才是真实进度——要验收完整进度就从 Day 1 一路带参数过来。 */
  var st = UV ? UV.decode(qs) : { found: [], testimony: "none", from: "" };

  const found = new Set(st.found || []);   // 已收进证据本的物证 id（含带入的）
  const visited = new Set();               // 已看过的热点（含只给观察文本的）
  let active = null;
  let activeEvidence = null;
  let notesOpen = false;
  let noteTimer;
  let flashTimer;

  /* 带入的物证 + 本夜新收的，合并成出站清单（方案A：证词 t-* 也在 found 里） */
  function outgoingFound() {
    var ids = new Set(st.found || []);
    targets.forEach(function (t) { if (found.has(t.id)) ids.add(t.id); });
    return Array.from(ids);
  }

  /* ── 提示条 ─────────────────────────────────────── */
  function showNote(message) {
    noteEl.textContent = message;
    noteEl.classList.add("is-visible");
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => noteEl.classList.remove("is-visible"), 3200);
  }

  /* ── 场景热点 ───────────────────────────────────── */
  /* 幂等：构建器是先跑一遍页面、再把 DOM 序列化成产物的，
     所以产物里会残留一份「构建时执行出来的」静态热点（没有事件、也没人管）。
     加载时先清掉，否则标签重影（两遍文字叠着更亮）、读屏会读到两份。
     ⚠️ 阁楼（day2晚上/attic.js）也有同样的残留，待用户确认后再一并修。 */
  stage.querySelectorAll(".hotspot").forEach((el) => el.remove());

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

  /* 跳转前先探一下目标在不在（同走廊的处理）。
     预览面板这类「单文件伺服」的宿主会把 ../ 路径解析到根外，直接跳就是 404 白页。
     够不着就不跳，留在原地说明该去哪儿接着玩。file:// 下 fetch 被 CORS 拦，探不了，直接跳。 */
  function tryGo(url, fallbackMsg) {
    if (!/^https?:/.test(location.protocol)) { window.location.href = url; return; }
    fetch(url, { method: "HEAD" }).then(function (r) {
      if (r.ok) window.location.href = url;
      else showNote(fallbackMsg);
    }).catch(function () { showNote(fallbackMsg); });
  }

  /* ── 返回会诊（带状态回 Day3 白天，别让白天那本账掉了）────── */
  const backButton = document.querySelector("#back-button");
  backButton.addEventListener("click", (e) => {
    e.preventDefault();
    var out = { found: outgoingFound(), testimony: st.testimony || "none", from: "day3-garden" };
    var url = UV ? UV.toUrl("../day3 consultation/consult.html", out) : "../day3 consultation/consult.html";
    if (window.parent !== window) {
      window.parent.postMessage({ type: "uv-goto", scene: "day3-consultation", query: "?" + (url.split("?")[1] || "") }, "*");
      return;
    }
    tryGo(url, "预览面板够不到会诊页（单文件伺服，跨目录跳不过去）。请在项目文件夹里打开「day3 consultation/consult.html」继续。");
  });

  /* 离开花园 → 密谈与私聊（同一目录，带全部状态，契约 v1 + 方案A） */
  exitButton.addEventListener("click", () => {
    var out = { found: outgoingFound(), testimony: st.testimony || "none", from: "day3-garden" };
    var url = UV ? UV.toUrl(exitConf.to || "./doctor.html", out)
                 : (exitConf.to || "./doctor.html");
    if (window.parent !== window) {
      window.parent.postMessage({ type: "uv-goto", scene: "day3-doctor", query: "?" + (url.split("?")[1] || "") }, "*");
      return;
    }
    tryGo(url, "预览面板够不到这一幕（单文件伺服）。请在项目文件夹里打开「day3晚上/doctor.html」继续。");
  });

  /* ── 物证卡模态层 ───────────────────────────────── */
  /* 物证名统一取 shared/uv-book.js 的四条主线（改名字只改那一处） */
  function itemName(id) {
    if (window.UVBook) {
      const it = window.UVBook.items.find((i) => i.id === id);
      if (it) return it.name;
    }
    const t = targets.find((x) => x.id === id);
    return t ? t.name : id;
  }

  function openDoc(spot) {
    const evId = spot.evidence;
    if (!evId) return;
    const item = evidence.find((e) => e.leads.some((l) => l.id === evId));
    const lead = item && item.leads.find((l) => l.id === evId);
    // 文书正文统一取 shared/uv-book.js（阁楼摊开的是原稿 full）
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

  /* ── 证据本抽屉（四条主线 · shared/uv-book.js）───────
     只列在册证据；状态一律「已收进证据 ✓」，不再区分是本夜收的还是前几幕带来的。 */
  function renderDrawer() {
    if (window.UVBook) {
      window.UVBook.render(drawerList, found);
      return;
    }
    /* 兜底：共享模块缺失时只列本夜目标（不应发生） */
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

  /* 文书卡：支持多页（doc.pages）与单页（同书房那套结构）。
     mood → .doc-sheet.is-calm / .is-uneasy / .is-frantic（见 attic.css 字迹渐变）。 */
  function docMarkup(doc) {
    if (doc && doc.pages && doc.pages.length) {
      const wrapAll = document.createElement("div");
      wrapAll.className = "doc-pages";
      doc.pages.forEach((pg) => {
        const page = docMarkup({
          title: pg.title, meta: pg.meta, body: pg.body, sign: pg.sign, mood: pg.mood,
          kind: pg.kind, seal: pg.seal
        });
        page.classList.add("doc-page");
        if (pg.mood === "frantic") page.classList.add("is-frantic-page");
        wrapAll.appendChild(page);
      });
      return wrapAll;
    }

    const wrap = document.createElement("div");
    wrap.className = "doc" + (doc.torn ? " is-torn" : "");
    const tear = document.createElement("div");
    tear.className = "doc-tear";
    const sheet = document.createElement("div");
    sheet.className = "doc-sheet" + (doc.mood ? " is-" + doc.mood : "");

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

    /* 落款处的火漆印：由数据给（doc.seal）。
       婚约是男方的 R 印；花园信箱里罗切斯特那封信也是 R。
       医生那封没有印——他是手签的，这一点本身就是证据的一部分。 */
    if (doc.seal || doc.kind === "marriage" || doc.kind === "contract") {
      const seal = document.createElement("div");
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

  /* 全屏详情：三个固定取证方向（结婚动机 / 母亲疯癫的真相 / Rochester与医生的关系），
     由 shared/uv-book.js 渲染；未解锁的整行显示「待解锁」。
     本幕补两块自己的东西：可信度块与「她的疑问」。 */
  let notesActive = null;

  const CATEGORY_DOUBT = {
    motive: "婚约和信都在怀里。它们说的是钱——可钱要有人替她说出口，才算数。",
    maternal: "钉死的窗，从外上锁的门。把她写成最后一页样子的，是这间屋子。",
    relation: "他替他留着东厢那间房，按月寄钱，连那笔钱都不记进册子。这是他请来的医生，还是他的人？"
  };

  function renderNotes() {
    if (!window.UVBook) return;
    window.UVBook.renderNotes(
      { index: notesIndexEl, detail: notesDetailEl, footCount: footCountEl, footCredit: footCreditEl },
      found,
      {
        variant: "full",          // 母亲日记要看三页原稿（calm → uneasy → frantic）
        activeId: notesActive,
        docMarkup: function (doc, item) {
          return leadMarkup({ name: item ? item.name : "", found: item ? item.source : "", doc: doc });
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

  /* ── 给自动化测试留的只读窗口（不影响玩法）── */
  window.__GUV = {
    state: function () {
      return { found: Array.from(found), incoming: Array.from(st.found || []), from: st.from || "" };
    }
  };

  /* ── 启动 ───────────────────────────────────────── */
  renderDrawer();
  resetBar();
  maybeExit();
})();
