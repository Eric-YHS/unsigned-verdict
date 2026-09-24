// Adapted from the supplied homepage/dossier prototype. See integrations/prologue-source.
export const PROLOGUE_CHARACTERS = {
  "bertha": {
    "index": "01 / 被叙述的人",
    "title": "Bertha Mason",
    "role": "我被带到英格兰，等候一纸将我永久关进阁楼的鉴定。",
    "body": "我记得自己的名字，也记得每一扇从外面锁上的门。罗切斯特说我的母亲曾经疯癫，因此我也注定如此。四天三晚里，我要找回证据与证词，让医生知道：这不是照顾，而是一场被写好的判决。",
    "quote": "“请先听我说完。”"
  },
  "rochester": {
    "index": "02 / 既定叙述的主人",
    "title": "Edward Rochester",
    "role": "我的丈夫。他比我更早向医生讲完了那个关于“疯妻”的故事。",
    "body": "作为没有继承权的次子，他被父亲送往牙买加，迎娶了有财产的我。他称自己同样被困在家族与婚姻里；但如今，他要用“遗传”与“照顾”解释我的囚禁，把我的每一句辩白都写成病症。",
    "quote": "“她又开始把记忆编成故事了。”"
  },
  "doctor": {
    "index": "03 / 尚未落笔的裁决者",
    "title": "The Physician",
    "role": "受罗切斯特邀请而来。他自认中立，手边却放着一份预先写好的鉴定。",
    "body": "精神病学刚刚获得它的权威。面对一位丈夫、一段家族病史和一所英国庄园，医生起初相信罗切斯特的说法。我要让他追问：谁提供材料、谁支付诊费、谁从这纸判决里获利。",
    "quote": "“证明不应先于查证。”"
  },
  "servant": {
    "index": "04 / 被迫沉默的见证者",
    "title": "The House Servant",
    "role": "她在庄园待得足够久，见过那些被选择性遗忘的往事。",
    "body": "她知道罗切斯特为婚姻而来的缘由，也记得母亲被关起来后如何向外求助。她害怕失去工作，更害怕成为下一个被说成“记错了”的人。若她愿意作证，碎片般的文件才会成为能够让医生重新判断的事实。",
    "quote": "“有些事我亲眼见过；只是这座房子从不鼓励人把它说出来。”"
  }
};
const ids = Object.keys(PROLOGUE_CHARACTERS);
const labels = { bertha: 'Bertha', rochester: 'Rochester', doctor: '医生', servant: '庄园仆人' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
export function nextPrologueCharacter(id, key) {
  const index = Math.max(0, ids.indexOf(id));
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids.at(-1);
  if (['ArrowRight', 'ArrowDown'].includes(key)) return ids[(index + 1) % ids.length];
  if (['ArrowLeft', 'ArrowUp'].includes(key)) return ids[(index + ids.length - 1) % ids.length];
  return id;
}
export function prologueView({ page = 'title', selected = 'bertha', hasGame = false, opening = false, hasSave = false, ready = false, mode = 'preview', requiresAccessCode = false, accessCode = '', consent = false } = {}) {
  if (!Object.hasOwn(PROLOGUE_CHARACTERS, selected)) selected = 'bertha';
  const character = PROLOGUE_CHARACTERS[selected];
  const modeCopy = mode === 'ai' ? 'AI 已配置 · 开局前需确认对话授权' : '无 AI · 预览模式';
  const entryFields = `${requiresAccessCode ? `<label for="access-code">内测访问口令</label><input id="access-code" type="password" autocomplete="current-password" value="${esc(accessCode)}" required>` : ''}${mode === 'ai' ? `<label class="consent"><input id="consent" type="checkbox" ${consent ? 'checked' : ''} required><span>我了解：游戏对话会发送至部署者配置的 AI 服务商；请勿输入个人敏感信息。</span></label>` : ''}`;
  if (page !== 'dossier') return `<main id="main" class="prologue" aria-label="未签的判决序章"><section class="title-screen" aria-labelledby="game-title"><div class="screen-vignette" aria-hidden="true"></div><div class="title-copy"><p class="eyebrow">Thornfield · 1842</p><div class="title-rule"><span></span></div><h1 id="game-title">未签的判决</h1><p class="english-title">The Unsigned Verdict</p><p class="title-question">他们替我命名。<br>这一次，我能否让自己的版本成为事实？</p><div class="game-promise"><span>4 天 3 晚</span><i></i><span>4 类证据</span><i></i><span>3 种结局</span></div><form id="start-form" class="title-start-form">${entryFields}<button class="primary-button" id="enter-button" type="submit" ${ready ? '' : 'disabled'}>${hasGame || hasSave ? '继续我的故事' : '开始故事'} <span aria-hidden="true">→</span></button></form><button class="text-button dossier-entry" id="dossier-button" type="button" data-prologue-action="dossier">人物档案（可选）</button><p class="mode-note">${modeCopy}</p></div><p class="corner-note">第一人称叙事游戏 · 找证据 · 改变裁决<br><span>内容提示：禁闭、污名化与非图解的火灾叙事</span></p></section></main>`;
  return `<main id="main" class="prologue" aria-label="人物档案"><section class="dossier-screen" aria-labelledby="dossier-title"><header class="dossier-heading"><p class="eyebrow">THORNFIELD · 1842</p><h1 id="dossier-title">人物档案</h1><p class="dossier-hint">点击人物查看介绍 · 方向键可切换</p></header><button class="back-button" id="back-button" data-prologue-action="home">← 返回首页</button><div class="character-stage" role="tablist" aria-label="人物列表"><img class="scene-art" src="/assets/prologue/dossier.avif" width="1536" height="740" alt="" aria-hidden="true">${ids.map(id => `<div class="character-emphasis emphasis-${id} ${selected === id ? 'is-visible' : ''}" aria-hidden="true"></div>`).join('')}${ids.map(id => `<button class="character character-${id} ${id === selected ? 'is-selected' : ''}" type="button" id="prologue-tab-${id}" data-character="${id}" role="tab" aria-label="查看${labels[id]}的人物介绍" aria-selected="${id === selected}" aria-controls="character-card" tabindex="${id === selected ? '0' : '-1'}"><span>${labels[id]}</span></button>`).join('')}</div><section class="character-card" id="character-card" role="tabpanel" aria-labelledby="prologue-tab-${selected}" tabindex="0"><div class="card-copy"><p class="card-index">${esc(character.index)}</p><h2 id="character-title">${esc(character.title)}</h2><p class="card-role">${esc(character.role)}</p><p class="card-body">${esc(character.body)}</p></div><div class="card-actions"><p class="card-quote">${esc(character.quote)}</p>${hasGame ? `<button class="consultation-button" id="consultation-button" data-prologue-action="consultation" ${!ready ? 'disabled' : ''}>${opening ? '进入第一天白昼会诊' : '回到当前剧情'} <span aria-hidden="true">→</span></button>` : `<form id="start-form" class="dossier-start-form">${entryFields}<button class="consultation-button" id="consultation-button" type="submit" ${!ready ? 'disabled' : ''}>${hasSave ? '继续存档中的剧情' : '进入第一天白昼会诊'} <span aria-hidden="true">→</span></button></form>`}<p class="mode-note">${modeCopy}</p></div></section><p class="dossier-footnote">档案是故事背景，不是已获得的证据。实际调查、证词与人物立场以游戏进程为准；玛丽仍会在故事中登场。</p></section></main>`;
}
