"""Authored Day1 room against real local HTTP state, no paid model."""
import unittest
import smoke
from animation import AnimationSmoke
from playwright.sync_api import expect

class Day1Study(AnimationSmoke):
    def study(self):
        self.start();self.finish();self.step_action('[data-action=advance]');self.step_action('[data-study=enter]')
        expect(self.page.locator('#study-room')).to_be_visible()
    def inspect(self,spot):
        self.page.locator(f'[data-study=inspect][data-spot={spot}]').click()
        expect(self.page.locator('#study-document')).to_be_visible()
    def collect(self,spot):
        self.inspect(spot);self.step_action('[data-study=collect]')
    def test_study_01_five_hotspots_and_real_art_observations_are_not_actions(self):
        self.study();self.assertEqual(self.page.locator('[data-study=inspect]').count(),5)
        self.assertEqual(self.page.locator('.study-room-art').evaluate('e=>[e.naturalWidth,e.naturalHeight]'),[1536,923])
        expect(self.page.locator('#study-room')).to_be_focused();before=self.snapshot()
        for spot in ['shelves','cabinet','window']:
            self.page.locator(f'[data-spot={spot}]').click();self.assertEqual(self.page.locator('#study-document').count(),0)
        expect(self.page.locator('.study-observation')).to_contain_text('马厩');self.assertEqual(self.snapshot(),before)
    def test_study_02_notebook_never_reveals_uncollected_documents(self):
        self.study();self.page.locator('[data-study=notebook]').click()
        expect(self.page.locator('.journal-content')).not_to_contain_text('叁万');expect(self.page.locator('.journal-content')).not_to_contain_text('你只管去')
        self.page.keyboard.press('Escape');self.collect('shelf');self.page.locator('[data-study=notebook]').click()
        expect(self.page.locator('.journal-content')).to_contain_text('你只管去');expect(self.page.locator('.journal-content')).not_to_contain_text('叁万')
    def test_study_03_preview_put_back_never_collects_and_has_author_red_mark(self):
        self.study();before=self.snapshot();self.inspect('desk')
        expect(self.page.locator('.study-paper')).to_contain_text('叁万英镑');expect(self.page.locator('.study-circled')).to_have_text('嫁妆')
        self.page.keyboard.press('Escape');self.assertEqual(self.snapshot(),before);expect(self.page.locator('[data-spot=desk]')).to_be_focused()
        expect(self.page.locator('[data-study-collected=marriage-copy]')).to_contain_text('尚未收取')
    def test_study_04_tab_navigation_number_shortcut_and_native_modal_focus(self):
        self.study();self.page.locator('#study-room').focus();self.page.keyboard.press('Tab')
        expect(self.page.locator('[data-study=notebook]')).to_be_focused()
        self.page.keyboard.press('Tab');expect(self.page.locator('[data-study=servant]')).to_be_focused()
        self.page.keyboard.press('Tab');expect(self.page.locator('[data-spot=desk]')).to_be_focused()
        self.assertEqual(self.page.locator('#cinema-drawer').count(),0)
        self.page.keyboard.press('2');expect(self.page.locator('#study-document')).to_be_visible()
        for _ in range(9):
            self.page.keyboard.press('Tab');self.assertTrue(self.page.evaluate("!!document.activeElement.closest('#study-document')"))
        self.page.keyboard.press('Escape');expect(self.page.locator('[data-spot=shelf]')).to_be_focused()
    def test_study_05_two_papers_then_servant_no_automatic_testimony_or_speech(self):
        self.study();self.collect('desk');self.collect('shelf');before=self.snapshot()
        self.page.locator('[data-study=notebook]').click();expect(self.page.locator('.journal-content')).to_contain_text('仍待印证')
        self.page.locator('[data-study-document=marriage-copy]').click();expect(self.page.locator('#study-document')).to_be_visible()
        expect(self.page.locator('[data-study=collect]')).to_have_count(0)
        self.page.keyboard.press('Escape');expect(self.page.locator('[data-study-document=marriage-copy]')).to_be_focused()
        self.page.keyboard.press('Escape');self.step_action('[data-study=servant]');after=self.snapshot()
        self.assertEqual((after['day'],after['phase'],after['location']),(1,'night','corridor'));self.assertEqual(after['revision'],before['revision']+1)
        self.assertTrue(all(e['status']=='fragment' and e['testimony'] is None for e in after['evidence']))
        expect(self.page.locator('#speak-form label[for=speech]')).to_contain_text('老仆人');expect(self.page.locator('#speech')).to_have_value('')
        self.assertEqual(self.page.locator('[data-action=unselect]').count(),2)
    def test_study_06_response_loss_retry_collects_once(self):
        self.study();self.inspect('desk');before=self.snapshot()
        self.page.evaluate("""()=>{const f=window.fetch;let once=true;window.fetch=async(u,o)=>{const r=await f(u,o);if(once&&String(u).endsWith('/api/action')){once=false;throw new TypeError('lost response')}return r}}""")
        self.page.locator('[data-study=collect]').click();expect(self.page.locator('[data-action=retry]')).to_be_visible()
        self.page.locator('[data-action=retry]').click();expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible();self.finish()
        s=self.snapshot();self.assertEqual(s['revision'],before['revision']+1);self.assertEqual(len([m for m in s['messages'] if m.get('objectId')=='marriage-copy']),1)
    def test_study_07_stale_preview_conflict_does_not_fake_collection(self):
        self.study();before=self.snapshot();self.inspect('desk')
        self.page.evaluate("""async s=>{await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'UnsignedVerdict'},body:JSON.stringify({requestId:crypto.randomUUID(),expectedRevision:s.revision,action:{type:'move',location:'corridor'}})})}""",before)
        self.page.locator('[data-study=collect]').click();expect(self.page.locator('.error-banner')).to_contain_text('已同步')
        self.assertEqual(self.snapshot()['evidence'],[]);self.assertEqual(self.snapshot()['location'],'corridor')
    @unittest.skipIf(smoke.BRIDGE,'Refresh/cookies are checked on a real browser origin')
    def test_study_08_refresh_retains_document_not_just_checkmark(self):
        self.study();self.collect('desk');s=self.snapshot();self.load()
        self.page.locator('#start-form button[type=submit]').click()
        # Resuming a finished investigation exposes the authored study, with
        # the idle cinema player under its optional replay details, not replayed.
        expect(self.page.locator('#study-room')).to_be_visible()
        expect(self.page.locator('#app')).to_have_attribute('aria-busy','false')
        expect(self.page.locator('#cinema')).to_be_hidden()
        self.assertEqual(self.snapshot(),s)
        expect(self.page.locator('[data-study-collected=marriage-copy]')).to_contain_text('已收进笔记');self.inspect('desk')
        expect(self.page.locator('.study-paper')).to_contain_text('叁万英镑');expect(self.page.locator('[data-study=collect]')).to_have_count(0)
    def test_study_09_reading_fallback_has_same_documents(self):
        self.study();self.collect('shelf');self.page.locator('.study-playback>summary').click();self.switch_presentation()
        self.page.locator('[data-action=tab][data-id=investigate]').click();expect(self.page.locator('#study-room')).to_be_visible();self.inspect('shelf')
        expect(self.page.locator('.study-paper')).to_contain_text('你只管去');self.page.keyboard.press('Escape');self.page.locator('[data-study=notebook]').click()
        expect(self.page.locator('.journal-content')).to_contain_text('你只管去')
    def test_study_10_mobile_scene_type_and_modal_fit(self):
        self.study()
        for width in [1440,760,600,390,320]:
            self.page.set_viewport_size({'width':width,'height':950});self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
            for b in self.page.locator('[data-study=inspect]').all():
                box=b.bounding_box();self.assertGreaterEqual(box['width'],44);self.assertGreaterEqual(box['height'],44)
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'day1-study-320.png'),full_page=True)
        self.inspect('desk');self.assertEqual(self.page.locator('.study-paper').evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'),16)
        expect(self.page.locator('[data-study=collect]')).to_be_visible();self.page.screenshot(path=str(smoke.SCREENSHOTS/'day1-study-document-320.png'),full_page=True)
        self.page.keyboard.press('Escape');self.page.set_viewport_size({'width':1440,'height':1050});self.page.screenshot(path=str(smoke.SCREENSHOTS/'day1-study-1440.png'),full_page=True)
    def test_study_11_daytime_document_gate(self):
        self.start();self.finish();res=self.page.evaluate("fetch('/api/object?id=marriage-copy').then(async r=>({status:r.status,text:await r.text()}))")
        self.assertEqual(res['status'],400);self.assertNotIn('叁万',res['text']);self.assertEqual(self.snapshot()['evidence'],[])
    def test_study_12_leaving_without_papers_is_not_a_dead_end(self):
        self.study();self.step_action('[data-study=servant]');self.assertEqual(self.snapshot()['location'],'corridor');self.assertEqual(self.snapshot()['evidence'],[])

    @unittest.skipIf(smoke.BRIDGE,'Old route bootstrap requires a real origin')
    def test_study_13_old_service_cannot_break_boot_on_new_scene_import(self):
        self.page.route('**/api/health',lambda route:route.fulfill(json={'ok':True,'mode':'preview','requiresAccessCode':False}))
        calls=[]
        self.page.route('**/study.mjs',lambda route:(calls.append('study'),route.fulfill(status=404,body='old allowlist'))[-1])
        self.load()
        expect(self.page.locator('.runtime-version')).to_contain_text('未报告版本')
        expect(self.page.locator('#enter-button')).to_be_disabled()
        self.assertEqual(calls,[])

    def test_study_14_drawer_does_not_duplicate_room_ids_and_notes_return_to_invoker(self):
        self.study();self.page.locator('[data-cinema-drawer=places]').click()
        expect(self.page.locator('#study-room')).to_have_count(1);expect(self.page.locator('#study-title')).to_have_count(1)
        self.page.locator('#cinema-drawer button[data-cinema-close]').last.click()
        expect(self.page.locator('[data-cinema-drawer=places]')).to_be_focused()
        self.page.locator('#study-room').focus();self.page.keyboard.press('n')
        expect(self.page.locator('#cinema-drawer')).to_be_visible();self.page.keyboard.press('Escape')
        expect(self.page.locator('[data-study=notebook]')).to_be_focused()

    @unittest.skipIf(smoke.BRIDGE,'Failed module import uses real-origin routing')
    def test_study_15_missing_scene_module_is_an_actionable_boot_error(self):
        self.page.route('**/study.mjs',lambda route:route.fulfill(status=503,body='unavailable'))
        self.load();expect(self.page.locator('.error-banner')).to_contain_text('书房场景未能加载')
        expect(self.page.locator('#enter-button')).to_be_disabled()

    def test_study_16_long_document_opens_at_title_not_scrolled_to_collect(self):
        self.study();self.page.set_viewport_size({'width':320,'height':844});self.inspect('desk')
        expect(self.page.locator('#study-document-title')).to_be_focused()
        self.assertEqual(self.page.locator('#study-document').evaluate('e=>e.scrollTop'),0)
        expect(self.page.locator('#study-document-title')).to_be_in_viewport()
        expect(self.page.locator('.study-paper h3')).to_be_in_viewport()
        before=self.snapshot();self.page.keyboard.press('Escape');self.assertEqual(self.snapshot(),before)

def load_tests(loader,tests,pattern):
    return unittest.TestSuite(Day1Study(name) for name in loader.getTestCaseNames(Day1Study) if name.startswith('test_study_'))
if __name__=='__main__':unittest.main(verbosity=2)
