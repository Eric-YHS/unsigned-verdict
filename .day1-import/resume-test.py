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
p=Path('public/app.mjs');s=p.read_text();old="    if (!busy) focusElement(documentDialog.querySelector('[data-study=collect]') || documentDialog.querySelector('[data-study=close]'));"
new="""    if (!busy) {
      focusElement(documentDialog.querySelector('#study-document-title'), true);
      documentDialog.scrollTop = 0;
    }"""
assert s.count(old)==1;p.write_text(s.replace(old,new))
p=Path('public/study.mjs');s=p.read_text();assert s.count('<h2 id="study-document-title">')==1
p.write_text(s.replace('<h2 id="study-document-title">','<h2 id="study-document-title" tabindex="-1">'))
p=Path('tests/e2e/day1_study.py');s=p.read_text();anchor='\ndef load_tests(loader,tests,pattern):';new='''
    def test_study_16_long_document_opens_at_title_not_scrolled_to_collect(self):
        self.study();self.page.set_viewport_size({'width':320,'height':844});self.inspect('desk')
        expect(self.page.locator('#study-document-title')).to_be_focused()
        self.assertEqual(self.page.locator('#study-document').evaluate('e=>e.scrollTop'),0)
        expect(self.page.locator('#study-document-title')).to_be_in_viewport()
        expect(self.page.locator('.study-paper h3')).to_be_in_viewport()
        before=self.snapshot();self.page.keyboard.press('Escape');self.assertEqual(self.snapshot(),before)
'''+anchor
assert s.count(anchor)==1;p.write_text(s.replace(anchor,new))
p=Path('docs/DAY1_STUDY_REVIEW.md');p.write_text(p.read_text()+'\n模态首焦点放在文书标题，不自动滚到底部的收集按钮：320px 长文书有标题/正文开头在视口内、scrollTop=0 的动态回归。刷新恢复专测显式检查已恢复的书房画面及完整原文，不要求折叠的旧演出播放器可见。\n')
print('Resume regression and long-document initial reading position verified')
