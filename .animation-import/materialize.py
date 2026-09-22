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
FOLLOWUP = {'public/cinema.css': {'before': 'eca721c18de192a3f172ce0edc054a7bb5aca9c1', 'after': 'f4a53b5f930f6c989d0f59e2c527d55d99ffbb03', 'append': '\n/* Keep the fixed-height stage inside narrow viewports: aspect-ratio must not\n   derive a wider intrinsic width from min-height on a 320px device. */\n.cinema-shot { width: 100%; }\n@media (max-width: 640px) {\n  /* The extra presentation control needs its own wrapping header row. Do not\n     hide overflow or discard navigation to make a width assertion pass. */\n  .topbar:has([data-action="presentation"]) { height: auto; min-height: 74px; flex-wrap: wrap; padding: 12px 19px; }\n  .topbar:has([data-action="presentation"]) .brand { flex-shrink: 0; }\n  .topbar:has([data-action="presentation"]) .topbar-right { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-start; gap: 8px 12px; min-width: 0; }\n  .topbar:has([data-action="presentation"]) .text-button { min-height: 44px; font-size: 11px; }\n}\n'}, 'tests/e2e/animation.py': {'before': 'acdd70d2e68a12f7d07f5e877b192c81b12a2613', 'after': '8f25bd3efe58fe3042c5a71fc8193d53801a79a1', 'replacements': [["            self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), width)\n", "            self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), width)\n            for selector in ['.cinema-shot', '[data-action=presentation]', '[data-action=open-prologue]', '[data-action=export]']:\n                box = self.page.locator(selector).bounding_box()\n                self.assertIsNotNone(box, selector)\n                self.assertGreaterEqual(box['x'], 0, selector)\n                self.assertLessEqual(box['x'] + box['width'], width, selector)\n", 1]]}, 'docs/ANIMATION_REFACTOR.md': {'before': 'e08c8927b337f8535d4d5fac83e3e1f933a1a2d9', 'after': '8591f1458cdeb0a80b2abb1a7f58c05cf0e03331', 'append': '\n### 窄屏验收修复\n\n首轮集成运行 35690258111 在 320px 屏幕报告正文宽度 328px。定位到新增模式按钮让顶栏超宽，同时舞台最小高度与 aspect-ratio 可能推导出过宽舞台。顶栏改为真实换行，舞台明确占父容器宽度；没有用 body overflow-x:hidden 掩盖问题。原零横向溢出断言保留，并额外检查舞台和关键顶栏控件均在视口内。\n'}}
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
 # Follow-up to the measured 320px failure; all original assertions remain.
 for name,item in FOLLOWUP.items():
  assert name in after and after[name]==item['before'],f'Unexpected follow-up base: {name}'
  path=Path(name);text=path.read_text()+item.get('append','')
  for old,new,count in item.get('replacements',[]):
   assert text.count(old)==count; text=text.replace(old,new)
  assert blob(text.encode())==item['after'],f'Follow-up checksum mismatch: {name}'
  path.write_text(text);after[name]=item['after']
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
