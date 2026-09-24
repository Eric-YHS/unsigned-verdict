from pathlib import Path
r=Path.cwd()
def change(f,o,n):
 p=r/f;s=p.read_text();assert s.count(o)==1,(f,o[:100],s.count(o));p.write_text(s.replace(o,n))
f='tests/e2e/smoke.py'
change(f,"html = html.replace('<link rel=\"stylesheet\" href=\"/cinema.css\">'", "html = html.replace('<link rel=\"stylesheet\" href=\"/study.css\">', '').replace('<link rel=\"stylesheet\" href=\"/cinema.css\">'")
change(f,"            asset_urls = {}", "            asset_urls = {'/assets/study/room.jpg':'data:image/jpeg;base64,' + base64.b64encode((ROOT/'public/assets/study/room.jpg').read_bytes()).decode()}\n            self.page.add_style_tag(content=(ROOT/'public/study.css').read_text())")
change(f,"            scenes_module =", "            study_data = (ROOT/'public/study-data.mjs').read_text().replace('export ', '')\n            study_module = '\\n'.join(line for line in (ROOT/'public/study.mjs').read_text().splitlines() if not line.startswith('import ')).replace('export ', '')\n            for url, data in asset_urls.items(): study_module = study_module.replace(url, data)\n            scenes_module =")
change(f,"            self.page.evaluate(f'async () =>", "            app = app.replace(\"await import('/study.mjs')\", 'offlineStudy')\n            self.page.evaluate(f'async () =>")
change(f,'{scenes_module}\\n{cinema_model}', '{scenes_module}\\nconst offlineStudy = (()=>{{ {study_data}\\n{study_module}\\nreturn {{studyView,studyAvailable,studyFragments,studyDocumentView,studyData}}; }})();\\n{cinema_model}')
f='tests/e2e/animation.py'
change(f,"        self.room('study'); self.step_action('[data-action=investigate][data-id=father-letter]')\n        self.step_action('[data-action=investigate][data-id=marriage-copy]')", "        self.room('study')\n        for spot in ['shelf','desk']:\n            self.page.locator(f'[data-study=inspect][data-spot={spot}]').click()\n            self.step_action('[data-study=collect]')")
change(f,"        self.page.locator('[data-action=investigate][data-id=father-letter]').press('Enter')", "        self.page.locator('[data-study=inspect][data-spot=shelf]').press('Enter')\n        expect(self.page.locator('#study-document')).to_be_visible()\n        self.page.locator('[data-study=collect]').press('Enter')")
change('tests/e2e/stage_review.py',"self.assertEqual(health['release'],'2026.09.24.2')","self.assertEqual(health['release'],'2026.09.24.3')")
change('.github/workflows/ci.yml','      - name: Browser tests must not modify tracked files','''      - name: Day 1 authored study and server-backed evidence collection
        run: python tests/e2e/day1_study.py
      - name: Day 1 study response loss and notebook integrity
        run: python tests/e2e/day1_study.py
        env:
          VERDICT_OFFLINE_BRIDGE: '1'
      - name: Browser tests must not modify tracked files''')
p=Path('README.md');p.write_text(p.read_text()+'''

## 第一天夜间书房搜证

第一夜进入书房可在原作者画面上查看五处热点，翻阅婚约副本与父亲残信；确认收下才存入服务器，随后可带着材料去走廊找仆人。物证不自动成为证词。来源、审查发现、旧存档兼容及验证说明见 [Day 1 书房集成审查](docs/DAY1_STUDY_REVIEW.md)。当前界面/服务版本为 `2026.09.24.3`，更新代码后需重启正确目录的游戏进程。
''')
