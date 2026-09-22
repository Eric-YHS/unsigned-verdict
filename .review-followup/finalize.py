from pathlib import Path
import sys
p=Path(sys.argv[1])/'public/app.mjs'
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
