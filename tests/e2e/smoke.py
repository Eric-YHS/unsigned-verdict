"""Browser smoke tests. Run after installing tests/e2e/requirements.txt.

Normal: browser navigates to the local Node server.
Restricted rendering environment: VERDICT_OFFLINE_BRIDGE=1 loads the *same*
HTML/CSS/JS without navigation and bridges fetch to the real local API through
Python urllib. This does not test browser cookie/CSP enforcement; the Node HTTP
suite tests those response contracts separately. Browser policy is never changed.
"""
from __future__ import annotations
import http.cookiejar
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
SCREENSHOTS = ROOT / 'docs' / 'screenshots'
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
        result = {'status': response.status, 'body': response.read().decode(), 'headers': dict(response.headers)}
        if self.fail_after_commit and path == '/api/action' and result['status'] == 200:
            self.fail_after_commit = False
            raise RuntimeError('测试注入：行动已记录，但网络响应丢失。可重试同一行动。')
        return result

class BrowserSmoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='unsigned-verdict-e2e-')
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]
        cls.base = f'http://127.0.0.1:{port}'
        env = {**os.environ, 'PORT': str(port), 'HOST': '127.0.0.1', 'NODE_ENV': 'development',
               'LLM_API_KEY': '', 'SITE_ACCESS_CODE': '', 'PUBLIC_ORIGIN': '',
               'DATABASE_PATH': str(Path(cls.temp.name) / 'save.sqlite')}
        cls.server = subprocess.Popen(['node', 'server/index.mjs'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            try:
                urllib.request.urlopen(cls.base + '/api/health', timeout=1); break
            except Exception:
                time.sleep(.1)
        else:
            cls.server.terminate(); raise RuntimeError('Test server failed to start')
        cls.pw = sync_playwright().start()
        executable = os.getenv('CHROME_PATH') or shutil.which('chromium') or shutil.which('google-chrome')
        cls.browser = cls.pw.chromium.launch(headless=True, **({'executable_path': executable} if executable else {}), args=['--no-sandbox'])
        SCREENSHOTS.mkdir(parents=True, exist_ok=True)
    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop(); cls.server.terminate()
        try: cls.server.wait(timeout=10)
        except subprocess.TimeoutExpired: cls.server.kill(); cls.server.wait()
        cls.temp.cleanup()
    def setUp(self):
        self.context = self.browser.new_context(viewport={'width':1440, 'height':1050}, reduced_motion='reduce')
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)
        self.errors = []
        self.page.on('pageerror', lambda err: self.errors.append(str(err)))
        self.page.on('dialog', lambda dialog: dialog.accept())
        self.api = LocalApi(self.base)
        if BRIDGE: self.page.expose_function('__verdictLocalApi', self.api)
        self.load()
    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [], 'Unexpected browser JavaScript errors')
    def load(self):
        if not BRIDGE:
            self.page.goto(self.base, wait_until='networkidle')
        else:
            html = (ROOT / 'public/index.html').read_text()
            html = html.replace('<link rel="stylesheet" href="/styles.css">', '').replace('<link rel="icon" type="image/svg+xml" href="/favicon.svg">', '').replace('<script type="module" src="/app.mjs"></script>', '')
            self.page.set_content(html)
            self.page.add_style_tag(content=(ROOT / 'public/styles.css').read_text())
            self.page.evaluate('''() => {
              window.fetch = async (url, options = {}) => {
                const result = await window.__verdictLocalApi(url, {method: options.method || 'GET', headers: options.headers || {}, body: options.body});
                return new Response(result.body, {status: result.status, headers: result.headers});
              };
              if (!crypto.randomUUID) crypto.randomUUID = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
            }''')
            catalog = (ROOT / 'shared/catalog.mjs').read_text().replace('export ', '')
            app = '\n'.join((ROOT / 'public/app.mjs').read_text().splitlines()[1:])
            self.page.evaluate(f'async () => {{ {catalog}\n{app}\n }}')
        expect(self.page.locator('#start-form')).to_be_visible()
    def start(self):
        self.page.locator('#start-form button[type=submit]').click()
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
        expect(self.page.locator('.narrative-message').last).to_contain_text('第五天')
    def test_03_literal_player_text_and_real_quoted_history(self):
        self.start()
        payload = '<img src=x onerror="window.__xss=true">我的名字，不是你替我写的。'
        self.speak(payload)
        self.page.locator('[data-action=person][data-id=rochester]').click()
        self.speak('请不要把沉默当作同意。')
        expect(self.page.locator('.counter-message blockquote').last).to_contain_text(payload)
        self.assertFalse(self.page.evaluate('Boolean(window.__xss)'))
        expect(self.page.locator('.counter-message img')).to_have_count(0)
    def test_04_five_days_ending_review_restart(self):
        self.start()
        for _ in range(8): self.advance()
        expect(self.page.locator('.chapter-heading h2')).to_contain_text('第五天')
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

if __name__ == '__main__':
    print('Browser mode:', 'offline DOM loading + real local HTTP API bridge' if BRIDGE else 'normal browser navigation')
    unittest.main(verbosity=2)
