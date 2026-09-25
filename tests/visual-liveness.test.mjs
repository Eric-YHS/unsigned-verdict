import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTORS, CLIPS, PERFORMANCE_MS, samplePose, samplePov, blinkAt, castFor, performanceFor } from '../public/character-motion.mjs';
import { CinemaDirector } from '../public/cinema.mjs';
import { buildShots } from '../public/cinema-model.mjs';
import { createGame, applyAction, publicState, availableNpc, released, addMessage } from '../server/engine.mjs';
import { OBJECTS } from '../server/content.mjs';
import { placeOpen } from '../shared/catalog.mjs';
import { validateSavedState } from '../server/save-schema.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
const narrator = new PreviewNarrator();
const ambientSignature = p => JSON.stringify([p.y,p.body,p.head,p.hair,p.hem]);
function directorFixture() {
  let now=0, id=0; const tasks=new Map(), records=new Map();
  const win={document:{hidden:false},requestAnimationFrame:f=>{tasks.set(++id,f);return id;},cancelAnimationFrame:i=>tasks.delete(i),
    tick(){now+=1000/60;const jobs=[...tasks.values()];tasks.clear();jobs.forEach(f=>f(now));},get count(){return tasks.size;}};
  const storage={getItem:k=>records.get(k)||null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};
  const s={id:'liveness',revision:0,messages:[{id:'long',location:'parlor',kind:'narrative',day:1,phase:'day',text:'旁白'.repeat(75)},{id:'next',location:'parlor',kind:'narrative',day:1,phase:'day',text:'下一镜。'}]};
  const d=new CinemaDirector({window:win,storage});d.draw=()=>{};d.sync(s,{fresh:true});d.attach({});
  // Headless unit harness: no fake DOM, but exercise the actual scheduler and
  // actual pose sampler; rendered joints are tested separately in Playwright.
  d.paintPerformance=()=>{d.lastPose=samplePose('listen',PERFORMANCE_MS,{ambientMs:d.ambientMs,entering:false});};
  return {d,win,storage,s};
}
test('C1: ambient joints vary throughout the first 680ms and a 30-second hold, excluding blinks',()=>{
  for(const actor of Object.keys(ACTORS)) {
    const samples=Array.from({length:1801},(_,i)=>ambientSignature(samplePose('listen',4800,{actor,entering:false,ambientMs:i*1000/60})));
    assert.equal(new Set(samples).size,samples.length,actor);
    assert.equal(new Set(samples.slice(0,41)).size,41);
    for(const clip of CLIPS)assert.deepEqual(samplePose(clip,4800,{actor,ambientMs:9000}),samplePose(clip,30000,{actor,ambientMs:9000}));
  }
  assert.notDeepEqual(samplePov(4800,'rest',false,22000),samplePov(4800,'rest',false,29000));
});
test('C1: one real director RAF survives 30s manual hold without changing shot, save or finite gesture',()=>{
  const {d,win,s}=directorFixture(),before=JSON.stringify(s);d.playback.reveal();
  const seen=new Set();for(let i=0;i<1801;i++){win.tick();assert.equal(win.count,1);if(i>600)seen.add(ambientSignature(d.lastPose));}
  assert.equal(seen.size,1200);assert.equal(d.playback.current.messageId,'long');assert.equal(d.performanceMs,d.performanceDuration);
  assert.equal(JSON.stringify(s),before);const ambient=d.ambientMs;d.handle('next');assert.equal(d.ambientMs,ambient);d.detach();assert.equal(win.count,0);
});
test('C1: pause, hidden page, reduced motion, quotation, busy and drawer stop ambient with no catch-up',()=>{
  for(const reason of ['pause','hidden','reduced','quote','busy','suspended']) {
    const {d,win}=directorFixture();for(let i=0;i<400;i++)win.tick();
    if(reason==='pause')d.handle('pause');else if(reason==='hidden'){win.document.hidden=true;d.visibilityChanged();}
    else if(reason==='reduced')d.setSystemReduced(true);else if(reason==='quote')d.setQuoteFocus(true);
    else d.attach({}, {[reason]:true});
    const time=d.ambientMs;assert.equal(win.count,0,reason);for(let i=0;i<100;i++)win.tick();assert.equal(d.ambientMs,time);
    if(reason==='pause')d.handle('pause');else if(reason==='hidden'){win.document.hidden=false;d.visibilityChanged();}
    else if(reason==='reduced')d.setSystemReduced(false);else if(reason==='quote')d.setQuoteFocus(false);
    else d.attach({});
    win.tick();assert.equal(d.ambientMs,time);win.tick();assert.ok(d.ambientMs>time && d.ambientMs<time+20);
    d.handle('skip');assert.equal(win.count,0);d.detach();
  }
});
test('C1: ambient cursor restores only the matching story and reduced poses are time-independent',()=>{
  const {d,win,storage,s}=directorFixture();for(let i=0;i<600;i++)win.tick();d.persist();d.detach();
  const fresh=new CinemaDirector({window:win,storage});fresh.draw=()=>{};fresh.sync(s);assert.equal(fresh.ambientMs,Math.round(d.ambientMs));
  fresh.sync({...s,id:'different'},{fresh:true});assert.equal(fresh.ambientMs,0);
  for(const clip of CLIPS)for(const ambientMs of [0,600,29000,1e8])assert.deepEqual(samplePose(clip,0,{reduced:true,ambientMs}),samplePose(clip,4500,{reduced:true,ambientMs:0}));
});
test('C3: all authored yaw samples stay in the supported three-quarter range with a real return gaze',()=>{
  let samples=0,peak=0;
  for(const actor of Object.keys(ACTORS))for(const clip of CLIPS)for(let t=0;t<=30000;t+=25){
    const p=samplePose(clip,t,{actor,entering:false});samples++;peak=Math.max(peak,Math.abs(p.headYaw));assert.ok(Math.abs(p.headYaw)<=32);
  }
  assert.equal(peak,32);assert.ok(samplePose('hesitate',3300).headYaw<0);console.log('C3_YAW',JSON.stringify({samples,peak}));
});
test('C4: seeded blinks are reproducible, irregular and not synchronized between actors',()=>{
  const starts=seed=>{const out=[];let blinking=false;for(let t=0;t<180000;t+=5){const b=blinkAt(t,seed)<.5;if(b&&!blinking)out.push(t);blinking=b;}return out;};
  const all=Object.values(ACTORS).map(a=>starts(a.seed));
  for(let i=0;i<all.length;i++){
    assert.deepEqual(all[i],starts(Object.values(ACTORS)[i].seed));assert.ok(all[i].length>=58&&all[i].length<=61);
    const gaps=all[i].slice(1).map((v,j)=>v-all[i][j]);assert.ok(new Set(gaps).size>30);assert.ok(Math.min(...gaps)>900);
  }
  assert.equal(new Set(all.map(v=>JSON.stringify(v))).size,4);
  for(const bad of [NaN,Infinity,-Infinity,-1])assert.ok(Number.isFinite(blinkAt(bad)));
});
async function route() {
  let s=createGame();const act=async action=>{s=await applyAction(s,action,narrator);validateSavedState(s);};
  for(let day=1;day<=3;day++){
    if(day===2)await act({type:'investigate',objectId:'medical-notes'});
    await act({type:'advance'});
    for(const location of ['attic','study','corridor','garden']) {
      if(!placeOpen(location,s.day,s.phase))continue;
      if(s.location!==location)await act({type:'move',location});
      for(const [objectId,o] of Object.entries(OBJECTS))if(o.place===location&&released(s,o))await act({type:'investigate',objectId});
      for(const target of ['mary','servant','doctor'])if(availableNpc(s,target))await act({type:'speak',target,text:'请听我说完。',evidenceIds:[]});
    }
    await act({type:'advance'});
  }
  return s;
}
test('C2: actual four-day engine route has recorded cast or first-person hands on every shot',async()=>{
  const s=await route(),before=JSON.stringify(s),shots=buildShots(publicState(s));
  const stats={shots:shots.length,empty:0,performances:{},rooms:{}};
  for(const sh of shots){const p=performanceFor(sh),cast=castFor(sh);stats.empty+=Number(!cast.length&&!p.pov);const key=p.clip||'pov-'+p.pov;stats.performances[key]=(stats.performances[key]||0)+1;stats.rooms[sh.location]=(stats.rooms[sh.location]||0)+1;}
  assert.equal(stats.empty,0);assert.ok(shots.some(sh=>sh.day===1&&sh.phase==='night'&&sh.location==='attic'&&sh.kind==='narrative'&&castFor(sh).some(a=>a.id==='mary')));
  assert.ok(shots.filter(sh=>sh.location==='corridor').every(sh=>castFor(sh).some(a=>a.id==='servant')));
  assert.ok(shots.filter(sh=>sh.objectId==='medical-notes').every(sh=>['doctor','rochester'].every(id=>castFor(sh).some(a=>a.id===id))));
  assert.ok(shots.some(sh=>sh.objectId==='mother-journal'));
  assert.ok(shots.filter(sh=>sh.objectId==='mother-journal').every(sh=>performanceFor(sh).pov==='read'&&castFor(sh).some(a=>a.id==='mary')));
  assert.equal(JSON.stringify(s),before);console.log('C2_ROUTE',JSON.stringify(stats));
});
test('C2: proof keeps the parlor cast, escape uses actual helper identities, fire uses only POV',async()=>{
  const end=await route();
  for(const type of ['proof','escape','fire']){
    const fixture=structuredClone(end);
    if(type==='proof')fixture.npcs.doctor.lens='lucid';
    if(type==='escape'){fixture.npcs.mary.lens='lucid';fixture.npcs.mary.help='escape';}
    const s=await applyAction(fixture,{type:'adjudicate'},narrator);validateSavedState(s);assert.equal(s.ending.id,type);
    for(const sh of buildShots(publicState(s)).filter(sh=>sh.ending)){
      const ids=castFor(sh).map(a=>a.id);
      if(type==='proof')assert.ok(ids.includes('doctor')&&ids.includes('rochester'));
      if(type==='escape')assert.deepEqual(ids,['mary']);if(type==='fire')assert.deepEqual(ids,[]);
      assert.ok(performanceFor(sh).pov);
    }
  }
});
test('C2: cast snapshots do not retroactively change with isolation and are not conversation permissions',async()=>{
  let s=await applyAction(createGame(),{type:'advance'},narrator);
  const old=JSON.stringify(s.messages);s.npcs.mary.isolatedUntilDay=3;addMessage(s,'narrative','门边安静下来。');
  assert.deepEqual(s.messages.at(-1).onStage,[]);assert.equal(JSON.stringify(s.messages.slice(0,-1)),old);
  const start=createGame();assert.ok(start.messages.some(m=>m.onStage.includes('servant')));assert.equal(availableNpc(start,'servant'),false);
  await assert.rejects(()=>applyAction(start,{type:'speak',target:'servant',text:'你好',evidenceIds:[]},narrator));
});
test('C2: legacy messages keep confirmed speakers but never infer actors from arbitrary prose/final state',()=>{
  const s=createGame();s.messages=[{...s.messages[0],location:'attic',text:'医生和Rochester出现在这里。',onStage:[]}];
  let sh=buildShots(publicState(s))[0];assert.deepEqual(castFor(sh),[]);assert.equal(performanceFor(sh).pov,'rest');
  delete s.messages[0].onStage;s.messages.push({...s.messages[0],id:'mary-speaks',kind:'npc',speaker:'mary',text:'我在。'},{...s.messages[0],id:'later',text:'我低下头。'});
  assert.deepEqual(castFor(buildShots(publicState(s))[0]),[]);assert.deepEqual(castFor(buildShots(publicState(s)).at(-1)).map(a=>a.id),['mary']);
  s.ending={id:'escape',helpers:['servant']};assert.deepEqual(castFor(buildShots(s).at(-1)).map(a=>a.id),['servant']);
});
test('C2: optional cast field preserves old schema, rejects duplicates/unknown identities and malformed helpers',()=>{
  const old=createGame();old.messages.forEach(m=>delete m.onStage);assert.doesNotThrow(()=>validateSavedState(old));
  for(const invalid of [['doctor','doctor'],['bertha'],['intruder'],'doctor',[null]]){const bad=structuredClone(old);bad.messages[0].onStage=invalid;assert.throws(()=>validateSavedState(bad));}
  assert.doesNotThrow(()=>castFor({ending:'escape',helpers:'intruder'}));
});
test('S5: production study selectors match the #app-mounted dialog, with no obsolete scope',()=>{
  const css=readFileSync(new URL('../public/study.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/\.study-dialog|\.stage\s+dialog\.study-document/);
  assert.match(css,/\.study-document\[open\]/);assert.match(css,/\.study-document-body\s*\{/);
});
