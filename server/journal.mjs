import { NPCS, LOCATIONS, LENS_COPY } from '../shared/catalog.mjs';
// Render untrusted prose literally, not as HTML, links, images, or headings.
const md = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/[\\`*_{}\[\]()#+.!|~-]/g, '\\$&');
const quoted = text => md(text).split('\n').map(line => `> ${line}`).join('\n');
const phaseName = phase => phase === 'day' ? '白昼' : '夜晚';
export function journalMarkdown(state) {
  const lines = ['# 未签的判决 · 我的手记', '', `第 ${state.day} 天 · ${phaseName(state.phase)} · ${LOCATIONS[state.location].name}`, '',
    `记录模式：${state.mode === 'ai' ? 'AI 已配置（可用性以各轮披露为准）' : '无 AI 预览'}`, '',
    '## 话语材料', ''];
  if (!state.evidence.length) lines.push('尚未发现材料。', '');
  for (const ev of state.evidence) {
    lines.push(`### ${md(ev.title)}`, '', ev.status === 'complete' ? '物证与证词已放在一起。' : '仍待印证的物证。', '');
    for (const f of ev.fragments) lines.push(`**${md(f.title)}**`, '', quoted(f.text), '');
    if (ev.testimony) lines.push(`**${NPCS[ev.testimony.speaker].name}的证词**`, '', quoted(ev.testimony.text), '');
    if (ev.content) lines.push(quoted(ev.content), '');
  }
  lines.push('## 对话与经历', '');
  for (const m of state.messages) {
    const name = m.kind === 'player' ? '我 / Bertha' : NPCS[m.speaker]?.name || '我所经历的';
    // IDs are validated UUIDs, not player-provided HTML.
    lines.push(`<a id="message-${m.id}"></a>`, '', `### 第 ${m.day} 天 · ${phaseName(m.phase)} · ${name}`, '');
    if (m.target) lines.push(`对 ${NPCS[m.target].name} 说`, '');
    if (m.stageDirection) lines.push(md(m.stageDirection), '');
    if (m.kind === 'lens') lines.push(`${md(LENS_COPY[m.speaker][m.from].label)} → ${md(LENS_COPY[m.speaker][m.to].label)}`, '');
    for (const q of m.quotes || []) lines.push(`[引用我的原话 · 第 ${q.day} 天 ${phaseName(q.phase)}](#message-${q.id})`, '', quoted(q.text), '');
    lines.push(quoted(m.text), '');
  }
  if (state.notice) lines.push('## 服务说明', '', md(state.notice), '');
  if (state.ending) lines.push(`## ${md(state.ending.title)}`, '', md(state.ending.subtitle), '', quoted(state.ending.text), '',
    `鉴定书：${state.ending.signed ? '已签署' : '未签署'}`, '', '这不是通关评级，只是这次留下的版本。', '');
  return lines.join('\n');
}
