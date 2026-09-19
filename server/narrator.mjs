import { COUNTER_SCHEMA, TURN_SCHEMA, validate } from '../shared/schema.mjs';
import { SYSTEM_PROMPT, COUNTER_PROMPT } from './prompts.mjs';

export class PreviewNarrator {
  mode = 'preview';
  async analyze() { throw new Error('No model configured: preview never simulates semantic understanding.'); }
  async counter() { throw new Error('No model configured.'); }
}
export class ModelNarrator {
  mode = 'ai';
  constructor({ apiKey, baseUrl, model, timeoutMs = 30000, responseFormat = 'json_schema', fetchImpl = fetch }) {
    this.apiKey = apiKey; this.baseUrl = baseUrl.replace(/\/$/, ''); this.model = model;
    this.timeoutMs = timeoutMs; this.responseFormat = responseFormat; this.fetchImpl = fetchImpl;
  }
  async request(name, schema, prompt, context) {
    const format = this.responseFormat === 'json_object' ? { type: 'json_object' }
      : { type: 'json_schema', json_schema: { name, strict: true, schema } };
    // Schema is also included for json_object providers; every result is locally validated.
    const messages = [
      { role: 'system', content: `${prompt}\n输出 JSON Schema：${JSON.stringify(schema)}` },
      { role: 'user', content: JSON.stringify(context) },
    ];
    // Two bounded attempts for transient network/provider/format failures. No runaway repair loop.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(this.timeoutMs),
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify({ model: this.model, messages, response_format: format, max_completion_tokens: 2200, store: false }),
        });
        if (!response.ok) {
          // Do not log provider bodies: they may include private dialogue or configuration.
          if ([408, 429, 500, 502, 503, 504].includes(response.status) && attempt === 0) continue;
          const error = new Error(`Narrator HTTP ${response.status}`); error.permanent = true; throw error;
        }
        const raw = await response.text();
        if (raw.length > 100000) throw new Error('Oversized narrator response');
        const result = JSON.parse(raw);
        const choice = result.choices?.[0];
        if (!choice || choice.finish_reason !== 'stop' || choice.message?.refusal || typeof choice.message?.content !== 'string') throw new Error('Refused, missing, or truncated narrator output');
        return validate(schema, JSON.parse(choice.message.content));
      } catch (error) {
        if (attempt === 1 || error.permanent) throw error;
      }
    }
    throw new Error('Narrator unavailable');
  }
  analyze(context) { return this.request('bertha_turn', TURN_SCHEMA, SYSTEM_PROMPT, context); }
  counter(context) { return this.request('rochester_counter', COUNTER_SCHEMA, COUNTER_PROMPT, context); }
}
