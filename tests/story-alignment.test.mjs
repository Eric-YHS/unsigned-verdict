import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, applyAction, publicState, buildContext, completeEvidence, availableNpc } from '../server/engine.mjs';
import { Store } from '../server/store.mjs';
import { validateSavedState, decodeSavedState } from '../server/save-schema.mjs';
import { DAYS, LEGACY_DAYS, TIMELINE, finalDay, storyDays, placeOpen } from '../shared/catalog.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
import { SYSTEM_PROMPT, COUNTER_PROMPT } from '../server/prompts.mjs';
import { ScriptedNarrator, testimony, persuade } from './fixtures/narrator.mjs';
import { prologueView } from '../public/prologue.mjs';
import { cinemaPlayerView, frameView } from '../public/cinema.mjs';
import { buildShots } from '../public/cinema-model.mjs';
const preview = new PreviewNarrator();
async function advance(state, count, narrator=preview) { for(let i=0;i<count;i++) state=await applyAction(state,{type:'advance'},narrator); return state; }

test('current calendar is exactly four days and three playable nights', async () => {
  let s=createGame(); const moments=[[s.day,s.phase]];
  for(let i=0;i<6;i++){s=await applyAction(s,{type:'advance'},preview); validateSavedState(s); moments.push([s.day,s.phase]);}
  assert.deepEqual(moments,[[1,'day'],[1,'night'],[2,'day'],[2,'night'],[3,'day'],[3,'night'],[4,'day']]);
  assert.equal(DAYS.length,4); assert.equal(finalDay(s),4); assert.equal(s.timeline,TIMELINE);
  await assert.rejects(applyAction(s,{type:'advance'},preview), /鉴定日/);
  assert.equal(s.revision,6);
});
test('current state rejects a fourth exploratory night and a fifth day', () => {
  for(const [d,p] of [[4,'night'],[5,'day']]){const s=createGame(); s.day=d;s.phase=p; assert.throws(()=>validateSavedState(s));}
});
test('adjudication checks daytime, location and the actual schedule', async () => {
  let s=await advance(createGame(),6);
  await assert.rejects(applyAction({...s,phase:'night'},{type:'adjudicate'},preview),/白昼/);
  await assert.rejects(applyAction({...s,location:'attic'},{type:'adjudicate'},preview),/客厅/);
  const e=await applyAction(s,{type:'adjudicate'},preview); assert.equal(e.ending.id,'fire'); assert.equal(e.day,4); assert.equal(e.phase,'day');
  assert.ok(buildShots(publicState(e)).filter(x=>x.ending).every(x=>x.day===4));
});
test('third-night correspondence and private doctor dialogue complete the connection before judgement', async () => {
  const n=new ScriptedNarrator(); let s=await advance(createGame('ai'),5,n);
  s=await applyAction(s,{type:'move',location:'garden'},n);
  assert.equal(availableNpc(s,'doctor'),true);
  s=await applyAction(s,{type:'investigate',objectId:'private-letter'},n);
  assert.equal(completeEvidence(s,'connection'),false);
  n.enqueue(testimony('connection'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'您和 Rochester 以前就认识吗？',evidenceIds:['connection']},n);
  assert.equal(completeEvidence(s,'connection'),true); validateSavedState(s);
  s=await advance(s,1,n);
  n.enqueue(persuade('connection','doubt'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'请区分旧友的叙述和您的观察。',evidenceIds:['connection']},n);
  n.enqueue(persuade('connection','lucid'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'您能够独立写下自己的判断。',evidenceIds:['connection']},n);
  s=await applyAction(s,{type:'adjudicate'},n); assert.equal(s.ending.id,'proof'); validateSavedState(s);
});
test('final-day isolation cannot make the last conversation inaccessible', async () => {
  const n=new ScriptedNarrator(); let s=await advance(createGame('ai'),6,n);
  s=await applyAction(s,{type:'investigate',objectId:'invitation'},n);
  n.enqueue(testimony('connection'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'请说明请柬上的称呼。',evidenceIds:['connection']},n);
  const quotedId=s.messages.find(m=>m.kind==='player').id;
  // Schema-valid proposal: exercise the final-day guard, not malformed-output fallback.
  n.counters.push({strategy:'isolate',target:'doctor',reply:'医生已被支开。',reason:'让他离开。',lens:null,quotedMessageIds:[quotedId]});
  n.enqueue(persuade('connection','doubt'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'请检查您立场的来源。',evidenceIds:['connection']},n);
  assert.equal(n.counterCalls.length,1);
  const counter=s.audit.findLast(a=>a.kind==='counter');
  assert.equal(counter.fallback,false); assert.equal(counter.applied,false);
  assert.equal(s.npcs.doctor.isolatedUntilDay,null); assert.equal(availableNpc(s,'doctor'),true);
  assert.doesNotMatch(s.messages.at(-1).text,/已被支开/); validateSavedState(s);
});
test('narrator context and instructions use the selected calendar deadline', () => {
  const s=createGame(), action={type:'speak',target:'doctor',text:'请听我说。',evidenceIds:[]};
  assert.deepEqual(buildContext(s,action).timeline,{finalDay:4,playableNights:3});
  const legacy=structuredClone(s); delete legacy.timeline;
  assert.deepEqual(buildContext(legacy,action).timeline,{finalDay:5,playableNights:4});
  assert.match(SYSTEM_PROMPT,/截至本局 timeline\.finalDay/);
  assert.doesNotMatch(SYSTEM_PROMPT,/Day 4-5/);
  assert.match(COUNTER_PROMPT,/day >= timeline\.finalDay 时禁止 isolate/);
});
test('unmarked v1 saves keep their original five-day history and raw bytes', async () => {
  const store=new Store(); try {
    const old=createGame(); delete old.timeline; old.day=5; old.messages[0].text=LEGACY_DAYS[0].text;
    store.create('legacy-calendar-test',old); const raw=store.getRaw('legacy-calendar-test').state;
    const read=store.get('legacy-calendar-test'); assert.deepEqual(read,old); assert.equal(finalDay(read),5);
    assert.equal(storyDays(read).length,5); assert.equal(store.getRaw('legacy-calendar-test').state,raw);
    const ended=await applyAction(read,{type:'adjudicate'},preview); assert.equal(ended.day,5);
    const restarted=await applyAction(ended,{type:'restart'},preview); assert.equal(restarted.id,old.id); assert.equal(finalDay(restarted),4); validateSavedState(restarted);
  } finally {store.close();}
});
test('legacy calendar still permits the fourth night while current games do not', async () => {
  const old=createGame(); delete old.timeline; let s=await advance(old,7);
  assert.equal(s.day,4); assert.equal(s.phase,'night'); assert.equal(placeOpen('garden',4,'night',finalDay(s)),true);
  assert.equal(placeOpen('garden',4,'night'),false);
  s=await advance(s,1); assert.equal(s.day,5); validateSavedState(s);
});
test('unknown calendar marker fails validation instead of silently choosing a schedule', () => {
  const s=createGame(); s.timeline='unexpected'; assert.throws(()=>decodeSavedState(JSON.stringify(s),s.revision), e=>e.code==='SAVE_CORRUPT');
});
test('new home has a single start form, optional dossier and no duplicate demo hero', () => {
  const html=prologueView({ready:true}); assert.match(html,/4 天 3 晚/); assert.match(html,/id="start-form"/);
  assert.match(html,/id="enter-button" type="submit"/); assert.match(html,/人物档案（可选）/);
  const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');
  const welcome=app.slice(app.indexOf('function welcome()'),app.indexOf('function locationPanel()'));
  assert.doesNotMatch(welcome,/welcome-copy|hero-art|第五天/); assert.match(welcome,/prologueView/);
});
test('consent and access control are inside the original home, not bypassed by navigation', () => {
  const html=prologueView({ready:true,mode:'ai',requiresAccessCode:true,accessCode:'<secret>',consent:false});
  assert.match(html,/id="consent"[^>]*required/); assert.match(html,/id="access-code"[^>]*required/);
  assert.match(html,/&lt;secret&gt;/); assert.doesNotMatch(html,/value="<secret>"/);
});
test('reading is an auxiliary setting and empty citation control is hidden initially', () => {
  const html=cinemaPlayerView(); assert.match(html,/<details id="playback-settings"/);
  assert.match(html,/连续文字（辅助阅读）/); assert.match(html,/data-cinema-reference[^>]*hidden/);
  assert.match(html,/查看被引用的原话/); assert.match(html,/这不是选择证据/);
});
test('whole-background zoom is removed and story gestures have separate finite animation', () => {
  const css=readFileSync(new URL('../public/cinema.css',import.meta.url),'utf8');
  const camera=css.match(/\.cinema-camera \{([^}]+)\}/)[1]; assert.doesNotMatch(camera,/infinite|animation: cinema-camera/);
  const s=createGame(); const shot=buildShots(publicState(s)).find(x=>x.speaker==='doctor');
  const html=frameView(shot); assert.match(html,/data-staging="event-driven"/);
  assert.match(html,/data-rig-actor="doctor"/); assert.match(html,/data-performance="write"/);
  assert.match(html,/data-bone="upperR"/); assert.match(html,/data-bone="lowerR"/);
  assert.match(html,/data-bone="handR"/); assert.match(html,/data-hand-prop="L"/);
  assert.doesNotMatch(html,/class="cinema-writing"|class="cinema-actor"|class="cinema-ensemble"/);
  // Finite IK gestures and the held pen/book are dynamically verified in
  // character-animation.test.mjs and both real-browser suites, not CSS names.
});
