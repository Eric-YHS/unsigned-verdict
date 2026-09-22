import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, publicState } from '../server/engine.mjs';
import { validateSavedState, decodeSavedState } from '../server/save-schema.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
import { Store } from '../server/store.mjs';
import { loadConfig } from '../server/config.mjs';
import { createApplication } from '../server/http.mjs';
import { CinemaPlayback, buildShots } from '../public/cinema-model.mjs';

test('cinema: newly committed messages carry their actual location, not the later current room', async () => {
  let state = createGame(); const first = state.messages[0].id;
  assert.ok(state.messages.every(m => m.location === 'parlor'));
  state = await applyAction(state, { type: 'advance' }, new PreviewNarrator());
  assert.equal(state.messages.at(-1).location, 'attic');
  state = await applyAction(state, { type: 'move', location: 'study' }, new PreviewNarrator());
  assert.equal(state.messages.at(-1).location, 'study');
  assert.equal(state.messages.find(m => m.id === first).location, 'parlor');
  validateSavedState(state);
});
test('cinema: v1 save compatibility remains explicit and location is validated when present', () => {
  const state = createGame(); for (const m of state.messages) delete m.location;
  const decoded = decodeSavedState(JSON.stringify(state), state.revision);
  assert.deepEqual(decoded, state); assert.equal(decoded.schemaVersion, 1);
  assert.ok(buildShots(publicState(decoded)).every(s => s.location === 'memory'));
  for (const location of ['unknown', null, {}, '<script>']) {
    const invalid = structuredClone(state); invalid.messages[0].location = location;
    assert.throws(() => validateSavedState(invalid));
  }
});
test('cinema: play, pause position, skip and replay do not write saves or consume actions', () => {
  const store = new Store();
  try {
    const state = createGame(); store.create('presentation-fixture', state);
    const before = store.getRaw('presentation-fixture'); const player = new CinemaPlayback();
    player.sync(publicState(store.get('presentation-fixture')), { fresh: true });
    player.next(); player.next(); player.skip(); player.replayScene(); player.skip();
    assert.deepEqual(store.getRaw('presentation-fixture'), before);
    assert.equal(store.get('presentation-fixture').actions, 0);
  } finally { store.close(); }
});
for (const path of ['/cinema.mjs', '/cinema-model.mjs', '/cinema.css']) test(`cinema asset contract: ${path} keeps cache validators, safe MIME and HEAD`, async t => {
  const store = new Store(); const server = createApplication({ store, narrator: new PreviewNarrator(), config: loadConfig({}), rateLimits: false });
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(base + path); const text = await response.text();
  assert.equal(response.status, 200); assert.ok(text.length > 100);
  assert.match(response.headers.get('content-type'), path.endsWith('.css') ? /text\/css/ : /text\/javascript/);
  assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
  const hit = await fetch(base + path, { headers: { 'If-None-Match': response.headers.get('etag') } });
  assert.equal(hit.status, 304); assert.equal(await hit.text(), '');
  const head = await fetch(base + path, { method: 'HEAD' }); assert.equal(head.status, 200); assert.equal(await head.text(), '');
  for (const hidden of ['/server/scenes.mjs', '/integrations/prologue-source/consultation/llm.js']) {
    const blocked = await fetch(base + hidden); assert.equal(blocked.status, 404); await blocked.text();
  }
});
