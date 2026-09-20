import { resolve } from 'node:path';
export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const apiKey = (env.LLM_API_KEY || '').trim();
  const baseUrl = env.LLM_BASE_URL || 'https://api.openai.com/v1';
  const url = new URL(baseUrl);
  if (url.username || url.password || url.search || url.hash) throw new Error('LLM_BASE_URL must not contain credentials, query, or fragment.');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('LLM provider must use HTTPS (except local development providers).');
  const accessCode = env.SITE_ACCESS_CODE || '';
  const allowPublicAi = env.ALLOW_PUBLIC_AI === 'true';
  const publicOrigin = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN).origin : null;
  if (production && !publicOrigin) throw new Error('Production requires PUBLIC_ORIGIN.');
  if (production && !publicOrigin.startsWith('https://')) throw new Error('Production requires an HTTPS PUBLIC_ORIGIN.');
  if (production && apiKey && !accessCode && !allowPublicAi) throw new Error('Production AI requires SITE_ACCESS_CODE or an explicit ALLOW_PUBLIC_AI=true.');
  if (accessCode && accessCode.length < 12) throw new Error('SITE_ACCESS_CODE must contain at least 12 characters.');
  const cookieSetting = env.COOKIE_SECURE;
  if (cookieSetting != null && cookieSetting !== '' && !['true', 'false'].includes(cookieSetting)) throw new Error('COOKIE_SECURE must be true or false, or empty for automatic mode.');
  const secureCookie = cookieSetting == null || cookieSetting === '' ? production : cookieSetting === 'true';
  if (production && !secureCookie) throw new Error('Production cookies must remain Secure.');
  const port = Number(env.PORT || 3000);
  const timeoutMs = Number(env.LLM_TIMEOUT_MS || 15000);
  // One deadline for analyze + counter + all retries, not one budget per call.
  const actionTimeoutMs = Number(env.ACTION_TIMEOUT_MS || 30000);
  if (!Number.isInteger(actionTimeoutMs) || actionTimeoutMs < 1000 || actionTimeoutMs > 60000) throw new Error('ACTION_TIMEOUT_MS must be between 1000 and 60000.');
  const rateLimit = (name, fallback) => {
    const value = Number(env[name] || fallback);
    if (!Number.isSafeInteger(value) || value < 1 || value > 100000) throw new Error(`${name} must be between 1 and 100000.`);
    return value;
  };
  const rate = {
    session: rateLimit('RATE_SESSION_PER_MINUTE', 240), ip: rateLimit('RATE_IP_PER_MINUTE', 2400),
    health: rateLimit('RATE_HEALTH_PER_MINUTE', 120),
    creates: rateLimit('RATE_NEW_SESSIONS_PER_HOUR', 60), globalCreates: rateLimit('RATE_GLOBAL_NEW_SESSIONS_PER_HOUR', 200),
  };
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT is invalid.');
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) throw new Error('LLM_TIMEOUT_MS must be between 1000 and 60000.');
  const responseFormat = env.LLM_RESPONSE_FORMAT || 'json_schema';
  if (!['json_schema', 'json_object'].includes(responseFormat)) throw new Error('Unsupported LLM_RESPONSE_FORMAT.');
  return { production, apiKey, baseUrl, model: env.LLM_MODEL || 'gpt-4o-mini', timeoutMs, actionTimeoutMs, rate, responseFormat,
    accessCode, allowPublicAi, publicOrigin, secureCookie, host: env.HOST || '127.0.0.1', port,
    databasePath: resolve(env.DATABASE_PATH || './data/verdict.sqlite') };
}
