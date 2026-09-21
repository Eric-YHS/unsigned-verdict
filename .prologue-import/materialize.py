"""Verify the conversation patch and apply exactly 19 files to its pinned base."""
import base64
import hashlib
import json
import lzma
from pathlib import Path
import subprocess
import sys

BASE = '74f6d2affdb9adbc0163b589170131f18e1c8504'
SOURCE = Path(__file__).resolve().parent
ROOT = Path.cwd()
manifest = json.loads((SOURCE / 'manifest.json').read_text())
sha256 = lambda data: hashlib.sha256(data).hexdigest()
blob_sha = lambda data: hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
parts = []
for index in range(13):
    data = (SOURCE / f'part-{index:02}.b64').read_bytes()
    if index == 2:
        # Repair only the two-byte insertion identified in the interrupted upload.
        assert blob_sha(data) == '50ec798e37f979c18165009833d692531e43a424'
        assert data.count(b'GlHNECECECUH5') == 1
        data = data.replace(b'GlHNECECECUH5', b'GlHNECECUH5')
        assert blob_sha(data) == '00d4d92f193e7b64c9f7df0182863a7a0dd032c3'
    parts.append(data)
compressed = base64.b64decode(b''.join(parts), validate=True)
assert len(compressed) == 149928
assert sha256(compressed) == manifest['compressed_sha256'], 'Transport checksum mismatch'
decoder = lzma.LZMADecompressor(memlimit=134217728)
raw = decoder.decompress(compressed, max_length=234838)
assert decoder.eof and not decoder.unused_data and len(raw) == 234837
assert sha256(raw) == manifest['raw_sha256'], 'Payload checksum mismatch'
records = json.loads(raw)
assert len(records) == 19 and [r['path'] for r in records] == manifest['paths']
assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip() == BASE
pending = []
for record in records:
    rel = Path(record['path'])
    assert not rel.is_absolute() and '..' not in rel.parts
    target = ROOT / rel
    assert not target.is_symlink()
    if sys.argv[1] == 'verify':
        assert sha256(target.read_bytes()) == record['after'], str(rel)
        continue
    if record['before'] is None:
        assert not target.exists(), f'New path already exists: {rel}'
        before = b''
    else:
        before = target.read_bytes()
        assert sha256(before) == record['before'], f'Base mismatch: {rel}'
    if 'text' in record:
        after = record['text'].encode('utf-8')
    elif 'base64' in record:
        after = base64.b64decode(record['base64'], validate=True)
    else:
        text = before.decode('utf-8')
        edits = record['edits']
        previous_end = 0
        for start, end, replacement in edits:
            assert previous_end <= start <= end <= len(text)
            assert isinstance(replacement, str)
            previous_end = end
        for start, end, replacement in reversed(edits):
            text = text[:start] + replacement + text[end:]
        after = text.encode('utf-8')
    assert sha256(after) == record['after'], f'Applied checksum mismatch: {rel}'
    pending.append((target, after))
for target, after in pending:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(after)
(SOURCE / 'paths.txt').write_text('\n'.join(manifest['paths']) + '\n')
if sys.argv[1] == 'verify':
    subprocess.run(['git', 'add', '--pathspec-from-file=' + str(SOURCE / 'paths.txt')], check=True)
    staged = subprocess.check_output(['git', 'diff', '--cached', '--name-only', BASE], text=True).splitlines()
    assert sorted(staged) == sorted(manifest['paths']), 'Unexpected staged file'
    subprocess.run(['git', 'diff', '--cached', '--check'], check=True)
    subprocess.run(['git', 'diff', '--exit-code'], check=True)
    assert not subprocess.check_output(['git', 'ls-files', '--others', '--exclude-standard'], text=True).strip()
print(f'{sys.argv[1]}: 19 files and complete transfer hashes verified')
for record in records:
    print(record['path'], record['after'])
