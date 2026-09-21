// 第一次会诊场景脚本。Day 1 白天 · 桑菲尔德客厅。
// 节拍类型：
//   narration  旁白（含仆人状态描写）
//   monologue  Bertha 内心独白
//   dialogue   NPC 台词（npc 之间或 npc 对玩家，全部固定脚本）
//   playerturn 玩家回合，由引擎写入后续节拍
//   ending     场景收束按钮
window.CONSULT_SCRIPT = [
  {
    type: "narration",
    text: "上午。壁炉里的火刚升起，窗外的雾还没有散。医生的手提包放在膝上。"
  },
  {
    type: "narration",
    text: "仆人立在门边，双手交叠，目光落在地板上。"
  },
  {
    type: "dialogue",
    speaker: "rochester",
    text: "医生，感谢您来。这是我的妻子 Bertha。她最近状态不太好——时而清醒，时而混乱。我相信您能做出专业的判断。"
  },
  {
    type: "dialogue",
    speaker: "doctor",
    text: "我会尽力的，Rochester 先生。请先让我和夫人谈谈。"
  },
  {
    type: "narration",
    text: "他没有离开，只是退到壁炉旁，看着我们。"
  },
  {
    type: "dialogue",
    speaker: "doctor",
    text: "Bertha 夫人，我听说你有些……困扰。别担心，我会好好照顾你。"
  },
  {
    type: "monologue",
    text: "他看我的眼神——像看一个病例。Rochester 已经跟他讲过他的版本了。"
  },
  {
    type: "playerturn",
    prompt: "你可以开口，也可以沉默——你说与不说、说什么，都会影响医生的判断。"
  },
  {
    type: "narration",
    text: "门边的仆人始终没有抬头。她的手指绞在一起——她听见了每一个字。"
  },
  {
    type: "dialogue",
    speaker: "doctor",
    text: "今天就到这里。明天上午，我们继续。"
  },
  {
    type: "narration",
    text: "脚步声散去。客厅重新只剩下壁炉的声响。"
  },
  {
    type: "monologue",
    text: "光凭我自己的话，没有人会相信我。我需要证据。今晚，我要去找。"
  },
  {
    type: "ending",
    button: "入夜 · 前往书房",
    note: "后续剧情尚未制作：书房那一幕待实现。"
  }
];

// 玩家保持沉默时插入的节拍。
window.CONSULT_SILENT_BRANCH = [
  {
    type: "monologue",
    text: "我没有说话。沉默在客厅里蔓延开来。"
  },
  {
    type: "dialogue",
    speaker: "doctor",
    text: "不愿意说话也没关系。我们有的是时间。"
  }
];

// 玩家开口时，在医生回应与 Rochester 反制之间保持的固定反制话术（脚本兜底）。
window.CONSULT_ROCHESTER_FALLBACK = "医生，别听她的。她又开始编故事了——这是病的征兆。";
