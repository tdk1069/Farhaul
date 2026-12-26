import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { backup, listBackups, openDb, prune } from '../src/db.js';
import { createApp } from '../src/app.js';
import { cleanName, oddity } from '../src/pilots.js';
import { ipKey } from '../src/limits.js';

const O = 'https://tdk1069.github.io';
const R = { credits: 150, ship: 'wren', kills: 0, systems: 1, jumps: 0, sys: '0,0' };

async function rig(t, opts = {}) {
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

test('join, report and see each other', async t => {
  const { call, join, db, clock } = await rig(t);
  const a = await join('Ada'), b = await join('Grace H.');
  assert.match(a, /^[\w-]{43}$/);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM tokens').all()).includes(a), 'token is stored hashed');
  assert.equal((await call('POST', '/v1/report', { token: a, body: { ...R, credits: 900 } })).s, 200);
  await call('POST', '/v1/report', { token: b, body: { ...R, credits: 500, sys: '0,-2' } });
  let r = await call('GET', '/v1/board', { token: b });
  assert.deepEqual(r.b.top.map(p => p.name), ['Ada', 'Grace H.']); assert.equal(r.b.me.rank, 2); assert.equal(r.b.total, 2);
  const c = await join('Newcomer'); await call('POST', '/v1/report', { token: c, body: R });
  assert.equal((await call('GET', '/v1/board', { token: c })).b.top.length, 3, 'a newcomer is listed at once');
  clock.t += 6e4; await call('POST', '/v1/report', { token: a, body: { ...R, credits: 10 } }); // a rewind keeps the best
  assert.equal((await call('GET', '/v1/board', { token: a })).b.me.credits, 900);
  assert.equal(db.prepare('SELECT credits FROM stats ORDER BY pilot_id').get().credits, 10);
});

test('refuses other origins, missing, bad and revoked tokens', async t => {
  const { call, join, cli } = await rig(t), a = await join('Ada');
  for (const origin of ['https://evil.example', 'null', 'https://tdk1069.github.io.evil.example', null]) {
    const r = await call('GET', '/v1/board', { token: a, origin }); assert.equal(r.s, 403); assert.equal(r.h.get('access-control-allow-origin'), null);
  }
  for (const [m, p] of [['GET', '/v1/board'], ['POST', '/v1/report'], ['POST', '/v1/link'], ['POST', '/v1/leave']]) { assert.equal((await call(m, p)).s, 401); assert.equal((await call(m, p, { token: 'x'.repeat(43) })).s, 401); }
  cli('revoke', 'ada'); assert.equal((await call('GET', '/v1/board', { token: a })).s, 401);
  assert.equal((await call('POST', '/v1/join', { body: { name: 'Ada' } })).s, 409, 'a revoked name stays blocked');
  const pre = await call('OPTIONS', '/v1/report'); assert.equal(pre.s, 204); assert.equal(pre.h.get('access-control-allow-origin'), O);
  assert.equal((await call('GET', '/health', { origin: null })).s, 200);
  assert.equal((await call('GET', '/v1/nope')).s, 404); assert.equal((await call('GET', '/__proto__')).s, 404);
});

test('names', async t => {
  for (const n of ['<img src=x onerror=alert(1)>', '<b>', 'ab', 'a'.repeat(17), '  ', '...', 'a\u202Eb c', 'Admin', 'a.d.m.i.n', 'x\ny z\u0000', 5, null]) assert.equal(cleanName(n), null, String(n));
  assert.equal(cleanName('  Zoë   O\'Neil '), "Zoë O'Neil"); assert.equal(cleanName('big rude word', ['rude']), null);
  const { call, join } = await rig(t); await join('Red Maeve');
  assert.equal((await call('POST', '/v1/join', { body: { name: 'red_maeve' } })).b.error, 'taken');
});

test('rejects bad bodies', async t => {
  const { call, join, clock } = await rig(t), token = await join('Ada');
  for (const x of [{ credits: -1 }, { credits: 1.5 }, { credits: '9' }, { credits: 1e13 }, { kills: null }, { ship: 'constructor' }, { sys: '1,2,3' }, { sys: '<b>' }, { sys: '-0,1' }, { sys: ['0,0'] }]) {
    clock.t += 6e4; assert.equal((await call('POST', '/v1/report', { token, body: { ...R, ...x } })).s, 400, JSON.stringify(x));
  }
  for (const raw of ['{', '[]', 'null', '"x"']) assert.equal((await call('POST', '/v1/join', { raw })).s, 400);
  assert.equal((await call('POST', '/v1/join', { raw: '"' + 'x'.repeat(9000) + '"' })).s, 413);
});

test('a chunked body cannot dodge the size cap', async t => {
  const { base } = await rig(t);
  const s = await new Promise((ok, no) => { const r = http.request(base + '/v1/join', { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json' } }, x => { x.resume(); ok(x.statusCode); }); r.on('error', no); for (let i = 0; i < 5; i++) r.write('x'.repeat(4000)); r.end(); });
  assert.equal(s, 413);
});

test('rate limits, pilot cap and closed joins', async t => {
  const { call, join, clock, cli } = await rig(t, { maxPilots: 7 }), from = '203.0.113.9', j = n => call('POST', '/v1/join', { from, body: { name: n } });
  for (let i = 0; i < 5; i++) assert.equal((await j('Pilot ' + i)).s, 200);
  assert.equal((await j('Pilot 5')).s, 429); clock.t += 36e5 + 1; assert.equal((await j('Pilot 5')).s, 200);
  const token = await join('Last'); assert.equal((await call('POST', '/v1/join', { body: { name: 'Too many' } })).b.error, 'full');
  cli('joins', 'closed'); assert.equal((await call('POST', '/v1/join', { body: { name: 'Nope' } })).b.error, 'closed');
  let s; for (let i = 0; i < 7; i++) s = (await call('POST', '/v1/report', { token, body: R })).s; assert.equal(s, 429);
  for (let i = 0; i < 121; i++) s = (await call('GET', '/v1/board', { token, from: '198.51.100.1' })).s; assert.equal(s, 429);
  assert.equal(ipKey('2001:db8:1:2::9'), ipKey('2001:0db8:1:2:aaaa::1')); assert.notEqual(ipKey('2001:db8:1:2::9'), ipKey('2001:db8:1:3::9')); assert.equal(ipKey('::ffff:1.2.3.4'), '1.2.3.4');
});

test('linking a device: one use, ten minutes', async t => {
  const { call, join, clock, cli } = await rig(t), a = await join('Ada');
  const { code } = (await call('POST', '/v1/link', { token: a })).b, redeem = c => call('POST', '/v1/redeem', { body: { code: c } });
  const r = await redeem(' ' + code.toLowerCase().replace('-', ' ')); assert.equal(r.b.name, 'Ada'); assert.notEqual(r.b.token, a);
  assert.equal((await call('GET', '/v1/board', { token: r.b.token })).s, 200); assert.equal((await redeem(code)).s, 400);
  const two = (await call('POST', '/v1/link', { token: a })).b.code; clock.t += 10 * 6e4 + 1; assert.equal((await redeem(two)).s, 400);
  const c = /: (\w{4}-\w{4})/.exec(cli('link', 'ada'))[1]; assert.equal((await redeem(c)).s, 200);
});

test('owner tools: flags, hide, show, rename, delete, leave', async t => {
  const { call, join, clock, cli, db } = await rig(t), a = await join('Ada'), b = await join('Bo B');
  await call('POST', '/v1/report', { token: a, body: R }); await call('POST', '/v1/report', { token: b, body: R }); clock.t += 3e4;
  assert.equal((await call('POST', '/v1/report', { token: a, body: { ...R, credits: 9e9 } })).s, 200, 'odd reports are kept');
  assert.match(cli('flagged'), /Ada/); assert.doesNotMatch(cli('flagged'), /Bo B/);
  cli('hide', 'Ada'); clock.t += 6e3; assert.deepEqual((await call('GET', '/v1/board', { token: a })).b.top.map(p => p.name), ['Bo B']);
  cli('show', 'Ada'); cli('rename', 'Bo B', 'Beau'); clock.t += 6e3; assert.deepEqual((await call('GET', '/v1/board', { token: b })).b.top.map(p => p.name), ['Ada', 'Beau']);
  await call('POST', '/v1/leave', { token: b }); assert.equal((await call('GET', '/v1/board', { token: b })).s, 401); cli('delete', 'Ada');
  for (const n of ['pilots', 'tokens', 'stats']) assert.equal(db.prepare(`SELECT count(*) n FROM ${n}`).get().n, 0, n);
  assert.equal(oddity({ updated_at: 0, jumps: 5, best_credits: 100, best_kills: 0 }, { ...R, credits: 25000, jumps: 8, systems: 5 }, 12e4), null, 'a good trade run is not odd');
});

test('backup restores, keeps 14, and unused names are freed', async t => {
  const { call, join, db, dir } = await rig(t), a = await join('Ada'); await join('Ghost'); await call('POST', '/v1/report', { token: a, body: R });
  const b = join_(dir), t0 = Date.UTC(2026, 0, 1); for (let i = 0; i < 16; i++) backup(db, b, 14, t0 + i * 864e5);
  const L = listBackups(b); assert.equal(L.length, 14); assert.equal(L[0], 'farhaul-2026-01-03.db');
  const copy = openDb(`${b}/${L.at(-1)}`); assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  const srv = createApp({ db: copy, origins: [O] }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const r = await fetch(`http://127.0.0.1:${srv.address().port}/v1/board`, { headers: { Origin: O, Authorization: 'Bearer ' + a } }); assert.equal((await r.json()).me.name, 'Ada', 'old tokens work on the restored copy');
  srv.closeAllConnections(); srv.close(); copy.close();
  assert.equal(prune(db, Date.now() + 31 * 864e5), 1); assert.equal(db.prepare('SELECT name FROM pilots').get().name, 'Ada');
});
function join_(d) { return d + '/backups'; }
