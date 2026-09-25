"""C1-C5 / S1-S5: rendered long holds and exact viewport/anchor geometry.
Fixtures use shipped modules; gameplay assertions use the isolated real HTTP API.
No live model calls. Normal-origin and the repository's bridge run separately.
"""
import json
import unittest
from pathlib import Path
import smoke
from day1_study import Day1Study
from playwright.sync_api import expect

SIZES=[(1440,900),(1280,720),(1024,768),(768,1024),(390,844),(360,640),(320,640)]
ANCHORS={'desk':(.56,.87),'shelf':(.43,.22),'shelves':(.095,.30),'cabinet':(.088,.62),'window':(.715,.28)}

def rects(page, selector):
    return page.locator(selector).evaluate_all('''els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}})''')

def overlap(a,b):
    return max(0,min(a['right'],b['right'])-max(a['x'],b['x']))*max(0,min(a['bottom'],b['bottom'])-max(a['y'],b['y']))

class VisualReview(Day1Study):
    def full_control(self,selector,width,height):
        e=self.page.locator(selector);r=e.bounding_box();self.assertIsNotNone(r,selector)
        self.assertGreaterEqual(r['x'],-.5);self.assertGreaterEqual(r['y'],-.5)
        self.assertLessEqual(r['x']+r['width'],width+.5,(selector,r))
        self.assertLessEqual(r['y']+r['height'],height+.5,(selector,r))
        self.assertTrue(e.evaluate('e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}'),selector)
        return r

    def mount_rig_fixture(self):
        self.start();self.finish()
        motion=(smoke.ROOT/'public/character-motion.mjs').read_text().replace('export ','')
        stage='\n'.join(l for l in (smoke.ROOT/'public/character-stage.mjs').read_text().splitlines() if not l.startswith('import ')).replace('export ','')
        cinema='\n'.join(l for l in (smoke.ROOT/'public/cinema.mjs').read_text().splitlines() if not l.startswith('import ')).replace('export ','')
        catalog=(smoke.ROOT/'shared/catalog.mjs').read_text().replace('export ','')
        self.page.evaluate('()=>{'+catalog+'\n'+motion+'\n'+stage+'\n'+cinema+'''
          let rig,current;const root=document.querySelector('#cinema-frame');
          window.__visual={
            mount(extra={}){rig?.dispose();current={id:'visual:0',part:0,day:1,finalDay:4,phase:'day',kind:'narrative',speaker:'bertha',location:'parlor',onStage:['doctor','rochester'],lenses:{doctor:'madness',mary:'madness'},quotes:[],text:'旁白。',...extra};root.innerHTML=frameView(current);rig=new CharacterStage(root,current,{enteringActors:[]});rig.paint(0,{ambientMs:0});},
            paint(ms,ambient=ms){rig.paint(ms,{ambientMs:ambient});},
            signature(){return [...root.querySelectorAll('[data-bone],[data-pov-lift]')].map(e=>e.getAttribute('transform')).join('|');},
            scan(){const values=[];let maxSpill=0,skullMoves=0,seen=0;
              for(const a of rig.actors){let last='';for(let t=0;t<=5000;t+=40){rig.paint(t,{ambientMs:t});
                const outline=a.el.querySelector('[data-face-outline]'),o=outline.getBBox(),face=a.faces.turn,box=face.getBBox();
                const matrix=outline.getScreenCTM().inverse().multiply(face.getScreenCTM());
                const corners=[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(matrix));
                maxSpill=Math.max(maxSpill,...corners.map(p=>Math.max(o.x-p.x,p.x-o.x-o.width,0)));
                const value=a.faces.skull.getAttribute('transform');if(last && value!==last)skullMoves++;last=value;seen++;
                const clip=face.parentElement.getAttribute('clip-path');if(!clip||!root.querySelector(clip.slice(4,-1)))throw Error('Missing actual face clip');
              }}return {maxSpill,skullMoves,seen};}
          };
        }''')
        # Idle replay is folded in the study only; these tests are on the parlor.

    def test_cs_01_study_primary_commands_fully_visible_without_scrolling(self):
        report=[]
        self.study()
        for w,h in SIZES:
            self.page.set_viewport_size({'width':w,'height':h});self.page.evaluate('window.scrollTo(0,0)')
            r={k:self.full_control(sel,w,h) for k,sel in [('exit','[data-study=servant]'),('notes','[data-study=notebook]')]}
            help_box=self.page.locator('#study-keyboard').bounding_box();self.assertLessEqual(help_box['y']+help_box['height'],h)
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),w)
            report.append({'width':w,'height':h,'exitBottom':r['exit']['y']+r['exit']['height'],'notesBottom':r['notes']['y']+r['notes']['height'],'helpBottom':help_box['y']+help_box['height']})
            if w in [1440,390]:self.page.screenshot(path=str(smoke.SCREENSHOTS/f'visual-study-{w}.png'))
        print('S2_FOLD',json.dumps(report));(smoke.SCREENSHOTS/'visual-fold.json').write_text(json.dumps(report))

    def test_cs_02_hotspot_centres_match_all_anchors_on_both_sides_of_breakpoint(self):
        self.study();worst=0;report=[]
        for width in [1440,1024,768,761,760,759,390,360,320]:
            self.page.set_viewport_size({'width':width,'height':900})
            stage=self.page.locator('.study-room-stage').bounding_box()
            self.assertAlmostEqual(stage['width']/stage['height'],1536/604.8,delta=.003)
            for key,(x,y) in ANCHORS.items():
                badge=self.page.locator(f'[data-spot={key}] b').bounding_box()
                dx=badge['x']+badge['width']/2-stage['x']-x*stage['width']
                dy=badge['y']+badge['height']/2-stage['y']-y*stage['height']
                worst=max(worst,abs(dx),abs(dy));self.assertLess(max(abs(dx),abs(dy)),.5,(width,key,dx,dy))
                hit=self.page.locator(f'[data-spot={key}]').bounding_box();self.assertGreaterEqual(hit['width'],44);self.assertGreaterEqual(hit['height'],44)
            report.append({'width':width,'artHeight':stage['height']})
        print('S1_S4_ANCHORS',json.dumps({'maxErrorPx':worst,'viewports':report}))
    def test_cs_03_document_title_and_collect_button_visible_before_body_scroll(self):
        self.study();report=[]
        for w,h in SIZES:
            self.page.set_viewport_size({'width':w,'height':h});self.inspect('desk')
            expect(self.page.locator('#study-document-title')).to_be_focused()
            self.assertEqual(self.page.locator('.study-document-body').evaluate('e=>e.scrollTop'),0)
            expect(self.page.locator('.study-paper h3')).to_be_in_viewport(ratio=1)
            button=self.full_control('[data-study=collect]',w,h);self.full_control('#study-document>header [data-study=close]',w,h)
            report.append({'width':w,'height':h,'collectBottom':button['y']+button['height']})
            if w in [390,360]:self.page.screenshot(path=str(smoke.SCREENSHOTS/f'visual-document-{w}.png'))
            self.page.locator('.study-document-body').evaluate('e=>e.scrollTop=e.scrollHeight')
            later=self.full_control('[data-study=collect]',w,h);self.assertEqual(button,later)
            self.page.keyboard.press('Escape');expect(self.page.locator('[data-spot=desk]')).to_be_focused()
        print('S3_DOCUMENT',json.dumps(report));(smoke.SCREENSHOTS/'visual-document.json').write_text(json.dumps(report))

    def test_cs_04_modal_tab_scroll_and_collect_are_real_and_never_double_write(self):
        self.study();self.page.set_viewport_size({'width':360,'height':640});self.inspect('desk');before=self.snapshot()
        for _ in range(15):
            self.page.keyboard.press('Tab');self.assertTrue(self.page.evaluate("!!document.activeElement.closest('#study-document')"))
        self.page.locator('.study-document-body').focus();self.page.keyboard.press('End')
        expect(self.page.locator('[data-study=collect]')).to_be_in_viewport(ratio=1)
        self.page.locator('[data-study=collect]').click();self.finish()
        self.assertEqual(self.snapshot()['revision'],before['revision']+1)
        self.inspect('desk');self.assertEqual(self.page.locator('[data-study=collect]').count(),0)

    def test_cs_05_actual_narrative_cast_for_mary_corridor_and_document(self):
        self.start();self.finish();self.page.locator('[data-action=advance]').click()
        # Day1 advance first plays the doctor's committed farewell in the
        # parlor; do not replace that historical cast with the new night state.
        expect(self.page.locator('[data-rig-actor=doctor]')).to_be_visible()
        self.page.locator('[data-cinema=next]').click()
        expect(self.page.locator('[data-rig-actor=mary]')).to_be_visible()
        self.assertEqual(self.snapshot()['phase'],'night');self.finish()
        self.page.locator('[data-cinema-drawer=places]').click();self.page.locator('[data-action=move][data-id=corridor]').click()
        expect(self.page.locator('[data-rig-actor=servant]')).to_be_visible()
        self.assertEqual(self.snapshot()['location'],'corridor');self.finish()
        self.step_action('[data-action=advance]');self.page.locator('[data-action=investigate][data-id=medical-notes]').click()
        expect(self.page.locator('[data-pov=read]')).to_be_visible()
        for actor in ['doctor','rochester']:expect(self.page.locator(f'[data-rig-actor={actor}]')).to_be_visible()

    def test_cs_06_rendered_joints_have_no_long_static_tail_or_initial_dead_zone(self):
        self.mount_rig_fixture();self.page.evaluate('window.__visual.mount()')
        report=self.page.evaluate('''()=>{const intervals=[[0,680],[5000,30000]],result=[];for(const [start,end] of intervals){let previous='',same=0,count=0;for(let t=start;t<=end;t+=1000/60){window.__visual.paint(4800,t);const s=window.__visual.signature();same+=Number(s===previous);previous=s;count++;}result.push({start,end,count,identicalConsecutive:same});}return result;}''')
        for r in report:self.assertEqual(r['identicalConsecutive'],0)
        print('C1_RENDERED',json.dumps(report))

    def test_cs_07_real_manual_hold_keeps_idle_and_stops_for_pause(self):
        self.page.emulate_media(reduced_motion='no-preference');self.start();self.page.locator('[data-cinema=next]').click()
        self.page.wait_for_timeout(6500)
        sh=self.page.locator('.cinema-shot').get_attribute('data-shot');s=self.snapshot()
        a=self.page.locator('[data-rig-actor=doctor] [data-bone=body]').get_attribute('transform')
        self.page.wait_for_timeout(700)
        b=self.page.locator('[data-rig-actor=doctor] [data-bone=body]').get_attribute('transform');self.assertNotEqual(a,b)
        self.assertEqual(sh,self.page.locator('.cinema-shot').get_attribute('data-shot'));self.assertEqual(s,self.snapshot())
        self.page.locator('[data-cinema=pause]').click();a=self.page.locator('[data-rig-scene]').inner_html();self.page.wait_for_timeout(350);self.assertEqual(a,self.page.locator('[data-rig-scene]').inner_html())

    def test_cs_08_yaw_moves_skull_and_features_stay_inside_face_width(self):
        self.mount_rig_fixture();results=[]
        for actor,clip_kind,lens in [('doctor','npc','doubt'),('mary','npc','madness'),('servant','npc','madness'),('rochester','npc','madness')]:
            self.page.evaluate('s=>window.__visual.mount(s)',{'speaker':actor,'kind':clip_kind,'onStage':[actor],'lenses':{actor:lens}})
            r=self.page.evaluate('window.__visual.scan()');self.assertLessEqual(r['maxSpill'],.7,(actor,r));self.assertGreater(r['skullMoves'],0);results.append({'actor':actor,**r})
        print('C3_RENDERED',json.dumps(results));self.page.evaluate('window.__visual.paint(1900,1900)')
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'visual-yaw.png'))

    def test_cs_09_all_caption_layers_are_outside_heads_even_with_large_mobile_type(self):
        self.mount_rig_fixture();worst=0
        for w in [320,360,390,480,600,601,760,1440]:
            self.page.set_viewport_size({'width':w,'height':1000})
            for font in [16,32]:
                self.page.evaluate('v=>document.documentElement.style.fontSize=v+"px"',font)
                for kind in ['npc','counter','lens','discovery','narrative']:
                    self.page.evaluate('s=>window.__visual.mount(s)',{'kind':kind,'speaker':'doctor' if kind=='lens' else 'rochester','from':'madness','to':'doubt','lenses':{'doctor':'doubt'}})
                    for t in [0,1200,2400,4800]:
                        self.page.evaluate('t=>window.__visual.paint(t)',t)
                        heads=rects(self.page,'[data-bone=head]');text=rects(self.page,'.cinema-caption,.cinema-reaction,.cinema-counter-cue')
                        areas=[overlap(a,b) for a in heads for b in text];worst=max(worst,*areas);self.assertEqual(max(areas),0,(w,font,kind,t))
                    self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),w)
        self.page.evaluate('document.documentElement.style.fontSize=""');print('C5_CAPTION_MAX_OVERLAP',worst)

def load_tests(loader,tests,pattern):
    return unittest.TestSuite(VisualReview(n) for n in loader.getTestCaseNames(VisualReview) if n.startswith('test_cs_'))
if __name__=='__main__':unittest.main(verbosity=2)
