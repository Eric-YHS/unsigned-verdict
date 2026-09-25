import { GameError } from './errors.mjs';
import { TIMELINE, finalDay, NPC_IDS, MUTABLE_NPCS, LENSES, LOCATIONS, EVIDENCE_IDS } from '../shared/catalog.mjs';
import { STUDY_DOCUMENTS, STUDY_DOCUMENT_EDITION } from './study-content.mjs';
import { OBJECTS } from './content.mjs';
import { STRATEGIES } from '../shared/schema.mjs';

export const SAVE_SCHEMA_VERSION = 1;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, max = 10000) => typeof value === 'string' && value.length <= max;
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
const member = (value, choices) => choices.includes(value);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const phase = value => member(value, ['day', 'night']);
const day = value => integer(value, 1, 5);
const list = (value, check, max = 5000) => Array.isArray(value) && value.length <= max && value.every(check);
const optional = (obj, key, check) => !Object.hasOwn(obj, key) || check(obj[key]);
function requireValid(condition) { if (!condition) throw new Error('Invalid saved state structure'); }
const lensChange = value => record(value) && day(value.day) && phase(value.phase)
  && member(value.from, LENSES) && member(value.to, LENSES) && text(value.reason)
  && member(value.source, ['bertha', 'rochester']);

/** Validate every persisted field consumed by the engine, API, or renderer.
 * Version 1 is structurally compatible; optional timeline marks new four-day games. Unmarked saves keep their historical calendar. Future versions MUST add an explicit, tested
 * migration; never fill absent gameplay fields with invented progress.
 */
export function validateSavedState(s, rowRevision = s?.revision) {
  requireValid(record(s) && s.schemaVersion === SAVE_SCHEMA_VERSION);
  requireValid(optional(s, 'timeline', value => value === TIMELINE));
  requireValid(s.day <= finalDay(s) && !(s.timeline && s.day === 4 && s.phase === 'night'));
  requireValid(uuid(s.id) && integer(s.revision) && s.revision === rowRevision);
  requireValid(day(s.day) && phase(s.phase) && Object.hasOwn(LOCATIONS, s.location));
  requireValid(member(s.mode, ['preview', 'ai']) && integer(s.actions, 0, 500));
  requireValid(s.notice === null || text(s.notice));
  requireValid(s.lastCounterDay === null || day(s.lastCounterDay));
  requireValid(list(s.fragments, v => typeof v === 'string' && Object.hasOwn(OBJECTS, v), 50));
  requireValid(new Set(s.fragments).size === s.fragments.length);
  requireValid(record(s.npcs) && Object.keys(s.npcs).length === MUTABLE_NPCS.length);
  for (const id of MUTABLE_NPCS) {
    const npc = s.npcs[id];
    requireValid(record(npc) && member(npc.lens, LENSES) && member(npc.help, ['none', 'relay', 'escape']));
    requireValid(npc.isolatedUntilDay === null || day(npc.isolatedUntilDay));
    requireValid(list(npc.history, lensChange, 1000));
  }
  requireValid(list(s.messages, m => record(m) && uuid(m.id) && day(m.day) && phase(m.phase)
    && member(m.kind, ['narrative', 'npc', 'player', 'counter', 'discovery', 'lens'])
    && text(m.text) && typeof m.at === 'string' && Number.isFinite(Date.parse(m.at))));
  requireValid(s.messages.length > 0 && new Set(s.messages.map(m => m.id)).size === s.messages.length);
  const messages = new Map(s.messages.map(m => [m.id, m]));
  for (const m of s.messages) {
    requireValid(optional(m, 'onStage', v => list(v, id => member(id, NPC_IDS), 4) && new Set(v).size === v.length));
    requireValid(optional(m, 'location', v => typeof v === 'string' && Object.hasOwn(LOCATIONS, v)));
    requireValid(optional(m, 'documentEdition', v => v === STUDY_DOCUMENT_EDITION && m.kind === 'discovery' && Object.hasOwn(STUDY_DOCUMENTS, m.objectId)));
    requireValid(optional(m, 'stageDirection', v => text(v)));
    requireValid(optional(m, 'speaker', v => member(v, [...NPC_IDS, 'bertha'])));
    requireValid(optional(m, 'target', v => member(v, NPC_IDS)));
    requireValid(optional(m, 'objectId', v => Object.hasOwn(OBJECTS, v)));
    requireValid(optional(m, 'evidenceId', v => v === null || member(v, EVIDENCE_IDS)));
    requireValid(optional(m, 'evidenceIds', v => list(v, id => member(id, EVIDENCE_IDS), 4)));
    if (m.kind === 'player') requireValid(m.speaker === 'bertha' && member(m.target, NPC_IDS));
    if (m.kind === 'npc') requireValid(member(m.speaker, NPC_IDS));
    if (m.kind === 'lens') requireValid(member(m.speaker, MUTABLE_NPCS) && lensChange(m));
    if (m.kind === 'counter') requireValid(m.speaker === 'rochester' && Array.isArray(m.quotes) && m.quotes.length > 0);
    requireValid(optional(m, 'quotes', quotes => list(quotes, q => {
      if (!record(q) || !uuid(q.id) || !day(q.day) || !phase(q.phase) || !text(q.text)) return false;
      const original = messages.get(q.id);
      return original?.kind === 'player' && original.text === q.text && original.day === q.day && original.phase === q.phase;
    }, 3)));
  }
  requireValid(record(s.testimonies) && Object.keys(s.testimonies).every(id => member(id, EVIDENCE_IDS)));
  for (const testimony of Object.values(s.testimonies)) {
    requireValid(record(testimony) && member(testimony.speaker, NPC_IDS) && text(testimony.text)
      && day(testimony.day) && messages.get(testimony.messageId)?.kind === 'player');
  }
  requireValid(list(s.audit, entry => {
    if (!record(entry) || !day(entry.day) || typeof entry.fallback !== 'boolean') return false;
    if (entry.kind === 'counter') return member(entry.strategy, ['repersuade', 'isolate', 'reframe'])
      && member(entry.target, MUTABLE_NPCS) && typeof entry.applied === 'boolean';
    if (entry.kind !== 'intent') return false;
    const intent = entry.intent;
    return messages.get(entry.messageId)?.kind === 'player' && typeof entry.rejected === 'boolean'
      && typeof entry.changed === 'boolean' && record(intent) && member(intent.strategy, STRATEGIES)
      && typeof intent.confidence === 'number' && Number.isFinite(intent.confidence) && intent.confidence >= 0 && intent.confidence <= 1
      && list(intent.evidenceIds, id => member(id, EVIDENCE_IDS), 4);
  }, 1000)); // Each speak may also append a counter audit entry.
  if (s.ending !== null) {
    const e = s.ending;
    requireValid(record(e) && member(e.id, ['proof', 'escape', 'fire']) && typeof e.signed === 'boolean'
      && list(e.helpers, id => member(id, MUTABLE_NPCS), 3) && text(e.title) && text(e.subtitle) && text(e.text));
  }
  if (s.timeline) {
    const validMoment = v => v.day <= 4 && !(v.day === 4 && v.phase === 'night');
    requireValid(s.messages.every(validMoment) && s.audit.every(v => v.day <= 4));
    requireValid(s.lastCounterDay === null || s.lastCounterDay <= 4);
    requireValid(Object.values(s.npcs).every(n => (n.isolatedUntilDay === null || n.isolatedUntilDay <= 4) && n.history.every(validMoment)));
    requireValid(Object.values(s.testimonies).every(v => v.day <= 4));
  }
  return s;
}

export function decodeSavedState(raw, rowRevision) {
  let state;
  try { state = JSON.parse(raw); }
  catch { throw new GameError('存档内容损坏，原数据已保留。请下载备份后删除存档并重新开始。', 422, 'SAVE_CORRUPT'); }
  if (record(state) && Number.isSafeInteger(state.schemaVersion) && state.schemaVersion !== SAVE_SCHEMA_VERSION) {
    throw new GameError('存档版本与当前程序不兼容，原数据已保留。可等待兼容版本，或下载备份后重开。', 422, 'SAVE_INCOMPATIBLE');
  }
  try { return validateSavedState(state, rowRevision); }
  catch { throw new GameError('存档结构不完整，原数据已保留。请下载备份后删除存档并重新开始。', 422, 'SAVE_CORRUPT'); }
}
