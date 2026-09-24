"""Product alignment: real navigation/API, no live model calls."""
import json
import sqlite3
import unittest
from pathlib import Path
import smoke
from playback_review import PlaybackReview
from playwright.sync_api import expect

class StoryAlignment(PlaybackReview):
    def test_design_01_one_home_one_click_to_story(self):
        self.load(enter=False)
        expect(self.page.locator('.title-screen')).to_be_visible()
        expect(self.page.locator('#start-form')).to_have_count(1)
        expect(self.page.locator('.welcome,.welcome-copy,.entry-navigation')).to_have_count(0)
        expect(self.page.locator('.game-promise')).to_contain_text('4 天 3 晚')
        expect(self.page.locator('#dossier-button')).to_contain_text('可选')
        self.page.locator('#enter-button').press('Enter')
        expect(self.page.locator('#cinema-frame')).to_be_focused()
        self.assertEqual(self.snapshot()['revision'],0)
        expect(self.page.locator('#dossier-title,#start-form')).to_have_count(0)

    def test_design_02_optional_dossier_never_creates_progress(self):
        self.page.locator('#dossier-button').click()
        expect(self.page.locator('#prologue-tab-bertha')).to_be_focused()
        self.page.locator('#prologue-tab-bertha').press('ArrowRight')
        expect(self.page.locator('#character-title')).to_contain_text('Rochester')
        expect(self.page.locator('#consultation-button')).to_contain_text('进入第一天白昼会诊')
        if smoke.BRIDGE: self.assertEqual(self.api('/api/session')['status'],401)
        else: self.assertEqual(self.page.evaluate("fetch('/api/session').then(r=>r.status)"),401)
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_visible()
        self.assertEqual(self.snapshot()['revision'],0)

    def test_design_03_four_days_three_nights_and_fourth_day_ending(self):
        self.start(); self.finish(); moments=[[1,'day']]
        for _ in range(6):
            self.step_action('[data-action=advance]'); s=self.snapshot(); moments.append([s['day'],s['phase']])
        self.assertEqual(moments,[[1,'day'],[1,'night'],[2,'day'],[2,'night'],[3,'day'],[3,'night'],[4,'day']])
        expect(self.page.locator('[data-action=advance]')).to_have_count(0)
        expect(self.page.locator('.cinema-toolbar')).to_contain_text('第四天')
        self.page.locator('[data-action=adjudicate]').click()
        expect(self.page.locator('.cinema-caption')).to_contain_text('第四天')
        self.finish(); expect(self.page.locator('.ending-paper')).to_contain_text('第四天')
        self.assertEqual(self.snapshot()['phase'],'day')

    def test_design_04_third_night_correspondence_and_doctor_are_reachable(self):
        self.start(); self.finish()
        for _ in range(5): self.step_action('[data-action=advance]')
        self.room('garden'); self.step_action('[data-action=investigate][data-id=private-letter]')
        s=self.snapshot(); self.assertEqual(s['day'],3)
        self.assertTrue(s['npcs']['doctor']['available'])
        ev=next(e for e in s['evidence'] if e['id']=='connection')
        self.assertEqual(ev['status'],'fragment'); self.assertTrue(ev['canAskTestimony'])
        self.assertIsNone(ev['testimony'])
        self.step_action('[data-action=advance]'); self.assertEqual(self.snapshot()['day'],4)

    def test_design_05_citations_appear_only_when_there_is_an_actual_source(self):
        self.start(); expect(self.page.locator('[data-cinema-reference]')).to_be_hidden()
        expect(self.page.locator('#cinema-quote-help')).to_be_hidden()
        self.finish(); self.page.locator('[data-cinema-drawer=people]').click()
        self.page.locator('[data-action=person][data-id=rochester]').click()
        self.page.locator('#speech').fill('请记下我的原话，不要替我改写。')
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        self.page.locator('[data-cinema=next]').click()
        expect(self.page.locator('[data-cinema-reference]')).to_be_visible()
        expect(self.page.locator('[data-cinema-reference]')).to_have_text('查看被引用的原话')
        expect(self.page.locator('#cinema-quote-help')).to_contain_text('这不是选择证据')
        self.page.locator('[data-cinema-reference]').click()
        link=self.page.locator('#cinema-quotes [data-quote]').first
        expect(link).to_be_focused(); qid=link.get_attribute('data-quote'); link.press('Enter')
        expect(self.page.locator('#m-'+qid)).to_be_focused()
        self.page.keyboard.press('Escape'); expect(link).to_be_focused()

    def test_design_06_auxiliary_reading_keeps_the_same_save_and_draft(self):
        self.start(); self.finish()
        self.page.locator('#speech').fill('同一个故事，不要丢掉我的草稿。')
        before=self.snapshot()
        expect(self.page.locator('[data-action=presentation]')).to_be_hidden()
        self.page.locator('#playback-settings-toggle').press('Enter')
        expect(self.page.locator('[data-action=presentation]')).to_have_text('连续文字（辅助阅读）')
        self.switch_presentation()
        expect(self.page.locator('#transcript')).to_be_visible()
        expect(self.page.locator('#speech')).to_have_value('同一个故事，不要丢掉我的草稿。')
        self.assertEqual(self.snapshot(),before)
        self.switch_presentation(); self.finish(); self.assertEqual(self.snapshot(),before)

    def test_design_07_background_is_still_while_character_gestures_are_independent(self):
        self.page.emulate_media(reduced_motion='no-preference'); self.start()
        camera=self.page.locator('.cinema-camera')
        first=camera.evaluate('e=>getComputedStyle(e).transform')
        self.page.wait_for_timeout(800)
        self.assertEqual(camera.evaluate('e=>getComputedStyle(e).transform'),first)
        self.assertEqual(camera.evaluate('e=>e.getAnimations().length'),0)
        for _ in range(24):
            if self.page.locator('[data-rig-actor=doctor][data-clip=write]').count(): break
            self.page.locator('[data-cinema=next]').click()
        arm=self.page.locator('[data-rig-actor=doctor] [data-bone=lowerR]')
        expect(arm).to_be_visible()
        first=arm.get_attribute('transform')
        # The authored clip anticipates for 650 ms before bending the elbow.
        # Poll for actual joint motion, rather than sampling two resting frames
        # 500 ms apart. A static cutout still fails this bounded assertion.
        expect(arm).not_to_have_attribute('transform',first,timeout=3000)
        self.page.locator('[data-cinema=pause]').click()
        frozen=arm.get_attribute('transform'); self.page.wait_for_timeout(350)
        self.assertEqual(frozen,arm.get_attribute('transform'))
        self.assertEqual(self.page.locator('#cinema').evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length"),0)
        self.assertEqual(self.snapshot()['revision'],0)

    def test_design_08_home_and_settings_reflow_on_narrow_screens(self):
        for width in [1440,390,320]:
            self.page.set_viewport_size({'width':width,'height':900})
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'story-home-320px.png'),full_page=True)
        self.start(); self.page.locator('#playback-settings-toggle').click()
        expect(self.page.locator('[data-action=presentation]')).to_be_visible()
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),320)
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'story-settings-320px.png'),full_page=True)

    @unittest.skipIf(smoke.BRIDGE,'Legacy cookie and page reload require a real origin')
    def test_design_09_legacy_save_is_explicit_and_restart_uses_the_new_calendar(self):
        self.start(); self.finish(); old=self.snapshot()
        with sqlite3.connect(str(Path(self.temp.name)/'save.sqlite')) as db:
            row=db.execute("SELECT token,state FROM sessions WHERE json_extract(state,'$.id')=?",(old['id'],)).fetchone()
            raw=json.loads(row[1]); raw.pop('timeline'); raw['day']=5; raw['phase']='day'; raw['location']='parlor'
            db.execute('UPDATE sessions SET state=? WHERE token=?',(json.dumps(raw,ensure_ascii=False),row[0]))
        self.load(); self.start(); self.finish()
        expect(self.page.locator('.notice-banner')).to_contain_text('旧版五天存档')
        self.assertEqual(self.snapshot()['day'],5)
        self.page.locator('[data-action=restart]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        new=self.snapshot(); self.assertEqual(new['timeline'],'four-day-three-night'); self.assertEqual(new['finalDay'],4)
        self.assertEqual(new['id'],old['id'])

def load_tests(loader, tests, pattern):
    return unittest.TestSuite(StoryAlignment(name) for name in loader.getTestCaseNames(StoryAlignment) if name.startswith('test_design_'))
if __name__=='__main__': unittest.main(verbosity=2)
