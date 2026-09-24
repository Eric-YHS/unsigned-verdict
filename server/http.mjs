import { RELEASE_ID } from '../shared/release.mjs';
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { serveStatic } from './static.mjs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAction, createGame, GameError, publicState, inspectObject } from './engine.mjs';
import { requestHash } from './store.mjs';
import { journalMarkdown } from './journal.mjs';
import { validateActionEnvelope } from '../shared/schema.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.jpg': 'image/jpeg', '.avif': 'image/avif', '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const hash = str => createHash('sha256').update(str).digest();
const safeEqual = (a, b) => timingSafeEqual(hash(a), hash(b));
function cookieToken(req) {
  const match = (req.headers.cookie || '').match(/(?:^|;\s*)verdict_session=([a-f0-9]{64})(?:;|$)/);
  return match?.[1] ?? null;
}
function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text) });
  res.end(res.req?.method === 'HEAD' ? undefined : text);
}
async function bodyJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new GameError('请使用 JSON 请求。', 415);
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw new GameError('请求内容过长。', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new GameError('JSON 请求格式无效。'); }
}
const API_METHODS = {
  '/api/health': ['GET', 'HEAD'], '/api/session': ['GET', 'HEAD', 'POST', 'DELETE'],
  '/api/object': ['GET', 'HEAD'], '/api/action': ['POST'], '/api/export': ['GET', 'HEAD'], '/api/session/backup': ['GET', 'HEAD'],
};
export class RateLimiter {
  constructor(limit, windowMs) { this.limit = limit; this.windowMs = windowMs; this.entries = new Map(); }
  retryAfter(key, now = Date.now()) { return Math.max(1, Math.ceil(((this.entries.get(key)?.until ?? now + this.windowMs) - now) / 1000)); }
  take(key, now = Date.now()) {
    // Bound idle entries without a persistent timer.
    if (this.entries.size >= 10000) {
      for (const [k, v] of this.entries) if (v.until <= now) this.entries.delete(k);
      if (!this.entries.has(key) && this.entries.size >= 10000) return false;
    }
    let entry = this.entries.get(key);
    if (!entry || now >= entry.until) entry = { count: 0, until: now + this.windowMs };
    if (entry.count >= this.limit) return false;
    entry.count += 1; this.entries.set(key, entry); return true;
  }
}
export function createApplication({ store, narrator, config, rateLimits = true }) {
  const busy = new Set();
  const attempts = new RateLimiter(20, 60_000);
  const rate = config.rate || {};
  const creations = new RateLimiter(rate.creates ?? 60, 3_600_000);
  const reads = new RateLimiter(rate.session ?? 240, 60_000);
  const ipRequests = new RateLimiter(rate.ip ?? 2400, 60_000);
  const healthReads = new RateLimiter(rate.health ?? 120, 60_000);
  const globalAi = new RateLimiter(120, 60_000);
  const globalCreates = new RateLimiter(rate.globalCreates ?? 200, 3_600_000);
  const cookieOptions = `HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${config.secureCookie ? '; Secure' : ''}`;
  const clearCookie = res => res.setHeader('Set-Cookie', `verdict_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${config.secureCookie ? '; Secure' : ''}`);
  const requireState = (state, res) => {
    if (!state) { clearCookie(res); throw new GameError('尚未开始，或存档已过期。请重新开始。', 401, 'SESSION_EXPIRED'); }
    return state;
  };
  const limit = (limiter, key, message) => {
    if (rateLimits && !limiter.take(key)) {
      const error = new GameError(message, 429); error.retryAfter = limiter.retryAfter(key); throw error;
    }
  };
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if (config.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      if (server.draining) throw new GameError('服务正在重启，请稍后再试。', 503, 'SERVER_DRAINING');
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      const ip = req.socket.remoteAddress || 'unknown'; // No blind trust in X-Forwarded-For.
      if (path.startsWith('/api/')) {
        const methods = API_METHODS[path];
        if (!methods) throw new GameError('未找到这个接口。', 404);
        if (!methods.includes(req.method)) { res.setHeader('Allow', methods.join(', ')); throw new GameError('不支持此请求方式。', 405); }
        const method = req.method === 'HEAD' ? 'GET' : req.method;
        if (method !== 'GET') {
          if (req.headers['x-requested-with'] !== 'UnsignedVerdict') throw new GameError('请求来源未通过检查。', 403);
          const expected = config.publicOrigin || `http://${req.headers.host}`;
          if (req.headers.origin && req.headers.origin !== expected) throw new GameError('不接受其他网站发起的游戏操作。', 403);
          if (req.headers['sec-fetch-site'] === 'cross-site') throw new GameError('不接受跨站请求。', 403);
          // Block DNS rebinding in local development.
          if (!config.production) {
            const hostname = new URL(`http://${req.headers.host}`).hostname;
            if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) throw new GameError('本地模式仅接受本机访问；公开部署请配置 PUBLIC_ORIGIN。', 403);
          }
        }
        if (path === '/api/health') {
          limit(healthReads, ip, '健康检查请求较多，请稍后再试。');
          return json(res, 200, { status: 'ok', release: RELEASE_ID, mode: narrator.mode, requiresAccessCode: !!config.accessCode, retentionDays: 7, actionTimeoutMs: config.actionTimeoutMs ?? 30000 });
        }
        const token = cookieToken(req);
        // Only authenticated sessions get a separate bucket; forged cookies cannot bypass IP limits.
        const row = token ? store.getRaw(token) : null;
        limit(ipRequests, ip, '同一出口的请求较多，请稍后再试。');
        limit(reads, row ? `session:${token}` : `anonymous:${ip}`, '请求较多，请稍后再试。');
        // Recovery and deletion must work even if JSON/schema validation fails.
        if (path === '/api/session' && method === 'DELETE') {
          if (busy.has(token)) throw new GameError('当前对话仍在处理，请在完成后删除存档。', 409, 'ACTION_BUSY');
          if (token) store.delete(token);
          clearCookie(res); return json(res, 200, { deleted: true });
        }
        if (path === '/api/session/backup') {
          requireState(row, res);
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store',
            'Content-Disposition': 'attachment; filename="unsigned-verdict-recovery.txt"', 'Content-Length': Buffer.byteLength(row.state) });
          return res.end(req.method === 'HEAD' ? undefined : row.state);
        }
        let state = token ? store.get(token) : null;
        if (path === '/api/session' && method === 'POST') {
          const body = await bodyJson(req);
          if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).some(k => k !== 'accessCode')) throw new GameError('开始请求格式无效。');
          if (state) return json(res, 200, publicState(state));
          limit(creations, ip, '新建存档请求较多，请稍后再试。');
          limit(globalCreates, 'global', '新建存档请求较多，请稍后再试。');
          if (config.accessCode && (typeof body.accessCode !== 'string' || !safeEqual(body.accessCode, config.accessCode))) throw new GameError('访问口令不匹配。', 401);
          const freshToken = randomBytes(32).toString('hex');
          state = createGame(narrator.mode); store.create(freshToken, state);
          res.setHeader('Set-Cookie', `verdict_session=${freshToken}; ${cookieOptions}`);
          return json(res, 201, publicState(state));
        }
        requireState(state, res);
        if (path === '/api/object') return json(res, 200, inspectObject(state, url.searchParams.get('id')));
        if (path === '/api/session' && method === 'GET') return json(res, 200, publicState(state));
        if (path === '/api/export' && method === 'GET') {
          const format = url.searchParams.get('format') || 'json';
          if (!['json', 'markdown'].includes(format)) throw new GameError('不支持的导出格式。');
          if (format === 'markdown') {
            const text = journalMarkdown(publicState(state));
            res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store',
              'Content-Disposition': 'attachment; filename="unsigned-verdict-journal.md"', 'Content-Length': Buffer.byteLength(text) });
            return res.end(req.method === 'HEAD' ? undefined : text);
          }
          res.setHeader('Content-Disposition', 'attachment; filename="unsigned-verdict-journal.json"');
          return json(res, 200, { exportedAt: new Date().toISOString(), source: 'unsigned-verdict-v3', ...publicState(state) });
        }
        if (path === '/api/action' && method === 'POST') {
          let body;
          try { body = validateActionEnvelope(await bodyJson(req)); }
          catch (error) { if (error instanceof GameError) throw error; throw new GameError(error.message); }
          state = requireState(store.get(token), res); // Recheck after awaiting the request body.
          const digest = requestHash(body);
          if (store.replay(token, body.requestId, digest)) return json(res, 200, publicState(requireState(store.get(token), res)));
          if (busy.has(token)) throw new GameError('这一轮对话正在进行；请在回应结束后继续。', 409, 'ACTION_BUSY');
          if (body.expectedRevision !== state.revision) throw new GameError('存档已在另一页更新。请同步后继续。', 409, 'REVISION_CONFLICT');
          if (body.action.type === 'speak') {
            limit(attempts, token, '对话请求较多，请稍后再试。');
            limit(globalAi, 'global', '对话请求较多，请稍后再试。');
          }
          busy.add(token);
          try {
            const next = await applyAction(state, body.action, narrator, { signal: AbortSignal.timeout(config.actionTimeoutMs ?? 30000) });
            store.commit(token, next, state.revision, body.requestId, digest);
            return json(res, 200, publicState(next));
          } finally { busy.delete(token); }
        }
        throw new GameError('未找到这个接口。', 404);
      }
      if (!['GET', 'HEAD'].includes(req.method)) { res.setHeader('Allow', 'GET, HEAD'); throw new GameError('不支持此请求方式。', 405); }
      // Explicit allowlist: no source, .env, database, prompt, or directory traversal exposure.
      let file;
      if (path === '/' || path === '/index.html') file = resolve(ROOT, 'public/index.html');
      else if (path === '/shared/catalog.mjs') file = resolve(ROOT, 'shared/catalog.mjs');
      else if (path === '/shared/release.mjs') file = resolve(ROOT, 'shared/release.mjs');
      else {
        let decoded;
        try { decoded = decodeURIComponent(path); } catch { throw new GameError('路径无效。'); }
        file = resolve(ROOT, 'public', `.${decoded}`);
        if (!file.startsWith(resolve(ROOT, 'public') + sep) || !["/study.mjs", "/study-data.mjs", "/study.css", "/assets/study/room.jpg", "/character-motion.mjs", "/character-stage.mjs", "/cinema.mjs", "/cinema-model.mjs", "/cinema.css", "/request.mjs", "/scenes.mjs", "/scenes.css", "/app.mjs", "/styles.css", "/favicon.svg", "/prologue.mjs", "/prologue.css", "/assets/prologue/bertha-mask.webp", "/assets/prologue/doctor-mask.webp", "/assets/prologue/dossier.avif", "/assets/prologue/manor.avif", "/assets/prologue/rochester-mask.webp", "/assets/prologue/servant-mask.webp"].includes(decoded)) throw new GameError('未找到页面。', 404);
      }
      return await serveStatic(req, res, file, MIME[extname(file)] || 'application/octet-stream');
    } catch (error) {
      const status = error instanceof GameError ? error.status : 500;
      if (status === 429) res.setHeader('Retry-After', String(error.retryAfter || 60));
      if (status === 503) res.setHeader('Retry-After', '5');
      // No transcript, tokens, raw exceptions, or upstream payloads in logs or HTTP errors.
      if (status === 500) console.error('[server] request failed');
      if (!res.headersSent) json(res, status, { error: status === 500 ? '服务暂时无法完成这个行动，请刷新存档后再试。' : error.message, ...(error.code ? { code: error.code } : {}) });
      else res.end();
    }
  });
  server.requestTimeout = 30000; // Receiving the request body, NOT the AI response deadline;
  server.headersTimeout = 10000;
  return server;
}
