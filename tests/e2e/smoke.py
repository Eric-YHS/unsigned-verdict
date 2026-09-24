"""Browser smoke tests. Run after installing tests/e2e/requirements.txt.

Normal: browser navigates to the local Node server.
Restricted rendering environment: VERDICT_OFFLINE_BRIDGE=1 loads the *same*
HTML/CSS/JS without navigation and bridges fetch to the real local API through
Python urllib. This does not test browser cookie/CSP enforcement; the Node HTTP
suite tests those response contracts separately. Browser policy is never changed.
"""
from __future__ import annotations
import hashlib
from contextlib import closing
import sqlite3
import base64
import http.cookiejar
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
# Reference images change only via an explicit developer opt-in.
UPDATE_REFERENCES = os.getenv('VERDICT_UPDATE_SCREENSHOTS') == '1'
SCREENSHOTS = (ROOT / 'docs' / 'screenshots') if UPDATE_REFERENCES else Path(os.getenv('VERDICT_SCREENSHOT_DIR', str(ROOT / 'test-results' / 'screenshots')))
if not UPDATE_REFERENCES and SCREENSHOTS.resolve().is_relative_to((ROOT / 'docs').resolve()):
    raise ValueError('Use VERDICT_UPDATE_SCREENSHOTS=1 to update checked-in reference images.')
BRIDGE = os.getenv('VERDICT_OFFLINE_BRIDGE') == '1'

class LocalApi:
    def __init__(self, base: str):
        self.base = base
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.fail_after_commit = False
    def __call__(self, path: str, options: dict | None = None) -> dict:
        options = options or {}
        if not path.startswith('/api/') or '..' in path:
            raise ValueError('Only same-test-server /api/ paths are permitted.')
        method = options.get('method', 'GET')
        body = options.get('body')
        headers = {**options.get('headers', {}), 'Origin': self.base}
        request = urllib.request.Request(self.base + path, data=body.encode() if isinstance(body, str) else None, method=method, headers=headers)
        try:
            response = self.opener.open(request, timeout=140)
        except urllib.error.HTTPError as exc:
            response = exc
        with response:
            result = {'status': response.status, 'body': response.read().decode(), 'headers': dict(response.headers)}
        if self.fail_after_commit and path == '/api/action' and result['status'] == 200:
            self.fail_after_commit = False
            raise RuntimeError('测试注入：行动已记录，但网络响应丢失。可重试同一行动。')
        return result

class BrowserSmoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reference_hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT / 'docs/screenshots').glob('*.png')}
        cls.temp = tempfile.TemporaryDirectory(prefix='unsigned-verdict-e2e-')
        cls.addClassCleanup(cls.temp.cleanup)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]
        cls.base = f'http://127.0.0.1:{port}'
        env = {**os.environ, 'PORT': str(port), 'HOST': '127.0.0.1', 'NODE_ENV': 'development',
               'LLM_API_KEY': '', 'SITE_ACCESS_CODE': '', 'PUBLIC_ORIGIN': '', 'COOKIE_SECURE': 'false',
               'RATE_NEW_SESSIONS_PER_HOUR': '200', 'RATE_GLOBAL_NEW_SESSIONS_PER_HOUR': '300',
               'DATABASE_PATH': str(Path(cls.temp.name) / 'save.sqlite')}
        cls.server = subprocess.Popen(['node', 'server/index.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.addClassCleanup(cls.stop_server)
        for _ in range(60):
            try:
                with urllib.request.urlopen(cls.base + '/api/health', timeout=1) as response:
                    response.read()
                break
            except Exception:
                time.sleep(.1)
        else:
            raise RuntimeError('Test server failed to start')
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        executable = os.getenv('CHROME_PATH') or shutil.which('chromium') or shutil.which('google-chrome')
        cls.browser = cls.pw.chromium.launch(headless=True, **({'executable_path': executable} if executable else {}), args=['--no-sandbox'])
        cls.addClassCleanup(cls.browser.close)
        SCREENSHOTS.mkdir(parents=True, exist_ok=True)
    @classmethod
    def stop_server(cls):
        # Only this suite's child PID, never process-name-wide cleanup.
        if cls.server.poll() is None:
            cls.server.terminate()
            try: cls.server.wait(timeout=10)
            except subprocess.TimeoutExpired: cls.server.kill(); cls.server.wait(timeout=10)
    @classmethod
    def tearDownClass(cls):
        if not UPDATE_REFERENCES:
            after = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in (ROOT / 'docs/screenshots').glob('*.png')}
            if cls.reference_hashes != after:
                raise AssertionError('Browser tests modified checked-in screenshot references')
    def setUp(self):
        self.context = self.browser.new_context(viewport={'width':1440, 'height':1050}, reduced_motion='reduce')
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)
        self.errors = []
        self.page.on('pageerror', lambda err: self.errors.append(str(err)))
        self.page.on('dialog', lambda dialog: dialog.accept())
        self.api = LocalApi(self.base)
        if BRIDGE: self.page.expose_function('__verdictLocalApi', self.api)
        self.load()
    def tearDown(self):
        self.assertEqual(self.errors, [], 'Unexpected browser JavaScript errors')
    def load(self, enter=True, suffix=""):
        if not BRIDGE:
            self.page.goto(self.base + suffix, wait_until='networkidle')
        else:
            html = (ROOT / 'public/index.html').read_text()
            html = html.replace('<link rel="stylesheet" href="/study.css">', '').replace('<link rel="stylesheet" href="/cinema.css">', '').replace('<link rel="stylesheet" href="/scenes.css">', '').replace('<link rel="stylesheet" href="/prologue.css">', '').replace('<link rel="stylesheet" href="/styles.css">', '').replace('<link rel="icon" type="image/svg+xml" href="/favicon.svg">', '').replace('<script type="module" src="/app.mjs"></script>', '')
            self.page.set_content(html)
            self.page.add_style_tag(content=(ROOT / 'public/styles.css').read_text())
            prologue_css = (ROOT / 'public/prologue.css').read_text()
            asset_urls = {'/assets/study/room.jpg':'data:image/jpeg;base64,' + base64.b64encode((ROOT/'public/assets/study/room.jpg').read_bytes()).decode()}
            self.page.add_style_tag(content=(ROOT/'public/study.css').read_text())
            for asset in (ROOT / 'public/assets/prologue').iterdir():
                mime = 'image/avif' if asset.suffix == '.avif' else 'image/webp'
                asset_urls['/assets/prologue/' + asset.name] = 'data:' + mime + ';base64,' + base64.b64encode(asset.read_bytes()).decode()
            for url, data in asset_urls.items(): prologue_css = prologue_css.replace(url, data)
            self.page.add_style_tag(content=prologue_css)
            scenes_css = (ROOT / 'public/scenes.css').read_text()
            for url, data in asset_urls.items(): scenes_css = scenes_css.replace(url, data)
            self.page.add_style_tag(content=scenes_css)
            cinema_css = (ROOT / 'public/cinema.css').read_text()
            for url, data in asset_urls.items(): cinema_css = cinema_css.replace(url, data)
            self.page.add_style_tag(content=cinema_css)
            self.page.evaluate('''() => {
              window.fetch = async (url, options = {}) => {
                const result = await window.__verdictLocalApi(url, {method: options.method || 'GET', headers: options.headers || {}, body: options.body});
                return new Response(result.body, {status: result.status, headers: result.headers});
              };
              if (!crypto.randomUUID) crypto.randomUUID = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
            }''')
            catalog = (ROOT / 'shared/catalog.mjs').read_text().replace('export ', '')
            prologue = (ROOT / 'public/prologue.mjs').read_text().replace('export ', '')
            for url, data in asset_urls.items(): prologue = prologue.replace(url, data)
            request_module = (ROOT / 'public/request.mjs').read_text().replace('export ', '')
            study_data = (ROOT/'public/study-data.mjs').read_text().replace('export ', '')
            study_module = '\n'.join(line for line in (ROOT/'public/study.mjs').read_text().splitlines() if not line.startswith('import ')).replace('export ', '')
            for url, data in asset_urls.items(): study_module = study_module.replace(url, data)
            scenes_module = (ROOT / 'public/scenes.mjs').read_text().replace('export ', '')
            for url, data in asset_urls.items(): scenes_module = scenes_module.replace(url, data)
            motion_source = (ROOT / 'public/character-motion.mjs').read_text().replace('export ', '')
            stage_source = '\n'.join(line for line in (ROOT / 'public/character-stage.mjs').read_text().splitlines() if not line.startswith('import ')).replace('export ', '')
            rig_module = 'const { CharacterStage, characterStageView, durationFor, castFor } = (() => { const { ACTORS, PERFORMANCE_MS, durationFor, performanceFor, castFor, samplePose, samplePov, mouthFor, clamp } = (() => {' + motion_source + ';return { ACTORS, PERFORMANCE_MS, durationFor, performanceFor, castFor, samplePose, samplePov, mouthFor, clamp };})();' + stage_source + ';return {CharacterStage,characterStageView,durationFor,castFor};})();'
            cinema_model = (ROOT / 'public/cinema-model.mjs').read_text().replace('export ', '')
            cinema_module = '\n'.join(line for line in (ROOT / 'public/cinema.mjs').read_text().splitlines() if not line.startswith('import ')).replace('export ', '')
            for url, data in asset_urls.items(): cinema_module = cinema_module.replace(url, data)
            app = '\n'.join(line for line in (ROOT / 'public/app.mjs').read_text().splitlines() if not line.startswith('import '))
            app = app.replace("await import('/study.mjs')", 'offlineStudy')
            self.page.evaluate(f'async () => {{ {catalog}\n{prologue}\n{request_module}\n{scenes_module}\nconst offlineStudy = (()=>{{ {study_data}\n{study_module}\nreturn {{studyView,studyAvailable,studyFragments,studyDocumentView,studyData}}; }})();\n{cinema_model}\n{rig_module}\n{cinema_module}\n{app}\n }}')
        if enter: expect(self.page.locator('#start-form')).to_be_visible()
    def switch_presentation(self):
        toggle = self.page.locator('[data-action=presentation]')
        if not toggle.is_visible():
            self.page.locator('#playback-settings-toggle').click()
        expect(toggle).to_be_visible()
        toggle.click()
    def start(self):
        self.page.locator('#start-form button[type=submit]').click()
        # The unified manor home already has #main: wait for the committed game view.
        expect(self.page.locator('#start-form')).to_have_count(0)
        expect(self.page.locator('#app')).to_have_attribute('aria-busy', 'false')
        if self.page.locator('#cinema').count(): self.switch_presentation()
        expect(self.page.locator('#speech')).to_be_visible()
    def speak(self, text):
        self.page.locator('#speech').fill(text)
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('.player-message').last).to_contain_text(text)
        expect(self.page.locator('#speech')).to_be_enabled()
    def advance(self):
        button = self.page.locator('[data-action=advance]')
        button.click()
        expect(self.page.locator('[data-action=advance], [data-action=adjudicate]')).to_be_enabled()
    def test_01_desktop_render_dialogue_and_resume(self):
        self.page.screenshot(path=str(SCREENSHOTS / 'welcome-desktop.png'), full_page=True)
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 1440)
        self.start()
        self.page.screenshot(path=str(SCREENSHOTS / 'game-desktop.png'), full_page=True)
        self.speak('我的记忆不应该由别人替我签字。')
        expect(self.page.locator('.notice-banner')).to_contain_text('无 AI 预览')
        expect(self.page.locator('.person-card[data-id=doctor]')).to_contain_text('相信丈夫的叙述')
        self.load(); expect(self.page.locator('#start-form')).to_contain_text('继续我的故事'); self.start()
        expect(self.page.locator('.player-message')).to_contain_text('我的记忆不应该由别人替我签字。')
    def test_02_mobile_no_horizontal_overflow(self):
        self.page.set_viewport_size({'width':390, 'height':844})
        self.page.screenshot(path=str(SCREENSHOTS / 'welcome-mobile.png'), full_page=True)
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 390)
        self.start()
        self.page.screenshot(path=str(SCREENSHOTS / 'game-mobile.png'), full_page=True)
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 390)
        expect(self.page.get_by_role('tab', name='调查')).to_be_visible()
        self.page.get_by_role('tab', name='调查').click()
        self.page.locator('[data-action=investigate]').click()
        expect(self.page.locator('.narrative-message').last).to_contain_text('第四天')
    def test_03_literal_player_text_and_real_quoted_history(self):
        self.start()
        payload = '<img src=x onerror="window.__xss=true">我的名字，不是你替我写的。'
        self.speak(payload)
        self.page.locator('[data-action=person][data-id=rochester]').click()
        self.speak('请不要把沉默当作同意。')
        expect(self.page.locator('.counter-message blockquote').last).to_contain_text(payload)
        self.assertFalse(self.page.evaluate('Boolean(window.__xss)'))
        expect(self.page.locator('.counter-message img')).to_have_count(0)
    def test_04_four_days_ending_review_restart(self):
        self.start()
        for _ in range(6): self.advance()
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('第四天')
        self.page.locator('[data-action=adjudicate]').click()
        expect(self.page.locator('.ending-paper h1')).to_have_text('灰烬中的声音')
        self.page.screenshot(path=str(SCREENSHOTS / 'ending-fire.png'), full_page=True)
        self.page.locator('[data-action=review]').click()
        expect(self.page.locator('.journal-content')).to_be_visible()
        self.page.locator('[data-action=show-ending]').click()
        self.page.locator('.ending-actions [data-action=restart]').click()
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('第一天')
    def test_05_material_selection_and_two_path_preview_boundary(self):
        self.start()
        for _ in range(3): self.advance()
        self.page.locator('[data-action=move][data-id=study]').click()
        self.page.get_by_role('tab', name='调查').click()
        self.page.locator('[data-action=investigate][data-id=father-letter]').click()
        expect(self.page.locator('.evidence-list')).to_contain_text('经济动机')
        self.page.locator('.evidence-card summary').click()
        self.page.locator('input[data-evidence=motive]').check()
        expect(self.page.locator('.evidence-chip')).to_contain_text('经济动机')
        self.page.locator('[data-action=person][data-id=mary]').click()
        self.speak('这封父亲的信，你记得它提到的事情吗？')
        expect(self.page.locator('.evidence-list')).to_contain_text('有物证，等待证词')
        self.page.screenshot(path=str(SCREENSHOTS / 'investigation-desktop.png'), full_page=True)
    @unittest.skipUnless(BRIDGE, 'Transport loss injection is available in the offline API bridge harness')
    def test_06_lost_response_retries_without_double_advancing(self):
        self.start(); self.api.fail_after_commit = True
        self.page.locator('[data-action=advance]').click()
        expect(self.page.get_by_role('button', name='重试同一行动')).to_be_visible()
        self.page.get_by_role('button', name='重试同一行动').click()
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('第一天')
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('夜晚')
        expect(self.page.locator('.error-banner')).to_have_count(0)
    def test_07_keyboard_tabs_and_no_enter_autosubmit(self):
        self.start()
        self.page.locator('#tab-dialogue').focus(); self.page.keyboard.press('ArrowRight')
        expect(self.page.locator('#tab-investigate')).to_have_attribute('aria-selected', 'true')
        self.page.keyboard.press('ArrowLeft')
        self.page.locator('#speech').fill('中文输入尚未结束'); self.page.locator('#speech').press('Enter')
        expect(self.page.locator('.player-message')).to_have_count(0)
        self.assertIn('\n', self.page.locator('#speech').input_value())


    def request(self, path, method='GET', body=None):
        options = {'method': method, 'headers': {'Content-Type': 'application/json', 'X-Requested-With': 'UnsignedVerdict'}}
        if body is not None: options['body'] = json.dumps(body)
        if BRIDGE:
            response = self.api(path, options)
            return {'status': response['status'], 'body': json.loads(response['body'])}
        return self.page.evaluate('''async ({path, options}) => {
          const r = await fetch(path, options); return {status: r.status, body: await r.json()};
        }''', {'path': path, 'options': options})
    def discover_motive(self):
        for _ in range(3): self.advance()
        self.page.locator('[data-action=move][data-id=study]').click()
        self.page.get_by_role('tab', name='调查').click()
        self.page.locator('[data-action=investigate][data-id=father-letter]').click()
        expect(self.page.locator('.evidence-card[data-evidence-id=motive]')).to_be_visible()
    def test_08_current_room_disabled_and_empty_retry_safe(self):
        self.start()
        expect(self.page.locator('[data-action=move][data-id=parlor]')).to_be_disabled()
        before = self.request('/api/session')['body']
        # Exercise the defensive handler without relying on normally unreachable DOM.
        self.page.evaluate('''() => {
          const b = document.createElement('button'); b.dataset.action = 'retry';
          b.id = 'empty-retry-probe'; b.textContent = 'test'; document.querySelector('#app').append(b);
        }''')
        self.page.locator('#empty-retry-probe').click()
        expect(self.page.locator('.error-banner')).to_contain_text('没有待重试')
        expect(self.page.locator('#speech')).to_be_enabled()
        after = self.request('/api/session')['body']
        self.assertEqual((before['revision'], before['messages']), (after['revision'], after['messages']))
    @unittest.skipIf(BRIDGE, 'Tab sessionStorage requires a normal same-origin document')
    def test_09_draft_evidence_refresh_and_restart_cleanup(self):
        self.start(); self.discover_motive()
        self.page.locator('.evidence-card summary').click()
        self.page.locator('input[data-evidence=motive]').check()
        self.page.locator('[data-action=person][data-id=mary]').click()
        expect(self.page.locator('#speech')).to_be_enabled()
        text = '尚未发送的长信：我记得这封信。\n请让我把这段话写完。'
        self.page.locator('#speech').fill(text)
        before = self.request('/api/session')['body']
        self.load(); self.start()
        expect(self.page.locator('#speech')).to_have_value(text)
        expect(self.page.locator('input[data-evidence=motive]')).to_be_checked()
        self.assertEqual(self.request('/api/session')['body']['revision'], before['revision'])
        self.page.locator('[data-action=restart]').click()
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('第一天')
        expect(self.page.locator('#speech')).to_have_value('')
        self.assertEqual(self.request('/api/session')['body']['id'], before['id'])
        self.load(); self.start()
        expect(self.page.locator('#speech')).to_have_value('')
        expect(self.page.locator('.evidence-chip')).to_have_count(0)
        self.page.locator('#speech').fill('删除存档时也要删除的草稿。')
        self.page.locator('[data-action=delete]').click()
        expect(self.page.locator('#start-form')).to_be_visible()
        self.assertIsNone(self.page.evaluate("sessionStorage.getItem('unsigned-verdict:composer:v1')"))
        self.start(); expect(self.page.locator('#speech')).to_have_value('')
    def test_10_manual_details_state_survives_rerender(self):
        self.start(); self.discover_motive()
        card = self.page.locator('.evidence-card[data-evidence-id=motive]')
        card.locator('summary').click()
        self.page.get_by_role('tab', name='手记').click()
        expect(card).to_have_attribute('open', '')
        self.page.locator('input[data-evidence=motive]').check()
        card.locator('summary').click()  # Explicitly closed, even though selected.
        self.page.get_by_role('tab', name='对话').click()
        self.assertFalse(card.evaluate('(el) => el.open'))
        self.page.get_by_role('tab', name='调查').click()
        self.assertFalse(card.evaluate('(el) => el.open'))
    def test_11_conflict_sync_preserves_draft_without_redundant_refresh(self):
        import uuid
        self.start()
        self.page.locator('#speech').fill('另一页变更后，仍应保留的正文。')
        state = self.request('/api/session')['body']
        other = self.request('/api/action', 'POST', {'requestId': str(uuid.uuid4()), 'expectedRevision': state['revision'], 'action': {'type': 'advance'}})
        self.assertEqual(other['status'], 200)
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('.error-banner')).to_contain_text('已同步另一页')
        expect(self.page.locator('[data-action=refresh]')).to_have_count(0)
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('夜晚')
        expect(self.page.locator('#speech')).to_have_value('另一页变更后，仍应保留的正文。')
        self.assertEqual(self.request('/api/session')['body']['revision'], other['body']['revision'])
    @unittest.skipIf(BRIDGE, 'Browser download and persistent cookie recovery use normal navigation')
    def test_12_corrupt_save_recovery_and_markdown_download(self):
        self.page.set_viewport_size({'width': 390, 'height': 844})
        self.start(); self.speak('这段记录应该可以直接阅读。')
        with self.page.expect_download() as result:
            self.page.locator('.topbar [data-action=export]').click()
        download = result.value
        self.assertTrue(download.suggested_filename.endswith('.md'))
        self.assertIn('这段记录应该可以直接阅读。', Path(download.path()).read_text())
        self.page.get_by_role('tab', name='手记').click()
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 390)
        with self.page.expect_download() as result:
            self.page.locator('.journal-downloads [data-action=export-json]').click()
        exported = json.loads(Path(result.value.path()).read_text())
        self.assertNotIn('audit', exported)
        self.assertTrue(any(m['text'] == '这段记录应该可以直接阅读。' for m in exported['messages']))
        cookie = next(c['value'] for c in self.context.cookies() if c['name'] == 'verdict_session')
        with closing(sqlite3.connect(Path(self.temp.name) / 'save.sqlite')) as db:
            db.execute('UPDATE sessions SET state=? WHERE token=?', ('{"schemaVersion":99}', hashlib.sha256(cookie.encode()).hexdigest()))
            db.commit()
        self.load()
        expect(self.page.locator('.error-banner')).to_contain_text('不兼容')
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 390)
        expect(self.page.locator('[data-action=refresh]')).to_have_count(0)
        with self.page.expect_download() as result:
            self.page.locator('[data-action=backup]').click()
        self.assertEqual(Path(result.value.path()).read_text(), '{"schemaVersion":99}')
        self.page.locator('[data-action=delete]').click()
        expect(self.page.locator('.error-banner')).to_have_count(0)
        expect(self.page.locator('#start-form')).to_contain_text('开始故事')
        self.start(); expect(self.page.locator('#speech')).to_be_enabled()
    @unittest.skipIf(BRIDGE, 'Storage denial injection uses normal browser origin')
    def test_13_storage_denial_does_not_break_ui(self):
        self.page.add_init_script("Object.defineProperty(window, 'sessionStorage', {get(){throw new DOMException('Disabled', 'SecurityError')}})")
        self.load(); self.start()
        self.page.locator('#speech').fill('存储关闭，正文仍可在本页编辑。')
        expect(self.page.locator('[data-draft-status]')).to_contain_text('未允许保存草稿')
        self.page.get_by_role('tab', name='手记').click()
        self.page.get_by_role('tab', name='对话').click()
        expect(self.page.locator('#speech')).to_have_value('存储关闭，正文仍可在本页编辑。')
        self.speak('没有本地存储也能发送。')
    @unittest.skipUnless(BRIDGE, 'Transport loss injection is available in the offline API bridge harness')
    def test_14_retry_does_not_clear_a_newer_unsent_draft(self):
        self.start(); self.page.locator('#speech').fill('第一封信已发送，响应丢失。')
        self.api.fail_after_commit = True
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.get_by_role('button', name='重试同一行动')).to_be_visible()
        self.page.locator('#speech').fill('第二封信尚未发送，不能被重试清空。')
        self.page.get_by_role('button', name='重试同一行动').click()
        expect(self.page.locator('.error-banner')).to_have_count(0)
        expect(self.page.locator('#speech')).to_have_value('第二封信尚未发送，不能被重试清空。')
        expect(self.page.locator('.player-message')).to_have_count(1)

    @unittest.skipIf(BRIDGE, 'One-shot failed auto-sync is injected in browser network routing')
    def test_15_failed_auto_sync_offers_refresh_and_recovers(self):
        import uuid
        self.start(); self.page.locator('#speech').fill('同步暂时失败，也不要丢失正文。')
        state = self.request('/api/session')['body']
        self.request('/api/action', 'POST', {'requestId': str(uuid.uuid4()), 'expectedRevision': state['revision'], 'action': {'type': 'advance'}})
        self.page.route('**/api/session', lambda route: route.fulfill(status=503, content_type='application/json', body='{"error":"test outage"}'), times=1)
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('.error-banner')).to_contain_text('自动同步未完成')
        expect(self.page.locator('[data-action=refresh]')).to_be_visible()
        expect(self.page.locator('#speech')).to_have_value('同步暂时失败，也不要丢失正文。')
        self.page.locator('[data-action=refresh]').click()
        expect(self.page.locator('.error-banner')).to_have_count(0)
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('夜晚')
        expect(self.page.locator('#speech')).to_have_value('同步暂时失败，也不要丢失正文。')


    def test_16_prologue_flow_keyboard_and_no_save_side_effects(self):
        self.load(enter=False)
        expect(self.page.locator('#enter-button')).to_be_visible()
        expect(self.page.locator('.game-promise')).to_contain_text('4 天 3 晚')
        expect(self.page.locator('.game-promise')).to_contain_text('4 类证据')
        expect(self.page.locator('.game-promise')).to_contain_text('3 种结局')
        self.page.screenshot(path=str(SCREENSHOTS / 'prologue-home-desktop.png'), full_page=True)
        self.page.locator('#dossier-button').click()
        expect(self.page.locator('#prologue-tab-bertha')).to_be_focused()
        expect(self.page.locator('#character-title')).to_have_text('Bertha Mason')
        self.page.locator('#prologue-tab-bertha').press('ArrowRight')
        expect(self.page.locator('#prologue-tab-rochester')).to_be_focused()
        expect(self.page.locator('#character-title')).to_have_text('Edward Rochester')
        expect(self.page.locator('[data-character][tabindex="0"]')).to_have_count(1)
        self.page.locator('#prologue-tab-rochester').press('End')
        expect(self.page.locator('#character-title')).to_have_text('The House Servant')
        self.page.locator('#prologue-tab-servant').press('Home')
        expect(self.page.locator('#character-title')).to_have_text('Bertha Mason')
        if not BRIDGE:
            self.assertTrue(self.page.locator('.scene-art').evaluate('(img) => img.complete && img.naturalWidth === 1536'))
        self.page.screenshot(path=str(SCREENSHOTS / 'prologue-dossier-desktop.png'), full_page=True)
        if BRIDGE:
            self.assertEqual(self.api('/api/session')['status'], 401)
        else:
            self.assertFalse(any(c['name'] == 'verdict_session' for c in self.context.cookies()))
        self.page.locator('#back-button').click()
        expect(self.page.locator('#enter-button')).to_be_focused()
        self.page.locator('#dossier-button').click()
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_visible()
        self.switch_presentation()
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('第一天')
        expect(self.page.locator('.empty-evidence')).to_be_visible()
        expect(self.page.locator('[data-action=person][data-id=mary]')).to_have_count(1)

    def test_17_prologue_revisit_preserves_game_and_unsent_draft(self):
        self.start()
        self.advance()
        self.page.locator('#speech').fill('这封尚未发出的信不能因查看人物档案而丢失。')
        before = self.page.locator('.chapter-heading h2').inner_text()
        messages = self.page.locator('#transcript').inner_text()
        self.page.locator('[data-action=open-prologue]').click()
        expect(self.page.locator('#consultation-button')).to_contain_text('回到当前剧情')
        self.page.locator('#prologue-tab-doctor').click()
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_visible()
        self.switch_presentation()
        expect(self.page.locator('#speech')).to_have_value('这封尚未发出的信不能因查看人物档案而丢失。')
        self.assertEqual(self.page.locator('.chapter-heading h2').inner_text(), before)
        self.assertEqual(self.page.locator('#transcript').inner_text(), messages)
        self.page.locator('[data-action=open-prologue]').click()
        self.page.locator('#prologue-tab-doctor').press('Escape')
        expect(self.page.locator('[data-action=open-prologue]')).to_be_focused()

    def test_18_prologue_portrait_has_reachable_controls(self):
        self.page.set_viewport_size({'width':390, 'height':844})
        self.load(enter=False)
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 390)
        self.page.screenshot(path=str(SCREENSHOTS / 'prologue-home-mobile.png'), full_page=True)
        self.page.locator('#dossier-button').click()
        self.page.locator('#prologue-tab-servant').click()
        expect(self.page.locator('#character-title')).to_have_text('The House Servant')
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 390)
        self.page.screenshot(path=str(SCREENSHOTS / 'prologue-dossier-mobile.png'), full_page=True)
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#cinema-frame')).to_be_visible()
        self.switch_presentation()
        self.assertLessEqual(self.page.evaluate('document.body.scrollWidth'), 390)

    @unittest.skipIf(BRIDGE, 'Consent, query routing and network assertions use normal origin')
    def test_19_dossier_query_cannot_bypass_consent_or_access_form(self):
        posts = []
        def advertised_ai(route):
            response = route.fetch()
            body = response.json()
            body.update(mode='ai', requiresAccessCode=True)
            route.fulfill(response=response, json=body)
        self.page.route('**/api/health', advertised_ai)
        def delayed_start(route):
            if route.request.method != 'POST': return route.continue_()
            response = route.fetch()
            time.sleep(.25)  # A genuine committed response, deliberately not instantaneous.
            route.fulfill(response=response)
        self.page.route('**/api/session', delayed_start)
        self.page.on('request', lambda request: posts.append(request.post_data_json) if request.method == 'POST' and request.url.endswith('/api/session') else None)
        self.load(enter=False, suffix='?screen=dossier')
        expect(self.page.locator('#dossier-title')).to_be_visible()
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#consent')).not_to_be_checked()
        self.page.locator('#start-form button[type=submit]').click()
        self.assertEqual(posts, [])
        self.page.locator('#access-code').fill('integration-test-only')
        self.page.locator('#start-form button[type=submit]').click()
        self.assertEqual(posts, [])
        self.page.locator('#consent').check()
        self.start()
        self.assertEqual(posts, [{'accessCode': 'integration-test-only'}])
        # No LLM call: the real fixture server is still PreviewNarrator; only health presentation is stubbed.

    def test_20_transport_errors_are_chinese_and_retry_keeps_draft(self):
        self.start()
        for name in ['TypeError', 'AbortError', 'TimeoutError']:
            self.page.evaluate('''name => {
              const realFetch = window.fetch;
              window.fetch = async (...args) => {
                if (String(args[0]) === '/api/action') {
                  window.fetch = realFetch;
                  throw name === 'TypeError' ? new TypeError('Failed to fetch') : new DOMException('This operation was aborted', name);
                }
                return realFetch(...args);
              };
            }''', name)
            draft = '网络测试原话 · ' + name
            self.page.locator('#speech').fill(draft)
            self.page.locator('#speak-form button[type=submit]').click()
            expect(self.page.locator('.error-banner')).to_contain_text('重试同一行动')
            text = self.page.locator('.error-banner').inner_text()
            self.assertNotIn('Failed to fetch', text); self.assertNotIn('aborted', text)
            expect(self.page.locator('#speech')).to_have_value(draft)
            expect(self.page.locator('#app')).to_have_attribute('aria-busy', 'false')
            self.page.locator('[data-action=retry]').click()
            expect(self.page.locator('.player-message').last).to_contain_text(draft)
            expect(self.page.locator('#speech')).to_have_value('')

    def test_21_busy_navigation_is_disabled_and_recovers(self):
        self.start()
        self.page.evaluate('''() => {
          const realFetch = window.fetch;
          window.fetch = async (...args) => {
            if (String(args[0]) === '/api/action') {
              await new Promise(resolve => { window.releaseAction = resolve; });
              window.fetch = realFetch;
            }
            return realFetch(...args);
          };
        }''')
        self.page.locator('#speech').fill('忙态期间保留这一句话。')
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('#app')).to_have_attribute('aria-busy', 'true')
        expect(self.page.locator('[data-action=open-prologue]')).to_be_disabled()
        expect(self.page.locator('.brand')).to_have_attribute('aria-disabled', 'true')
        expect(self.page.locator('[data-scene-action=speak]')).to_be_disabled()
        expect(self.page.locator('#announcer')).to_contain_text('正在处理')
        expect(self.page.locator('.request-status')).to_be_visible()
        self.page.locator('[data-action=open-prologue]').dispatch_event('click')
        expect(self.page.locator('.consultation')).to_be_visible()
        expect(self.page.locator('#dossier-title')).to_have_count(0)
        self.page.evaluate('window.releaseAction()')
        expect(self.page.locator('#app')).to_have_attribute('aria-busy', 'false')
        expect(self.page.locator('[data-action=open-prologue]')).to_be_enabled()
        self.page.locator('[data-action=open-prologue]').click()
        expect(self.page.locator('#dossier-title')).to_be_visible()

    def test_22_day2_notes_diary_and_servant_are_real_actions(self):
        self.start()
        expect(self.page.locator('[data-scene=day1-consultation]')).to_be_visible()
        self.advance(); self.advance()
        expect(self.page.locator('[data-scene=day2-consultation]')).to_be_visible()
        expect(self.page.locator('.consultation-line')).to_contain_text('你今天觉得自己怎样')
        self.page.locator('[data-scene-action=notes]').click()
        expect(self.page.locator('.discovery-message').last).to_contain_text('家属转述')
        self.advance()
        expect(self.page.locator('[data-scene=day2-attic]')).to_be_visible()
        expect(self.page.locator('[data-scene-action=servant]')).to_be_disabled()
        self.page.locator('[data-scene-action=diary]').click()
        expect(self.page.locator('.discovery-message').last).to_contain_text('今天也没有人来')
        expect(self.page.locator('[data-scene-action=servant]')).to_be_enabled()
        self.page.locator('[data-scene-action=servant]').click()
        expect(self.page.locator('[data-scene=day2-corridor]')).to_be_visible()
        expect(self.page.locator('.person-card[data-id=servant]')).to_have_attribute('aria-pressed', 'true')
        expect(self.page.locator('.evidence-chip')).to_contain_text('家族遗传论')
        self.speak('我找到母亲的日记了，你见过当年门外的人吗？')
        expect(self.page.locator('.notice-banner')).to_contain_text('无 AI 预览')
        expect(self.page.locator('.evidence-card[data-evidence-id=heredity] summary')).not_to_contain_text('物证与证词')
        self.page.screenshot(path=str(SCREENSHOTS / 'day2-servant.png'), full_page=True)
        self.load(); self.start()
        expect(self.page.locator('[data-scene=day2-corridor]')).to_be_visible()
        expect(self.page.locator('.player-message').last).to_contain_text('母亲的日记')

    def test_23_scene_portrait_and_prologue_contrast(self):
        self.load(enter=False)
        ratios = self.page.evaluate('''() => {
          const rgb = value => value.match(/[\\d.]+/g).slice(0,3).map(Number);
          const lum = value => rgb(value).map(v=>{v/=255; return v<=.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
          return ['.game-promise','.corner-note','.title-screen .mode-note'].map(selector=>{
            const c=getComputedStyle(document.querySelector(selector));
            const a=lum(c.color),b=lum(c.backgroundColor);
            return {selector,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),background:c.backgroundColor,opacity:c.opacity};
          });
        }''')
        for item in ratios:
            self.assertGreaterEqual(item['ratio'], 4.5, item)
            self.assertNotEqual(item['background'], 'rgba(0, 0, 0, 0)')
            self.assertEqual(item['opacity'], '1')
        self.page.locator('#dossier-button').click()
        self.page.locator('#consultation-button').click()
        # The introduction now starts the consultation directly. Do not
        # click a second, nonexistent home form or hide a routing regression.
        expect(self.page.locator('#cinema-frame')).to_be_visible()
        expect(self.page.locator('#app')).to_have_attribute('aria-busy', 'false')
        expect(self.page.locator('#start-form')).to_have_count(0)
        self.switch_presentation()
        expect(self.page.locator('#speech')).to_be_visible()
        self.page.set_viewport_size({'width':390, 'height':844})
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),390)
        self.advance(); self.advance()
        expect(self.page.locator('[data-scene-action=notes]')).to_be_visible()
        self.page.locator('[data-scene-action=notes]').click()
        self.page.screenshot(path=str(SCREENSHOTS / 'day2-consultation-mobile.png'), full_page=True)
        self.advance(); self.page.locator('[data-scene-action=diary]').click(); self.page.locator('[data-scene-action=servant]').click()
        expect(self.page.locator('#speech')).to_be_enabled()
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),390)

    def test_24_browser_launch_failure_reaps_only_its_child_server(self):
        child = r"""
import runpy
cls = runpy.run_path('tests/e2e/smoke.py')['BrowserSmoke']
try:
    cls.setUpClass()
except Exception:
    server = cls.server
    cls.doClassCleanups()
    assert server.poll() is not None, 'Test server leaked after browser launch failure'
    assert not cls.tearDown_exceptions, 'Class cleanup failed'
else:
    cls.doClassCleanups()
    raise AssertionError('Expected invalid browser path to fail')
"""
        result = subprocess.run([sys.executable, '-c', child], cwd=ROOT,
            env={**os.environ, 'CHROME_PATH':str(ROOT / 'missing-test-browser')},
            capture_output=True, text=True, timeout=25)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIsNone(self.server.poll(), 'Must not stop a different suite server')

if __name__ == '__main__':
    print('Browser mode:', 'offline DOM loading + real local HTTP API bridge' if BRIDGE else 'normal browser navigation')
    unittest.main(verbosity=2)
