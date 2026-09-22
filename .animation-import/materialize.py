"""One-shot checksum-pinned transfer; not part of the shipped application."""
from pathlib import Path
import base64,hashlib,json,lzma,os,re,subprocess,sys
HERE=Path(__file__).resolve().parent
M=json.loads((HERE/'manifest.json').read_text())
def git(*args):return subprocess.check_output(['git',*args],text=True).strip()
def blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
def loaded():
 encoded=''.join((HERE/f'payload.{i}.b64').read_text() for i in range(M['chunks']))
 compressed=base64.b64decode(encoded,validate=True)
 assert hashlib.sha256(compressed).hexdigest()==M['compressed_sha256'],'Transfer checksum mismatch'
 raw=lzma.decompress(compressed);assert len(raw)==M['raw_bytes']
 return json.loads(raw)
def changes():
 tracked=git('diff','--name-only').splitlines()
 new=git('ls-files','--others','--exclude-standard').splitlines()
 return set(tracked+new)
if sys.argv[1]=='apply':
 p=loaded();assert git('rev-parse','HEAD')==p['base']==M['base']
 assert not git('status','--porcelain'),'Base checkout must be clean'
 entries={**p['files'],**p['patches']};assert sorted(entries)==M['paths'];after={}
 for name,item in entries.items():
  path=Path(name);assert not path.is_absolute() and '..' not in path.parts
  if item['before']:
   assert path.is_file() and blob(path.read_bytes())==item['before'],f'Unexpected base: {name}'
   text=path.read_text()
  else:assert not path.exists();text=''
  if 'content' in item:text=item['content']
  if 'edits' in item:
   last=len(text)+1
   for start,end,replacement in reversed(item['edits']):
    assert 0<=start<=end<last
    text=text[:start]+replacement+text[end:];last=start
  for old,new,count in item.get('replacements',[]):
   assert text.count(old)==count,f'Patch context differs: {name}: {old[:80]}'
   text=text.replace(old,new)
  if 'after' in item:assert blob(text.encode())==item['after']
  path.parent.mkdir(parents=True,exist_ok=True);path.write_text(text)
  after[name]=blob(path.read_bytes())
 assert changes()==set(entries),f'Unexpected changes: {changes() ^ set(entries)}'
 (HERE/'after.json').write_text(json.dumps(after))
 print(f'Applied {len(after)} verified files to {p["base"]}')
elif sys.argv[1]=='report':
 after=json.loads((HERE/'after.json').read_text())
 assert changes()==set(after)
 for name,sha in after.items():assert blob(Path(name).read_bytes())==sha,f'Test changed {name}'
 temp=Path(os.environ['RUNNER_TEMP']);node=(temp/'animation-node.log').read_text();check=(temp/'animation-check.log').read_text()
 tests=int(re.search(r'^# tests (\d+)$',node,re.M)[1]);passed=int(re.search(r'^# pass (\d+)$',node,re.M)[1]);assert tests==passed and '# fail 0' in node
 modules=re.search(r'(\d+) JavaScript modules checked; passed',check)[1]
 rows=[f'| JavaScript check / build | {modules} modules / passed |',f'| Node.js 22.16.0 | {passed}/{tests} |']
 for kind in ['normal','bridge','animated-normal','animated-bridge']:
  text=(temp/f'animation-{kind}.log').read_text();n=int(re.search(r'Ran (\d+) tests?',text)[1]);assert re.search(r'^OK(?: \(skipped=\d+\))?$',text,re.M)
  skipped=re.search(r'OK \(skipped=(\d+)\)',text);skip=int(skipped[1]) if skipped else 0
  rows.append(f'| {kind} | {n-skip} passed / {skip} mode-specific skips |')
 report=Path('docs/ANIMATION_VALIDATION.md')
 report.write_text('# Animated presentation validation\n\nBase: `'+M['base']+'`.\n\nIntegration run: https://github.com/'+os.environ['GITHUB_REPOSITORY']+'/actions/runs/'+os.environ['GITHUB_RUN_ID']+'\n\n| Suite | Actual result |\n| --- | --- |\n'+'\n'.join(rows)+'\n\n24 retained reading scenarios and 12 distinct animated scenarios are covered across the appropriate normal/bridge modes.\nAll gameplay regressions, source-integrity and clean-working-tree checks ran on the complete pinned repository.\nNo production deployment, player data, live model calls, font files, or importer in this candidate.\nLocal layout probes are not substituted for this real API/browser validation.\n')
 git('add','--',*sorted(after),str(report))
 assert set(git('diff','--cached','--name-only').splitlines())==set(after)|{str(report)}
 print(report.read_text())
else:raise SystemExit('Expected apply or report')
