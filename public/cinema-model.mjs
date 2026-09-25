/** Presentation only: project committed messages into shots. No requests, game
 * rules, rewards, or date advancement belong in this module. */
const cinemaActors = new Set(['bertha', 'doctor', 'rochester', 'servant', 'mary']);
const cinemaLocations = new Set(['parlor', 'attic', 'study', 'corridor', 'garden']);
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;
export const glyphs = text => segmenter ? [...segmenter.segment(String(text ?? ''))].map(s => s.segment) : Array.from(String(text ?? ''));
export const cinemaStoryKey = state => state ? `${state.id}:${state.messages[0]?.id}` : null;

/** Preserve every character, including whitespace and emoji; long paragraphs
 * are paginated without truncating the authoritative transcript. */
export function splitShots(text, limit = 160) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid shot length');
  const chars = glyphs(text), result = [];
  let start = 0;
  while (start < chars.length) {
    let end = Math.min(start + limit, chars.length);
    if (end < chars.length) {
      for (let i = end - 1; i >= start + Math.floor(limit / 2); i--) {
        if (/[。！？!?；;\n]/u.test(chars[i])) { end = i + 1; break; }
      }
    }
    result.push(chars.slice(start, end).join('')); start = end;
  }
  return result.length ? result : [''];
}

export function buildShots(state) {
  if (!state) return [];
  const lenses = { doctor: 'madness', mary: 'madness', servant: 'madness' };
  const shots = [];
  let priorScene = null, priorCast = [];
  state.messages.forEach((message, messageIndex) => {
    if (message.kind === 'lens' && Object.hasOwn(lenses, message.speaker)) lenses[message.speaker] = message.to;
    // Legacy v1 messages have no location. A neutral memory stage is preferable
    // to claiming an invented historic location; all new messages include it.
    const location = cinemaLocations.has(message.location) ? message.location : 'memory';
    const sceneKey = `${message.day}:${message.phase}:${location}`;
    // Legacy records have no cast snapshot. Retain confirmed speakers/targets
    // within the scene rather than borrowing the final state's availability.
    const legacyCast = priorScene === sceneKey ? [...priorCast] : location === 'parlor' ? ['rochester', 'doctor'] : [];
    for (const id of [message.speaker, message.kind === 'player' ? message.target : null]) {
      if (cinemaActors.has(id) && id !== 'bertha' && !legacyCast.includes(id)) legacyCast.push(id);
    }
    const ending = state.ending && messageIndex === state.messages.length - 1 ? state.ending.id : null;
    const onStage = ending === 'fire' ? [] : ending === 'escape' && !Array.isArray(message.onStage)
      ? (Array.isArray(state.ending.helpers) ? state.ending.helpers.filter(id => ['mary', 'servant'].includes(id)) : [])
      : Array.isArray(message.onStage)
      ? [...new Set(message.onStage.filter(id => cinemaActors.has(id) && id !== 'bertha'))] : legacyCast;
    priorScene = sceneKey; priorCast = onStage;
    const parts = splitShots(message.text);
    parts.forEach((text, part) => shots.push({
      id: `${message.id}:${part}`, messageId: message.id, messageIndex, part,
      finalDay: state.finalDay || (state.timeline ? 4 : 5), day: message.day, phase: message.phase, location, text,
      speaker: cinemaActors.has(message.speaker) ? message.speaker : 'bertha',
      onStage: [...onStage], target: message.target,
      kind: message.kind, stageDirection: message.stageDirection || '',
      lenses: { ...lenses }, from: message.from, to: message.to,
      quotes: part === 0 ? (message.quotes || []).map(q => ({ ...q })) : [],
      objectId: message.objectId || null, evidenceId: message.evidenceId || null,
      ending,
      sceneKey,
    }));
  });
  return shots;
}

/** Cursor stores IDs and an offset, never transcripts or secrets. A restart
 * retains the story ID but has a new first-message ID, so progress cannot bleed. */
export class CinemaPlayback {
  story = null;
  revision = -1;
  shots = [];
  index = 0;
  revealed = 0;
  finished = true;
  get current() { return this.shots[this.index] || null; }
  get length() { return glyphs(this.current?.text).length; }
  get lineComplete() { return this.revealed >= this.length; }
  get active() { return !!this.current && !this.finished; }
  sync(state, { fresh = false, saved = null } = {}) {
    if (!state) { this.clear(); return true; }
    const story = cinemaStoryKey(state);
    if (this.story === story && this.revision >= state.revision) return false;
    const shots = buildShots(state), same = story === this.story;
    const cursor = same ? this.serialize() : saved;
    const found = cursor?.story === story ? shots.findIndex(s => s.id === cursor.shot) : -1;
    this.story = story; this.revision = state.revision; this.shots = shots;
    if (found >= 0 && !fresh) {
      this.index = found;
      this.revealed = Number.isSafeInteger(cursor.revealed) ? Math.max(0, Math.min(cursor.revealed, this.length)) : this.length;
      this.finished = cursor.finished === true;
      if (this.finished && found < shots.length - 1) { this.index++; this.revealed = 0; this.finished = false; }
    } else {
      this.index = fresh ? 0 : Math.max(0, shots.length - 1);
      this.finished = !fresh || !shots.length;
      this.revealed = this.finished ? this.length : 0;
    }
    return true;
  }
  reveal(count = this.length) {
    if (!this.active) return;
    this.revealed = Math.min(this.length, Math.max(this.revealed, Math.floor(Number(count) || 0)));
  }
  next() {
    if (!this.active) return false;
    if (!this.lineComplete) { this.reveal(); return true; }
    if (this.index + 1 < this.shots.length) { this.index++; this.revealed = 0; }
    else this.finished = true;
    return true;
  }
  skip() {
    this.index = Math.max(0, this.shots.length - 1); this.revealed = this.length; this.finished = true;
  }
  replayScene() {
    if (!this.current) return;
    const scene = this.shots.at(-1).sceneKey;
    let index = this.shots.length - 1;
    while (index > 0 && this.shots[index - 1].sceneKey === scene) index--;
    this.index = index; this.revealed = 0; this.finished = false;
  }
  replayEnding() {
    const index = this.shots.findIndex(s => s.ending);
    if (index < 0) return;
    this.index = index; this.revealed = 0; this.finished = false;
  }
  serialize() {
    return { story: this.story, shot: this.current?.id || null, revealed: this.revealed, finished: this.finished };
  }
  clear() {
    this.story = null; this.revision = -1; this.shots = []; this.index = 0; this.revealed = 0; this.finished = true;
  }
}
