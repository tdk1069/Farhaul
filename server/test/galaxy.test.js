import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { cleanBody } from '../src/messages.js';
import { multiplier, STOCK } from '../src/galaxy.js';
import { SHIPS } from '../src/pilots.js';
import { prune } from '../src/db.js';
import { R, rig } from './rig.js';

const crew = async (t, ...names) => { const r = await rig(t), T = {}; for (const n of names) { T[n] = await r.join(n); await r.call('POST', '/v1/report', { token: T[n], body: { ...R, jumps: 3 } }); } let i = 0;
  return { ...r, T, trade: (n, sys, goods, id = 'trade-000' + i++) => r.call('POST', '/v1/trade', { token: T[n], body: { id, sys, goods } }), at: async (n, ...k) => (await r.call('GET', '/v1/systems?at=' + encodeURIComponent(k.join(';')), { token: T[n] })).b.systems,
    send: (a, b, body) => r.call('POST', '/v1/message', { token: T[a], body: { to: b, body } }), mail: async n => (await r.call('GET', '/v1/messages', { token: T[n] })).b }; };
const world = vm.runInNewContext(readFileSync(new URL('../../world.js', import.meta.url), 'utf8') + ';({ GOODS, SHIPS, sysAt, price, sellPrice, share: f => { shared = f; } })', {});

test('a bulk sale lowers the price for others only, and recovers', async t => {
  const c = await crew(t, 'Ada', 'Bea'); assert.deepEqual(STOCK, [...world.GOODS.slice(0, 14).map(g => g.q)]);
  assert.equal((await c.trade('Ada', '0,-2', { 9: -8 })).s, 200);
  const v = (await c.at('Bea', '0,-2', '5,5'))['0,-2'].v[9]; assert.ok(v < .85 && v > .75, v); assert.deepEqual(await c.at('Ada', '0,-2'), {}, 'own trades never move own prices');
  const s = world.sysAt(0, -2), p = world.sellPrice(s, 9, 1); world.share((k, g) => k === '0,-2' && g === 9 ? v : 1); assert.ok(world.sellPrice(s, 9, 1) < p); world.share(() => 1);
  c.clock.t += 12 * 36e5; const w = (await c.at('Bea', '0,-2'))['0,-2'].v[9]; assert.ok(Math.abs(Math.log(w) - Math.log(v) / 2) < .002, 'half gone in 12 hours');
  c.clock.t += 5 * 864e5; assert.deepEqual(await c.at('Bea', '0,-2'), {});
});
test('retries count once, one pilot is capped, crowds hit the clamp, cheats drop out', async t => {
  const c = await crew(t, 'Ada', 'Bea', 'Cat', 'Dee');
  await c.trade('Ada', '1,1', { 0: 22 }, 'same-id-1'); await c.trade('Ada', '1,1', { 0: 22 }, 'same-id-1'); assert.equal((await c.at('Bea', '1,1'))['1,1'].v[0], Math.round(Math.exp(.15) * 1000) / 1000);
  for (let i = 0; i < 5; i++) await c.trade('Ada', '1,1', { 0: 300 }); assert.equal((await c.at('Bea', '1,1'))['1,1'].v[0], 1.35);
  await c.trade('Cat', '1,1', { 0: 300 }); assert.equal((await c.at('Bea', '1,1'))['1,1'].v[0], 1.5);
  for (const n of ['Ada', 'Cat', 'Dee']) await c.trade(n, '1,2', { 0: -300 }); assert.equal((await c.at('Bea', '1,2'))['1,2'].v[0], .6);
  c.cli('hide', 'Ada'); c.cli('hide', 'Cat'); assert.deepEqual(await c.at('Bea', '1,1'), {});
  for (const g of [{}, [], null, { 14: 5 }, { '-1': 5 }, { '01': 5 }, { 1: 0 }, { 1: 1.5 }, { 1: 301 }, { __proto__x: 1 }]) assert.equal((await c.trade('Dee', '1,1', g)).s, 400, JSON.stringify(g));
  assert.equal((await c.call('GET', '/v1/systems?at=1', { token: c.T.Dee })).s, 400); assert.equal((await c.call('GET', '/v1/systems?at=1,1')).s, 401);
  c.cli('resetprices'); assert.deepEqual(await c.at('Bea', '1,2'), {});
});
test('the server knows every ship', () => assert.deepEqual(SHIPS, [...Object.keys(world.SHIPS)]));
test('buying and selling straight back never pays, at any shared price', () => {
  let n = 0; for (let x = -6; x <= 6; x++) for (let y = -6; y <= 6; y++) { const s = world.sysAt(x, y); if (!s) continue; for (let g = 0; g < 15; g++) for (const day of [1, 9, 30.5]) for (const m of [.6, .77, 1, 1.21, 1.5]) { world.share(() => m); const p = world.price(s, g, day); if (p !== null) { n++; assert.ok(world.sellPrice(s, g, day) < p); } } }
  world.share(() => 1); assert.ok(n > 10000); assert.equal(multiplier(0, 0), 1);
});
test('first discovery', async t => {
  const c = await crew(t, 'Ada', 'Bea'), dock = (n, sys) => c.call('POST', '/v1/dock', { token: c.T[n], body: { sys } });
  assert.equal((await dock('Ada', '3,-4')).b.first, true); assert.equal((await dock('Ada', '3,-4')).b.first, false); assert.equal((await dock('Bea', '3,-4')).b.first, false); assert.equal((await dock('Bea', '0,0')).b.first, false);
  assert.equal((await c.at('Bea', '3,-4'))['3,-4'].by, 'Ada'); assert.equal((await dock('Bea', '<b>')).s, 400);
  c.clock.t += 6e3; assert.equal((await c.call('GET', '/v1/board', { token: c.T.Bea })).b.top.find(p => p.name === 'Ada').found, 1);
  c.cli('undiscover', 'Ada'); assert.equal((await dock('Bea', '3,-4')).b.first, true);
  let s; for (let i = 1; i < 32; i++) s = (await dock('Ada', '9,' + i)).s; assert.equal(s, 429);
});
test('messages reach only the two pilots, and strangers must wait for a reply', async t => {
  const c = await crew(t, 'Ada', 'Bea', 'Cat'), ok = async (...a) => assert.equal((await c.send(...a)).s, 200), no = async (e, ...a) => assert.equal((await c.send(...a)).b.error, e);
  await ok('Ada', 'bea', 'Silks are cheap <b>here</b>'); let m = await c.mail('Bea'); assert.equal(m.list[0].body, 'Silks are cheap <b>here</b>'); assert.equal(m.list[0].with, 'Ada'); assert.equal(m.list[0].unread, true);
  assert.equal((await c.mail('Cat')).list.length, 0); assert.equal((await c.call('GET', '/v1/board', { token: c.T.Bea })).b.me.unread, 1); assert.equal((await c.mail('Ada')).list[0].mine, true);
  await c.call('POST', '/v1/messages/read', { token: c.T.Cat, body: { with: 'Ada', upto: 99 } }); assert.equal((await c.mail('Bea')).list[0].unread, true); await c.call('POST', '/v1/messages/read', { token: c.T.Bea, body: { with: 'Ada', upto: m.list[0].id } }); assert.equal((await c.mail('Bea')).list[0].unread, false);
  await ok('Ada', 'Bea', 'two'); await ok('Ada', 'Bea', 'three'); await no('await_reply', 'Ada', 'Bea', 'four'); await ok('Bea', 'Ada', 'hello'); await ok('Ada', 'Bea', 'four');
  await no('no_pilot', 'Ada', 'Nobody', 'x'); await no('no_pilot', 'Ada', 'Ada', 'x'); await no('bad_message', 'Ada', 'Bea', ' '); await no('bad_message', 'Ada', 'Bea', 'x'.repeat(141)); await no('no_links', 'Ada', 'Bea', 'see evil.com');
  const g = await c.join('Fresh'); await ok('Ada', 'Fresh', 'welcome'); assert.equal((await c.call('POST', '/v1/message', { token: g, body: { to: 'Ada', body: 'thanks' } })).s, 200, 'a reply needs no flying');
  const f = await c.join('Newbie'); assert.equal((await c.call('POST', '/v1/message', { token: f, body: { to: 'Bea', body: 'hi' } })).b.error, 'fly_first');
  await c.call('POST', '/v1/dock', { token: f, body: { sys: '7,7' } }); assert.equal((await c.call('POST', '/v1/message', { token: f, body: { to: 'Bea', body: 'hi' } })).s, 200, 'docking somewhere counts before the next report');
});
test('block, report, mute, closed inbox and clean-up', async t => {
  const c = await crew(t, 'Ada', 'Bea', 'Cat'), post = (n, p, body) => c.call('POST', p, { token: c.T[n], body });
  await c.send('Ada', 'Bea', 'rude thing'); await c.send('Cat', 'Bea', 'nice thing'); assert.doesNotMatch(c.cli('reports'), /rude/);
  assert.equal((await post('Bea', '/v1/messages/block', { name: 'Ada', report: true })).s, 200); assert.equal((await c.send('Ada', 'Bea', 'again')).b.error, 'not_taking'); assert.equal((await c.send('Bea', 'Ada', 'x')).b.error, 'not_taking');
  const m = await c.mail('Bea'); assert.deepEqual(m.blocked, ['Ada']); assert.deepEqual(m.list.map(x => x.with), ['Cat']); assert.equal((await c.call('GET', '/v1/board', { token: c.T.Bea })).b.me.unread, 1);
  assert.match(c.cli('reports'), /rude thing/); assert.doesNotMatch(c.cli('reports'), /nice thing/, 'only reported messages are shown to the owner');
  c.cli('mute', 'Ada'); assert.equal((await c.send('Ada', 'Cat', 'x')).b.error, 'muted'); c.cli('unmute', 'Ada'); await post('Bea', '/v1/messages/block', { name: 'Ada', on: false }); assert.equal((await c.send('Ada', 'Bea', 'sorry')).s, 200);
  await post('Bea', '/v1/messages/inbox', { open: false }); assert.equal((await c.send('Ada', 'Bea', 'x')).b.error, 'not_taking'); assert.equal((await c.mail('Bea')).inbox, false);
  const n = () => c.db.prepare('SELECT count(*) n FROM messages').get().n; assert.equal(n(), 3); prune(c.db, c.clock.t + 31 * 864e5); assert.equal(n(), 1, 'reported ones are kept longer'); prune(c.db, c.clock.t + 91 * 864e5); assert.equal(n(), 0);
  assert.equal(cleanBody('a\u202Eb\nc').body, 'ab c'); assert.equal(cleanBody('what a RuDe-word', ['rude']).error, 'bad_words'); assert.equal(cleanBody('Ok. See you at Rheirrune...').body, 'Ok. See you at Rheirrune...');
});
