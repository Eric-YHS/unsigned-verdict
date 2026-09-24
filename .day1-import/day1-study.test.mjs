import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { createGame, applyAction, publicState, inspectObject, buildContext, completeEvidence } from '../server/engine.mjs';
import { validateSavedState } from '../server/save-schema.mjs';
import { STUDY_DOCUMENTS, STUDY_DOCUMENT_EDITION, documentText } from '../server/study-content.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
import { Store } from '../server/store.mjs';
import { createApplication } from '../server/http.mjs';
import { loadConfig } from '../server/config.mjs';
import { journalMarkdown } from '../server/journal.mjs';
import { studyView, studyFragments, studyDocumentView } from '../public/study.mjs';
const narrator = new PreviewNarrator();
async function night() { return applyAction(await applyAction(createGame(),{type:'advance'},narrator),{type:'move',location:'study'},narrator); }
const collect = (s,id)=>applyAction(s,{type:'investigate',objectId:id},narrator);

test('study authoring: both full documents preserve every original paragraph and marker',()=>{
  const scope={window:{}};
  runInNewContext(readFileSync(new URL('../integrations/day1-study-source/scene/study-script.js',import.meta.url),'utf8'),scope,{timeout:100});
  const original=JSON.parse(JSON.stringify(scope.window.STUDY_EVIDENCE[0].leads));
  assert.deepEqual(STUDY_DOCUMENTS['marriage-copy'],original[0].doc);
  assert.deepEqual(STUDY_DOCUMENTS['father-letter'],original[1].doc);
});
test('study preview: no early document disclosure and read does not collect or advance',async()=>{
  const g=createGame();assert.throws(()=>inspectObject(g,'marriage-copy'),/无法查看/);
  assert.doesNotMatch(JSON.stringify(publicState(g)),/叁万|你只管去|documentEdition/);
  const s=await night(),before=structuredClone(s),doc=inspectObject(s,'marriage-copy');
  assert.equal(doc.collected,false);assert.match(doc.text,/叁万英镑/);assert.deepEqual(s,before);
  for(const id of ['__proto__','mother-journal','not-real'])assert.throws(()=>inspectObject(s,id),/无法查看/);
});
test('study collection: committed fragments survive storage and remain incomplete without testimony',async()=>{
  let s=await night();const rev=s.revision;
  s=await collect(s,'marriage-copy');s=await collect(s,'father-letter');
  assert.equal(s.revision,rev+2);assert.equal(s.day,1);assert.equal(s.phase,'night');
  assert.equal(studyFragments(publicState(s)).length,2);
  assert.equal(completeEvidence(s,'motive'),false);assert.equal(completeEvidence(s,'name'),false);
  assert.ok(s.messages.filter(m=>m.kind==='discovery').every(m=>m.documentEdition===STUDY_DOCUMENT_EDITION));
  validateSavedState(s);const store=new Store();try{const token=randomBytes(32).toString('hex');store.create(token,s);assert.deepEqual(publicState(store.get(token)),publicState(s));}finally{store.close();}
});
test('study notebook: acquired only, no hardcoded credibility or future document body',async()=>{
  const s=await night(),before=studyView(publicState(s));
  assert.doesNotMatch(before,/叁万|事已定下|母亲日记|可信 · 0/);
  const got=await collect(s,'father-letter');const f=studyFragments(publicState(got));
  assert.equal(f.length,1);assert.equal(f[0].id,'father-letter');
  assert.doesNotMatch(JSON.stringify(publicState(got)),/叁万英镑/);
});
test('study documents: original text goes to model context and readable export, not just a local card',async()=>{
  const s=await collect(await night(),'marriage-copy');
  assert.match(buildContext(s,{type:'speak',target:'doctor',text:'',evidenceIds:[]}).evidence[0].fragments[0],/叁万英镑/);
  assert.match(journalMarkdown(publicState(s)),/叁万英镑/);
});
test('study old save: collected excerpt is not retroactively replaced by the new paper',async()=>{
  const s=await night();s.fragments.push('father-letter');
  s.messages.push({id:randomUUID(),day:1,phase:'night',location:'study',kind:'discovery',text:'原存档旧信原文。',at:new Date().toISOString(),objectId:'father-letter',evidenceId:'motive'});
  const f=publicState(s).evidence[0].fragments[0];assert.equal(f.text,'原存档旧信原文。');assert.equal(f.document,undefined);
  assert.equal(inspectObject(s,'father-letter').text,f.text);
  const reread=await collect(s,'father-letter');assert.equal(publicState(reread).evidence[0].fragments[0].text,f.text);
  assert.equal(reread.messages.at(-1).documentEdition,undefined);validateSavedState(reread);
});
test('study legacy calendar: no new document is previewed and then silently replaced on collect',async()=>{
  const s=await night();delete s.timeline;
  const p=inspectObject(s,'marriage-copy');assert.equal(p.document,undefined);
  const after=await collect(s,'marriage-copy');assert.equal(after.messages.at(-1).text,p.text);assert.equal(publicState(after).finalDay,5);
});
test('study save edition is optional for old saves, validated when present',async()=>{
  const s=await collect(await night(),'marriage-copy');validateSavedState(s);
  s.messages.at(-1).documentEdition='unknown-v99';assert.throws(()=>validateSavedState(s));
  delete s.messages.at(-1).documentEdition;assert.doesNotThrow(()=>validateSavedState(s));
});
test('study exit does not create testimony; only a qualifying later witness turn can do that',async()=>{
  let s=await collect(await collect(await night(),'father-letter'),'marriage-copy');
  s=await applyAction(s,{type:'move',location:'corridor'},narrator);assert.deepEqual(s.testimonies,{});
  const action={type:'speak',target:'servant',text:'你记得他来这里时的家产吗？',evidenceIds:['motive']};
  const preview=await applyAction(s,action,narrator);assert.deepEqual(preview.testimonies,{});
  const model={mode:'ai',analyze:async()=>({intent:{strategy:'ask_testimony',confidence:.95,evidenceIds:['motive']},reply:'我记得他来时没有家产。',stageDirection:'仆人压低声音。',lens:null,help:'none',testimony:[{evidenceId:'motive',text:'他来时没有家产，婚事带来了嫁妆。'}],quotedMessageIds:[]})};
  const got=await applyAction(s,action,model);assert.equal(completeEvidence(got,'motive'),true);assert.equal(completeEvidence(got,'name'),false);
});
test('study document UI: native named dialog, escaped prose and no global Tab binding',()=>{
  const markup=studyDocumentView({id:'"bad',title:'<img src=x>',text:'<script>alert(1)</script>',collected:false});
  assert.match(markup,/<dialog[^>]*aria-labelledby="study-document-title"/);assert.doesNotMatch(markup,/<script|<img|id=""bad/);
  assert.match(markup,/&lt;script&gt;/);
});
test('study source build: recovered art restores byte-for-byte standalone reproducibility',()=>{
  const temp=mkdtempSync(join(tmpdir(),'study-build-'));try{
    cpSync(new URL('../integrations/day1-study-source',import.meta.url),temp,{recursive:true});
    const before=readFileSync(join(temp,'scene/study.html'));
    const result=spawnSync(process.execPath,['tools/build-standalone.mjs'],{cwd:join(temp,'scene'),encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);assert.deepEqual(readFileSync(join(temp,'scene/study.html')),before);
  }finally{rmSync(temp,{recursive:true,force:true});}
});
test('study HTTP: auth/gates, GET/HEAD/no-store, idempotent collect and strict static whitelist',async t=>{
  const store=new Store(),server=createApplication({store,narrator,config:loadConfig({}),rateLimits:false});
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));store.close();});server.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
  let res=await fetch(base+'/api/object?id=marriage-copy');assert.equal(res.status,401);await res.text();
  const token=randomBytes(32).toString('hex'),s=await night();store.create(token,s);const headers={Cookie:`verdict_session=${token}`};
  res=await fetch(base+'/api/object?id=marriage-copy',{headers});assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');assert.match((await res.json()).text,/叁万/);
  res=await fetch(base+'/api/object?id=marriage-copy',{method:'HEAD',headers});assert.equal(res.status,200);assert.equal(await res.text(),'');
  const envelope={requestId:randomUUID(),expectedRevision:s.revision,action:{type:'investigate',objectId:'marriage-copy'}};
  const write={method:'POST',headers:{...headers,'Content-Type':'application/json','X-Requested-With':'UnsignedVerdict'},body:JSON.stringify(envelope)};
  const first=await fetch(base+'/api/action',write).then(r=>r.json()),again=await fetch(base+'/api/action',write).then(r=>r.json());assert.deepEqual(again,first);assert.equal(first.revision,s.revision+1);
  for(const path of ['/study.mjs','/study.css','/study-data.mjs','/assets/study/room.jpg']){res=await fetch(base+path);assert.equal(res.status,200,path);assert.ok(res.headers.get('etag'));await res.arrayBuffer();}
  for(const path of ['/server/study-content.mjs','/integrations/day1-study-source/scene/study.html']){res=await fetch(base+path);assert.equal(res.status,404);await res.text();}
  res=await fetch(base+'/api/object',{method:'POST',headers});assert.equal(res.status,405);await res.text();
});
