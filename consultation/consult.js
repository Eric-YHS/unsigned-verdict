(function () {
  "use strict";

  const stage = document.querySelector("#consult-stage");
  const speakerEl = document.querySelector("#speaker");
  const textEl = document.querySelector("#dialogue-text");
  const continueButton = document.querySelector("#continue-button");
  const playerTurn = document.querySelector("#player-turn");
  const promptEl = document.querySelector("#player-prompt");
  const inputEl = document.querySelector("#player-input");
  const speakButton = document.querySelector("#speak-button");
  const silenceButton = document.querySelector("#silence-button");
  const endingButton = document.querySelector("#ending-button");
  const noteEl = document.querySelector("#scene-note");
  let noteTimer;

  const queue = window.CONSULT_SCRIPT.slice();
  let index = 0;
  let resolved = false;

  function showNote(message) {
    noteEl.textContent = message;
    noteEl.classList.add("is-visible");
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(() => noteEl.classList.remove("is-visible"), 3200);
  }

  function speakerLabel(beat) {
    if (beat.type === "narration") return "旁白";
    if (beat.type === "monologue") return "内心";
    if (beat.speaker === "bertha") return "我 · Bertha";
    if (beat.speaker === "rochester") return "Rochester";
    if (beat.speaker === "doctor") return "医生";
    return "";
  }

  function emphasisKey(beat) {
    if (beat.type === "monologue") return "bertha";
    if (beat.type === "dialogue") return beat.speaker;
    return "none";
  }

  function render() {
    const beat = queue[index];
    if (!beat) return;
    const isPlayerTurn = beat.type === "playerturn" && !resolved;
    const isEnding = beat.type === "ending";
    if (!isPlayerTurn && !isEnding) {
      stage.dataset.speaker = emphasisKey(beat);
      speakerEl.textContent = speakerLabel(beat);
      const asThought = beat.type === "narration" || beat.type === "monologue";
      textEl.classList.toggle("is-narration", asThought);
      textEl.textContent = asThought ? beat.text : `“${beat.text}”`;
    }
    continueButton.hidden = isPlayerTurn || isEnding;
    playerTurn.hidden = !isPlayerTurn;
    endingButton.hidden = !isEnding;
    if (isPlayerTurn) {
      promptEl.textContent = beat.prompt;
      window.setTimeout(() => inputEl.focus(), 60);
    }
  }

  function saveChoice(choice, utterance) {
    try {
      window.sessionStorage.setItem("unsiged.day1.choice", choice);
      if (utterance) window.sessionStorage.setItem("unsiged.day1.utterance", utterance);
    } catch (error) {
      /* 隐私模式下忽略存档 */
    }
  }

  function insertBeats(beats) {
    queue.splice(index + 1, 0, ...beats);
    resolved = true;
    index += 1;
    render();
  }

  function staySilent() {
    saveChoice("silent", "");
    insertBeats(window.CONSULT_SILENT_BRANCH.slice());
  }

  async function speak() {
    const utterance = inputEl.value.trim();
    if (!utterance) {
      showNote("先写下你要说的话，或者选择保持沉默。");
      return;
    }
    saveChoice("spoke", utterance);
    inputEl.value = "";
    speakButton.disabled = true;
    silenceButton.disabled = true;
    const reply = await window.Narrative.askDoctor(utterance, { note: "第一次会诊，第一轮发言" });
    const counter = await window.Narrative.askRochester(utterance);
    speakButton.disabled = false;
    silenceButton.disabled = false;
    insertBeats([
      { type: "dialogue", speaker: "bertha", text: utterance },
      { type: "dialogue", speaker: "doctor", text: reply.text, source: reply.source },
      { type: "dialogue", speaker: "rochester", text: counter.text, source: counter.source }
    ]);
  }

  continueButton.addEventListener("click", () => {
    index += 1;
    render();
  });
  speakButton.addEventListener("click", speak);
  silenceButton.addEventListener("click", staySilent);
  inputEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") speak();
  });
  // 会诊收束 → Day 1 夜 · 书房（调查幕）。把当前 URL 里的状态原样带过去，
  // 否则从书房返回会诊后再前进，证据就清零了。
  endingButton.addEventListener("click", () => {
    const uv = window.UVState;
    let out = null;
    try {
      const m = window.location.hash.match(/^#\?(.*)$/);
      const qs = window.location.search || (m ? "?" + m[1] : "");
      out = uv ? uv.decode(qs) : null;
    } catch (err) { out = null; }
    if (!out) out = { found: [], testimony: "none", from: "consultation" };
    out.from = "consultation";
    const url = (uv && uv.toUrl) ? uv.toUrl("../day 1书房/study.html", out)
                                 : encodeURI("../day 1书房/study.html");
    window.location.href = url;
  });

  render();
})();
