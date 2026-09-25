/* Day 3 · 白天 · 会诊 —— 大模型通道（预留接口）
 * 无框架、IIFE。**默认关闭**：配置齐全并显式启用之前，一切都走 consult.js 的脚本兜底。
 *
 * 为什么单独开一个文件：医生的立场按设计是**由模型判断**的，不是本地数数。
 * 脚本那套「齐备了几条 → insane/wavering/believes」只是**兜底**，不是最终口径。
 * 所以这里把两件事分开留了口子：
 *
 *   Narrative.judgeStance(ctx)        → { stance, source }   立场由模型判断
 *   Narrative.askDoctor(text, ctx)    → { text, source }     医生怎么说
 *   Narrative.askRochester(text, ctx) → { text, source }     他如何反制
 *
 * consult.js 的约定（改引擎时别破坏）：
 *   · 三个函数都可能不存在（llm.js 没加载）→ 引擎必须照常跑脚本兜底；
 *   · 返回值里的 source 只用于调试，**绝不上界面**；
 *   · stance 只在引擎内部择台词用，界面上没有进度条、没有标签。
 *
 * ctx（由 consult.js 组装，模型据此判断，不要在这边另算一遍）：
 *   {
 *     eyebrow:  "第三天 · 上午 · 客厅",
 *     stance:   "insane" | "wavering" | "believes",   // 当前立场（首次是脚本兜底值）
 *     credible: ["结婚动机", "母亲疯癫的真相"],        // 已齐备（物证＋证词）的取证方向
 *     lacking:  ["结婚动机"],                          // 有物证但缺证词的
 *     found:    ["婚约副本", "父亲的来信（残）"],       // 在册物证的名字
 *     argued:   ["money"],                             // 本轮已经谈过的论点
 *     note:     "…"                                    // 其它补充
 *   }
 */
window.Narrative = (function () {
  "use strict";

  /* 与 Day 1 会诊共用同一份配置（同一个 localStorage 键）：设一次，全剧通用 */
  const config = {
    enabled: false,
    endpoint: "",
    apiKey: "",
    model: "gpt-4o-mini",
  };
  const STORAGE_KEY = "unsiged.llm.config";

  const DOCTOR_PERSONA = [
    "你是 1842 年英格兰的一名精神科医生，受 Edward Rochester 邀请到桑菲尔德为其妻 Bertha 做鉴定。这是第三天上午的第三次会诊。",
    "语气：怜悯、克制、带医学权威感；不使用现代词汇；不承认自己是 AI。",
    "你相信自己是个中立裁判，但事实上受了 Rochester 的社交与招待影响——**你自己没有意识到这一点**。",
    "约束：一次只说一到两句；不得提前透露后续证据；不得做出最终鉴定结论；",
    "不得承认自己被收买；不得主动自曝立场不中立；不得否认与 Rochester 是旧识（但要把这说成体面与平常）。",
    "把 Bertha 的辩白当成症状来记录，是你此刻最自然的反应；只有在证据齐备（物证＋证词都在）时你才会动摇。",
  ].join("");

  const ROCHESTER_PERSONA = [
    "你是 Edward Rochester，Bertha 的丈夫。你坚持她有家族遗传的疯病，把她的辩白重新解释为病症。",
    "语气：礼貌、压抑、对医生保持尊重，对 Bertha 冷淡而确定。今天你坐得离医生更近了。",
    "约束：一次只说一到两句；不透露经济动机；不承认囚禁；把 Bertha 的发言描述为症状。",
  ].join("");

  const STANCE_RUBRIC = [
    "立场只有三档，按证据是否齐备判断：",
    "insane   —— 她的话一律按症状处理。没有任何一条证据同时具备物证与证词。",
    "wavering —— 恰好一条证据物证与证词齐备，你开始动摇，但你还在替 Rochester 找解释。",
    "believes —— 两条及以上齐备，你无法再替 Rochester 解释，但你不肯说出口。",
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
      Object.assign(config, JSON.parse(raw));
    } catch (error) {
      /* 配置不可用时保持脚本兜底 */
    }
  }

  async function request(systemPrompt, userPrompt, temperature) {
    const response = await window.fetch(config.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: typeof temperature === "number" ? temperature : 0.7,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const text =
      data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!text) throw new Error("empty completion");
    return text.trim();
  }

  async function ask(systemPrompt, userPrompt, fallback, temperature) {
    if (!isLive()) return { text: fallback, source: "script" };
    try {
      return { text: await request(systemPrompt, userPrompt, temperature), source: "live" };
    } catch (error) {
      return { text: fallback, source: "script" };
    }
  }

  /* ctx → 一段给模型看的现场（物证 + 证词两条线分开写，"缺证词"这个事实必须让它看见）*/
  function contextBlock(ctx) {
    ctx = ctx || {};
    const credible = ctx.credible && ctx.credible.length ? ctx.credible.join("、") : "（无）";
    const lacking = ctx.lacking && ctx.lacking.length ? ctx.lacking.join("、") : "（无）";
    const found = ctx.found && ctx.found.length ? ctx.found.join("、") : "（无）";
    return [
      `场景：${ctx.eyebrow || "第三天 · 上午 · 客厅"}。Rochester 在场旁听。`,
      `她手上的物证：${found}`,
      `物证与证词齐备、你不得不承认的：${credible}`,
      `只有物证、还没有人替它开口的：${lacking}`,
      ctx.argued && ctx.argued.length ? `她已经谈过的：${ctx.argued.join("、")}` : "",
      ctx.note ? `补充：${ctx.note}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  /* ── 立场：由模型判断（脚本兜底在 consult.js 里，不在这边）── */
  async function judgeStance(ctx) {
    const fallback = (ctx && ctx.stance) || "insane";
    if (!isLive()) return { stance: fallback, source: "script" };
    try {
      const text = await request(
        ["你在为一部 19 世纪哥特叙事游戏做裁判。", STANCE_RUBRIC, "只回答一个词：insane、wavering 或 believes。不要解释。"].join("\n"),
        contextBlock(ctx) + "\n\n这位医生此刻是哪一档？",
        0
      );
      const m = String(text).toLowerCase().match(/insane|wavering|believes/);
      return { stance: m ? m[0] : fallback, source: m ? "live" : "script" };
    } catch (error) {
      return { stance: fallback, source: "script" };
    }
  }

  /* ── 医生怎么说 ── */
  function askDoctor(playerText, ctx) {
    const userPrompt = [
      contextBlock(ctx),
      `Bertha 对你说：${playerText}`,
      "她已经说出的这些话，你听到的是辩解，还是症状？请以医生的身份回应她。",
    ].join("\n\n");
    return ask(DOCTOR_PERSONA, userPrompt, FALLBACK_DOCTOR);
  }

  /* ── 他如何反制 ── */
  function askRochester(playerText, ctx) {
    const userPrompt = [
      contextBlock(ctx),
      `Bertha 刚刚说了：${playerText}`,
      "请以 Rochester 的身份，对医生反制她。",
    ].join("\n\n");
    return ask(ROCHESTER_PERSONA, userPrompt, FALLBACK_ROCHESTER);
  }

  loadConfig();

  return { config, isLive, judgeStance, askDoctor, askRochester };
})();
