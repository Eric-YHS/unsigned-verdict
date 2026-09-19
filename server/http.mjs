import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAction, createGame, GameError, publicState } from './engine.mjs';
import { requestHash } from './store.mjs';
import { validateActionEnvelope } from '../shared/schema.mjs';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const hash = str => createHash('sha256').update(str).digest();
const safeEqual = (a, b) => timingSafeEqual(hash(a), hash(b));
function cookieToken(req) {
  const match = (req.headers.cookie || '').match(/(?:^|;\s*)verdict_session=([a-f0-9]{64})(?:;|$)/);
  return match?.[1] ?? null;
}
function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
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
export class RateLimiter {
  constructor(limit, windowMs) { this.limit = limit; this.windowMs = windowMs; this.entries = new Map(); }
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
  const creations = new RateLimiter(12, 3_600_000);
  const reads = new RateLimiter(240, 60_000);
  const globalAi = new RateLimiter(120, 60_000);
  const globalCreates = new RateLimiter(200, 3_600_000);
  const cookieOptions = `HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${config.secureCookie ? '; Secure' : ''}`;
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    if (config.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      const ip = req.socket.remoteAddress || 'unknown'; // No blind trust in X-Forwarded-For.
      if (path.startsWith('/api/')) {
        if (rateLimits && !reads.take(ip)) throw new GameError('请求较多，请稍后再试。', 429);
        if (req.method !== 'GET') {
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
        if (path === '/api/health' && req.method === 'GET') {
          return json(res, 200, { status: 'ok', mode: narrator.mode, requiresAccessCode: !!config.accessCode, retentionDays: 7 });
        }
        const token = cookieToken(req);
        let state = token ? store.get(token) : null;
        if (path === '/api/session' && req.method === 'POST') {
          const body = await bodyJson(req);
          if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).some(k => k !== 'accessCode')) throw new GameError('开始请求格式无效。');
          if (state) return json(res, 200, publicState(state));
          if (rateLimits && (!creations.take(ip) || !globalCreates.take('global'))) throw new GameError('新建存档请求较多，请稍后再试。', 429);
          if (config.accessCode && (typeof body.accessCode !== 'string' || !safeEqual(body.accessCode, config.accessCode))) throw new GameError('访问口令不匹配。', 401);
          const freshToken = randomBytes(32).toString('hex');
          state = createGame(narrator.mode); store.create(freshToken, state);
          res.setHeader('Set-Cookie', `verdict_session=${freshToken}; ${cookieOptions}`);
          return json(res, 201, publicState(state));
        }
        if (!state) throw new GameError('尚未开始，或存档已过期。请重新开始。', 401);
        if (path === '/api/session' && req.method === 'GET') return json(res, 200, publicState(state));
        if (path === '/api/export' && req.method === 'GET') {
          res.setHeader('Content-Disposition', 'attachment; filename="unsigned-verdict-journal.json"');
          return json(res, 200, { exportedAt: new Date().toISOString(), source: 'unsigned-verdict-v3', ...publicState(state) });
        }
        if (path === '/api/session' && req.method === 'DELETE') {
          if (busy.has(token)) throw new GameError('当前对话仍在处理，请在完成后删除存档。', 409);
          store.delete(token); res.setHeader('Set-Cookie', 'verdict_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
          return json(res, 200, { deleted: true });
        }
        if (path === '/api/action' && req.method === 'POST') {
          let body;
          try { body = validateActionEnvelope(await bodyJson(req)); }
          catch (error) { if (error instanceof GameError) throw error; throw new GameError(error.message); }
          const digest = requestHash(body);
          if (store.replay(token, body.requestId, digest)) return json(res, 200, publicState(store.get(token)));
          if (busy.has(token)) throw new GameError('这一轮对话正在进行；请在回应结束后继续。', 409);
          if (body.expectedRevision !== state.revision) throw new GameError('存档已在另一页更新。请刷新存档后继续。', 409);
          if (rateLimits && body.action.type === 'speak' && (!attempts.take(token) || !globalAi.take('global'))) throw new GameError('对话请求较多，请稍后再试。', 429);
          busy.add(token);
          try {
            const next = await applyAction(state, body.action, narrator);
            store.commit(token, next, state.revision, body.requestId, digest);
            return json(res, 200, publicState(next));
          } finally { busy.delete(token); }
        }
        throw new GameError('未找到这个接口。', 404);
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new GameError('不支持此请求方式。', 405);
      // Explicit allowlist: no source, .env, database, prompt, or directory traversal exposure.
      let file;
      if (path === '/' || path === '/index.html') file = resolve(ROOT, 'public/index.html');
      else if (path === '/shared/catalog.mjs') file = resolve(ROOT, 'shared/catalog.mjs');
      else {
        let decoded;
        try { decoded = decodeURIComponent(path); } catch { throw new GameError('路径无效。'); }
        file = resolve(ROOT, 'public', `.${decoded}`);
        if (!file.startsWith(resolve(ROOT, 'public') + sep) || !['/app.mjs', '/styles.css', '/favicon.svg'].includes(decoded)) throw new GameError('未找到页面。', 404);
      }
      let bytes;
      try { bytes = await readFile(file); } catch { throw new GameError('未找到页面。', 404); }
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Content-Length': bytes.length, 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      const status = error instanceof GameError ? error.status : 500;
      if (status === 429) res.setHeader('Retry-After', '60');
      // No transcript, tokens, raw exceptions, or upstream payloads in logs or HTTP errors.
      if (status === 500) console.error('[server] request failed');
      if (!res.headersSent) json(res, status, { error: status === 500 ? '服务暂时无法完成这个行动，请刷新存档后再试。' : error.message });
      else res.end();
    }
  });
  server.requestTimeout = 150000;
  server.headersTimeout = 10000;
  return server;
}
