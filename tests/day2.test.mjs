import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, publicState, completeEvidence, canAskTestimony, buildContext } from '../server/engine.mjs';
import { validateSavedState } from '../server/save-schema.mjs';
import { Store } from '../server/store.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
import { ScriptedNarrator, turn, testimony, persuade } from './fixtures/narrator.mjs';
import { sceneView } from '../public/scenes.mjs';

function scenario(narrator = new ScriptedNarrator()) {
  let state = createGame(narrator.mode);
  return { narrator, get state(){return state;}, set state(value){state=value;},
    async do(action, proposal) { if(proposal) narrator.enqueue(proposal); state=await applyAction(state,action,narrator); validateSavedState(state); return state; },
    advance(){return this.do({type:'advance'});}, move(location){return this.do({type:'move',location});}, inspect(objectId){return this.do({type:'investigate',objectId});},
    talk(target, proposal, text='这份材料里，有什么是您亲眼见过的？', evidenceIds=[]){return this.do({type:'speak',target,text,evidenceIds},proposal);}
  };
}
async function night1(h){ await h.advance(); await h.move('study'); await h.inspect('father-letter'); await h.inspect('marriage-copy'); }
async function day2(h){ await night1(h); await h.advance(); }
async function night2(h, notes=true){ await day2(h); if(notes) await h.inspect('medical-notes'); await h.advance(); await h.inspect('mother-journal'); }

test('Day 1 and Day 2 use one presentation, distinct persisted dialogue, and no render effects', async () => {
  const h=scenario(), first=sceneView(publicState(h.state));
  assert.match(first,/第一次会诊/); assert.match(first,/dossier.avif/);
  await h.advance(); await h.advance();
  const before=structuredClone(h.state), html=sceneView(publicState(h.state));
  assert.match(html,/第二次会诊/); assert.match(html,/dossier.avif/); assert.match(html,/你今天觉得自己怎样/);
  for(let i=0;i<3;i++) sceneView(publicState(h.state));
  assert.deepEqual(h.state,before); assert.equal(h.state.npcs.doctor.lens,'madness'); assert.equal(h.narrator.calls.length,0);
});
test('Day 1 night evidence can be witnessed before Day 2 consultation', async () => {
  const h=scenario(); await night1(h); await h.move('corridor');
  await h.talk('servant',testimony('motive'),'这封旧信提到家业，他那时为什么来？',['motive']);
  await h.talk('servant',testimony('name'),'你见过契约上的律师吗？',['name']);
  await h.advance();
  assert.equal(h.state.day,2); assert.equal(h.state.location,'parlor');
  assert.ok(completeEvidence(h.state,'motive')); assert.ok(completeEvidence(h.state,'name'));
  assert.equal(h.state.npcs.doctor.lens,'madness'); assert.equal(h.narrator.counterCalls.length,0);
});
test('Day 2 diary is invisible and cannot be investigated before night', async () => {
  const h=scenario(); await h.move('attic'); await assert.rejects(h.inspect('mother-journal'));
  await h.advance(); await h.advance(); await h.move('attic');
  assert.ok(!publicState(h.state).objects.some(item=>item.id==='mother-journal'));
  await assert.rejects(h.inspect('mother-journal'));
  assert.ok(!JSON.stringify(buildContext(h.state,{type:'speak'}).evidence).includes('今天也没有人来'));
});
test('Day 2 night diary then servant produces testimony only through a real qualified question', async () => {
  const h=scenario(); await night2(h); assert.equal(completeEvidence(h.state,'heredity'),false);
  assert.equal(h.state.location,'attic'); assert.ok(canAskTestimony(h.state,'heredity'));
  await h.move('corridor'); await h.talk('servant',testimony('heredity'),'日记中的那些禁闭日子，你亲眼见过吗？',['heredity']);
  assert.ok(completeEvidence(h.state,'heredity')); assert.equal(h.state.testimonies.heredity.speaker,'servant');
  assert.equal(h.state.npcs.servant.lens,'madness'); assert.equal(h.narrator.counterCalls.length,0);
});
test('Missing notes: witness account persists but full evidence and persuasion stay gated', async () => {
  const h=scenario(); await night2(h,false); await h.move('corridor');
  await h.talk('servant',testimony('heredity')); assert.ok(h.state.testimonies.heredity);
  assert.equal(completeEvidence(h.state,'heredity'),false);
  assert.match(h.state.messages.findLast(m=>m.kind==='discovery').text,/还不是完整证据/);
  await h.talk('servant',persuade('heredity')); assert.equal(h.state.npcs.servant.lens,'madness');
  await h.advance(); await h.inspect('medical-notes'); assert.ok(completeEvidence(h.state,'heredity'));
});
test('Diary-only inquiry cannot also grant a Lens change or escape in the same turn', async () => {
  const h=scenario(); await night2(h); await h.move('corridor');
  await h.talk('servant',{...testimony('heredity'),lens:{state:'doubt',reason:'刚拿到证词。'},help:'relay'});
  assert.equal(h.state.testimonies.heredity,undefined); assert.equal(h.state.npcs.servant.lens,'madness'); assert.equal(h.state.npcs.servant.help,'none');
});
test('No diary / wrong witness / unsolicited output cannot manufacture mother testimony', async () => {
  const h=scenario(); await day2(h); await h.inspect('medical-notes'); await h.move('corridor');
  await h.talk('servant',testimony('heredity')); assert.equal(h.state.testimonies.heredity,undefined);
  await h.advance(); await h.inspect('mother-journal'); await h.move('corridor');
  await h.talk('servant',turn({testimony:[{evidenceId:'heredity',text:'无请求的证词'}]})); assert.equal(h.state.testimonies.heredity,undefined);
  await h.advance(); await h.talk('doctor',testimony('heredity')); assert.equal(h.state.testimonies.heredity,undefined);
});
test('Day 2 refusal/preview does not auto-complete testimony or advance time', async () => {
  for(const narrator of [new ScriptedNarrator(),new PreviewNarrator()]) {
    const h=scenario(narrator); await night2(h); await h.move('corridor');
    await h.talk('servant',undefined,'请听听日记里的话。',['heredity']);
    assert.equal(h.state.day,2); assert.equal(h.state.phase,'night'); assert.equal(h.state.location,'corridor');
    assert.equal(completeEvidence(h.state,'heredity'),false); assert.equal(h.state.npcs.servant.lens,'madness');
  }
});
test('Missed diary remains reachable on Day 3; Mary is still an alternative witness', async () => {
  const h=scenario(); await day2(h); await h.inspect('medical-notes'); await h.advance(); await h.advance();
  await h.move('attic'); await h.inspect('mother-journal'); await h.advance();
  await h.talk('mary',testimony('heredity')); assert.ok(completeEvidence(h.state,'heredity'));
});
test('Old v1 saves keep identity, journal, revision and first message on read/revisit', async t => {
  const h=scenario(); await day2(h); const s=structuredClone(h.state);
  // No required new scene cursor/version. Even a save made before the opening was added is valid.
  s.messages=s.messages.slice(0,1); s.fragments=[]; s.testimonies={};
  const store=new Store(); t.after(()=>store.close()); store.create('test-token',s);
  const restored=store.get('test-token'); sceneView(publicState(restored));
  assert.deepEqual(restored,s); assert.deepEqual(store.get('test-token'),s);
});
test('Day 2 counter only follows actual Lens change and quotes real messages', async () => {
  const h=scenario(); await night1(h); await h.move('corridor'); await h.talk('servant',testimony('motive')); await h.advance();
  await h.talk('doctor',turn()); assert.equal(h.narrator.counterCalls.length,0);
  await h.talk('doctor',persuade('motive')); assert.equal(h.narrator.counterCalls.length,1);
  const counter=h.state.messages.findLast(m=>m.kind==='counter');
  for(const q of counter.quotes) assert.equal(h.state.messages.find(m=>m.id===q.id&&m.kind==='player')?.text,q.text);
  await h.talk('doctor',persuade('motive','lucid')); assert.equal(h.state.npcs.doctor.lens,'doubt'); assert.equal(h.narrator.counterCalls.length,1);
});
test('Wrong-room speech and early/wrong-room adjudication are rejected without consuming an action', async () => {
  const h=scenario(), old=structuredClone(h.state);
  await assert.rejects(h.talk('servant',turn())); assert.deepEqual(h.state,old);
  await assert.rejects(h.do({type:'adjudicate'})); assert.deepEqual(h.state,old);
  for(let i=0;i<6;i++) await h.advance(); await h.move('attic');
  await assert.rejects(h.do({type:'adjudicate'})); await h.move('parlor'); await h.do({type:'adjudicate'});
  assert.equal(h.state.ending.id,'fire');
});
test('Scene presentation safely escapes model/player text and exposes busy state', async () => {
  const h=scenario(); h.state.messages.push({...h.state.messages.at(-1),kind:'player',speaker:'bertha',text:'<img onerror=evil()>',target:'doctor'});
  const html=sceneView(publicState(h.state),true);
  assert.doesNotMatch(html,/<img onerror=/); assert.match(html,/&lt;img/); assert.match(html,/aria-busy="true"/); assert.match(html,/data-scene-action="speak" disabled/);
});
