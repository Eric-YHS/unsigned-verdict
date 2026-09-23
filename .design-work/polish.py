from pathlib import Path
p=Path('tests/day2.test.mjs'); s=p.read_text(); assert 'i<8;' in s; p.write_text(s.replace('i<8;', 'i<6;'))
p=Path('tests/prologue.test.mjs'); s=p.read_text(); assert '/继续已有存档/' in s; p.write_text(s.replace('/继续已有存档/', '/返回首页继续存档/'))
p=Path('public/cinema.mjs'); s=p.read_text(); s=s.replace("const title = shot.ending ? '鉴定之后' : loc === 'parlor'", "const title = shot.ending ? '鉴定之后' : loc === 'parlor' && shot.day === shot.finalDay ? '最终鉴定' : loc === 'parlor'");
s=s.replace('data-phase="${shot.phase}"', 'data-phase="${shot.ending === \'fire\' ? \'night\' : shot.phase}"'); p.write_text(s)
p=Path('public/prologue.css'); p.write_text(p.read_text()+'''\n.prologue .game-promise { flex-wrap: wrap; font-size: .875rem; }\n.prologue .title-screen .mode-note, .prologue .corner-note { font-size: .875rem; }\n.title-start-form .primary-button { margin-top: .25rem; }\n''')
