const { chromium } = require("/Users/luoxiwen/.workbuddy/binaries/node/workspace/node_modules/playwright");
const path = require("path");

const BASE = "http://127.0.0.1:4173/Day%201-%20consultation/consult.html";
const OUT = "/Users/luoxiwen/Downloads/未签的判决：游戏策划/921版本/outputs";

function box(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { x: r.x, y: r.y, w: r.width, h: r.height, display: cs.display, hidden: el.hidden };
  }, selector);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(300);

  // 1) 开场：player-turn 应真正不可见（computed display: none）
  const pt = await box(page, "#player-turn");
  const back = await box(page, ".back-button");
  const badge = await box(page, ".mode-badge");
  const cont = await box(page, "#continue-button");

  const overlap = !(badge.y >= back.y + back.h || badge.y + badge.h <= back.y);

  const report = {
    playerTurnOpeningDisplay: pt.display,
    backButton: back,
    modeBadge: badge,
    badgeOverlapsBack: overlap,
    continueButton: cont,
    errors
  };
  await page.screenshot({ path: path.join(OUT, "fix-01-opening.png") });

  // 2) 快进到玩家回合，确认输入区此时才出现
  for (let i = 0; i < 7; i += 1) {
    await page.click("#continue-button");
    await page.waitForTimeout(120);
  }
  const pt2 = await box(page, "#player-turn");
  report.playerTurnAtPlayerBeat = pt2.display;
  await page.screenshot({ path: path.join(OUT, "fix-02-player-turn.png") });

  await browser.close();
  console.log(JSON.stringify(report, null, 2));
})();
