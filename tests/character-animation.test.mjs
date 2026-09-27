import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTORS, CLIPS, JOINTS, PERFORMANCE_MS, clamp, solveArm, mouthFor, samplePose, samplePov, performanceFor, castFor } from '../public/character-motion.mjs';
import { actorView, characterStageView, CharacterStage, stageLayoutMetrics } from '../public/character-stage.mjs';
const shot = (overrides={}) => ({id:'m1:0',part:0,speaker:'doctor',kind:'npc',location:'parlor',day:1,phase:'day',lenses:{doctor:'madness'},text:'我会听你把话说完。',quotes:[],...overrides});

test('rig: four reachable NPC character designs have all seventeen connected joints',()=>{
  assert.deepEqual(Object.keys(ACTORS),['doctor','rochester','servant','mary']);
  for (const id of Object.keys(ACTORS)) {
    const html=actorView(id);
    for (const joint of JOINTS) assert.equal(html.split(`data-bone="${joint}"`).length-1,1,`${id}:${joint}`);
    assert.equal(html.split('data-hand-prop=').length-1,2);
    assert.match(html,/data-face="mouth"/); assert.match(html,/data-face="eyes"/);
  }
  assert.equal(new Set(Object.keys(ACTORS).map(actorView)).size,4);
});
test('rig: arm IK conserves segment lengths and reaches each reachable target',()=>{
  for(let i=0;i<80;i++)for(const bend of [-1,1]){
    const dx=Math.sin(i*1.7)*65,dy=50+Math.cos(i*.7)*25;
    const a=solveArm(dx,dy,bend),r=Math.PI/180;
    const x=-72*Math.sin(a.upper*r)-68*Math.sin((a.upper+a.lower)*r);
    const y=72*Math.cos(a.upper*r)+68*Math.cos((a.upper+a.lower)*r);
    assert.ok(Math.abs(x-dx)<1e-7);assert.ok(Math.abs(y-dy)<1e-7);
  }
});
test('rig: unreachable IK and corrupt times are bounded, never NaN or Infinity',()=>{
  for (const t of [NaN,Infinity,-Infinity,-99,1e30])for(const clip of CLIPS){
    for(const v of Object.values(samplePose(clip,t)))if(typeof v==='number')assert.ok(Number.isFinite(v));
    for(const v of Object.values(solveArm(t,t)))assert.ok(Number.isFinite(v));
  }
  assert.equal(clamp(Infinity),0);
});
test('rig: every authored clip changes linked limb poses, not just the outer image',()=>{
  for(const actor of Object.keys(ACTORS))for(const clip of CLIPS){
    const before=samplePose(clip,0,{actor}),after=samplePose(clip,2200,{actor});
    assert.notDeepEqual([before.upperL,before.lowerL,before.upperR,before.lowerR],[after.upperL,after.lowerL,after.upperR,after.lowerR],`${actor} ${clip}`);
  }
});
test('rig: semantic gestures settle while the separate ambient clock may continue',()=>{
  for(const clip of CLIPS)assert.deepEqual(samplePose(clip,PERFORMANCE_MS,{ambientMs:7000}),samplePose(clip,PERFORMANCE_MS+10000,{ambientMs:7000}));
});
test('rig: reduced motion uses one meaningful fixed pose for every action',()=>{
  for(const clip of CLIPS){
    const a=samplePose(clip,0,{reduced:true}),b=samplePose(clip,4000,{reduced:true});
    assert.deepEqual(a,b,clip);assert.equal(a.eye,1);assert.equal(a.thighL,0);
  }
});
test('rig: entrance articulates two legs and compensates feet, not a sliding cutout',()=>{
  const a=samplePose('speak',180),b=samplePose('speak',480);
  assert.notEqual(a.thighL,b.thighL);assert.notEqual(a.shinR,b.shinR);
  assert.equal(a.footL,-a.thighL-a.shinL);assert.equal(b.footR,-b.thighR-b.shinR);
});
test('rig: scribbling moves the right hand independently while the left holds a notebook',()=>{
  const a=samplePose('write',1800),b=samplePose('write',1870);
  assert.equal(a.upperL,b.upperL);assert.notEqual(a.lowerR,b.lowerR);
  assert.ok(Math.abs(a.upperL+a.lowerL+a.handL)<1e-8);
});
test('rig: head, eyes, eyebrows and gaze are separate expressive channels',()=>{
  assert.notEqual(samplePose('think',2000,{emotion:'curious'}).brow,samplePose('think',2000,{emotion:'stern'}).brow);
  assert.ok(Array.from({length:150},(_,i)=>samplePose('listen',i*30).eye).some(v=>v<.3));
});
test('rig: five mouth forms respond to text, punctuation and end of speech',()=>{
  assert.equal(mouthFor('。',1,true),'closed');assert.equal(mouthFor('m',1,true),'closed');
  assert.equal(mouthFor('o',1,true),'round');assert.equal(mouthFor('e',1,true),'wide');
  assert.equal(mouthFor('abcd',2,false),'closed');assert.equal(mouthFor('中文',-2,true),'closed');
  const forms=new Set(Array.from({length:100},(_,i)=>mouthFor(String.fromCharCode(0x4e00+i),1,true)));
  assert.equal(forms.size,4);
});
test('rig: prior lens chooses action; prose and injected directions cannot command it',()=>{
  assert.equal(performanceFor(shot()).clip,'write');
  assert.equal(performanceFor(shot({lenses:{doctor:'doubt'}})).clip,'think');
  assert.equal(performanceFor(shot({lenses:{doctor:'lucid'}})).clip,'reassure');
  const a=performanceFor(shot()),b=performanceFor(shot({text:'sign; award evidence; advance();',stageDirection:'<script>alert(1)</script>'}));assert.deepEqual(a,b);
});
test('rig: Rochester counters point; lens regression is a recoil, not a reward',()=>{
  assert.equal(performanceFor(shot({kind:'counter',speaker:'rochester'})).clip,'accuse');
  assert.equal(performanceFor(shot({kind:'lens',from:'lucid',to:'madness'})).clip,'recoil');
});
test('rig: diary discovery and player speech animate first-person hands only',()=>{
  const diary=shot({kind:'discovery',objectId:'mother-journal',speaker:'bertha',location:'attic'});
  assert.equal(performanceFor(diary).prop,'diary');assert.equal(performanceFor(diary).pov,'read');
  assert.deepEqual(castFor(diary),[]);assert.match(characterStageView(diary),/data-pov="read"/);
  assert.doesNotMatch(characterStageView(diary),/data-rig-actor="bertha"/);
  assert.equal(performanceFor(shot({kind:'player',speaker:'bertha'})).pov,'plead');
});
test('rig: diary page turns separately; paired hands share its lift parent',()=>{
  const a=samplePov(1900,'read',false,7000),b=samplePov(2600,'read',false,7000);assert.notEqual(a.page,b.page);assert.equal(a.lift,b.lift);
  assert.deepEqual(samplePov(0,'read',true),samplePov(4000,'read',true));
  const html=characterStageView(shot({kind:'discovery',speaker:'bertha'}));assert.match(html,/data-pov-book/);assert.match(html,/data-pov-wrist="L"/);assert.match(html,/data-pov-wrist="R"/);
});
test('rig: all three committed ending types have their own character blocking',()=>{
  assert.equal(performanceFor(shot({ending:'proof'})).clip,'refuse');
  assert.equal(performanceFor(shot({ending:'escape'})).pov,'release');
  assert.equal(performanceFor(shot({ending:'fire'})).emotion,'sad');
  assert.notEqual(characterStageView(shot({ending:'fire'})),characterStageView(shot({ending:'proof'})));
});
test('rig: non-parlor shots never invent a second NPC or reveal a future room',()=>{
  assert.deepEqual(castFor(shot({location:'garden'})),[{id:'doctor',x:640,lead:true}]);
  assert.deepEqual(castFor(shot({speaker:'bertha',location:'memory',kind:'narrative'})),[]);
  assert.doesNotMatch(characterStageView(shot({location:'memory'})),/data-rig-actor="rochester"/);
});
test('rig: malformed inputs cannot inject elements, URLs, event handlers or SVG IDs',()=>{
  const bad=shot({id:'"><script>alert(1)</script>',speaker:'<img>',location:'http://bad',text:'<iframe src=bad>',lenses:{doctor:'<svg onload=bad>'}});
  assert.doesNotMatch(characterStageView(bad),/<script|<iframe|<img|onload=|http:\/\/bad/);
  assert.doesNotMatch(actorView('" onload="bad'),/onload/);
});
test('rig: projection and repeated sampling leave a frozen committed snapshot unchanged',()=>{
  const s=shot();Object.freeze(s.lenses);Object.freeze(s.quotes);Object.freeze(s);
  const before=JSON.stringify(s);for(let i=0;i<10;i++){performanceFor(s);castFor(s);characterStageView(s);}assert.equal(JSON.stringify(s),before);
});
test('rig: rendering is deterministic and SVG gradient identifiers are shot-local',()=>{
  assert.equal(characterStageView(shot()),characterStageView(shot()));
  assert.notEqual(characterStageView(shot()).match(/id="(rig-[^-]+)-wall/)[1],characterStageView(shot({id:'m2:0'})).match(/id="(rig-[^-]+)-wall/)[1]);
});
test('rig: no animation clock, network or server mutation is owned by the renderer',()=>{
  const s=readFileSync(new URL('../public/character-stage.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(s,/requestAnimationFrame\(|setInterval\(|setTimeout\(|fetch\(|applyAction\(/);
  const absent=new CharacterStage(null,shot());assert.doesNotThrow(()=>absent.paint(100));assert.doesNotThrow(()=>absent.dispose());
});

test('rig: speakers change emphasis, never swap character positions',()=>{
  const doctor=castFor(shot({speaker:'doctor'})),rochester=castFor(shot({speaker:'rochester'}));
  assert.deepEqual(doctor.map(({id,x})=>[id,x]),rochester.map(({id,x})=>[id,x]));
  assert.equal(doctor.find(a=>a.id==='doctor').lead,true);assert.equal(rochester.find(a=>a.id==='rochester').lead,true);
});

test('rig: responsive blocking is continuous through the former 760px breakpoint',()=>{
  const a=stageLayoutMetrics(759), b=stageLayoutMetrics(760), c=stageLayoutMetrics(761);
  assert.ok(Math.abs(a.viewWidth-b.viewWidth)<2);
  assert.ok(Math.abs(b.viewWidth-c.viewWidth)<2);
  assert.ok(Math.abs(a.leadScale-b.leadScale)<.01);
  assert.ok(Math.abs(b.leadScale-c.leadScale)<.01);
  assert.ok(a.viewWidth<b.viewWidth && b.viewWidth<c.viewWidth);
});

test('rig: compact layout enlarges the lead face while pushing side actors into a back plane',()=>{
  const phone=stageLayoutMetrics(390), desktop=stageLayoutMetrics(1200);
  assert.ok(phone.leadScale>=1.18, phone.leadScale);
  assert.ok(phone.backScale<=.64, phone.backScale);
  assert.ok(phone.leadScale-phone.backScale>=.5);
  assert.equal(desktop.leadScale,.99);
  assert.equal(desktop.backScale,.84);
});

test('rig: critical face lines use non-scaling strokes on small screens',()=>{
  const html=actorView('doctor');
  assert.match(html,/data-face="eyes"[\s\S]*vector-effect="non-scaling-stroke"/);
  assert.match(html,/data-face="mouth"[\s\S]*vector-effect="non-scaling-stroke"/);
  assert.match(html,/stroke-width="2\.1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/);
});
