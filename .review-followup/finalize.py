from pathlib import Path
import sys
root=Path(sys.argv[1])
# Actual dialogue prose is 16px; optional model stage directions are secondary.
# Preview mode does not fabricate a stageDirection just to populate a selector.
p=root/'tests/e2e/playback_review.py'
s=p.read_text(encoding='utf-8')
s=s.replace('#transcript .message>p', '#transcript .message>p:not(.stage-direction)')
a="        self.start(); self.page.emulate_media(reduced_motion='no-preference')\n        self.page.locator('#cinema-frame').focus(); self.page.keyboard.press('Tab')"
b="        self.page.emulate_media(reduced_motion='no-preference'); self.start()\n        expect(self.page.locator('[data-cinema=auto]')).to_be_enabled()\n        self.page.locator('#cinema-frame').focus(); self.page.keyboard.press('Tab')"
assert s.count(a)==1
s=s.replace(a,b)
p.write_text(s,encoding='utf-8')
if '--tests-only' in sys.argv:
    raise SystemExit(0)
p=root/'public/app.mjs'
s=p.read_text(encoding='utf-8')
# Citation return bookmarks belong only to the drawer that was opened from a quote.
s=s.replace('cinemaDrawer = null;', 'cinemaDrawer = null; citationReturn = null;')
a="if (drawerButton) { director.auto = false; cinemaDrawer = drawerButton.dataset.cinemaDrawer;"
b="if (drawerButton) { citationReturn = null; director.auto = false; cinemaDrawer = drawerButton.dataset.cinemaDrawer;"
assert s.count(a)==1
s=s.replace(a,b)
a=".forEach(el => { el.disabled = true; });"
b=".forEach(el => { el.disabled = true; el.tabIndex = -1; el.setAttribute('aria-disabled', 'true'); });"
assert s.count(a)==1
s=s.replace(a,b)
p.write_text(s,encoding='utf-8')
p=root/'tests/cinema-review.test.mjs'
s=p.read_text(encoding='utf-8')
assert s.count('aria-keyshortcuts="Space Enter"')==1
p.write_text(s.replace('aria-keyshortcuts="Space Enter"','aria-keyshortcuts="Space Enter A"'),encoding='utf-8')
p=root/'docs/ANIMATION_PLAYBACK_REVIEW.md'
s=p.read_text(encoding='utf-8')
s=s.replace('只调整原动画测试17', '另同步原Node角色测试的快捷键声明，并调整原动画测试17')
p.write_text(s,encoding='utf-8')
