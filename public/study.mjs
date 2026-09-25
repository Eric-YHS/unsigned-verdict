import { STUDY } from './study-data.mjs';
export const studyData = STUDY;
const sEscape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export function studyAvailable(state) {
  return !!state && !!state.timeline && !state.ending && state.day === 1 && state.phase === 'night' && state.location === 'study';
}
export function studyFragments(state) {
  return (state?.evidence || []).flatMap(ev => ev.fragments || []).filter(f => STUDY.targets.some(t => t.objectId === f.id));
}
export function studyView(state, {busy=false, spotId=null}={}) {
  if (!studyAvailable(state)) return '';
  const found = studyFragments(state), disabled = busy ? 'disabled' : '';
  const spot = STUDY.hotspots.find(s => s.id === spotId);
  const collected = id => found.some(f => f.id === id);
  const both = STUDY.targets.every(t => collected(t.objectId));
  return `<section class="study-room" id="study-room" tabindex="-1" aria-labelledby="study-title" aria-busy="${busy}" aria-describedby="study-keyboard">
    <header class="study-heading"><p>第一天 · 夜 · 书房</p><h1 id="study-title">纸上的命令，缺席的理由</h1></header>
    <nav class="study-command" aria-label="书房操作">
      <button type="button" data-study="notebook" ${disabled}>打开笔记 · ${found.length}</button>
      <button type="button" class="primary-button" data-study="servant" ${disabled}>前往走廊 →</button>
      <p class="study-keyboard" id="study-keyboard">Tab 切换 · Enter 查看 · 1–5 热点 · N 笔记 · Esc 合上</p>
    </nav>
    <div class="study-room-stage"><img class="study-room-art" src="/assets/study/room.jpg" width="1536" height="923" alt="夜晚的书房：左侧书架与壁柜，中间高书柜、近景写字台，右侧窗户。">
      ${STUDY.hotspots.map((s,i) => `<button type="button" class="study-hotspot" data-study="inspect" data-spot="${s.id}" aria-label="${i+1} · ${sEscape(s.label)}${s.objectId && collected(s.objectId) ? ' · 已收进笔记' : ''}" ${disabled}><b aria-hidden="true">${i+1}</b><span>${sEscape(s.label)}</span></button>`).join('')}
    </div>
    <ol class="study-legend" aria-hidden="true">${STUDY.hotspots.map(s=>`<li>${sEscape(s.label)}</li>`).join('')}</ol>
    <div class="study-investigation"><section class="study-observation" aria-live="polite"><h2>${sEscape(spot?.label || STUDY.opening.target)}</h2><p>${sEscape(spot?.observe || STUDY.opening.observe)}</p><blockquote>${sEscape(spot?.monologue || STUDY.opening.monologue)}</blockquote>${spot && !spot.objectId ? '<p class="study-muted">观察 · 不计入物证，不消耗行动。</p>' : '<p class="study-muted">查看文书不会自动收集；只有确认收下后，才写入服务器存档。</p>'}</section>
    <details class="study-checklist" open><summary>证据本 · 本幕待办</summary><ul>${STUDY.targets.map(t=>`<li data-study-collected="${t.objectId}"><span>${sEscape(t.name)}</span><strong>${collected(t.objectId) ? '已收进笔记 ✓' : '尚未收取'}</strong></li>`).join('')}</ul></details></div>
    <p class="study-exit-hint">${both ? '两件物证已收下。纸张不能代替证人，接下来去走廊询问仆人。' : '屋里的纸给不出所有答案。也可以先去走廊，稍后再回来找。'}</p>

  </section>`;
}
export function studyDocumentView(item, {busy=false}={}) {
  if (!item) return '';
  const doc=item.document, disabled=busy?'disabled':'';
  return `<dialog id="study-document" class="study-document" aria-labelledby="study-document-title"><header><h2 id="study-document-title" tabindex="-1">${sEscape(item.title)}</h2><button type="button" data-study="close" aria-label="合上文书" ${disabled}>合上 ×</button></header>
    <div class="study-document-body" tabindex="0" role="region" aria-label="文书正文，可滚动阅读"><p class="study-muted">故事中的文书 · ${item.collected ? '已收进笔记' : '查看中，尚未收取'}${!doc?' · 保留本存档原有摘录':''}</p>
    <article class="study-paper ${doc?.torn?'is-torn':''}" aria-label="文书正文">${doc?`<h3>${sEscape(doc.title)}</h3><p class="study-doc-meta">${sEscape(doc.meta)}</p>${doc.body.map(p=>`<p>${sEscape(p.text)}${p.mark?`<em class="study-circled">${sEscape(p.mark)}</em>`:''}${sEscape(p.after)}</p>`).join('')}${doc.sign?`<p class="study-doc-sign">${sEscape(doc.sign)}</p>`:''}${doc.kind==='contract'?'<div class="study-seal" aria-hidden="true">罗</div>':''}`:`<p>${sEscape(item.text)}</p>`}</article>
    <p class="study-credit">物证不等于完整证据。是否已有证词，以服务器手记中实际记录为准；收下文书不会自动改变人物立场。</p></div>
    <footer><button type="button" data-study="close" ${disabled}>${item.collected?'返回':'放回原处'}</button>${!item.collected?`<button type="button" class="primary-button" data-study="collect" data-object="${sEscape(item.id)}" ${disabled}>收下这条线索 →</button>`:''}</footer>
  </dialog>`;
}
