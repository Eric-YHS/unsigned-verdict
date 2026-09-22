from pathlib import Path
import hashlib
import sys

root = Path(sys.argv[1]).resolve()
source = Path(__file__).resolve().parent

def edit(name, changes):
    path = root / name
    text = path.read_text(encoding='utf-8')
    for old, new in changes:
        count = text.count(old)
        if count != 1:
            raise RuntimeError(f'{name}: expected one patch anchor, got {count}: {old[:90]!r}')
        text = text.replace(old, new, 1)
    path.write_text(text, encoding='utf-8')

for src, dest in [('unit.mjs', 'tests/cinema-followup.test.mjs'), ('browser.py', 'tests/e2e/playback_review.py')]:
    (root / dest).write_bytes((source / src).read_bytes())
if '--tests-only' in sys.argv:
    raise SystemExit(0)

expected = {
 'public/app.mjs': 'c6d2ea252a7112013d164e71a29d194b77e4c489',
 'public/cinema.mjs': 'bf91f264c674abeca0a12f35884811809cb9dc55',
 'public/cinema.css': 'f7949f07b18c8e43d58ab71a72679d804c7dd852',
 'public/styles.css': '184ee4078a4edffc750b04cc1cc36d51fc36c19f',
 'public/scenes.css': 'd29be4ce07f6ecde9116ba5675bf275c85f1cb11',
 'tests/e2e/animation.py': '51151ca7a6297113c14942ad81f4191611bbc91b',
 '.github/workflows/ci.yml': '510c0517e3dc1b227fe08321b5f9dec0d2a6042d',
}
for name, sha in expected.items():
    data = (root / name).read_bytes()
    actual = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
    if actual != sha:
        raise RuntimeError(f'Refusing to patch an unexpected version of {name}: {actual}')

edit('public/cinema.mjs', [
 ('  autoAdvance = false;\n', '  autoAdvance = false;\n  manualSegment = false; // A replay/local override, never the persistent preference.\n  readingQuote = false;\n'),
 ('this.autoAdvance && this.active && !this.paused', 'this.autoAdvance && !this.manualSegment && !this.readingQuote && this.active && !this.paused'),
 ('''    const changed = this.playback.sync(state, { saved: cRead(this.storage, CURSOR_KEY), ...options });
    if (changed) { this.elapsed = 0; this.dwell = 0; this.persist(); }''', '''    const saved = cRead(this.storage, CURSOR_KEY), story = this.playback.story, wasActive = this.active;
    const changed = this.playback.sync(state, { saved, ...options });
    if (changed) {
      if (story !== this.playback.story) {
        this.manualSegment = !options.fresh && saved?.story === this.playback.story && saved?.shot === this.playback.current?.id && saved?.manual === true && this.active;
      } else if (!wasActive || !this.active) this.manualSegment = false;
      this.elapsed = 0; this.dwell = 0; this.persist();
    }'''),
 ('''  persist() { if (!this.playback.story) return; this.cursorPersistent = cWrite(this.storage, CURSOR_KEY, this.playback.serialize()); }''', '''  persist() {
    if (!this.playback.story) return;
    this.cursorPersistent = cWrite(this.storage, CURSOR_KEY, { ...this.playback.serialize(), ...(this.manualSegment && this.active ? { manual: true } : {}) });
  }
  replay({ ending = false } = {}) {
    if (this.busy) return;
    this.cancel(); this.elapsed = 0; this.dwell = 0;
    if (ending) this.playback.replayEnding(); else this.playback.replayScene();
    this.manualSegment = this.active; this.refreshAuto(); this.persist();
  }
  setQuoteFocus(value) {
    if (this.readingQuote === value) return;
    this.readingQuote = value; this.cancel(); this.dwell = 0;
    this.refreshAuto(); this.draw(); this.schedule();
  }'''),
 ('''this.playback.clear(); this.auto = false; this.lastAnnounced = null;''', '''this.playback.clear(); this.auto = false; this.manualSegment = false; this.lastAnnounced = null;'''),
 ('''this.auto = false; this.root = null; this.renderedShot = null;''', '''this.auto = false; this.readingQuote = false; this.root = null; this.renderedShot = null;'''),
 ('''    root.dataset.playing = String(this.active); root.dataset.auto = String(this.auto);''', '''    root.dataset.playing = String(this.active && !this.busy); root.dataset.auto = String(this.auto);
    root.dataset.state = this.busy ? 'waiting' : this.suspended || this.win.document.hidden ? 'suspended' : !this.active ? 'idle' : this.paused ? 'paused' : this.manualSegment ? 'manual' : this.reduced ? 'reduced' : 'playing';
    root.setAttribute('aria-busy', String(this.busy));
    root.querySelector('#cinema-request-state').hidden = !this.busy;
    root.querySelector('#cinema-frame').tabIndex = this.busy ? -1 : 0;'''),
 ('''    const auto = root.querySelector('[data-cinema=auto]');''', '''    const manual = root.querySelector('[data-cinema=manual]');
    manual.setAttribute('aria-pressed', String(this.manualSegment));
    manual.textContent = this.manualSegment ? '本段手动：开（A）' : '本段手动：关（A）';
    manual.disabled = !this.active || !this.autoAdvance || this.busy || this.reduced;
    root.querySelector('[data-cinema-reference]').disabled = !shot.quotes.length || this.busy;
    const auto = root.querySelector('[data-cinema=auto]');'''),
 (''' + (this.autoAdvance ? ' 自动偏好已开启''', ''' + (this.manualSegment ? ' 本段按你的节奏手动播放；A 可切换，自动偏好不变。' : '') + (this.readingQuote ? ' 正在查看本句引用，自动推进暂缓。' : '') + (this.autoAdvance ? ' 自动偏好已开启'''),
 ('''|| this.suspended || this.reduced || this.win.document.hidden) return;''', '''|| this.suspended || this.readingQuote || this.reduced || this.win.document.hidden) return;'''),
 ('''    if (action === 'replay') { this.playback.replayScene(); this.auto = false; }''', '''    if (action === 'replay') this.replay();
    if (action === 'manual' && this.active && this.autoAdvance && !this.reduced) {
      this.manualSegment = !this.manualSegment;
      this.announce?.(this.manualSegment ? '本段改为手动播放，自动偏好不变。' : '本段恢复自动偏好。');
    }'''),
 ('''    if (!this.active) this.auto = false;''', '''    if (!this.active) { this.auto = false; this.manualSegment = false; }'''),
 ('''    if (action === 'auto' && !this.reduced) { this.autoAdvance = !this.autoAdvance; if (this.autoAdvance) this.paused = false; }''', '''    if (action === 'auto' && !this.reduced) {
      this.autoAdvance = !this.autoAdvance;
      if (this.autoAdvance) { this.paused = false; this.manualSegment = false; }
    }'''),
 ('''    root.querySelector('#cinema-status').textContent =''', '''    root.querySelectorAll('button').forEach(button => {
      if (this.busy) button.disabled = true;
      button.tabIndex = button.disabled ? -1 : 0;
      button.setAttribute('aria-disabled', String(button.disabled));
    });
    root.querySelector('#cinema-status').textContent ='''),
 ('''aria-keyshortcuts="Space Enter"></div>''', '''aria-keyshortcuts="Space Enter A"></div>
    <div id="cinema-request-state" class="cinema-request-state" role="status" hidden><strong>正在等待回应</strong><p>本轮尚未由服务端确认，演出和操作已暂停；不会预演结果。</p></div>
    <nav class="cinema-quick-controls" aria-label="阅读与播放快捷入口">
      <button type="button" data-cinema="auto" aria-pressed="false">自动播放：关</button>
      <button type="button" data-action="presentation">阅读模式</button>
      <button type="button" data-cinema-reference aria-controls="cinema-quotes" disabled>本句引用</button>
    </nav>'''),
 ('''<div id="cinema-quotes"></div>''', '''<div id="cinema-quotes" role="group" aria-label="本句来源引用"></div>'''),
 ('''      <button type="button" data-cinema="auto" aria-pressed="false">自动播放</button>''', '''      <button type="button" data-cinema="manual" aria-keyshortcuts="A" aria-pressed="false">本段手动：关（A）</button>'''),
 ('''舞台聚焦时，空格或 Enter 显示整句，再按进入下一句；跳过只结束演出，不消耗行动。''', '''舞台聚焦时，空格或 Enter 显示整句，再按进入下一句。舞台或演出控件聚焦时，A 切换本段手动播放，不改变自动偏好。Tab 可直达自动播放、阅读模式和本句引用；跳过不消耗行动。'''),
])

edit('public/app.mjs', [
 ('''let presentation = presentationMode(cinemaStorage), cinemaDrawer = null;''', '''let presentation = presentationMode(cinemaStorage), cinemaDrawer = null, citationReturn = null;'''),
 ('''function header(inGame = false) {''', '''function header(inGame = false, cinema = false) {'''),
 ('''${inGame ? `<button class="text-button" data-action="presentation">${presentation === 'cinema' ? '阅读模式' : '动画模式'}</button>` +''', '''${inGame ? (cinema ? '' : `<button class="text-button" data-action="presentation">${presentation === 'cinema' ? '阅读模式' : '动画模式'}</button>`) +'''),
 ('''  return `${header(true)}${errorBox()}${game.notice ? `<div class="notice-banner" role="status">${escape(game.notice)}</div>` : ''}''', '''  return `${header(true, true)}${errorBox()}${game.notice ? `<div class="notice-banner" role="status">${escape(game.notice)}</div>` : ''}'''),
 ('''const attrs = ['data-action', 'data-id', 'data-cinema',''', '''const attrs = ['data-quote', 'data-cinema-reference', 'data-action', 'data-id', 'data-cinema','''),
 ('''  return { scope, selector, index:''', '''  return { scope, selector, quote: el.hasAttribute('data-quote'), shot: el.closest('#cinema') ? $('[data-shot]')?.dataset.shot : null, index:'''),
 ('''  if (!saved || (cinemaDrawer && saved.scope !== '#cinema-drawer')) return false;''', '''  if (!saved || (cinemaDrawer && saved.scope !== '#cinema-drawer') || (saved.quote && saved.shot && saved.shot !== $('[data-shot]')?.dataset.shot)) return false;'''),
 ('''function rememberFocus() {
  const el = document.activeElement;''', '''function rememberFocus(el = document.activeElement) {'''),
 ('''function focusCurrentView() {''', '''function focusReferenceFallback() {
  const selectors = presentation === 'cinema' ? ['[data-cinema-reference]:not(:disabled)', '[data-cinema-drawer=journal]'] : ['#transcript', '#story-content', '#tab-journal'];
  for (const selector of selectors) if (focusElement($(selector))) return;
}
function focusCurrentView() {'''),
 ('''    else if (savedFocus && !restoreFocus(savedFocus) && !cinemaDrawer) focusCurrentView();''', '''    else if (savedFocus && !restoreFocus(savedFocus) && !cinemaDrawer) {
      if (savedFocus.quote) focusReferenceFallback(); else focusCurrentView();
    }'''),
 ('''  const drawer = $('#cinema-drawer');''', '''  document.querySelectorAll('#app :disabled, #app [aria-disabled="true"]').forEach(el => { el.tabIndex = -1; });
  const drawer = $('#cinema-drawer');'''),
 ('''  const previous = cinemaDrawer; cinemaDrawer = null; render();
  document.querySelector(`[data-cinema-drawer="${previous}"]`)?.focus({ preventScroll: true });''', '''  const previous = cinemaDrawer, reference = citationReturn;
  cinemaDrawer = null; citationReturn = null; render();
  if (reference) { if (!restoreFocus(reference)) focusReferenceFallback(); }
  else document.querySelector(`[data-cinema-drawer="${previous}"]`)?.focus({ preventScroll: true });'''),
 ('''  if (presentation === 'cinema' && !cinemaDrawer && event.target.id === 'cinema-frame' ''', '''  if (presentation === 'cinema' && !cinemaDrawer && event.target.closest('#cinema') && !event.target.closest('input, textarea, select, [contenteditable]') && event.key.toLowerCase() === 'a' && !event.isComposing && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault(); director.handle('manual'); return;
  }
  if (presentation === 'cinema' && !cinemaDrawer && event.target.id === 'cinema-frame' '''),
 ('''$('#app').addEventListener('keydown', event => {''', '''$('#app').addEventListener('focusin', () => director.setQuoteFocus(!!$('#cinema-quotes')?.contains(document.activeElement)));
$('#app').addEventListener('focusout', () => queueMicrotask(() => director.setQuoteFocus(!!$('#cinema-quotes')?.contains(document.activeElement))));
$('#app').addEventListener('keydown', event => {'''),
 ('''  const playbackButton = event.target.closest('[data-cinema]');''', '''  const referenceButton = event.target.closest('[data-cinema-reference]');
  if (referenceButton && !referenceButton.disabled) { focusElement($('#cinema-quotes [data-quote]')); return; }
  const playbackButton = event.target.closest('[data-cinema]');'''),
 ('''if (presentation === 'reading') director.playback.skip(); else director.playback.replayScene();''', '''if (presentation === 'reading') director.playback.skip(); else director.replay();'''),
 ('''director.playback.replayEnding(); director.auto = false; director.persist(); render();''', '''director.replay({ ending: true }); render();'''),
 ('''    event.preventDefault(); const quoteId = quoted.dataset.quote;
    if (presentation === 'cinema') { cinemaDrawer = 'journal'; render(); }
    $(`#m-${CSS.escape(quoteId)}`)?.scrollIntoView({ behavior: director.reduced ? 'instant' : 'smooth', block: 'center' }); return;''', '''    event.preventDefault(); const quoteId = quoted.dataset.quote;
    if (presentation === 'cinema' && !cinemaDrawer) {
      citationReturn = rememberFocus(quoted); cinemaDrawer = 'journal'; render();
    }
    const article = $(`#m-${CSS.escape(quoteId)}`);
    if (!focusElement(article)) { announce('这条引用暂时无法定位，可在完整记录中查阅。'); focusReferenceFallback(); }
    return;'''),
])

with (root / 'public/cinema.css').open('a', encoding='utf-8') as f:
    f.write((source / 'typography.css').read_text(encoding='utf-8'))
path = root / 'public/cinema.css'
path.write_text(path.read_text(encoding='utf-8').replace('.topbar:has([data-action="presentation"])', '.topbar:has([data-action="open-prologue"])'), encoding='utf-8')
with (root / 'public/styles.css').open('a', encoding='utf-8') as f:
    f.write('\n/* Playback follow-up: readable prose in the accessible reading mode. */\n.message>p,.message blockquote p,.narrative-message p,.discovery-message p,.journal-evidence p,.lens-event p,.lens-history p,.evidence-body p,.ending-prose,.composer textarea{font-size:1rem;line-height:1.85}\n.message .stage-direction{font-size:.875rem;line-height:1.7}\n#transcript [data-quote]{font-size:.875rem;line-height:1.7}\n')
with (root / 'public/scenes.css').open('a', encoding='utf-8') as f:
    f.write('\n/* The retained Day 1/2 reading stage has the same readable prose floor. */\n.consultation .consultation-line,.night-scene p{font-size:1rem;line-height:1.85}\n.consultation .consultation-note,.night-scene .consultation-note,.consultation .consultation-heading p,.consultation .consultation-speaker small{font-size:.875rem;line-height:1.7}\n')

edit('tests/e2e/animation.py', [
 ('''expect(stage).to_have_attribute('aria-keyshortcuts', 'Space Enter')''', '''expect(stage).to_have_attribute('aria-keyshortcuts', 'Space Enter A')'''),
 ('''        self.page.locator('[data-cinema=replay]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','true')''', '''        self.page.locator('[data-cinema=replay]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        expect(self.page.locator('[data-cinema=auto]')).to_have_attribute('aria-pressed','true')
        self.page.locator('[data-cinema=manual]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','true')'''),
])
edit('.github/workflows/ci.yml', [
 ('''      - name: Browser tests must not modify tracked files''', '''      - name: Replay, keyboard shortcuts, typography and waiting-state regressions
        run: python tests/e2e/playback_review.py
      - name: Playback follow-up with response-loss bridge
        run: python tests/e2e/playback_review.py
        env:
          VERDICT_OFFLINE_BRIDGE: '1'
      - name: Browser tests must not modify tracked files'''),
])
(root / 'docs/ANIMATION_PLAYBACK_REVIEW.md').write_bytes((source / 'review.md').read_bytes())
print('Applied playback follow-up to pinned ef19e64. Only presentation, regression tests, CI and review notes changed.')
