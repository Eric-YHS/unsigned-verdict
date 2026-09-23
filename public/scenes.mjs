// Shared Day 1 / Day 2 consultation stage. No fetch, local model, save mutation,
// or locally invented testimony. All displayed speech comes from server state.
const sceneEscape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
const sceneLabels = { bertha: '我 · Bertha', doctor: '医生', rochester: 'Rochester', servant: '老仆人', mary: '玛丽' };
export function sceneView(state, busy = false) {
  if (!state || state.ending) return '';
  const disabled = busy ? 'disabled' : '';
  if (state.phase === 'day' && state.location === 'parlor' && [1, 2].includes(state.day)) {
    const day = state.day;
    const speech = state.messages.filter(m => m.day === day && m.phase === 'day' && ['npc','counter','player'].includes(m.kind)).at(-1);
    const speaker = Object.hasOwn(sceneLabels, speech?.speaker) ? speech.speaker : 'doctor';
    const summary = day === 1 ? `医生到访桑菲尔德。${state.timeline ? "第四天" : "第五天"}才是最终鉴定。` : '同一间客厅。今天，我带来自己的问题。';
    const material = state.evidence.some(ev => ev.status === 'complete') ? '可把已印证的材料带入对话；是否改变立场，取决于这次交流。'
      : state.evidence.length ? '手里的材料仍待印证。文件与证人的话，不要混为一谈。' : '我还没有找到材料；仍可自由发声，也可以先观察。';
    return `<section class="consultation" data-scene="day${day}-consultation" aria-label="第${day === 1 ? '一' : '二'}天白天会诊" aria-busy="${busy}"><div class="consultation-stage" data-speaker="${speaker}"><img class="consultation-art" src="/assets/prologue/dossier.avif" width="1536" height="740" alt="客厅里的 Bertha、Rochester、医生与仆人">${['bertha','rochester','doctor','servant'].map(id => `<div class="consultation-emphasis emphasis-${id} ${id === speaker ? 'is-speaking' : ''}" aria-hidden="true"></div>`).join('')}<header class="consultation-heading"><p>第${day === 1 ? '一' : '二'}天 · 上午 · 客厅</p><h1>${day === 1 ? '第一次会诊' : '第二次会诊'}</h1><p>${summary}</p></header></div><div class="consultation-dialogue"><p class="consultation-speaker">${sceneLabels[speaker]} <small>${speech?.kind === 'counter' ? '回应与真实引文见下方记录' : '本场景最近的话语'}</small></p><p class="consultation-line">${sceneEscape(speech?.text || '请先听我说完。')}</p><p class="consultation-note">${material}</p><div class="consultation-actions"><button class="small-button" data-scene-action="speak" ${disabled}>继续对话 ↓</button>${day === 2 ? `<button class="small-button" data-scene-action="notes" ${disabled}>查看医生的笔记摘要</button>` : ''}</div></div></section>`;
  }
  if (state.day === 2 && state.phase === 'night' && ['attic','corridor'].includes(state.location)) {
    const found = state.evidence.some(ev => ev.fragments.some(f => f.id === 'mother-journal'));
    const ev = state.evidence.find(item => item.id === 'heredity');
    const attic = state.location === 'attic';
    const note = !found ? '先在阁楼主动调查日记。没有物证，不能凭空取得相关证词。'
      : ev?.testimony ? (ev.status === 'complete' ? '日记、诊察摘要和证词已夹在一起。明天可以带去客厅，如何发声仍由我决定。' : '证人的话已经记下，但还缺诊察摘要。明天可在客厅补查，不能把部分材料当作完整证据。')
      : '把日记带去询问仆人。读过日记不等于取得证词，对方也不一定愿意开口。';
    return `<section class="night-scene" data-scene="day2-${state.location}" aria-busy="${busy}"><p class="eyebrow">第二天 · 夜晚 · ${attic ? '阁楼' : '走廊'}</p><h1>${attic ? '母亲留下的纸页' : '门边的见证者'}</h1><p>${note}</p><div class="consultation-actions">${attic ? `<button class="small-button" data-scene-action="diary" ${disabled}>${found ? '再读母亲的日记' : '调查旧木箱 · 寻找母亲日记'}</button><button class="small-button" data-scene-action="servant" ${!found || busy ? 'disabled' : ''}>带着日记去找仆人 →</button>` : `<button class="small-button" data-scene-action="servant" ${!found || busy ? 'disabled' : ''}>向仆人询问日记 ↓</button><button class="small-button" data-scene-action="attic" ${disabled}>返回阁楼</button>`}</div>${state.mode === 'preview' ? '<p class="consultation-note">无 AI 预览只记录话语，不会替仆人生成证词或改变立场。</p>' : ''}</section>`;
  }
  return '';
}
