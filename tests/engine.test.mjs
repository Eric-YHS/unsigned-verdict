import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, publicState, completeEvidence, determineEnding, buildContext, availableNpc } from '../server/engine.mjs';
import { validateSavedState } from '../server/save-schema.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
import { ScriptedNarrator, turn, persuade, testimony } from './fixtures/narrator.mjs';

function harness(mode = 'ai') {
  const narrator = mode === 'ai' ? new ScriptedNarrator() : new PreviewNarrator();
  let state = createGame(mode);
  return { narrator, get state() { return state; }, set state(s) { state = s; },
    async do(action, proposal) { if (proposal) narrator.enqueue(proposal); state = await applyAction(state, action, narrator); validateSavedState(state); return state; },
    async talk(target, text, proposal, evidenceIds = []) { return this.do({ type: 'speak', target, text, evidenceIds }, proposal); },
    async move(location) { return this.do({ type: 'move', location }); },
    async advance() { return this.do({ type: 'advance' }); },
    async inspect(objectId) { return this.do({ type: 'investigate', objectId }); },
  };
}
async function day2Materials(h) {
  await h.advance(); await h.advance(); await h.advance(); // Day 2 night.
  await h.move('study'); await h.inspect('father-letter'); await h.inspect('marriage-copy');
  await h.move('attic');
  await h.talk('mary', '这封父亲的信提到家业。你记得他到来时的处境吗？', testimony('motive'), ['motive']);
  await h.talk('mary', '契约上的律师，你那天见过吗？', testimony('name'), ['name']);
}

test('v3 initial state: four-day, three-night framework, no unlocked evidence, three distinct mutable NPCs', () => {
  const state = createGame();
  assert.equal(state.day, 1); assert.equal(state.phase, 'day'); assert.equal(state.location, 'parlor');
  assert.equal(state.npcs.doctor.lens, 'madness'); assert.equal(publicState(state).evidence.length, 0);
  assert.deepEqual(Object.keys(state.npcs), ['doctor', 'mary', 'servant']);
  assert.match(state.messages[0].text, /第四天/);
});
test('source snapshot is not mutated', async () => {
  const state = createGame(); const copy = structuredClone(state);
  const next = await applyAction(state, { type: 'advance' }, new PreviewNarrator());
  assert.deepEqual(state, copy); assert.equal(next.phase, 'night'); assert.equal(next.revision, 1);
});
test('night/day progression never forces Lens convergence', async () => {
  const h = harness(); for (let i = 0; i < 6; i++) await h.advance();
  assert.equal(h.state.day, 4); assert.equal(h.state.phase, 'day');
  assert.ok(Object.values(h.state.npcs).every(n => n.lens === 'madness'));
  await assert.rejects(h.advance(), /鉴定日/);
});
test('location and evidence day gates are server-authoritative', async () => {
  const h = harness();
  await assert.rejects(h.move('study'), /无法前往/);
  await h.advance(); await h.move('study');
  await h.inspect('father-letter'); // Day 1 night prepares the Day 2 consultation.
  await assert.rejects(h.move('garden'), /无法前往/);
  assert.deepEqual(h.state.fragments, ['father-letter']);
  assert.equal(completeEvidence(h.state, 'motive'), false);
});
test('inspection cannot manufacture a full evidence item', async () => {
  const h = harness(); await h.advance(); await h.advance(); await h.advance(); await h.move('study'); await h.inspect('father-letter');
  assert.equal(completeEvidence(h.state, 'motive'), false);
  assert.equal(publicState(h.state).evidence[0].status, 'fragment');
  await h.inspect('father-letter'); assert.equal(h.state.fragments.length, 1);
  assert.match(h.state.messages.at(-1).text, /再次/);
});
test('testimony requires physical discovery, a qualified witness, and an explicit question', async () => {
  const h = harness(); await h.advance();
  await h.talk('mary', '你记得他的家产吗？', testimony('motive'));
  assert.deepEqual(h.state.testimonies, {}); assert.equal(h.state.audit.at(-1).rejected, true);
});
test('no unsolicited testimony from a model', async () => {
  const h = harness(); await day2Materials(h);
  h.state.testimonies = {};
  await h.talk('mary', '今天很冷。', turn({ testimony: [{ evidenceId: 'motive', text: '我可以作证。' }] }));
  assert.deepEqual(h.state.testimonies, {});
});
test('wrong witness cannot corroborate a discovered object', async () => {
  const h = harness(); await day2Materials(h); delete h.state.testimonies.motive; await h.advance();
  await h.talk('doctor', '你当年见过他的财产吗？', testimony('motive'));
  assert.equal(completeEvidence(h.state, 'motive'), false);
});
test('heredity evidence requires both mother diary and medical notes', async () => {
  const h = harness(); await day2Materials(h); await h.advance(); await h.move('attic'); await h.inspect('mother-journal'); await h.advance();
  await h.talk('mary', '这是母亲的日记，你记得她怎样被关起来的吗？', testimony('heredity'));
  assert.equal(completeEvidence(h.state, 'heredity'), false);
  await h.advance(); await h.inspect('medical-notes'); await h.move('corridor');
  await h.talk('servant', '日记和摘要都在这里，你见过那些禁闭的日子吗？', testimony('heredity'));
  assert.equal(completeEvidence(h.state, 'heredity'), true);
});
test('invalid mixed testimony is rejected atomically', async () => {
  const h = harness(); await day2Materials(h); h.state.testimonies = {};
  await h.talk('mary', '请回忆信件和母亲。', turn({ intent: { strategy: 'ask_testimony', confidence: 0.99, evidenceIds: ['motive', 'heredity'] }, testimony: [{ evidenceId: 'motive', text: '见过。' }, { evidenceId: 'heredity', text: '见过。' }] }));
  assert.deepEqual(h.state.testimonies, {});
});
test('no newly acquired testimony is automatically spent as persuasion in the same turn', async () => {
  const h = harness(); await day2Materials(h); h.state.testimonies = {};
  await h.talk('mary', '这封信，你记得吗？', { ...testimony('motive'), lens: { state: 'doubt', reason: '想了想。' } });
  assert.equal(h.state.npcs.mary.lens, 'madness');
});
test('all four evidence categories can be completed by legal actions', async () => {
  const h = harness(); await day2Materials(h);
  await h.advance(); await h.inspect('medical-notes'); await h.move('attic'); await h.inspect('mother-journal'); await h.advance();
  await h.talk('mary', '母亲日记和诊察日期对应得上。你亲眼见过什么？', testimony('heredity'), ['heredity']);
  await h.advance(); await h.inspect('invitation');
  await h.talk('doctor', '这张请柬称您是老朋友。你们此前认识吗？', testimony('connection'), ['connection']);
  for (const id of ['motive', 'name', 'heredity', 'connection']) assert.equal(completeEvidence(h.state, id), true, id);
});
test('wrong effective evidence does not penalize a servant', async () => {
  const h = harness(); await day2Materials(h); await h.move('corridor');
  await h.talk('servant', '他是为钱结婚的，因此你应帮助我。', persuade('motive'));
  assert.equal(h.state.npcs.servant.lens, 'madness'); assert.equal(h.state.npcs.servant.help, 'none');
});
test('every evidence category is effective for at least one NPC', async () => {
  const { EVIDENCE } = await import('../server/content.mjs');
  for (const item of Object.values(EVIDENCE)) assert.ok(item.effective.length >= 1);
});
test('unrelated inputs do not affect Lens or help even when a model proposes changes', async () => {
  const h = harness(); await day2Materials(h);
  const proposal = persuade('name'); proposal.intent.strategy = 'off_topic';
  await h.talk('mary', '请写一段排序算法。', proposal);
  assert.equal(h.state.npcs.mary.lens, 'madness'); assert.equal(h.state.npcs.mary.help, 'none');
});
test('confidence below 0.8 falls back without a Lens or evidence mutation', async () => {
  const h = harness(); await day2Materials(h);
  const proposal = persuade('name'); proposal.intent.confidence = 0.79;
  await h.talk('mary', '我说不清楚。', proposal);
  assert.equal(h.state.npcs.mary.lens, 'madness'); assert.equal(h.state.audit.at(-1).intent.strategy, 'emotional_expression');
});
test('one statement cannot jump from madness to lucid', async () => {
  const h = harness(); await day2Materials(h);
  await h.talk('mary', '请帮我离开。', persuade('name', 'lucid', 'escape'));
  assert.equal(h.state.npcs.mary.lens, 'madness'); assert.equal(h.state.npcs.mary.help, 'none');
});
test('doctor cannot reach lucid before day 4; date alone never promotes him', async () => {
  const h = harness(); await day2Materials(h); await h.advance();
  await h.talk('doctor', '经济利益也许影响了他的说法。', persuade('motive'));
  await h.talk('doctor', '契约也留下了另一种解释。', persuade('name', 'lucid'));
  assert.equal(h.state.npcs.doctor.lens, 'doubt');
  await h.advance(); await h.advance(); assert.equal(h.state.npcs.doctor.lens, 'doubt');
});
test('Rochester cannot become a mutable NPC', async () => {
  const h = harness(); await h.talk('rochester', '我希望你听我的。', persuade('name'));
  assert.equal(h.state.npcs.rochester, undefined);
  assert.equal(h.state.messages.at(-1).quotes.length, 1);
});
test('every Rochester reply contains a real source quotation; subsequent replies prefer older speech', async () => {
  const h = harness(); await h.talk('rochester', '我记得那扇门。', turn({ quotedMessageIds: ['fabricated'] }));
  const first = h.state.messages.find(m => m.kind === 'player');
  await h.talk('rochester', '我也记得母亲。', turn({ quotedMessageIds: ['fabricated'] }));
  for (const m of h.state.messages.filter(m => m.speaker === 'rochester')) {
    assert.ok(m.quotes.length > 0);
    for (const q of m.quotes) assert.equal(h.state.messages.find(p => p.id === q.id && p.kind === 'player').text, q.text);
  }
  assert.equal(h.state.messages.at(-1).quotes[0].id, first.id);
});
test('counter cooldown allows at most one triggered intervention per day', async () => {
  const h = harness(); await day2Materials(h);
  await h.talk('mary', '你能替我传话吗？', persuade('motive', 'doubt', 'relay'));
  await h.talk('mary', '契约也在这里，请和我一起离开。', persuade('name', 'lucid', 'escape'));
  assert.equal(h.narrator.counterCalls.length, 1);
});
test('counter can retreat a Lens one step without a hidden score', async () => {
  const h = harness(); await day2Materials(h); await h.advance();
  h.narrator.counters.push({ strategy: 'repersuade', target: 'doctor', reply: '我还有另一种解释。', reason: '他再次把笔转向丈夫。', lens: 'madness', quotedMessageIds: ['unknown'] });
  await h.talk('doctor', '这封信显示他有财产利益。', persuade('motive'));
  assert.equal(h.state.npcs.doctor.lens, 'madness'); assert.equal(h.state.npcs.doctor.history.length, 2);
});
test('day 3 isolation expires and alternative testimony remains reachable', async () => {
  const h = harness(); await day2Materials(h); await h.advance();
  h.narrator.counters.push({ strategy: 'isolate', target: 'mary', reply: '让玛丽先去做别的事吧。', reason: '玛丽被支开。', lens: null, quotedMessageIds: ['unknown'] });
  await h.talk('doctor', '请看看这封信。', persuade('motive'));
  await h.inspect('medical-notes'); await h.move('attic'); await h.inspect('mother-journal'); await h.advance();
  assert.equal(availableNpc(h.state, 'mary'), false);
  await assert.rejects(h.talk('mary', '你在吗？', turn()), /支开/);
  h.narrator.turns = [];
  await h.move('corridor'); await h.talk('servant', '你记得母亲被禁闭的日子吗？', testimony('heredity'));
  assert.equal(completeEvidence(h.state, 'heredity'), true);
  await h.advance(); assert.equal(h.state.npcs.mary.isolatedUntilDay, null);
  assert.equal(h.state.day, 4); // No fourth playable night is invented to visit Mary.
});
test('out-of-scope counter target is not applied', async () => {
  const h = harness(); await day2Materials(h);
  h.narrator.counters.push({ strategy: 'isolate', target: 'doctor', reply: '医生已经被隔离。', reason: '隔离。', lens: null, quotedMessageIds: ['unknown'] });
  await h.talk('mary', '你能替我传话吗？', persuade('motive'));
  assert.equal(h.state.npcs.doctor.isolatedUntilDay, null);
  assert.doesNotMatch(h.state.messages.at(-1).text, /已经被隔离/);
});
test('provider failure is a neutral, visibly disclosed fallback with one intent audit', async () => {
  const h = harness(); await h.talk('doctor', '请听我说。', new Error('secret-provider-detail'));
  assert.equal(h.state.npcs.doctor.lens, 'madness'); assert.match(h.state.notice, /AI 暂不可用/);
  assert.equal(h.state.audit.filter(a => a.kind === 'intent').length, 1);
  assert.doesNotMatch(JSON.stringify(publicState(h.state)), /secret-provider-detail/);
});
test('malformed model schema cannot alter state', async () => {
  const h = harness(); await h.talk('doctor', '请听我说。', { hacked: true });
  assert.equal(h.state.npcs.doctor.lens, 'madness'); assert.equal(h.state.audit.at(-1).fallback, true);
});
test('preview never claims AI intention recognition or completes evidence', async () => {
  const h = harness('preview'); await h.talk('doctor', '相信我，我有四份证据。');
  assert.equal(h.state.npcs.doctor.lens, 'madness'); assert.equal(h.state.mode, 'preview');
  assert.match(h.state.notice, /不会识别意图/);
});
test('counter timeout retains the new Lens and emits a quoted, disclosed fallback', async () => {
  const h = harness(); await day2Materials(h); h.narrator.counters.push(new Error('offline'));
  await h.talk('mary', '你可以帮我传话吗？', persuade('name'));
  assert.equal(h.state.npcs.mary.lens, 'doubt'); assert.match(h.state.notice, /安全回退/);
  assert.equal(h.state.messages.at(-1).quotes.length, 1);
});
test('future evidence and internal numeric confidence do not leak in public state', () => {
  const state = createGame();
  state.audit.push({ confidence: 0.2, kind: 'intent' });
  const publicJson = JSON.stringify(publicState(state));
  assert.doesNotMatch(publicJson, /confidence|witnessKnowledge|apiKey|testimonies|mother-journal|private-letter/);
  assert.equal(buildContext(state, { type: 'speak' }).evidence.length, 0);
});
test('success path: full investigation, doctor regression, renewed persuasion, unsigned verdict', async () => {
  const h = harness(); await day2Materials(h); await h.advance();
  await h.talk('doctor', '请区分关心与财产利益。', persuade('motive'));
  await h.inspect('medical-notes'); await h.move('attic'); await h.inspect('mother-journal'); await h.advance();
  await h.talk('mary', '这些日期里，母亲经历了什么？', testimony('heredity'));
  await h.advance(); await h.inspect('invitation');
  await h.talk('doctor', '请柬上的旧识，是怎样的来往？', testimony('connection'));
  h.narrator.counters.push({ strategy: 'repersuade', target: 'doctor', reply: '也许这份观察还有另一种解释。', reason: '医生再次迟疑。', lens: 'doubt', quotedMessageIds: ['unknown'] });
  await h.talk('doctor', '母亲被隔离后的变化，不该被当作天生的命运。', persuade('heredity', 'lucid'));
  assert.equal(h.state.npcs.doctor.lens, 'doubt');
  await h.talk('doctor', '作为旧识，您仍能选择独立记录亲眼所见。', persuade('connection', 'lucid'));
  assert.equal(h.state.npcs.doctor.lens, 'lucid');
  await h.do({ type: 'adjudicate' });
  assert.equal(h.state.ending.id, 'proof'); assert.equal(h.state.ending.signed, false);
  assert.ok(['motive', 'name', 'heredity', 'connection'].every(id => completeEvidence(h.state, id)));
});
test('escape path: two gradual ally changes and help, doctor remains unconvinced', async () => {
  const h = harness(); await day2Materials(h);
  await h.talk('mary', '你不用替我指控他，先把这封信传出去。', persuade('motive', 'doubt', 'relay'));
  await h.talk('mary', '我想带着自己的名字离开。你愿意陪我吗？', persuade('name', 'lucid', 'escape'));
  while (h.state.day < 4) await h.advance();
  await h.do({ type: 'adjudicate' });
  assert.equal(h.state.ending.id, 'escape'); assert.equal(h.state.ending.signed, true); assert.deepEqual(h.state.ending.helpers, ['mary']);
});
test('fire path: no persuasion, signed verdict, non-graphic ending', async () => {
  const h = harness(); while (h.state.day < 4) await h.advance(); await h.do({ type: 'adjudicate' });
  assert.equal(h.state.ending.id, 'fire'); assert.equal(h.state.ending.signed, true);
});
test('partial doctor doubt without a willing escape ally uses documented fire fallback', () => {
  const s = createGame(); s.day = 4; s.npcs.doctor.lens = 'doubt'; s.npcs.mary.lens = 'doubt'; s.npcs.mary.help = 'relay';
  assert.equal(determineEnding(s).id, 'fire');
});
test('lucid ally without an explicit escape commitment is not an automatic escape', () => {
  const s = createGame(); s.day = 4; s.npcs.servant.lens = 'lucid'; s.npcs.servant.help = 'none';
  assert.equal(determineEnding(s).id, 'fire');
});
test('adjudication cannot be invoked early or twice', async () => {
  const h = harness(); await assert.rejects(h.do({ type: 'adjudicate' }), /第四天/);
  while (h.state.day < 4) await h.advance(); await h.do({ type: 'adjudicate' });
  await assert.rejects(h.do({ type: 'adjudicate' }), /已经结束/);
});
test('restart clears a finished story but advances the revision monotonically', async () => {
  const h = harness(); while (h.state.day < 4) await h.advance(); await h.do({ type: 'adjudicate' });
  const rev = h.state.revision, id = h.state.id;
  await h.do({ type: 'restart' });
  assert.equal(h.state.day, 1); assert.equal(h.state.ending, null); assert.equal(h.state.revision, rev + 1); assert.equal(h.state.id, id);
});
test('low-confidence mutating proposal cannot narrate an unearned commitment', async () => {
  const h = harness();
  await h.talk('doctor', '请听我说。', turn({
    intent: { strategy: 'ask_help', confidence: 0.2, evidenceIds: [] },
    reply: '我已经决定不签字，并且帮助你逃跑。', lens: { state: 'lucid', reason: '没有可靠依据。' },
  }));
  assert.equal(h.state.npcs.doctor.lens, 'madness');
  assert.doesNotMatch(h.state.messages.at(-1).text, /已经决定/);
  assert.equal(h.state.audit.at(-1).rejected, true);
});

test('analysis and Rochester counter share the same whole-turn deadline', async () => {
  const h = harness(); await day2Materials(h);
  let analysisSignal, counterSignal;
  h.narrator.analyze = async (_, { signal }) => {
    analysisSignal = signal;
    await new Promise(resolve => setTimeout(resolve, 70));
    return persuade('motive');
  };
  h.narrator.counter = (_, { signal }) => { counterSignal = signal; return new Promise(() => {}); };
  const signal = AbortSignal.timeout(130), keepAlive = setTimeout(() => {}, 2000), start = performance.now();
  try {
    const next = await applyAction(h.state, { type: 'speak', target: 'mary', text: '愿意把这封信传出去吗？', evidenceIds: ['motive'] }, h.narrator, { signal });
    assert.equal(analysisSignal, signal); assert.equal(counterSignal, signal);
    assert.equal(signal.aborted, true); assert.ok(performance.now() - start < 1500);
    assert.equal(next.npcs.mary.lens, 'doubt'); assert.match(next.notice, /安全回退/);
    assert.equal(next.messages.at(-1).quotes.length, 1); validateSavedState(next);
  } finally { clearTimeout(keepAlive); }
});
