import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const DAY = 864e5;

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/* Opens the database and applies any migration numbered above PRAGMA user_version. */
export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000; PRAGMA synchronous = NORMAL;');
  for (const f of readdirSync(MIGRATIONS).filter(f => /^\d+_.*\.sql$/.test(f)).sort()) {
    const n = parseInt(f, 10);
    if (db.prepare('PRAGMA user_version').get().user_version >= n) continue;
    transaction(db, () => { db.exec(readFileSync(join(MIGRATIONS, f), 'utf8')); db.exec(`PRAGMA user_version = ${n}`); });
  }
  return db;
}

/* VACUUM INTO makes a consistent copy of a live database; a plain file copy would not. */
export function backup(db, dir, keep = 14, now = Date.now()) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `farhaul-${new Date(now).toISOString().slice(0, 10)}.db`);
  rmSync(file, { force: true });
  db.prepare('VACUUM INTO ?').run(file);
  const old = listBackups(dir);
  for (const f of old.slice(0, Math.max(0, old.length - keep))) rmSync(join(dir, f));
  return file;
}
export function listBackups(dir) {
  try { return readdirSync(dir).filter(f => /^farhaul-\d{4}-\d\d-\d\d\.db$/.test(f)).sort(); } catch { return []; }
}

/* Old trades and messages go, and names taken by people who never played are freed after 30 days. */
export function prune(db, now = Date.now()) {
  db.prepare('DELETE FROM link_codes WHERE expires_at < ?').run(now);
  for (const t of ['trades', 'pressure']) db.prepare(`DELETE FROM ${t} WHERE at < ?`).run(now - 7 * DAY); // 14 half-lives: nothing left
  db.prepare('DELETE FROM messages WHERE at < ? AND (reported_at IS NULL OR reported_at < ?)').run(now - 30 * DAY, now - 90 * DAY);
  return db.prepare('DELETE FROM pilots WHERE revoked = 0 AND last_seen < ? AND id NOT IN (SELECT pilot_id FROM stats)').run(now - 30 * DAY).changes;
}

export const getSetting = (db, key, fallback) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? fallback;
export const setSetting = (db, key, value) => db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
