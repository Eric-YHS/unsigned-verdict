import { COUNTER_SCHEMA, TURN_SCHEMA, validate } from '../shared/schema.mjs';
import { SYSTEM_PROMPT, COUNTER_PROMPT } from './prompts.mjs';
import { withinSignal } from './deadline.mjs';

export class PreviewNarrator {
  mode = 'preview';
  async analyze() { throw new Error('No model configured: preview never simulates semantic understanding.'); }
  async counter() { throw new Error('No model configured.'); }
}
async function limitedText(response, signal) {
  if (Number(response.headers.get('content-length')) > 100000) throw new Error('Oversized narrator response');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder(); let bytes = 0, text = '', complete = false;
  try {
    while (true) {
      const { done, value } = await withinSignal(() => reader.read(), signal);
      if (done) { complete = true; return text + decoder.decode(); }
      bytes += value.byteLength;
      if (bytes > 100000) throw new Error('Oversized narrator response');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export class ModelNarrator {
  mode = 'ai';
  constructor({ apiKey, baseUrl, model, timeoutMs = 15000, actionTimeoutMs = 30000, responseFormat = 'json_schema', fetchImpl = fetch }) {
    this.apiKey = apiKey; this.baseUrl = baseUrl.replace(/\/$/, ''); this.model = model;
    this.timeoutMs = timeoutMs; this.actionTimeoutMs = actionTimeoutMs;
    this.responseFormat = responseFormat; this.fetchImpl = fetchImpl;
  }
  async request(name, schema, prompt, context, { signal: parentSignal } = {}) {
    const budget = AbortSignal.timeout(this.actionTimeoutMs);
    const totalSignal = parentSignal ? AbortSignal.any([parentSignal, budget]) : budget;
    const format = this.responseFormat === 'json_object' ? { type: 'json_object' }
      : { type: 'json_schema', json_schema: { name, strict: true, schema } };
    const messages = [
      { role: 'system', content: `${prompt}\n输出 JSON Schema：${JSON.stringify(schema)}` },
      { role: 'user', content: JSON.stringify(context) },
    ];
    for (let attempt = 0; attempt < 2; attempt++) {
      totalSignal.throwIfAborted();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new DOMException('Narrator attempt timed out', 'TimeoutError')), this.timeoutMs);
      timer.unref();
      const signal = AbortSignal.any([totalSignal, controller.signal]);
      let response;
      try {
        response = await withinSignal(() => this.fetchImpl(`${this.baseUrl}/chat/completions`, {
          method: 'POST', redirect: 'error', signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify({ model: this.model, messages, response_format: format, max_completion_tokens: 2200, store: false }),
        }), signal);
        if (!response.ok) {
          const error = new Error(`Narrator HTTP ${response.status}`);
          error.permanent = !([408, 429].includes(response.status) || response.status >= 500);
          throw error;
        }
        const result = JSON.parse(await limitedText(response, signal));
        const choice = result.choices?.[0];
        if (!choice || choice.finish_reason !== 'stop' || choice.message?.refusal || typeof choice.message?.content !== 'string') throw new Error('Refused, missing, or truncated narrator output');
        return validate(schema, JSON.parse(choice.message.content));
      } catch (error) {
        if (attempt === 1 || error.permanent || totalSignal.aborted) throw error;
      } finally {
        clearTimeout(timer);
        // Undici connections must not wait for GC, including non-retried 4xx.
        if (response?.body && !response.bodyUsed && !response.body.locked) {
          const cancellation = response.body.cancel().catch(() => {});
          await withinSignal(() => cancellation, signal).catch(() => {});
        }
        controller.abort();
      }
    }
    throw new Error('Narrator unavailable');
  }
  analyze(context, options) { return this.request('bertha_turn', TURN_SCHEMA, SYSTEM_PROMPT, context, options); }
  counter(context, options) { return this.request('rochester_counter', COUNTER_SCHEMA, COUNTER_PROMPT, context, options); }
}
