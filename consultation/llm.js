window.Narrative = (function () {
  "use strict";

  // 默认关闭。真实调用必须由用户配置 endpoint / apiKey / model 后显式启用，
  // 否则所有 NPC 直连回应都走脚本兜底（本地演示，不向界面暴露来源标签）。
  const config = {
    enabled: false,
    endpoint: "",
    apiKey: "",
    model: "gpt-4o-mini"
  };
  const STORAGE_KEY = "unsiged.llm.config";

  const DOCTOR_PERSONA = [
    "你是 1842 年英格兰的一名精神科医生，受 Edward Rochester 邀请到桑菲尔德为其妻 Bertha 做鉴定。",
    "语气：怜悯、克制、带医学权威感；不使用现代词汇；不承认自己是 AI。",
    "初始立场：相信 Rochester 的说法，认为 Bertha 需要被照顾。",
    "约束：一次只说一到两句；不得提前透露后续证据；不得做出最终鉴定结论；不得承认自己被收买。"
  ].join("");

  const ROCHESTER_PERSONA = [
    "你是 Edward Rochester，Bertha 的丈夫。你坚持她有家族遗传的疯病，把她的辩白重新解释为病症。",
    "语气：礼貌、压抑、对医生保持尊重，对 Bertha 冷淡而确定。",
    "约束：一次只说一到两句；不透露经济动机；不承认囚禁；把 Bertha 的发言描述为症状。"
  ].join("");

  const FALLBACK_DOCTOR = "我记下了，夫人。这些说法，我会一并考虑。";
  const FALLBACK_ROCHESTER = "医生，别听她的。她又开始编故事了——这是病的征兆。";

  function isLive() {
    return Boolean(config.enabled && config.endpoint && config.apiKey && config.model);
  }

  function loadConfig() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      Object.assign(config, saved);
    } catch (error) {
      /* 配置不可用时保持脚本兜底 */
    }
  }

  async function request(systemPrompt, userPrompt) {
    const response = await window.fetch(config.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.7,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ]
      })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!text) throw new Error("empty completion");
    return text.trim();
  }

  async function ask(systemPrompt, userPrompt, fallback) {
    if (!isLive()) return { text: fallback, source: "script" };
    try {
      return { text: await request(systemPrompt, userPrompt), source: "live" };
    } catch (error) {
      return { text: fallback, source: "script" };
    }
  }

  function askDoctor(playerText, context) {
    const userPrompt = [
      `场景：第一天上午，桑菲尔德客厅，第一次会诊。Rochester 在场旁听。`,
      `Bertha 对你说了这句话：${playerText}`,
      context && context.note ? `上下文：${context.note}` : "",
      "请以医生的身份回应她。"
    ].filter(Boolean).join("\n");
    return ask(DOCTOR_PERSONA, userPrompt, FALLBACK_DOCTOR);
  }

  function askRochester(playerText) {
    const userPrompt = [
      "场景：第一天上午，桑菲尔德客厅，第一次会诊。医生在场。",
      `Bertha 刚刚说了：${playerText}`,
      "请以 Rochester 的身份对医生反制她。"
    ].join("\n");
    return ask(ROCHESTER_PERSONA, userPrompt, FALLBACK_ROCHESTER);
  }

  loadConfig();

  return { config, isLive, askDoctor, askRochester };
})();
