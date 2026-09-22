import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CinemaPlayback, buildShots, splitShots, glyphs } from '../public/cinema-model.mjs';
import { CinemaDirector, frameView, cinemaPlayerView, presentationMode, savePresentation } from '../public/cinema.mjs';
const m = (id, text = '请先听我说完。', extra = {}) => ({ id, text, day: 1, phase: 'day', kind: 'narrative', location: 'parlor', ...extra });
const state = (messages = [m('a'), m('b', '我会记录你的话。', { kind: 'npc', speaker: 'doctor' })], revision = 0) => ({ id: 'story', revision, day: 1, phase: 'day', location: 'parlor', messages, ending: null });
function fixture() { const p = new CinemaPlayback(), s = state(); p.sync(s, { fresh: true }); return { p, s }; }
function memory() { const values = new Map(); return { getItem: k => values.get(k) || null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) }; }
function clock() {
  let now = 0, next = 1; const scheduled = new Map();
  return { document: { hidden: false }, requestAnimationFrame: f => { const id = next++; scheduled.set(id, f); return id; }, cancelAnimationFrame: id => scheduled.delete(id),
    step(dt = 30) { now += dt; const callbacks = [...scheduled.values()]; scheduled.clear(); callbacks.forEach(f => f(now)); }, get count() { return scheduled.size; } };
}
test('cinema splits long CJK prose losslessly and keeps emoji graphemes intact', () => {
  const text = ('母亲的日记。👨‍👩‍👧‍👦e\u0301\n  我还记得。').repeat(30);
  const shots = splitShots(text, 31); assert.equal(shots.join(''), text);
  for (const s of shots) { assert.ok(glyphs(s).length <= 31); assert.ok(!s.startsWith('\u0301')); }
  assert.deepEqual(glyphs('👨‍👩‍👧‍👦'), ['👨‍👩‍👧‍👦']);
});
test('cinema handles empty text and invalid limits explicitly', () => {
  assert.deepEqual(splitShots(''), ['']); assert.deepEqual(splitShots(null), ['']);
  for (const n of [0, -1, 1.5, Infinity]) assert.throws(() => splitShots('x', n), RangeError);
});
test('committed messages produce stable shot IDs and no mutations', () => {
  const s = state(), before = structuredClone(s); const a = buildShots(s), b = buildShots(s);
  assert.deepEqual(a, b); assert.deepEqual(s, before); assert.equal(a.length, 2);
  assert.equal(a[0].messageId, 'a'); assert.equal(a[1].speaker, 'doctor');
});
test('long messages span several shots without duplicating their quotation block', () => {
  const s = state([m('a', '我'.repeat(700), { kind: 'counter', speaker: 'rochester', quotes: [{ id: 'prior', text: '原话' }] })]);
  const shots = buildShots(s); assert.equal(shots.map(s => s.text).join(''), '我'.repeat(700));
  assert.equal(shots.filter(s => s.quotes.length).length, 1); assert.equal(new Set(shots.map(s => s.id)).size, shots.length);
});
test('historic Lens is projected in message order, not leaked from final NPC state', () => {
  const s = state([m('a'), m('b', '眉头微蹙。', { kind: 'lens', speaker: 'doctor', from: 'madness', to: 'doubt' }), m('c', '笔尖重新落下。', { kind: 'lens', speaker: 'doctor', from: 'doubt', to: 'madness' })]);
  s.npcs = { doctor: { lens: 'madness' } };
  assert.deepEqual(buildShots(s).map(s => s.lenses.doctor), ['madness', 'doubt', 'madness']);
});
test('legacy messages do not fabricate a historical location', () => {
  const a = m('a'); delete a.location; const s = state([a]); s.location = 'garden';
  assert.equal(buildShots(s)[0].location, 'memory'); assert.match(frameView(buildShots(s)[0]), /地点未记录/);
});
test('manual continue first reveals a line, then advances exactly one shot', () => {
  const { p } = fixture(); p.next(); assert.equal(p.index, 0); assert.equal(p.lineComplete, true);
  p.next(); assert.equal(p.index, 1); assert.equal(p.revealed, 0);
  p.next(); p.next(); assert.equal(p.finished, true); assert.equal(p.next(), false);
});
test('skip ends only presentation and leaves the entire state untouched', () => {
  const { p, s } = fixture(), before = JSON.stringify(s); p.skip();
  assert.equal(p.active, false); assert.equal(p.index, 1); assert.equal(JSON.stringify(s), before);
});
test('same revision rerenders and idempotent replays never rewind playback', () => {
  const { p, s } = fixture(); p.next(); p.next(); p.reveal(3);
  const cursor = p.serialize(); assert.equal(p.sync(structuredClone(s)), false); assert.deepEqual(p.serialize(), cursor);
});
test('append after a finished sequence starts at the first new committed message', () => {
  const { p, s } = fixture(); p.skip(); s.messages.push(m('c'), m('d')); s.revision++;
  p.sync(s); assert.equal(p.current.messageId, 'c'); assert.equal(p.active, true); assert.equal(p.revealed, 0);
});
test('append while an old sequence is paused retains current shot and offset', () => {
  const { p, s } = fixture(); p.reveal(3); s.messages.push(m('c')); s.revision++;
  p.sync(s); assert.equal(p.current.messageId, 'a'); assert.equal(p.revealed, 3);
});
test('reload restores a cursor only for this story and first-message identity', () => {
  const { p, s } = fixture(); p.reveal(3); const resumed = new CinemaPlayback(); resumed.sync(s, { saved: p.serialize() });
  assert.deepEqual(resumed.serialize(), p.serialize());
  const restarted = state([m('new'), m('newer')]); resumed.sync(restarted, { fresh: true, saved: p.serialize() });
  assert.equal(resumed.current.messageId, 'new'); assert.equal(resumed.revealed, 0);
});
test('missing/stale/corrupt cursor safely resumes at latest without replaying the entire history', () => {
  for (const saved of [null, {}, { story: 'other', shot: 'a:0' }, { story: 'story:a', shot: 'missing' }]) {
    const p = new CinemaPlayback(); p.sync(state(), { saved }); assert.equal(p.current.messageId, 'b'); assert.equal(p.finished, true);
  }
});
test('cursor offsets are bounded and no transcript is persisted', () => {
  const p = new CinemaPlayback(); p.sync(state(), { saved: { story: 'story:a', shot: 'a:0', revealed: 10000 } });
  assert.equal(p.revealed, p.length); assert.deepEqual(Object.keys(p.serialize()).sort(), ['finished', 'revealed', 'shot', 'story']);
});
test('scene replay stops at a prior different scene and never triggers gameplay', () => {
  const s = state([m('a'), m('b', '夜晚', { phase: 'night', location: 'attic' }), m('c', '日记', { phase: 'night', location: 'attic' })]);
  const p = new CinemaPlayback(); p.sync(s); p.replayScene(); assert.equal(p.current.messageId, 'b'); assert.equal(p.active, true);
});
test('ending replay starts at the actual ending message, not a previous action', () => {
  const s = state([m('a'), m('b', '结局。'.repeat(150))]); s.ending = { id: 'escape' };
  const p = new CinemaPlayback(); p.sync(s); p.replayEnding(); assert.equal(p.current.messageId, 'b'); assert.equal(p.current.part, 0); assert.equal(p.current.ending, 'escape');
});
test('all five rooms and all three ending presentations are supported', () => {
  for (const location of ['parlor', 'study', 'attic', 'corridor', 'garden']) assert.match(frameView(buildShots(state([m('a', '环境', { location })]))[0]), new RegExp(`location-${location}`));
  for (const id of ['proof', 'escape', 'fire']) { const s = state(); s.ending = { id }; assert.match(frameView(buildShots(s).at(-1)), new RegExp(`ending-${id}`)); }
});
test('rendering quotes/model strings cannot inject script or arbitrary scene classes', () => {
  const s = state([m('a', '<img src=x onerror=alert(1)>', { speaker: '<script>', location: 'evil', kind: 'npc' })]);
  const shot = buildShots(s)[0]; assert.equal(shot.speaker, 'bertha'); assert.equal(shot.location, 'memory');
  assert.doesNotMatch(frameView(shot), /<script|onerror=/); assert.match(cinemaPlayerView(), /aria-label="演出控制"/);
});
test('presentation defaults to animation; denied storage never blocks choosing a mode', () => {
  const storage = memory(); assert.equal(presentationMode(storage), 'cinema'); savePresentation(storage, 'reading'); assert.equal(presentationMode(storage), 'reading');
  const denied = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); } };
  assert.equal(presentationMode(denied), 'cinema'); assert.doesNotThrow(() => savePresentation(denied, 'cinema'));
});
test('director owns only one RAF and detaching cancels it', () => {
  const win = clock(), d = new CinemaDirector({ window: win, storage: memory() }); d.draw = () => {};
  d.sync(state(), { fresh: true }); d.attach({}); d.schedule(); d.schedule(); assert.equal(win.count, 1);
  win.step(); win.step(); assert.ok(d.playback.revealed > 0); d.detach(); assert.equal(win.count, 0);
});
test('pausing freezes the cursor, resume schedules only one clock', () => {
  const win = clock(), d = new CinemaDirector({ window: win }); d.draw = () => {};
  d.sync(state(), { fresh: true }); d.attach({}); win.step(); d.handle('pause'); const c = d.playback.serialize();
  win.step(1000); assert.deepEqual(d.playback.serialize(), c); assert.equal(win.count, 0);
  d.handle('pause'); assert.equal(win.count, 1); d.detach();
});
test('reduced motion, network busy and open menus do not schedule animation timers', () => {
  for (const options of [{ reduced: true }, { busy: true }, { suspended: true }]) {
    const win = clock(), d = new CinemaDirector({ window: win, reduced: options.reduced }); d.draw = () => {};
    d.sync(state(), { fresh: true }); d.attach({}, options); assert.equal(win.count, 0);
  }
});
test('page visibility change stops autoplay and prevents hidden-page catch-up', () => {
  const win = clock(), d = new CinemaDirector({ window: win }); d.draw = () => {};
  d.sync(state(), { fresh: true }); d.attach({}); d.handle('auto'); win.document.hidden = true; d.visibilityChanged();
  assert.equal(d.auto, false); assert.equal(win.count, 0); const saved = d.playback.serialize();
  win.step(900000); assert.deepEqual(d.playback.serialize(), saved);
  win.document.hidden = false; d.visibilityChanged(); assert.equal(win.count, 1); d.detach();
});
test('autoplay reaches the final committed frame then stops, never generates an action', () => {
  const win = clock(), d = new CinemaDirector({ window: win }); d.draw = () => {};
  d.sync(state(), { fresh: true }); d.attach({}, { onBoundary: () => {} }); d.handle('auto');
  for (let i = 0; i < 180; i++) win.step(100);
  assert.equal(d.active, false); assert.equal(d.auto, false); assert.equal(win.count, 0);
});
test('busy programmatic controls cannot skip an unconfirmed server turn', () => {
  const win = clock(), d = new CinemaDirector({ window: win }); d.draw = () => {};
  d.sync(state(), { fresh: true }); d.attach({}, { busy: true }); const saved = d.playback.serialize();
  for (const action of ['next', 'skip', 'replay', 'auto']) d.handle(action);
  assert.deepEqual(d.playback.serialize(), saved);
});
test('cursor persistence failure is nonfatal and observable', () => {
  const storage = { getItem() { throw Error(); }, setItem() { throw Error(); }, removeItem() { throw Error(); } };
  const d = new CinemaDirector({ window: clock(), storage }); d.sync(state(), { fresh: true });
  assert.equal(d.cursorPersistent, false); assert.doesNotThrow(() => d.clear());
});
test('a stale lower-revision snapshot cannot rewind the active timeline', () => {
  const { p, s } = fixture(); p.skip(); const newer = state([...s.messages, m('c')], 1); p.sync(newer);
  const cursor = p.serialize(); assert.equal(p.sync(s), false); assert.deepEqual(p.serialize(), cursor);
});
test('welcome-page teardown never overwrites an existing saved playback cursor', () => {
  const storage = memory(), d = new CinemaDirector({ window: clock(), storage });
  const saved = JSON.stringify({ story: 'previous', shot: 'a', revealed: 1 }); storage.setItem('unsigned-verdict:cinema-cursor:v1', saved);
  d.persist(); d.detach(); assert.equal(storage.getItem('unsigned-verdict:cinema-cursor:v1'), saved);
});
