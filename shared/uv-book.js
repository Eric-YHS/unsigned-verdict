/* shared/uv-book.js —— 证据本「一本账」· 全游戏共用（2026-09-25 定稿）
 *
 * 三条铁律（用户拍板）：
 *   ① 抽屉只显示在册证据 —— 还没拿到的证据一条都不出现；一件都没有时只给一行提示。
 *   ② 详情面板固定三个取证方向，未解锁的整行显示「待解锁」且不展开任何证据内容。
 *   ③ 分类解锁 = 该分类下任一物证进入 found（数据驱动，不写死第几天）。
 *
 * 文书姓名规则：同一份文书内保持同一种语言。
 *   中文行文 → 女方「伯莎·梅森」/ 男方「爱德华·费尔法克斯·罗切斯特」
 *   英文行文 → 女方「Bertha Mason」/ 男方「Edward Fairfax Rochester」
 *   女主的旧译名已全局弃用，文书与界面里都不再出现。
 *
 * 用法（各幕引擎里）：
 *   UVBook.render(drawerList, found);                  // 抽屉：状态按「物证 + 证词」自动判
 *   UVBook.render(drawerList, found, stateFor);         // stateFor 覆盖翻牌（问话/走廊/密谈）
 *   UVBook.drawerState(id, found);                      // 单条状态（默认判据，见下）
 *   UVBook.renderNotes(els, found, { docMarkup: fn });  // 全屏详情：三分类 + 待解锁
 *   UVBook.doc("marriage", "brief");                    // 取文书数据（full / brief）
 */
(function () {
  "use strict";

  /* ── 五条物证主线 ───────────────────────────────── */
  var ITEMS = [
    { id: "marriage", slot: "01", name: "婚约副本",          source: "Day1 夜 · 书房写字台" },
    { id: "letter",   slot: "02", name: "他父亲的来信（残）", source: "Day1 夜 · 书房高书柜" },
    { id: "note",     slot: "03", name: "医生的笔记",        source: "Day2 上午 · 客厅手提包" },
    { id: "diary",    slot: "04", name: "母亲的日记",        source: "Day2 夜 · 阁楼纸堆" },
    /* Day3 夜 · 花园信箱：两人的来往信件（第③条证据的物证）
       —— 在此之前它不在任何一幕的 found 里，所以不会出现在抽屉里。 */
    { id: "relation", slot: "05", name: "Rochester与医生的往来信件", source: "Day3 夜 · 花园信箱" }
  ];

  /* ── 三个固定取证方向 ───────────────────────────── */
  /* 每条证据 = 物证 + 证词，缺一样就翻不了牌（Day4 判定同此口径）：
       motive / maternal 的证词是**仆人的口供**（问话幕写进 found 的 t-marriage / t-mother）；
       relation（第③条）没有仆人可问——它的证词就是**医生自己那句承认**
         （Day3 夜密谈里由他说出口，doctor.js 写进 found 的 t-doctor）。
     pendingText 不给就用默认的「物证 ✓ · 缺仆人证词」。 */
  var CATEGORIES = [
    { id: "motive",   slot: "01", title: "结婚动机",            tkey: "t-marriage", leads: ["marriage", "letter"] },
    { id: "maternal", slot: "02", title: "母亲疯癫的真相",       tkey: "t-mother",   leads: ["note", "diary"] },
    { id: "relation", slot: "03", title: "Rochester与医生的关系", tkey: "t-doctor",  leads: ["relation"],
      pendingText: "物证 ✓ · 缺医生证词" }
  ];

  /* ── 文书数据（收编自各幕 script，消除四份副本）───── */
  var DOCS = {
    /* 婚约 · 中文原文版（书房拾取时摊开的原件） */
    marriage: {
      full: {
        kind: "contract",
        title: "婚姻财产契约 · 副本",
        meta: "一八三九年八月 · 于牙买加西班牙镇",
        body: [
          { text: "立约人：伯莎·梅森（下称「女方」）与爱德华·费尔法克斯·罗切斯特（下称「男方」）。" },
          { text: "一、兹因上述婚姻行将缔结，女方名下之", mark: "嫁妆", after: "，计叁万英镑，应于成礼之日即行悉数交付与男方，由其本人收执、支配、处置，不加任何条件，亦不受任何限制。" },
          { text: "二、上述款项一经交付，即为男方之绝对财产；女方于婚姻存续期间不得主张、不得过问、不得另行处分。" },
          { text: "三、女方名下位于牙买加之产业及其收益，自成礼之日起，一并归男方管理。" }
        ],
        sign: "一八三九年八月 · 于牙买加西班牙镇"
      },
      /* 婚约 · 英文摘录版（问话 / 会诊 / 阁楼的笔记面板） */
      brief: {
        kind: "marriage",
        title: "婚约",
        meta: "一八三九年八月 · 于牙买加西班牙镇",
        body: [
          { text: "立约人 Edward Fairfax Rochester 与 Bertha Mason，" },
          { text: "结为夫妇；女方陪嫁之产业、现款及将来一切收益，" },
          { text: "概归男方名下处置。", mark: "嫁妆" }
        ],
        sign: "—— 代笔"
      }
    },

    /* 他父亲的来信 · 中文原文版（书房） */
    letter: {
      full: {
        kind: "letter",
        torn: true,
        title: "—— 家书 · 残页",
        meta: "寄往牙买加 · 未署日期",
        body: [
          { text: "吾儿：" },
          { text: "事已定下——你去牙买加，娶她。" },
          { text: "那边的事都已说妥，你不必再问。" },
          { text: "你只管去。" }
        ]
      },
      /* 他父亲的来信 · 摘录版（问话 / 会诊 / 阁楼） */
      brief: {
        kind: "letter",
        torn: true,
        title: "父亲的来信（下缘撕去）",
        body: [
          { text: "……吾儿：事已定下——你去牙买加，娶她。" },
          { text: "那边的事都已说妥，你不必再问。" },
          { text: "（下缘被人撕去，残句断在这里。）" }
        ],
        sign: "—— 父 字"
      }
    },

    /* 医生的笔记（会诊页手提包） */
    note: {
      full: {
        kind: "note",
        title: "观察笔记（摘要）",
        meta: "医生笔迹 · 到访第二日",
        body: [
          { text: "病例 · B. R." },
          { text: "主诉：间歇性混乱（家属代述）" },
          { text: "既往史：母系", mark: "遗传性疯癫", after: " —— 来源：E. R. 先生口述", bang: true },
          { text: "备注：患者自述清晰，与家属描述不符。待观察。" }
        ]
      }
    },

    /* 母亲的日记 · 三页原稿（阁楼） */
    diary: {
      full: {
        kind: "diary",
        pages: [
          {
            mood: "calm",
            title: "母亲的日记 · 第 1 页",
            meta: "字迹工整 · 墨色尚新",
            body: [
              { text: "今夜风平，船行到半路了。甲板上能看见满天星。" },
              { text: "他们请我去英国住些日子，换个水土。医生说，对我好处居多。" },
              { text: "等安顿了就接伯莎过来。木兰花的种子我包好了，搁在箱底。" }
            ],
            sign: "—— 母亲 手记"
          },
          {
            mood: "uneasy",
            title: "母亲的日记 · 第 2 页",
            meta: "字迹开始潦草 · 墨越用越省",
            body: [
              { text: "他们把我的窗钉上了。说是海边风大——可这里离海很远。" },
              { text: "我要纸笔，他们只肯给一点点。墨用完了，也不送新的来。" },
              { text: "伯莎的信，一封也没有到。是我的信出不去，还是她的信进不来？" }
            ]
          },
          {
            mood: "frantic",
            title: "母亲的日记 · 最后一页",
            meta: "字迹近乎狂乱 · 墨迹拖出纸外",
            body: [
              { text: "门从外面锁了！我知道你们在门外！我听见你们吃饭的声音！" },
              { text: "我没有疯。我只是吵了些，哭了些——", mark: "放我出去", after: "！把一个好好的女人关成这样，到底谁疯了！" },
              { text: "（再往后的字，斜得几乎认不出。有几页整个是黑的。）" }
            ]
          }
        ]
      },
      /* 母亲的日记 · 摘录版（走廊问话） */
      brief: {
        kind: "letter",
        torn: true,
        title: "母亲的日记（最后的几页）",
        meta: "字迹从工整到狂乱 · 墨迹拖出纸外",
        body: [
          { text: "（头一页还是温言软语：船、星星、箱底的木兰花种。）" },
          { text: "（中段开始问：为什么钉窗，为什么收纸笔，为什么信一封也收不到。）" },
          { text: "门从外面锁了！我没有疯——", mark: "放我出去", after: "！到底谁疯了！" },
          { text: "（再往后的字，斜得几乎认不出。有几页整个是黑的。）" }
        ]
      }
    },

    /* Rochester 与医生的来往信件 · 两封信各一张纸（Day3 夜 · 花园信箱）
     *
     * 为什么要写成「两封真正的信」而不是一张纸上的两段（2026-09-25 用户判「会有误解」）：
     *   旧版把两封信排在同一张纸上、用【其一】【其二】分段、共用一枚印，
     *   读起来像一份文书/一份索引，看不出是谁写给谁的，也看不出这是一来一往。
     *   现在每封各占一张纸，各自带「地点＋日期」的抬头、称呼、正文、落款与印章，
     *   落款的称呼就是证据本身：一封「你的旧友」，一封「你的朋友」。
     *
     * 语气（2026-09-25 用户定）：两人是**年少时的同学**，如今来往不过是日常寒暄——
     *   问天气、寄一瓶从前在宿舍偷喝的药酒。信面上没有一句可疑的话，
     *   可疑的只有夹在寒暄里的那几句「顺带一提」：
     *     他替他留着东厢那间房、他按月寄钱、这笔钱医生不肯记进册子、
     *     医生先声明「见着人之前不下结论」。
     *   所以红笔圈的是**寒暄底下的那点东西**——这正是第③条证据的分量所在：
     *   信本身不能定罪，能定罪的是「为什么有人要留着它」。
     *
     * ⚠️ 时间线（2026-09-25 用户指正）：这两封信写在**他还没见着人**的时候——
     *   医生当时没见过 Bertha，信里不能出现她的病情、不能有「她这几个月安静了些」这类话
     *   （旧版写过，已删）。他能写的只有：收信、寒暄、应下这趟，以及那点分寸。
     *   同理，第一封的落款「R」、第二封的手签，都是见面之前的东西。
     *
     * 版式：kind:"letter" → 首段用 .is-salute（称呼行）；
     *   mood → .doc-sheet.is-calm（一字一划，罗切斯特的手书）
     *         / .is-uneasy（斜、压得紧，医生的回报）
     *   seal → 落款处的火漆印（只有罗切斯特那封有；医生那封是手签）。 */
    relation: {
      full: {
        pages: [
          {
            kind: "letter",
            mood: "calm",
            meta: "Thornfield，一八三九年十月",
            body: [
              { text: "老同学：" },
              { text: "上月在伦敦听人提起你，才知道你还守着那间诊室。算算，我们", mark: "一别十年", after: "。随信寄一瓶你从前爱喝的药酒——宿舍里偷喝的那个方子，我托人照着配的。" },
              { text: "我这边没什么可说的：乡下住着，宅子大，人少，夜里静得能听见炉子里的煤响。你要肯来散几天，就住东厢——", mark: "你从前住过的那一间", after: "，一切照旧。" },
              { text: "顺带一句，舍下有个病人，想请人按月来看看。酬劳照行医的规矩办，", mark: "按月寄去", after: "——这个你别跟我推。" }
            ],
            sign: "—— 你的旧友  E. F. R.",
            seal: "R"
          },
          {
            kind: "letter",
            mood: "uneasy",
            meta: "伦敦，十月廿一日",
            body: [
              { text: "Edward：" },
              { text: "信和酒都收到了。酒我留着没舍得开——那味道一开，就得想起宿舍里被舍监追着跑的那晚。伦敦这几天雨下个不停，病人也少。" },
              { text: "你说的那趟，我去，住处照你安排。只是你按月寄的那个数，", mark: "我不记进册子", after: "——老同学之间的分寸，我懂。" },
              { text: "至于舍下那位病人，", mark: "见着人之前，我不下结论", after: "，也不写什么。这是行医的老规矩。" }
            ],
            sign: "—— 你的朋友"
          }
        ]
      },
      /* 摘录版（会诊 / 笔记面板）：只留被圈住的那几行 */
      brief: {
        kind: "letter",
        title: "两人的来信 · 摘录",
        meta: "一封是他的手书，一封是医生的回报",
        body: [
          { text: "「你要肯来散几天，就住东厢——", mark: "你从前住过的那一间", after: "，一切照旧。」" },
          { text: "「酬劳照行医的规矩办，", mark: "按月寄去", after: "——这个你别跟我推。」" },
          { text: "「只是你按月寄的那个数，", mark: "我不记进册子", after: "。」" },
          { text: "「至于舍下那位病人，", mark: "见着人之前，我不下结论", after: "。」" }
        ],
        sign: "—— 两封信，同一捆麻绳"
      }
    }
  };

  var BY_ID = {};
  ITEMS.forEach(function (it) { BY_ID[it.id] = it; });

  function toSet(foundIds) {
    return foundIds instanceof Set ? foundIds : new Set(foundIds || []);
  }

  /* 分类是否解锁：名下任一物证已到手 */
  function unlocked(cat, found) {
    return cat.leads.some(function (id) { return found.has(id); });
  }

  /* ── 在册证据，按收集顺序（foundIds 的插入顺序 = 玩家先点到谁谁在前）──
     跳过证词键等非物证 id；去重。放回原处不删记录，所以编号稳定。 */
  function orderedOnHand(foundIds) {
    var out = [];
    if (foundIds && typeof foundIds.forEach === "function") {
      var seen = {};
      foundIds.forEach(function (id) {
        var it = BY_ID[id];
        if (it && !seen[id]) { seen[id] = true; out.push(it); }
      });
    }
    return out;
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  /* ── 抽屉里每条证据的状态：全幕同一套判据 ────────────
     为什么需要这个默认实现：书房 / 阁楼 / 花园 / 两幕会诊这些幕没有自己的翻牌逻辑，
     以前一律回落到「已收进证据 ✓」——玩家看不出这条还**缺什么**（2026-09-25 用户指正）。
     现在默认就按「物证 + 证词」两件事算：
       物证到手、该取证方向的证词键也已在 found（仆人在问话幕认了 / 医生在密谈里认了）
         → 物证 ✓ · 证词 ✓（is-settled）
       只拿到物证 → 物证 ✓ · 缺仆人证词（第③条是「缺医生证词」，见 pendingText）
     没有 tkey 的分类 → 只报在册（is-found）。
     问话 / 走廊 / 密谈这些幕有自己的翻牌细节（逐条坐实 byTopics、说到哪一步），
     仍传 stateFor 覆盖本函数。 */
  function drawerState(id, foundIds) {
    var found = toSet(foundIds);
    if (!found.has(id)) return { cls: "", text: "还没有找到" };
    var cat = CATEGORIES.filter(function (c) { return c.leads.indexOf(id) >= 0; })[0];
    if (!cat || !cat.tkey) return { cls: "is-found", text: "已收进证据 ✓" };
    if (found.has(cat.tkey)) return { cls: "is-settled", text: "物证 ✓ · 证词 ✓" };
    return { cls: "is-pending", text: cat.pendingText || "物证 ✓ · 缺仆人证词" };
  }

  /* ── 抽屉：只渲染在册证据 ───────────────────────── */
  function render(listEl, foundIds, stateFor) {
    if (!listEl) return;
    var found = toSet(foundIds);
    listEl.innerHTML = "";

    var onHand = orderedOnHand(foundIds);

    if (!onHand.length) {
      var empty = document.createElement("li");
      empty.className = "drawer-empty";
      empty.textContent = "还没有任何证据";
      listEl.appendChild(empty);
      return;
    }

    onHand.forEach(function (item, i) {
      var s = stateFor ? stateFor(item.id, item) : null;
      if (!s) s = drawerState(item.id, foundIds);
      var li = document.createElement("li");
      if (s.cls) li.className = s.cls;
      var slot = document.createElement("span");
      slot.className = "drawer-slot";
      slot.textContent = pad2(i + 1);
      var name = document.createElement("span");
      name.className = "drawer-name";
      name.textContent = item.name;
      var state = document.createElement("span");
      state.className = "drawer-state";
      state.textContent = s.text;
      li.append(slot, name, state);
      listEl.appendChild(li);
    });
  }

  /* ── 全屏详情面板：三分类 + 待解锁 ───────────────── */
  /* els = { index, detail, footCount, footCredit }
     opts = { docMarkup(doc, item) -> Node,  // 各幕自己的文书卡渲染（沿用现有样式，不走样）
              variant: "full"|"brief",       // 取哪一版文书
              activeId,                      // 当前选中的分类
              onSelect(catId) }              // 点索引行的回调
     返回：{ activeId, unlocked: {catId: bool} } */
  function renderNotes(els, foundIds, opts) {
    opts = opts || {};
    var found = toSet(foundIds);
    var variant = opts.variant || "full";
    var docMarkup = opts.docMarkup || function () { return null; };

    var state = {};
    CATEGORIES.forEach(function (c) { state[c.id] = unlocked(c, found); });

    /* 默认选中第一个已解锁的分类；全都锁着就选第一个 */
    var active = opts.activeId;
    if (!active || !CATEGORIES.some(function (c) { return c.id === active; })) {
      var firstOpen = CATEGORIES.filter(function (c) { return state[c.id]; })[0];
      active = (firstOpen || CATEGORIES[0]).id;
    }

    /* 左栏：取证方向索引 */
    if (els && els.index) {
      els.index.innerHTML = "";
      CATEGORIES.forEach(function (cat) {
        var open = state[cat.id];
        var n = cat.leads.filter(function (id) { return found.has(id); }).length;
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "index-item" + (cat.id === active ? " is-active" : "") + (open ? "" : " is-locked");
        var slot = document.createElement("span");
        slot.className = "index-slot";
        slot.textContent = cat.slot;
        var name = document.createElement("span");
        name.className = "index-name";
        name.textContent = open ? cat.title : "待解锁";
        var count = document.createElement("span");
        count.className = "index-count";
        count.textContent = open ? n + " 件凭据" : "";
        btn.append(slot, name, count);
        if (opts.onSelect) {
          btn.addEventListener("click", function () { opts.onSelect(cat.id); });
        }
        els.index.appendChild(btn);
      });
    }

    /* 右栏：详情 */
    if (els && els.detail) {
      els.detail.innerHTML = "";
      var cat = CATEGORIES.filter(function (c) { return c.id === active; })[0];
      if (!state[cat.id]) {
        var locked = document.createElement("p");
        locked.className = "detail-empty";
        locked.textContent = "待解锁";
        els.detail.appendChild(locked);
      } else {
        var head = document.createElement("div");
        head.className = "detail-head";
        var hSlot = document.createElement("span");
        hSlot.className = "detail-slot";
        hSlot.textContent = cat.slot;
        var hTitle = document.createElement("h3");
        hTitle.className = "detail-title";
        hTitle.textContent = cat.title;
        head.append(hSlot, hTitle);
        els.detail.appendChild(head);

        orderedOnHand(foundIds).forEach(function (item) {
          if (cat.leads.indexOf(item.id) === -1) return;
          var id = item.id;
          var d = doc(id, variant);
          if (d && docMarkup) {
            var card = docMarkup(d, item);
            if (card) els.detail.appendChild(card);
          } else if (item) {
            var p = document.createElement("p");
            p.className = "lead-name";
            p.textContent = item.name + " · " + item.source;
            els.detail.appendChild(p);
          }
        });

        /* 各幕自己的补白（可信度块 / 她的疑问等）挂在详情末尾，不进共享层 */
        if (opts.decorate) opts.decorate(cat, els.detail, found);
      }
    }

    /* 页脚：只报在册数，不给分母（避免剧透总数） */
    var total = ITEMS.filter(function (it) { return found.has(it.id); }).length;
    if (els && els.footCount) els.footCount.textContent = "合计在册 · " + total + " 件凭据";

    /* 可信：① 该取证方向的证词键在 found（正式作证），
       ② 或这条物证被逐条坐实（opts.credited，仆人在某个话题里单独认了它）。
       不用会被跨夜覆盖的单值 testimony。 */
    var credited = opts.credited instanceof Set
      ? opts.credited
      : new Set(opts.credited || []);
    var cred = 0;
    CATEGORIES.forEach(function (c) {
      var hasKey = !!(c.tkey && found.has(c.tkey));
      c.leads.forEach(function (id) {
        if (!found.has(id)) return;
        if (hasKey || credited.has(id)) cred++;
      });
    });
    if (els && els.footCredit) els.footCredit.textContent = "可信 · " + cred + " 件";

    return { activeId: active, unlocked: state };
  }

  /* 这件物证"可信"吗：看它所属取证方向的证词键在不在 found 里。
     （结婚动机 → t-marriage；母亲疯癫的真相 → t-mother；第三条 → 尚未启用）
     不用 testimony 单值键——它跨夜会被后一夜的证词覆盖。 */
  function settled(id, foundIds) {
    var found = toSet(foundIds);
    var cat = CATEGORIES.filter(function (c) { return c.leads.indexOf(id) >= 0; })[0];
    if (!cat || !cat.tkey) return false;
    return found.has(cat.tkey);
  }

  /* 取文书数据：UVBook.doc("marriage", "brief") */
  function doc(id, variant) {
    var entry = DOCS[id];
    if (!entry) return null;
    return entry[variant] || entry.full || null;
  }

  window.UVBook = {
    items: ITEMS,
    categories: CATEGORIES,
    docs: DOCS,
    doc: doc,
    settled: settled,
    drawerState: drawerState,
    render: render,
    renderNotes: renderNotes
  };
})();
