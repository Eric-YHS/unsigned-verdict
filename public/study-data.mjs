/** Day1 author text; document bodies stay on the server. */
export const STUDY = {
  "hotspots": [
    {
      "id": "desk",
      "x": "56%",
      "y": "87%",
      "label": "写字台 · 近景",
      "observe": "抽屉没上锁。最上面压着一份副本——羊皮纸，边角被反复摩挲出暗痕。是那纸婚约。",
      "monologue": "我签过它。可我记不得上面写了什么。",
      "gain": "＋ 物证 · 婚约副本",
      "objectId": "marriage-copy"
    },
    {
      "id": "shelf",
      "x": "43%",
      "y": "22%",
      "label": "高书柜 · 顶层",
      "observe": "顶层塞着一叠没拆的信。最上面一封，落款是他父亲的那种花体字。下缘是撕开的，撕口齐整，不是烂的。",
      "monologue": "……事已定下。定下？谁定的。",
      "gain": "＋ 物证 · 他父亲的来信（残）",
      "objectId": "father-letter"
    },
    {
      "id": "shelves",
      "x": "9.5%",
      "y": "30%",
      "label": "书架 · 左侧",
      "observe": "教区账册，一年一本，摞到齐胸高。翻到最近几年，庄园的估值一年比一年低——废奴之后就没停过。",
      "monologue": "他从不提这些数字。他只提我母亲的事。"
    },
    {
      "id": "cabinet",
      "x": "8.8%",
      "y": "62%",
      "label": "壁柜 · 左下",
      "observe": "他的厚呢外套挂在里面，口袋是空的。",
      "monologue": "他从不让我碰他的东西。今夜，我偏要把这屋子翻一遍。"
    },
    {
      "id": "window",
      "x": "71.5%",
      "y": "28%",
      "label": "窗 · 右侧",
      "observe": "玻璃上凝着水汽。擦开一小块，能看见下面的碎石路——有一段脚印是新的，从侧门一直通到马厩。",
      "monologue": "今晚有人出去过，或者有人回来过。"
    }
  ],
  "targets": [
    {
      "slot": "01",
      "name": "婚约副本",
      "objectId": "marriage-copy"
    },
    {
      "slot": "02",
      "name": "他父亲的来信（残）",
      "objectId": "father-letter"
    }
  ],
  "opening": {
    "target": "书房 · 第一天夜",
    "observe": "他们都在楼上。油灯还亮着——他刚才就坐在这里。趁现在，把这间屋子看过一遍。",
    "monologue": "他在客厅里说的每一个字，医生都记下来了。我一个字都没有。",
    "hint": "点选屋里任何一处开始查看。"
  },
  "credit": {
    "state": "证据待核实，暂不可信",
    "note": "纸上的字说明不了他为什么娶我。要让医生采信，得有一个人肯替这些纸开口；否则他只会说，是我自己写的。"
  }
};
