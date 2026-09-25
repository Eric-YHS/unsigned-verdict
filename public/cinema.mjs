import { CharacterStage, characterStageView } from './character-stage.mjs';
import { durationFor, castFor } from './character-motion.mjs';
import { CinemaPlayback, glyphs } from './cinema-model.mjs';
import { LOCATIONS, NPCS, LENS_COPY } from '../shared/catalog.mjs';

const cEscape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const cDay = ['一', '二', '三', '四', '五'];
const cNames = { bertha: '我 · Bertha', doctor: '医生', rochester: 'Rochester', mary: '玛丽', servant: '老仆人' };
const cTitles = { parlor: '尚未落笔的会诊', attic: '阁楼里的记忆', study: '纸页背后的名字', corridor: '门边的见证者', garden: '墙外的风声', memory: '已经留下的记忆' };
const CURSOR_KEY = 'unsigned-verdict:cinema-cursor:v1';
const MOTION_KEY = 'unsigned-verdict:cinema-motion:v1';
function cRead(storage, key) { try { return JSON.parse(storage?.getItem(key) || 'null'); } catch { return null; } }
function cWrite(storage, key, value) { try { storage?.setItem(key, JSON.stringify(value)); return !!storage; } catch { return false; } }
export function presentationMode(storage) {
  try { return storage?.getItem('unsigned-verdict:presentation:v1') === 'reading' ? 'reading' : 'cinema'; } catch { return 'cinema'; }
}
export function savePresentation(storage, mode) {
  try { storage?.setItem('unsigned-verdict:presentation:v1', mode); } catch { /* Presentation must work without storage. */ }
}
export function frameView(shot, portrait = () => '') {
  if (!shot) return '';
  const loc = shot.ending === 'fire' ? 'attic' : shot.ending === 'escape' ? 'corridor' : shot.location, speaker = shot.speaker, lens = shot.lenses[speaker] || null;
  const title = shot.ending ? '鉴定之后' : loc === 'parlor' && shot.day === shot.finalDay ? '最终鉴定' : loc === 'parlor' && shot.day <= 2 && shot.phase === 'day' ? (shot.day === 1 ? '第一次会诊' : '第二次会诊') : cTitles[loc];
  const observation = lens ? LENS_COPY[speaker]?.[lens] : null;
  const parlor = loc === 'parlor';
  const actor = speaker !== 'bertha' && ['npc', 'counter', 'lens'].includes(shot.kind);
  const effect = shot.ending ? `ending-${shot.ending}` : ['counter', 'lens', 'discovery'].includes(shot.kind) ? shot.kind : 'quiet';
  return `<section class="cinema-shot shot-${cEscape(effect)}" data-staging="event-driven" data-shot="${cEscape(shot.id)}" data-location="${loc}" data-phase="${shot.ending === 'fire' ? 'night' : shot.phase}" data-speaker="${speaker}" data-lens="${cEscape(lens || '')}">
    <header class="cinema-caption"><p>${shot.ending ? `第${cDay[shot.day - 1]}天 · 鉴定之后 / 结局演出` : `第${cDay[shot.day - 1]}天 · ${shot.phase === 'day' ? '白昼' : '夜晚'} · ${LOCATIONS[loc]?.name || '旧记录 / 地点未记录'}`}</p><h1>${title}</h1><span>BERTHA · 我的视角</span></header>
    <div class="cinema-stage" aria-hidden="true"><div class="cinema-camera location-${loc}">${characterStageView(shot)}</div><div class="cinema-shade"></div></div>
    ${shot.kind === 'lens' ? `<div class="cinema-reaction"><span>我察觉到 · ${cNames[speaker]}</span><strong>${cEscape(LENS_COPY[speaker]?.[shot.from]?.label || '')} → ${cEscape(observation?.label || '')}</strong></div>` : ''}
    ${shot.kind === 'counter' ? '<div class="cinema-counter-cue">Rochester · 另一种解释</div>' : ''}
  </section>`;
}
export function cinemaPlayerView() {
  return `<section class="cinema" id="cinema" aria-label="互动动画播放器"><div id="cinema-frame" role="region" tabindex="0" aria-label="动画舞台" aria-describedby="cinema-keyboard-help" aria-keyshortcuts="Space Enter A"></div>
    <div id="cinema-request-state" class="cinema-request-state" role="status" hidden><strong>正在等待回应</strong><p>本轮尚未由服务端确认，演出和操作已暂停；不会预演结果。</p></div>
    <nav class="cinema-quick-controls" aria-label="剧情播放控制">
      <button type="button" data-cinema="auto" aria-pressed="false">自动播放：关</button>
      <button type="button" data-cinema-reference aria-controls="cinema-quotes" hidden disabled>查看被引用的原话</button>
      <details id="playback-settings" class="playback-settings"><summary id="playback-settings-toggle">播放与辅助设置</summary><div><p>同一段剧情、同一个存档。连续文字用于回看、读屏或不想等待逐句播放时使用，不是另一套玩法。</p><button type="button" data-action="presentation">连续文字（辅助阅读）</button></div></details>
    </nav>
    <section class="cinema-dialogue" aria-label="本句对白"><div class="cinema-dialogue-heading"><strong id="cinema-speaker"></strong><span id="cinema-kind"></span></div>
      <p id="cinema-direction"></p><p class="cinema-line" id="cinema-line" aria-hidden="true"></p><p id="cinema-accessible" class="sr-only"></p><p id="cinema-quote-help" class="cinema-quote-help" hidden>这段回应引用了你之前说过的话。查看原话可以回到当时的完整记录；这不是选择证据。</p><div id="cinema-quotes" role="group" aria-label="被引用的原话"></div>
    </section><nav class="cinema-controls" aria-label="演出控制">
      <button type="button" data-cinema="next" class="cinema-next">显示整句 →</button>
      <button type="button" data-cinema="manual" aria-keyshortcuts="A" aria-pressed="false">本段手动：关（A）</button>
      <button type="button" data-cinema="pause" aria-pressed="false">暂停动画</button>
      <button type="button" data-cinema="skip">跳过本段</button>
      <button type="button" data-cinema="replay">重播本场</button>
      <button type="button" data-cinema="reduce" aria-pressed="false">减少动态</button>
    </nav><p class="cinema-status" id="cinema-keyboard-help">舞台聚焦时，空格或 Enter 显示整句，再按进入下一句。舞台或演出控件聚焦时，A 切换本段手动播放，不改变自动偏好。Tab 可直达自动播放、有引用时的原话入口，以及播放与辅助设置；跳过不消耗行动。</p><p class="cinema-status" id="cinema-status"></p></section>`;
}

/** Owns precisely one RAF; detaching, pausing and hiding the page cancel it.
 * Per-glyph updates touch a single text node, not the form or the app tree. */
export class CinemaDirector {
  playback = new CinemaPlayback();
  auto = false; // Effective execution state; never the saved preference.
  autoAdvance = false;
  manualSegment = false; // A replay/local override, never the persistent preference.
  readingQuote = false;
  preferencePersistent = true;
  paused = false;
  reduced = false;
  root = null;
  raf = null;
  epoch = 0;
  elapsed = 0;
  dwell = 0;
  last = null;
  lastAnnounced = null;
  renderedShot = null;
  cursorPersistent = true;
  rig = null;
  performanceMs = 0;
  ambientMs = 0; // Presentation-only clock, shared across cuts; never game time.
  performanceDuration = 1200;
  performanceShot = null;
  lastPerformance = null;
  enteringActors = [];
  resetPerformance(shot = this.playback.current, ms = 0) {
    this.performanceShot = shot?.id || null;
    this.performanceDuration = durationFor(shot || {});
    this.performanceMs = Math.max(0, Math.min(this.performanceDuration, Number.isFinite(ms) ? ms : 0));
  }
  paintPerformance() {
    this.rig?.paint(this.active ? this.performanceMs : this.performanceDuration, {
      speaking: this.active && !this.playback.lineComplete && !this.paused && !this.busy && !this.suspended && !this.readingQuote && !this.win.document.hidden,
      revealed: this.playback.revealed, reduced: this.reduced, ambientMs: this.ambientMs,
    });
  }
  constructor({ storage, reduced = false, window: win = globalThis.window } = {}) {
    this.storage = storage; this.win = win; this.systemReduced = reduced;
    const settings = cRead(storage, MOTION_KEY);
    this.userReduced = settings?.reduced === true; this.paused = settings?.paused === true;
    this.autoAdvance = settings?.autoAdvance === true;
    this.reduced = reduced || this.userReduced;
  }
  get active() { return this.playback.active; }
  refreshAuto() {
    this.auto = this.autoAdvance && !this.manualSegment && !this.readingQuote && this.active && !this.paused && !this.reduced && !this.busy && !this.suspended && !this.win?.document?.hidden;
  }
  saveMotion() {
    this.preferencePersistent = cWrite(this.storage, MOTION_KEY, { paused: this.paused, reduced: this.userReduced, autoAdvance: this.autoAdvance });
  }
  sync(state, options = {}) {
    const saved = cRead(this.storage, CURSOR_KEY), story = this.playback.story, wasActive = this.active;
    const changed = this.playback.sync(state, { saved, ...options });
    if (changed) {
      if (this.performanceShot !== this.playback.current?.id || story !== this.playback.story) {
        const restore = !options.fresh && story !== this.playback.story && saved?.story === this.playback.story && saved?.motionShot === this.playback.current?.id;
        this.resetPerformance(this.playback.current, restore ? saved.motionMs : 0);
      }
      if (story !== this.playback.story) {
        this.ambientMs = !options.fresh && saved?.story === this.playback.story && Number.isFinite(saved.ambientMs) ? Math.max(0, Math.min(86400000, saved.ambientMs)) : 0;
        this.manualSegment = !options.fresh && saved?.story === this.playback.story && saved?.shot === this.playback.current?.id && saved?.manual === true && this.active;
      } else if (!wasActive || !this.active) this.manualSegment = false;
      this.elapsed = 0; this.dwell = 0; this.persist();
    }
    this.refreshAuto();
    return changed;
  }
  persist() {
    if (!this.playback.story) return;
    this.cursorPersistent = cWrite(this.storage, CURSOR_KEY, { ...this.playback.serialize(), motionShot: this.performanceShot, motionMs: Math.round(this.performanceMs), ambientMs: Math.round(this.ambientMs), ...(this.manualSegment && this.active ? { manual: true } : {}) });
  }
  replay({ ending = false } = {}) {
    if (this.busy) return;
    this.cancel(); this.elapsed = 0; this.dwell = 0;
    if (ending) this.playback.replayEnding(); else this.playback.replayScene();
    this.resetPerformance(); this.lastPerformance = null;
    this.manualSegment = this.active; this.refreshAuto(); this.persist();
  }
  setQuoteFocus(value) {
    if (this.readingQuote === value) return;
    this.readingQuote = value; this.cancel(); this.dwell = 0;
    this.refreshAuto(); this.draw(); this.schedule();
  }
  clear() {
    this.detach(); this.playback.clear(); this.ambientMs = 0; this.resetPerformance(); this.lastPerformance = null; this.auto = false; this.manualSegment = false; this.lastAnnounced = null;
    try { this.storage?.removeItem(CURSOR_KEY); } catch { /* Denial is nonfatal. */ }
  }
  detach() {
    this.cancel(); this.rig?.dispose(); this.rig = null; this.auto = false; this.readingQuote = false; this.root = null; this.renderedShot = null;
  }
  cancel() {
    this.epoch++;
    if (this.raf !== null) this.win.cancelAnimationFrame(this.raf);
    this.raf = null; this.last = null;
  }
  attach(root, { portrait, announce = () => {}, onBoundary = () => {}, busy = false, suspended = false } = {}) {
    this.detach(); if (!root) return;
    this.root = root; this.portrait = portrait; this.announce = announce; this.onBoundary = onBoundary; this.busy = busy; this.suspended = suspended;
    this.refreshAuto(); this.draw(); this.schedule();
  }
  draw() {
    if (!this.root || !this.playback.current) return;
    this.refreshAuto();
    const shot = this.playback.current, root = this.root;
    if (this.reduced) this.playback.reveal();
    root.classList.toggle('is-talking', this.active && !this.playback.lineComplete);
    root.dataset.playing = String(this.active && !this.busy); root.dataset.auto = String(this.auto);
    root.dataset.state = this.busy ? 'waiting' : this.suspended || this.win.document.hidden ? 'suspended' : !this.active ? 'idle' : this.paused ? 'paused' : this.manualSegment ? 'manual' : this.reduced ? 'reduced' : 'playing';
    root.setAttribute('aria-busy', String(this.busy));
    root.querySelector('#cinema-request-state').hidden = !this.busy;
    root.querySelector('#cinema-frame').tabIndex = this.busy ? -1 : 0;
    root.classList.toggle('is-paused', this.paused || this.busy || this.suspended || !!this.win.document.hidden);
    root.classList.toggle('is-reduced', this.reduced);
    if (this.renderedShot !== shot.id) {
      const frame = root.querySelector('#cinema-frame');
      const focused = this.win.document.activeElement === frame;
      if (this.performanceShot !== shot.id) this.resetPerformance(shot);
      if (this.lastPerformance?.id !== shot.id) {
        const previous = this.lastPerformance;
        this.enteringActors = castFor(shot).filter(a => !previous || previous.sceneKey !== shot.sceneKey || !castFor(previous).some(p => p.id === a.id)).map(a => a.id);
        this.lastPerformance = shot;
      }
      this.rig?.dispose();
      frame.innerHTML = frameView(shot, this.portrait); this.renderedShot = shot.id;
      this.rig = new CharacterStage(frame, shot, { enteringActors: this.enteringActors });
      root.querySelector('#cinema-speaker').textContent = ['narrative', 'discovery'].includes(shot.kind) ? '我的记忆 · Bertha' : cNames[shot.speaker];
      root.querySelector('#cinema-kind').textContent = ({ narrative: '旁白', discovery: '调查记录', player: '我的原话', npc: '对话记录', counter: '反制 · 真实引用', lens: '看法变化' })[shot.kind] || '记录';
      root.querySelector('#cinema-direction').textContent = shot.stageDirection;
      root.querySelector('#cinema-accessible').textContent = shot.text;
      root.querySelector('#cinema-quotes').innerHTML = shot.quotes.map(q => `<blockquote><a href="#m-${cEscape(q.id)}" data-quote="${cEscape(q.id)}">你曾说 · 第${cDay[q.day - 1]}天</a><p>${cEscape(q.text)}</p></blockquote>`).join('');
      if (this.lastAnnounced !== shot.id && !this.busy) {
        this.announce(`${root.querySelector('#cinema-speaker').textContent}：${shot.text}`); this.lastAnnounced = shot.id;
      }
      if (focused) frame.focus({ preventScroll: true });
    }
    this.paintPerformance();
    root.querySelector('#cinema-line').textContent = glyphs(shot.text).slice(0, this.playback.revealed).join('');
    root.querySelector('[data-cinema=next]').textContent = !this.playback.lineComplete ? '显示整句 →' : this.playback.index === this.playback.shots.length - 1 ? '结束本段 →' : '下一句 →';
    root.querySelector('[data-cinema=next]').disabled = !this.active || this.busy;
    root.querySelector('[data-cinema=skip]').disabled = !this.active || this.busy;
    root.querySelector('[data-cinema=replay]').disabled = this.active || this.busy;
    const manual = root.querySelector('[data-cinema=manual]');
    manual.setAttribute('aria-pressed', String(this.manualSegment));
    manual.textContent = this.manualSegment ? '本段手动：开（A）' : '本段手动：关（A）';
    manual.disabled = !this.active || !this.autoAdvance || this.busy || this.reduced;
    root.querySelector('[data-cinema-reference]').disabled = !shot.quotes.length || this.busy;
    root.querySelector('[data-cinema-reference]').hidden = !shot.quotes.length;
    root.querySelector('#cinema-quote-help').hidden = !shot.quotes.length;
    root.querySelector('#playback-settings-toggle').setAttribute('aria-disabled', String(this.busy));
    root.querySelector('#playback-settings-toggle').tabIndex = this.busy ? -1 : 0;
    const auto = root.querySelector('[data-cinema=auto]');
    auto.setAttribute('aria-pressed', String(this.autoAdvance)); auto.textContent = this.autoAdvance ? '自动播放：开' : '自动播放：关'; auto.disabled = this.reduced || this.busy;
    const pause = root.querySelector('[data-cinema=pause]');
    pause.setAttribute('aria-pressed', String(this.paused)); pause.textContent = this.paused ? '恢复动画' : '暂停动画'; pause.disabled = this.reduced || this.busy;
    const reduce = root.querySelector('[data-cinema=reduce]');
    reduce.setAttribute('aria-pressed', String(this.reduced)); reduce.textContent = this.systemReduced ? '系统：减少动态' : this.userReduced ? '恢复动态效果' : '减少动态'; reduce.disabled = this.systemReduced || this.busy;
    root.querySelectorAll('button').forEach(button => {
      if (this.busy) button.disabled = true;
      button.tabIndex = button.disabled ? -1 : 0;
      button.setAttribute('aria-disabled', String(button.disabled));
    });
    root.querySelector('#cinema-status').textContent = (this.busy ? '正在等待服务端确认；不会预演尚未发生的结果。' : this.active ? (this.paused ? '演出已暂停。仍可手动继续或跳过。' : '演出中 · 空格或按钮继续；跳过只结束播放，不消耗行动。') : '轮到我了。调查、选材料，再用自己的话说。') + (this.manualSegment ? ' 本段按你的节奏手动播放；A 可切换，自动偏好不变。' : '') + (this.readingQuote ? ' 正在查看被引用的原话，自动推进暂缓。' : '') + (this.autoAdvance ? ' 自动偏好已开启，后续对白沿用；暂停与减少动态优先，不会自动替你行动。' : ' 自动偏好已关闭；也可在行动点开启，后续对白沿用。') + (!this.cursorPersistent ? ' 浏览器未允许记住播放位置；不影响服务器存档。' : '') + (!this.preferencePersistent ? ' 播放偏好本次有效，但未能保存。' : '');
  }
  schedule() {
    this.refreshAuto();
    if (!this.root || this.raf !== null || !this.active || this.paused || this.busy || this.suspended || this.readingQuote || this.reduced || this.win.document.hidden) return;
    const epoch = this.epoch;
    this.raf = this.win.requestAnimationFrame(now => {
      this.raf = null;
      if (epoch !== this.epoch || !this.root) return;
      const dt = this.last === null ? 0 : Math.min(100, Math.max(0, now - this.last)); this.last = now;
      const previousMs = this.performanceMs;
      this.performanceMs = Math.min(this.performanceDuration, this.performanceMs + dt);
      this.ambientMs += dt;
      this.paintPerformance();
      if (previousMs < this.performanceDuration && this.performanceMs === this.performanceDuration) this.persist();
      if (!this.playback.lineComplete) {
        this.elapsed += dt;
        if (this.elapsed >= 28) {
          this.playback.reveal(this.playback.revealed + Math.floor(this.elapsed / 28)); this.elapsed %= 28;
          this.draw();
          if (this.playback.lineComplete) this.persist();
        }
      } else if (this.auto) {
        this.dwell += dt;
        // Autoplay never calls game actions, and waits for all visible prose,
        // including quotations, before proceeding. Manual control has no timer.
        const quoteLength = this.playback.current.quotes.reduce((n, q) => n + glyphs(q.text).length, 0);
        const wait = Math.max(1800, (this.playback.length + quoteLength) * 90);
        if (this.dwell >= wait && this.performanceMs >= this.performanceDuration) { this.handle('next'); return; }
      }
      // Finite gestures settle, but breathing/hair/cloth continue during a
      // visible manual hold. The single RAF still stops at action boundaries,
      // pause, reduced motion, hidden tab, quote focus, drawer and detach.
      this.schedule();
    });
  }
  handle(action) {
    if (this.busy) return;
    const wasActive = this.active;
    this.cancel(); this.elapsed = 0; this.dwell = 0;
    if (action === 'next') this.playback.next();
    if (action === 'skip') { this.playback.skip(); this.auto = false; }
    if (action === 'replay') this.replay();
    if (action === 'manual' && this.active && this.autoAdvance && !this.reduced) {
      this.manualSegment = !this.manualSegment;
      this.announce?.(this.manualSegment ? '本段改为手动播放，自动偏好不变。' : '本段恢复自动偏好。');
    }
    if (action === 'auto' && !this.reduced) {
      this.autoAdvance = !this.autoAdvance;
      if (this.autoAdvance) { this.paused = false; this.manualSegment = false; }
    }
    if (action === 'pause') this.paused = !this.paused;
    if (action === 'reduce' && !this.systemReduced) {
      this.userReduced = !this.userReduced; this.reduced = this.userReduced; this.auto = false;
    }
    if (!this.active) { this.auto = false; this.manualSegment = false; }
    this.refreshAuto();
    if (['reduce', 'pause', 'auto'].includes(action)) this.saveMotion();
    this.persist();
    if (wasActive !== this.active) this.onBoundary();
    else { this.draw(); this.schedule(); }
  }
  setSystemReduced(value) {
    this.systemReduced = value; this.reduced = value || this.userReduced; this.auto = false;
    this.cancel(); this.refreshAuto(); this.draw(); this.persist(); this.schedule();
  }
  visibilityChanged() {
    this.cancel(); this.refreshAuto(); this.persist(); this.draw(); this.schedule();
  }
}
