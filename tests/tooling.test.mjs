import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('Git publishing helper: local-only rewritten remote, new branch, no overwrite or default-branch mutation', () => {
  const temp = mkdtempSync(join(tmpdir(), 'verdict-publish-test-'));
  // The URL is rewritten to a LOCAL temporary bare repository. No GitHub access,
  // real credentials, real remote writes, or network calls occur in this test.
  const remote = join(temp, 'remote.git'), seed = join(temp, 'seed'), global = join(temp, 'gitconfig'), trace = join(temp, 'git-trace.log');
  const env = { ...process.env, HOME: temp, GIT_CONFIG_GLOBAL: global, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_TRACE: trace };
  function git(...args) {
    const r = spawnSync('git', args, { cwd: temp, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); return r.stdout.trim();
  }
  function publish(...args) { return spawnSync(process.execPath, ['scripts/publish.mjs', '--repo', 'https://github.com/verdict-fixture/local-only.git', ...args], { cwd: ROOT, env, encoding: 'utf8', timeout: 15000 }); }
  try {
    writeFileSync(global, '');
    git('config', '--global', 'user.name', 'Local Test Fixture');
    git('config', '--global', 'user.email', 'test@local.invalid');
    // Temporary repositories must not spawn detached maintenance during cleanup.
    git('config', '--global', 'gc.auto', '0');
    git('config', '--global', 'maintenance.auto', 'false');
    git('config', '--global', 'receive.autogc', 'false');
    git('config', '--global', `url.${remote}.insteadOf`, 'https://github.com/verdict-fixture/local-only.git');
    git('init', '--bare', remote); mkdirSync(seed); git('-C', seed, 'init', '-b', 'main');
    writeFileSync(join(seed, 'README.md'), 'Existing project; must not be overwritten.\n');
    git('-C', seed, 'add', '.'); git('-C', seed, 'commit', '-m', 'Initial fixture');
    git('-C', seed, 'remote', 'add', 'origin', remote); git('-C', seed, 'push', '-u', 'origin', 'main');
    git('--git-dir', remote, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    const before = git('--git-dir', remote, 'rev-parse', 'main');
    const pushed = publish('--branch', 'feat/local-test');
    assert.equal(pushed.status, 0, pushed.stderr); assert.match(pushed.stdout, /Pushed/);
    assert.match(readFileSync(trace, 'utf8'), /git clone --no-local -- https:\/\/github\.com\/verdict-fixture\/local-only\.git/);
    // Exercise subsequent clones after loose objects are packed, without a race
    // or background child. All refusal assertions below must remain unchanged.
    git('--git-dir', remote, 'repack', '-ad');
    git('--git-dir', remote, 'fsck', '--full');
    assert.equal(git('--git-dir', remote, 'rev-parse', 'main'), before);
    const files = git('--git-dir', remote, 'ls-tree', '-r', '--name-only', 'feat/local-test').split('\n');
    assert.ok(files.includes('unsigned-verdict/public/app.mjs'));
    assert.ok(files.includes('unsigned-verdict/README.md'));
    assert.ok(files.includes('unsigned-verdict/tests/tooling.test.mjs'));
    assert.ok(!files.some(path => /(?:^|\/)(data|dist|node_modules|__pycache__)(?:\/|$)/.test(path)));
    assert.ok(!files.includes('unsigned-verdict/.env'));
    assert.equal(git('--git-dir', remote, 'show', 'feat/local-test:README.md'), 'Existing project; must not be overwritten.');
    const repeated = publish('--branch', 'feat/local-test');
    assert.notEqual(repeated.status, 0); assert.match(repeated.stderr, /already exists/);
    const overwrite = publish('--branch', 'feat/no-overwrite', '--directory', '.');
    assert.notEqual(overwrite.status, 0); assert.match(overwrite.stderr, /Existing path/);
    assert.equal(git('--git-dir', remote, 'ls-remote', '--heads', remote, 'refs/heads/feat/no-overwrite'), '');
    const dry = publish('--branch', 'feat/dry-test', '--dry-run');
    assert.equal(dry.status, 0, dry.stderr); assert.match(dry.stdout, /nothing pushed/);
    assert.equal(git('--git-dir', remote, 'ls-remote', '--heads', remote, 'refs/heads/feat/dry-test'), '');
    assert.equal(git('--git-dir', remote, 'rev-parse', 'main'), before);
    git('--git-dir', remote, 'fsck', '--full');
  } finally { rmSync(temp, { recursive: true, force: true }); }
});

test('live intent evaluation is opt-in and no-op without --live', () => {
  const r = spawnSync(process.execPath, ['scripts/eval-intents.mjs'], { cwd: ROOT, env: { ...process.env, LLM_API_KEY: '' }, encoding: 'utf8' });
  assert.equal(r.status, 0); assert.match(r.stdout, /No API calls made/);
});
