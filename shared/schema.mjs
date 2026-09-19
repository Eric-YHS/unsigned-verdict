import { EVIDENCE_IDS, NPC_IDS, MUTABLE_NPCS, LENSES } from './catalog.mjs';
const str = (maxLength = 1800) => ({ type: 'string', maxLength });
const enumeration = values => ({ type: 'string', enum: values });
const array = (items, maxItems = 12) => ({ type: 'array', items, maxItems });
const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const nullable = schema => ({ anyOf: [schema, { type: 'null' }] });
export const STRATEGIES = ['reveal_motive', 'recall_memory', 'emotional_expression', 'ask_help', 'ask_testimony', 'off_topic'];
export const TURN_SCHEMA = object({
  intent: object({ strategy: enumeration(STRATEGIES), confidence: { type: 'number', minimum: 0, maximum: 1 }, evidenceIds: array(enumeration(EVIDENCE_IDS), 4) }),
  reply: { ...str(), minLength: 1 },
  stageDirection: str(240),
  lens: nullable(object({ state: enumeration(LENSES), reason: { ...str(480), minLength: 1 } })),
  help: enumeration(['none', 'relay', 'escape']),
  testimony: array(object({ evidenceId: enumeration(EVIDENCE_IDS), text: { ...str(900), minLength: 1 } }), 4),
  quotedMessageIds: array(str(80), 3),
});
export const COUNTER_SCHEMA = object({
  strategy: enumeration(['repersuade', 'isolate', 'reframe']),
  target: enumeration(MUTABLE_NPCS),
  reply: { ...str(), minLength: 1 },
  reason: { ...str(480), minLength: 1 },
  lens: nullable(enumeration(LENSES)),
  quotedMessageIds: { ...array(str(80), 3), minItems: 1 },
});
const ACTION_SCHEMAS = {
  restart: object({ type: { const: 'restart' } }),
  move: object({ type: { const: 'move' }, location: enumeration(['parlor', 'study', 'corridor', 'attic', 'garden']) }),
  investigate: object({ type: { const: 'investigate' }, objectId: { ...str(80), minLength: 1 } }),
  speak: object({ type: { const: 'speak' }, target: enumeration(NPC_IDS), text: { ...str(1200), minLength: 1 }, evidenceIds: array(enumeration(EVIDENCE_IDS), 4) }),
  advance: object({ type: { const: 'advance' } }),
  adjudicate: object({ type: { const: 'adjudicate' } }),
};
/** Small, explicit JSON-Schema subset used identically for provider and local validation. */
export function validate(schema, value, path = '$') {
  if (schema.anyOf) {
    if (!schema.anyOf.some(candidate => { try { validate(candidate, value, path); return true; } catch { return false; } })) throw new Error(`${path}: invalid union`);
    return value;
  }
  if ('const' in schema && value !== schema.const) throw new Error(`${path}: invalid constant`);
  if (schema.enum && !schema.enum.includes(value)) throw new Error(`${path}: invalid enum`);
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (schema.type && type !== schema.type) throw new Error(`${path}: expected ${schema.type}`);
  if (type === 'string' && ((schema.minLength != null && value.trim().length < schema.minLength) || (schema.maxLength != null && value.length > schema.maxLength))) throw new Error(`${path}: invalid length`);
  if (type === 'number' && (!Number.isFinite(value) || value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity))) throw new Error(`${path}: invalid number`);
  if (type === 'array') {
    if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) throw new Error(`${path}: invalid array length`);
    value.forEach((item, index) => validate(schema.items, item, `${path}[${index}]`));
  }
  if (type === 'object') {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) throw new Error(`${path}.${key}: required`);
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(schema.properties ?? {}, key)) { if (schema.additionalProperties === false) throw new Error(`${path}.${key}: unexpected property`); }
      else validate(schema.properties[key], value[key], `${path}.${key}`);
    }
  }
  return value;
}
export function validateActionEnvelope(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('请求格式不完整。');
  if (Object.keys(body).some(k => !['requestId', 'expectedRevision', 'action'].includes(k))) throw new Error('不允许提交服务端状态。');
  if (typeof body.requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.requestId)) throw new Error('请求标识无效。');
  if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) throw new Error('存档版本无效。');
  const schema = Object.hasOwn(ACTION_SCHEMAS, body.action?.type) ? ACTION_SCHEMAS[body.action.type] : null;
  if (!schema) throw new Error('不支持的行动。');
  validate(schema, body.action);
  if (body.action.type === 'speak') body.action.text = body.action.text.trim();
  return body;
}
