/** Authored scene openings, not model judgements. Day 1 adapts the reviewed
 * consultation/consult-script.js (PR #2); Day 2 is newly authored from the
 * requested daytime consultation / nighttime diary-and-servant sequence. */
export function openingBeats(day, phase, endDay = 4) {
  if (phase === 'day' && day === 1) return [
    ['narrative', '上午。壁炉里的火刚升起，窗外的雾还没有散。医生的手提包放在膝上。'],
    ['narrative', '仆人立在门边，双手交叠，目光落在地板上。'],
    ['narrative', 'Rochester 先向医生介绍：“医生，感谢您来。这是我的妻子 Bertha。她最近状态不太好——时而清醒，时而混乱。我相信您能做出专业的判断。”'],
    ['npc', '我会尽力的，Rochester 先生。请先让我和夫人谈谈。', 'doctor'],
    ['narrative', '他没有离开，只是退到壁炉旁，看着我们。'],
    ['npc', 'Bertha 夫人，我听说你有些……困扰。别担心，我会好好照顾你。', 'doctor'],
    ['narrative', '他看我的眼神——像看一个病例。Rochester 已经跟他讲过他的版本了。我的话，还没有被写下。'],
  ];
  if (phase === 'day' && day === 2) return [
    ['narrative', '第二天上午。同一间客厅，同一把椅子。医生把记录翻到新的一页，Rochester 仍在壁炉旁。昨夜有没有找到、问到什么，只有我自己清楚。'],
    ['npc', 'Bertha，你丈夫说你有时会混乱。你今天觉得自己怎样？', 'doctor'],
    ['narrative', '医生的笔记摘要放在手提包旁。我可以先看一眼，也可以把昨夜找到的文件和证人说过的话分开讲给他听。纸上的话还不是他的判断。'],
  ];
  if (phase === 'night' && day === 1) return [
    ['narrative', '脚步声散去。客厅重新只剩下壁炉的声响。我回到阁楼；玛丽来到门口。今晚，书房里的旧信和婚约副本可以查找，走廊也可能有人愿意停下来。'],
  ];
  if (phase === 'night' && day === 2) return [
    ['narrative', '第二夜。我回到阁楼，旧木箱的布套露出一角。我想找找母亲留下的纸页，再去走廊问老仆人：当年的门，是怎样关上的？'],
  ];
  if (phase === 'day' && day === endDay) return [
    ['narrative', '最后一次会诊。纸已经铺好，我仍可以把自己的话说完。'],
    ['npc', '在落笔以前，我会听取你的最后陈述。', 'doctor'],
  ];
  return [];
}
