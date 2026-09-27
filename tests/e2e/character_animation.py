"""Actual articulated SVG joints in the game, real API/save, no paid model.
Normal and Offline-Bridge deliberately run the same eleven gameplay scenarios.
"""
import json
import unittest
import urllib.request
import urllib.error
import smoke
from animation import AnimationSmoke
from playwright.sync_api import expect

class CharacterAnimation(AnimationSmoke):
    def doctor_shot(self):
        self.page.emulate_media(reduced_motion='no-preference'); self.start()
        for _ in range(24):
            if self.page.locator('[data-rig-actor=doctor][data-clip=write]').count(): return
            self.page.locator('[data-cinema=next]').click()
        self.fail('No committed doctor shot reached')
    def transforms(self):
        return self.page.locator('[data-rig-scene]').evaluate("e=>Array.from(e.querySelectorAll('[data-bone],[data-face],[data-pov-page],[data-pov-lift]')).map(n=>[n.getAttribute('transform'),n.getAttribute('d')])")
    def test_character_01_full_body_hierarchy_is_in_the_real_player(self):
        self.doctor_shot()
        rig=self.page.locator('[data-rig-actor=doctor]')
        expect(rig).to_be_visible()
        self.assertEqual(rig.locator('[data-bone]').count(),17)
        self.assertTrue(rig.locator('[data-bone=lowerR]').evaluate("e=>e.closest('[data-bone=upperR]')!==null"))
        self.assertTrue(rig.locator('[data-hand-prop=R]').evaluate("e=>e.closest('[data-bone=handR]')!==null"))
        self.assertGreater(rig.locator('[data-hand-prop=R] path').count(),0)
        self.assertEqual(self.page.locator('.cinema-ensemble,.cinema-mask,.cinema-actor,.cinema-writing').count(),0)
        self.assertEqual(self.snapshot()['revision'],0)
    def test_character_02_limbs_and_face_move_without_whole_background_zoom(self):
        self.doctor_shot(); camera=self.page.locator('.cinema-camera')
        background=camera.evaluate('e=>getComputedStyle(e).transform')
        self.page.wait_for_timeout(300); before=self.transforms(); self.page.wait_for_timeout(650)
        self.assertNotEqual(before,self.transforms())
        self.assertEqual(camera.evaluate('e=>getComputedStyle(e).transform'),background)
        self.assertEqual(camera.evaluate('e=>e.getAnimations().length'),0)
        self.assertEqual(self.snapshot()['revision'],0)
    def test_character_03_pause_freezes_every_joint_and_resume_continues(self):
        self.doctor_shot(); self.page.wait_for_timeout(1300)
        self.page.locator('[data-cinema=pause]').click(); before=self.transforms()
        self.page.wait_for_timeout(500); self.assertEqual(before,self.transforms())
        self.page.locator('[data-cinema=pause]').click(); self.page.wait_for_timeout(300)
        self.assertNotEqual(before,self.transforms())
    def test_character_04_reduced_motion_keeps_a_static_articulated_key_pose(self):
        self.doctor_shot(); self.page.locator('[data-cinema=reduce]').click()
        before=self.transforms(); self.page.wait_for_timeout(550); self.assertEqual(before,self.transforms())
        expect(self.page.locator('[data-rig-actor=doctor]')).to_be_visible()
        self.assertEqual(self.page.locator('#cinema-line').inner_text(),self.page.locator('#cinema-accessible').inner_text())
        expect(self.page.locator('[data-cinema=auto]')).to_be_disabled()
    def test_character_05_day2_diary_has_paired_hands_and_an_independent_page(self):
        self.start(); self.finish()
        for _ in range(3): self.step_action('[data-action=advance]')
        self.page.emulate_media(reduced_motion='no-preference')
        self.page.locator('[data-action=investigate][data-id=mother-journal]').click()
        expect(self.page.locator('[data-pov=read]')).to_be_visible()
        self.assertEqual(self.page.locator('[data-pov-wrist]').count(),2)
        self.assertEqual(self.page.locator('[data-rig-actor=bertha]').count(),0)
        self.page.wait_for_timeout(1350)
        page=self.page.locator('[data-pov-page]'); first=page.get_attribute('transform')
        self.page.wait_for_timeout(550); self.assertNotEqual(first,page.get_attribute('transform'))
        self.finish(); self.step_action('[data-scene-action=servant]')
        s=self.snapshot(); self.assertEqual((s['day'],s['phase'],s['location']),(2,'night','corridor'))
        self.assertIsNone(next(e for e in s['evidence'] if e['id']=='heredity')['testimony'])
    def test_character_06_waiting_for_real_response_never_preplays_a_result(self):
        self.start(); self.finish(); initial=self.snapshot()
        self.page.evaluate("""()=>{ const f=window.fetch; window.fetch=(url,opts)=> String(url).endsWith('/api/action') ? new Promise(resolve=>setTimeout(()=>resolve(f(url,opts)),650)) : f(url,opts); }""")
        self.page.locator('#speech').fill('请等我把话说完。'); self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('#cinema[data-state=waiting]')).to_be_visible()
        before=self.transforms(); self.page.wait_for_timeout(250); self.assertEqual(before,self.transforms())
        expect(self.page.locator('[data-cinema=auto]')).to_be_disabled()
        expect(self.page.locator('#cinema[data-state=waiting]')).to_have_count(0)
        self.finish(); self.assertEqual(self.snapshot()['revision'],initial['revision']+1)
    def test_character_07_one_clock_and_finite_manual_performance(self):
        self.page.evaluate("""()=>{const r=window.requestAnimationFrame.bind(window),c=window.cancelAnimationFrame.bind(window);const ids=new Set();window.__rigPeak=0;window.__rigPending=()=>ids.size;window.requestAnimationFrame=f=>{let id=r(t=>{ids.delete(id);f(t)});ids.add(id);window.__rigPeak=Math.max(window.__rigPeak,ids.size);return id};window.cancelAnimationFrame=id=>{ids.delete(id);c(id)};}""")
        self.doctor_shot(); self.page.locator('[data-cinema=next]').click() # reveal, not skip
        self.page.wait_for_timeout(5200)
        self.assertEqual(self.page.locator('[data-rig-scene]').get_attribute('data-motion-time'),self.page.locator('[data-rig-scene]').get_attribute('data-duration'))
        self.assertLessEqual(self.page.evaluate('window.__rigPeak'),1)
        self.assertEqual(self.page.evaluate('window.__rigPending()'),1)
        snapshot=self.snapshot();shot=self.page.locator('.cinema-shot').get_attribute('data-shot')
        before=self.transforms();self.page.wait_for_timeout(300);self.assertNotEqual(before,self.transforms())
        self.assertEqual(shot,self.page.locator('.cinema-shot').get_attribute('data-shot'))
        self.assertEqual(snapshot,self.snapshot())
        self.page.locator('[data-cinema=pause]').click()
        self.assertEqual(self.page.evaluate('window.__rigPending()'),0)
        before=self.transforms();self.page.wait_for_timeout(300);self.assertEqual(before,self.transforms())
        self.finish();self.assertEqual(self.page.evaluate('window.__rigPending()'),0)
    def test_character_08_drawer_suspends_bones_and_restores_without_reentering(self):
        self.doctor_shot(); self.page.wait_for_timeout(1450)
        self.page.locator('[data-cinema-drawer=people]').click(); before=self.transforms()
        self.page.wait_for_timeout(350); self.assertEqual(before,self.transforms())
        self.page.keyboard.press('Escape'); self.page.wait_for_timeout(300)
        self.assertNotEqual(before,self.transforms())
        self.assertGreater(float(self.page.locator('[data-rig-scene]').get_attribute('data-motion-time')),1400)
    def test_character_09_stage_and_controls_fit_all_supported_widths(self):
        self.start()
        for width in [1440,390,320]:
            self.page.set_viewport_size({'width':width,'height':950})
            expect(self.page.locator('[data-rig-scene]')).to_be_visible()
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
            self.assertGreaterEqual(self.page.locator('[data-cinema=next]').bounding_box()['height'],44)
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'character-game-320px.png'),full_page=True)
    def test_character_10_only_local_whitelisted_modules_and_cache_validators(self):
        self.start()
        self.assertEqual(self.page.locator('[data-rig-scene] image, [data-rig-scene] script, [data-rig-scene] foreignObject').count(),0)
        for path in ['/character-motion.mjs','/character-stage.mjs']:
            with urllib.request.urlopen(self.base+path) as response:
                data=response.read(); tag=response.headers['ETag']; self.assertIn('javascript',response.headers['Content-Type']); self.assertGreater(len(data),100)
            request=urllib.request.Request(self.base+path,headers={'If-None-Match':tag})
            with self.assertRaises(urllib.error.HTTPError) as result: urllib.request.urlopen(request)
            self.assertEqual(result.exception.code,304); result.exception.close()
        self.assertEqual(self.snapshot()['revision'],0)

    def test_character_11_mobile_faces_are_legible_and_blocking_is_continuous(self):
        self.doctor_shot()
        self.page.locator('[data-cinema=pause]').click()
        samples={}
        for width in [320,390,759,760,761]:
            self.page.set_viewport_size({'width':width,'height':950})
            self.page.wait_for_timeout(120)
            rig=self.page.locator('[data-rig-actor=doctor]')
            eye=rig.locator('[data-face=eyeL]').bounding_box()
            pupil=rig.locator('[data-face=pupilL]').bounding_box()
            box=rig.bounding_box()
            stage=self.page.locator('.cinema-stage').bounding_box()
            samples[width]={
                'eye':eye['width'],'pupil':pupil['width'],
                'center':box['x']+box['width']/2,'stageH':stage['height'],
            }
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
        self.assertGreaterEqual(samples[320]['eye'],9.5,samples)
        self.assertGreaterEqual(samples[390]['eye'],10.0,samples)
        self.assertGreaterEqual(samples[320]['pupil'],3.0,samples)
        self.assertEqual(self.page.locator('[data-rig-actor=doctor] [data-face=mouth]').get_attribute('vector-effect'),'non-scaling-stroke')
        self.assertLess(abs(samples[759]['center']-samples[761]['center']),3.0,samples)
        self.assertLess(abs(samples[759]['stageH']-samples[761]['stageH']),3.0,samples)

def load_tests(loader,tests,pattern):
    return unittest.TestSuite(CharacterAnimation(name) for name in loader.getTestCaseNames(CharacterAnimation) if name.startswith('test_character_'))
if __name__=='__main__': unittest.main(verbosity=2)
