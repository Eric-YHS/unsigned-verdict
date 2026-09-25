import { randomUUID } from 'node:crypto';
import { DAYS, TIMELINE, finalDay, storyDays, LENSES, LENS_COPY, MUTABLE_NPCS, NPCS, npcPlace, placeOpen } from '../shared/catalog.mjs';
import { validate, TURN_SCHEMA, COUNTER_SCHEMA } from '../shared/schema.mjs';
import { AMBIENCE, EVIDENCE, ENDINGS, OBJECTS, PERSONAS } from './content.mjs';

import { STUDY_DOCUMENTS, STUDY_DOCUMENT_EDITION, documentText } from './study-content.mjs';
import { GameError } from './errors.mjs';
import { openingBeats } from './scenes.mjs';
import { withinSignal } from './deadline.mjs';
export { GameError } from './errors.mjs';
/** Presentation-only presence, captured at commit time. Availability, dialogue
 * permissions, witnesses and Lens are still governed by their original rules. */
function stageCast(state, kind, extra) {
  if (state.ending?.id === 'fire') return [];
  if (state.ending?.id === 'escape') return state.ending.helpers.filter(id => ['mary', 'servant'].includes(id));
  if (Array.isArray(extra.onStage)) return [...extra.onStage]; // Authored cue only.
  const present = new Set(Object.keys(NPCS).filter(id => availableNpc(state, id)));
  const previous = state.messages.at(-1);
  if (previous?.day === state.day && previous?.phase === state.phase && previous?.location === state.location) {
    for (const id of previous.onStage || []) {
      const until = state.npcs[id]?.isolatedUntilDay;
      if (until == null || state.day > until) present.add(id);
    }
  }
  if (['npc', 'counter', 'lens'].includes(kind) && Object.hasOwn(NPCS, extra.speaker)) present.add(extra.speaker);
  return Object.keys(NPCS).filter(id => present.has(id));
}
export function addMessage(state, kind, text, extra = {}) {
  const message = { id: randomUUID(), day: state.day, phase: state.phase, location: state.location, kind, text, at: new Date().toISOString(), ...extra,
    onStage: stageCast(state, kind, extra) };
  state.messages.push(message);
  return message;
}
export function createGame(mode = 'preview') {
  const state = {
    schemaVersion: 1, timeline: TIMELINE, id: randomUUID(), revision: 0, day: 1, phase: 'day', location: 'parlor', mode,
    fragments: [], testimonies: {}, lastCounterDay: null, ending: null, actions: 0,
    npcs: Object.fromEntries(MUTABLE_NPCS.map(id => [id, { lens: 'madness', help: 'none', isolatedUntilDay: null, history: [] }])),
    messages: [], audit: [], notice: null,
  };
  addMessage(state, 'narrative', DAYS[0].text);
  appendOpening(state);
  return state;
}
function appendOpening(state) {
  for (const [index, [kind, text, speaker]] of openingBeats(state.day, state.phase, finalDay(state)).entries()) {
    // The authored Day1 opening explicitly puts the servant at the door.
    // This is staging, not permission to question the servant in the parlor.
    const doorway = state.day === 1 && state.phase === 'day' && index === 1;
    addMessage(state, kind, text, { ...(speaker ? { speaker } : {}),
      ...(doorway ? { onStage: ['rochester', 'doctor', 'servant'] } : {}) });
  }
}
// The phase restriction applies only to the first available day, so missed
// investigations remain reachable later and old v1 saves require no migration.
export function released(state, item) {
  if (!item) return false;
  const legacy = finalDay(state) === 5;
  const releaseDay = legacy ? (item.legacyDay ?? item.day) : item.day;
  const releasePhase = legacy && item.legacyDay ? undefined : item.phase;
  return state.day > releaseDay || (state.day === releaseDay && (!releasePhase || state.phase === releasePhase));
}
export function canAskTestimony(state, evidenceId) {
  if (evidenceId === 'heredity') return released(state, EVIDENCE.heredity) && state.fragments.includes('mother-journal');
  return physicalReady(state, evidenceId);
}
export function physicalReady(state, evidenceId) {
  const evidence = EVIDENCE[evidenceId];
  return released(state, evidence) && evidence.groups.some(group => group.every(id => state.fragments.includes(id)));
}
export function completeEvidence(state, evidenceId) {
  return physicalReady(state, evidenceId) && !!state.testimonies[evidenceId];
}
export function knownEvidenceIds(state) {
  return [...new Set(state.fragments.map(id => OBJECTS[id]?.evidence).filter(Boolean))];
}
export function availableNpc(state, id) {
  const isolated = state.npcs[id]?.isolatedUntilDay;
  return !(isolated != null && state.day <= isolated) && npcPlace(id, state.day, state.phase, finalDay(state)) === state.location;
}
// A collected document is a snapshot of what this save actually discovered.
// Old messages keep their original excerpt; never silently rewrite old papers.
export function collectedObject(state, id) {
  const item = OBJECTS[id];
  const original = state.messages.find(m => m.objectId === id && m.kind === 'discovery');
  const doc = original?.documentEdition === STUDY_DOCUMENT_EDITION ? STUDY_DOCUMENTS[id] : null;
  return { id, title: item.title, text: original?.text || item.text, ...(doc ? { document: doc } : {}) };
}
export function inspectObject(state, id) {
  const item = OBJECTS[id];
  if (state.ending || !Object.hasOwn(STUDY_DOCUMENTS, id) || !item || item.place !== state.location || !released(state, item) || !placeOpen(item.place, state.day, state.phase, finalDay(state))) {
    throw new GameError('这份文书现在无法查看，请先在开放时段前往书房。', 400, 'OBJECT_UNAVAILABLE');
  }
  if (!state.timeline) return { ...collectedObject(state,id), collected: state.fragments.includes(id) };
  if (state.fragments.includes(id)) return { ...collectedObject(state,id), collected: true };
  return { id, title: item.title, text: documentText(STUDY_DOCUMENTS[id]), document: STUDY_DOCUMENTS[id], collected: false };
}
export function publicState(state) {
  return {
    schemaVersion: state.schemaVersion, ...(state.timeline ? { timeline: state.timeline } : {}), finalDay: finalDay(state), id: state.id, revision: state.revision, day: state.day,
    phase: state.phase, location: state.location, mode: state.mode, ending: state.ending,
    notice: state.notice, messages: state.messages,
    npcs: Object.fromEntries(Object.keys(NPCS).map(id => {
      const npc = state.npcs[id];
      return [id, {
        id, lens: npc?.lens ?? null, help: npc?.help ?? 'none',
        presentation: npc ? LENS_COPY[id][npc.lens] : { label: '维持他的叙述', expression: '他的语气始终从容。', attitude: '他要改变的不是我，而是别人听我的方式。' },
        available: availableNpc(state, id), place: npcPlace(id, state.day, state.phase, finalDay(state)),
        isolated: npc?.isolatedUntilDay != null && state.day <= npc.isolatedUntilDay,
        history: npc?.history ?? [],
      }];
    })),
    evidence: knownEvidenceIds(state).map(id => ({
      id, title: EVIDENCE[id].title, subtitle: EVIDENCE[id].subtitle,
      status: completeEvidence(state, id) ? 'complete' : 'fragment',
      content: completeEvidence(state, id) ? EVIDENCE[id].content : null,
      canAskTestimony: canAskTestimony(state, id), physicalReady: physicalReady(state, id), testimony: state.testimonies[id] ?? null,
      fragments: state.fragments.filter(key => OBJECTS[key]?.evidence === id).map(key => collectedObject(state, key)),
    })),
    objects: Object.entries(OBJECTS).filter(([, item]) => released(state, item) && item.place === state.location && placeOpen(item.place, state.day, state.phase, finalDay(state)))
      .map(([id, item]) => ({ id, title: item.title, examined: state.messages.some(m => m.objectId === id) })),
  };
}
/** Full chronological dialogue is retained; future undiscovered evidence is not sent. */
export function buildContext(state, action) {
  return {
    day: state.day, phase: state.phase, location: state.location, action,
    timeline: { finalDay: finalDay(state), playableNights: finalDay(state) - 1 },
    npcs: state.npcs, personas: PERSONAS,
    evidence: knownEvidenceIds(state).map(id => ({
      id, title: EVIDENCE[id].title, status: completeEvidence(state, id) ? 'complete' : 'fragment',
      fragments: state.fragments.filter(key => OBJECTS[key]?.evidence === id).map(key => collectedObject(state, key).text),
      canAskTestimony: canAskTestimony(state, id), witnesses: EVIDENCE[id].witnesses,
      witnessKnowledge: canAskTestimony(state, id) ? EVIDENCE[id].witnessKnowledge : null,
      content: completeEvidence(state, id) ? EVIDENCE[id].content : null,
      effective: EVIDENCE[id].effective, useNotes: EVIDENCE[id].useNotes,
    })),
    history: state.messages.map(({ id, day, phase, kind, text, speaker, target, quotes }) => ({ id, day, phase, kind, text, speaker, target, quotes })),
  };
}
function neutralProposal(state, action) {
  return {
    intent: { strategy: 'emotional_expression', confidence: 0, evidenceIds: [] },
    reply: action.target === 'rochester' ? '也许她此刻记起的，与我们习惯讲述的并不一样。' : '我听到了。你可以继续从自己亲眼见过的事情说起。',
    stageDirection: '房间里的立场暂时没有改变。', lens: null, help: 'none', testimony: [], quotedMessageIds: [],
  };
}
function recordLens(state, id, next, reason, source) {
  const npc = state.npcs[id];
  if (!npc || npc.lens === next) return false;
  const from = npc.lens;
  npc.lens = next;
  if (next === 'madness') npc.help = 'none';
  else if (next === 'doubt' && npc.help === 'escape') npc.help = 'relay';
  npc.history.push({ day: state.day, phase: state.phase, from, to: next, reason, source });
  addMessage(state, 'lens', LENS_COPY[id][next].expression, { speaker: id, from, to: next, source, reason });
  return true;
}
function realQuotes(state, candidateIds, currentId) {
  const all = state.messages.filter(m => m.kind === 'player');
  // Prefer actual preceding utterances; the first utterance is the only valid fallback on turn one.
  const prior = all.filter(m => m.id !== currentId);
  const pool = prior.length ? prior : all;
  let chosen = [...new Set(candidateIds)].map(id => pool.find(m => m.id === id)).filter(Boolean).slice(0, 2);
  if (!chosen.length && pool.length) chosen = [pool.at(-1)];
  return chosen.map(({ id, day, phase, text }) => ({ id, day, phase, text }));
}
function alternativeNarrative(text) {
  // A safety consistency guard, NOT keyword-based intention/Lens inference.
  return /you are wrong|你错了|你在说谎/i.test(text)
    ? '也许她记得的是另一种经历。我担心这些记忆正在被一种令她不安的解释串在一起。'
    : text;
}
function rochesterMessage(state, text, ids, currentId, extra = {}) {
  const quotes = realQuotes(state, ids, currentId);
  if (!quotes.length) throw new GameError('Rochester 的回应缺少可引用的话语。', 500);
  return addMessage(state, 'counter', alternativeNarrative(text), { speaker: 'rochester', quotes, ...extra });
}
async function counterTurn(state, action, narrator, currentMessage, changedNpc, signal) {
  if (state.day < 2 || state.day > 4 || state.lastCounterDay === state.day) return;
  let proposal;
  let fallback = false;
  try {
    proposal = validate(COUNTER_SCHEMA, await withinSignal(() => narrator.counter({ ...buildContext(state, action), changedNpc }, { signal }), signal));
  } catch {
    fallback = true;
    proposal = { strategy: 'reframe', target: changedNpc, reply: '也许同一段经历，在不同的人心里有不同的样子。我担心，她正把所有事情都放进同一种解释里。', reason: '反制服务暂不可用；保留立场与可用性，仅呈现替代叙述。', lens: null, quotedMessageIds: [currentMessage.id] };
  }
  const allowedTarget = !(proposal.strategy === 'isolate' && state.day >= finalDay(state)) && (proposal.target === changedNpc || (proposal.strategy === 'isolate' && ((state.day === 3 && proposal.target === 'mary') || (state.day === 4 && proposal.target === 'doctor'))));
  let applied = false;
  if (allowedTarget && !fallback) {
    if (proposal.strategy === 'isolate') {
      state.npcs[proposal.target].isolatedUntilDay = state.day;
      applied = true;
      addMessage(state, 'narrative', `${NPCS[proposal.target].name}被支开了。今晚的接触被打断；我还可以寻找其他见证，明日再找机会。`);
    } else if (proposal.lens) {
      const from = LENSES.indexOf(state.npcs[proposal.target].lens);
      const to = LENSES.indexOf(proposal.lens);
      if (to === from - 1) applied = recordLens(state, proposal.target, proposal.lens, proposal.reason, 'rochester');
    }
  }
  // Invalid side-effects cannot be narrated as accomplished.
  const rejectedEffect = !fallback && (!allowedTarget || (proposal.lens && proposal.lens !== state.npcs[proposal.target].lens && !applied));
  rochesterMessage(state, rejectedEffect ? '也许她此刻正在用另一种方式解释同一段经历。我们不妨先听完，而不是急着替任何一种说法盖章。' : proposal.reply,
    proposal.quotedMessageIds, currentMessage.id, { strategy: proposal.strategy, target: allowedTarget ? proposal.target : changedNpc });
  state.lastCounterDay = state.day;
  state.audit.push({ kind: 'counter', day: state.day, strategy: proposal.strategy, target: proposal.target, applied, fallback });
  if (fallback) state.notice = 'Rochester 的 AI 反制暂不可用；本次使用明确的安全回退，不回退 Lens，也不隔离人物。';
}
async function speak(state, action, narrator, signal) {
  if (!availableNpc(state, action.target)) throw new GameError('这个人现在不在这里，或已被支开。请先查看人物所在的位置。');
  const known = knownEvidenceIds(state);
  if (action.evidenceIds.some(id => !known.includes(id))) throw new GameError('只能携带已经调查到的材料。');
  if (state.audit.filter(a => a.kind === 'intent').length >= 100) throw new GameError('本局已达到服务保护上限。仍可调查、推进日期、鉴定或重新开始。', 429);
  const player = addMessage(state, 'player', action.text, { speaker: 'bertha', target: action.target, evidenceIds: action.evidenceIds });
  let proposal;
  let fallback = false;
  try { proposal = validate(TURN_SCHEMA, await withinSignal(() => narrator.analyze(buildContext(state, action), { signal }), signal)); }
  catch { fallback = true; proposal = neutralProposal(state, action); }
  if (narrator.mode === 'preview') fallback = true;
  const reliable = !fallback && proposal.intent.confidence >= 0.8 && proposal.intent.strategy !== 'off_topic';
  const effectiveIds = proposal.intent.evidenceIds.filter(id => completeEvidence(state, id) && EVIDENCE[id].effective.includes(action.target));
  const intent = proposal.intent.confidence < 0.8 ? { ...proposal.intent, strategy: 'emotional_expression' } : proposal.intent;
  const checkpoint = { npcs: structuredClone(state.npcs), testimonies: structuredClone(state.testimonies), messages: state.messages.length };
  let rejected = !reliable && !!(proposal.lens || proposal.help !== 'none' || proposal.testimony.length);
  let changed = false;
  if (reliable) {
    if (proposal.testimony.length && intent.strategy !== 'ask_testimony') rejected = true;
    if (intent.strategy === 'ask_testimony') {
      for (const item of proposal.testimony) {
        const ev = EVIDENCE[item.evidenceId];
        if (!canAskTestimony(state, item.evidenceId) || !ev.witnesses.includes(action.target) || !intent.evidenceIds.includes(item.evidenceId)) { rejected = true; continue; }
        if (!state.testimonies[item.evidenceId]) {
          state.testimonies[item.evidenceId] = { speaker: action.target, text: item.text, day: state.day, messageId: player.id };
          addMessage(state, 'discovery', `我把${NPCS[action.target].name}的证词记在“${ev.title}”旁边。${completeEvidence(state, item.evidenceId) ? '物证与证词现在可以一起被带入对话。' : '证词已记下，但物证仍需对照补齐；此刻还不是完整证据。'}`, { evidenceId: item.evidenceId });
        }
      }
    }
    const npc = state.npcs[action.target];
    if (proposal.lens && npc && proposal.lens.state !== npc.lens) {
      const from = LENSES.indexOf(npc.lens), to = LENSES.indexOf(proposal.lens.state);
      if (effectiveIds.length && to === from + 1 && !(action.target === 'doctor' && state.day < 4 && proposal.lens.state === 'lucid')) {
        changed = recordLens(state, action.target, proposal.lens.state, proposal.lens.reason, 'bertha');
      } else rejected = true;
    }
    if (proposal.lens && !npc) rejected = true; // Rochester is never mutable.
    if (npc && action.target !== 'doctor' && proposal.help !== 'none') {
      const allowed = effectiveIds.length && ((proposal.help === 'relay' && npc.lens !== 'madness') || (proposal.help === 'escape' && npc.lens === 'lucid'));
      if (allowed) npc.help = proposal.help;
      else rejected = true;
    }
  }
  if (rejected) {
    state.npcs = checkpoint.npcs; state.testimonies = checkpoint.testimonies;
    state.messages.length = checkpoint.messages; changed = false;
  }
  // Ignore semantic changes at low confidence / off-topic; never punish unrelated input.
  if (action.target === 'rochester') rochesterMessage(state, fallback || rejected ? neutralProposal(state, action).reply : proposal.reply, proposal.quotedMessageIds, player.id, { direct: true });
  else {
    const reply = rejected ? `我听见了你的说法。关于这些材料，我们还需要把亲眼见过的部分说清楚。` : proposal.reply;
    addMessage(state, 'npc', reply, { speaker: action.target, stageDirection: rejected || !reliable ? LENS_COPY[action.target][state.npcs[action.target].lens].expression : proposal.stageDirection });
  }
  state.audit.push({ kind: 'intent', messageId: player.id, day: state.day, intent, fallback, rejected, changed });
  if (fallback) state.notice = narrator.mode === 'preview'
    ? '当前为无 AI 预览：对话已记录，但不会识别意图、补全证词或改变 Lens。配置服务端密钥后重开，才能验证叙事玩法。'
    : 'AI 暂不可用或返回格式不完整：本轮对话已保留，证据、Lens 和援助状态没有因此改变。';
  if (changed) await counterTurn(state, action, narrator, player, action.target, signal);
}
export function determineEnding(state) {
  if (state.npcs.doctor.lens === 'lucid') return { id: 'proof', signed: false, helpers: ['doctor'], ...ENDINGS.proof };
  const helpers = ['mary', 'servant'].filter(id => state.npcs[id].lens === 'lucid' && state.npcs[id].help === 'escape' && !(state.npcs[id].isolatedUntilDay != null && state.day <= state.npcs[id].isolatedUntilDay));
  if (helpers.length) return { id: 'escape', signed: true, helpers, ...ENDINGS.escape };
  return { id: 'fire', signed: true, helpers: [], ...ENDINGS.fire };
}
/** Pure snapshot transform except the explicit Narrator port. Never mutate the stored input. */
export async function applyAction(original, action, narrator, { signal } = {}) {
  if (action.type === 'restart') {
    const fresh = createGame(narrator.mode);
    fresh.id = original.id;
    fresh.revision = original.revision + 1;
    return fresh;
  }
  const state = structuredClone(original);
  if (state.ending) throw new GameError('这一版故事已经结束。可以导出手记，或重新开始。');
  if (action.type === 'move' && action.location === state.location) throw new GameError('你已经在这个房间，无需重复前往。', 400, 'ALREADY_HERE');
  if (state.actions >= 500) throw new GameError('本局已达到服务保护上限，请导出手记后重开。', 429);
  state.notice = null;
  state.mode = narrator.mode;
  if (action.type === 'move') {
    if (!placeOpen(action.location, state.day, state.phase, finalDay(state))) throw new GameError('现在无法前往那里。书房只在夜间开放，花园从第三夜起开放。');
    state.location = action.location;
    addMessage(state, 'narrative', AMBIENCE[action.location]);
  } else if (action.type === 'investigate') {
    const item = OBJECTS[action.objectId];
    if (!item || item.place !== state.location || !released(state, item) || !placeOpen(item.place, state.day, state.phase, finalDay(state))) throw new GameError('这件物品现在无法调查。');
    const repeat = state.messages.some(m => m.objectId === action.objectId);
    if (item.evidence && !state.fragments.includes(action.objectId)) state.fragments.push(action.objectId);
    const prior = state.messages.find(m => m.objectId === action.objectId && m.kind === 'discovery');
    const doc = !prior && state.timeline ? STUDY_DOCUMENTS[action.objectId] : null;
    const text = prior?.text || (doc ? documentText(doc) : finalDay(state) === 4 ? item.text.replaceAll('第五天', '第四天') : item.text);
    addMessage(state, item.evidence ? 'discovery' : 'narrative', `${repeat ? '我再次翻看它。' : ''}${text}`, { objectId: action.objectId, evidenceId: item.evidence,
      ...(doc || prior?.documentEdition === STUDY_DOCUMENT_EDITION ? {documentEdition: STUDY_DOCUMENT_EDITION} : {}) });
  } else if (action.type === 'speak') await speak(state, action, narrator, signal);
  else if (action.type === 'advance') {
    if (state.day >= finalDay(state)) throw new GameError('今天是鉴定日。请在客厅作最后陈述，或请求鉴定。');
    if (state.phase === 'day') {
      if (state.day === 1 && state.location === 'parlor') addMessage(state, 'npc', '今天就到这里。明天上午，我们继续。', { speaker: 'doctor' });
      state.phase = 'night'; state.location = 'attic';
      if (state.day <= 2) appendOpening(state);
      else addMessage(state, 'narrative', '客厅的灯熄了。我回到阁楼。夜里仍有纸页可翻，也有可能愿意停下的脚步声。');
    } else {
      state.day += 1; state.phase = 'day'; state.location = 'parlor';
      for (const npc of Object.values(state.npcs)) if (npc.isolatedUntilDay != null && npc.isolatedUntilDay < state.day) npc.isolatedUntilDay = null;
      addMessage(state, 'narrative', storyDays(state)[state.day - 1].text);
      appendOpening(state);
    }
  } else if (action.type === 'adjudicate') {
    if (state.day !== finalDay(state) || state.phase !== 'day' || state.location !== 'parlor') throw new GameError(`最终鉴定在第${finalDay(state) === 4 ? '四' : '五'}天白昼的客厅进行。`);
    state.ending = determineEnding(state);
    addMessage(state, 'narrative', state.ending.text);
  } else throw new GameError('未知行动。');
  state.actions += 1;
  state.revision += 1;
  return state;
}
