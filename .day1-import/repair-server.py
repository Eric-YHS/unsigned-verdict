from pathlib import Path
import json,subprocess
r=Path.cwd()
def change(file,old,new):
 p=r/file;s=p.read_text();assert s.count(old)==1,(file,old[:100],s.count(old));p.write_text(s.replace(old,new))
change('server/engine.mjs',"import { GameError }", "import { STUDY_DOCUMENTS, STUDY_DOCUMENT_EDITION, documentText } from './study-content.mjs';\nimport { GameError }")
anchor='export function publicState(state) {'
helper='''// A collected document is a snapshot of what this save actually discovered.
// Old messages keep their original excerpt; never silently rewrite old papers.
export function collectedObject(state, id) {
  const item = OBJECTS[id];
  const original = state.messages.find(m => m.objectId === id && m.kind === 'discovery');
  const doc = original?.documentEdition === STUDY_DOCUMENT_EDITION ? STUDY_DOCUMENTS[id] : null;
  return { id, title: item.title, text: original?.text || item.text, ...(doc ? { document: doc } : {}) };
}
export function inspectObject(state, id) {
  const item = OBJECTS[id];
  if (state.ending || !Object.hasOwn(STUDY_DOCUMENTS, id) || !item || item.place !== state.location || !released(state, item) || !placeOpen(item.place, state.day, state.phase, finalDay(state))) {
    throw new GameError('这份文书现在无法查看，请先在开放时段前往书房。', 400, 'OBJECT_UNAVAILABLE');
  }
  if (!state.timeline) return { ...collectedObject(state,id), collected: state.fragments.includes(id) };
  if (state.fragments.includes(id)) return { ...collectedObject(state,id), collected: true };
  return { id, title: item.title, text: documentText(STUDY_DOCUMENTS[id]), document: STUDY_DOCUMENTS[id], collected: false };
}
'''+anchor
change('server/engine.mjs',anchor,helper)
change('server/engine.mjs',".map(key => ({ id: key, title: OBJECTS[key].title, text: OBJECTS[key].text }))", ".map(key => collectedObject(state, key))")
change('server/engine.mjs',".map(key => OBJECTS[key].text)", ".map(key => collectedObject(state, key).text)")
old="    addMessage(state, item.evidence ? 'discovery' : 'narrative', `${repeat ? '我再次翻看它。' : ''}${finalDay(state) === 4 ? item.text.replaceAll('第五天', '第四天') : item.text}`, { objectId: action.objectId, evidenceId: item.evidence });"
new="""    const prior = state.messages.find(m => m.objectId === action.objectId && m.kind === 'discovery');
    const doc = !prior && state.timeline ? STUDY_DOCUMENTS[action.objectId] : null;
    const text = prior?.text || (doc ? documentText(doc) : finalDay(state) === 4 ? item.text.replaceAll('第五天', '第四天') : item.text);
    addMessage(state, item.evidence ? 'discovery' : 'narrative', `${repeat ? '我再次翻看它。' : ''}${text}`, { objectId: action.objectId, evidenceId: item.evidence,
      ...(doc || prior?.documentEdition === STUDY_DOCUMENT_EDITION ? {documentEdition: STUDY_DOCUMENT_EDITION} : {}) });"""
change('server/engine.mjs',old,new)
change('server/content.mjs', '父亲的旧信把殖民地婚姻与家产连在一起。证人记得，Rochester 来时身无分文。', '父亲的旧信指向一桩事先安排的殖民地婚姻。证人记得，Rochester 来时身无分文。')
change('server/content.mjs', '契约副本上的名字与财产条款一起被修改。证人记得律师在场。', '契约副本上的名字与财产条款，被我同证人的记忆放在一起。证人记得改名时律师在场。')
change('server/save-schema.mjs', "import { OBJECTS }", "import { STUDY_DOCUMENTS, STUDY_DOCUMENT_EDITION } from './study-content.mjs';\nimport { OBJECTS }")
change('server/save-schema.mjs',"    requireValid(optional(m, 'stageDirection'", "    requireValid(optional(m, 'documentEdition', v => v === STUDY_DOCUMENT_EDITION && m.kind === 'discovery' && Object.hasOwn(STUDY_DOCUMENTS, m.objectId)));\n    requireValid(optional(m, 'stageDirection'")
change('server/http.mjs', 'GameError, publicState', 'GameError, publicState, inspectObject')
change('server/http.mjs',"  '/api/action': ['POST']", "  '/api/object': ['GET', 'HEAD'], '/api/action': ['POST']")
change('server/http.mjs', "        if (path === '/api/session' && method === 'GET')", "        if (path === '/api/object') return json(res, 200, inspectObject(state, url.searchParams.get('id')));\n        if (path === '/api/session' && method === 'GET')")
change('server/http.mjs', 'const MIME = {', "const MIME = { '.jpg': 'image/jpeg',")
change('server/http.mjs', '["/character-motion.mjs",', '["/study.mjs", "/study-data.mjs", "/study.css", "/assets/study/room.jpg", "/character-motion.mjs",')
change('shared/catalog.mjs', "'2026.09.24.2'", "'2026.09.24.3'")
change('public/index.html', '  <link rel="stylesheet" href="/cinema.css">', '  <link rel="stylesheet" href="/cinema.css">\n  <link rel="stylesheet" href="/study.css">')
