"""Playback follow-up against the real local API, not a replacement game DOM."""
import json
import unittest
import smoke
from animation import AnimationSmoke
from playwright.sync_api import expect

class PlaybackReview(AnimationSmoke):
    def auto_on(self):
        self.page.emulate_media(reduced_motion='no-preference')
        button = self.page.locator('[data-cinema=auto]')
        if button.get_attribute('aria-pressed') != 'true': button.click()

    def quoted_turn(self, many=1):
        self.start(); self.finish()
        self.page.locator('[data-cinema-drawer=people]').click()
        self.page.locator('[data-action=person][data-id=rochester]').click()
        for i in range(many):
            self.page.locator('#speech').fill(f'我记得我说过的每一句话，这是第{i+1}条记录。')
            self.page.locator('#speak-form button[type=submit]').click()
            expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
            self.page.locator('[data-cinema=next]').click()
            expect(self.page.locator('#cinema-quotes [data-quote]').first).to_be_visible()
            if i + 1 < many: self.finish()

    def hold_request(self):
        self.page.evaluate("""() => { const original = window.fetch; let once = true;
          const gate = new Promise(resolve => window.__releasePlaybackRequest = resolve);
          window.fetch = async (url, options) => { if (once && String(url).endsWith('/api/action')) { once=false; await gate; } return original(url,options); };
        }""")

    def assert_waiting(self):
        player = self.page.locator('#cinema')
        expect(player).to_have_attribute('aria-busy','true')
        expect(player).to_have_attribute('data-state','waiting')
        expect(player).to_have_attribute('data-playing','false')
        expect(player).to_have_attribute('data-auto','false')
        expect(self.page.locator('#cinema-request-state')).to_be_visible()
        expect(self.page.locator('#cinema-request-state')).to_contain_text('正在等待回应')
        for button in self.page.locator('#cinema button').all():
            expect(button).to_be_disabled(); expect(button).to_have_attribute('tabindex','-1')
        self.assertEqual(self.page.locator('#cinema').evaluate("e => e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length"),0)

    def test_followup_01_scene_replay_stays_manual_for_more_than_five_seconds(self):
        self.start(); self.finish(); self.auto_on(); before = self.snapshot()
        self.page.locator('[data-cinema=replay]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        shot = self.page.locator('[data-shot]').get_attribute('data-shot')
        self.page.wait_for_timeout(5500)
        self.assertEqual(self.page.locator('[data-shot]').get_attribute('data-shot'),shot)
        expect(self.page.locator('[data-cinema=auto]')).to_have_attribute('aria-pressed','true')
        self.page.locator('#cinema-frame').focus(); self.page.keyboard.press('Space')
        self.assertNotEqual(self.page.locator('[data-shot]').get_attribute('data-shot'),shot)
        self.finish(); self.assertEqual(self.snapshot(),before)
        self.page.locator('[data-action=advance]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','true')
        self.assertEqual(self.snapshot()['revision'],before['revision']+1)

    def test_followup_02_ending_replay_is_manual_without_changing_the_ending(self):
        self.start(); self.finish(); self.auto_on()
        for _ in range(8): self.step_action('[data-action=advance]')
        self.page.locator('[data-action=adjudicate]').click()
        expect(self.page.locator('.shot-ending-fire')).to_be_visible(); self.finish()
        before = self.snapshot()
        self.page.locator('[data-action=replay-ending]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        shot = self.page.locator('[data-shot]').get_attribute('data-shot')
        self.page.wait_for_timeout(5500)
        self.assertEqual(self.page.locator('[data-shot]').get_attribute('data-shot'),shot)
        self.assertEqual(self.snapshot(),before)
        self.finish(); self.page.locator('[data-action=show-ending]').click()
        expect(self.page.locator('.ending-paper')).to_be_visible()
        self.assertEqual(self.snapshot(),before)

    def test_followup_03_a_shortcut_works_locally_and_does_not_eat_text_or_ime(self):
        self.start(); self.auto_on(); before = self.snapshot()
        stage = self.page.locator('#cinema-frame'); stage.focus()
        self.page.keyboard.press('a')
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        expect(self.page.locator('[data-cinema=manual]')).to_have_attribute('aria-pressed','true')
        expect(self.page.locator('[data-cinema=auto]')).to_have_attribute('aria-pressed','true')
        for modifier in ['isComposing','repeat','ctrlKey','metaKey','altKey']:
            stage.dispatch_event('keydown', {'key':'a',modifier:True})
            expect(self.page.locator('[data-cinema=manual]')).to_have_attribute('aria-pressed','true')
        self.page.keyboard.press('A')
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','true')
        self.page.locator('[data-action=presentation]').click()
        self.page.locator('#speech').fill('')
        self.page.locator('#speech').press('a'); self.page.keyboard.press('Space'); self.page.keyboard.press('Enter')
        expect(self.page.locator('#speech')).to_have_value('a \n')
        self.assertEqual(self.snapshot(),before)
        self.page.locator('[data-action=presentation]').click(); self.finish(); self.auto_on()
        self.page.locator('#speech').fill(''); self.page.locator('#speech').press('a')
        expect(self.page.locator('#speech')).to_have_value('a')
        expect(self.page.locator('[data-cinema=auto]')).to_have_attribute('aria-pressed','true')

    def test_followup_04_stage_tab_order_has_shortcuts_and_no_disabled_stops(self):
        self.page.emulate_media(reduced_motion='no-preference'); self.start()
        expect(self.page.locator('[data-cinema=auto]')).to_be_enabled()
        self.page.locator('#cinema-frame').focus(); self.page.keyboard.press('Tab')
        expect(self.page.locator('[data-cinema=auto]')).to_be_focused()
        self.page.keyboard.press('Tab')
        expect(self.page.locator('[data-action=presentation]')).to_be_focused()
        expect(self.page.locator('[data-action=presentation]')).to_have_count(1)
        for _ in range(20):
            self.page.keyboard.press('Tab')
            self.assertFalse(self.page.evaluate("document.activeElement.matches(':disabled,[aria-disabled=true]')"))
        for el in self.page.locator('#app :disabled,#app [aria-disabled=true]').all():
            self.assertEqual(el.evaluate('e=>e.tabIndex'),-1)

    def test_followup_05_reading_prose_and_stage_notes_meet_the_documented_floor(self):
        self.quoted_turn(); self.finish(); self.page.locator('[data-action=presentation]').click()
        expect(self.page.locator('#transcript [data-quote]').first).to_be_visible()
        for width in [1440,390,320]:
            self.page.set_viewport_size({'width':width,'height':950})
            for selector, floor in [('#transcript .message>p:not(.stage-direction)',16),('#transcript .narrative-message p',16),('.consultation-line',16),('.consultation-note',14),('#transcript [data-quote]',14),('.topbar button',16)]:
                elements = self.page.locator(selector).all()
                self.assertTrue(elements,selector)
                for el in elements:
                    self.assertGreaterEqual(el.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'),floor,selector)
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
        self.page.set_viewport_size({'width':390,'height':950})
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'playback-review-reading-390px.png'),full_page=True)

    def test_followup_06_animation_chrome_and_preview_fallback_are_readable(self):
        self.quoted_turn()
        expect(self.page.locator('.notice-banner')).to_contain_text('无 AI')
        for width in [1440,390,320]:
            self.page.set_viewport_size({'width':width,'height':950})
            for selector, floor in [('#cinema-line',16),('#cinema-kind',14),('#cinema-direction',14),('#cinema-status',16),('#cinema-keyboard-help',16),('#cinema-quotes a',14),('.topbar button',16),('.notice-banner',16),('.cinema-quick-controls button',16)]:
                for el in self.page.locator(selector).all():
                    self.assertGreaterEqual(el.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'),floor,selector)
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
            self.page.locator('[data-cinema-drawer=people]').click()
            for el in self.page.locator('#cinema-drawer .person-role,#cinema-drawer .person-location,#cinema-drawer .lens-description').all():
                self.assertGreaterEqual(el.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'),14)
            self.page.keyboard.press('Escape')
        self.page.set_viewport_size({'width':390,'height':950})
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'playback-review-animation-390px.png'),full_page=True)
        (smoke.SCREENSHOTS/'playback-review-metrics.json').write_text(json.dumps({'viewport':self.page.viewport_size,'dialogue_css_px':self.page.locator('#cinema-line').evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'),'hint_css_px':self.page.locator('#cinema-keyboard-help').evaluate('e=>parseFloat(getComputedStyle(e).fontSize)')},ensure_ascii=False,indent=2),encoding='utf-8')

    def test_followup_07_pending_dialogue_is_explicitly_waiting_not_playing(self):
        self.start(); self.finish(); self.auto_on(); before = self.snapshot(); self.hold_request()
        self.page.locator('#speech').fill('请等服务端确认后再演出。')
        self.page.locator('#speech').press('Control+Enter')
        self.assert_waiting(); self.assertEqual(self.snapshot(),before)
        expect(self.page.locator('[data-cinema=auto]')).to_have_attribute('aria-pressed','true')
        self.page.evaluate('window.__releasePlaybackRequest()')
        expect(self.page.locator('#cinema')).to_have_attribute('aria-busy','false')
        expect(self.page.locator('#cinema')).to_have_attribute('data-playing','true')
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','true')
        expect(self.page.locator('#cinema-frame')).to_be_focused()
        self.assertEqual(self.snapshot()['revision'],before['revision']+1)

    def test_followup_08_pending_restart_does_not_claim_the_old_segment_is_playing(self):
        self.start(); self.auto_on(); before = self.snapshot(); self.hold_request()
        self.page.locator('[data-action=restart]').click(); self.assert_waiting()
        self.assertEqual(self.snapshot(),before)
        self.page.evaluate('window.__releasePlaybackRequest()')
        expect(self.page.locator('#cinema')).to_have_attribute('aria-busy','false')
        expect(self.page.locator('#cinema-frame')).to_be_focused()
        fresh = self.snapshot(); self.assertEqual(fresh['id'],before['id'])
        self.assertNotEqual(fresh['messages'][0]['id'],before['messages'][0]['id'])

    def test_followup_09_source_reference_takes_three_tabs_even_with_long_history(self):
        self.quoted_turn(many=9); self.auto_on(); before = self.snapshot()
        self.page.locator('#cinema-frame').focus()
        self.page.keyboard.press('Tab'); expect(self.page.locator('[data-cinema=auto]')).to_be_focused()
        self.page.keyboard.press('Tab'); expect(self.page.locator('[data-action=presentation]')).to_be_focused()
        self.page.keyboard.press('Tab'); expect(self.page.locator('[data-cinema-reference]')).to_be_focused()
        self.page.keyboard.press('Enter')
        origin = self.page.locator('#cinema-quotes [data-quote]').first
        expect(origin).to_be_focused(); expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        quote_id = origin.get_attribute('data-quote'); shot = self.page.locator('[data-shot]').get_attribute('data-shot')
        self.page.wait_for_timeout(2100)
        self.assertEqual(self.page.locator('[data-shot]').get_attribute('data-shot'),shot)
        self.page.keyboard.press('Enter')
        expect(self.page.locator('#cinema-drawer')).to_be_visible()
        expect(self.page.locator('#m-'+quote_id)).to_be_focused()
        self.assertGreaterEqual(self.page.locator('#transcript [data-quote]').count(),9)
        self.page.keyboard.press('Escape'); expect(origin).to_be_focused()
        self.assertEqual(self.snapshot(),before)
        self.page.locator('[data-action=presentation]').click()
        anchor = self.page.locator('#transcript [data-quote]').first
        quote_id = anchor.get_attribute('data-quote'); anchor.press('Enter')
        expect(self.page.locator('#m-'+quote_id)).to_be_focused()
        expect(self.page.locator('#cinema-frame')).to_have_count(0)
        self.assertEqual(self.snapshot(),before)

    def test_followup_10_missing_reference_focus_never_falls_back_to_the_stage(self):
        self.quoted_turn(); before = self.snapshot()
        for reading in [False,True]:
            if reading: self.page.locator('[data-action=presentation]').click()
            scope = '#transcript' if reading else '#cinema-quotes'
            self.page.locator(scope+' [data-quote]').first.evaluate("""a=>{
              a.focus(); a.dataset.quote='no-longer-current';
              const b=document.createElement('button'); b.dataset.action='dismiss-error'; document.querySelector('#app').append(b);
              b.dispatchEvent(new MouseEvent('click',{bubbles:true}));
            }""")
            expect(self.page.locator('#transcript' if reading else '[data-cinema-reference]')).to_be_focused()
            self.assertFalse(self.page.evaluate("document.activeElement===document.body || document.activeElement.id==='cinema-frame'"))
            self.assertEqual(self.snapshot(),before)

    @unittest.skipIf(smoke.BRIDGE,'Replay marker restoration requires real-origin session storage')
    def test_followup_11_refresh_preserves_manual_replay_without_clearing_auto_preference(self):
        self.start(); self.finish(); self.auto_on(); before = self.snapshot()
        self.page.locator('[data-cinema=replay]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        self.load(); self.start()
        expect(self.page.locator('[data-cinema=auto]')).to_have_attribute('aria-pressed','true')
        expect(self.page.locator('[data-cinema=manual]')).to_have_attribute('aria-pressed','true')
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        self.assertEqual(self.snapshot(),before)
        self.page.locator('[data-action=open-prologue]').click()
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','false')
        self.finish(); self.page.locator('[data-action=advance]').click()
        expect(self.page.locator('#cinema')).to_have_attribute('data-auto','true')

    def test_followup_12_reading_mode_text_doubles_and_reflows_on_a_narrow_screen(self):
        self.quoted_turn(); self.finish(); self.page.locator('[data-action=presentation]').click()
        self.page.set_viewport_size({'width':320,'height':950})
        self.page.evaluate("document.documentElement.style.fontSize='200%'")
        self.assertGreaterEqual(self.page.locator('#transcript .message>p:not(.stage-direction)').first.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'),32)
        self.assertGreaterEqual(self.page.locator('#transcript [data-quote]').first.evaluate('e=>parseFloat(getComputedStyle(e).fontSize)'),28)
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),320)

if __name__ == '__main__':
    names=sorted(n for n in PlaybackReview.__dict__ if n.startswith('test_followup_'))
    result=unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(PlaybackReview(n) for n in names))
    raise SystemExit(0 if result.wasSuccessful() else 1)
