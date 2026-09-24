"""One-time, baseline-checked integration. Not shipped in the runtime."""
from pathlib import Path
import subprocess
ROOT=Path.cwd()
BASE='ead7c0764d016165bec20b22be26fb3a14db0d65'
assert subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()==BASE,'Base changed; reconcile first'
expected={
 'public/cinema.mjs':'814149c7641d1bb8b47b55344e1151218a2a93fb',
 'server/http.mjs':'a6349bcb58eb9ffe3da87ac50299a9b0d542082d',
 'tests/e2e/smoke.py':'75e5469c2fbd74d977874a02605b40d871bfbf15',
 'tests/e2e/story_alignment.py':'0decb233e808268935aefcfea8b308611133d5a0',
 'tests/e2e/animation.py':'b61636827617a7beb2eddd70573e5ff2f67bb107',
 '.github/workflows/ci.yml':'d7c3617f4e33bfe1ae9592da6b00cbfafd3cb086',
}
for file,sha in expected.items():
 assert subprocess.check_output(['git','hash-object',file],text=True).strip()==sha,file+' does not match reviewed baseline'
def replace(s,old,new,n=1):
 assert s.count(old)==n,'Anchor mismatch: '+old[:100]
 return s.replace(old,new)
p=ROOT/'public/cinema.mjs';s=p.read_text()
s="import { CharacterStage, characterStageView } from './character-stage.mjs';\nimport { PERFORMANCE_MS, castFor } from './character-motion.mjs';\n"+s
start=s.index('    <div class="cinema-stage"')
end=s.index('    <header class="cinema-caption"',start)
s=s[:start]+'''    <div class="cinema-stage" aria-hidden="true"><div class="cinema-camera">${characterStageView(shot)}</div><div class="cinema-shade"></div></div>
'''+s[end:]
start=s.index("    ${speaker === 'doctor' && actor ?")
end=s.index("    ${shot.kind === 'lens' ?",start)
s=s[:start]+s[end:]
s=replace(s,'  cursorPersistent = true;','''  cursorPersistent = true;
  rig = null;
  performanceMs = 0;
  performanceShot = null;
  lastPerformance = null;
  enteringActors = [];
  resetPerformance(shot = this.playback.current, ms = 0) {
    this.performanceShot = shot?.id || null;
    this.performanceMs = Math.max(0, Math.min(PERFORMANCE_MS, Number.isFinite(ms) ? ms : 0));
  }
  paintPerformance() {
    this.rig?.paint(this.active ? this.performanceMs : PERFORMANCE_MS, {
      speaking: this.active && !this.playback.lineComplete && !this.paused && !this.busy && !this.suspended && !this.readingQuote && !this.win.document.hidden,
      revealed: this.playback.revealed, reduced: this.reduced,
    });
  }''')
s=replace(s,'    if (changed) {','''    if (changed) {
      if (this.performanceShot !== this.playback.current?.id || story !== this.playback.story) {
        const restore = !options.fresh && story !== this.playback.story && saved?.story === this.playback.story && saved?.motionShot === this.playback.current?.id;
        this.resetPerformance(this.playback.current, restore ? saved.motionMs : 0);
      }''')
s=replace(s,"{ ...this.playback.serialize(), ...(this.manualSegment && this.active ? { manual: true } : {}) }", "{ ...this.playback.serialize(), motionShot: this.performanceShot, motionMs: Math.round(this.performanceMs), ...(this.manualSegment && this.active ? { manual: true } : {}) }")
s=replace(s,'    this.manualSegment = this.active; this.refreshAuto(); this.persist();','    this.resetPerformance(); this.lastPerformance = null;\n    this.manualSegment = this.active; this.refreshAuto(); this.persist();')
s=replace(s,'    this.detach(); this.playback.clear(); this.auto = false;', '    this.detach(); this.playback.clear(); this.resetPerformance(); this.lastPerformance = null; this.auto = false;')
s=replace(s,'    this.cancel(); this.auto = false; this.readingQuote = false; this.root = null;', '    this.cancel(); this.rig?.dispose(); this.rig = null; this.auto = false; this.readingQuote = false; this.root = null;')
s=replace(s,'      frame.innerHTML = frameView(shot, this.portrait); this.renderedShot = shot.id;', '''      if (this.performanceShot !== shot.id) this.resetPerformance(shot);
      if (this.lastPerformance?.id !== shot.id) {
        const previous = this.lastPerformance;
        this.enteringActors = castFor(shot).filter(a => !previous || previous.sceneKey !== shot.sceneKey || !castFor(previous).some(p => p.id === a.id)).map(a => a.id);
        this.lastPerformance = shot;
      }
      this.rig?.dispose();
      frame.innerHTML = frameView(shot, this.portrait); this.renderedShot = shot.id;
      this.rig = new CharacterStage(frame, shot, { enteringActors: this.enteringActors });''')
s=replace(s,"    root.querySelector('#cinema-line').textContent", "    this.paintPerformance();\n    root.querySelector('#cinema-line').textContent")
s=replace(s,'      if (!this.playback.lineComplete) {','''      const previousMs = this.performanceMs;
      this.performanceMs = Math.min(PERFORMANCE_MS, this.performanceMs + dt);
      this.paintPerformance();
      if (previousMs < PERFORMANCE_MS && this.performanceMs === PERFORMANCE_MS) this.persist();
      if (!this.playback.lineComplete) {''')
s=replace(s,'        if (this.dwell >= wait)', '        if (this.dwell >= wait && this.performanceMs >= PERFORMANCE_MS)')
s=replace(s,'      if (!this.playback.lineComplete || this.auto) this.schedule();','      if (!this.playback.lineComplete || this.auto || this.performanceMs < PERFORMANCE_MS) this.schedule();')
p.write_text(s)
p=ROOT/'server/http.mjs';s=p.read_text();s=replace(s,'["/cinema.mjs",','["/character-motion.mjs", "/character-stage.mjs", "/cinema.mjs",');p.write_text(s)
p=ROOT/'tests/e2e/smoke.py';s=p.read_text()
anchor="            cinema_model = (ROOT / 'public/cinema-model.mjs').read_text().replace('export ', '')"
new='''            motion_source = (ROOT / 'public/character-motion.mjs').read_text().replace('export ', '')
            stage_source = '\\n'.join(line for line in (ROOT / 'public/character-stage.mjs').read_text().splitlines() if not line.startswith('import ')).replace('export ', '')
            rig_module = 'const { CharacterStage, characterStageView, PERFORMANCE_MS, castFor } = (() => { const { ACTORS, PERFORMANCE_MS, performanceFor, castFor, samplePose, samplePov, mouthFor, clamp } = (() => {' + motion_source + ';return { ACTORS, PERFORMANCE_MS, performanceFor, castFor, samplePose, samplePov, mouthFor, clamp };})();' + stage_source + ';return {CharacterStage,characterStageView,PERFORMANCE_MS,castFor};})();'
'''+anchor
s=replace(s,anchor,new)
s=replace(s,'{cinema_model}\\n{cinema_module}', '{cinema_model}\\n{rig_module}\\n{cinema_module}')
p.write_text(s)
p=ROOT/'tests/e2e/animation.py';s=p.read_text();s=replace(s,"expect(self.page.locator('.cinema-evidence-prop')).to_be_visible()", "expect(self.page.locator('[data-pov=read]')).to_be_visible()\n        expect(self.page.locator('[data-pov-book]')).to_be_visible()")
p.write_text(s)
p=ROOT/'tests/e2e/story_alignment.py';s=p.read_text();start=s.index('    def test_design_07_');end=s.index('    def test_design_08_',start)
s=s[:start]+'''    def test_design_07_background_is_still_while_character_gestures_are_independent(self):
        self.page.emulate_media(reduced_motion='no-preference'); self.start()
        camera=self.page.locator('.cinema-camera')
        first=camera.evaluate('e=>getComputedStyle(e).transform')
        self.page.wait_for_timeout(800)
        self.assertEqual(camera.evaluate('e=>getComputedStyle(e).transform'),first)
        self.assertEqual(camera.evaluate('e=>e.getAnimations().length'),0)
        for _ in range(24):
            if self.page.locator('[data-rig-actor=doctor][data-clip=write]').count(): break
            self.page.locator('[data-cinema=next]').click()
        arm=self.page.locator('[data-rig-actor=doctor] [data-bone=lowerR]')
        expect(arm).to_be_visible()
        first=arm.get_attribute('transform'); self.page.wait_for_timeout(500)
        self.assertNotEqual(first,arm.get_attribute('transform'))
        self.page.locator('[data-cinema=pause]').click()
        frozen=arm.get_attribute('transform'); self.page.wait_for_timeout(350)
        self.assertEqual(frozen,arm.get_attribute('transform'))
        self.assertEqual(self.page.locator('#cinema').evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length"),0)
        self.assertEqual(self.snapshot()['revision'],0)

'''+s[end:];p.write_text(s)
p=ROOT/'.github/workflows/ci.yml';s=p.read_text();s=replace(s,'      - name: Browser tests must not modify tracked files', '''      - name: Articulated character animations and actual joint motion
        run: python tests/e2e/character_animation.py
      - name: Character animations with offline response-loss bridge
        run: python tests/e2e/character_animation.py
        env:
          VERDICT_OFFLINE_BRIDGE: '1'
      - name: Browser tests must not modify tracked files''');p.write_text(s)
# Current documentation, not rewriting original sources/historical validation reports.
p=ROOT/'README.md';s=p.read_text();s+='''

## 角色动画（2026-09-24）

剧情舞台使用可交互的 **2D 分层骨骼角色动画**，而非整张人物贴图或背景缩放。
人物的肩/肘/腕、髋/膝/踝、头部和面部独立驱动；医生记录、沉思、拒签，
Rochester 指责，仆人犹疑/作证与第一人称翻日记等动作接入已确认剧情。
所有动作服从同一播放时钟、暂停、减少动态、引用阅读和网络忙态。
实现、范围与测试命令见 [角色动画说明](docs/CHARACTER_ANIMATION.md)。
''';p.write_text(s)
print('Integrated reviewed base:',BASE)
