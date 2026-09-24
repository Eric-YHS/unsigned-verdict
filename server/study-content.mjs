/** Authored fictional documents from day1-study@75db09b, kept server-side.
 * Full documents appear only on an eligible preview or after collection.
 * They are in-story artifacts, not real historical/legal guidance. */
export const STUDY_DOCUMENT_EDITION = 'day1-study-v1';
export const STUDY_DOCUMENTS = {
  "marriage-copy": {
    "kind": "contract",
    "title": "婚姻财产契约 · 副本",
    "meta": "一八三九年八月 · 于牙买加西班牙镇",
    "body": [
      {
        "text": "立约人：安托瓦内特·科斯韦·梅森（下称「女方」）与爱德华·费尔法克斯·罗切斯特（下称「男方」）。"
      },
      {
        "text": "一、兹因上述婚姻行将缔结，女方名下之",
        "mark": "嫁妆",
        "after": "，计叁万英镑，应于成礼之日即行悉数交付与男方，由其本人收执、支配、处置，不加任何条件，亦不受任何限制。"
      },
      {
        "text": "二、上述款项一经交付，即为男方之绝对财产；女方于婚姻存续期间不得主张、不得过问、不得另行处分。"
      },
      {
        "text": "三、女方名下位于牙买加之产业及其收益，自成礼之日起，一并归男方管理。"
      }
    ],
    "sign": "一八三九年八月 · 于牙买加西班牙镇"
  },
  "father-letter": {
    "kind": "letter",
    "title": "—— 家书 · 残页",
    "meta": "寄往牙买加 · 未署日期",
    "body": [
      {
        "text": "吾儿："
      },
      {
        "text": "事已定下——你去牙买加，娶她。"
      },
      {
        "text": "那边的事都已说妥，你不必再问。"
      },
      {
        "text": "你只管去。"
      }
    ],
    "torn": true
  }
};
export function documentText(doc) {
  return [doc.title, doc.meta, ...doc.body.map(p => (p.text || '') + (p.mark || '') + (p.after || '')), doc.sign].filter(Boolean).join('\n\n');
}
