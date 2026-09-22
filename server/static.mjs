import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { GameError } from './errors.mjs';

// Quoted entity-tags may contain commas; split tags, not arbitrary CSV fields.
const tags = value => typeof value === 'string' ? value.match(/(?:W\/)?"[^"\r\n]*"|\*/g) || [] : [];
const weakTag = value => value.replace(/^W\//, '');
const matches = (value, etag, weak = true) => tags(value).some(tag => tag === '*' || (weak ? weakTag(tag) === etag : tag === etag));
const dateSeconds = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Math.floor(Date.parse(value) / 1000) : null;

/** A single byte range; malformed or multipart requests fall back to a full 200.
 * Returning 200 for unsupported Range is allowed; never allocate by user input. */
export function byteRange(value, size) {
  if (typeof value !== 'string') return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const a = match[1] ? Number(match[1]) : null;
  const b = match[2] ? Number(match[2]) : null;
  if ((a !== null && !Number.isSafeInteger(a)) || (b !== null && !Number.isSafeInteger(b))) return null;
  if (a === null) return b === 0 || size === 0 ? false : [Math.max(0, size - b), size - 1];
  if (a >= size) return false;
  if (b !== null && b < a) return null;
  return [a, b === null ? size - 1 : Math.min(b, size - 1)];
}

/** Only called AFTER the explicit path whitelist. The hash covers actual bytes,
 * including index.html, so an unchanged mtime cannot hide a new release. APIs
 * never use these validators and retain Cache-Control: no-store. */
export async function serveStatic(req, res, file, mime) {
  let handle, bytes, stat;
  try {
    handle = await open(file, 'r');
    stat = await handle.stat();
    if (!stat.isFile()) throw new Error('Not a file');
    bytes = await handle.readFile();
  } catch { throw new GameError('未找到页面。', 404); }
  finally { if (handle) await handle.close(); }
  const etag = `"${createHash('sha256').update(bytes).digest('hex')}"`;
  const modified = Math.floor(stat.mtimeMs / 1000);
  const headers = { 'Content-Type': mime, 'Cache-Control': 'no-cache', ETag: etag,
    'Last-Modified': new Date(modified * 1000).toUTCString(), 'Accept-Ranges': 'bytes' };
  const end = (status, extra = {}, body) => { res.writeHead(status, { ...headers, ...extra }); res.end(req.method === 'HEAD' ? undefined : body); };
  const h = req.headers;
  if (h['if-match'] !== undefined && !matches(h['if-match'], etag, false)) return end(412, { 'Content-Length': 0 });
  const unmodified = dateSeconds(h['if-unmodified-since']);
  if (h['if-match'] === undefined && unmodified !== null && modified > unmodified) return end(412, { 'Content-Length': 0 });
  // If-None-Match has precedence even when its value does NOT match.
  if (h['if-none-match'] !== undefined) {
    if (matches(h['if-none-match'], etag)) return end(304);
  } else {
    const since = dateSeconds(h['if-modified-since']);
    if (since !== null && modified <= since) return end(304);
  }
  let range = null;
  if (req.method === 'GET') {
    const ifRange = h['if-range'];
    const rangeDate = dateSeconds(ifRange);
    const allowed = ifRange === undefined || ifRange === etag || (rangeDate !== null && modified <= rangeDate);
    if (allowed) range = byteRange(h.range, bytes.length);
  }
  if (range === false) return end(416, { 'Content-Range': `bytes */${bytes.length}`, 'Content-Length': 0 });
  if (range) {
    const [start, stop] = range;
    return end(206, { 'Content-Range': `bytes ${start}-${stop}/${bytes.length}`, 'Content-Length': stop - start + 1 }, bytes.subarray(start, stop + 1));
  }
  return end(200, { 'Content-Length': bytes.length }, bytes);
}
