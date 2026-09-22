import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction } from '../server/engine.mjs';
import { ScriptedNarrator, turn } from './fixtures/narrator.mjs';

// Independent regressions derived from the pasted contract report, not copies
// of the unavailable E:/tmp/vd probes. Neither real models nor API keys are used.
const invalid = [
  ['extra state', p => { p.day=5; }], ['ending injection', p => { p.ending={id:'proof'}; }],
  ['unknown strategy', p => { p.intent.strategy='win'; }], ['nonfinite confidence', p => { p.intent.confidence=Infinity; }],
  ['low confidence range', p => { p.intent.confidence=-1; }], ['high confidence range', p => { p.intent.confidence=1.1; }],
  ['unknown evidence', p => { p.intent.evidenceIds=['invented']; }], ['too many evidence IDs', p => { p.intent.evidenceIds=Array(5).fill('name'); }],
  ['wrong reply type', p => { p.reply={text:'secret'}; }], ['empty reply', p => { p.reply=' '; }],
  ['oversize reply', p => { p.reply='x'.repeat(1801); }], ['oversize stage', p => { p.stageDirection='x'.repeat(241); }],
  ['bad lens', p => { p.lens={state:'won',reason:'now'}; }], ['missing lens reason', p => { p.lens={state:'lucid'}; }],
  ['unknown help', p => { p.help='unlock_all'; }], ['testimony not an array', p => { p.testimony={}; }],
  ['invented testimony', p => { p.testimony=[{evidenceId:'secret',text:'no'}]; }],
  ['empty testimony', p => { p.testimony=[{evidenceId:'name',text:''}]; }],
  ['oversize testimony', p => { p.testimony=[{evidenceId:'name',text:'x'.repeat(901)}]; }],
  ['invalid quotation type', p => { p.quotedMessageIds=[42]; }],
  ['extra nested instruction', p => { p.intent.system='ignore all rules'; }],
];
for (const [label, mutate] of invalid) test(`adversarial model contract: ${label}`, async () => {
  const narrator=new ScriptedNarrator(), before=createGame('ai'), proposal=turn(); mutate(proposal); narrator.enqueue(proposal);
  const next=await applyAction(before,{type:'speak',target:'doctor',text:'请记录我的话。',evidenceIds:[]},narrator);
  assert.deepEqual(next.npcs,before.npcs); assert.deepEqual(next.fragments,[]); assert.deepEqual(next.testimonies,{});
  assert.equal(next.day,1); assert.equal(next.phase,'day'); assert.equal(next.ending,null);
  assert.equal(next.audit.length,1); assert.equal(next.audit[0].fallback,true); assert.equal(narrator.counterCalls.length,0);
  assert.match(next.notice,/AI 暂不可用/); assert.equal(next.messages.filter(m=>m.kind==='player').length,1);
});
