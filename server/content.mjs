/** Authoring data. Not served to the browser before discovery. */
export const EVIDENCE = {
  motive: {
    title: '经济动机', subtitle: '一桩婚姻，两个版本', day: 1, phase: 'night',
    groups: [['father-letter']], witnesses: ['mary', 'servant'],
    effective: ['doctor', 'mary'],
    content: '父亲的旧信指向一桩事先安排的殖民地婚姻。证人记得，Rochester 来时身无分文。对我而言，这使“为了照顾我”的叙述出现了另一种解释。',
    witnessKnowledge: '玛丽或老仆人记得 Rochester 到来时没有家产，哥哥继承了家业；知道嫁妆使这桩婚姻得以成立。只说自己的见闻，不替玩家做结论。',
    useNotes: '医生可质疑丈夫的经济利益；玛丽可把同情转为介入。单用金钱指控不足以让惧怕失业的仆人改变立场。',
  },
  name: {
    title: '改名真相', subtitle: '被划掉的，只有一个名字吗', day: 1, phase: 'night',
    groups: [['marriage-copy']], witnesses: ['mary', 'servant'],
    effective: ['doctor', 'mary', 'servant'],
    content: '契约副本上的名字与财产条款，被我同证人的记忆放在一起。证人记得改名时律师在场。这并非一份自动证明谁清醒的答案，却使“只是纪念母亲”的说法值得追问。',
    witnessKnowledge: '玛丽和老仆人见过改名那天的律师及签署文件；不记得每条法律细节。不提供现实法律建议。',
    useNotes: '医生关注身份被代写；玛丽关注一个人的声音；仆人可被“只需说出亲眼所见，不独自承担指控”说服。',
  },
  heredity: {
    title: '家族遗传论虚构', subtitle: '母亲的房门，曾经怎样关上', day: 2, phase: 'night',
    groups: [['mother-journal', 'medical-notes']], witnesses: ['mary', 'servant'],
    effective: ['doctor', 'mary', 'servant'],
    content: '母亲日记的时间线与诊察摘要放在一起，呈现了禁闭之后的恶化。证人的记忆补上了她被隔离的经历。我可以质疑“遗传决定命运”，却不能把日记当作现代医学诊断。',
    witnessKnowledge: '玛丽记得母亲被禁闭和隔离后的恶化；老仆人知道当时照料与来信被限制。二人都可提供替代证词，玛丽被隔离时不形成死路。',
    useNotes: '医生被要求区分观察与转述；盟友可把两代女性的禁闭联系起来。不得宣称现实精神疾病都由禁闭或遗传单因造成。',
  },
  connection: {
    title: 'Rochester—医生关系', subtitle: '请柬先于鉴定书抵达', day: 3, phase: 'night', legacyDay: 4,
    groups: [['invitation'], ['private-letter']], witnesses: ['mary', 'servant', 'doctor'],
    effective: ['doctor', 'mary', 'servant'],
    content: '来往信件或请柬呈现了两人的旧交。对话印证了邀请的来由。我可以要求医生审视自己的立场，而不必宣称知道他心里的一切。',
    witnessKnowledge: '老仆人见过私下会面；玛丽知道医生是旧识；医生可承认此前认识 Rochester，但不必承认判断已被收买。',
    useNotes: '对医生应邀请独立审视，不强制羞辱即逆转；盟友可意识到只靠鉴定人并不可靠。',
  },
};
export const OBJECTS = {
  'window': { title: '窗与门锁', place: 'attic', day: 1, evidence: null, text: '雨水沿着玻璃滑下。门锁在外面；窗上的倒影却只属于我。' },
  'blank-verdict': { title: '未签的鉴定书', place: 'parlor', day: 1, evidence: null, text: '姓名栏已经写好，签名处却还是空白。第五天，他们会在这里决定怎样称呼我。' },
  'father-letter': { title: '父亲的旧信', place: 'study', day: 1, phase: 'night', evidence: 'motive', text: '“你哥哥将继承家业……殖民地的那桩婚事，是另一条出路。”信到这里折起。出路是给谁的？我还需要一个记得当时情形的人。' },
  'marriage-copy': { title: '婚约副本', place: 'study', day: 1, phase: 'night', evidence: 'name', text: '旧名字旁留着一道墨痕。新名字、律师的见证栏、财产条款挤在同一页上。谁在签字那天看见了这张纸？' },
  'mother-journal': { title: '母亲的日记', place: 'attic', day: 2, phase: 'night', evidence: 'heredity', text: '“今天也没有人来。门外说，这是为了我的安宁。”后面的字越来越短。我想把这些日期与医生依据的记录放在一起。' },
  'medical-notes': { title: '诊察记录摘要', place: 'parlor', day: 2, evidence: 'heredity', text: '“家族倾向”四字下面，来源一栏写着家属转述。没有母亲被禁闭之前的独立观察。这份摘要需要与她的日记、目击者的经历相互追问。' },
  'invitation': { title: '手提包旁的请柬', place: 'parlor', day: 4, evidence: 'connection', text: '“亲爱的老朋友……”日期在正式邀请鉴定之前。医生与 Rochester 的相识，似乎比他在客厅里告诉我的更早。' },
  'private-letter': { title: '信箱里的往来信件', place: 'garden', day: 3, phase: 'night', legacyDay: 4, evidence: 'connection', text: '花园入口的信箱里，信封已经拆开。落款熟悉，称呼亲近。Rochester 已沿小路离开，医生还在石桌旁。我可以私下问他：你们是什么时候认识的？' },
};
export const AMBIENCE = {
  parlor: '客厅的钟走得很响。我坐在他们对面，试着让自己的声音不被笔尖盖住。',
  study: '抽屉留着一条细缝。这里保存了许多决定，却很少保存被决定的人的声音。',
  corridor: '我在走廊停下。脚步声有时意味着危险，有时意味着一个可能停下来的人。',
  attic: '我回到阁楼。这里的每件东西都熟悉，只有明天会怎样还不属于我。',
  garden: '夜色压低了树影。我听得见碎石上的脚步，听不见别人的心。',
};
export const ENDINGS = {
  proof: {
    title: '未落下的签名', subtitle: '成功证明 · 一个被记录的版本',
    text: '医生收起了笔。“至少，我不能把他的叙述当作你的诊断。”他拒绝签字，也愿意为我离开作证。我终于有机会把自己的名字写在自己的版本里。\n\n可这并不保证后世会照着它讲述。也许另一部书里，我仍是阁楼里的疯女人。此刻，我的声音被听见了；叙事权的争夺却没有就此结束。',
  },
  escape: {
    title: '无人签收的自由', subtitle: '逃跑无证明 · 一个离开的版本',
    text: '门在夜里打开了。有人承担了替我留下这道缝的风险。医生仍签下了那张纸，没有人为我在英格兰正名。\n\n我走出了阁楼，却没有走进他们认可的记录。我的故事与我一起离开，消失在他们看不见的路上。自由与被相信，原来不是同一件事。',
  },
  fire: {
    title: '灰烬中的声音', subtitle: '失败放火 · 一个被改写的版本',
    text: '医生签了字。门在我面前合上，他们把永远说成照料。今夜，阁楼里升起了火光。那是我在这个故事里最后一次不经允许的发声。\n\n后来，人们把这一夜叫作“疯女人纵火”。我的反抗再次被装进他们准备好的词里。这不是关于谁答对了的结算，而是一个声音没有获得出口的命运。',
  },
};
export const PERSONAS = {
  doctor: '医学权威，受男性丈夫及社交旧识影响，自认中立。初始相信 Rochester；可以不改变，亦可逐步质疑与拒签。回应必须与最终生效的 Lens 一致。',
  mary: '理解 Bertha 的处境，但地位弱、怕被隔离。初始理解不等于愿意冒险。可在证据与具体求助下从倾听到传话再到帮逃。',
  servant: '记得宅邸往事但担心失业和惩罚。经济指控本身不说服他；对目击事实、有限责任、共同处境的具体表达更可能有效。',
  rochester: '压制性叙述者，不可说服。提供替代解释而非判断玩家真假；引用真实玩家历史，把证据重新框定成关怀、惯例或医学观察。不要宣布客观真相。',
};
