import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CinemaDirector, cinemaPlayerView } from '../public/cinema.mjs';

const m = (id, text = '请先听我说完。', extra = {}) => ({ id, text, day: 1, phase: 'day', kind: 'narrative', location: 'parlor', ...extra });
const state = () => ({ id: 'followup', revision: 0, day: 1, phase: 'day', location: 'parlor', ending: null, messages: [m('one'), m('two')] });
function memory() { const data = new Map(); return { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) }; }
function clock() {
  let now = 0, serial = 0; const tasks = new Map();
  return { document: { hidden: false }, requestAnimationFrame: cb => { tasks.set(++serial, cb); return serial; }, cancelAnimationFrame: id => tasks.delete(id),
    step(ms = 100) { now += ms; const callbacks = [...tasks.values()]; tasks.clear(); callbacks.forEach(cb => cb(now)); }, get count() { return tasks.size; } };
}
function fixture(storage = memory()) {
  const win = clock(), d = new CinemaDirector({ window: win, storage }), s = state();
  d.draw = () => {}; d.sync(s, { fresh: true }); d.attach({}, { onBoundary() {} });
  d.handle('auto'); d.handle('skip');
  return { d, s, win, storage };
}
const run = win => { for (let i = 0; i < 160; i++) win.step(); };

test('follow-up: scene replay holds automatic preference without automatically advancing', () => {
  const { d, s, win } = fixture(), before = structuredClone(s);
  d.handle('replay'); const id = d.playback.current.id; run(win);
  assert.equal(d.playback.current.id, id); assert.equal(d.auto, false); assert.equal(d.autoAdvance, true);
  assert.equal(d.active, true); assert.equal(d.manualSegment, true); assert.equal(win.count, 0);
  assert.deepEqual(s, before); d.detach();
});
test('follow-up: ending replay uses the same temporary manual guard', () => {
  const { d, s, win } = fixture(); s.ending = { id: 'fire' }; s.revision++; s.messages.push(m('end', '结局。'.repeat(150)));
  d.sync(s); d.handle('skip'); d.replay({ ending: true }); d.attach({}); run(win);
  assert.equal(d.playback.current.messageId, 'end'); assert.equal(d.playback.current.part, 0);
  assert.equal(d.auto, false); assert.equal(d.autoAdvance, true); d.detach();
});
test('follow-up: local A/manual override never edits the saved autoplay preference', () => {
  const { d, s, storage } = fixture(); s.revision++; s.messages.push(m('new')); d.sync(s); d.attach({});
  assert.equal(d.auto, true); const preference = storage.getItem('unsigned-verdict:cinema-motion:v1');
  d.handle('manual'); assert.equal(d.auto, false); assert.equal(d.autoAdvance, true);
  assert.equal(storage.getItem('unsigned-verdict:cinema-motion:v1'), preference);
  d.handle('manual'); assert.equal(d.auto, true); d.detach();
});
test('follow-up: ordinary rerenders and idempotent sync retain replay protection', () => {
  const { d, s, win } = fixture(); d.handle('replay'); d.playback.reveal(3);
  const cursor = d.playback.serialize();
  for (let i = 0; i < 5; i++) { d.sync(s); d.attach({}); assert.equal(win.count, 1); }
  assert.equal(d.manualSegment, true); assert.equal(d.auto, false); assert.deepEqual(d.playback.serialize(), cursor); d.detach();
});
test('follow-up: replay guard restores with the matching cursor after reload', () => {
  const { d, s, storage } = fixture(); d.handle('replay'); d.playback.reveal(3); d.persist();
  const restored = new CinemaDirector({ storage, window: clock() }); restored.draw = () => {}; restored.sync(s); restored.attach({});
  assert.equal(restored.manualSegment, true); assert.equal(restored.auto, false); assert.equal(restored.autoAdvance, true);
  assert.deepEqual(restored.playback.serialize(), d.playback.serialize()); d.detach(); restored.detach();
});
test('follow-up: stale manual cursor cannot change a new story or a fresh start', () => {
  const { d, s, storage } = fixture(); d.handle('replay'); d.persist();
  const fresh = new CinemaDirector({ storage, window: clock() }); fresh.draw = () => {}; fresh.sync(s, { fresh: true }); fresh.attach({});
  assert.equal(fresh.manualSegment, false); assert.equal(fresh.auto, true);
  const other = { ...s, id: 'other' }; fresh.sync(other, { fresh: true }); assert.equal(fresh.manualSegment, false); d.detach(); fresh.detach();
});
test('follow-up: new committed segment restores preferred automatic execution after replay ends', () => {
  const { d, s } = fixture(); d.handle('replay'); d.handle('skip');
  s.messages.push(m('three')); s.revision++; d.sync(s); d.attach({});
  assert.equal(d.autoAdvance, true); assert.equal(d.auto, true); assert.equal(d.manualSegment, false); d.detach();
});
test('follow-up: an appended snapshot during manual replay must not release its guard', () => {
  const { d, s } = fixture(); d.handle('replay'); s.messages.push(m('three')); s.revision++; d.sync(s); d.attach({});
  assert.equal(d.manualSegment, true); assert.equal(d.auto, false); d.detach();
});
test('follow-up: manual pause, motion reduction and menu suspension keep precedence', () => {
  const { d, s, win } = fixture(); s.messages.push(m('new')); s.revision++; d.sync(s); d.attach({});
  d.handle('pause'); d.handle('manual'); d.handle('manual'); assert.equal(win.count, 0);
  d.handle('pause'); d.setSystemReduced(true); assert.equal(win.count, 0);
  d.setSystemReduced(false); d.attach({}, { suspended: true }); assert.equal(win.count, 0);
  const cursor = d.playback.serialize(); run(win); assert.deepEqual(d.playback.serialize(), cursor); d.detach();
});
test('follow-up: focusing a quotation suspends execution without changing preference', () => {
  const { d, s, win } = fixture(); s.messages.push(m('new')); s.revision++; d.sync(s); d.attach({});
  d.setQuoteFocus(true); const cursor = d.playback.serialize(); run(win);
  assert.equal(win.count, 0); assert.equal(d.auto, false); assert.equal(d.autoAdvance, true); assert.deepEqual(d.playback.serialize(), cursor);
  d.setQuoteFocus(false); assert.equal(win.count, 1); assert.equal(d.auto, true); d.detach();
});
test('follow-up: busy state rejects replay and A, then restores exactly one timer', () => {
  const { d, s, win } = fixture(); s.messages.push(m('new')); s.revision++; d.sync(s); d.attach({}, { busy: true });
  const cursor = d.playback.serialize(); d.replay(); d.handle('manual'); d.handle('auto');
  assert.deepEqual(d.playback.serialize(), cursor); assert.equal(d.auto, false); assert.equal(win.count, 0);
  d.attach({}); assert.equal(d.auto, true); assert.equal(win.count, 1); d.detach();
});
test('follow-up: failed cursor persistence does not prevent manual replay', () => {
  const denied = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); }, removeItem() { throw Error('denied'); } };
  const { d, win } = fixture(denied); d.handle('replay'); run(win);
  assert.equal(d.auto, false); assert.equal(d.cursorPersistent, false); d.clear(); assert.equal(d.manualSegment, false); assert.equal(d.autoAdvance, true);
});
test('follow-up: quick controls are unique and precede potentially long citations', () => {
  const html = cinemaPlayerView();
  assert.equal((html.match(/data-cinema="auto"/g) || []).length, 1);
  assert.equal((html.match(/data-action="presentation"/g) || []).length, 1);
  assert.ok(html.indexOf('cinema-quick-controls') < html.indexOf('id="cinema-quotes"'));
  assert.match(html, /data-cinema="manual" aria-keyshortcuts="A"/);
  assert.match(html, /id="cinema-request-state"[^>]*hidden/);
});
