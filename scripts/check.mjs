import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = fileURLToPath(new URL('..', import.meta.url));
const excluded = new Set(['.git', 'node_modules', 'data', 'dist', '__pycache__']);
async function walk(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (excluded.has(entry.name)) continue;
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) found.push(...await walk(path));
    else if (entry.name.endsWith('.mjs')) found.push(path);
  }
  return found;
}
let failed = false;
const files = await walk(root);
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) { failed = true; console.error(result.stderr || result.error); }
}
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
if (Object.keys(pkg.dependencies ?? {}).length) { failed = true; console.error('This build is intended to have zero production dependencies.'); }
console.log(`${files.length} JavaScript modules checked; ${failed ? 'FAILED' : 'passed'}.`);
process.exitCode = failed ? 1 : 0;
