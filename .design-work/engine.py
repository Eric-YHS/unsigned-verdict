from pathlib import Path

def update(path, pairs):
    p = Path(path); s = p.read_text()
    for old, new in pairs:
        assert old in s, (path, old)
        s = s.replace(old, new)
    p.write_text(s)

p = Path('shared/catalog.mjs'); s = p.read_text()
s = s.replace('export const DAYS = [', 'export const LEGACY_DAYS = [')
s = s.replace('export function placeOpen(location, day, phase) {', '''// Narrative revision is separate from the persisted structural schema.
export const TIMELINE = 'four-day-three-night';
export const DAYS = [
  { ...LEGACY_DAYS[0], text: LEGACY_DAYS[0].text.replace('第五天', '第四天') },
  LEGACY_DAYS[1],
  { ...LEGACY_DAYS[2], text: LEGACY_DAYS[2].text + '明天就是鉴定日。今晚，我还可以追问那支笔与邀请它的人。' },
  LEGACY_DAYS[4],
];
// Unmarked v1 saves retain their original calendar and history. Restart opts in.
export const finalDay = state => state && !state.timeline ? 5 : 4;
export const storyDays = state => finalDay(state) === 5 ? LEGACY_DAYS : DAYS;
export function placeOpen(location, day, phase, endDay = 4) {''')
s = s.replace('export function npcPlace(id, day, phase) {', 'export function npcPlace(id, day, phase, endDay = 4) {')
s = s.replace('day < 5', 'day < endDay'); p.write_text(s)
update('server/engine.mjs', [
 ('import { DAYS, LENSES,', 'import { DAYS, TIMELINE, finalDay, storyDays, LENSES,'),
 ('schemaVersion: 1, id:', 'schemaVersion: 1, timeline: TIMELINE, id:'),
 ('openingBeats(state.day, state.phase)', 'openingBeats(state.day, state.phase, finalDay(state))'),
 ("return !!item && (state.day > item.day || (state.day === item.day && (!item.phase || state.phase === item.phase)));", "if (!item) return false;\n  const releaseDay = finalDay(state) === 5 ? (item.legacyDay ?? item.day) : item.day;\n  return state.day > releaseDay || (state.day === releaseDay && (!item.phase || state.phase === item.phase));"),
 ('npcPlace(id, state.day, state.phase)', 'npcPlace(id, state.day, state.phase, finalDay(state))'),
 ('placeOpen(item.place, state.day, state.phase)', 'placeOpen(item.place, state.day, state.phase, finalDay(state))'),
 ('placeOpen(action.location, state.day, state.phase)', 'placeOpen(action.location, state.day, state.phase, finalDay(state))'),
 ('schemaVersion: state.schemaVersion, id:', 'schemaVersion: state.schemaVersion, ...(state.timeline ? { timeline: state.timeline } : {}), finalDay: finalDay(state), id:'),
 ('day: state.day, phase: state.phase, location: state.location, action,', "day: state.day, phase: state.phase, location: state.location, action,\n    timeline: { finalDay: finalDay(state), playableNights: finalDay(state) - 1 },"),
 ("const allowedTarget = proposal.target === changedNpc || (proposal.strategy === 'isolate' && ((state.day === 3 && proposal.target === 'mary') || (state.day === 4 && proposal.target === 'doctor')));", "const allowedTarget = !(proposal.strategy === 'isolate' && state.day >= finalDay(state)) && (proposal.target === changedNpc || (proposal.strategy === 'isolate' && ((state.day === 3 && proposal.target === 'mary') || (state.day === 4 && proposal.target === 'doctor'))));"),
 ('if (state.day === 5)', 'if (state.day >= finalDay(state))'),
 ('DAYS[state.day - 1].text', 'storyDays(state)[state.day - 1].text'),
 ("if (state.day !== 5 || state.location !== 'parlor') throw new GameError('最终鉴定在第五天的客厅进行。');", "if (state.day !== finalDay(state) || state.phase !== 'day' || state.location !== 'parlor') throw new GameError(`最终鉴定在第${finalDay(state) === 4 ? '四' : '五'}天白昼的客厅进行。`);"),
 ("`${repeat ? '我再次翻看它。' : ''}${item.text}`", "`${repeat ? '我再次翻看它。' : ''}${finalDay(state) === 4 ? item.text.replaceAll('第五天', '第四天') : item.text}`"),
])
update('server/content.mjs', [
 ("subtitle: '请柬先于鉴定书抵达', day: 4,", "subtitle: '请柬先于鉴定书抵达', day: 3, phase: 'night', legacyDay: 4,"),
 ("title: '花园石桌上的信', place: 'garden', day: 4,", "title: '信箱里的往来信件', place: 'garden', day: 3, phase: 'night', legacyDay: 4,"),
 ("信封已经拆开。落款熟悉，称呼亲近。花园里刚刚消失的脚步声，让我想询问他们是什么时候认识的。", "花园入口的信箱里，信封已经拆开。落款熟悉，称呼亲近。Rochester 已沿小路离开，医生还在石桌旁。我可以私下问他：你们是什么时候认识的？"),
])
update('server/save-schema.mjs', [
 ('import { NPC_IDS,', 'import { TIMELINE, finalDay, NPC_IDS,'),
 ('requireValid(uuid(s.id)', "requireValid(optional(s, 'timeline', value => value === TIMELINE));\n  requireValid(s.day <= finalDay(s) && !(s.timeline && s.day === 4 && s.phase === 'night'));\n  requireValid(uuid(s.id)"),
 ('  return s;\n}', "  if (s.timeline) {\n    const validMoment = v => v.day <= 4 && !(v.day === 4 && v.phase === 'night');\n    requireValid(s.messages.every(validMoment) && s.audit.every(v => v.day <= 4));\n    requireValid(s.lastCounterDay === null || s.lastCounterDay <= 4);\n    requireValid(Object.values(s.npcs).every(n => (n.isolatedUntilDay === null || n.isolatedUntilDay <= 4) && n.history.every(validMoment)));\n    requireValid(Object.values(s.testimonies).every(v => v.day <= 4));\n  }\n  return s;\n}"),
 ('Version 1 needs no migration.', 'Version 1 is structurally compatible; optional timeline marks new four-day games. Unmarked saves keep their historical calendar.'),
])
update('server/prompts.mjs', [('5 天推进', '本局日夜时序（最终鉴定日见上下文 timeline.finalDay）推进')])
update('server/scenes.mjs', [('openingBeats(day, phase)', 'openingBeats(day, phase, endDay = 4)'),
 ('  return [];', "  if (phase === 'day' && day === endDay) return [\n    ['narrative', '最后一次会诊。纸已经铺好，我仍可以把自己的话说完。'],\n    ['npc', '在落笔以前，我会听取你的最后陈述。', 'doctor'],\n  ];\n  return [];")])

# Update actual new-game calendar assertions, not adversarial extra-field payloads.
update('tests/engine.test.mjs', [
 ('five-day framework', 'four-day, three-night framework'), ('第五天','第四天'),
 ('i < 8;', 'i < 6;'), ('h.state.day, 5', 'h.state.day, 4'), ('h.state.day < 5','h.state.day < 4'), ('s.day = 5;', 's.day = 4;'),
 ("await h.advance(); await h.advance(); await h.do({ type: 'adjudicate' });", "await h.do({ type: 'adjudicate' });"),
 ("await h.advance(); await h.advance(); assert.equal(availableNpc(h.state, 'mary'), true);", "await h.advance(); assert.equal(h.state.npcs.mary.isolatedUntilDay, null);\n  assert.equal(h.state.day, 4); // No fourth playable night is invented to visit Mary."),
])
for file in ['tests/e2e/smoke.py','tests/e2e/animation.py','tests/e2e/playback_review.py']:
    p = Path(file); s = p.read_text().replace('range(8)', 'range(6)').replace('第五天','第四天').replace('five_days_ending','four_days_ending').replace("'5 天'", "'4 天 3 晚'")
    p.write_text(s)
