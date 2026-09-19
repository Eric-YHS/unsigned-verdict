/** Test-only scripted port. NOT an offline semantic engine; never loaded by production. */
export function turn(overrides = {}) {
  return {
    intent: { strategy: 'emotional_expression', confidence: 0.95, evidenceIds: [] },
    reply: '我听见了你的说法。我会把你亲眼所见的部分与此前的转述分开。',
    stageDirection: '他停下笔，听完这句话。', lens: null, help: 'none', testimony: [], quotedMessageIds: [], ...overrides,
  };
}
export function persuade(id, next = 'doubt', help = 'none') {
  return turn({ intent: { strategy: 'ask_help', confidence: 0.94, evidenceIds: [id] }, lens: { state: next, reason: '听到材料与具体经历之后，他重新看了看先前的记录。' }, help });
}
export function testimony(id, text = '我记得那天发生的事。这一部分，我可以作证。') {
  return turn({ intent: { strategy: 'ask_testimony', confidence: 0.96, evidenceIds: [id] }, testimony: [{ evidenceId: id, text }] });
}
export class ScriptedNarrator {
  mode = 'ai';
  turns = []; counters = []; calls = []; counterCalls = [];
  enqueue(proposal) { this.turns.push(proposal); }
  async analyze(context) {
    this.calls.push(structuredClone(context));
    const result = this.turns.shift() ?? turn();
    if (result instanceof Error) throw result;
    return structuredClone(result);
  }
  async counter(context) {
    this.counterCalls.push(structuredClone(context));
    const result = this.counters.shift() ?? { strategy: 'reframe', target: context.changedNpc, reply: '也许她现在把不同经历放在了一起。让我说说另一种理解。', reason: '另一种解释并未让在场者再次改变立场。', lens: null, quotedMessageIds: [context.history.find(m => m.kind === 'player')?.id ?? 'missing'] };
    if (result instanceof Error) throw result;
    return structuredClone(result);
  }
}
