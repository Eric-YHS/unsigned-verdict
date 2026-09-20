import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { GameError } from './errors.mjs';
import { decodeSavedState, validateSavedState } from './save-schema.mjs';
const hash = text => createHash('sha256').update(text).digest('hex');
export const requestHash = body => hash(JSON.stringify({ expectedRevision: body.expectedRevision, action: body.action }));
export class Store {
  constructor(path = ':memory:') {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path);
    if (path !== ':memory:' && process.platform !== 'win32') chmodSync(path, 0o600);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, revision INTEGER NOT NULL, state TEXT NOT NULL, updated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS requests(token TEXT NOT NULL REFERENCES sessions(token) ON DELETE CASCADE, id TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(token,id));`);
    this.purge();
    this.cleanup = setInterval(() => this.purge(), 3_600_000);
    this.cleanup.unref();
  }
  create(token, state) {
    validateSavedState(state);
    this.purge();
    this.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(hash(token), state.revision, JSON.stringify(state), Date.now());
  }
  getRaw(token) {
    if (!token) return null;
    const row = this.db.prepare('SELECT state,revision,updated FROM sessions WHERE token=?').get(hash(token));
    if (!row) return null;
    if (row.updated < Date.now() - 7 * 86400000) { this.delete(token); return null; }
    return row;
  }
  get(token) {
    const row = this.getRaw(token);
    return row ? decodeSavedState(row.state, row.revision) : null;
  }
  replay(token, id, digest) {
    const row = this.db.prepare('SELECT digest FROM requests WHERE token=? AND id=?').get(hash(token), id);
    if (!row) return false;
    if (row.digest !== digest) throw new GameError('同一个请求标识不能用于不同的行动。', 409);
    return true;
  }
  commit(token, state, expectedRevision, id, digest) {
    validateSavedState(state);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = this.db.prepare('UPDATE sessions SET state=?,revision=?,updated=? WHERE token=? AND revision=?')
        .run(JSON.stringify(state), state.revision, Date.now(), hash(token), expectedRevision);
      if (!result.changes) throw new GameError('存档已由另一页更新，请刷新后继续。', 409);
      this.db.prepare('INSERT INTO requests VALUES (?,?,?)').run(hash(token), id, digest);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  delete(token) { this.db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token)); }
  purge() { this.db.prepare('DELETE FROM sessions WHERE updated<?').run(Date.now() - 7 * 86400000); }
  close() { if (this.closed) return; this.closed = true; clearInterval(this.cleanup); this.db.close(); }
}
