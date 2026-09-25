import { CinemaDirector, cinemaPlayerView, presentationMode, savePresentation } from '/cinema.mjs';
import { requestJson } from '/request.mjs';
// New scene modules are loaded only after the running server confirms this
// release. An older process may not yet whitelist them; diagnostics must boot.
let studyView = () => '', studyAvailable = () => false, studyFragments = () => [], studyDocumentView = () => '';
let STUDY = {hotspots: []}, studyLoaded = false;
async function ensureStudy() {
  if (releaseStatus(health?.release) !== 'matched' || studyLoaded) return;
  try {
    ({studyView, studyAvailable, studyFragments, studyDocumentView, studyData: STUDY} = await import('/study.mjs'));
    studyLoaded = true;
  } catch {
    throw new Error('书房场景未能加载。请确认代码已完整更新并重启正确目录的服务，然后刷新；无需删除存档。');
  }
}
import { sceneView } from '/scenes.mjs';
import { prologueView, nextPrologueCharacter } from '/prologue.mjs';
import { RELEASE_ID, releaseStatus, DAYS, finalDay, storyDays, LOCATIONS, NPCS, LENS_COPY, placeOpen } from '/shared/catalog.mjs';
let entryPage = new URLSearchParams(window.location.search).get('screen') === 'dossier' ? 'dossier' : 'title';
let prologueOpen = false, prologueCharacter = 'bertha';
const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
let health = null, game = null, busy = false, tab = 'dialogue', target = 'doctor';
let selectedEvidence = [], draft = '', error = '', savedAvailable = false, endingOpen = true;
let pendingEnvelope = null, accessCode = '', consent = false;
let lastMessageCount = 0, needsRefresh = true, recoveryRequired = false, draftPersistent = true;
const expandedEvidence = new Map();
let renderedStory = null;
const DRAFT_KEY = 'unsigned-verdict:composer:v1';
let cinemaStorage;
try { cinemaStorage = window.sessionStorage; } catch { /* Storage denial is supported. */ }
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const director = new CinemaDirector({ storage: cinemaStorage, reduced: motionPreference.matches });
let presentation = presentationMode(cinemaStorage), cinemaDrawer = null, citationReturn = null;
let playbackSettingsOpen = false;
let studySpot = null, studyModal = null, studyReturnFocus = null, studyChecklistOpen = true;
const animationActive = () => presentation === 'cinema' && director.active;
const storyKey = state => state ? `${state.id}:${state.messages[0]?.id}` : null;
function persistComposer() {
  if (!game) return;
  try {
    if (!draft && !selectedEvidence.length) sessionStorage.removeItem(DRAFT_KEY);
    else sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ story: storyKey(game), draft, selectedEvidence, target }));
    draftPersistent = true;
  } catch { draftPersistent = false; } // Storage denial/quota must never break gameplay.
}
function clearComposer() {
  director.clear(); cinemaDrawer = null; citationReturn = null;
  draft = ''; selectedEvidence = []; expandedEvidence.clear();
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { draftPersistent = false; }
}
function restoreComposer() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
    if (!saved) return;
    if (saved.story !== storyKey(game)) { clearComposer(); return; }
    draft = typeof saved.draft === 'string' ? saved.draft.slice(0, 1200) : '';
    selectedEvidence = Array.isArray(saved.selectedEvidence) ? [...new Set(saved.selectedEvidence)]
      .filter(id => game.evidence.some(ev => ev.id === id)).slice(0, 4) : [];
    if (Object.hasOwn(NPCS, saved.target)) target = saved.target;
  } catch { draftPersistent = false; }
}
function sessionError(err) {
  if (err.status === 401) {
    game = null; savedAvailable = false; pendingEnvelope = null; recoveryRequired = false;
    clearComposer(); needsRefresh = false;
    return true;
  }
  if (err.status === 422 && ['SAVE_CORRUPT', 'SAVE_INCOMPATIBLE'].includes(err.code)) {
    game = null; savedAvailable = false; pendingEnvelope = null;
    recoveryRequired = true; needsRefresh = false;
    return true;
  }
  return false;
}
const dayNames = ['一', '二', '三', '四', '五'];
const phaseName = phase => phase === 'day' ? '白昼' : '夜晚';
const modeLabel = () => health?.mode === 'ai' ? 'AI 已配置' : '无 AI · 预览';
const announce = text => { $('#announcer').textContent = text; };

async function api(path, method = 'GET', body) {
  return requestJson(`/api${path}`, {
    method, credentials: 'same-origin', signal: AbortSignal.timeout(path === '/action' ? Math.min(60000, Math.max(1000, health?.actionTimeoutMs || 30000)) + 10000 : 10000),
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Requested-With': 'UnsignedVerdict' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
function archArt(className = '') {
  return `<div class="arch-art ${className}" aria-hidden="true"><div class="art-grain"></div><div class="moon"></div><div class="far-tree tree-one"></div><div class="far-tree tree-two"></div><div class="arch-frame"><div class="arch-pane"><div class="crossbar"></div><div class="pane-mist"></div></div></div><div class="window-shadow"></div><div class="floor-line"></div><div class="letter-art"><span></span><span></span><span></span><i></i></div><div class="chair-art"></div><div class="art-number">V</div></div>`;
}
function portrait(id, lens) {
  const brows = lens === 'doubt' ? 'M24 33l10 3M47 36l10-3' : lens === 'lucid' ? 'M24 34l10-1M47 33l10 1' : 'M24 34h10M47 34h10';
  const mouth = lens === 'lucid' ? 'M33 56q7 4 14 0' : lens === 'doubt' ? 'M33 57q7-3 14 0' : 'M34 57h12';
  const hair = id === 'mary' ? 'M17 72V28Q18 6 41 8Q65 8 64 31V72L54 57V29Q40 17 28 29V55Z' : id === 'servant' ? 'M19 32Q17 10 40 10Q66 10 62 33L54 24 42 28 30 23Z' : id === 'rochester' ? 'M18 34Q11 6 44 7Q67 6 64 37L56 26 47 19 27 27Z' : 'M20 30Q15 12 40 9Q66 10 61 32L55 24 42 22 27 25Z';
  return `<svg class="portrait portrait-${id}" data-lens="${escape(lens)}" viewBox="0 0 80 90" role="img" aria-label="${escape(NPCS[id].name)}的神态"><rect width="80" height="90" rx="4" fill="currentColor" opacity=".07"/><path d="M5 90Q9 67 31 65L40 75 50 65Q72 68 76 90" fill="currentColor" opacity=".35"/><path d="M32 57v13l8 9 9-9V57" fill="#9c8e75"/><ellipse cx="40" cy="39" rx="21" ry="27" fill="#b6a88e"/><path d="${hair}" fill="#3e4038"/><path d="${brows}" stroke="#43453d" fill="none" stroke-width="2"/><g class="actor-eyes"><path d="M28 39h3m18 0h3" stroke="#5a594b" stroke-width="1.6"/></g><path d="M40 40l-3 9h5" stroke="#5a594b" fill="none" stroke-width="1.6"/><ellipse class="actor-speaking-mouth" cx="40" cy="57" rx="5" ry="1.6" fill="#5a594b"/><path class="actor-mouth" d="${mouth}" stroke="#5a594b" fill="none" stroke-width="1.6"/>${id === 'doctor' ? '<g fill="none" stroke="#4b5149"><ellipse cx="29" cy="40" rx="10" ry="7"/><ellipse cx="51" cy="40" rx="10" ry="7"/><path d="M39 40h2"/></g>' : ''}<path d="M24 68l16 11-9 10M56 68L40 79l9 10" stroke="#c7bea8" opacity=".5" fill="none"/></svg>`;
}
function header(inGame = false, cinema = false) {
  return `<header class="topbar"><a href="/" class="brand" aria-label="未签的判决 首页"><span class="brand-mark">未</span><span><strong>未签的判决</strong><small>THE UNSIGNED VERDICT</small></span></a><div class="topbar-right"><span class="mode-badge ${health?.mode === 'ai' ? 'ai-mode' : ''}"><i></i>${modeLabel()}</span>${inGame ? (cinema ? '' : `<button class="text-button" data-action="presentation">${presentation === 'cinema' ? '连续文字（辅助阅读）' : '返回剧情演出'}</button>`) + '<button class="text-button" data-action="open-prologue">人物档案</button><button class="text-button" data-action="export">导出手记 ↗</button><button class="text-button" data-action="restart">重新开始</button>' : '<span class="edition-label">叙事调查 · MVP / V3</span>'}</div></header>`;
}
function errorBox() {
  if (!error) return '';
  const recovery = recoveryRequired ? '<button class="small-button" data-action="backup">下载原存档备份</button><button class="text-button" data-action="delete">删除存档并重开</button>' : '';
  return `<div class="error-banner" role="alert"><span>${escape(error)}</span>${recovery}${pendingEnvelope ? '<button class="small-button" data-action="retry">重试同一行动</button>' : ''}${needsRefresh && !recoveryRequired ? '<button class="text-button" data-action="refresh">刷新存档</button>' : ''}<button class="close-button" data-action="dismiss-error" aria-label="关闭提示">×</button></div>`;
}
function welcome() {
  return `${errorBox()}${prologueView({ page: recoveryRequired ? 'title' : entryPage, selected: prologueCharacter, hasGame: !!game, opening: game?.timeline === 'four-day-three-night' && game.day === 1 && game.phase === 'day' && game.revision === 0, hasSave: savedAvailable, ready: !!health && studyLoaded && !busy && releaseStatus(health.release) === 'matched', mode: health?.mode, requiresAccessCode: health?.requiresAccessCode, accessCode, consent })}`;
}
function locationPanel() {
  return `<aside class="location-panel" aria-label="时间与地点"><div class="chapter-heading"><span class="eyebrow">CHAPTER ${['I', 'II', 'III', 'IV', 'V'][game.day - 1]}</span><h2>第${dayNames[game.day - 1]}天<span>${phaseName(game.phase)}</span></h2><p>${escape(storyDays(game)[game.day - 1].title)}</p></div><div class="day-marks" aria-label="${finalDay(game)}天叙事中的第${game.day}天">${storyDays(game).map((_, i) => `<span class="${i + 1 === game.day ? 'current' : i + 1 < game.day ? 'past' : ''}">${['I', 'II', 'III', 'IV', 'V'][i]}</span>`).join('')}</div><div class="section-heading"><span>这所房子</span><span>LOCATIONS</span></div><nav class="locations">${Object.entries(LOCATIONS).map(([id, place]) => {
    const open = placeOpen(id, game.day, game.phase, finalDay(game));
    return `<button class="location-button ${game.location === id ? 'active' : ''}" data-action="move" data-id="${id}" ${!open || busy || game.ending || game.location === id ? 'disabled' : ''} ${game.location === id ? 'aria-current="location"' : ''}><span class="place-icon">${place.mark}</span><span><strong>${place.name}</strong><small>${!open ? id === 'study' ? '夜间开放' : id === 'garden' && game.day < 3 ? '第三夜起开放' : '此时无法前往' : place.english}</small></span>${game.location === id ? '<span class="active-dot"></span>' : ''}</button>`;
  }).join('')}</nav><div class="time-panel"><span class="tiny-star">✳</span><p>${game.day === finalDay(game) ? '纸已铺好。<br>最后的话，仍由我说。' : game.phase === 'day' ? '白昼留给他们的问询，<br>夜晚留给我的寻找。' : '夜色会过去。<br>未问出的话，可以留到明天。'}</p>${game.day < finalDay(game) ? `<button class="secondary-button advance-button" data-action="advance" ${busy || game.ending ? 'disabled' : ''}>${game.phase === 'day' ? '等到夜晚' : '迎来明日'} <span>→</span></button>` : `<button class="secondary-button advance-button" data-action="adjudicate" ${busy || game.ending || game.location !== 'parlor' ? 'disabled' : ''}>请求最终鉴定 <span>→</span></button>`}<small>${game.day === finalDay(game) ? '请求鉴定前，仍可继续对话。' : '推进时段不会自动改变任何人的立场。'}</small></div><div class="save-note"><i></i> 自动存档 · 闲置七天过期<button class="text-button" data-action="delete">删除我的存档</button></div></aside>`;
}
function sceneBanner() {
  const scene = sceneView(game, busy);
  if (scene) return scene;
  return `<section class="scene-banner"><div class="scene-copy"><span class="eyebrow">${escape(LOCATIONS[game.location].english)} / ${phaseName(game.phase)}</span><h1>${escape(storyDays(game)[game.day - 1].subtitle)}</h1><p>${game.location === 'parlor' ? '我坐在他们对面。我的声音，应该比笔尖更早抵达。' : escape(LOCATIONS[game.location].hint)}</p></div>${archArt('scene-art')}<span class="scene-index">0${game.day}</span></section>`;
}
function messageHtml(message) {
  if (message.kind === 'lens') return `<article class="lens-event" id="m-${escape(message.id)}">${portrait(message.speaker, message.to)}<div><span class="eyebrow">我看见 · ${escape(NPCS[message.speaker].name)}</span><p>${escape(LENS_COPY[message.speaker][message.from].label)} <span>→</span> ${escape(LENS_COPY[message.speaker][message.to].label)}</p><small>${escape(message.text)}</small></div></article>`;
  if (message.kind === 'narrative') return `<div class="narrative-message" id="m-${escape(message.id)}"><span>✧</span><p>${escape(message.text)}</p></div>`;
  if (message.kind === 'discovery') return `<article class="discovery-message" id="m-${escape(message.id)}"><span class="eyebrow">夹进手记的发现</span><p>${escape(message.text)}</p></article>`;
  if (message.kind === 'player') return `<article class="message player-message" id="m-${escape(message.id)}"><div class="message-heading"><strong>我 <span>BERTHA</span></strong><small>对 ${escape(NPCS[message.target]?.name ?? '')} 说</small></div><p>${escape(message.text)}</p></article>`;
  const name = NPCS[message.speaker]?.name ?? '旁白';
  return `<article class="message ${message.kind === 'counter' ? 'counter-message' : 'npc-message'}" id="m-${escape(message.id)}"><div class="message-heading"><strong>${escape(name)} <span>${escape(NPCS[message.speaker]?.english ?? '')}</span></strong>${message.kind === 'counter' ? '<small class="counter-label">另一种解释</small>' : ''}</div>${message.stageDirection ? `<p class="stage-direction">${escape(message.stageDirection)}</p>` : ''}${(message.quotes ?? []).map(quote => `<blockquote><a href="#m-${escape(quote.id)}" data-quote="${escape(quote.id)}">你曾说 · 第${dayNames[quote.day - 1]}天 ${phaseName(quote.phase)}</a><p>“${escape(quote.text)}”</p></blockquote>`).join('')}<p>${escape(message.text)}</p></article>`;
}
function composer() {
  const npc = game.npcs[target];
  const available = npc?.available;
  const disabled = busy || !available || !!game.ending;
  return `<form class="composer" id="speak-form"><div class="composer-heading"><label for="speech">${available ? `对 <strong>${escape(NPCS[target].name)}</strong> 说` : '先选择一位此刻可以接触的人'}</label><span>不必选择语气，用自己的话说。</span></div>${selectedEvidence.length ? `<div class="selected-evidence">${selectedEvidence.map(id => `<button type="button" class="evidence-chip" data-action="unselect" data-id="${escape(id)}">${escape(game.evidence.find(e => e.id === id)?.title)} <span>×</span></button>`).join('')}</div>` : ''}<textarea id="speech" name="speech" maxlength="1200" rows="3" placeholder="我记得…… / 你是否见过…… / 我希望你……" ${disabled ? 'disabled' : ''} aria-describedby="speech-hint">${escape(draft)}</textarea><p class="panel-caption" data-draft-status>${draftPersistent ? '草稿保存在本标签页的会话存储；刷新可恢复，重开或删档会清除。' : '浏览器未允许保存草稿；刷新前请自行复制正文。'}</p><div class="composer-footer"><span id="speech-hint">${!available ? '点击人物卡片可查看或前往所在地点。' : presentation === 'cinema' ? '在“人物与材料”中携带证据，也可以直接发声。' : '可携带右侧证据，也可以直接谈起已知的事。'}</span><button type="submit" class="send-button" ${disabled || !draft.trim() ? 'disabled' : ''}>${busy ? '<span class="thinking-dots">正在倾听</span>' : '让话被听见'}<span>↗</span></button></div></form>`;
}
function dialogueTab() {
  return `<div class="transcript" id="transcript" role="log" aria-label="对话记录" aria-live="off">${game.messages.map(messageHtml).join('')}${busy ? '<div class="thinking-message"><span class="thinking-dots">这个房间正在回应你的话</span></div>' : ''}</div>${composer()}`;
}
function investigateTab() {
  if (studyAvailable(game)) return studyView(game, {busy, spotId: studySpot});
  return `<section class="investigate-content"><div class="tab-introduction"><span class="eyebrow">LOOK CLOSER</span><h2>在${escape(LOCATIONS[game.location].name)}，再看一眼。</h2><p>纸张不会自己开口。先观察，再向记得这些事的人询问。</p></div>${game.objects.length ? `<div class="object-grid">${game.objects.map((item, i) => `<button class="object-card" data-action="investigate" data-id="${escape(item.id)}" ${busy || game.ending ? 'disabled' : ''}><span class="object-illustration"><i class="paper-line"></i><i class="paper-line"></i><i class="paper-line short"></i><b>${['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ'][i] ?? '◇'}</b></span><span class="object-title">${escape(item.title)} <span>↗</span></span><small>${item.examined ? '再看一次，也许会有不同的问题。' : '靠近，观察这件物品。'}</small></button>`).join('')}</div>` : '<div class="empty-state"><span>⌁</span><p>此处暂时没有可调查的物品。</p><small>有时，一段对话会比一张纸留下更多。</small></div>'}<p class="investigation-note">物证只是开始。完整材料需要你主动询问，并获得可以印证它的证词。</p></section>`;
}
function journalTab() {
  return `<section class="journal-content"><div class="tab-introduction"><span class="eyebrow">MY VERSION</span><h2>这是我留下的记录。</h2><p>没有分数，也没有被系统标记的真相。只有说过的话与看法的变化。</p><div class="journal-downloads"><button class="small-button" data-action="export">下载可读手记（Markdown）</button><button class="text-button" data-action="export-json">下载原始记录（JSON）</button></div></div>${game.evidence.length ? game.evidence.map(ev => `<article class="journal-evidence"><h3>${escape(ev.title)}</h3><small>${ev.status === 'complete' ? '物证与证词已放在一起' : '仍待印证的物证'}</small>${ev.fragments.map(f => `<h4>${escape(f.title)}</h4><p>${escape(f.text)}</p>${f.document ? `<button type="button" class="small-button" data-study-document="${escape(f.id)}">查看文书原件</button>` : ''}`).join('')}${ev.testimony ? `<blockquote><strong>${escape(NPCS[ev.testimony.speaker].name)}的证词</strong><p>${escape(ev.testimony.text)}</p></blockquote>` : '<p class="muted">我还需要询问相关的见证者。</p>'}${ev.content ? `<p class="journal-reflection">${escape(ev.content)}</p>` : ''}</article>`).join('') : '<div class="empty-state"><span>✎</span><p>手记还没有夹进任何材料。</p><small>先去看看这所房子留下了什么。</small></div>'}<h3 class="history-title">我感受到的变化</h3>${Object.entries(game.npcs).filter(([, npc]) => npc.history.length).map(([id, npc]) => `<article class="lens-history"><h4>${escape(NPCS[id].name)}</h4>${npc.history.map(item => `<p><small>第${dayNames[item.day - 1]}天 · ${item.source === 'bertha' ? '我的话之后' : 'Rochester 介入之后'}</small>${escape(item.reason)}</p>`).join('')}</article>`).join('') || '<p class="muted">目前还没有明确可感的立场变化。</p>'}</section>`;
}
function peoplePanel() {
  return `<aside class="people-panel" aria-label="人物与证据"><div class="section-heading"><span>他人眼中的我</span><span>LENS</span></div><p class="panel-caption">这是他们的看法，不是我的清醒度。</p><div class="people-list">${Object.entries(game.npcs).map(([id, npc]) => `<button class="person-card ${target === id ? 'selected' : ''} ${npc.isolated ? 'isolated' : ''}" data-action="person" data-id="${id}" ${busy || npc.isolated || !npc.place || game.ending ? 'disabled' : ''} aria-pressed="${target === id}">${portrait(id, npc.lens)}<span class="person-info"><span class="person-name">${escape(NPCS[id].name)}${target === id ? '<i></i>' : ''}</span><span class="person-role">${escape(NPCS[id].role)}</span><span class="lens-description">${escape(npc.presentation.label)}</span><span class="person-location">${npc.isolated ? '暂被支开 · 次日再寻机会' : npc.available ? '此刻在场' : npc.place ? `前往${LOCATIONS[npc.place].name} →` : id === 'mary' ? '夜晚来访阁楼' : '此时无法接触'}</span></span></button>`).join('')}</div><div class="lens-observation"><span>我留意到</span><p>${escape(game.npcs[target].presentation.expression)}</p></div><div class="evidence-heading"><div class="section-heading"><span>我的话语材料</span><span>EVIDENCE</span></div><p class="panel-caption">选一份材料，再想想要对谁说。</p></div><div class="evidence-list">${game.evidence.length ? game.evidence.map(ev => `<details class="evidence-card" data-evidence-id="${ev.id}" ${(expandedEvidence.get(ev.id) ?? selectedEvidence.includes(ev.id)) ? 'open' : ''}><summary><span class="evidence-symbol">▤</span><span><strong>${escape(ev.title)}</strong><small>${ev.status === 'complete' ? '物证与证词' : ev.testimony ? '已有证词，仍需对照物证' : ev.physicalReady ? '有物证，等待证词' : ev.canAskTestimony ? '日记已找到，可向见证者询问' : '还需更多物证'}</small></span><span class="detail-plus">＋</span></summary><div class="evidence-body"><p>${escape(ev.subtitle)}</p>${ev.fragments.map(f => `<p class="fragment-text">${escape(f.text)}</p>`).join('')}${ev.testimony ? `<p class="testimony-text">${escape(NPCS[ev.testimony.speaker].name)}：“${escape(ev.testimony.text)}”</p>` : ''}<label class="evidence-select"><input type="checkbox" data-evidence="${ev.id}" ${selectedEvidence.includes(ev.id) ? 'checked' : ''} ${busy || game.ending ? 'disabled' : ''}>带入这次对话${ev.status === 'fragment' ? '（可用于询问）' : ''}</label></div></details>`).join('') : '<div class="empty-evidence"><span>▤</span><p>此刻，只有我的记忆。</p><small>调查环境，让那些被遗漏的事有迹可循。</small></div>'}</div></aside>`;
}
function gameScreen() {
  return `${header(true)}${errorBox()}${game.notice ? `<div class="notice-banner" role="status"><span>◌</span>${escape(game.notice)}</div>` : ''}<main id="main" class="game-layout">${locationPanel()}<section class="story-panel">${sceneBanner()}<div class="story-tabs" role="tablist" aria-label="游戏视图">${[['dialogue','对话'],['investigate','调查'],['journal','手记']].map(([id, label]) => `<button role="tab" id="tab-${id}" aria-controls="story-content" aria-selected="${tab === id}" data-action="tab" data-id="${id}">${label}<span>${{ dialogue: 'DIALOGUE', investigate: 'INVESTIGATE', journal: 'JOURNAL' }[id]}</span></button>`).join('')}<span class="perspective-label">BERTHA · 第一人称</span></div><div id="story-content" role="tabpanel" aria-labelledby="tab-${tab}">${tab === 'dialogue' ? dialogueTab() : tab === 'investigate' ? investigateTab() : journalTab()}</div>${game.ending ? '<div class="finished-note">这一版故事已经留下。<button class="text-button" data-action="show-ending">回看结局 ↗</button></div>' : ''}</section>${peoplePanel()}</main><footer class="game-footer"><span>未签的判决 / ${modeLabel()}</span><span>调查 → 询问 → 发声。没有唯一的说服路径。</span><span>你的话，不会被兑换成分数。</span></footer>`;
}
function cinemaScreen() {
  const playing = director.active;
  const study = studyAvailable(game) && !playing;
  const title = { places: '这所房子', people: '人物与话语材料', journal: '我的手记与完整记录' }[cinemaDrawer];
  const content = !cinemaDrawer ? '' : cinemaDrawer === 'places' ? locationPanel() + (studyAvailable(game) ? '<p class="cinema-waiting">书房热点位于剧情舞台，返回即可查看。演出尚未结束时，先继续或跳过本段。</p><button class="small-button" data-cinema-close>返回书房舞台</button>' : investigateTab()) : cinemaDrawer === 'people' ? peoplePanel()
    : journalTab() + `<div id="transcript" class="transcript" role="log" aria-live="off" aria-label="完整对话记录">${game.messages.map(messageHtml).join('')}</div>`;
  const diary = game.evidence.some(ev => ev.fragments.some(f => f.id === 'mother-journal'));
  const shortcuts = game.objects.map(item => `<button class="small-button" data-action="investigate" data-id="${escape(item.id)}" ${busy ? 'disabled' : ''}>${item.examined ? '再看 · ' : '调查 · '}${escape(item.title)}</button>`).join('');
  return `${header(true, true)}${errorBox()}${game.notice ? `<div class="notice-banner" role="status">${escape(game.notice)}</div>` : ''}
    <main id="main" class="cinema-layout"><header class="cinema-toolbar"><p>第${dayNames[game.day - 1]}天 / ${phaseName(game.phase)} · ${LOCATIONS[game.location].name}</p><nav aria-label="动画游戏菜单"><button data-cinema-drawer="places">场所与调查</button><button data-cinema-drawer="people">人物与材料</button><button data-cinema-drawer="journal">手记与记录</button></nav></header>
      ${study ? studyView(game, {busy, spotId: studySpot}) + `<details class="study-playback"><summary>回看本场演出与播放设置</summary>${cinemaPlayerView()}</details>` : cinemaPlayerView()}
      ${playing ? '<p class="cinema-waiting">先听完这一段，再决定如何回应。也可直接跳过演出，保留全部记录。</p>' : game.ending ? '<p class="cinema-waiting">这一版故事已经留下。<button class="small-button" data-action="show-ending">查看结局</button></p>' : `<section class="cinema-interaction" aria-label="我的行动"><div class="cinema-turn-heading"><p>轮到我了 · 调查或向在场的人发声</p><div class="cinema-scene-actions">${study ? '' : shortcuts}${game.timeline && game.day === 1 && game.phase === 'night' && game.location !== 'study' ? '<button class="small-button" data-study="enter">前往书房 · 夜间搜证 →</button>' : ''}${diary && game.phase === 'night' && ['attic', 'corridor'].includes(game.location) ? '<button class="small-button" data-scene-action="servant">带着日记去找仆人 →</button>' : ''}<button class="small-button" data-action="${game.day < finalDay(game) ? 'advance' : 'adjudicate'}" ${busy || (game.day === finalDay(game) && game.location !== 'parlor') ? 'disabled' : ''}>${game.day === finalDay(game) ? '请求最终鉴定' : game.phase === 'day' ? '等到夜晚 →' : '迎来明日 →'}</button></div></div>${study ? '' : composer()}</section>`}
      ${cinemaDrawer ? `<dialog id="cinema-drawer" class="cinema-drawer" aria-labelledby="cinema-drawer-title"><header class="cinema-drawer-heading"><h2 id="cinema-drawer-title">${title}</h2><button class="cinema-drawer-close" data-cinema-close autofocus>返回演出 ×</button></header>${playing ? '<section class="cinema-waiting cinema-drawer-playback" aria-label="面板内演出控制"><p>播放停在原处。可以返回舞台继续观看，或在这里跳过本段；跳过不消耗行动，完整记录仍保留。</p><div><button type="button" data-cinema-resume>返回舞台继续</button><button type="button" data-cinema-skip-from-drawer>跳过本段并返回行动</button></div></section>' : ''}${content}</dialog>` : ''}
    </main>`;
}
function endingScreen() {
  const ending = game.ending;
  return `${header(true)}${errorBox()}<main id="main" class="ending-screen"><div class="ending-margin">THERE IS MORE THAN ONE VERSION</div><article class="ending-paper"><span class="eyebrow">第${dayNames[game.day - 1]}天 · 鉴定之后</span><div class="ending-seal">未</div><h1>${escape(ending.title)}</h1><p class="ending-subtitle">${escape(ending.subtitle)}</p><div class="ending-rule"></div>${ending.text.split('\n\n').map(p => `<p class="ending-prose">${escape(p)}</p>`).join('')}<div class="signature-line"><span>鉴定书：${ending.signed ? '已签署' : '未签署'}</span><span>${ending.helpers.length ? `愿意帮助我的人：${ending.helpers.map(id => NPCS[id].name).join('、')}` : '没有人愿意替我打开门'}</span></div><p class="ending-note">不是通关评级。只是这一次，被留下的版本。</p><div class="ending-actions"><button class="secondary-button" data-action="replay-ending">重播结局演出</button><button class="primary-button" data-action="review">翻回我的手记 <span>↗</span></button><button class="secondary-button" data-action="restart">写下另一种可能</button></div></article></main>`;
}
// Remember logical controls, not detached DOM nodes. Never capture global
// Space/Enter or focus on each glyph/shot: only render and explicit flow edges.
function rememberFocus(el = document.activeElement) {
  if (!el || !$('#app').contains(el)) return null;
  const scope = el.closest('#cinema-drawer') ? '#cinema-drawer' : '#app';
  let selector = el.id ? `#${CSS.escape(el.id)}` : '';
  if (!selector) {
    const attrs = ['data-study', 'data-spot', 'data-object', 'data-study-document', 'data-quote', 'data-cinema-reference', 'data-action', 'data-id', 'data-cinema', 'data-cinema-drawer', 'data-cinema-close', 'data-cinema-resume', 'data-cinema-skip-from-drawer', 'data-scene-action', 'data-evidence'];
    selector = attrs.filter(name => el.hasAttribute(name)).map(name => `[${name}="${CSS.escape(el.getAttribute(name))}"]`).join('');
  }
  if (!selector && el.matches('button[type="submit"]') && el.form?.id) selector = `#${CSS.escape(el.form.id)} button[type="submit"]`;
  if (!selector) return null;
  return { scope, selector, quote: el.hasAttribute('data-quote'), shot: el.closest('#cinema') ? $('[data-shot]')?.dataset.shot : null, index: [...$(scope).querySelectorAll(selector)].indexOf(el),
    start: el.selectionStart, end: el.selectionEnd, direction: el.selectionDirection };
}
function focusElement(el, preserveScroll = false) {
  if (!el || !el.isConnected || el.matches(':disabled, [aria-disabled="true"]') || !el.getClientRects().length) return false;
  if (!el.matches('a[href], button, input, textarea, select, [tabindex]')) el.tabIndex = -1;
  el.focus({ preventScroll: preserveScroll });
  return document.activeElement === el;
}
function restoreFocus(saved) {
  if (!saved || (cinemaDrawer && saved.scope !== '#cinema-drawer') || (saved.quote && saved.shot && saved.shot !== $('[data-shot]')?.dataset.shot)) return false;
  const el = $(saved.scope)?.querySelectorAll(saved.selector)[saved.index];
  if (!focusElement(el, true)) return false;
  if (Number.isInteger(saved.start) && el.setSelectionRange) el.setSelectionRange(saved.start, saved.end, saved.direction || 'none');
  return true;
}
function focusReferenceFallback() {
  const selectors = presentation === 'cinema' ? ['[data-cinema-reference]:not(:disabled)', '[data-cinema-drawer=journal]'] : ['#transcript', '#story-content', '#tab-journal'];
  for (const selector of selectors) if (focusElement($(selector))) return;
}
function focusCurrentView() {
  // Deletion/expiry removes the old invoker; choose the next valid step instead.
  const candidates = error ? ['[data-action=retry]', '[data-action=refresh]', '[data-action=backup]', '.error-banner']
    : !game ? ['#access-code', '#consent', '#start-form button[type=submit]', '#enter-button', '#main']
    : prologueOpen ? [`#prologue-tab-${prologueCharacter}`]
    : animationActive() ? ['#cinema-frame']
    : game.ending && endingOpen ? ['.ending-paper h1', '#main']
    : ['#study-room', '#speech', '#story-content', '[data-action=advance]', '#main'];
  for (const selector of candidates) if (focusElement($(selector))) return;
}
function render({ scroll = false, focusSpeech = false, focusFlow = false } = {}) {
  const savedFocus = rememberFocus();
  studyChecklistOpen = $('.study-checklist')?.open ?? studyChecklistOpen;
  playbackSettingsOpen = $('#playback-settings')?.open ?? playbackSettingsOpen;
  director.detach();
  if (game) { director.sync(game); if (presentation === 'reading') director.playback.skip(); }
  if (renderedStory === storyKey(game)) document.querySelectorAll('.evidence-card[data-evidence-id]').forEach(el => expandedEvidence.set(el.dataset.evidenceId, el.open));
  else { expandedEvidence.clear(); studySpot = null; studyModal = null; studyReturnFocus = null; }
  renderedStory = storyKey(game);
  const oldTranscript = $('#transcript');
  const scrollTop = oldTranscript?.scrollTop ?? 0;
  $('#app').innerHTML = prologueOpen || !game ? welcome()
    : (presentation === 'cinema' && director.active) ? cinemaScreen() : game.ending && endingOpen ? endingScreen() : presentation === 'cinema' ? cinemaScreen() : gameScreen();
  if (game && !game.timeline && !prologueOpen) $('#app').insertAdjacentHTML('afterbegin', '<p class="notice-banner" role="status">这是旧版五天存档，保留原进度与记录。重新开始将采用四天三晚；需要保留旧记录可先导出手记。</p>');

  if (studyModal && game && !prologueOpen) $('#app').insertAdjacentHTML('beforeend', studyDocumentView(studyModal, {busy}));
  const version = releaseStatus(health?.release);
  $('#app').insertAdjacentHTML('beforeend', `<footer class="runtime-version" data-runtime-release="${RELEASE_ID}">界面 ${RELEASE_ID} · 服务 ${escape(health?.release || '未报告版本')} · 新局四天三晚${health && version !== 'matched' ? '<br><strong>界面与运行服务版本不一致或服务仍为旧版。请确认启动目录、重建 dist（如使用）并重启服务；无需删除存档。</strong>' : ''}</footer>`);

  // One busy policy for every rendered view, including title and dossier.
  $('#app').setAttribute('aria-busy', String(busy));
  if (busy) {
    $('#app').insertAdjacentHTML('afterbegin', '<div class="request-status" id="request-status">正在处理这一轮操作；回应结束前，导航与行动暂不可用。</div>');
    document.querySelectorAll('#app button, #app input, #app textarea').forEach(el => { el.disabled = true; el.setAttribute('aria-disabled', 'true'); });
    document.querySelectorAll('#app a').forEach(el => { el.setAttribute('aria-disabled', 'true'); el.setAttribute('tabindex', '-1'); });
    announce('正在处理这一轮操作。请在回应结束后继续；草稿会保留。');
  }
  const transcript = $('#transcript');
  if (transcript) {
    if (scroll || game.messages.length !== lastMessageCount) transcript.scrollTop = transcript.scrollHeight;
    else transcript.scrollTop = scrollTop;
    lastMessageCount = game.messages.length;
  }
  director.attach($('#cinema'), { portrait, announce, busy, suspended: !!cinemaDrawer || !!studyModal,
    onBoundary: () => render({ focusFlow: true }),
  });
  document.querySelectorAll('#app :disabled, #app [aria-disabled="true"]').forEach(el => { el.tabIndex = -1; });
  if ($('#playback-settings')) $('#playback-settings').open = playbackSettingsOpen;
  const drawer = $('#cinema-drawer');
  if (drawer) {
    if (animationActive()) drawer.querySelectorAll('[data-action="move"], [data-action="person"], [data-action="investigate"], [data-action="advance"], [data-action="adjudicate"]').forEach(el => { el.disabled = true; el.tabIndex = -1; el.setAttribute('aria-disabled', 'true'); });
    drawer.showModal();
    drawer.addEventListener('cancel', event => { event.preventDefault(); if (!busy) closeCinemaDrawer(); });
  }
  if ($('.study-checklist')) $('.study-checklist').open = studyChecklistOpen;
  const documentDialog = $('#study-document');
  if (documentDialog) {
    documentDialog.showModal();
    documentDialog.addEventListener('cancel', event => { event.preventDefault(); if (!busy) closeStudy(); });
    // Wrap Tab only at this modal's boundaries; normal page Tab is untouched.
    documentDialog.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const controls = [...documentDialog.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); focusElement(last); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); focusElement(first); }
    });
    if (!busy) {
      focusElement(documentDialog.querySelector('#study-document-title'), true);
      documentDialog.scrollTop = 0;
      documentDialog.querySelector('.study-document-body').scrollTop = 0;
    }
  }
  if (!busy && !documentDialog) {
    if (focusFlow && !cinemaDrawer) focusCurrentView();
    else if (focusSpeech && !cinemaDrawer) { if (!focusElement($('#speech'))) focusCurrentView(); }
    else if (savedFocus && !restoreFocus(savedFocus) && !cinemaDrawer) {
      if (savedFocus.quote) focusReferenceFallback(); else focusCurrentView();
    }
  }
}
function closeCinemaDrawer() {
  const previous = cinemaDrawer, reference = citationReturn;
  cinemaDrawer = null; citationReturn = null; render();
  if (reference) { if (!restoreFocus(reference)) focusReferenceFallback(); }
  else document.querySelector(`[data-cinema-drawer="${previous}"]`)?.focus({ preventScroll: true });
}
function reconcileTarget() {
  if (!game.npcs[target]?.available) target = Object.keys(game.npcs).find(id => game.npcs[id].available) || target;
  selectedEvidence = selectedEvidence.filter(id => game.evidence.some(ev => ev.id === id));
}
async function start() {
  if (busy || !health || !studyLoaded || releaseStatus(health.release) !== 'matched' || (health.mode === 'ai' && !consent)) return;
  const wasExisting = !!game || savedAvailable, fromDossier = entryPage === 'dossier';
  busy = true; error = ''; needsRefresh = true;
  try { render(); game = await api('/session', 'POST', { ...(health?.requiresAccessCode ? { accessCode } : {}) }); recoveryRequired = false; restoreComposer(); reconcileTarget(); director.sync(game, { fresh: !wasExisting }); savedAvailable = true;
    presentation = 'cinema'; savePresentation(cinemaStorage, presentation); prologueOpen = false; entryPage = 'title';
    // Only the explicit introduction entrance replays a finished opening.
    // Ordinary reload/resume must keep its completed cursor and action point.
    if (fromDossier && game.day === 1 && game.phase === 'day' && game.revision === 0 && !director.active) director.replay();
    endingOpen = true; announce('故事已打开。'); }
  catch (err) { error = err.message; sessionError(err); }
  finally { busy = false; render({ scroll: true, focusFlow: true }); }
}
async function runAction(action, retry = false) {
  if (busy || !game) return;
  if (animationActive() && action?.type !== 'restart') { announce('请先继续或跳过当前演出，再进行行动。'); return; }
  cinemaDrawer = null; citationReturn = null; studyModal = null;
  if (retry && !pendingEnvelope) {
    error = '没有待重试的行动，可以继续操作。'; needsRefresh = false; render(); return;
  }
  if (!retry && (!action || typeof action.type !== 'string')) return;
  busy = true; error = ''; needsRefresh = true;
  let performed = action;
  try {
    if (!retry) pendingEnvelope = { requestId: crypto.randomUUID(), expectedRevision: game.revision, action };
    const envelope = pendingEnvelope;
    performed = envelope.action;
    render({ scroll: true });
    game = await api('/action', 'POST', envelope);
    pendingEnvelope = null;
    if (performed.type === 'speak' && draft.trim() === performed.text) draft = ''; // Do not erase a new draft edited after a lost response.
    if (performed.type === 'investigate') tab = 'dialogue';
    if (performed.type === 'restart') { tab = 'dialogue'; clearComposer(); director.sync(game, { fresh: true }); endingOpen = true; }
    reconcileTarget(); persistComposer(); announce(game.notice || '行动已记录。');
  } catch (err) {
    error = err.message;
    if (err.status) pendingEnvelope = null; // Transport loss alone keeps the same idempotency key.
    if (err.status === 409) {
      try {
        const oldStory = storyKey(game);
        game = await api('/session');
        if (oldStory !== storyKey(game)) clearComposer();
        reconcileTarget(); persistComposer(); needsRefresh = false;
        error = err.code === 'ACTION_BUSY' ? '另一轮对话仍在处理。已同步当前存档，请在回应结束后继续。'
          : '已同步另一页的最新存档；这次行动未执行。草稿已保留，请确认当前场景后再操作。';
      } catch (refreshError) {
        if (sessionError(refreshError)) error = refreshError.message;
        else { needsRefresh = true; error = '存档冲突，自动同步未完成。草稿已保留，请刷新存档后再试。'; }
      }
    } else sessionError(err);
  } finally { busy = false; render({ scroll: true, focusFlow: true }); }
}
function closeStudy() {
  const saved = studyReturnFocus; studyModal = null; studyReturnFocus = null;
  render(); if (!restoreFocus(saved)) focusCurrentView();
}
async function inspectStudy(spotId) {
  if (busy || animationActive() || !studyAvailable(game)) return;
  const spot = STUDY.hotspots.find(s => s.id === spotId); if (!spot) return;
  studySpot = spot.id;
  if (!spot.objectId) { render(); announce(spot.observe); return; }
  studyReturnFocus = rememberFocus(document.querySelector(`[data-spot="${spotId}"]`));
  busy = true; error = '';
  try {
    render();
    studyModal = await api('/object?id=' + encodeURIComponent(spot.objectId));
  } catch (err) { error = err.message; sessionError(err); }
  finally { busy = false; render({focusFlow: !studyModal}); }
}
$('#app').addEventListener('input', event => {
  if (event.target.id === 'speech') { draft = event.target.value; persistComposer(); const status = $('[data-draft-status]'); if (status && !draftPersistent) status.textContent = '浏览器未允许保存草稿；刷新前请自行复制正文。'; const button = $('#speak-form button[type="submit"]'); if (button) button.disabled = busy || !draft.trim() || !!game.ending || !game.npcs[target]?.available; }
  if (event.target.id === 'access-code') accessCode = event.target.value;
});
$('#app').addEventListener('change', event => {
  if (event.target.id === 'consent') consent = event.target.checked;
  const id = event.target.dataset.evidence;
  if (id) { selectedEvidence = event.target.checked ? [...new Set([...selectedEvidence, id])] : selectedEvidence.filter(key => key !== id); persistComposer(); render(); }
});
$('#app').addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'start-form') { if (health?.mode === 'ai' && !consent) return; start(); }
  if (event.target.id === 'speak-form' && draft.trim()) runAction({ type: 'speak', target, text: draft.trim(), evidenceIds: selectedEvidence });
});
$('#app').addEventListener('focusin', () => director.setQuoteFocus(!!$('#cinema-quotes')?.contains(document.activeElement)));
$('#app').addEventListener('focusout', () => queueMicrotask(() => director.setQuoteFocus(!!$('#cinema-quotes')?.contains(document.activeElement))));
$('#app').addEventListener('keydown', event => {
  if (busy) return;
  if (event.target.closest('#study-room') && !studyModal && !cinemaDrawer && !event.target.closest('input,textarea,select,[contenteditable]') && !event.isComposing && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
    if (/^[1-5]$/.test(event.key)) { event.preventDefault(); inspectStudy(STUDY.hotspots[Number(event.key)-1].id); return; }
    if (event.key.toLowerCase() === 'n') { event.preventDefault(); document.querySelector('[data-study=notebook]')?.click(); return; }
  }
  if (presentation === 'cinema' && !cinemaDrawer && event.target.closest('#cinema') && !event.target.closest('input, textarea, select, [contenteditable]') && event.key.toLowerCase() === 'a' && !event.isComposing && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault(); director.handle('manual'); return;
  }
  if (presentation === 'cinema' && !cinemaDrawer && event.target.id === 'cinema-frame' && [' ', 'Enter'].includes(event.key) && !event.isComposing && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault(); director.handle('next'); return;
  }
  // Enter alone never submits during Chinese IME composition.
  if (event.target.id === 'speech' && event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) { event.preventDefault(); $('#speak-form')?.requestSubmit(); }
  if (event.key === 'Escape' && (prologueOpen || (!game && entryPage === 'dossier'))) {
    event.preventDefault(); if (game) prologueOpen = false; else entryPage = 'title'; render(); (game ? $('[data-action=open-prologue]') : $('#enter-button'))?.focus(); return;
  }
  if (event.target.hasAttribute('data-character')) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); prologueCharacter = nextPrologueCharacter(prologueCharacter, event.key); render(); $(`#prologue-tab-${prologueCharacter}`)?.focus();
    }
    return;
  }

  if (event.target.getAttribute('role') === 'tab' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault(); const ids = ['dialogue', 'investigate', 'journal']; const next = (ids.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : 2)) % 3;
    tab = ids[next]; render(); $(`#tab-${tab}`).focus();
  }
});
$('#app').addEventListener('click', async event => {
  if (busy) { event.preventDefault(); announce('这一轮仍在处理，导航暂不可用。'); return; }
  const docButton = event.target.closest('[data-study-document]');
  if (docButton && !docButton.disabled && game) {
    const f = studyFragments(game).find(f => f.id === docButton.dataset.studyDocument);
    if (f) { studyReturnFocus = rememberFocus(docButton); studyModal = {...f,collected:true}; render(); }
    return;
  }
  const studyButton = event.target.closest('[data-study]');
  if (studyButton && !studyButton.disabled && game) {
    const kind = studyButton.dataset.study;
    if (kind === 'close') { closeStudy(); return; }
    if (kind === 'collect') {
      const id = studyModal?.id;
      if (id && !studyModal.collected && id === studyButton.dataset.object) await runAction({type:'investigate',objectId:id});
      return;
    }
    if (kind === 'enter' && game.day === 1 && game.phase === 'night' && game.location !== 'study' && !animationActive()) { await runAction({type:'move',location:'study'}); return; }
    if (kind === 'inspect') { await inspectStudy(studyButton.dataset.spot); return; }
    if (kind === 'notebook') {
      if (presentation === 'cinema') { citationReturn = rememberFocus(studyButton); cinemaDrawer = 'journal'; } else tab = 'journal';
      render(); if (presentation === 'reading') focusElement($('#story-content')); return;
    }
    if (kind === 'servant' && studyAvailable(game) && !animationActive()) {
      selectedEvidence = [...new Set([...selectedEvidence, ...game.evidence.filter(ev=>studyFragments(game).some(f=>ev.fragments.some(g=>g.id===f.id))).map(ev=>ev.id)])];
      target = 'servant'; tab = 'dialogue'; persistComposer(); await runAction({type:'move',location:'corridor'}); return;
    }
  }
  const referenceButton = event.target.closest('[data-cinema-reference]');
  if (referenceButton && !referenceButton.disabled) { focusElement($('#cinema-quotes [data-quote]')); return; }
  const playbackButton = event.target.closest('[data-cinema]');
  if (playbackButton && !playbackButton.disabled) { director.handle(playbackButton.dataset.cinema); return; }
  const drawerButton = event.target.closest('[data-cinema-drawer]');
  if (drawerButton) { citationReturn = null; director.auto = false; cinemaDrawer = drawerButton.dataset.cinemaDrawer; render(); return; }
  if (event.target.closest('[data-cinema-close]')) { closeCinemaDrawer(); return; }
  if (event.target.closest('[data-cinema-resume]')) {
    cinemaDrawer = null; citationReturn = null; render({ focusFlow: true }); return;
  }
  if (event.target.closest('[data-cinema-skip-from-drawer]')) {
    if (!animationActive()) return;
    cinemaDrawer = null; citationReturn = null; director.handle('skip'); return;
  }
  if (event.target.closest('[data-action=presentation]')) {
    if ($('#playback-settings')) $('#playback-settings').open = false; playbackSettingsOpen = false;
    presentation = presentation === 'cinema' ? 'reading' : 'cinema'; cinemaDrawer = null; citationReturn = null;
    if (presentation === 'reading') director.playback.skip(); else director.replay();
    director.auto = false; director.persist(); savePresentation(cinemaStorage, presentation);
    render({ focusSpeech: presentation === 'reading' }); if (presentation === 'cinema') $('[data-cinema=next]')?.focus(); return;
  }
  if (event.target.closest('[data-action=replay-ending]') && game?.ending) {
    presentation = 'cinema'; savePresentation(cinemaStorage, presentation); endingOpen = false;
    director.replay({ ending: true }); render(); $('[data-cinema=next]')?.focus(); return;
  }
  const sceneButton = event.target.closest('[data-scene-action]');
  if (sceneButton && !sceneButton.disabled && game) {
    const destination = sceneButton.dataset.sceneAction;
    if (destination === 'speak') { tab = 'dialogue'; target = 'doctor'; persistComposer(); render({ focusSpeech: true }); }
    if (destination === 'notes') await runAction({ type: 'investigate', objectId: 'medical-notes' });
    if (destination === 'diary') await runAction({ type: 'investigate', objectId: 'mother-journal' });
    if (destination === 'attic') await runAction({ type: 'move', location: 'attic' });
    if (destination === 'servant') {
      // This explicit button carries a discovered document, never a scripted answer.
      if (!game.evidence.some(ev => ev.fragments.some(f => f.id === 'mother-journal'))) return;
      selectedEvidence = [...new Set([...selectedEvidence, 'heredity'])];
      target = 'servant'; tab = 'dialogue'; persistComposer();
      if (game.location !== 'corridor') await runAction({ type: 'move', location: 'corridor' });
      else render({ focusSpeech: true });
    }
    return;
  }
  const character = event.target.closest('[data-character]');
  if (character && !busy) { prologueCharacter = character.dataset.character; render(); $(`#prologue-tab-${prologueCharacter}`)?.focus(); return; }
  const navigation = event.target.closest('[data-prologue-action]');
  if (navigation) {
    if (busy || navigation.disabled) return;
    const destination = navigation.dataset.prologueAction;
    if (destination === 'consultation') {
      if (!game) { entryPage = 'title'; render(); return; }
      presentation = 'cinema'; savePresentation(cinemaStorage, presentation);
      prologueOpen = false; cinemaDrawer = null; citationReturn = null;
      if (game.day === 1 && game.phase === 'day' && game.revision === 0 && !director.active) director.replay();
      render({ focusFlow: true }); window.scrollTo(0, 0); return;
    }
    if (destination === 'continue') {
      if (game) prologueOpen = false; else entryPage = 'title';
    } else entryPage = destination === 'dossier' ? 'dossier' : 'title';
    render(); window.scrollTo(0, 0);
    (game && !prologueOpen ? $('[data-action=open-prologue]') : entryPage === 'dossier' ? $(`#prologue-tab-${prologueCharacter}`) : entryPage === 'title' ? $('#access-code') || $('#consent') || $('#start-form button') : $('#enter-button'))?.focus({ preventScroll: true });
    return;
  }
  const quoted = event.target.closest('[data-quote]');
  if (quoted) {
    event.preventDefault(); const quoteId = quoted.dataset.quote;
    if (presentation === 'cinema' && !cinemaDrawer) {
      citationReturn = rememberFocus(quoted); cinemaDrawer = 'journal'; render();
    }
    const article = $(`#m-${CSS.escape(quoteId)}`);
    if (!focusElement(article)) { announce('这条引用暂时无法定位，可在完整记录中查阅。'); focusReferenceFallback(); }
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action, id = button.dataset.id;
  if (action === 'open-prologue' && !busy) { director.auto = false; prologueOpen = true; entryPage = 'dossier'; render(); $(`#prologue-tab-${prologueCharacter}`)?.focus(); return; }
  if (action === 'tab') { tab = id; render(); $(`#tab-${tab}`)?.focus(); }
  if (action === 'move') runAction({ type: 'move', location: id });
  if (action === 'person' && !busy) {
    if (animationActive()) { announce('请先继续或跳过当前演出。'); return; }
    cinemaDrawer = null; citationReturn = null; target = id; tab = 'dialogue'; persistComposer();
    if (!game.npcs[id].available && game.npcs[id].place) await runAction({ type: 'move', location: game.npcs[id].place });
    else render({ focusSpeech: true });
  }
  if (action === 'investigate') runAction({ type: 'investigate', objectId: id });
  if (action === 'advance' && confirm(game.phase === 'day' ? '进入夜晚？尚未完成的调查不会自动完成。' : '迎来新的一天？人物的立场不会因此自动变化。')) runAction({ type: 'advance' });
  if (action === 'adjudicate' && confirm('请医生作最终鉴定？这会结束本局。你也可以取消，继续最后的对话。')) runAction({ type: 'adjudicate' });
  if (action === 'restart' && confirm('重新开始会替换当前存档。需要保留记录时，请先导出手记。确定重开？')) runAction({ type: 'restart' });
  if (action === 'retry') runAction(pendingEnvelope?.action, true);
  if (action === 'unselect') { selectedEvidence = selectedEvidence.filter(key => key !== id); persistComposer(); render(); }
  if (action === 'export') window.location.assign('/api/export?format=markdown');
  if (action === 'export-json') window.location.assign('/api/export');
  if (action === 'backup') window.location.assign('/api/session/backup');
  if (action === 'review') { endingOpen = false; tab = 'journal'; if (presentation === 'cinema') cinemaDrawer = 'journal'; render(); }
  if (action === 'show-ending') { endingOpen = true; render(); }
  if (action === 'dismiss-error') { error = ''; render(); }
  if (action === 'refresh' && !busy) {
    busy = true; needsRefresh = true;
    try {
      render();
      const oldStory = storyKey(game);
      health = await api('/health'); await ensureStudy(); game = await api('/session');
      if (oldStory && oldStory !== storyKey(game)) clearComposer();
      if (!oldStory) restoreComposer();
      pendingEnvelope = null; error = ''; recoveryRequired = false; reconcileTarget(); persistComposer();
    } catch (err) { error = err.message; sessionError(err); }
    finally { busy = false; render({ focusFlow: true }); }
  }
  if (action === 'delete' && !busy && confirm('永久删除这个浏览器的服务器存档与对话？此操作不能撤销；需要保留时请先下载备份。')) {
    busy = true;
    try {
      render();
      await api('/session', 'DELETE'); clearComposer(); game = null; savedAvailable = false;
      error = ''; pendingEnvelope = null; recoveryRequired = false; entryPage = 'title'; prologueOpen = false;
    } catch (err) { error = err.message; sessionError(err); }
    finally { busy = false; render({ focusFlow: true }); }
  }
});
window.addEventListener('pagehide', () => { persistComposer(); director.persist(); director.detach(); });
window.addEventListener('pageshow', event => { if (event.persisted) render(); });
document.addEventListener('visibilitychange', () => director.visibilityChanged());
motionPreference.addEventListener('change', event => director.setSystemReduced(event.matches));
try {
  health = await api('/health'); await ensureStudy();
  try { const saved = await api('/session'); savedAvailable = !!saved; if (savedAvailable) entryPage = 'title'; } catch (err) {
    savedAvailable = false; if (err.status !== 401) { error = err.message; sessionError(err); }
    else { clearComposer(); }
  }
} catch (err) { error = health ? err.message : '暂时无法连接游戏服务。请检查服务是否启动，再刷新页面。'; }
render();
