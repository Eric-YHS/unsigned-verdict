import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.mjs';

// Run fatal-path probes in disposable child processes, never in the test runner.
function probe(t, mode) {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-lifecycle-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const database = join(dir, 'save.sqlite'), marker = join(dir, 'closed.txt');
  const code = `
    import { createServer, get } from 'node:http';
    import { writeFileSync } from 'node:fs';
    import { Store } from './server/store.mjs';
    import { createGame } from './server/engine.mjs';
    import { installLifecycle } from './server/lifecycle.mjs';
    const mode = ${JSON.stringify(mode)};
    const store = new Store(${JSON.stringify(database)});
    const state = createGame('preview'); store.create('test-token', state);
    const originalClose = store.close.bind(store);
    store.close = () => { originalClose(); writeFileSync(${JSON.stringify(marker)}, 'closed'); };
    const server = createServer((req, res) => {
      if (mode !== 'hung-drain') setTimeout(() => {
        state.revision += 1; state.actions += 1;
        store.commit('test-token', state, 0, 'graceful', 'digest'); res.end('completed');
      }, 60);
      setTimeout(() => process.kill(process.pid, mode === 'SIGINT' ? 'SIGINT' : 'SIGTERM'), 5);
    });
    installLifecycle({ server, store, shutdownTimeoutMs: mode === 'hung-drain' ? 40 : 1000 });
    server.listen(0, '127.0.0.1', () => {
      if (mode === 'uncaughtException') setTimeout(() => { throw new Error('private-token-and-dialogue'); }, 0);
      else if (mode === 'unhandledRejection') Promise.reject(new Error('private-token-and-dialogue'));
      else get('http://127.0.0.1:' + server.address().port, { agent: false }, res => res.resume()).on('error', () => {});
    });
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(readFileSync(marker, 'utf8'), 'closed');
  const reopened = new Store(database);
  const saved = reopened.get('test-token'); reopened.close();
  return { ...result, saved };
}
for (const mode of ['uncaughtException', 'unhandledRejection']) {
  test(`${mode}: synchronous cleanup, nonzero exit, persisted save readable, no private error logging`, t => {
    const result = probe(t, mode);
    assert.equal(result.status, 1); assert.match(result.stderr, new RegExp(`\\[fatal\\] ${mode}`));
    assert.doesNotMatch(result.stderr, /private-token-and-dialogue/);
    assert.equal(result.saved.revision, 0);
  });
}
for (const mode of ['SIGTERM', 'SIGINT']) {
  test(`${mode}: healthy in-flight work drains before storage closes and exits zero`, t => {
    const result = probe(t, mode);
    assert.equal(result.status, 0); assert.equal(result.saved.revision, 1);
    assert.doesNotMatch(result.stderr, /\[fatal\]/);
  });
}
test('hung signal drain is bounded and exits nonzero after storage cleanup', t => {
  const result = probe(t, 'hung-drain');
  assert.equal(result.status, 1); assert.equal(result.saved.revision, 0);
});
