from pathlib import Path
p=Path('tests/e2e/day1_study.py');s=p.read_text()
old="        self.study();self.collect('desk');s=self.snapshot();self.load();self.start();self.finish();self.assertEqual(self.snapshot(),s)"
new="""        self.study();self.collect('desk');s=self.snapshot();self.load()
        self.page.locator('#start-form button[type=submit]').click()
        # Resuming a finished investigation exposes the authored study, with
        # the idle cinema player under its optional replay details, not replayed.
        expect(self.page.locator('#study-room')).to_be_visible()
        expect(self.page.locator('#app')).to_have_attribute('aria-busy','false')
        expect(self.page.locator('#cinema')).to_be_hidden()
        self.assertEqual(self.snapshot(),s)"""
assert s.count(old)==1
p.write_text(s.replace(old,new))
print('Resume regression checks the actual authored scene and unchanged save')
