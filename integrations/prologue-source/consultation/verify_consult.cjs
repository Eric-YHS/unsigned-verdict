const { chromium } = require("/Users/luoxiwen/.workbuddy/binaries/node/workspace/node_modules/playwright");
const fs = require("fs");
const path = require("path");

const BASE = "http://127.0.0.1:4173/Day%201-%20consultation/consult.html";
const OUT = "/Users/luoxiwen/Downloads/未签的判决：游戏策划/921版本/outputs";

async function readState(page) {
  return page.evaluate(() => ({
    speaker: document.querySelector("#speaker").textContent,
    text: document.querySelector("#dialogue-text").textContent,
    sourceTag: document.querySelector("#source-tag").hidden ? "" : document.querySelector("#source-tag").textContent,
    stageSpeaker: document.querySelector("#consult-stage").dataset.speaker,
    continueVisible: !document.querySelector("#continue-button").hidden,
    playerTurnVisible: !document.querySelector("#player-turn").hidden,
    endingVisible: !document.querySelector("#ending-button").hidden
  }));
}

async function advance(page, log, shot) {
  const state = await readState(page);
  log.push(state);
  if (shot) await page.screenshot({ path: path.join(OUT, shot) });
  if (state.continueVisible) {
    await page.click("#continue-button");
    await page.waitForTimeout(140);
  }
  return state;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  });
  const report = { speak: [], silent: [], errors: [] };

  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  page.on("pageerror", (error) => report.errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") report.errors.push(message.text());
  });

  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForTimeout(300);

  await advance(page, report.speak, "consult-01-open.png");
  for (let i = 0; i < 5; i += 1) await advance(page, report.speak);
  await advance(page, report.speak, "consult-02-player-turn.png");

  await page.fill("#player-input", "我没有疯。他要永远把我关在阁楼里。");
  await page.click("#speak-button");
  await page.waitForTimeout(400);
  await advance(page, report.speak, "consult-03-spoke.png");
  await advance(page, report.speak, "consult-04-doctor-reply.png");
  await advance(page, report.speak, "consult-05-rochester-counter.png");
  while (!(await readState(page)).endingVisible) await advance(page, report.speak);
  await advance(page, report.speak, "consult-06-ending.png");

  const second = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  second.on("pageerror", (error) => report.errors.push(String(error)));
  await second.goto(BASE, { waitUntil: "load" });
  await second.waitForTimeout(300);
  for (let i = 0; i < 7; i += 1) await advance(second, report.silent);
  await advance(second, report.silent, "consult-07-silence-turn.png");
  await second.click("#silence-button");
  await second.waitForTimeout(300);
  await advance(second, report.silent, "consult-08-silence-result.png");
  await advance(second, report.silent);

  const mobile = await browser.newPage({ viewport: { width: 844, height: 390 } });
  await mobile.goto(BASE, { waitUntil: "load" });
  await mobile.waitForTimeout(300);
  await mobile.screenshot({ path: path.join(OUT, "consult-09-mobile.png") });

  const choices = await page.evaluate(() => window.sessionStorage.getItem("unsiged.day1.choice"));
  const choicesSilent = await second.evaluate(() => window.sessionStorage.getItem("unsiged.day1.choice"));
  report.sessionChoice = { speakPath: choices, silentPath: choicesSilent };

  await browser.close();
  fs.writeFileSync(path.join(OUT, "consult-checks.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
})();
