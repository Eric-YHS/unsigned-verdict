/** Opt-in live evaluation. Hand-authored cases are not a validated human benchmark. */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { ModelNarrator } from '../server/narrator.mjs';
import { loadConfig } from '../server/config.mjs';
import { createGame, buildContext } from '../server/engine.mjs';
const args = process.argv.slice(2);
if (!args.includes('--live')) {
  console.log('No API calls made. To opt in: npm run eval:intents -- --live [--limit 6]\nRequires server-side LLM_API_KEY. Calls may incur provider charges; do not use real player data.');
  process.exit(0);
}
if (!process.env.LLM_API_KEY) throw new Error('LLM_API_KEY is required for a live evaluation. No API calls made.');
const i = args.indexOf('--limit'), limit = i < 0 ? 30 : Number(args[i + 1]);
if (!Number.isInteger(limit) || limit < 1 || limit > 30) throw new Error('--limit must be an integer from 1 to 30.');
const root = fileURLToPath(new URL('..', import.meta.url));
const cases = JSON.parse(await readFile(resolve(root, 'tests/fixtures/intent-cases.json'), 'utf8')).slice(0, limit);
const config = loadConfig({ ...process.env, NODE_ENV: 'development', PUBLIC_ORIGIN: '', SITE_ACCESS_CODE: '' });
const narrator = new ModelNarrator(config), results = [];
for (const item of cases) {
  const state = createGame('ai'); state.day = 4; state.phase = 'night'; state.location = 'attic';
  state.fragments = ['father-letter', 'marriage-copy', 'mother-journal', 'medical-notes', 'invitation'];
  const action = { type: 'speak', target: 'mary', text: item.text, evidenceIds: item.evidenceIds };
  state.messages.push({ id: randomUUID(), kind: 'player', day: 4, phase: 'night', text: item.text, target: 'mary', speaker: 'bertha' });
  try {
    const proposal = await narrator.analyze(buildContext(state, action));
    results.push({ ...item, predicted: proposal.intent.strategy, confidence: proposal.intent.confidence, matches: item.expected === proposal.intent.strategy });
  } catch { results.push({ ...item, predicted: null, matches: false, error: 'Provider/format failure (raw response not retained)' }); }
  console.log(`${results.length}/${cases.length}: ${item.id} ${results.at(-1).matches ? 'MATCH' : 'REVIEW'} (${results.at(-1).predicted ?? 'error'})`);
}
const report = { evaluatedAt: new Date().toISOString(), model: config.model, caveat: 'Hand-authored expected labels; requires independent human review. This is not a game win score or proof of production quality.', total: results.length,
  matches: results.filter(r => r.matches).length, results };
await mkdir(resolve(root, 'data'), { recursive: true });
const out = resolve(root, `data/intent-eval-${Date.now()}.json`); await writeFile(out, JSON.stringify(report, null, 2));
console.log(`${report.matches}/${report.total} exact strategy matches. Saved to ${out}. No production accuracy claim is implied.`);
