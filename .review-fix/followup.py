"""Fix shared-module serving and exercise it before browser boot."""
from pathlib import Path

def change(name, old, new):
    p=Path(name);s=p.read_text();assert s.count(old)==1,(name,old[:90],s.count(old));p.write_text(s.replace(old,new))
change('server/http.mjs','["/shared/release.mjs", "/character-motion.mjs",','["/character-motion.mjs",')
change('server/http.mjs',"else if (path === '/shared/catalog.mjs') file = resolve(ROOT, 'shared/catalog.mjs');", "else if (path === '/shared/catalog.mjs') file = resolve(ROOT, 'shared/catalog.mjs');\n      else if (path === '/shared/release.mjs') file = resolve(ROOT, 'shared/release.mjs');")
# Base the CSS aspect ratio on the same measured container width as the renderer,
# including a desktop viewport with a narrower stage. No second responsive rule.
change('public/character-stage.mjs', "this.svg.setAttribute('viewBox',`0 0 ${width} 560`);", "this.svg.setAttribute('viewBox',`0 0 ${width} 560`);\n    this.svg.dataset.layout=narrow?'portrait':'landscape';")
change('public/cinema.css','  .cinema-stage { aspect-ratio: 760 / 560; }', '')
p=Path('public/cinema.css');p.write_text(p.read_text()+"\n.cinema-stage:has([data-rig-scene][data-layout=portrait]) { aspect-ratio: 760 / 560; }\n")
p=Path('tests/stage-review.test.mjs');p.write_text(p.read_text()+'''

test('runtime release module is served at its real shared path with ESM MIME, HEAD and validators', async t => {
  const { once } = await import('node:events');
  const { Store } = await import('../server/store.mjs');
  const { createApplication } = await import('../server/http.mjs');
  const { loadConfig } = await import('../server/config.mjs');
  const { PreviewNarrator } = await import('../server/narrator.mjs');
  const store = new Store();
  const server = createApplication({store, config:loadConfig({}), narrator:new PreviewNarrator(), rateLimits:false});
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));store.close();});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const asset = await fetch(base+'/shared/release.mjs');
  assert.equal(asset.status,200);assert.match(asset.headers.get('content-type'),/javascript/);
  assert.equal(await asset.text(),readFileSync(new URL('../shared/release.mjs',import.meta.url),'utf8'));
  const etag=asset.headers.get('etag');assert.ok(etag);
  const head=await fetch(base+'/shared/release.mjs',{method:'HEAD'});
  assert.equal(head.status,200);assert.equal(await head.text(),'');
  const cached=await fetch(base+'/shared/release.mjs',{headers:{'If-None-Match':etag}});
  assert.equal(cached.status,304);assert.equal(await cached.text(),'');
  const health=await fetch(base+'/api/health').then(r=>r.json());assert.equal(health.release,RELEASE_ID);
  const denied=await fetch(base+'/shared/schema.mjs');assert.equal(denied.status,404);await denied.text();
});
''')
# Report bootstrap errors at the failure site, rather than losing the browser
# error messages when a test fails in setUp before tearDown can inspect them.
change('tests/e2e/stage_review.py','class StageReview(CharacterAnimation):', '''class StageReview(CharacterAnimation):
    def load(self, *args, **kwargs):
        try:
            return super().load(*args, **kwargs)
        except Exception:
            print('BOOTSTRAP_ERRORS',getattr(self,'errors',[]))
            print('BOOTSTRAP_VISIBLE_TEXT',self.page.locator('body').inner_text()[:1200])
            raise
''')
print('Shared module contract and matched stage aspect applied')
