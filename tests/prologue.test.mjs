import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { PROLOGUE_CHARACTERS, nextPrologueCharacter, prologueView } from '../public/prologue.mjs';
import { createApplication } from '../server/http.mjs';
import { loadConfig } from '../server/config.mjs';
import { Store } from '../server/store.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
const read = path => readFileSync(new URL('../' + path, import.meta.url));
const manifest = JSON.parse(read('integrations/prologue-source/manifest.json'));
async function app(t) {
  const store = new Store();
  const server = createApplication({ store, config:loadConfig({}), narrator:new PreviewNarrator(), rateLimits:false });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
test('prologue retains four supplied dossiers with explicit five-day adaptation', () => {
  assert.deepEqual(Object.keys(PROLOGUE_CHARACTERS), ['bertha','rochester','doctor','servant']);
  assert.match(PROLOGUE_CHARACTERS.bertha.body, /四天三晚里/);
  assert.doesNotMatch(prologueView(), /4 天 3 夜|3 条证据|2 种命运|开始这四天/);
  assert.match(prologueView(), /4 天 3 晚/); assert.match(prologueView(), /4 类证据/); assert.match(prologueView(), /3 种结局/);
  const source = read('integrations/prologue-source/app.js').toString();
  for (const [id, dossier] of Object.entries(PROLOGUE_CHARACTERS)) {
    for (const text of Object.values(dossier)) assert.ok(source.includes(id === 'bertha' ? text.replace('四天三晚里','四天三夜里') : text));
  }
});
test('prologue tabs support wrapping arrows, Home and End; invalid selection is safe', () => {
  assert.equal(nextPrologueCharacter('bertha','ArrowLeft'),'servant');
  assert.equal(nextPrologueCharacter('servant','ArrowRight'),'bertha');
  assert.equal(nextPrologueCharacter('rochester','Home'),'bertha');
  assert.equal(nextPrologueCharacter('doctor','End'),'servant');
  const html = prologueView({ page:'dossier', selected:'<script>bad</script>' });
  assert.doesNotMatch(html, /<script>/); assert.match(html, /aria-labelledby="prologue-tab-bertha"/);
  assert.equal((html.match(/tabindex="-1"/g)||[]).length, 3);
});
test('prologue presentation is pure; consultation requires ready service and preserves resume label', () => {
  assert.match(prologueView({ page:'dossier' }), /id="consultation-button"[^>]*disabled/);
  assert.doesNotMatch(prologueView({ page:'dossier', ready:true }), /id="consultation-button"[^>]*disabled/);
  assert.match(prologueView({ page:'dossier', hasGame:true }), /返回当前进度/);
  assert.match(prologueView({ page:'dossier', hasSave:true }), /返回首页继续存档/);
  assert.doesNotMatch(read('public/prologue.mjs').toString(), /fetch\(|localStorage|document\.cookie|applyAction\(/);
});
test('all derivative assets match the recorded provenance hashes and stay local', () => {
  for (const item of manifest.assets) {
    assert.equal(createHash('sha256').update(read(item.derivative)).digest('hex'), item.sha256);
    assert.ok(existsSync(new URL('../' + item.derivative, import.meta.url)));
  }
  const css = read('public/prologue.css').toString();
  assert.doesNotMatch(css, /@import|https?:\/\//);
  assert.doesNotMatch(css, /建议横屏浏览/);
  assert.match(css, /prefers-reduced-motion/);
});
test('prologue assets/modules are explicitly served with correct MIME and safe HEAD', async t => {
  const base = await app(t);
  for (const [path, mime] of [['/prologue.mjs','text/javascript'], ['/prologue.css','text/css'], ...manifest.assets.map(a => ['/'+a.derivative.replace('public/',''),a.derivative.endsWith('.avif')?'image/avif':'image/webp'])]) {
    const response = await fetch(base+path);
    assert.equal(response.status,200,path); assert.ok(response.headers.get('content-type').startsWith(mime));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),read('public'+path));
    const head = await fetch(base+path,{method:'HEAD'}); assert.equal(head.status,200); assert.equal((await head.arrayBuffer()).byteLength,0);
  }
});
test('prologue merge does not expose source archives or expand CSP/unsafe static methods', async t => {
  const base = await app(t);
  for (const path of ['/integrations/prologue-source/app.js','/assets/prologue/manifest.json','/assets/prologue/../../.env','/server/save-schema.mjs','/assets/prologue/unknown.avif']) {
    const response=await fetch(base+path); assert.equal(response.status,404,path); await response.arrayBuffer();
  }
  const post = await fetch(base+'/prologue.mjs',{method:'POST'}); assert.equal(post.status,405); await post.arrayBuffer();
  const page = await fetch(base+'/?screen=dossier'); assert.equal(page.status,200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'; style-src 'self'/);
  assert.doesNotMatch(page.headers.get('content-security-policy'), /unsafe-inline|https:/);
  const html=await page.text(); assert.match(html,/\/prologue.css/);
});
