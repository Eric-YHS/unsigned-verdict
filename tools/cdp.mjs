/**
 * cdp.mjs —— 零依赖视觉产出管线（无头 Chrome + DevTools Protocol）
 *
 * 本机没有 PIL / numpy / cv2 / ImageMagick，所以图像处理全部交给浏览器 canvas：
 * 在页面里 drawImage / 调色 / 合成，再用 Runtime.evaluate 把 dataURL 取回来写盘。
 * 只用 Node 22 内置的 fetch 与 WebSocket，不安装任何 npm 包。
 *
 * 用法：
 *   node cdp.mjs shot  <url> <out.png> [--w 1536] [--h 864] [--wait 900] [--full]
 *   node cdp.mjs png   <url> <out.png> --expr "表达式，求值为 dataURL" [--wait 1500]
 *   node cdp.mjs eval  <url> --expr "表达式" [--wait 900]      # 打印 JSON 结果
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!CHROME) throw new Error("找不到 Chrome；请设置 CHROME_BIN");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }

  static async launch({ port = 9333, width = 1536, height = 864 }) {
    const profile = mkdtempSync(join(tmpdir(), "cdp-profile-"));
    const proc = spawn(
      CHROME,
      [
        "--headless=new",
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        ...(process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage"] : []),
        "--hide-scrollbars",
        "--mute-audio",
        "--allow-file-access-from-files",
        "--force-device-scale-factor=1",
        `--window-size=${width},${height}`,
        "about:blank",
      ],
      { stdio: "ignore" }
    );

    let version = null;
    for (let i = 0; i < 80; i += 1) {
      try {
        version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
        break;
      } catch {
        await sleep(150);
      }
    }
    if (!version) {
      proc.kill();
      throw new Error("Chrome DevTools 端口未就绪");
    }

    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });

    const cdp = new CDP(ws);
    cdp.proc = proc;
    cdp.profile = profile;
    cdp.width = width;
    cdp.height = height;
    ws.addEventListener("message", (event) => cdp._dispatch(String(event.data)));
    return cdp;
  }

  _dispatch(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.id != null && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
      else resolve(msg.result);
      return;
    }
    if (msg.method) {
      const set = this.listeners.get(msg.method);
      if (set) for (const fn of set) fn(msg.params);
    }
  }

  once(method) {
    return new Promise((resolve) => {
      const set = this.listeners.get(method) || new Set();
      const fn = (params) => {
        set.delete(fn);
        resolve(params);
      };
      set.add(fn);
      this.listeners.set(method, set);
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  async open(url) {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    this.sessionId = sessionId;
    await this.send("Page.enable", {}, sessionId);
    await this.send("Runtime.enable", {}, sessionId);
    await this.send(
      "Emulation.setDeviceMetricsOverride",
      { width: this.width, height: this.height, deviceScaleFactor: 1, mobile: false },
      sessionId
    );
    const loaded = this.once("Page.loadEventFired");
    await this.send("Page.navigate", { url }, sessionId);
    await Promise.race([loaded, sleep(15000)]);
    return sessionId;
  }

  evaluate(expression) {
    return this.send(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true, allowUnsafeEvalBlockedByCSP: true },
      this.sessionId
    );
  }

  async waitForFonts() {
    await this.evaluate("document.fonts ? document.fonts.ready.then(()=>true) : true");
  }

  async shot(outPath, { full = false } = {}) {
    await this.waitForFonts();
    const result = await this.send(
      "Page.captureScreenshot",
      { format: "png", captureBeyondViewport: full, fromSurface: true },
      this.sessionId
    );
    writeFileSync(outPath, Buffer.from(result.data, "base64"));
    return outPath;
  }

  /** 把页面里某个求值为 dataURL 的表达式取回来写盘（分片传输，避免超长消息） */
  async saveDataUrl(outPath, expression) {
    await this.waitForFonts();
    const head = await this.evaluate(`(() => { window.__png = ${expression}; return window.__png ? window.__png.length : -1; })()`);
    const total = head.result.value;
    if (total < 0) throw new Error("表达式未返回 dataURL: " + JSON.stringify(head.result));
    const CHUNK = 512 * 1024;
    const parts = [];
    for (let off = 0; off < total; off += CHUNK) {
      const slice = await this.evaluate(`window.__png.slice(${off}, ${off + CHUNK})`);
      parts.push(slice.result.value);
    }
    const dataUrl = parts.join("");
    const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    writeFileSync(outPath, Buffer.from(base64, "base64"));
    return outPath;
  }

  async close() {
    try {
      await this.send("Browser.close");
    } catch {
      /* ignore */
    }
    await sleep(200);
    try {
      this.proc.kill("SIGKILL");
    } catch {
      /* ignore */
    }
    try {
      rmSync(this.profile, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }
  return { flags, positional };
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { flags, positional } = parseArgs(rest);
  if (!command) {
    console.error("用法: node cdp.mjs <shot|png|eval> ...");
    process.exit(1);
  }

  const cdp = await CDP.launch({
    port: Number(flags.port || 9333),
    width: Number(flags.w || 1536),
    height: Number(flags.h || 864),
  });

  try {
    await cdp.open(positional[0]);
    await sleep(Number(flags.wait || 900));

    if (command === "shot") {
      await cdp.shot(positional[1], { full: Boolean(flags.full) });
      console.log("saved", positional[1]);
    } else if (command === "png") {
      await cdp.saveDataUrl(positional[1], flags.expr);
      console.log("saved", positional[1]);
    } else if (command === "eval") {
      const result = await cdp.evaluate(flags.expr);
      console.log(JSON.stringify(result.result, null, 2));
    } else {
      throw new Error(`未知命令 ${command}`);
    }
  } finally {
    await cdp.close();
  }
}

export { CDP };

const isEntry =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntry) {
  main().catch((error) => {
    console.error("[cdp] " + error.message);
    process.exit(1);
  });
}
