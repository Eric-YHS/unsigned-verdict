"""Default animated UI against the real local API. Reuse resource-safe fixtures,
not gameplay mocks. Legacy reading tests run separately in smoke.py."""
from __future__ import annotations
import json
import unittest
import smoke
from playwright.sync_api import expect

class AnimationSmoke(smoke.BrowserSmoke):
    def start(self):
        self.page.locator('#start-form button[type=submit]').click()
        expect(self.page.locator('#cinema')).to_be_visible()
    def snapshot(self):
        if smoke.BRIDGE:
            result = self.api('/api/session')
            self.assertEqual(result['status'], 200)
            return json.loads(result['body'])
        return self.page.evaluate("fetch('/api/session').then(r => r.json())")
    def finish(self):
        button = self.page.locator('[data-cinema=skip]')
        if button.count() and button.is_enabled(): button.click()
        expect(self.page.locator('.cinema[data-playing=true]')).to_have_count(0)
    def step_action(self, selector):
        self.page.locator(selector).click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        self.finish()
    def room(self, location):
        self.page.locator('[data-cinema-drawer=places]').click()
        self.page.locator(f'[data-action=move][data-id={location}]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        self.finish()
    def test_animation_01_default_sequential_playback_is_not_gameplay(self):
        self.start(); before = self.snapshot(); first = self.page.locator('[data-shot]').get_attribute('data-shot')
        expect(self.page.locator('#speech')).to_have_count(0)
        self.page.locator('[data-cinema-drawer=places]').click()
        expect(self.page.locator('[data-action=advance]')).to_be_disabled()
        self.page.locator('[data-cinema-close]').click()
        self.page.locator('#cinema-frame').focus(); self.page.keyboard.press('Space')
        self.assertNotEqual(first, self.page.locator('[data-shot]').get_attribute('data-shot'))
        self.finish(); expect(self.page.locator('#speech')).to_be_enabled()
        self.assertEqual(self.snapshot(), before)
        self.page.locator('[data-cinema=replay]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        self.finish(); self.assertEqual(self.snapshot(), before)
    def test_animation_02_pause_reduce_and_actual_character_motion(self):
        self.page.emulate_media(reduced_motion='no-preference')
        self.start()
        self.page.wait_for_timeout(250)
        self.assertGreater(self.page.locator('#cinema').evaluate("e => e.getAnimations({subtree:true}).filter(a => a.playState === 'running').length"), 0)
        self.page.locator('[data-cinema=pause]').click()
        before = self.page.locator('#cinema-line').inner_text(); self.page.wait_for_timeout(220)
        self.assertEqual(self.page.locator('#cinema-line').inner_text(), before)
        self.assertEqual(self.page.locator('#cinema').evaluate("e => e.getAnimations({subtree:true}).filter(a => a.playState === 'running').length"), 0)
        self.page.locator('[data-cinema=reduce]').click()
        expect(self.page.locator('#cinema')).to_have_class('cinema is-paused is-reduced')
        self.assertEqual(self.page.locator('#cinema-line').inner_text(), self.page.locator('#cinema-accessible').inner_text())
        self.assertEqual(self.page.locator('#cinema').evaluate("e => e.getAnimations({subtree:true}).filter(a => a.playState === 'running').length"), 0)
        expect(self.page.locator('[data-cinema=auto]')).to_be_disabled()
    @unittest.skipIf(smoke.BRIDGE, 'Real-origin sessionStorage and page navigation')
    def test_animation_03_refresh_and_dossiers_restore_the_same_shot(self):
        self.page.emulate_media(reduced_motion='no-preference'); self.start()
        self.page.wait_for_timeout(170); self.page.locator('[data-cinema=pause]').click()
        shot = self.page.locator('[data-shot]').get_attribute('data-shot'); text = self.page.locator('#cinema-line').inner_text(); state = self.snapshot()
        self.load(); self.start()
        self.assertEqual(self.page.locator('[data-shot]').get_attribute('data-shot'), shot)
        self.assertEqual(self.page.locator('#cinema-line').inner_text(), text)
        self.page.locator('[data-action=open-prologue]').click(); self.page.locator('#prologue-tab-doctor').click()
        self.page.locator('#consultation-button').click()
        self.assertEqual(self.page.locator('[data-shot]').get_attribute('data-shot'), shot)
        self.assertEqual(self.snapshot(), state)
    def test_animation_04_day2_diary_to_servant_is_a_real_playable_route(self):
        self.start(); self.finish(); self.step_action('[data-action=advance]')
        self.room('study'); self.step_action('[data-action=investigate][data-id=father-letter]')
        self.step_action('[data-action=investigate][data-id=marriage-copy]')
        self.step_action('[data-action=advance]')
        expect(self.page.locator('.cinema-caption h1')).to_have_text('第二次会诊')
        self.assertTrue(any('你今天觉得自己怎样' in m['text'] for m in self.snapshot()['messages']))
        self.step_action('[data-action=investigate][data-id=medical-notes]')
        self.step_action('[data-action=advance]')
        expect(self.page.locator('[data-location=attic]')).to_be_visible()
        self.page.locator('[data-action=investigate][data-id=mother-journal]').click()
        expect(self.page.locator('.cinema-evidence-prop')).to_be_visible()
        self.finish()
        self.step_action('[data-scene-action=servant]')
        expect(self.page.locator('#speak-form label[for=speech]')).to_contain_text('老仆人')
        self.page.locator('#speech').fill('你见过我母亲写日记时的处境吗？')
        self.step_action('#speak-form button[type=submit]')
        state = self.snapshot(); self.assertEqual((state['day'], state['phase'], state['location']), (2, 'night', 'corridor'))
        heredity = next(e for e in state['evidence'] if e['id'] == 'heredity')
        self.assertIsNone(heredity['testimony']); self.assertEqual(heredity['status'], 'fragment')
        expect(self.page.locator('.notice-banner')).to_contain_text('无 AI 预览')
        self.page.screenshot(path=str(smoke.SCREENSHOTS / 'animation-day2-servant.png'), full_page=True)
    def test_animation_05_network_error_is_chinese_and_draft_retries_once(self):
        self.start(); self.finish(); before = self.snapshot()
        self.page.evaluate("""() => { const original = window.fetch; let once = true;
          window.fetch = (url, options) => { if (once && String(url).endsWith('/api/action')) { once = false; return Promise.reject(new TypeError('Failed to fetch')); } return original(url, options); };
        }""")
        self.page.locator('#speech').fill('保留我的话，不要提前演出一个不存在的回应。')
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('.error-banner')).to_contain_text('暂时无法连接游戏服务')
        expect(self.page.locator('#speech')).to_have_value('保留我的话，不要提前演出一个不存在的回应。')
        self.assertEqual(self.snapshot()['revision'], before['revision'])
        self.step_action('[data-action=retry]')
        self.assertEqual(self.snapshot()['revision'], before['revision'] + 1)
        self.assertEqual(sum(m['kind'] == 'player' for m in self.snapshot()['messages']), 1)
    @unittest.skipUnless(smoke.BRIDGE, 'Bridge injects a dropped response after an actual committed write')
    def test_animation_06_dropped_response_reuses_envelope_and_preserves_new_draft(self):
        self.start(); self.finish(); before = self.snapshot(); self.api.fail_after_commit = True
        self.page.locator('#speech').fill('第一句话已发送。'); self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('[data-action=retry]')).to_be_visible()
        self.page.locator('#speech').fill('第二句话尚未发送。')
        self.step_action('[data-action=retry]')
        expect(self.page.locator('#speech')).to_have_value('第二句话尚未发送。')
        self.assertEqual(self.snapshot()['revision'], before['revision'] + 1)
        self.assertEqual(sum(m['kind'] == 'player' for m in self.snapshot()['messages']), 1)
    def test_animation_07_real_quotes_open_the_journal_without_script_injection(self):
        self.start(); self.finish(); self.page.locator('[data-cinema-drawer=people]').click()
        self.page.locator('[data-action=person][data-id=rochester]').click()
        text = '<img src=x onerror="window.__xss=true">我自己的版本。'
        self.page.locator('#speech').fill(text); self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        self.page.locator('[data-cinema=next]').click()
        expect(self.page.locator('#cinema-quotes blockquote')).to_contain_text(text)
        self.assertEqual(self.page.locator('#cinema-quotes img').count(), 0)
        self.assertFalse(self.page.evaluate('Boolean(window.__xss)'))
        before = self.snapshot(); self.page.locator('#cinema-quotes a').click()
        expect(self.page.locator('#cinema-drawer')).to_be_visible()
        expect(self.page.locator('#transcript .player-message')).to_contain_text(text)
        self.page.keyboard.press('Escape'); expect(self.page.locator('#cinema-drawer')).to_have_count(0)
        self.assertEqual(self.snapshot(), before)
    def test_animation_08_five_days_ending_replay_and_restart(self):
        self.start(); self.finish(); initial = self.snapshot()
        for _ in range(8): self.step_action('[data-action=advance]')
        self.page.locator('[data-action=adjudicate]').click()
        expect(self.page.locator('.shot-ending-fire')).to_be_visible()
        self.finish(); expect(self.page.locator('.ending-paper')).to_be_visible()
        ended = self.snapshot()
        self.page.locator('[data-action=replay-ending]').click()
        expect(self.page.locator('.shot-ending-fire')).to_be_visible()
        self.finish(); self.assertEqual(self.snapshot(), ended)
        self.page.locator('[data-action=restart]').first.click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        fresh = self.snapshot(); self.assertEqual(fresh['id'], initial['id'])
        self.assertNotEqual(fresh['messages'][0]['id'], initial['messages'][0]['id'])
        self.assertEqual(fresh['day'], 1)
    def test_animation_09_mobile_layout_controls_and_reduced_motion(self):
        self.page.set_viewport_size({'width': 390, 'height': 844}); self.start()
        expect(self.page.locator('#cinema')).to_have_class('cinema is-reduced')
        self.assertEqual(self.page.locator('#cinema').evaluate("e => e.getAnimations({subtree:true}).filter(a => a.playState === 'running').length"), 0)
        for width, height in [(390, 844), (320, 740), (844, 390)]:
            self.page.set_viewport_size({'width': width, 'height': height})
            self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), width)
            for selector in ['.cinema-shot', '[data-action=presentation]', '[data-action=open-prologue]', '[data-action=export]']:
                box = self.page.locator(selector).bounding_box()
                self.assertIsNotNone(box, selector)
                self.assertGreaterEqual(box['x'], 0, selector)
                self.assertLessEqual(box['x'] + box['width'], width, selector)
            for button in self.page.locator('.cinema-controls button').all():
                self.assertGreaterEqual(button.bounding_box()['height'], 44)
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.page.screenshot(path=str(smoke.SCREENSHOTS / 'animation-mobile.png'), full_page=True)
        self.finish()
        # Reused composer must retain legible text on the new presentation's
        # actual background; transparent textarea styles used to expose a clash.
        ratio = self.page.locator('#speech').evaluate(r"""e => {
          const numbers = s => s.match(/[\d.]+/g).map(Number).slice(0, 3);
          const lum = c => c.map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x+.055)/1.055)**2.4; }).reduce((n,x,i) => n+x*[.2126,.7152,.0722][i], 0);
          const a = lum(numbers(getComputedStyle(e).color));
          const b = lum(numbers(getComputedStyle(e.closest('.cinema-interaction')).backgroundColor));
          return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        }""")
        self.assertGreaterEqual(ratio, 4.5)
        self.page.locator('[data-cinema-drawer=people]').click()
        expect(self.page.locator('#cinema-drawer')).to_be_visible()
        self.assertLessEqual(self.page.locator('#cinema-drawer').evaluate('e => e.scrollWidth'), 390)
    def test_animation_10_busy_state_blocks_navigation_then_recovers(self):
        self.start(); self.finish()
        self.page.evaluate("""() => { const original = window.fetch; const wait = new Promise(resolve => window.__releaseAnimationRequest = resolve);
          window.fetch = async (url, options) => { if (String(url).endsWith('/api/action')) await wait; return original(url, options); };
        }""")
        self.page.locator('#speech').fill('等待服务端完成这一句。'); self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('#app')).to_have_attribute('aria-busy', 'true')
        for selector in ['[data-action=open-prologue]', '[data-cinema-drawer=people]', '[data-action=presentation]']:
            expect(self.page.locator(selector)).to_be_disabled()
        expect(self.page.locator('#request-status')).to_be_visible()
        self.page.evaluate('window.__releaseAnimationRequest()')
        expect(self.page.locator('#app')).to_have_attribute('aria-busy', 'false')
        self.finish(); expect(self.page.locator('[data-action=open-prologue]')).to_be_enabled()
    def test_animation_11_reading_mode_is_an_explicit_escape_hatch(self):
        self.start(); before = self.snapshot()
        self.page.locator('[data-action=presentation]').click()
        expect(self.page.locator('#transcript')).to_be_visible(); expect(self.page.locator('#speech')).to_be_enabled()
        self.page.locator('#speech').fill('切换播放形式也不能丢草稿。')
        self.page.locator('[data-action=presentation]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        self.finish(); expect(self.page.locator('#speech')).to_have_value('切换播放形式也不能丢草稿。')
        self.assertEqual(self.snapshot(), before)
    def test_animation_12_autoplay_changes_shots_but_not_the_save(self):
        self.page.emulate_media(reduced_motion='no-preference'); self.start(); before = self.snapshot()
        initial = self.page.locator('[data-shot]').get_attribute('data-shot')
        self.page.locator('[data-cinema=auto]').click()
        self.page.wait_for_function("id => document.querySelector('[data-shot]').dataset.shot !== id", arg=initial, timeout=25000)
        self.page.locator('[data-cinema=pause]').click()
        self.assertEqual(self.snapshot(), before)
        shot = self.page.locator('[data-shot]').get_attribute('data-shot'); self.page.wait_for_timeout(250)
        self.assertEqual(self.page.locator('[data-shot]').get_attribute('data-shot'), shot)
        self.page.screenshot(path=str(smoke.SCREENSHOTS / 'animation-desktop.png'), full_page=True)

if __name__ == '__main__':
    # Only the 12 animation scenarios here. The inherited 24 reading scenarios
    # are deliberately run by smoke.py, not duplicated in this count.
    names = sorted(name for name in AnimationSmoke.__dict__ if name.startswith('test_animation_'))
    result = unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(AnimationSmoke(name) for name in names))
    raise SystemExit(0 if result.wasSuccessful() else 1)
