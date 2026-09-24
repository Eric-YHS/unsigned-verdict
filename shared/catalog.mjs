/** Public presentation data only. Future evidence contents live on the server. */
export const NPC_IDS = ['doctor', 'mary', 'servant', 'rochester'];
export const MUTABLE_NPCS = ['doctor', 'mary', 'servant'];
export const LENSES = ['madness', 'doubt', 'lucid'];
export const EVIDENCE_IDS = ['motive', 'name', 'heredity', 'connection'];
export const NPCS = {
  doctor: { name: '医生', english: 'THE PHYSICIAN', role: '握着笔的人', symbol: 'Ⅰ', description: '他相信自己的判断是中立的。' },
  mary: { name: '玛丽', english: 'MARY', role: '门外的来访者', symbol: 'Ⅱ', description: '她听得见你，却未必有开门的权力。' },
  servant: { name: '老仆人', english: 'THE WITNESS', role: '沉默的目击者', symbol: 'Ⅲ', description: '有些事，他记得比愿意说出的更多。' },
  rochester: { name: 'Rochester', english: 'THE NARRATOR', role: '另一位叙述者', symbol: 'Ⅳ', description: '他不必改变事实，只要改变别人听见的版本。' },
};
export const LENS_COPY = {
  doctor: {
    madness: { label: '相信丈夫的叙述', expression: '语气笃定，目光停在病历上。', attitude: '他在记录一个病例，还没有听见一个人。' },
    doubt: { label: '开始追问依据', expression: '眉头微蹙，笔尖悬在纸面。', attitude: '他的疑问，第一次不只朝向我。' },
    lucid: { label: '愿意听取我的版本', expression: '放下病历，平视着我。', attitude: '他不再把丈夫的描述当作我的全部。' },
  },
  mary: {
    madness: { label: '理解，却不敢介入', expression: '她压低声音，频频望向门外。', attitude: '她听得见我的话，却还不敢让别人听见。' },
    doubt: { label: '愿意替我传话', expression: '她靠近一些，把手按在门闩上。', attitude: '她不再只是在门外等待。' },
    lucid: { label: '愿意与我站在一起', expression: '她抬起头，没有避开我的目光。', attitude: '她开始把我的未来也放进自己的决定。' },
  },
  servant: {
    madness: { label: '服从宅邸的说法', expression: '他站在阴影里，双手紧握。', attitude: '沉默是他在这所房子里生存的方式。' },
    doubt: { label: '在恐惧中动摇', expression: '他看向楼梯，又转过身来。', attitude: '他开始区分主人的命令与亲眼见过的事。' },
    lucid: { label: '愿意承担作证的风险', expression: '他把钥匙留在了手心之外。', attitude: '这一次，他决定不再旁观。' },
  },
};
export const LOCATIONS = {
  parlor: { name: '客厅', english: 'THE PARLOR', hint: '白天的问询与鉴定', mark: '◇' },
  study: { name: '书房', english: 'THE STUDY', hint: '夜间留下的纸与墨', mark: '▤' },
  corridor: { name: '走廊', english: 'THE CORRIDOR', hint: '总有人经过，也有人停下', mark: '⌁' },
  attic: { name: '阁楼', english: 'THE ATTIC', hint: '我的房间，别人的锁', mark: '⌂' },
  garden: { name: '花园', english: 'THE GARDEN', hint: '第三夜起可以前往', mark: '♧' },
};
export const LEGACY_DAYS = [
  { title: '抵达', subtitle: '他们先讲述了我', text: '车轮停在石子路上。医生带来了纸笔，Rochester 已经替我说完了开场白。第五天，他将决定是否签下那张鉴定书。' },
  { title: '纸上的裂隙', subtitle: '有些签名，不属于记忆', text: '门锁又响了一次。我开始留意这所房子里的纸：信件、契约，还有被别人写下的我的名字。' },
  { title: '继承的沉默', subtitle: '母亲也曾有自己的版本', text: '他们把母亲的命运称作遗传。可在她留下的字里，我看见的是一扇越来越少打开的门。' },
  { title: '谁在握笔', subtitle: '中立，也是一种叙述', text: '明天便是鉴定日。我还有机会问清：那支笔属于医生自己，还是属于邀请他的人。' },
  { title: '未签的判决', subtitle: '今天，谁的版本会留下', text: '客厅的纸已经铺好。我可以继续说，也可以请求医生落下他的决定。没有人能替我保证，哪一种声音会被历史听见。' },
];
// Narrative revision is separate from the persisted structural schema.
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
export function placeOpen(location, day, phase, endDay = 4) {
  if (location === 'study') return phase === 'night' && day < endDay;
  if (location === 'parlor') return phase === 'day';
  if (location === 'garden') return phase === 'night' && day >= 3 && day < endDay;
  return location === 'attic' || location === 'corridor';
}
export function npcPlace(id, day, phase, endDay = 4) {
  if (id === 'mary') return phase === 'night' && day < endDay ? 'attic' : null;
  if (id === 'servant') return 'corridor';
  if (id === 'doctor') return phase === 'day' ? 'parlor' : day >= 3 && day < endDay ? 'garden' : null;
  if (id === 'rochester') return phase === 'day' ? 'parlor' : null;
  return null;
}

// Keep client release diagnostics on the URL already served by older servers.
// Deliberate release identity, shared by the browser and the running process.
export const RELEASE_ID = '2026.09.24.2';
export function releaseStatus(serverRelease) {
  return !serverRelease ? 'unreported' : serverRelease === RELEASE_ID ? 'matched' : 'mismatch';
}
