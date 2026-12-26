import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

export const O = 'https://tdk1069.github.io';
export const R = { credits: 150, ship: 'wren', kills: 0, systems: 1, jumps: 0, sys: '0,0' };

export async function rig(t, opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'farhaul-')), path = join(dir, 'f.db'), db = openDb(path), clock = { t: Date.now() }, logs = [];
  const srv = createApp({ db, origins: [O], trustCf: true, now: () => clock.t, log: m => logs.push(m), ...opts });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`; let ip = 1;
  const call = async (method, p, { body, token, origin = O, from = '10.0.0.' + ip++, raw } = {}) => {
    const r = await fetch(base + p, { method, headers: { ...(origin && { Origin: origin }), 'CF-Connecting-IP': from, ...(token && { Authorization: 'Bearer ' + token }), ...((body || raw) && { 'Content-Type': 'application/json' }) }, body: raw ?? (body && JSON.stringify(body)) });
    const s = await r.text(); return { s: r.status, h: r.headers, b: s ? JSON.parse(s) : null };
  };
  const join_ = async n => (await call('POST', '/v1/join', { body: { name: n } })).b.token;
  const cli = (...a) => execFileSync(process.execPath, ['--no-warnings', 'src/cli.js', ...a], { env: { ...process.env, DB_PATH: path }, encoding: 'utf8' });
  t.after(() => { srv.closeAllConnections(); srv.close(); db.close(); rmSync(dir, { recursive: true }); assert.deepEqual(logs, []); });
  return { db, dir, base, call, join: join_, clock, cli };
}
