"""Adapt obsolete visual assertions to the actual hierarchical character stage."""
from pathlib import Path
import subprocess
p=Path('public/cinema.mjs');s=p.read_text()
old='<div class="cinema-camera">${characterStageView(shot)}</div>'
assert s.count(old)==1
p.write_text(s.replace(old,'<div class="cinema-camera location-${loc}">${characterStageView(shot)}</div>'))
p=Path('tests/story-alignment.test.mjs')
assert subprocess.check_output(['git','hash-object',str(p)],text=True).strip()=='974339ccbf63168541a16fcd5c4cafd3addfad70'
s=p.read_text()
old='  const html=frameView(shot); assert.match(html,/data-staging="event-driven"/); assert.match(html,/class="cinema-writing"/);\n  assert.match(css,/pen-hesitate/); assert.match(css,/pen-set-down/);'
new='''  const html=frameView(shot); assert.match(html,/data-staging="event-driven"/);
  assert.match(html,/data-rig-actor="doctor"/); assert.match(html,/data-performance="write"/);
  assert.match(html,/data-bone="upperR"/); assert.match(html,/data-bone="lowerR"/);
  assert.match(html,/data-bone="handR"/); assert.match(html,/data-hand-prop="L"/);
  assert.doesNotMatch(html,/class="cinema-writing"|class="cinema-actor"|class="cinema-ensemble"/);
  // Finite IK gestures and the held pen/book are dynamically verified in
  // character-animation.test.mjs and both real-browser suites, not CSS names.'''
assert s.count(old)==1
p.write_text(s.replace(old,new))
