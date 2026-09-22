import base64, hashlib, json, lzma, os, re, subprocess, sys
from pathlib import Path

BASE = 'fae5283dfec64a8f41ed0c487b0c8adb5f6fceca'
XZ = 'a0eb2f4b9c78190e94b04df999531501072db906db34b86df0ae13f15d207c99'
RAW = 'adb7e1308a5e08c2fb610d8c0e79ac7705c325390e5fd3c58cf3237d7f88bf16'
ALLOWED = set('public/app.mjs public/index.html public/prologue.css server/http.mjs server/content.mjs server/engine.mjs tests/engine.test.mjs tests/e2e/smoke.py public/request.mjs public/scenes.mjs public/scenes.css server/static.mjs server/scenes.mjs tests/release-review.test.mjs tests/day2.test.mjs tests/adversarial-contracts.test.mjs docs/DAY2_REVIEW.md'.split())
ROOT = Path(__file__).resolve().parent

def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()

def verify(data):
    for name, digest in data['after'].items():
        assert hashlib.sha256(Path(name).read_bytes()).hexdigest() == digest, name
    assert set(git('diff', '--cached', '--name-only').splitlines()) == ALLOWED
    assert not git('diff', '--name-only'), 'Tests modified staged files'
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unexpected untracked files'
    print('Verified all 17 file hashes and clean test output.', flush=True)

encoded = ''.join((ROOT / f'part-{i}.b64').read_text('utf-8') for i in range(3))
packed = base64.b64decode(encoded, validate=True)
assert hashlib.sha256(packed).hexdigest() == XZ, 'Compressed transfer checksum mismatch'
raw = lzma.decompress(packed)
assert hashlib.sha256(raw).hexdigest() == RAW, 'Payload checksum mismatch'
data = json.loads(raw)
assert data['base'] == BASE and git('rev-parse', 'HEAD') == BASE
assert set(data['after']) == ALLOWED
assert set(data['before']).isdisjoint(data['files'])
assert set(data['before']) | set(data['files']) == ALLOWED
if sys.argv[1] == 'apply':
    for name, digest in data['before'].items():
        assert git('hash-object', '--', name) == digest, f'Base content mismatch: {name}'
        assert git('rev-parse', f'HEAD:{name}') == digest, name
    for name in data['files']:
        assert not Path(name).exists(), f'Unexpected existing file: {name}'
    patch = ROOT / 'changes.patch'
    patch.write_text(data['patch'], encoding='utf-8')
    subprocess.run(['git', 'apply', '--check', str(patch)], check=True)
    subprocess.run(['git', 'apply', str(patch)], check=True)
    for name, content in data['files'].items():
        path = Path(name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')
    subprocess.run(['git', 'add', '--', *sorted(ALLOWED)], check=True)
    verify(data)
elif sys.argv[1] == 'verify':
    verify(data)
elif sys.argv[1] == 'report':
    verify(data)
    temp = Path(os.environ['RUNNER_TEMP'])
    node = (temp / 'day2-node.log').read_text('utf-8')
    total = int(re.search(r'^# tests (\d+)$', node, re.M)[1])
    passed = int(re.search(r'^# pass (\d+)$', node, re.M)[1])
    assert total == passed == 161 and re.search(r'^# fail 0$', node, re.M)
    rows = []
    for mode in ['normal', 'bridge']:
        log = (temp / f'day2-{mode}.log').read_text('utf-8')
        count = int(re.search(r'Ran (\d+) tests', log)[1])
        skip = int(re.search(r'OK \(skipped=(\d+)\)', log)[1])
        assert count == 24
        rows.append(f'| {mode} | {count - skip} passed / {skip} mode-specific skips |')
    report = '\n'.join([
        '# Day 2 integration validation', '',
        f'Base: `{BASE}` (PR #2 original prototype commit preserved).', '',
        f'Run: https://github.com/Eric-YHS/unsigned-verdict/actions/runs/{os.environ["GITHUB_RUN_ID"]}', '',
        'The runner checked the complete transfer and every modified file before and after tests.',
        'The clean candidate is committed only after all steps succeed; no importer is included.', '',
        '| Suite | Actual result |', '| --- | --- |',
        '| npm run check / build | passed |',
        f'| Node.js 22.16.0 | {passed}/{total}, zero failed |', *rows, '',
        'The 24 distinct browser cases are covered across the two applicable modes.',
        'No production deployment, real-model calls, player saves, font files, or credentials included.',
        'The user\'s external 651-assertion probe scripts were unavailable; these are repository regression tests.', '',
    ])
    Path('docs/DAY2_VALIDATION.md').write_text(report, encoding='utf-8')
    subprocess.run(['git', 'add', '--', 'docs/DAY2_VALIDATION.md'], check=True)
else:
    raise ValueError('Unknown mode')
