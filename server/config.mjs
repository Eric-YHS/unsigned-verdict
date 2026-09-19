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
  if (production && env.COOKIE_SECURE === 'false') throw new Error('Production cookies must remain Secure.');
  const port = Number(env.PORT || 3000);
  const timeoutMs = Number(env.LLM_TIMEOUT_MS || 30000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT is invalid.');
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) throw new Error('LLM_TIMEOUT_MS must be between 1000 and 60000.');
  const responseFormat = env.LLM_RESPONSE_FORMAT || 'json_schema';
  if (!['json_schema', 'json_object'].includes(responseFormat)) throw new Error('Unsupported LLM_RESPONSE_FORMAT.');
  return { production, apiKey, baseUrl, model: env.LLM_MODEL || 'gpt-4o-mini', timeoutMs, responseFormat,
    accessCode, allowPublicAi, publicOrigin, secureCookie: production, host: env.HOST || '127.0.0.1', port,
    databasePath: resolve(env.DATABASE_PATH || './data/verdict.sqlite') };
}
