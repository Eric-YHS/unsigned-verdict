from pathlib import Path

# Calendar changes deliberately revise timing contracts, without changing model/security payload tests.
p=Path('server/engine.mjs'); s=p.read_text(); s=s.replace("const releaseDay = finalDay(state) === 5 ? (item.legacyDay ?? item.day) : item.day;\n  return state.day > releaseDay || (state.day === releaseDay && (!item.phase || state.phase === item.phase));", "const legacy = finalDay(state) === 5;\n  const releaseDay = legacy ? (item.legacyDay ?? item.day) : item.day;\n  const releasePhase = legacy && item.legacyDay ? undefined : item.phase;\n  return state.day > releaseDay || (state.day === releaseDay && (!releasePhase || state.phase === releasePhase));"); p.write_text(s)
p=Path('tests/prologue.test.mjs'); s=p.read_text().replace('这五天里','四天三晚里').replace('/5 天/', '/4 天 3 晚/'); p.write_text(s)

p=Path('tests/e2e/smoke.py'); s=p.read_text()
a=s.index('        if not enter: return'); b=s.index('    def speak(self, text):',a)
s=s[:a]+'''        if enter: expect(self.page.locator('#start-form')).to_be_visible()
    def switch_presentation(self):
        toggle = self.page.locator('[data-action=presentation]')
        if not toggle.is_visible():
            self.page.locator('#playback-settings-toggle').click()
        expect(toggle).to_be_visible()
        toggle.click()
    def start(self):
        self.page.locator('#start-form button[type=submit]').click()
        expect(self.page.locator('#main')).to_be_visible()
        if self.page.locator('#cinema').count(): self.switch_presentation()
        expect(self.page.locator('#speech')).to_be_visible()
'''+s[b:]
s=s.replace("self.page.locator('#enter-button').click()", "self.page.locator('#dossier-button').click()")
s=s.replace("to_contain_text('推开这扇门')", "to_contain_text('开始故事')")
p.write_text(s)
for file in ['tests/e2e/animation.py','tests/e2e/playback_review.py']:
    p=Path(file); s=p.read_text().replace("self.page.locator('[data-action=presentation]').click()", 'self.switch_presentation()')
    p.write_text(s)
p=Path('tests/e2e/animation.py'); s=p.read_text()
s=s.replace("['.cinema-shot', '[data-action=presentation]', '[data-action=open-prologue]', '[data-action=export]']", "['.cinema-shot', '#playback-settings-toggle', '[data-action=open-prologue]', '[data-action=export]']")
p.write_text(s)
p=Path('tests/e2e/playback_review.py'); s=p.read_text()
s=s.replace("expect(self.page.locator('[data-action=presentation]')).to_be_focused()", "expect(self.page.locator('#playback-settings-toggle')).to_be_focused()")
s=s.replace("        self.page.keyboard.press('Tab'); expect(self.page.locator('#playback-settings-toggle')).to_be_focused()\n", '')
s=s.replace('source_reference_takes_three_tabs', 'source_reference_takes_two_tabs')
p.write_text(s)

Path('tests/story-alignment.test.mjs').write_text('''import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, applyAction, publicState, completeEvidence, availableNpc } from '../server/engine.mjs';
import { Store } from '../server/store.mjs';
import { validateSavedState, decodeSavedState } from '../server/save-schema.mjs';
import { DAYS, LEGACY_DAYS, TIMELINE, finalDay, storyDays, placeOpen } from '../shared/catalog.mjs';
import { PreviewNarrator } from '../server/narrator.mjs';
import { ScriptedNarrator, testimony, persuade } from './fixtures/narrator.mjs';
import { prologueView } from '../public/prologue.mjs';
import { cinemaPlayerView, frameView } from '../public/cinema.mjs';
import { buildShots } from '../public/cinema-model.mjs';
const preview = new PreviewNarrator();
async function advance(state, count, narrator=preview) { for(let i=0;i<count;i++) state=await applyAction(state,{type:'advance'},narrator); return state; }

test('current calendar is exactly four days and three playable nights', async () => {
  let s=createGame(); const moments=[[s.day,s.phase]];
  for(let i=0;i<6;i++){s=await applyAction(s,{type:'advance'},preview); validateSavedState(s); moments.push([s.day,s.phase]);}
  assert.deepEqual(moments,[[1,'day'],[1,'night'],[2,'day'],[2,'night'],[3,'day'],[3,'night'],[4,'day']]);
  assert.equal(DAYS.length,4); assert.equal(finalDay(s),4); assert.equal(s.timeline,TIMELINE);
  await assert.rejects(applyAction(s,{type:'advance'},preview), /鉴定日/);
  assert.equal(s.revision,6);
});
test('current state rejects a fourth exploratory night and a fifth day', () => {
  for(const [d,p] of [[4,'night'],[5,'day']]){const s=createGame(); s.day=d;s.phase=p; assert.throws(()=>validateSavedState(s));}
});
test('adjudication checks daytime, location and the actual schedule', async () => {
  let s=await advance(createGame(),6);
  await assert.rejects(applyAction({...s,phase:'night'},{type:'adjudicate'},preview),/白昼/);
  await assert.rejects(applyAction({...s,location:'attic'},{type:'adjudicate'},preview),/客厅/);
  const e=await applyAction(s,{type:'adjudicate'},preview); assert.equal(e.ending.id,'fire'); assert.equal(e.day,4); assert.equal(e.phase,'day');
  assert.ok(buildShots(publicState(e)).filter(x=>x.ending).every(x=>x.day===4));
});
test('third-night correspondence and private doctor dialogue complete the connection before judgement', async () => {
  const n=new ScriptedNarrator(); let s=await advance(createGame('ai'),5,n);
  s=await applyAction(s,{type:'move',location:'garden'},n);
  assert.equal(availableNpc(s,'doctor'),true);
  s=await applyAction(s,{type:'investigate',objectId:'private-letter'},n);
  assert.equal(completeEvidence(s,'connection'),false);
  n.enqueue(testimony('connection'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'您和 Rochester 以前就认识吗？',evidenceIds:['connection']},n);
  assert.equal(completeEvidence(s,'connection'),true); validateSavedState(s);
  s=await advance(s,1,n);
  n.enqueue(persuade('connection','doubt'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'请区分旧友的叙述和您的观察。',evidenceIds:['connection']},n);
  n.enqueue(persuade('connection','lucid'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'您能够独立写下自己的判断。',evidenceIds:['connection']},n);
  s=await applyAction(s,{type:'adjudicate'},n); assert.equal(s.ending.id,'proof'); validateSavedState(s);
});
test('final-day isolation cannot make the last conversation inaccessible', async () => {
  const n=new ScriptedNarrator(); let s=await advance(createGame('ai'),6,n);
  s=await applyAction(s,{type:'investigate',objectId:'invitation'},n);
  n.enqueue(testimony('connection'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'请说明请柬上的称呼。',evidenceIds:['connection']},n);
  n.counters.push({strategy:'isolate',target:'doctor',reply:'医生已被支开。',reason:'让他离开。',lens:null,quotedMessageIds:[]});
  n.enqueue(persuade('connection','doubt'));
  s=await applyAction(s,{type:'speak',target:'doctor',text:'请检查您立场的来源。',evidenceIds:['connection']},n);
  assert.equal(s.npcs.doctor.isolatedUntilDay,null); assert.equal(availableNpc(s,'doctor'),true);
  assert.doesNotMatch(s.messages.at(-1).text,/已被支开/); validateSavedState(s);
});
test('unmarked v1 saves keep their original five-day history and raw bytes', async () => {
  const store=new Store(); try {
    const old=createGame(); delete old.timeline; old.day=5; old.messages[0].text=LEGACY_DAYS[0].text;
    store.create('legacy-calendar-test',old); const raw=store.getRaw('legacy-calendar-test').state;
    const read=store.get('legacy-calendar-test'); assert.deepEqual(read,old); assert.equal(finalDay(read),5);
    assert.equal(storyDays(read).length,5); assert.equal(store.getRaw('legacy-calendar-test').state,raw);
    const ended=await applyAction(read,{type:'adjudicate'},preview); assert.equal(ended.day,5);
    const restarted=await applyAction(ended,{type:'restart'},preview); assert.equal(restarted.id,old.id); assert.equal(finalDay(restarted),4); validateSavedState(restarted);
  } finally {store.close();}
});
test('legacy calendar still permits the fourth night while current games do not', async () => {
  const old=createGame(); delete old.timeline; let s=await advance(old,7);
  assert.equal(s.day,4); assert.equal(s.phase,'night'); assert.equal(placeOpen('garden',4,'night',finalDay(s)),true);
  assert.equal(placeOpen('garden',4,'night'),false);
  s=await advance(s,1); assert.equal(s.day,5); validateSavedState(s);
});
test('unknown calendar marker fails validation instead of silently choosing a schedule', () => {
  const s=createGame(); s.timeline='unexpected'; assert.throws(()=>decodeSavedState(JSON.stringify(s),s.revision), e=>e.code==='SAVE_CORRUPT');
});
test('new home has a single start form, optional dossier and no duplicate demo hero', () => {
  const html=prologueView({ready:true}); assert.match(html,/4 天 3 晚/); assert.match(html,/id="start-form"/);
  assert.match(html,/id="enter-button" type="submit"/); assert.match(html,/人物档案（可选）/);
  const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');
  const welcome=app.slice(app.indexOf('function welcome()'),app.indexOf('function locationPanel()'));
  assert.doesNotMatch(welcome,/welcome-copy|hero-art|第五天/); assert.match(welcome,/prologueView/);
});
test('consent and access control are inside the original home, not bypassed by navigation', () => {
  const html=prologueView({ready:true,mode:'ai',requiresAccessCode:true,accessCode:'<secret>',consent:false});
  assert.match(html,/id="consent"[^>]*required/); assert.match(html,/id="access-code"[^>]*required/);
  assert.match(html,/&lt;secret&gt;/); assert.doesNotMatch(html,/value="<secret>"/);
});
test('reading is an auxiliary setting and empty citation control is hidden initially', () => {
  const html=cinemaPlayerView(); assert.match(html,/<details id="playback-settings"/);
  assert.match(html,/连续文字（辅助阅读）/); assert.match(html,/data-cinema-reference[^>]*hidden/);
  assert.match(html,/查看被引用的原话/); assert.match(html,/这不是选择证据/);
});
test('whole-background zoom is removed and story gestures have separate finite animation', () => {
  const css=readFileSync(new URL('../public/cinema.css',import.meta.url),'utf8');
  const camera=css.match(/\\.cinema-camera \\{([^}]+)\\}/)[1]; assert.doesNotMatch(camera,/infinite|animation: cinema-camera/);
  const s=createGame(); const shot=buildShots(publicState(s)).find(x=>x.speaker==='doctor');
  const html=frameView(shot); assert.match(html,/data-staging="event-driven"/); assert.match(html,/class="cinema-writing"/);
  assert.match(css,/pen-hesitate/); assert.match(css,/pen-set-down/);
});
''')

Path('tests/e2e/story_alignment.py').write_text('''"""Product alignment: real navigation/API, no live model calls."""
import json
import sqlite3
import unittest
from pathlib import Path
import smoke
from playback_review import PlaybackReview
from playwright.sync_api import expect

class StoryAlignment(PlaybackReview):
    def test_design_01_one_home_one_click_to_story(self):
        self.load(enter=False)
        expect(self.page.locator('.title-screen')).to_be_visible()
        expect(self.page.locator('#start-form')).to_have_count(1)
        expect(self.page.locator('.welcome,.welcome-copy,.entry-navigation')).to_have_count(0)
        expect(self.page.locator('.game-promise')).to_contain_text('4 天 3 晚')
        expect(self.page.locator('#dossier-button')).to_contain_text('可选')
        self.page.locator('#enter-button').press('Enter')
        expect(self.page.locator('#cinema-frame')).to_be_focused()
        self.assertEqual(self.snapshot()['revision'],0)
        expect(self.page.locator('#dossier-title,#start-form')).to_have_count(0)

    def test_design_02_optional_dossier_never_creates_progress(self):
        self.page.locator('#dossier-button').click()
        expect(self.page.locator('#prologue-tab-bertha')).to_be_focused()
        self.page.locator('#prologue-tab-bertha').press('ArrowRight')
        expect(self.page.locator('#character-title')).to_contain_text('Rochester')
        self.page.locator('#consultation-button').click()
        expect(self.page.locator('#start-form')).to_be_visible()
        if smoke.BRIDGE: self.assertEqual(self.api('/api/session')['status'],401)
        else: self.assertEqual(self.page.evaluate("fetch('/api/session').then(r=>r.status)"),401)
        self.start(); self.assertEqual(self.snapshot()['revision'],0)

    def test_design_03_four_days_three_nights_and_fourth_day_ending(self):
        self.start(); self.finish(); moments=[[1,'day']]
        for _ in range(6):
            self.step_action('[data-action=advance]'); s=self.snapshot(); moments.append([s['day'],s['phase']])
        self.assertEqual(moments,[[1,'day'],[1,'night'],[2,'day'],[2,'night'],[3,'day'],[3,'night'],[4,'day']])
        expect(self.page.locator('[data-action=advance]')).to_have_count(0)
        expect(self.page.locator('.cinema-toolbar')).to_contain_text('第四天')
        self.page.locator('[data-action=adjudicate]').click()
        expect(self.page.locator('.cinema-caption')).to_contain_text('第四天')
        self.finish(); expect(self.page.locator('.ending-paper')).to_contain_text('第四天')
        self.assertEqual(self.snapshot()['phase'],'day')

    def test_design_04_third_night_correspondence_and_doctor_are_reachable(self):
        self.start(); self.finish()
        for _ in range(5): self.step_action('[data-action=advance]')
        self.room('garden'); self.step_action('[data-action=investigate][data-id=private-letter]')
        s=self.snapshot(); self.assertEqual(s['day'],3)
        self.assertTrue(s['npcs']['doctor']['available'])
        ev=next(e for e in s['evidence'] if e['id']=='connection')
        self.assertEqual(ev['status'],'fragment'); self.assertTrue(ev['canAskTestimony'])
        self.assertIsNone(ev['testimony'])
        self.step_action('[data-action=advance]'); self.assertEqual(self.snapshot()['day'],4)

    def test_design_05_citations_appear_only_when_there_is_an_actual_source(self):
        self.start(); expect(self.page.locator('[data-cinema-reference]')).to_be_hidden()
        expect(self.page.locator('#cinema-quote-help')).to_be_hidden()
        self.finish(); self.page.locator('[data-cinema-drawer=people]').click()
        self.page.locator('[data-action=person][data-id=rochester]').click()
        self.page.locator('#speech').fill('请记下我的原话，不要替我改写。')
        self.page.locator('#speak-form button[type=submit]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        self.page.locator('[data-cinema=next]').click()
        expect(self.page.locator('[data-cinema-reference]')).to_be_visible()
        expect(self.page.locator('[data-cinema-reference]')).to_have_text('查看被引用的原话')
        expect(self.page.locator('#cinema-quote-help')).to_contain_text('这不是选择证据')
        self.page.locator('[data-cinema-reference]').click()
        link=self.page.locator('#cinema-quotes [data-quote]').first
        expect(link).to_be_focused(); qid=link.get_attribute('data-quote'); link.press('Enter')
        expect(self.page.locator('#m-'+qid)).to_be_focused()
        self.page.keyboard.press('Escape'); expect(link).to_be_focused()

    def test_design_06_auxiliary_reading_keeps_the_same_save_and_draft(self):
        self.start(); self.finish()
        self.page.locator('#speech').fill('同一个故事，不要丢掉我的草稿。')
        before=self.snapshot()
        expect(self.page.locator('[data-action=presentation]')).to_be_hidden()
        self.page.locator('#playback-settings-toggle').press('Enter')
        expect(self.page.locator('[data-action=presentation]')).to_have_text('连续文字（辅助阅读）')
        self.switch_presentation()
        expect(self.page.locator('#transcript')).to_be_visible()
        expect(self.page.locator('#speech')).to_have_value('同一个故事，不要丢掉我的草稿。')
        self.assertEqual(self.snapshot(),before)
        self.switch_presentation(); self.finish(); self.assertEqual(self.snapshot(),before)

    def test_design_07_background_is_still_while_character_gestures_are_independent(self):
        self.page.emulate_media(reduced_motion='no-preference'); self.start()
        camera=self.page.locator('.cinema-camera')
        first=camera.evaluate('e=>getComputedStyle(e).transform')
        self.page.wait_for_timeout(800)
        self.assertEqual(camera.evaluate('e=>getComputedStyle(e).transform'),first)
        self.assertEqual(camera.evaluate('e=>e.getAnimations().length'),0)
        for _ in range(24):
            if self.page.locator('.cinema-writing').count(): break
            self.page.locator('[data-cinema=next]').click()
        expect(self.page.locator('.cinema-writing')).to_be_visible()
        self.assertTrue(self.page.locator('.writing-pen').evaluate("e=>e.getAnimations().some(a=>a.effect.getTiming().iterations<Infinity)"))
        self.page.locator('[data-cinema=pause]').click()
        self.assertEqual(self.page.locator('#cinema').evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length"),0)
        self.assertEqual(self.snapshot()['revision'],0)

    def test_design_08_home_and_settings_reflow_on_narrow_screens(self):
        for width in [1440,390,320]:
            self.page.set_viewport_size({'width':width,'height':900})
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),width)
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'story-home-320px.png'),full_page=True)
        self.start(); self.page.locator('#playback-settings-toggle').click()
        expect(self.page.locator('[data-action=presentation]')).to_be_visible()
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'),320)
        self.page.screenshot(path=str(smoke.SCREENSHOTS/'story-settings-320px.png'),full_page=True)

    @unittest.skipIf(smoke.BRIDGE,'Legacy cookie and page reload require a real origin')
    def test_design_09_legacy_save_is_explicit_and_restart_uses_the_new_calendar(self):
        self.start(); self.finish(); old=self.snapshot()
        with sqlite3.connect(str(Path(self.temp.name)/'save.sqlite')) as db:
            row=db.execute("SELECT token,state FROM sessions WHERE json_extract(state,'$.id')=?",(old['id'],)).fetchone()
            raw=json.loads(row[1]); raw.pop('timeline'); raw['day']=5; raw['phase']='day'; raw['location']='parlor'
            db.execute('UPDATE sessions SET state=? WHERE token=?',(json.dumps(raw,ensure_ascii=False),row[0]))
        self.load(); self.start(); self.finish()
        expect(self.page.locator('.notice-banner')).to_contain_text('旧版五天存档')
        self.assertEqual(self.snapshot()['day'],5)
        self.page.locator('[data-action=restart]').click()
        expect(self.page.locator('#cinema[data-playing=true]')).to_be_visible()
        new=self.snapshot(); self.assertEqual(new['timeline'],'four-day-three-night'); self.assertEqual(new['finalDay'],4)
        self.assertEqual(new['id'],old['id'])

def load_tests(loader, tests, pattern):
    return unittest.TestSuite(StoryAlignment(name) for name in loader.getTestCaseNames(StoryAlignment) if name.startswith('test_design_'))
if __name__=='__main__': unittest.main(verbosity=2)
''')

p=Path('README.md'); s=p.read_text(); s=s.replace('第五天','第四天').replace('五天','四天三晚').replace('5 天','4 天 3 晚')
s='''> **当前产品规则（2026-09-23）：四天三晚，第四天白昼最终鉴定。** 这次以设计者最新反馈及四天细案为准，替代旧 v3 五天时序。保留四类材料与三种结局，不扩大为第四个可探索夜晚；失败后的夜景属于结局尾声。入口只保留原版庄园首页，人物档案可选。连续文字移到“播放与辅助设置”，不再并列展示两套模式。详见 `docs/STORY_ALIGNMENT.md`。
>
> 未标记时序的旧 v1 存档仍按原五天规则续玩并显示兼容提示，避免改写已发生的台词和进度。重新开始使用新时序；原始记录可先导出。历史审查报告中的旧天数和旧测试统计只记录当时版本，不是当前设计规范。

'''+s; p.write_text(s)
Path('docs/STORY_ALIGNMENT.md').write_text('''# 四天三晚与统一剧情入口

## 本次依据与优先级

2026-09-23 用户转述的设计者反馈明确：4天3晚，不是5天；不需要叠加demo欢迎页；引用含义不清；阅读/动画不应像两款拼接的游戏；整幅背景缩放不足以表现角色演出。
原策划前半部v3为五天，后半部世界观与详细剧情为四天三晚。本次以最新明确确认的四天细案为准，不继续用旧锁版压过最新反馈。不据此推断改成两结局或删掉某位NPC：现有四类材料、三结局及判定规则保留。

## 当前流程

Day1白天客厅初诊，第一夜书房旧信/婚约与见证者；Day2白天同场景继续问询并查看诊察摘要，第二夜阁楼母亲日记后找仆人；Day3白天继续辩论，第三夜花园入口信箱往来信件与医生私下问询；Day4白昼客厅最终辩论/鉴定。最后一天不能再推进到可探索夜晚，失败后的火灾夜景是已结算结局的尾声。
关系材料提前到第三夜，不强制仆人作证，可由玩家主动询问医生确认旧识关系。读到信件不自动产生证词或改变立场。第四天请柬保留为漏过第三夜的补查入口。最终日不施加无法等到次日解除的隔离，以免关掉最后对话；合法反制和真实引文仍保留。

## 一个入口和一套存档

沿用原版庄园首页及人物卷宗素材；开始/继续按钮、必要的AI同意与访问口令直接在首页，不再进入demo的第二张标题页。人物档案是可选入口，查看不会建立或改写存档。查询参数不能跳过口令或同意。
默认剧情演出；连续文字仅在“播放与辅助设置”里提供，用于快速回顾、读屏或不愿逐句观看的用户。它与演出共用同一服务端状态、行动和草稿，不是第二套玩法。既有阅读偏好仍可用。

## 引用与演出

移除始终占位的“本句引用”按钮：无引用时隐藏，有真实引文时显示“查看被引用的原话”，附上下文说明。用途是查看Rochester拿玩家哪句话作了另一种解释，不是选择证据或引用快捷输入。两次Tab可从舞台经自动播放到原话入口，长历史不会增加距离；聚焦原话暂缓自动推进，进入记录聚焦真实来源，关闭后返回原链接。
整幅背景不再循环缩放。保留说话者强调、逐句字幕、发现材料的纸页、Lens前后变化与反制压暗；医生的记录/停笔/放笔使用独立、有限的道具动作，由已提交镜头的立场状态驱动。暂停、减少动态、忙态和后台仍优先。没有自动调查、无付费调用，不用视觉效果伪造未确认的游戏结果。
表现层仍是2D分镜/有限动效；现有复合场景和示意肖像没有完整骨骼与口型素材，不宣称已经是逐帧角色动画或配音动画片。

## 存档兼容

服务端结构仍为schemaVersion1，新局增加已校验的timeline='four-day-three-night'。时序修订和结构版本分开。未标记的历史存档保持五天，不重写历史原话、引用、revision或数据库raw bytes；继续时显示旧版提示，重开明确切到新日历。未知timeline拒绝校验。新局拒绝第五天或第四个探索夜晚；结局的夜景文本不进入可行动日历。

## 验证与范围

保留既有安全、模型输出、幂等、草稿、焦点和存储故障测试；仅按已变更产品契约更新六次时段推进、可选卷宗入口、设置内辅助阅读、两次Tab引用的期望。旧版五天也有独立兼容回归。新增日历、关系材料、最后一天隔离、兼容存档、单入口、引用说明、静止背景/独立动作以及窄屏测试。
最终结果以精确提交的GitHub Actions与PR评论为准，本文不预填通过。未部署生产、读取玩家数据库、调用真实/付费模型或重跑用户电脑上的外部探针。旧设计原稿与历史验收报告不覆盖改写。
''')
p=Path('.github/workflows/ci.yml'); s=p.read_text(); anchor='      - name: Browser tests must not modify tracked files'
assert anchor in s
s=s.replace(anchor, '''      - name: Four-day story and unified entry
        run: python tests/e2e/story_alignment.py
      - name: Four-day story with offline bridge
        run: python tests/e2e/story_alignment.py
        env:
          VERDICT_OFFLINE_BRIDGE: '1'
'''+anchor); p.write_text(s)
