from pathlib import Path
p=Path('public/character-stage.mjs');s=p.read_text();old='${Math.floor(ms/24)}:${speaking}:${revealed}:${reduced}'
assert s.count(old)==1
p.write_text(s.replace(old,"${ms===this.duration?'end':Math.floor(ms/24)}:${speaking}:${revealed}:${reduced}"))
p=Path('tests/stage-review.test.mjs');s=p.read_text();s=s.replace('import { characterStageView }', 'import { characterStageView, CharacterStage }')
s+='''

test('adaptive timing: final pose is painted even within the same 24ms throttle bucket',()=>{
  const svg={dataset:{}};
  const rig=Object.assign(Object.create(CharacterStage.prototype),{svg,duration:1960,actors:[],pov:null,last:null});
  rig.paint(1950);assert.equal(svg.dataset.motionTime,'1950');
  rig.paint(1960);assert.equal(svg.dataset.motionTime,'1960');
  rig.paint(2000);assert.equal(svg.dataset.motionTime,'1960');
});
'''
p.write_text(s)
p=Path('docs/STAGE_REVIEW_FIXES.md');p.write_text(p.read_text()+'\n自适应时长的终帧不受 24ms 绘制节流桶吞掉：新增 1950→1960ms 同桶终帧回归，保留原浏览器精确结束时刻与零待执行 RAF 断言。\n')
print('Final adaptive-duration frame is never throttled away')
