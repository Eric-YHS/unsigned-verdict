(function () {
  "use strict";

  const stage = document.querySelector("#consult-stage");
  const speakerEl = document.querySelector("#speaker");
  const textEl = document.querySelector("#dialogue-text");
  const sourceTagEl = document.querySelector("#source-tag");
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
      sourceTagEl.hidden = beat.source !== "script";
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
  endingButton.addEventListener("click", () => showNote(queue[index].note));

  render();
})();
