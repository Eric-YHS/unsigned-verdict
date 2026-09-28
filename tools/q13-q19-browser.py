import contextlib, http.server, socket, threading, time, urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1",0)); return s.getsockname()[1]

@contextlib.contextmanager
def server():
    port=free_port()
    handler=lambda *a,**k: Quiet(*a,directory=str(ROOT),**k)
    srv=http.server.ThreadingHTTPServer(("127.0.0.1",port),handler)
    t=threading.Thread(target=srv.serve_forever,daemon=True);t.start()
    try: yield f"http://127.0.0.1:{port}"
    finally: srv.shutdown();srv.server_close();t.join(timeout=2)

PAGES=[
 ("consultation/consult.html","parlor"),
 ("day1晚上-问话/问话.html","corridor"),
 ("day2 consultation/consult.html","parlor"),
 ("day2晚上/corridor.html","corridor"),
 ("day3 consultation/consult.html","parlor"),
 ("day3晚上/doctor.html","garden"),
 ("day4 consultation/consult.html","parlor"),
]

def url(base,path): return base+"/"+urllib.parse.quote(path,safe="/")

with server() as base, sync_playwright() as p:
    browser=p.chromium.launch()
    ctx=browser.new_context(viewport={"width":1440,"height":900},reduced_motion="no-preference")
    page=ctx.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    passed=0

    for path,scene in PAGES:
        page.goto(url(base,path),wait_until="domcontentloaded")
        page.wait_for_timeout(350)
        stage=page.locator('[data-uv-scene]:not([data-uv-test-stage])')
        assert stage.count()==1,(path,"missing stage")
        assert stage.get_attribute("data-uv-scene")==scene,(path,stage.get_attribute("data-uv-scene"))
        actors=stage.locator(".character-emphasis")
        assert actors.count()>=2,(path,actors.count())

        # Real CSS animation: not opacity-only, and transforms change over time.
        names=actors.evaluate_all("els=>els.map(e=>getComputedStyle(e).animationName)")
        assert any(n and n!="none" for n in names),(path,names)
        ids=actors.evaluate_all("""els=>els.filter(e=>!e.classList.contains('is-away')&&!e.classList.contains('is-gone'))
          .map(e=>(e.className.match(/emphasis-(bertha|rochester|doctor|servant)/)||[])[1]).filter(Boolean)""")
        assert len(ids)>=2,(path,ids)
        active=ids[0]; other=ids[1]
        # Runtime dialogue timers legitimately keep writing data-speaker. Measure
        # the exact authored stage/CSS in an inert clone so this assertion tests
        # speaker emphasis rather than racing the story engine. State-machine
        # tests separately verify that each act writes the correct speaker id.
        page.eval_on_selector('[data-uv-scene]',"""(e,id)=>{
          const old=document.querySelector('[data-uv-test-stage]');
          if(old) old.remove();
          const clone=e.cloneNode(true);
          clone.removeAttribute('id');
          clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
          clone.dataset.uvTestStage='true';
          clone.setAttribute('data-speaker',id);
          Object.assign(clone.style,{position:'fixed',left:'0',top:'0',width:'1000px',height:'500px',zIndex:'-1',pointerEvents:'none'});
          document.body.appendChild(clone);
        }""",active)
        test_stage=page.locator('[data-uv-test-stage]')
        active_el=test_stage.locator(".emphasis-"+active)
        other_el=test_stage.locator(".emphasis-"+other)
        page.wait_for_timeout(280)
        ao=float(active_el.evaluate("e=>getComputedStyle(e).opacity"))
        oo=float(other_el.evaluate("e=>getComputedStyle(e).opacity"))
        assert ao-oo>=0.40,(path,active,ao,other,oo)
        t1=active_el.evaluate("e=>getComputedStyle(e).transform")
        page.wait_for_timeout(450)
        t2=active_el.evaluate("e=>getComputedStyle(e).transform")
        assert t1!=t2,(path,"actor transform static",t1,t2)
        assert active_el.evaluate("e=>getComputedStyle(e).webkitMaskImage||getComputedStyle(e).maskImage")!="none"

        # Q19: no floating 8px/24px UI shadow; the stage itself owns contact shadows.
        filt=active_el.evaluate("e=>getComputedStyle(e).filter")
        assert "24px" not in filt and "26px" not in filt,(path,filt)
        for actor_id in [x for x in ["doctor","servant"] if stage.locator(".emphasis-"+x).count()]:
            assert stage.locator(".emphasis-"+actor_id).evaluate("e=>getComputedStyle(e).mixBlendMode")=="multiply",(path,actor_id)
        floor=stage.evaluate("e=>getComputedStyle(e,'::before').backgroundImage")
        assert "radial-gradient" in floor,(path,floor)

        # Native Tab traversal must reach multiple real controls instead of toggling the drawer.
        page.evaluate("document.activeElement && document.activeElement.blur()")
        focus=[]
        for _ in range(9):
            page.keyboard.press("Tab")
            focus.append(page.evaluate("document.activeElement.id || document.activeElement.tagName"))
        assert len(set(focus))>=4,(path,focus)
        assert any(x in focus for x in ["continue-button","back-button","drawer-tab","detail-link"]),(path,focus)
        passed+=1

    # Mismatched scenes are explicitly independent foreground blocking.
    for path in ["day1晚上-问话/问话.html","day2晚上/corridor.html"]:
        page.goto(url(base,path),wait_until="domcontentloaded");page.wait_for_timeout(150)
        stage=page.locator('[data-uv-scene="corridor"]')
        assert stage.locator(".emphasis-bertha").evaluate("e=>getComputedStyle(e).getPropertyValue('--uv-x').trim()")!=""
        filt=stage.locator(".emphasis-servant").evaluate("e=>getComputedStyle(e).filter")
        assert "blur" in filt,(path,filt)
    page.goto(url(base,"day3晚上/doctor.html"),wait_until="domcontentloaded");page.wait_for_timeout(150)
    garden=page.locator('[data-uv-scene="garden"]')
    rx=garden.locator(".emphasis-rochester").evaluate("e=>getComputedStyle(e).getPropertyValue('--uv-x').trim()")
    dx=garden.locator(".emphasis-doctor").evaluate("e=>getComputedStyle(e).getPropertyValue('--uv-x').trim()")
    assert rx.startswith("-") and not dx.startswith("-"),(rx,dx)

    # Mobile composition stays within the viewport. Speaker styling is measured
    # in an inert clone so the live dialogue timer cannot overwrite data-speaker.
    page.set_viewport_size({"width":390,"height":844})
    page.goto(url(base,"day2晚上/corridor.html"),wait_until="domcontentloaded");page.wait_for_timeout(250)
    stage=page.locator('[data-uv-scene="corridor"]')
    page.eval_on_selector('[data-uv-scene="corridor"]',"""e=>{
      const clone=e.cloneNode(true);
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      clone.dataset.uvTestMobile='true';
      clone.setAttribute('data-speaker','servant');
      Object.assign(clone.style,{position:'fixed',left:'0',top:'0',width:'390px',height:'220px',zIndex:'-1',pointerEvents:'none'});
      document.body.appendChild(clone);
    }""")
    mobile_test=page.locator('[data-uv-test-mobile]')
    servant=mobile_test.locator(".emphasis-servant")
    page.wait_for_timeout(280)
    assert servant.is_visible()
    assert float(servant.evaluate("e=>getComputedStyle(e).opacity"))>.95
    assert "uv-actor-speak" in servant.evaluate("e=>getComputedStyle(e).animationName")
    assert page.evaluate("document.documentElement.scrollWidth")<=390

    assert not errors,errors
    browser.close()
    print(f"Q13-Q19 browser checks: {passed+4} passed, 0 failed")
