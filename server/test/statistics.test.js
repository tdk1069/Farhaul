import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, prune } from '../src/db.js';
import { BEST, cleanTally, SUM } from '../src/statistics.js';
import { R, rig } from './rig.js';

const crew = async (t, ...names) => { const r = await rig(t), T = {}; for (const n of names) T[n] = await r.join(n); let i = 0;
  return { ...r, T, report: (n, o, tally) => r.call('POST', '/v1/report', { token: T[n], body: { ...R, ...o, tally } }), trade: (n, sys, goods, id = 'trade-000' + i++) => r.call('POST', '/v1/trade', { token: T[n], body: { id, sys, goods } }),
    dock: (n, sys) => r.call('POST', '/v1/dock', { token: T[n], body: { sys } }), stats: async () => { r.clock.t += 61e3; const x = await r.call('GET', '/v1/stats'); assert.equal(x.s, 200); return x.b; } }; };

test('the game sends only counters the server knows', () => {
  const src = readdirSync(new URL('../..', import.meta.url)).filter(f => /^(flight|main|station|net|world)\.js$/.test(f)).map(f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')).join('\n');
  const used = new Set([...src.matchAll(/record(?:Best)?\('(\w+)'/g)].map(m => m[1])); for (const m of src.match(/record\(\{([^}]+)\}/)[1].matchAll(/'(\w+)'/g)) used.add(m[1]);
  for (const k of ['hauls', 'parcels']) used.add(k);
  assert.deepEqual([...used].sort(), [...SUM, ...BEST].sort()); for (const m of src.matchAll(/recordBest\('(\w+)'/g)) assert.ok(BEST.includes(m[1]), m[1]);
});
test('records add up over games and pilots, and repeats change nothing', async t => {
  const c = await crew(t, 'Ada', 'Bea');
  await c.report('Ada', { kills: 10, jumps: 4 }, { run: 'first', kills: 10, sold: 50, bestsale: 900 }); await c.report('Ada', { kills: 10, jumps: 4 }, { run: 'first', kills: 10, sold: 40, bestsale: 100 });
  await c.report('Ada', { kills: 1, jumps: 1 }, { run: 'aa11', kills: 3, sold: 5, bestsale: 200 }); await c.report('Bea', { kills: 2, jumps: 2 }, { run: 'first', kills: 2, sold: 7, bestsale: 1000 });
  const s = await c.stats(), a = s.pilots.find(p => p.name === 'Ada').t; assert.deepEqual([a.kills, a.sold, a.bestsale], [13, 55, 900]); assert.deepEqual([s.total.kills, s.total.sold, s.total.bestsale, s.total.pilots], [15, 62, 1000, 2]);
});
test('trades and discoveries leave lasting totals that outlive pruning and pilots', async t => {
  const c = await crew(t, 'Ada'); await c.report('Ada', { jumps: 3 });
  await c.trade('Ada', '1,1', { 0: 20, 9: -4 }, 'same-id-1'); await c.trade('Ada', '1,1', { 0: 20, 9: -4 }, 'same-id-1'); await c.trade('Ada', '1,2', { 0: -20 }); await c.dock('Ada', '1,1'); await c.dock('Ada', '1,1');
  let s = await c.stats(); assert.deepEqual(s.goods, [[0, 20, 20], [9, 0, 4]]); assert.deepEqual(s.busy, [['1,1', 1, 24], ['1,2', 1, 20]]); assert.deepEqual(s.finds, [['1,1', 0]]); assert.deepEqual([s.days[0].trades, s.days[0].tonnes, s.days[0].finds, s.days[0].pilots], [2, 44, 1, 1]);
  c.clock.t += 9 * 864e5; prune(c.db, c.clock.t); s = await c.stats(); assert.equal(s.total.tonnes, 44);
  await c.call('POST', '/v1/leave', { token: c.T.Ada }); s = await c.stats(); assert.deepEqual([s.pilots, s.finds, s.total.pilots, s.total.tonnes], [[], [], 0, 44]); assert.equal(c.db.prepare('SELECT count(*) n FROM records').get().n, 0);
});
test('the page never shows hidden pilots, whereabouts or times', async t => {
  const c = await crew(t, 'Ada', 'Bea'); await c.report('Ada', { jumps: 3, sys: '7,7' }, { run: 'x', sold: 5 }); await c.report('Bea', { jumps: 3, sys: '8,8' }, { run: 'x', sold: 9 }); await c.dock('Bea', '2,2'); c.cli('hide', 'Bea');
  const s = await c.stats(), text = JSON.stringify(s); assert.ok(!/Bea|"7,7"|"8,8"|2,2|seen|token/.test(text), text); assert.equal(s.total.sold, 5);
  assert.equal((await c.call('GET', '/v1/stats', { origin: 'https://evil.example' })).s, 403);
});
test('bad tallies are dropped, not refused, and games per pilot are limited', async t => {
  for (const x of [null, [], 'x', {}, { run: '' }, { run: 'a b' }, { run: 5 }]) assert.equal(cleanTally(x), null);
  assert.deepEqual(cleanTally(JSON.parse('{"run":"a","kills":5,"nope":9,"ly":-1,"sold":1.5,"secs":1e13,"hits":"7","__proto__":{"jumps":4}}')), { run: 'a', data: { kills: 5 } });
  const c = await crew(t, 'Ada'); assert.equal((await c.report('Ada', {}, 'junk')).s, 200); for (let i = 0; i < 55; i++) { c.clock.t += 11e3; assert.equal((await c.report('Ada', {}, { run: 'r' + i, sold: 1 })).s, 200); } assert.equal((await c.stats()).total.sold, 50);
});
test('an existing database is filled in from its trades and discoveries', t => {
  const dir = mkdtempSync(join(tmpdir(), 'farhaul-')), f = join(dir, 'f.db'), old = new DatabaseSync(f); t.after(() => rmSync(dir, { recursive: true }));
  for (const n of ['001_pilots', '002_galaxy']) old.exec(readFileSync(new URL(`../migrations/${n}.sql`, import.meta.url), 'utf8')); const at = Date.UTC(2026, 11, 26, 12);
  old.exec(`PRAGMA user_version = 2; INSERT INTO pilots (id, name, name_key, created_at, last_seen) VALUES (1, 'Ada', 'ada', 1, 1); INSERT INTO trades VALUES (1, 'a', '1,1', '{"0":10,"9":-3}', ${at}), (1, 'b', '1,1', '{"0":-10}', ${at}); INSERT INTO discoveries VALUES ('1,1', 1, ${at}), ('1,2', 1, ${at - 864e5})`); old.close();
  const db = openDb(f), all = q => db.prepare(q).all().map(r => Object.values(r)); assert.deepEqual(all('SELECT * FROM goods_total'), [[0, 10, 10], [9, 0, 3]]); assert.deepEqual(all('SELECT * FROM sys_total'), [['1,1', 2, 23]]);
  assert.deepEqual(all('SELECT day, trades, tonnes, finds FROM daily'), [['2026-12-25', 0, 0, 1], ['2026-12-26', 2, 23, 1]]); db.close();
});
test('both pages load scripts of the same version', () => {
  const v = f => [...readFileSync(new URL('../../' + f, import.meta.url), 'utf8').matchAll(/<script src="\w+\.js\?v=([\d.]+)"/g)].map(m => m[1]), a = v('index.html'), b = v('stats.html');
  assert.deepEqual([a.length, b.length, new Set([...a, ...b]).size], [7, 2, 1]);
});
test('pilots seen lately are named as flying, and fall off after ten minutes', async t => {
  const c = await crew(t, 'Zed', 'Ada', 'Bea'); for (const n of ['Zed', 'Ada', 'Bea']) await c.report(n, { jumps: 3 }); c.cli('hide', 'Bea');
  let s = await c.stats(); assert.deepEqual(s.online, { n: 2, names: ['Ada', 'Zed'] }); c.clock.t += 8 * 6e4; await c.call('GET', '/v1/board', { token: c.T.Ada }); c.clock.t += 2 * 6e4;
  s = await c.stats(); assert.deepEqual(s.online, { n: 1, names: ['Ada'] }); assert.equal(s.pilots.length, 2, 'everyone stays listed'); c.clock.t += 11 * 6e4; assert.deepEqual((await c.stats()).online, { n: 0, names: [] });
});
test('a report brings back the number of unread messages', async t => {
  const c = await crew(t, 'Ada', 'Bea'); await c.report('Ada', { jumps: 3 }); assert.deepEqual((await c.report('Bea', { jumps: 3 })).b, { ok: true, unread: 0 });
  assert.equal((await c.call('POST', '/v1/message', { token: c.T.Ada, body: { to: 'Bea', body: 'Hello there' } })).s, 200); assert.equal((await c.report('Bea', { jumps: 3 })).b.unread, 1);
});
