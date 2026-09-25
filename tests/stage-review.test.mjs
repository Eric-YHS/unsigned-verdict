import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTORS, CLIPS, POV_MODES, PERFORMANCE_MS, durationFor, performanceFor, castFor, samplePose, samplePov } from '../public/character-motion.mjs';
import { characterStageView, CharacterStage } from '../public/character-stage.mjs';
import { prologueView } from '../public/prologue.mjs';
import { RELEASE_ID, releaseStatus } from '../shared/release.mjs';
const shot=(extra={})=>({id:'review:0',part:0,location:'parlor',kind:'npc',speaker:'doctor',lenses:{doctor:'madness'},quotes:[],text:'请听我说完。',...extra});

test('P3: every published body clip is selected for an actor actually in the cast',()=>{
  const seen=new Set(),povs=new Set();
  for(const speaker of [...Object.keys(ACTORS),'bertha'])
  for(const kind of ['npc','counter','player','narrative','lens','discovery'])
  for(const lens of ['madness','doubt','lucid'])
  for(const ending of [undefined,'proof','escape','fire'])
  for(const location of ['parlor','attic','garden','corridor','study','memory'])
  for(const quotes of [[],[{id:'q1',text:'我的原话。'}]]){
    const s=shot({speaker,kind,ending,location,quotes,lenses:{[speaker]:lens}}),plan=performanceFor(s);
    if(plan.pov)povs.add(plan.pov);
    for(const actor of castFor(s))seen.add(actor.id===plan.id?plan.clip:'listen');
  }
  assert.deepEqual([...seen].sort(),[...CLIPS].sort());
  assert.deepEqual([...povs].sort(),[...POV_MODES].sort());
  assert.ok(!seen.has(null));
});
test('P3: no two body clips are byte-identical over 49 sampled poses',()=>{
  const joints=['body','head','upperL','lowerL','handL','upperR','lowerR','handR','thighL','shinL','footL','thighR','shinR','footR'];
  const signatures=CLIPS.map(clip=>JSON.stringify(Array.from({length:49},(_,i)=>{const p=samplePose(clip,i*100,{entering:false});return joints.map(j=>p[j]);})));
  assert.equal(new Set(signatures).size,CLIPS.length);
  for(const retired of ['sign','read','leave','discover','plead'])assert.ok(!CLIPS.includes(retired));
});
test('P4: Mary and servant speak hesitantly rather than using the passive listen track',()=>{
  for(const speaker of ['mary','servant']){
    const s=shot({speaker,lenses:{[speaker]:'madness'}}),plan=performanceFor(s);
    assert.equal(plan.clip,'hesitate'); assert.ok(castFor(s).some(a=>a.id===speaker));
    assert.notDeepEqual(samplePose(plan.clip,2200,{actor:speaker,entering:false}),samplePose('listen',2200,{actor:speaker,entering:false}));
    assert.equal(performanceFor({...s,lenses:{[speaker]:'doubt'}}).clip,'testify');
    assert.equal(performanceFor({...s,lenses:{[speaker]:'lucid'}}).clip,'reassure');
  }
});
test('P4: Rochester varies by committed citation/counter, not a fictitious mutable Lens',()=>{
  assert.equal(performanceFor(shot({speaker:'rochester'})).clip,'speak');
  assert.equal(performanceFor(shot({speaker:'rochester',quotes:[{id:'q1',text:'先前的话'}]})).clip,'quote');
  assert.equal(performanceFor(shot({speaker:'rochester',kind:'counter'})).clip,'accuse');
  for(const lens of ['madness','doubt','lucid'])assert.equal(performanceFor(shot({speaker:'rochester',lenses:{rochester:lens}})).clip,'speak');
});
test('P5: the visible hesitant track has a doorway look and a return gaze',()=>{
  const a=samplePose('hesitate',1900,{entering:false}),b=samplePose('hesitate',3300,{entering:false});
  assert.ok(a.headYaw>=26 && a.headYaw<=32); assert.ok(b.headYaw<0);assert.ok(a.turn>=20);
  assert.equal(samplePose('hesitate',PERFORMANCE_MS,{entering:false}).headYaw,0);
});
test('P6: recoil reduces the world-space distance between the two hands',()=>{
  const distance=p=>299-2*p.inset-24*Math.sin(p.wrist*Math.PI/180);
  assert.ok(distance(samplePov(2200,'recoil'))<distance(samplePov(0,'recoil'))-120);
  assert.ok(samplePov(2200,'recoil').lift<samplePov(0,'recoil').lift);
  assert.ok(!Object.hasOwn(samplePov(2200,'recoil'),'spread'));
});
test('P7: dialogue durations follow text length; semantic actions retain time',()=>{
  assert.equal(durationFor(shot({text:'嗯。'})),1200);
  assert.ok(durationFor(shot({text:'句'.repeat(60)}))>durationFor(shot({text:'嗯。'})));
  assert.equal(durationFor(shot({text:'句'.repeat(500)})),4200);
  assert.equal(durationFor(shot({kind:'discovery',text:'日记。'})),3600);
  assert.equal(durationFor(shot({ending:'proof',text:'不。'})),4200);
  assert.match(characterStageView(shot({text:'嗯。'})),/data-duration="1200"/);
});
test('P8/P9: no slice crop or unreachable Bertha body is published',()=>{
  assert.deepEqual(Object.keys(ACTORS),['doctor','rochester','servant','mary']);
  const s=shot({kind:'player',speaker:'bertha'});
  assert.equal(performanceFor(s).clip,null); assert.equal(performanceFor(s).pov,'plead');
  assert.doesNotMatch(characterStageView(s),/data-rig-actor="bertha"|xMidYMax slice/);
  assert.match(characterStageView(s),/preserveAspectRatio="xMidYMid meet"/);
});
test('entry: dossier has its own gated start form and one actionable consultation button',()=>{
  for(const page of ['title','dossier']){
    const html=prologueView({page,ready:true,mode:'ai',requiresAccessCode:true});
    for(const id of ['start-form','consent','access-code'])assert.equal(html.split(`id="${id}"`).length-1,1);
    assert.match(html,/id="consent"[^>]*required/);assert.match(html,/id="access-code"[^>]*required/);
  }
  assert.match(prologueView({page:'dossier',ready:true}),/进入第一天白昼会诊/);
  assert.match(prologueView({page:'dossier',ready:true,hasGame:true}),/data-prologue-action="consultation"/);
  assert.doesNotMatch(prologueView({page:'dossier',hasSave:true}),/返回首页开始故事|返回首页继续存档/);
});
test('P10/runtime: the new shell is four days and version mismatch is observable',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/四天三晚里/);assert.doesNotMatch(html,/五天里/);
  assert.equal(releaseStatus(RELEASE_ID),'matched');assert.equal(releaseStatus('old'),'mismatch');assert.equal(releaseStatus(undefined),'unreported');
  assert.match(readFileSync(new URL('../server/http.mjs',import.meta.url),'utf8'),/release: RELEASE_ID/);
});


test('runtime release module is served at its real shared path with ESM MIME, HEAD and validators', async t => {
  const { once } = await import('node:events');
  const { Store } = await import('../server/store.mjs');
  const { createApplication } = await import('../server/http.mjs');
  const { loadConfig } = await import('../server/config.mjs');
  const { PreviewNarrator } = await import('../server/narrator.mjs');
  const store = new Store();
  const server = createApplication({store, config:loadConfig({}), narrator:new PreviewNarrator(), rateLimits:false});
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));store.close();});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const asset = await fetch(base+'/shared/release.mjs');
  assert.equal(asset.status,200);assert.match(asset.headers.get('content-type'),/javascript/);
  assert.equal(await asset.text(),readFileSync(new URL('../shared/release.mjs',import.meta.url),'utf8'));
  const etag=asset.headers.get('etag');assert.ok(etag);
  const head=await fetch(base+'/shared/release.mjs',{method:'HEAD'});
  assert.equal(head.status,200);assert.equal(await head.text(),'');
  const cached=await fetch(base+'/shared/release.mjs',{headers:{'If-None-Match':etag}});
  assert.equal(cached.status,304);assert.equal(await cached.text(),'');
  const health=await fetch(base+'/api/health').then(r=>r.json());assert.equal(health.release,RELEASE_ID);
  const denied=await fetch(base+'/shared/schema.mjs');assert.equal(denied.status,404);await denied.text();
});


test('adaptive timing: final pose is painted even within the same 24ms throttle bucket',()=>{
  const svg={dataset:{}};
  const rig=Object.assign(Object.create(CharacterStage.prototype),{svg,duration:1960,actors:[],pov:null,last:null});
  rig.paint(1950);assert.equal(svg.dataset.motionTime,'1950');
  rig.paint(1960);assert.equal(svg.dataset.motionTime,'1960');
  rig.paint(2000);assert.equal(svg.dataset.motionTime,'1960');
});


test('upgrade: browser identity uses a previously allowed route, with one canonical release', async()=>{
  const catalog=await import('../shared/catalog.mjs');
  assert.equal(catalog.RELEASE_ID, RELEASE_ID);
  assert.equal(catalog.releaseStatus, releaseStatus);
  const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');
  assert.match(app,/import \{ RELEASE_ID, releaseStatus,.*from '\/shared\/catalog\.mjs'/);
  assert.doesNotMatch(app,/from '\/shared\/release\.mjs'/);
});
