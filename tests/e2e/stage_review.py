"""Review regressions: real entry/API paths plus explicit renderer geometry fixtures.
No paid model, fixture poses never write game state. Both origin/bridge are run.
"""
import json
import time
import unittest
from pathlib import Path
import smoke
from character_animation import CharacterAnimation
from playwright.sync_api import expect


def area(a,b):
    return max(0,min(a['right'],b['right'])-max(a['left'],b['left']))*max(0,min(a['bottom'],b['bottom'])-max(a['top'],b['top']))


class StageReview(CharacterAnimation):
    def load(self, *args, **kwargs):
        try:
            return super().load(*args, **kwargs)
        except Exception:
            print('BOOTSTRAP_ERRORS',getattr(self,'errors',[]))
            print('BOOTSTRAP_VISIBLE_TEXT',self.page.locator('body').inner_text()[:1200])
            raise

    def fixtures(self):
        self.doctor_shot()
        self.page.locator('[data-cinema=pause]').click()
        motion=(smoke.ROOT/'public/character-motion.mjs').read_text().replace('export ','')
        stage='\n'.join(l for l in (smoke.ROOT/'public/character-stage.mjs').read_text().splitlines() if not l.startswith('import ')).replace('export ','')
        # Evaluate the shipped modules in a private test closure. This is a pose
        # fixture, not fabricated server dialogue or a production debug endpoint.
        self.page.evaluate('() => {'+motion+'\n'+stage+'''
          let rig, current;
          const rect=e=>{const b=e.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height};};
          window.__stageReview={
            mount(extra){rig?.dispose();current={id:'geometry:0',part:0,day:1,phase:'day',location:'parlor',kind:'npc',speaker:'mary',lenses:{mary:'madness'},quotes:[],text:'请听我说完，不要替我决定如何讲述。',...extra};const frame=document.querySelector('#cinema-frame');frame.querySelector('.cinema-camera').innerHTML=characterStageView(current);rig=new CharacterStage(frame,current);rig.paint(0);},
            paint(f){rig.paint(f*durationFor(current),{speaking:true,revealed:4});},
            metrics(){return {caption:rect(document.querySelector('.cinema-caption')),stage:rect(document.querySelector('.cinema-stage')),heads:[...document.querySelectorAll('[data-rig-actor] [data-bone=head]')].map(rect),cast:[...document.querySelectorAll('[data-rig-actor]')].map(rect),hands:[...document.querySelectorAll('[data-pov-palm]')].map(rect)};},
            collisions(){const lead=document.querySelector('[data-rig-actor="'+current.speaker+'"] [data-torso]'); const torso=rect(lead);return [...document.querySelectorAll('[data-rig-actor]')].filter(a=>a.dataset.rigActor!==current.speaker).flatMap(a=>[...a.querySelectorAll('[data-palm]')].map(e=>({torso,hand:rect(e)})));}
          };
        }''')

    def test_review_01_real_game_caption_never_overlaps_heads_at_any_supported_width(self):
        self.doctor_shot(); self.page.locator('[data-cinema=pause]').click()
        report=[]
        for width in [320,360,390,480,600,760,768,1024,1440]:
            self.page.set_viewport_size({'width':width,'height':1050})
            # Wait two paint frames for ResizeObserver, then validate the
            # numeric viewBox instead of a formatting string ("760" vs "760.000").
            self.page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            vb=[float(x) for x in self.page.locator('[data-rig-scene]').get_attribute('viewBox').split()]
            self.assertEqual(vb[0:2],[0.0,0.0],vb)
            self.assertEqual(vb[3],560.0,vb)
            self.assertGreaterEqual(vb[2],759.5,vb)
            self.assertLessEqual(vb[2],1200.5,vb)
            metrics=self.page.locator('.cinema-shot').evaluate('''e=>{const r=n=>{const b=n.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom};};return {caption:r(e.querySelector('.cinema-caption')),stage:r(e.querySelector('.cinema-stage')),heads:[...e.querySelectorAll('[data-bone=head]')].map(r)}}''')
            overlaps=[area(metrics['caption'],h) for h in metrics['heads']]
            self.assertEqual(overlaps,[0]*len(overlaps),str((width,metrics)))
            for h in metrics['heads']:
                for key in ['left','top']:self.assertGreaterEqual(h[key],metrics['stage'][key]-.5)
                for key in ['right','bottom']:self.assertLessEqual(h[key],metrics['stage'][key]+.5)
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
            report.append({'width':width,'caption_head_overlap_px2':max(overlaps)})
            if width in [320,390,1440]:self.page.screenshot(path=str(smoke.SCREENSHOTS/f'stage-review-{width}.png'),full_page=True)
        print('CAPTION_GEOMETRY',json.dumps(report))
        (smoke.SCREENSHOTS/'stage-review-geometry.json').write_text(json.dumps(report))

    def test_review_02_three_actor_hand_torso_collision_is_zero_across_all_phases(self):
        self.fixtures(); before=self.snapshot()
        for width in [320,390,600,1440]:
            self.page.set_viewport_size({'width':width,'height':1050})
            for speaker in ['mary','servant']:
                for lens in ['madness','doubt','lucid']:
                    self.page.evaluate('s=>window.__stageReview.mount(s)',{'speaker':speaker,'lenses':{speaker:lens}})
                    worst=0
                    for i in range(25):
                        pairs=self.page.evaluate('f=>{window.__stageReview.paint(f);return window.__stageReview.collisions()}',i/24)
                        worst=max(worst,*[area(p['hand'],p['torso']) for p in pairs])
                    self.assertEqual(worst,0,(width,speaker,lens,worst))
        self.assertEqual(self.snapshot(),before)
        print('ENSEMBLE_GEOMETRY: 0 px2 side-hand / foreground-torso intersection in 24 fixture compositions x 25 phases')

    def test_review_03_mobile_caption_grows_with_large_type_without_covering_the_stage(self):
        self.doctor_shot();self.page.locator('[data-cinema=pause]').click()
        self.page.set_viewport_size({'width':320,'height':1050})
        self.page.evaluate("document.documentElement.style.fontSize='32px';document.querySelector('.cinema-caption h1').textContent='第一天白昼会诊：他们先讲述了我的故事'")
        boxes=self.page.locator('.cinema-shot').evaluate('e=>({caption:e.querySelector(".cinema-caption").getBoundingClientRect().bottom,stage:e.querySelector(".cinema-stage").getBoundingClientRect().top})')
        self.assertLessEqual(boxes['caption'],boxes['stage']+.5)
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),320)

    def test_review_04_recoil_actually_brings_rendered_palms_closer(self):
        self.fixtures()
        for width in [320,1440]:
            self.page.set_viewport_size({'width':width,'height':1050})
            self.page.evaluate("window.__stageReview.mount({ending:'fire',speaker:'bertha'})")
            initial=self.page.evaluate('window.__stageReview.metrics().hands')
            self.page.evaluate('window.__stageReview.paint(.5)')
            later=self.page.evaluate('window.__stageReview.metrics().hands')
            center=lambda r:(r['left']+r['right'])/2
            self.assertLess(abs(center(later[0])-center(later[1])),abs(center(initial[0])-center(initial[1]))-20)

    def test_review_05_hesitant_speech_has_visible_gaze_and_independent_arm_motion(self):
        self.fixtures()
        for speaker in ['mary','servant']:
            self.page.evaluate('s=>window.__stageReview.mount({speaker:s,lenses:{[s]:"madness"}})',speaker)
            actor=self.page.locator(f'[data-rig-actor={speaker}]')
            expect(actor).to_have_attribute('data-clip','hesitate')
            first=actor.locator('[data-bone=lowerR]').get_attribute('transform')
            self.page.evaluate('window.__stageReview.paint(.4)')
            self.assertNotEqual(first,actor.locator('[data-bone=lowerR]').get_attribute('transform'))
            self.assertGreaterEqual(float(actor.get_attribute('data-head-yaw')),26)
            self.assertLessEqual(float(actor.get_attribute('data-head-yaw')),32)
            self.assertLess(float(actor.locator('[data-face=eyeL]').get_attribute('opacity')),1)
            self.assertGreater(float(actor.locator('[data-face=eyeL]').get_attribute('opacity')),.6)
            self.page.evaluate('window.__stageReview.paint(.7)')
            self.assertLess(float(actor.get_attribute('data-head-yaw')),0)

    def test_review_06_short_real_player_line_does_not_wait_for_4800ms(self):
        self.page.emulate_media(reduced_motion='no-preference');self.start();self.finish()
        before=self.snapshot();self.page.locator('#speech').fill('嗯。')
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('#cinema-speaker')).to_contain_text('Bertha')
        expect(self.page.locator('[data-rig-scene]')).to_have_attribute('data-duration','1200')
        initial=self.page.locator('.cinema-shot').get_attribute('data-shot')
        self.page.locator('[data-cinema=auto]').click();start=time.monotonic()
        expect(self.page.locator('.cinema-shot')).not_to_have_attribute('data-shot',initial,timeout=3200)
        self.assertLess(time.monotonic()-start,3.2)
        self.assertEqual(self.snapshot()['revision'],before['revision']+1)

    def test_review_07_introduction_starts_day1_consultation_without_home_detour(self):
        self.page.locator('#dossier-button').click()
        for who in ['bertha','rochester','doctor','servant']:
            self.page.locator(f'#prologue-tab-{who}').click()
        status=self.api('/api/session')['status'] if smoke.BRIDGE else self.page.evaluate("fetch('/api/session').then(r=>r.status)")
        self.assertEqual(status,401)
        expect(self.page.locator('#consultation-button')).to_contain_text('进入第一天白昼会诊')
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_focused()
        expect(self.page.locator('.cinema-caption')).to_contain_text('第一次会诊')
        expect(self.page.locator('#dossier-title,#start-form')).to_have_count(0)
        state=self.snapshot()
        self.assertEqual((state['day'],state['phase'],state['location'],state['revision']),(1,'day','parlor',0))
        self.assertEqual(state['timeline'],'four-day-three-night')

    def test_review_08_introduction_return_escapes_old_reading_mode_without_erasing_save(self):
        self.start();self.finish();self.switch_presentation()
        expect(self.page.locator('#transcript')).to_be_visible()
        self.page.locator('#speech').fill('介绍回来不能丢失这段草稿。')
        before=self.snapshot()
        self.page.locator('[data-action=open-prologue]').click()
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_focused()
        expect(self.page.locator('.cinema-caption')).to_contain_text('第一次会诊')
        self.assertEqual(self.snapshot(),before)
        self.finish();expect(self.page.locator('#speech')).to_have_value('介绍回来不能丢失这段草稿。')

    def test_review_09_later_save_resumes_its_actual_day_after_introduction(self):
        self.start();self.finish()
        for _ in range(2):self.step_action('[data-action=advance]')
        self.switch_presentation();before=self.snapshot()
        self.page.locator('[data-action=open-prologue]').click()
        expect(self.page.locator('#consultation-button')).to_contain_text('回到当前剧情')
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_visible()
        self.assertEqual(self.snapshot(),before);self.assertEqual(before['day'],2)

    @unittest.skipIf(smoke.BRIDGE,'Persisted old presentation choice is exercised on a real browser origin')
    def test_review_10_saved_reading_preference_cannot_redirect_new_entry_to_workbench(self):
        self.page.evaluate("sessionStorage.setItem('unsigned-verdict:presentation:v1','reading')")
        self.load();self.page.locator('#dossier-button').click();self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_visible()
        expect(self.page.locator('#transcript')).to_have_count(0)
        self.assertEqual(self.snapshot()['revision'],0)

    def test_review_11_frontend_and_running_server_report_the_same_release(self):
        health=self.api('/api/health')['body'] if smoke.BRIDGE else self.page.evaluate("fetch('/api/health').then(r=>r.json())")
        if isinstance(health,str):health=json.loads(health)
        self.assertEqual(health['release'],'2026.09.25.1')
        expect(self.page.locator('[data-runtime-release]')).to_have_attribute('data-runtime-release',health['release'])
        expect(self.page.locator('meta[name=description]')).to_have_attribute('content',__import__('re').compile('四天三晚'))


    @unittest.skipIf(smoke.BRIDGE,'Old server asset allowlist is emulated with real-origin network routing')
    def test_review_12_old_server_still_displays_upgrade_guidance_without_new_module_route(self):
        blocked=[];posts=[]
        def old_asset_allowlist(route):
            blocked.append(route.request.url)
            route.fulfill(status=404,content_type='application/json',body='{"error":"old server route"}')
        self.page.route('**/shared/release.mjs',old_asset_allowlist)
        self.page.on('request',lambda req:posts.append(req.url) if req.method=='POST' else None)
        for release in [None,'2026.09.24.1']:
            def old_health(route):
                response=route.fetch();body=response.json()
                if release is None:body.pop('release',None)
                else:body['release']=release
                route.fulfill(response=response,json=body)
            self.page.route('**/api/health',old_health)
            self.load(enter=False)
            expect(self.page.locator('#start-form')).to_be_visible()
            expect(self.page.locator('[data-runtime-release]')).to_contain_text('重启服务')
            expect(self.page.locator('[data-runtime-release]')).to_contain_text('无需删除存档')
            expect(self.page.locator('#enter-button')).to_be_disabled()
            self.page.locator('#start-form').evaluate("form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))")
            self.page.locator('#dossier-button').click()
            expect(self.page.locator('#consultation-button')).to_be_disabled()
            self.page.unroute('**/api/health',old_health)
        self.assertEqual(blocked,[],'An old server must not need a new release route just to show upgrade instructions')
        self.assertEqual(posts,[],'An unaligned server must not create another old-format game')


    @unittest.skipIf(smoke.BRIDGE,'Completed cursor persists on a real browser origin')
    def test_review_13_home_resume_keeps_finished_cursor_but_dossier_can_replay_opening(self):
        self.start();self.finish();before=self.snapshot()
        self.assertEqual(before['revision'],0)
        self.load();self.start()
        expect(self.page.locator('#cinema')).to_have_attribute('data-playing','false')
        expect(self.page.locator('#speech')).to_be_visible()
        self.assertEqual(self.snapshot(),before)
        self.page.locator('[data-action=open-prologue]').click()
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-playing','true')
        expect(self.page.locator('#cinema-frame')).to_be_focused()
        self.assertEqual(self.snapshot(),before)


def load_tests(loader, tests, pattern):
    return unittest.TestSuite(StageReview(name) for name in loader.getTestCaseNames(StageReview) if name.startswith('test_review_'))
if __name__=='__main__':unittest.main(verbosity=2)
