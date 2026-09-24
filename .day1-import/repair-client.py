from pathlib import Path
r=Path.cwd()
def change(f,o,n):
 p=r/f;s=p.read_text();assert s.count(o)==1,(f,o[:90],s.count(o));p.write_text(s.replace(o,n))
f='public/app.mjs'
loader='''// New scene modules are loaded only after the running server confirms this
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
'''
change(f,"import { sceneView }",loader+"import { sceneView }")
change(f,"let playbackSettingsOpen = false;", "let playbackSettingsOpen = false;\nlet studySpot = null, studyModal = null, studyReturnFocus = null, studyChecklistOpen = true;")
change(f,"ready: !!health && !busy && releaseStatus(health.release)","ready: !!health && studyLoaded && !busy && releaseStatus(health.release)")
change(f,"if (busy || !health || releaseStatus(health.release)","if (busy || !health || !studyLoaded || releaseStatus(health.release)")
change(f,"health = await api('/health'); game = await api('/session');", "health = await api('/health'); await ensureStudy(); game = await api('/session');")
change(f,"  health = await api('/health');\n  try", "  health = await api('/health'); await ensureStudy();\n  try")
change(f,"} catch { error = '暂时无法连接游戏服务。请检查服务是否启动，再刷新页面。'; }", "} catch (err) { error = health ? err.message : '暂时无法连接游戏服务。请检查服务是否启动，再刷新页面。'; }")
change(f,"function investigateTab() {\n", "function investigateTab() {\n  if (studyAvailable(game)) return studyView(game, {busy, spotId: studySpot});\n")
change(f,"const attrs = ['data-quote',", "const attrs = ['data-study', 'data-spot', 'data-object', 'data-study-document', 'data-quote',")
change(f,": ['#speech', '#story-content', '[data-action=advance]', '#main'];", ": ['#study-room', '#speech', '#story-content', '[data-action=advance]', '#main'];")
change(f,"${ev.fragments.map(f => `<h4>${escape(f.title)}</h4><p>${escape(f.text)}</p>`).join('')}","${ev.fragments.map(f => `<h4>${escape(f.title)}</h4><p>${escape(f.text)}</p>${f.document ? `<button type=\"button\" class=\"small-button\" data-study-document=\"${escape(f.id)}\">查看文书原件</button>` : ''}`).join('')}")
change(f,"  const playing = director.active;", "  const playing = director.active;\n  const study = studyAvailable(game) && !playing;")
change(f,"cinemaDrawer === 'places' ? locationPanel() + investigateTab()", "cinemaDrawer === 'places' ? locationPanel() + (studyAvailable(game) ? '<p class=\"cinema-waiting\">书房热点位于剧情舞台，返回即可查看。演出尚未结束时，先继续或跳过本段。</p><button class=\"small-button\" data-cinema-close>返回书房舞台</button>' : investigateTab())")
change(f,"      ${cinemaPlayerView()}\n", "      ${study ? studyView(game, {busy, spotId: studySpot}) + `<details class=\"study-playback\"><summary>回看本场演出与播放设置</summary>${cinemaPlayerView()}</details>` : cinemaPlayerView()}\n")
change(f,"${shortcuts}${diary &&", "${study ? '' : shortcuts}${game.timeline && game.day === 1 && game.phase === 'night' && game.location !== 'study' ? '<button class=\"small-button\" data-study=\"enter\">前往书房 · 夜间搜证 →</button>' : ''}${diary &&")
change(f,'${composer()}</section>`}', '${study ? \'\' : composer()}</section>`}')
change(f,"  else expandedEvidence.clear();", "  else { expandedEvidence.clear(); studySpot = null; studyModal = null; studyReturnFocus = null; }")
change(f,"  const savedFocus = rememberFocus();", "  const savedFocus = rememberFocus();\n  studyChecklistOpen = $('.study-checklist')?.open ?? studyChecklistOpen;")
change(f,"  const version = releaseStatus(health?.release);", "  if (studyModal && game && !prologueOpen) $('#app').insertAdjacentHTML('beforeend', studyDocumentView(studyModal, {busy}));\n  const version = releaseStatus(health?.release);")
change(f,"suspended: !!cinemaDrawer,", "suspended: !!cinemaDrawer || !!studyModal,")
change(f,"  if (!busy) {\n    if (focusFlow", '''  if ($('.study-checklist')) $('.study-checklist').open = studyChecklistOpen;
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
    if (!busy) focusElement(documentDialog.querySelector('[data-study=collect]') || documentDialog.querySelector('[data-study=close]'));
  }
  if (!busy && !documentDialog) {
    if (focusFlow''')
change(f,"  cinemaDrawer = null; citationReturn = null;\n  if (retry", "  cinemaDrawer = null; citationReturn = null; studyModal = null;\n  if (retry")
helpers='''function closeStudy() {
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
'''
change(f,"$('#app').addEventListener('input'",helpers+"$('#app').addEventListener('input'")
change(f,"  if (busy) return;\n  if (presentation", "  if (busy) return;\n  if (event.target.closest('#study-room') && !studyModal && !cinemaDrawer && !event.target.closest('input,textarea,select,[contenteditable]') && !event.isComposing && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {\n    if (/^[1-5]$/.test(event.key)) { event.preventDefault(); inspectStudy(STUDY.hotspots[Number(event.key)-1].id); return; }\n    if (event.key.toLowerCase() === 'n') { event.preventDefault(); document.querySelector('[data-study=notebook]')?.click(); return; }\n  }\n  if (presentation")
change(f,"  const referenceButton =",'''  const docButton = event.target.closest('[data-study-document]');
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
  const referenceButton =''')
