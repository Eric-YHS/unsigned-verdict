import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.mjs';
import { createApplication, RateLimiter } from '../server/http.mjs';
import { loadConfig } from '../server/config.mjs';
import { createGame } from '../server/engine.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
import { ScriptedNarrator, turn } from './fixtures/narrator.mjs';

async function serverFor(t, { narrator = new PreviewNarrator(), overrides = {}, rateLimits = false } = {}) {
  const store = new Store();
  const config = { ...loadConfig({}), ...overrides };
  const server = createApplication({ store, narrator, config, rateLimits });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); });
  const request = async (path, method = 'GET', body, cookie = '', extraHeaders = {}) => {
    const response = await fetch(base + path, { method, headers: { ...(method !== 'GET' ? { 'Content-Type': 'application/json', 'X-Requested-With': 'UnsignedVerdict' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const type = response.headers.get('content-type') || '';
    return { response, status: response.status, body: type.includes('application/json') ? await response.json() : await response.text(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  return { request, store, narrator, base };
}
const envelope = (state, action, requestId = randomUUID()) => ({ requestId, expectedRevision: state.revision, action });

test('API creates a private session with HttpOnly SameSite cookie and no token in JSON', async t => {
  const { request } = await serverFor(t);
  const start = await request('/api/session', 'POST', {});
  assert.equal(start.status, 201); assert.match(start.response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.equal(start.body.revision, 0); assert.equal(start.body.mode, 'preview');
  assert.equal(start.response.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(JSON.stringify(start.body), /verdict_session|apiKey|token|confidence/);
});
test('separate cookies cannot read each other’s game state', async t => {
  const { request } = await serverFor(t);
  const a = await request('/api/session', 'POST', {}), b = await request('/api/session', 'POST', {});
  await request('/api/action', 'POST', envelope(a.body, { type: 'advance' }), a.cookie);
  assert.equal((await request('/api/session', 'GET', undefined, a.cookie)).body.phase, 'night');
  assert.equal((await request('/api/session', 'GET', undefined, b.cookie)).body.phase, 'day');
  assert.notEqual(a.body.id, b.body.id);
  assert.equal((await request('/api/session')).status, 401);
});
test('replayed action is idempotent and cannot consume two phases', async t => {
  const { request } = await serverFor(t);
  const start = await request('/api/session', 'POST', {}), body = envelope(start.body, { type: 'advance' });
  const first = await request('/api/action', 'POST', body, start.cookie);
  const duplicate = await request('/api/action', 'POST', body, start.cookie);
  assert.equal(first.body.phase, 'night'); assert.equal(duplicate.body.revision, 1); assert.equal(duplicate.body.day, 1);
});
test('same idempotency key cannot be reused for a different payload', async t => {
  const { request } = await serverFor(t); const start = await request('/api/session', 'POST', {});
  const body = envelope(start.body, { type: 'advance' });
  await request('/api/action', 'POST', body, start.cookie);
  body.action = { type: 'move', location: 'attic' };
  assert.equal((await request('/api/action', 'POST', body, start.cookie)).status, 409);
});
test('stale revisions reject new mutations', async t => {
  const { request } = await serverFor(t); const start = await request('/api/session', 'POST', {});
  await request('/api/action', 'POST', envelope(start.body, { type: 'advance' }), start.cookie);
  const old = await request('/api/action', 'POST', envelope(start.body, { type: 'move', location: 'attic' }), start.cookie);
  assert.equal(old.status, 409);
});
test('simultaneous turns cannot overwrite each other or double-call AI', async t => {
  let release, entered;
  const enteredPromise = new Promise(r => entered = r);
  const gate = new Promise(r => release = r);
  const narrator = new ScriptedNarrator(); let calls = 0;
  narrator.analyze = async () => { calls++; entered(); await gate; return turn(); };
  const { request } = await serverFor(t, { narrator });
  const start = await request('/api/session', 'POST', {});
  const body = envelope(start.body, { type: 'speak', target: 'doctor', text: '听我说。', evidenceIds: [] });
  const firstPromise = request('/api/action', 'POST', body, start.cookie);
  await enteredPromise;
  const second = await request('/api/action', 'POST', envelope(start.body, { type: 'advance' }), start.cookie);
  assert.equal(second.status, 409);
  release(); const first = await firstPromise;
  assert.equal(first.status, 200); assert.equal(first.body.revision, 1); assert.equal(calls, 1);
  const retry = await request('/api/action', 'POST', body, start.cookie);
  assert.equal(retry.status, 200); assert.equal(calls, 1);
});
test('client cannot submit Lens, day, ending, or extra state', async t => {
  const { request } = await serverFor(t); const start = await request('/api/session', 'POST', {});
  const bad = envelope(start.body, { type: 'advance' }); bad.day = 5;
  assert.equal((await request('/api/action', 'POST', bad, start.cookie)).status, 400);
  const badAction = envelope(start.body, { type: 'advance', ending: 'proof' });
  assert.equal((await request('/api/action', 'POST', badAction, start.cookie)).status, 400);
});
test('oversized text, unknown evidence, bad enums, and empty speech are rejected', async t => {
  const { request } = await serverFor(t); const start = await request('/api/session', 'POST', {});
  for (const action of [
    { type: 'speak', target: 'doctor', text: 'x'.repeat(1201), evidenceIds: [] },
    { type: 'speak', target: 'doctor', text: '   ', evidenceIds: [] },
    { type: 'speak', target: 'doctor', text: '话语', evidenceIds: ['invented'] },
    { type: 'speak', target: 'hacker', text: '话语', evidenceIds: [] },
    { type: 'speak', target: 'doctor', text: '话语', evidenceIds: ['connection'] },
    { type: 'toString' },
  ]) assert.equal((await request('/api/action', 'POST', envelope(start.body, action), start.cookie)).status, 400);
});
test('cross-origin writes and missing CSRF header are rejected', async t => {
  const { request } = await serverFor(t);
  assert.equal((await request('/api/session', 'POST', {}, '', { Origin: 'https://attacker.invalid' })).status, 403);
  assert.equal((await request('/api/session', 'POST', {}, '', { 'X-Requested-With': '' })).status, 403);
  assert.equal((await request('/api/session', 'POST', {}, '', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
});
test('source, secrets, database, and prompt files are not served', async t => {
  const { request } = await serverFor(t);
  for (const path of ['/.env', '/server/prompts.mjs', '/server/content.mjs', '/data/verdict.sqlite', '/package.json', '/%2e%2e/server/index.mjs']) assert.equal((await request(path)).status, 404, path);
  assert.equal((await request('/')).status, 200); assert.equal((await request('/app.mjs')).status, 200); assert.equal((await request('/shared/catalog.mjs')).status, 200);
});
test('security headers prohibit inline scripts, frames, remote resource loading', async t => {
  const { request } = await serverFor(t); const r = await request('/');
  assert.match(r.response.headers.get('content-security-policy'), /script-src 'self'/);
  assert.doesNotMatch(r.response.headers.get('content-security-policy'), /unsafe-inline/);
  assert.equal(r.response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.response.headers.get('x-frame-options'), 'DENY');
});
test('access code gates new sessions but is not stored in game JSON', async t => {
  const { request } = await serverFor(t, { overrides: { accessCode: 'private-test-access-code' } });
  assert.equal((await request('/api/health')).body.requiresAccessCode, true);
  assert.equal((await request('/api/session', 'POST', {})).status, 401);
  assert.equal((await request('/api/session', 'POST', { accessCode: 'wrong' })).status, 401);
  const start = await request('/api/session', 'POST', { accessCode: 'private-test-access-code' });
  assert.equal(start.status, 201); assert.doesNotMatch(JSON.stringify(start.body), /private-test-access-code/);
});
test('export has no internal audit data; deletion removes state and clears cookie', async t => {
  const { request } = await serverFor(t); const start = await request('/api/session', 'POST', {});
  const exported = await request('/api/export', 'GET', undefined, start.cookie);
  assert.equal(exported.status, 200); assert.match(exported.response.headers.get('content-disposition'), /attachment/);
  assert.doesNotMatch(JSON.stringify(exported.body), /confidence|apiKey|witnessKnowledge/);
  const deleted = await request('/api/session', 'DELETE', undefined, start.cookie);
  assert.equal(deleted.status, 200); assert.match(deleted.response.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await request('/api/session', 'GET', undefined, start.cookie)).status, 401);
});
test('session limits return 429 and Retry-After', async t => {
  const { request } = await serverFor(t, { rateLimits: true });
  for (let i = 0; i < 12; i++) assert.equal((await request('/api/session', 'POST', {})).status, 201);
  const throttled = await request('/api/session', 'POST', {});
  assert.equal(throttled.status, 429); assert.equal(throttled.response.headers.get('retry-after'), '60');
});
test('rate windows refill after expiry', () => {
  const limiter = new RateLimiter(2, 100);
  assert.equal(limiter.take('a', 1), true); assert.equal(limiter.take('a', 2), true); assert.equal(limiter.take('a', 3), false);
  assert.equal(limiter.take('a', 102), true);
});
test('file-based SQLite state persists across server restarts', () => {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-store-')), path = join(temp, 'save.sqlite');
  try {
    const one = new Store(path), game = createGame(); one.create('token', game); one.close();
    const two = new Store(path); assert.equal(two.get('token').id, game.id); two.close();
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
test('expiry purges sessions and their idempotency records', () => {
  const store = new Store(); try {
    store.create('old', createGame());
    store.db.prepare('UPDATE sessions SET updated=?').run(Date.now() - 8 * 86400000);
    assert.equal(store.get('old'), null); store.purge();
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
  } finally { store.close(); }
});
test('production refuses exposed paid AI, missing origin, insecure cookies, and unsafe provider URLs', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /PUBLIC_ORIGIN/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://game.example', LLM_API_KEY: 'secret' }), /SITE_ACCESS_CODE/);
  assert.throws(() => loadConfig({ LLM_BASE_URL: 'http://example.com/v1' }), /HTTPS/);
  assert.throws(() => loadConfig({ LLM_BASE_URL: 'https://user:password@example.com/v1' }), /credentials/);
  assert.throws(() => loadConfig({ SITE_ACCESS_CODE: 'short' }), /12/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://game.example', COOKIE_SECURE: 'false' }), /Secure/);
  assert.equal(loadConfig({ NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://game.example', LLM_API_KEY: 'secret', SITE_ACCESS_CODE: 'long-private-code' }).secureCookie, true);
});
test('rate limiter bounds unique live keys without evicting active windows', () => {
  const limiter = new RateLimiter(2, 100);
  for (let i = 0; i < 10000; i++) assert.equal(limiter.take(`key-${i}`, 1), true);
  assert.equal(limiter.take('extra', 2), false);
  assert.equal(limiter.entries.size, 10000);
  assert.equal(limiter.take('key-0', 2), true);
  assert.equal(limiter.take('extra', 102), true);
  assert.equal(limiter.entries.size, 1);
});
test('startup removes expired on-disk sessions even before a new visitor arrives', () => {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-ttl-')), path = join(temp, 'save.sqlite');
  try {
    const one = new Store(path); one.create('old', createGame());
    one.db.prepare('UPDATE sessions SET updated=?').run(Date.now() - 8 * 86400000); one.close();
    const two = new Store(path);
    assert.equal(two.db.prepare('SELECT count(*) AS n FROM sessions').get().n, 0); two.close();
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
