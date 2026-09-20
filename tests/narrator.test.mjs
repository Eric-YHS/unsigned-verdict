import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ModelNarrator } from '../server/narrator.mjs';
import { validate, TURN_SCHEMA, COUNTER_SCHEMA } from '../shared/schema.mjs';
import { turn } from './fixtures/narrator.mjs';
const success = output => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(output) } }] }), { status: 200 });
const model = fetchImpl => new ModelNarrator({ apiKey: 'test-only-not-real', baseUrl: 'https://provider.example/v1', model: 'test-model', fetchImpl });

test('real provider adapter sends the strict JSON schema and server-side authorization', async () => {
  let request;
  const n = model(async (url, options) => { request = { url, ...options }; return success(turn()); });
  await n.analyze({ action: { text: '用户话语' }, history: [] });
  assert.equal(request.url, 'https://provider.example/v1/chat/completions');
  assert.equal(request.headers.Authorization, 'Bearer test-only-not-real');
  const body = JSON.parse(request.body);
  assert.equal(body.response_format.json_schema.strict, true);
  assert.deepEqual(body.response_format.json_schema.schema, TURN_SCHEMA);
  assert.equal(body.store, false); assert.equal(request.redirect, 'error');
});
test('counter uses a separate prompt and counter schema', async () => {
  let body;
  const output = { strategy: 'reframe', target: 'doctor', reply: '另一种解释。', reason: '他开口了。', lens: null, quotedMessageIds: ['id'] };
  const n = model(async (_, options) => { body = JSON.parse(options.body); return success(output); });
  await n.counter({ history: [] });
  assert.equal(body.response_format.json_schema.name, 'rochester_counter');
  assert.deepEqual(body.response_format.json_schema.schema, COUNTER_SCHEMA);
  assert.match(body.messages[0].content, /Rochester 的反制引擎/);
});
test('an explicitly selected JSON-only compatible provider is still locally validated', async () => {
  let body;
  const n = new ModelNarrator({ apiKey: 'fake', baseUrl: 'http://127.0.0.1:9999/v1', model: 'fixture', responseFormat: 'json_object', fetchImpl: async (_, options) => { body = JSON.parse(options.body); return success(turn()); } });
  await n.analyze({ history: [] });
  assert.equal(body.response_format.type, 'json_object'); assert.match(body.messages[0].content, /JSON Schema/);
});
test('429 transient error has a bounded retry, not an infinite loop', async () => {
  let calls = 0;
  const n = model(async () => ++calls === 1 ? new Response('', { status: 429 }) : success(turn()));
  await n.analyze({}); assert.equal(calls, 2);
});
test('401 fails once and does not leak upstream response body', async () => {
  let calls = 0; const n = model(async () => { calls++; return new Response('sensitive-upstream-body', { status: 401 }); });
  await assert.rejects(n.analyze({}), error => /401/.test(error.message) && !/sensitive/.test(error.message));
  assert.equal(calls, 1);
});
test('truncated model completion is not applied', async () => {
  let calls = 0;
  const n = model(async () => { calls++; return new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: JSON.stringify(turn()) } }] })); });
  await assert.rejects(n.analyze({}), /truncated/); assert.equal(calls, 2);
});
test('refusal is treated as neutral failure, never as a valid game judgment', async () => {
  const n = model(async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { refusal: 'No', content: null } }] })));
  await assert.rejects(n.analyze({}), /Refused/);
});
test('malformed JSON is retried at most once and then rejected', async () => {
  let calls = 0; const n = model(async () => { calls++; return new Response('not JSON'); });
  await assert.rejects(n.analyze({})); assert.equal(calls, 2);
});
test('model schemas reject unknown keys, invalid Lens, invented evidence, and out-of-bounds confidence', () => {
  assert.throws(() => validate(TURN_SCHEMA, { ...turn(), day: 5 }), /unexpected/);
  assert.throws(() => validate(TURN_SCHEMA, { ...turn(), lens: { state: 'victory', reason: '赢了' } }));
  assert.throws(() => validate(TURN_SCHEMA, turn({ intent: { strategy: 'ask_help', confidence: 1.1, evidenceIds: [] } })));
  assert.throws(() => validate(TURN_SCHEMA, turn({ intent: { strategy: 'ask_help', confidence: 0.9, evidenceIds: ['secret'] } })));
});
test('empty counter quotations cannot pass structured validation', () => {
  assert.throws(() => validate(COUNTER_SCHEMA, { strategy: 'reframe', target: 'doctor', reply: '回应', reason: '原因', lens: null, quotedMessageIds: [] }), /array/);
});
test('transport timeouts have only two attempts', async () => {
  let calls = 0; const n = model(async () => { calls++; throw new DOMException('timeout', 'TimeoutError'); });
  await assert.rejects(n.analyze({}), /timeout/); assert.equal(calls, 2);
});

test('all discarded HTTP bodies are cancelled, on both retryable 5xx and permanent 4xx', async () => {
  for (const status of [401, 408, 429, 500, 501, 503]) {
    let cancelled = 0, calls = 0;
    const n = model(async () => {
      calls++;
      return new Response(new ReadableStream({ cancel() { cancelled++; } }), { status });
    });
    await assert.rejects(n.analyze({}));
    assert.equal(calls, status === 401 ? 1 : 2);
    assert.equal(cancelled, calls, `uncancelled ${status} response`);
  }
});
test('total deadline stops retries even if an injected provider ignores AbortSignal', async () => {
  let calls = 0, seenSignal;
  const n = new ModelNarrator({ apiKey: 'fixture', baseUrl: 'https://fixture.invalid', model: 'fixture', timeoutMs: 50, actionTimeoutMs: 80,
    fetchImpl: (_, { signal }) => { seenSignal = signal; calls++; return new Promise(() => {}); } });
  const keepAlive = setTimeout(() => {}, 2000); // AbortSignal.timeout itself is intentionally unref'ed.
  try {
    const start = performance.now();
    await assert.rejects(n.analyze({}), /time/i);
    assert.equal(calls, 2); assert.equal(seenSignal.aborted, true);
    assert.ok(performance.now() - start < 1000);
  } finally { clearTimeout(keepAlive); }
});
test('successful headers followed by an endless body respect the total deadline and cancel the stream', async () => {
  let cancelled = 0;
  const n = new ModelNarrator({ apiKey: 'fixture', baseUrl: 'https://fixture.invalid', model: 'fixture', timeoutMs: 1000, actionTimeoutMs: 50,
    fetchImpl: async () => new Response(new ReadableStream({ cancel() { cancelled++; } })) });
  const keepAlive = setTimeout(() => {}, 2000);
  try { await assert.rejects(n.analyze({}), /time/i); assert.equal(cancelled, 1); }
  finally { clearTimeout(keepAlive); }
});
test('oversized streamed replies are bounded before allocating an unbounded response string', async () => {
  let cancelled = 0;
  const n = model(async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(100001)); },
    cancel() { cancelled++; },
  })));
  await assert.rejects(n.analyze({}), /Oversized/); assert.equal(cancelled, 2);
});
