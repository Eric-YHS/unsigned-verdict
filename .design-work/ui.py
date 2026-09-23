from pathlib import Path

def edit(path, pairs):
    p=Path(path); s=p.read_text()
    for old,new in pairs:
        assert old in s, (path,old)
        s=s.replace(old,new)
    p.write_text(s)

edit('public/prologue.mjs',[
 ('这五天里','四天三晚里'), ('<span>5 天</span>','<span>4 天 3 晚</span>'),
 ("ready = false, mode = 'preview' } = {}", "ready = false, mode = 'preview', requiresAccessCode = false, accessCode = '', consent = false } = {}"),
 ('<button class="primary-button" id="enter-button" type="button" data-prologue-action="dossier">开始这五天 <span aria-hidden="true">→</span></button>', '''<form id="start-form" class="title-start-form">${requiresAccessCode ? `<label for="access-code">内测访问口令</label><input id="access-code" type="password" autocomplete="current-password" value="${esc(accessCode)}" required>` : ''}${mode === 'ai' ? `<label class="consent"><input id="consent" type="checkbox" ${consent ? 'checked' : ''} required><span>我了解：游戏对话会发送至部署者配置的 AI 服务商；请勿输入个人敏感信息。</span></label>` : ''}<button class="primary-button" id="enter-button" type="submit" ${ready ? '' : 'disabled'}>${hasSave ? '继续我的故事' : '开始故事'} <span aria-hidden="true">→</span></button></form><button class="text-button dossier-entry" id="dossier-button" type="button" data-prologue-action="dossier">人物档案（可选）</button>'''),
 ("hasSave ? '继续已有存档' : '第一次会诊'", "hasSave ? '返回首页继续存档' : '返回首页开始故事'"),
])
p=Path('public/app.mjs'); s=p.read_text()
a=s.index('function welcome() {'); b=s.index('function locationPanel()',a)
s=s[:a]+'''function welcome() {
  return `${errorBox()}${prologueView({ page: recoveryRequired ? 'title' : entryPage, selected: prologueCharacter, hasGame: !!game, hasSave: savedAvailable, ready: !!health && !busy, mode: health?.mode, requiresAccessCode: health?.requiresAccessCode, accessCode, consent })}`;
}
'''+s[b:]
s=s.replace("import { DAYS, LOCATIONS", "import { DAYS, finalDay, storyDays, LOCATIONS")
s=s.replace("let presentation = presentationMode(cinemaStorage), cinemaDrawer = null, citationReturn = null;", "let presentation = presentationMode(cinemaStorage), cinemaDrawer = null, citationReturn = null;\nlet playbackSettingsOpen = false;")
s=s.replace('DAYS[game.day - 1]', 'storyDays(game)[game.day - 1]').replace('DAYS.map(', 'storyDays(game).map(')
s=s.replace('当前为第五天叙事中的第${game.day}天', '${finalDay(game)}天叙事中的第${game.day}天')
s=s.replace('game.day === 5', 'game.day === finalDay(game)').replace('game.day < 5', 'game.day < finalDay(game)')
s=s.replace('placeOpen(id, game.day, game.phase)', 'placeOpen(id, game.day, game.phase, finalDay(game))')
s=s.replace('<span class="eyebrow">第五天 · 鉴定之后</span>', '<span class="eyebrow">第${dayNames[game.day - 1]}天 · 鉴定之后</span>')
s=s.replace("${presentation === 'cinema' ? '阅读模式' : '动画模式'}", "${presentation === 'cinema' ? '连续文字（辅助阅读）' : '返回剧情演出'}")
s=s.replace("entryPage = 'setup'", "entryPage = 'title'")
a=s.index("  $('#app').innerHTML = prologueOpen ||"); b=s.index('\n  // One busy policy',a)
s=s[:a]+'''  $('#app').innerHTML = prologueOpen || !game ? welcome()
    : (presentation === 'cinema' && director.active) ? cinemaScreen() : game.ending && endingOpen ? endingScreen() : presentation === 'cinema' ? cinemaScreen() : gameScreen();
  if (game && !game.timeline && !prologueOpen) $('#app').insertAdjacentHTML('afterbegin', '<p class="notice-banner" role="status">这是旧版五天存档，保留原进度与记录。重新开始将采用四天三晚；需要保留旧记录可先导出手记。</p>');
'''+s[b:]
s=s.replace('  const savedFocus = rememberFocus();', "  const savedFocus = rememberFocus();\n  playbackSettingsOpen = $('#playback-settings')?.open ?? playbackSettingsOpen;")
s=s.replace("  const drawer = $('#cinema-drawer');", "  if ($('#playback-settings')) $('#playback-settings').open = playbackSettingsOpen;\n  const drawer = $('#cinema-drawer');")
s=s.replace('cinemaDrawer = null; citationReturn = null; citationReturn = null; render();','cinemaDrawer = null; citationReturn = null; render();')
s=s.replace("if (event.target.closest('[data-action=presentation]')) {", "if (event.target.closest('[data-action=presentation]')) {\n    if ($('#playback-settings')) $('#playback-settings').open = false; playbackSettingsOpen = false;")
s=s.replace('当前为第五天','当前为第四天')
s=s.replace("entryPage === 'setup' ? $('#access-code') || $('#consent') || $('#start-form button') : $('#enter-button')", "entryPage === 'title' ? $('#access-code') || $('#consent') || $('#start-form button') : $('#enter-button')")
p.write_text(s)

edit('public/scenes.mjs', [('第五天才是最终鉴定。', '${state.timeline ? "第四天" : "第五天"}才是最终鉴定。'),
 ("'医生到访桑菲尔德。${state.timeline ? \"第四天\" : \"第五天\"}才是最终鉴定。'", '`医生到访桑菲尔德。${state.timeline ? "第四天" : "第五天"}才是最终鉴定。`')])
edit('public/cinema-model.mjs', [('day: message.day, phase:', 'finalDay: state.finalDay || (state.timeline ? 4 : 5), day: message.day, phase:')])
edit('public/cinema.mjs',[
 ("shot.ending ? '第五天 · 鉴定之后 / 结局演出'", "shot.ending ? `第${cDay[shot.day - 1]}天 · 鉴定之后 / 结局演出`"),
 ('data-shot="${cEscape(shot.id)}"', 'data-staging="event-driven" data-shot="${cEscape(shot.id)}"'),
 ('<nav class="cinema-quick-controls" aria-label="阅读与播放快捷入口">', '<nav class="cinema-quick-controls" aria-label="剧情播放控制">'),
 ('      <button type="button" data-action="presentation">阅读模式</button>\n      <button type="button" data-cinema-reference aria-controls="cinema-quotes" disabled>本句引用</button>', '''      <button type="button" data-cinema-reference aria-controls="cinema-quotes" hidden disabled>查看被引用的原话</button>
      <details id="playback-settings" class="playback-settings"><summary id="playback-settings-toggle">播放与辅助设置</summary><div><p>同一段剧情、同一个存档。连续文字用于回看、读屏或不想等待逐句播放时使用，不是另一套玩法。</p><button type="button" data-action="presentation">连续文字（辅助阅读）</button></div></details>'''),
 ('<div id="cinema-quotes" role="group" aria-label="本句来源引用">', '<p id="cinema-quote-help" class="cinema-quote-help" hidden>这段回应引用了你之前说过的话。查看原话可以回到当时的完整记录；这不是选择证据。</p><div id="cinema-quotes" role="group" aria-label="被引用的原话">'),
 ('Tab 可直达自动播放、阅读模式和本句引用', 'Tab 可直达自动播放、有引用时的原话入口，以及播放与辅助设置'),
 ("root.querySelector('[data-cinema-reference]').disabled = !shot.quotes.length || this.busy;", "root.querySelector('[data-cinema-reference]').disabled = !shot.quotes.length || this.busy;\n    root.querySelector('[data-cinema-reference]').hidden = !shot.quotes.length;\n    root.querySelector('#cinema-quote-help').hidden = !shot.quotes.length;\n    root.querySelector('#playback-settings-toggle').setAttribute('aria-disabled', String(this.busy));\n    root.querySelector('#playback-settings-toggle').tabIndex = this.busy ? -1 : 0;"),
 (" 正在查看本句引用，自动推进暂缓。", " 正在查看被引用的原话，自动推进暂缓。"),
 ('    ${actor ? `<figure', '''    ${speaker === 'doctor' && actor ? `<div class="cinema-writing" data-gesture="${lens || 'madness'}" aria-hidden="true"><svg viewBox="0 0 180 100"><path class="writing-page" d="M12 30h142l-12 60H4z"/><path class="writing-lines" d="M24 49h70m-74 14h57m-61 14h74"/><g class="writing-pen"><path d="M91 68l51-58 8 7-50 59z"/><path d="M91 68l-3 13 12-5"/></g></svg></div>` : ''}
    ${actor ? `<figure'''),
])

p=Path('public/prologue.css'); p.write_text(p.read_text()+'''
/* One entrance, retaining the supplied manor design instead of a second demo title. */
.title-start-form { display: grid; gap: .8rem; max-width: 32rem; margin: 1.4rem 0 .6rem; }
.title-start-form label, .title-start-form input { font-size: 1rem; line-height: 1.7; }
.title-start-form > input { width: 100%; padding: .6rem; background: #1b2118; color: #f4eddf; border: 1px solid #b3a37f; }
.title-start-form .consent { display: flex; align-items: flex-start; gap: .7rem; padding: .8rem; background: #1b2118; color: #f4eddf; }
.title-start-form .consent input { flex: 0 0 auto; width: 1.2rem; height: 1.2rem; margin-top: .3rem; }
.title-start-form button, .dossier-entry { min-height: 44px; font-size: 1rem; }
.dossier-entry { color: #f4eddf; background: #1b2118; border: 1px solid #b3a37f; padding: .5rem .8rem; }
.title-screen:has(.title-start-form) { height: auto; min-height: 100svh; }
.title-screen:has(.title-start-form) .title-copy { position: relative; }
@media (max-width: 600px) { .title-start-form { max-width: 100%; } }
''')
p=Path('public/cinema.css'); s=p.read_text()
s=s.replace('animation: cinema-camera 13s ease-in-out infinite alternate;', 'animation: none; transform: none;')
s += '''
/* Story-directed movement, not perpetual zooming of the whole background. */
.playback-settings { position: relative; max-width: 100%; font-size: 1rem; }
.playback-settings summary { cursor: pointer; min-height: 44px; padding: .65rem .9rem; border: 1px solid #73654e; border-radius: 3px; }
.playback-settings summary:focus-visible { outline: 2px solid #f0c887; outline-offset: 3px; }
.playback-settings > div { max-width: 38rem; padding: .8rem; background: #25281f; line-height: 1.8; }
.playback-settings[open] { flex: 1 1 100%; }
.playback-settings p { margin: 0 0 .6rem; }
.cinema-quote-help { font-size: .875rem; line-height: 1.8; color: #ded3bf; margin: .8rem 0 0; }
.cinema-quick-controls [hidden], .cinema-dialogue [hidden] { display: none !important; }
.cinema-writing { position: absolute; bottom: 9%; left: 46%; width: clamp(115px, 16vw, 190px); z-index: 3; pointer-events: none; }
.cinema-writing svg { width: 100%; filter: drop-shadow(0 6px 8px #0007); }
.writing-page { fill: #d9c7a1; stroke: #a38a61; }
.writing-lines { fill: none; stroke: #8e7a58; opacity: .6; }
.writing-pen { fill: #383426; stroke: #e5cc98; transform-origin: 95px 73px; }
[data-gesture=madness] .writing-pen { animation: pen-note .8s ease-in-out 2; }
[data-gesture=doubt] .writing-pen { animation: pen-hesitate 1s ease-out both; }
[data-gesture=lucid] .writing-pen { animation: pen-set-down .9s ease-out both; }
@keyframes pen-note { 50% { transform: translate(6px, -2px) rotate(4deg); } }
@keyframes pen-hesitate { to { transform: translateY(-12px) rotate(-9deg); } }
@keyframes pen-set-down { to { transform: translate(16px, 7px) rotate(53deg); } }
/* These additional gestures obey the same pause/reduced-motion contract. */
.cinema.is-paused .writing-pen { animation-play-state: paused !important; }
.cinema.is-reduced .writing-pen { animation: none !important; }
@media (prefers-reduced-motion: reduce) { .writing-pen { animation: none !important; } }
@media (max-width: 600px) { .cinema-writing { left: 42%; bottom: 8%; width: 100px; } }
'''
p.write_text(s)
