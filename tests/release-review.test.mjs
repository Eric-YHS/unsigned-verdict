import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, utimes, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { requestJson } from '../public/request.mjs';
import { byteRange, serveStatic } from '../server/static.mjs';
import { createApplication } from '../server/http.mjs';
import { loadConfig } from '../server/config.mjs';
import { Store } from '../server/store.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';

async function listen(t, server) {
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}
async function application(t) {
  const store = new Store(); t.after(() => store.close());
  return listen(t, createApplication({ store, config:loadConfig({}), narrator:new PreviewNarrator(), rateLimits:false }));
}
for (const [name, cause, pattern] of [
  ['offline', new TypeError('Failed to fetch'), /无法连接/],
  ['abort', new DOMException('This operation was aborted', 'AbortError'), /连接超时/],
  ['timeout', new DOMException('signal timed out', 'TimeoutError'), /连接超时/],
]) test(`F1 ${name}: transport errors are Chinese and have no HTTP status`, async () => {
  await assert.rejects(requestJson('/api/action', {}, async () => { throw cause; }), error => {
    assert.match(error.message, pattern); assert.equal(error.status, undefined);
    assert.doesNotMatch(error.message, /Failed to fetch|aborted|timed out/); return true;
  });
});
test('F1: timeout during body consumption is also a transport error', async () => {
  await assert.rejects(requestJson('/api/action', {}, async () => ({ json: async () => { throw new DOMException('bad', 'AbortError'); } })), error => error.code === 'TRANSPORT_TIMEOUT' && error.status === undefined);
});
test('F1: broken body is retryable; HTTP errors retain status and code', async () => {
  await assert.rejects(requestJson('/api/action', {}, async () => new Response('{')), error => error.code === 'INCOMPLETE_RESPONSE' && !error.status);
  await assert.rejects(requestJson('/api/action', {}, async () => Response.json({error:'这一轮仍在处理。',code:'ACTION_BUSY'}, {status:409})), error => error.status===409 && error.code==='ACTION_BUSY');
  assert.deepEqual(await requestJson('/api/session', {}, async () => Response.json({revision:1})), {revision:1});
});
for (const path of ['/', '/index.html', '/app.mjs?x=.env', '/styles.css', '/prologue.css', '/scenes.css', '/scenes.mjs', '/request.mjs', '/assets/prologue/dossier.avif', '/assets/prologue/manor.avif']) {
  test(`F2: ${path} validates unchanged content without a response body`, async t => {
    const base = await application(t), first = await fetch(base+path);
    assert.equal(first.status,200); const body = await first.arrayBuffer(); assert.ok(body.byteLength);
    const etag=first.headers.get('etag'), modified=first.headers.get('last-modified');
    assert.match(etag,/^"[0-9a-f]{64}"$/); assert.ok(Number.isFinite(Date.parse(modified)));
    const response=await fetch(base+path,{headers:{'If-None-Match':etag}});
    assert.equal(response.status,304); assert.equal((await response.arrayBuffer()).byteLength,0);
    assert.equal(response.headers.get('etag'),etag); assert.equal(response.headers.get('cache-control'),'no-cache');
    assert.equal(response.headers.get('x-content-type-options'),'nosniff');
    const byDate=await fetch(base+path,{headers:{'If-Modified-Since':modified}});
    assert.equal(byDate.status,304); await byDate.arrayBuffer();
  });
}
test('F2: weak/list/star validators, precedence and HEAD are HTTP-correct', async t => {
  const base=await application(t), first=await fetch(base+'/index.html');
  const etag=first.headers.get('etag'), modified=first.headers.get('last-modified'), size=(await first.arrayBuffer()).byteLength;
  for (const value of ['W/'+etag, `"other,tag", W/${etag}`, '*']) {
    const r=await fetch(base+'/index.html',{headers:{'If-None-Match':value}}); assert.equal(r.status,304); await r.arrayBuffer();
  }
  const changed=await fetch(base+'/index.html',{headers:{'If-None-Match':'"different"','If-Modified-Since':modified}});
  assert.equal(changed.status,200); await changed.arrayBuffer();
  const head=await fetch(base+'/index.html',{method:'HEAD',headers:{Range:'bytes=0-1'}});
  assert.equal(head.status,200); assert.equal(Number(head.headers.get('content-length')),size); assert.equal((await head.arrayBuffer()).byteLength,0);
  const h304=await fetch(base+'/index.html',{method:'HEAD',headers:{'If-None-Match':etag}});
  assert.equal(h304.status,304); assert.equal((await h304.arrayBuffer()).byteLength,0);
});
test('F2: single ranges, suffixes, If-Range and unsatisfiable ranges are bounded', async t => {
  const base=await application(t), first=await fetch(base+'/assets/prologue/dossier.avif');
  const etag=first.headers.get('etag'), bytes=Buffer.from(await first.arrayBuffer());
  for (const [value,start,stop] of [['bytes=0-31',0,31],['bytes=-16',bytes.length-16,bytes.length-1],['bytes=10-',10,bytes.length-1]]) {
    const r=await fetch(base+'/assets/prologue/dossier.avif',{headers:{Range:value,'If-Range':etag}});
    assert.equal(r.status,206); assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,stop+1));
  }
  const mismatch=await fetch(base+'/assets/prologue/dossier.avif',{headers:{Range:'bytes=0-1','If-Range':'W/'+etag}});
  assert.equal(mismatch.status,200); await mismatch.arrayBuffer();
  const bad=await fetch(base+'/assets/prologue/dossier.avif',{headers:{Range:'bytes=9999999-'}});
  assert.equal(bad.status,416); assert.equal(bad.headers.get('content-range'),`bytes */${bytes.length}`); assert.equal((await bad.arrayBuffer()).byteLength,0);
  assert.equal(byteRange('bytes=0-1,5-6',100),null); assert.equal(byteRange('bytes=Infinity-',100),null); assert.equal(byteRange('bytes=-0',100),false);
});
test('F2: byte changes invalidate ETags even when mtime is unchanged', async t => {
  const dir=await mkdtemp(join(tmpdir(),'verdict-etag-')); t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'index.html'), date=new Date('2026-01-01T00:00:00Z');
  await writeFile(file,'before'); await utimes(file,date,date);
  const base=await listen(t,createServer((req,res)=>{ serveStatic(req,res,file,'text/html').catch(()=>{res.writeHead(500);res.end();}); }));
  const first=await fetch(base), old=first.headers.get('etag'); await first.text();
  await writeFile(file,'after!'); await utimes(file,date,date);
  const next=await fetch(base,{headers:{'If-None-Match':old}});
  assert.equal(next.status,200); assert.notEqual(next.headers.get('etag'),old); assert.equal(await next.text(),'after!');
});
test('F2: API data stays no-store and archive/unknown paths stay private', async t => {
  const base=await application(t);
  const api=await fetch(base+'/api/health',{headers:{'If-None-Match':'*'}});
  assert.equal(api.status,200); assert.equal(api.headers.get('etag'),null); assert.equal(api.headers.get('cache-control'),'no-store'); await api.text();
  for (const path of ['/integrations/prologue-source/consultation/llm.js','/server/scenes.mjs','/server/static.mjs','/assets/prologue/no.avif']) {
    const r=await fetch(base+path,{headers:{'If-None-Match':'*',Range:'bytes=0-1'}}); assert.equal(r.status,404); await r.text();
  }
});
