/* Day 4 · 白天 · 客厅会诊（鉴定日）—— 交互引擎
 * 无框架、IIFE。数据在 day4-script.js，URL 状态契约在 ../shared/uv-state.js，
 * 证据本在 ../shared/uv-book.js，大模型通道在 ./llm.js（可缺席）。
 *
 * 结构照 Day 2 的会诊引擎（day2 consultation/consult.js），只换三处口径：
 *
 *  ① **可信 = 该取证方向 物证 与 证词 都在 found 里**（uv-book.js 的 t-marriage / t-mother）。
 *     所以本幕没有"全局 testimony=full 就全解锁"这回事 —— 每条证据各算各的账。
 *  ② **医生立场由模型判断**（Narrative.judgeStance），脚本那套「齐备了几条 → 0/1/2 档」
 *     只是兜底。无论来源，立场都只用来择台词：界面上没有进度条、没有标签。
 *  ③ 仆人态度不再走 ?testimony=sympathy|neutral|loyal（那是设计稿发明的键），
 *     改由真实契约推导：found 里有 t-mother → 她开口了；testimony=lost → 她倒向 Rochester。
 *
 * 关键约束（改代码前先读）：
 *  - 医生的判断绝不上界面。stance 只影响他称呼谁、用什么口吻、问谁。
 *  - 不做「选证据 × 选对谁说」，不做证据呈示猜谜。证据本只让你知道手里有什么、还缺什么。
 *  - 场景里没有可点击之物：医生的笔记不是证据，不给交互（信息由第 1 拍旁白承担）。
 *  - 页面上不该出现任何本幕自造的样式钩子；样式全是共享那四份表。
 */
(function () {
  "use strict";

  var D = window.D4_DATA || {};
  var UV = window.UVState || null;
  var BOOK = window.UVBook || null;
  var NL = window.Narrative || null;

  /* ── DOM ────────────────────────────────────────────────────── */
  var stage = document.querySelector("#stage");
  var speakerEl = document.querySelector("#speaker");
  var lineEl = document.querySelector("#dialogue-text");
  var barNote = document.querySelector("#bar-note");
  var noteEl = document.querySelector("#scene-note");
  var continueBtn = document.querySelector("#continue-button");
  var endBtn = document.querySelector("#end-button");
  var playerTurn = document.querySelector("#player-turn");
  var promptEl = document.querySelector("#player-prompt");
  var sayForm = document.querySelector("#say-form");
  var sayInput = document.querySelector("#say-input");
  var saySend = document.querySelector("#say-send");
  var silenceBtn = document.querySelector("#silence-button");
  var wrapBtn = document.querySelector("#wrap-button");

  var drawerEl = document.querySelector("#drawer");
  var drawerTab = document.querySelector("#drawer-tab");
  var drawerList = document.querySelector("#drawer-list");
  var detailLink = document.querySelector("#detail-link");

  var bookPanel = document.querySelector("#book-panel");
  var bookClose = document.querySelector("#book-close");
  var bookIndexEl = document.querySelector("#book-index");
  var bookDetailEl = document.querySelector("#book-detail");
  var bookFootCount = document.querySelector("#book-foot-count");
  var bookFootCredit = document.querySelector("#book-foot-credit");

  /* ── 跨幕状态：昨夜到今晨的成果 ──
     正常从 URL 参数读；总装版里本页被塞在 iframe 中（Blob URL 没有查询串），
     外壳会把同一串参数放在 fragment（#?v=1&found=...）上，所以退一步读 location.hash。 */
  var hashQuery = window.location.hash.match(/^#\?(.*)$/);
  var qs = window.location.search || (hashQuery ? "?" + hashQuery[1] : "");
  var st = UV ? UV.decode(qs) : { found: [], testimony: "none", from: "" };
  var found = new Set(st.found || []);
  var testimony = st.testimony || "none";

  /* ── 本幕状态 ── */
  var phase = "spine";        // spine | talk | reply | counter | ended
  var ip = 0;                 // spine 上的指针
  var head = [];
  var tail = [];
  var spine = [];
  var argued = new Set();
  var deflIdx = 0;
  var counterIdx = 0;
  var silentCount = 0;
  var hasSpoken = false;
  var confessed = false;
  var busy = false;
  var bookOpen = false;
  var pendingCounter = "";
  var pendingCue = "";
  var bookActive = null;

  /* ── 拉锯（鉴定日终判的核心）──
     物证＋证词齐备只是必要门槛。他每针对一条证据泼一次污，
     玩家在他泼完的下一句是唯一的接住机会：接住 = 顶住；
     没接住（换了话题 / 沉默 / 收场）= 这条被压住，医生被拉回去。 */
  var rebutted = new Set();     // 顶住泼污的取证方向
  var smeared = new Set();      // 被泼污压住的
  var targeted = new Set();     // 已针对过的方向（不重复泼）
  var debateLog = [];           // 完整争论记录 —— LLM 终判读它，不数物证
  var discredits = [];          // Rochester 的反制原话
  var pendingSmear = "";        // 待接住的泼污（cat id）
  var missedNote = "";          // 上一条泼污没接住时补的神色
  var finalVerdict = null;      // "fair" | "bad"（wrapUp 时定）
  var verdictPromise = null;    // 终判若是异步（模型），收场按钮等它

  /* ── 取证方向：全部走共享层，本幕不另立标准 ─────────────────── */
  var CATS = (BOOK && BOOK.categories) || [];

  function catById(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return null;
  }
  function onHand(cat) {
    for (var i = 0; i < cat.leads.length; i++) if (found.has(cat.leads[i])) return true;
    return false;
  }
  /* 可信 = 物证在手 且 该方向的证词键也在 found 里。缺一样，这条就只能当症状处理。 */
  function credible(id) {
    var cat = catById(id);
    if (!cat || !cat.tkey) return false;
    return onHand(cat) && found.has(cat.tkey);
  }
  function credibleCats() {
    return CATS.filter(function (c) { return credible(c.id); });
  }
  /* 有物证、但没人替它开口的 */
  function lackingCats() {
    return CATS.filter(function (c) { return onHand(c) && !credible(c.id); });
  }
  function settledCount() { return credibleCats().length; }
  function namesOnHand() {
    var out = [];
    found.forEach(function (id) {
      var it = null;
      ((BOOK && BOOK.items) || []).forEach(function (x) { if (x.id === id) it = x; });
      if (it) out.push(it.name);
    });
    return out;
  }

  /* ── 立场：脚本兜底（齐备了几条）──
     真正的口径是模型判断（Narrative.judgeStance），这里只是它不在线时的等价近似：
     0 条齐备 → 一律按症状；1 条 → 动摇；2 条及以上 → 无法再替他解释。 */
  var stance = "insane";

  function scriptStance() {
    var n = settledCount();
    if (n >= 2) return "believes";
    if (n === 1) return "wavering";
    return "insane";
  }

  /* ── 拉锯计分（脚本兜底的终判近似）──
     每条取证方向：齐备且顶住泼污（或他当场认了）= 2；
     被泼污压住、没接住 = 0（医生被拉回去，这条根本不算数）；
     端上了桌、他还没来及泼 = 1；压根没端到他面前 = 0；不齐备 = 0。
     门槛 4：三条全顶住 = 6；两条顶住、一条被压住 = 4（险胜：差一条但辩论极好）；
     三条都端上去却一次都没接住 = 顶多算他当场认的那一条 → 医生被拉回去，判 bad。
     质量下限：手里一件物证都没有 → 无论辩论多好都 bad（防零证据纯嘴赢）。 */
  function arguedCats() {
    var s = new Set();
    (D.topics || []).forEach(function (t) {
      if (argued.has(t.id) && t.gate && t.gate.cat) s.add(t.gate.cat);
    });
    return s;
  }
  function onHandCount() { return CATS.filter(onHand).length; }
  function heldCat(id) {
    if (rebutted.has(id)) return true;
    /* 他当场认了（双面自述）也算这条站住了 */
    return Boolean(confessed && id === (D.rochester && D.rochester.confessionCat));
  }
  function duelScore() {
    var s = 0;
    var ac = arguedCats();
    CATS.forEach(function (c) {
      if (!credible(c.id)) return;                  // 不齐备 → 0
      if (!ac.has(c.id)) return;                    // 齐备却没端到他面前 → 0
      if (heldCat(c.id)) { s += 2; return; }        // 顶住泼污（或他当场认了）→ 2
      if (smeared.has(c.id)) return;                // 被泼污压住、没接住 → 0（医生被拉回）
      s += 1;                                       // 端上了桌、他还没来及泼 → 1
    });
    return s;
  }
  function scriptVerdictFair() {
    if (onHandCount() === 0) return false;          // 质量下限：零物证纯嘴赢
    return duelScore() >= 4;
  }

  /* ── 最终判词：拉锯的终点，不是数齐备条数 ──
     脚本兜底 = 结构化辩论分（门槛 4，允许险胜，零物证必 bad）；
     LLM 在线 = 交模型看整段争论记录（debateLog）权衡"说服力 vs 反污"，不数物证。 */
  function verdictContext(scriptVerdict) {
    var c = stanceContext();
    c.debateLog = debateLog.slice();
    c.rochesterDiscredits = discredits.slice();
    c.scriptVerdict = scriptVerdict;
    c.note =
      "这是第四天上午，鉴定日。桌上压着一张还没落字的认定书，医生今天必须落笔。" +
      "（脚本口径：辩论分 " + duelScore() + "，门槛 4；齐备 " + settledCount() + "/" + CATS.length + " 条）";
    return c;
  }
  function computeVerdict() {
    var script = scriptVerdictFair() ? "fair" : "bad";
    finalVerdict = script;                          // 先按脚本兜底，模型在线再覆盖
    if (NL && NL.isLive && NL.isLive() && NL.judgeVerdict) {
      verdictPromise = NL.judgeVerdict(verdictContext(script)).then(function (r) {
        if (r && r.source === "live" && r.verdict) finalVerdict = r.verdict;
        return finalVerdict;
      }).catch(function () { return finalVerdict; });
    } else {
      verdictPromise = Promise.resolve(finalVerdict);
    }
  }
  function verdictFair() {
    if (finalVerdict) return finalVerdict === "fair";
    return scriptVerdictFair();
  }

  function stanceContext() {
    return {
      eyebrow: D.eyebrow || "",
      stance: stance,
      credible: credibleCats().map(function (c) { return c.title; }),
      lacking: lackingCats().map(function (c) { return c.title; }),
      found: namesOnHand(),
      argued: Array.from(argued),
      note: "这是第四天上午，鉴定日。桌上压着一张还没落字的认定书，医生今天必须落笔。",
    };
  }

  function showNote(msg) {
    if (!noteEl) return;
    noteEl.textContent = msg;
    noteEl.classList.add("is-visible");
    window.clearTimeout(showNote._t);
    showNote._t = window.setTimeout(function () { noteEl.classList.remove("is-visible"); }, 3200);
  }

  /* ── 对白 ──────────────────────────────────────────────────── */
  function speakerLabel(beat) {
    if (beat.type === "narration") return "旁白";
    if (beat.type === "monologue") return "内心";
    if (beat.speaker === "bertha") return "我 · Bertha";
    if (beat.speaker === "rochester") return "Rochester";
    if (beat.speaker === "doctor") return "医生";
    if (beat.speaker === "servant") return "仆人";
    return "";
  }
  /* 说话人强调：写进 stage.dataset.speaker，剩下的交给 consultation/consult.css。
     底图里四个人都画着，对位图层带 brightness —— 谁的图层亮起来，谁就在说话。
     旁白 / 收束不指人（none），内心指向 Bertha，玩家回合保持上一拍不动。 */
  function emphasisKey(beat) {
    if (beat.type === "monologue") return "bertha";
    if (beat.type === "dialogue") return beat.speaker || "none";
    return "none";
  }
  function setLine(beat, rawText) {
    var asThought = beat.type === "narration" || beat.type === "monologue";
    stage.setAttribute("data-speaker", emphasisKey(beat));
    speakerEl.textContent = speakerLabel(beat);
    lineEl.classList.toggle("is-narration", asThought);
    var text = typeof rawText === "string" ? rawText : beat.text;
    lineEl.textContent = asThought ? text : "“" + text + "”";
  }

  function lockInput() { sayInput.disabled = true; saySend.disabled = true; silenceBtn.disabled = true; }
  function unlockInput() { sayInput.disabled = false; saySend.disabled = false; silenceBtn.disabled = false; }
  function focusInput() { try { sayInput.focus(); } catch (e) { /* 无焦点环境忽略 */ } }

  /* ── spine：开场段 → 玩家回合 ⇢ （结束今晨）→ 收束段 ──────────── */
  function servantBranch() {
    if (found.has("t-mother")) return "witness";     // 她昨夜开了口
    if (testimony === "lost") return "hostile";      // 她倒向了 Rochester
    return "silent";                                 // 模棱两可 / 没谈成
  }

  function clone(b) {
    var o = {};
    for (var k in b) if (Object.prototype.hasOwnProperty.call(b, k)) o[k] = b[k];
    return o;
  }

  function buildSpine() {
    var br = servantBranch();

    head = (D.head || []).map(clone);
    /* 第 3 拍按她今天站在哪儿换句 */
    head.forEach(function (b) {
      if (b.branchLine) {
        b.type = "narration";
        b.text = (D.branchIntro && D.branchIntro[br]) || "";
        delete b.branchLine;
      }
    });

    var t = (D.tail || []).map(clone);
    /* 收束台词与出口按钮文案统一从 ending 取，tail 里不重复写 */
    t.forEach(function (b) {
      if (b.type === "dialogue" && b.speaker === "doctor" && !b.text) b.text = (D.ending || {}).line || "";
      if (b.type === "ending") b.button = (D.ending || {}).button || "继续";
    });
    /* 仆人那两句插在她说出关键句之后（设计文档第九节的分支矩阵） */
    var branchBeats = ((D.branches || {})[br] || []).map(clone);
    tail = [t[0]].concat(branchBeats, t.slice(1));

    return { branch: br };
  }

  function showBeat() {
    var beat = spine[ip];
    if (!beat) return;

    if (beat.type === "playerturn") { enterTalk(); return; }
    if (beat.type === "ending") { showEnding(); return; }

    setLine(beat);
    barNote.textContent = "";
    playerTurn.hidden = true;
    endBtn.hidden = true;
    continueBtn.hidden = false;
  }

  function enterTalk() {
    phase = "talk";
    busy = false;
    continueBtn.hidden = true;
    endBtn.hidden = true;
    playerTurn.hidden = false;
    promptEl.textContent = (D.prompt || {})[settledCount()] || (D.prompt || {})[0] || "";
    unlockInput();
    focusInput();
  }

  function showEnding() {
    phase = "ended";
    var end = D.ending || {};
    /* 鉴定日：判词**不再内嵌在这一幕**。保留医生「我宣布我的结论」那一拍不动，
       只把出口按钮亮出来；真正的判词与两列小结在独立的 ./ending.html 呈现。 */
    barNote.textContent = "";
    playerTurn.hidden = true;
    continueBtn.hidden = true;
    endBtn.hidden = false;
    endBtn.textContent = end.button || "查看最终判决";
    var arrow = document.createElement("span");
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "→";
    endBtn.appendChild(document.createTextNode(" "));
    endBtn.appendChild(arrow);
  }

  function startHead() {
    spine = head.slice();
    ip = 0;
    phase = "spine";
    showBeat();
  }

  /* 玩家收场 → 走收束段（关键句 → 仆人分支 → Rochester 反制 → 收束）*/
  function wrapUp() {
    if (!head.length) return;
    /* 收场时他那句泼污还挂着 —— 就是没接住：记进被压住，别让它蒙混过去 */
    if (pendingSmear) {
      smeared.add(pendingSmear);
      debateLog.push("（她收场了，没有接住他那句 —— 这一条被压住了。）");
      pendingSmear = "";
    }
    /* 收场即起终判：模型在线时它是异步的，正好借收束段这几拍把结果等回来。
       脚本兜底已同步算出，所以即便模型缺席，点出口时也早有结论。 */
    computeVerdict();
    spine = tail.slice();
    ip = 0;
    phase = "spine";
    playerTurn.hidden = true;
    if (wrapBtn) wrapBtn.disabled = true;
    showBeat();
  }

  continueBtn.addEventListener("click", function () {
    if (phase === "spine") { ip += 1; showBeat(); return; }
    if (phase === "reply") { showCounter(); return; }
    if (phase === "counter") { enterTalk(); return; }
  });

  function showCounter() {
    setLine({ type: "dialogue", speaker: "rochester", text: pendingCounter });
    barNote.textContent = pendingCue;
    pendingCounter = "";
    pendingCue = "";
    phase = "counter";
    playerTurn.hidden = true;
    continueBtn.hidden = false;
  }

  /* ── 玩家回合 ──────────────────────────────────────────────── */
  function normalize(s) {
    return (s || "")
      .toLowerCase()
      .replace(/[\s.,!?，。！？、；：""''《》（）()\-—…·「」]/g, "");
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

  function saveChoice(choice, utterance) {
    try {
      window.sessionStorage.setItem("unsiged.day4.choice", choice);
      if (utterance) window.sessionStorage.setItem("unsiged.day4.utterance", utterance);
    } catch (error) { /* 隐私模式下忽略存档 */ }
  }

  function localReply(topic) {
    var gate = topic.gate;
    /* 这条方向的物证与证词还没齐备 → 医生把它当症状拨回去，不进入"论点" */
    if (gate && gate.cat && !credible(gate.cat)) {
      return { text: gate.text, cue: (topic.cue || {})[stance] || "" };
    }
    return { text: (topic.reply || {})[stance] || (topic.reply || {}).insane || "", cue: (topic.cue || {})[stance] || "" };
  }

  /* 一轮玩家发言：医生回应 → （可能）Rochester 反制
     LLM 通道在线时，医生说什么由模型给；不在线走 localReply。立场判断同理由模型给。 */
  /* 关键词命中（与 matchTopic 同一套归一化，只用于判断玩家有没有接住他那句）*/
  function matchKeys(text, keys) {
    var n = normalize(text);
    if (!n) return false;
    for (var i = 0; i < (keys || []).length; i++) {
      if (n.indexOf(normalize(keys[i])) >= 0) return true;
    }
    return false;
  }
  /* 神色提示：没接住泼污时，把那一笔并进本句的神色里（不另占一个回合）*/
  function setBarNote(s) {
    barNote.textContent = s + (missedNote ? " " + missedNote : "");
    missedNote = "";
  }

  function resolveTurn(text) {
    hasSpoken = true;

    /* ① 先接上一拍 Rochester 的泼污：他泼完的这一句，是唯一的接住机会。
       命中 rebut.keys → 顶住（医生说出"挡下了"的那句，本回合到此为止）；
       没接住 → 这条被压住（记进 smeared），本句继续当新论点处理。 */
    if (pendingSmear) {
      var smearCat = pendingSmear;
      var smearDuel = (D.duel || {})[smearCat];
      pendingSmear = "";
      if (smearDuel && smearDuel.rebut && matchKeys(text, smearDuel.rebut.keys)) {
        rebutted.add(smearCat);
        missedNote = "";
        debateLog.push("Bertha（接住他那一句）：" + text);
        setLine({ type: "dialogue", speaker: "doctor", text: smearDuel.rebut.doctor });
        setBarNote(smearDuel.rebut.cue || "");
        endTurnWithoutCounter();
        return;
      }
      smeared.add(smearCat);
      missedNote = (smearDuel && smearDuel.stick && smearDuel.stick.cue) || "";
      debateLog.push("（她没有接住他那一句 —— 这一条被压住了。）");
    }

    var topic = matchTopic(text);

    if (!topic) {
      var defs = (D.deflections && D.deflections.length) ? D.deflections : ["……夫人，我们先回到方才那个问题。"];
      setLine({ type: "dialogue", speaker: "doctor", text: defs[deflIdx % defs.length] });
      deflIdx += 1;
      barNote.textContent = "（他把话拨了回去。）";
      endTurnWithoutCounter();
      return;
    }
    if (argued.has(topic.id)) {
      setLine({ type: "dialogue", speaker: "doctor", text: D.repeat || "这一点您方才说过了，夫人。" });
      barNote.textContent = "";
      endTurnWithoutCounter();
      return;
    }

    argued.add(topic.id);
    var local = localReply(topic);
    setLine({ type: "dialogue", speaker: "doctor", text: local.text });
    barNote.textContent = local.cue;

    var catId = topic.gate && topic.gate.cat;

    function withCounter() {
      /* 双面性自述：用①经济动机说通时，他才会说那一段（剧情设计 §二 明写）。
         只出现一次 —— 到 Day 4 鉴定日，就没有"理解"的余地了。
         他认了，这一条就站住了；也不必再泼同一条的污。 */
      if (catId && catId === D.rochester.confessionCat && credible(catId) && !confessed) {
        confessed = true;
        targeted.add(catId);
        pendingCounter = D.rochester.confession;
        pendingCue = D.rochester.confessionCue || "";
        if (!pendingCounter) { endTurnWithoutCounter(); return; }
        phase = "reply";
        playerTurn.hidden = true;
        continueBtn.hidden = false;
        return;
      }
      /* 按证据定制的泼污：这一条还没被针对过，他就冲着它来。
         挂 pendingSmear —— 玩家在他泼完的下一句是唯一的接住机会。 */
      var duel = catId ? (D.duel || {})[catId] : null;
      if (duel && duel.smear && !targeted.has(catId)) {
        targeted.add(catId);
        pendingSmear = catId;
        pendingCounter = duel.smear.text;
        pendingCue = duel.smear.cue || "";
        discredits.push(duel.smear.text);
      } else {
        var counters = (D.rochester && D.rochester.counters) || [];
        pendingCounter = counters.length ? counters[counterIdx % counters.length] : "";
        counterIdx += 1;
        pendingCue = "";
      }
      if (!pendingCounter) { endTurnWithoutCounter(); return; }
      phase = "reply";
      playerTurn.hidden = true;
      continueBtn.hidden = false;
    }

    /* 模型真的在线时才让它说话；不在线（或调用失败）一律用本地那句按论点 × 立场的脚本台词。
       注意判据是 isLive() —— 只看 askDoctor 存不存在的话，llm.js 加载了但没配 endpoint，
       医生就会说它的通用兜底句（"我记下了，夫人"），把按论点写好的台词全盖掉。 */
    if (NL && NL.askDoctor && NL.isLive && NL.isLive()) {
      var ctx = stanceContext();
      var jobs = [NL.askDoctor(text, ctx)];
      if (NL.judgeStance) jobs.push(NL.judgeStance(ctx));
      Promise.all(jobs).then(function (res) {
        var said = res[0];
        var judged = res[1];
        if (judged && judged.source === "live" && judged.stance) stance = judged.stance;
        if (said && said.source === "live" && said.text) setLine({ type: "dialogue", speaker: "doctor", text: said.text });
        barNote.textContent = (topic.cue || {})[stance] || "";
        withCounter();
      }).catch(function () {
        withCounter();
      });
      return;
    }
    withCounter();
  }

  function endTurnWithoutCounter() {
    phase = "talk";
    busy = false;
    playerTurn.hidden = false;
    continueBtn.hidden = true;
    unlockInput();
    focusInput();
  }

  sayForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (phase !== "talk" || busy) return;
    var text = sayInput.value.trim();
    if (!text) {
      showNote("先写下你要说的话，或者选择保持沉默。");
      return;
    }
    saveChoice("spoke", text);
    sayInput.value = "";
    busy = true;
    lockInput();
    saySend.disabled = true;                 /* 按下就锁死，防连点 */
    saySend.textContent = "……";
    setLine({ type: "dialogue", speaker: "bertha", text: text });
    barNote.textContent = "";
    window.setTimeout(function () {
      saySend.textContent = "说出";
      resolveTurn(text);
    }, 520);
  });

  /* 沉默：在他眼里是症状，不是反抗 */
  silenceBtn.addEventListener("click", function () {
    if (phase !== "talk" || busy) return;
    busy = true;
    lockInput();
    silentCount += 1;
    saveChoice("silent", "");
    setLine({ type: "monologue", text: (D.silent || {}).thought || "" });
    window.setTimeout(function () {
      setLine({
        type: "dialogue",
        speaker: "doctor",
        text: silentCount === 1
          ? ((D.silent || {}).doctorFirst || "")
          : ((D.silent || {}).doctorAgain || ""),
      });
      barNote.textContent = (D.silent || {}).cue || "";
      endTurnWithoutCounter();
    }, 640);
  });

  if (wrapBtn) {
    wrapBtn.addEventListener("click", function () {
      if (phase !== "talk" || busy) return;
      if (!hasSpoken) {
        barNote.textContent = D.wrapNote || "你还没开口。";
        return;
      }
      wrapUp();
    });
  }

  endBtn.addEventListener("click", function () {
    var to = (D.ending || {}).to || "./ending.html";
    /* 把本局的判词结果交给结局页：它据此取标题 / 正文，并点亮两列中的一列。
       终判若还在异步等模型（verdictPromise），先等它落地再跳转，
       否则结局页会拿到脚本兜底那个临时值。 */
    function leave() {
      var out = {
        found: Array.from(found),
        testimony: testimony,
        verdict: verdictFair() ? "fair" : "bad",
        from: "day4-consultation",
      };
      if (UV) {
        var url = UV.toUrl(to, out);
        if (UV.go) UV.go(url, { message: "结局页还没搭好：day4 consultation/ending.html 尚未构建。" });
        else window.location.href = url;
      } else {
        window.location.href = to;
      }
    }
    if (verdictPromise) {
      endBtn.disabled = true;
      verdictPromise.then(leave, leave);   /* judgeVerdict 内部已 catch，永不 reject；留着以防万一 */
    } else {
      leave();
    }
  });

  /* ── 文书卡（撕口纸 + 红笔圈 + 圈旁感叹号）──
     与 Day 1 夜 / Day 2 白天同一套标记，样式来自 shared/book-panel.css */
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

  /* ── 证据本：抽屉 + 全屏详情（与其余各幕同一本账，走 shared/uv-book.js）── */
  function renderDrawer() {
    if (!BOOK || !drawerList) return;
    BOOK.render(drawerList, found);
  }

  function bookCard(doc, item) {
    var box = document.createElement("div");
    box.className = "lead";
    var name = document.createElement("p");
    name.className = "lead-name";
    name.textContent = item ? item.name : "";
    box.appendChild(name);
    if (item && item.source) {
      var f = document.createElement("p");
      f.className = "lead-found";
      f.textContent = "得自 · " + item.source;
      box.appendChild(f);
    }
    if (doc) box.appendChild(docMarkup(doc));
    return box;
  }

  /* 本幕（Day3 / Day4 共用）独有的两段文案（可信度 / 她的疑问）挂在详情末尾。
     共享层当初就留了这个口子（uv-book.js 的 opts.decorate），本幕不另立渲染。 */
  function decorate(cat, host) {
    var copy = (D.book || {})[cat.id];
    if (!copy) return;
    var ok = credible(cat.id);
    var c = copy[ok ? "ok" : "pending"];
    if (c) {
      var box = document.createElement("div");
      box.className = "credit" + (ok ? " is-ok" : "");
      var label = document.createElement("p");
      label.className = "credit-label";
      label.textContent = "可信度";
      var state = document.createElement("p");
      state.className = "credit-state";
      state.textContent = c.state;
      var note = document.createElement("p");
      note.className = "credit-note";
      note.textContent = c.note;
      box.append(label, state, note);
      host.appendChild(box);
    }
    if (copy.question) {
      var doubt = document.createElement("div");
      doubt.className = "doubt";
      var dl = document.createElement("p");
      dl.className = "doubt-label";
      dl.textContent = "她的疑问";
      var dt = document.createElement("p");
      dt.className = "doubt-text";
      dt.textContent = "「" + copy.question + "」";
      doubt.append(dl, dt);
      host.appendChild(doubt);
    }
  }

  function renderBook() {
    if (!BOOK || !bookPanel) return;
    BOOK.renderNotes(
      { index: bookIndexEl, detail: bookDetailEl, footCount: bookFootCount, footCredit: bookFootCredit },
      found,
      {
        variant: "brief",
        activeId: bookActive,
        docMarkup: bookCard,
        decorate: decorate,
        onSelect: function (id) { bookActive = id; renderBook(); },
      }
    );
  }

  function openBook() {
    renderBook();
    bookPanel.hidden = false;
    bookOpen = true;
    try { bookClose.focus(); } catch (e) {}
  }
  function closeBook() {
    bookPanel.hidden = true;
    bookOpen = false;
    try { detailLink.focus(); } catch (e) {}
  }
  if (detailLink) detailLink.addEventListener("click", openBook);
  if (bookClose) bookClose.addEventListener("click", closeBook);

  /* 抽屉默认折起成右边缘一枚竖排页签（位置与 Day 1 夜逐像素相同） */
  if (drawerEl && drawerTab) {
    drawerTab.addEventListener("click", function () {
      var collapsed = drawerEl.classList.toggle("is-collapsed");
      drawerTab.setAttribute("aria-expanded", String(!collapsed));
    });
  }

  /* ── 键盘 ── */
  document.addEventListener("keydown", function (ev) {
    /* 玩家正在输入框里打字时，Tab 交还给浏览器做焦点移动 */
    if (ev.target === sayInput) return;
    if (ev.key === "Tab") {
      ev.preventDefault();
      bookOpen ? closeBook() : openBook();
      return;
    }
    if (ev.key === "Escape" && bookOpen) closeBook();
  });

  /* ── 返回上一幕：带状态回去（found / testimony 原样带走），再探路防 404 ── */
  var backBtn = document.querySelector("#back-button");
  if (backBtn) {
    backBtn.addEventListener("click", function (e) {
      var to = backBtn.getAttribute("href") || "../day3晚上/doctor.html";
      var out = { found: Array.from(found), testimony: testimony, from: "day4-consultation" };
      if (window.parent !== window) {          /* 总装版：交给外壳切回上一幕 */
        e.preventDefault();
        window.parent.postMessage(
          { type: "uv-goto", scene: "day3-doctor", query: UV ? "?" + UV.encode(out) : "" },
          "*"
        );
        return;
      }
      if (!UV) return;
      e.preventDefault();
      var url = UV.toUrl(to, out);
      if (UV.go) UV.go(url, { message: "上一幕在项目文件夹里：day3晚上/doctor.html" });
      else window.location.href = url;
    });
  }

  /* ── 给自动化测试留的只读窗口 ── */
  window.__D4UV = {
    state: function () {
      return {
        phase: phase,
        stance: stance,
        branch: servantBranch(),
        argued: Array.from(argued),
        found: Array.from(found),
        testimony: testimony,
        credible: credibleCats().map(function (c) { return c.id; }),
        settled: settledCount(),
        /* 拉锯：顶住的 / 被压住的 / 辩论分 / 两口径的判词 */
        rebutted: Array.from(rebutted),
        smeared: Array.from(smeared),
        duelScore: duelScore(),
        scriptVerdict: scriptVerdictFair() ? "fair" : "bad",
        finalVerdict: finalVerdict,
        debateLog: debateLog.slice(),
        spine: spine.length,
        ip: ip,
        live: Boolean(NL && NL.isLive && NL.isLive()),
      };
    },
  };

  /* ── 启动 ──────────────────────────────────────────────────── */
  /* 先把脚本兜底的立场算出来（界面不显示，只用于择台词）；
     模型在线时再让它判一次，并以它为准。 */
  stance = scriptStance();
  buildSpine();
  renderDrawer();
  renderBook();
  startHead();

  if (NL && NL.judgeStance) {
    NL.judgeStance(stanceContext()).then(function (r) {
      if (r && r.stance) stance = r.stance;
    }).catch(function () { /* 保持脚本兜底 */ });
  }
})();
