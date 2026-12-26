import { cleanSys } from './pilots.js';
import { transaction } from './db.js';

/* Normal stock of each good: GOODS[i].q in world.js (a test checks they match). Hush relics have no market to move. */
export const STOCK = [44, 34, 30, 36, 30, 26, 20, 18, 18, 14, 12, 6, 14, 12];
const HALF = 12 * 36e5, PUSH = .3, LOW = .6, HIGH = 1.5, DAY = 864e5;
export const fade = ms => 2 ** (-Math.max(0, ms) / HALF);
/* Total tonnes pushed, to a price multiplier. One normal stock moves the price by about a third. */
export const multiplier = (good, tonnes) => Math.min(HIGH, Math.max(LOW, Math.exp(PUSH * tonnes / STOCK[good])));

export function galaxy({ db, now, need, lim, st }) {
  const q = {
    trade: db.prepare('INSERT INTO trades VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING'),
    get: db.prepare('SELECT tonnes, at FROM pressure WHERE sys = ? AND good = ? AND pilot_id = ?'),
    set: db.prepare('INSERT INTO pressure VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET tonnes = excluded.tonnes, at = excluded.at'),
    claim: db.prepare('INSERT INTO discoveries VALUES (?, ?, ?) ON CONFLICT DO NOTHING'),
    // Your own trades are left out, so nobody can push a price and then profit from it alone.
    others: db.prepare(`SELECT r.sys, r.good, r.tonnes, r.at FROM pressure r JOIN pilots p ON p.id = r.pilot_id
      WHERE r.sys IN (SELECT value FROM json_each(?)) AND r.pilot_id <> ? AND p.revoked = 0 AND p.hidden = 0`),
    found: db.prepare(`SELECT d.sys, p.name FROM discoveries d JOIN pilots p ON p.id = d.pilot_id
      WHERE d.sys IN (SELECT value FROM json_each(?)) AND p.revoked = 0 AND p.hidden = 0`)
  };
  return {
    'GET /v1/systems': { auth: 1, run({ pilot, query }) {
      const keys = (query.get('at') || '').split(';'); need(keys.length <= 80 && keys.every(cleanSys), 400, 'bad_system');
      const out = {}, t = now(), sum = new Map(), at = s => out[s] ??= {}, list = JSON.stringify(keys);
      for (const r of q.others.all(list, pilot.id)) { const k = r.sys + '|' + r.good; sum.set(k, (sum.get(k) || 0) + r.tonnes * fade(t - r.at)); }
      for (const [k, v] of sum) { const [s, g] = k.split('|'), m = Math.round(multiplier(+g, v) * 1000) / 1000; if (Math.abs(m - 1) >= .005) (at(s).v ??= {})[g] = m; }
      for (const r of q.found.all(list)) at(r.sys).by = r.name;
      return { systems: out };
    } },
    'POST /v1/trade': { auth: 1, body: 1, run({ pilot, body }) {
      need(lim.hit('trade:' + pilot.id, 20, 6e4) && lim.hit('tradeday:' + pilot.id, 1000, DAY), 429, 'slow_down');
      const g = body.goods; need(typeof body.id === 'string' && /^[\w-]{8,40}$/.test(body.id) && cleanSys(body.sys) && g && typeof g === 'object' && !Array.isArray(g), 400, 'bad_trade');
      const L = Object.entries(g); need(L.length && L.length <= STOCK.length && L.every(([k, n]) => /^\d{1,2}$/.test(k) && +k < STOCK.length && String(+k) === k && Number.isInteger(n) && n && Math.abs(n) <= 300), 400, 'bad_trade');
      transaction(db, () => {
        const t = now(); if (!q.trade.run(pilot.id, body.id, body.sys, JSON.stringify(g), t).changes) return; // a retry
        st.traded(body.sys, L);
        for (const [k, n] of L) {
          const o = q.get.get(body.sys, +k, pilot.id), cap = STOCK[k]; // so no pilot alone moves a price by more than about a third
          q.set.run(body.sys, +k, pilot.id, Math.max(-cap, Math.min(cap, (o ? o.tonnes * fade(t - o.at) : 0) + n)), t);
        }
      });
      return { ok: true };
    } },
    'POST /v1/dock': { auth: 1, body: 1, run({ pilot, body }) {
      need(cleanSys(body.sys), 400, 'bad_system'); if (body.sys === '0,0') return { first: false }; // everyone starts at Halden
      need(lim.hit('dock:' + pilot.id, 30, 36e5) && lim.hit('dockday:' + pilot.id, 200, DAY), 429, 'slow_down');
      return { first: transaction(db, () => { const won = q.claim.run(body.sys, pilot.id, now()).changes === 1; if (won) st.discovered(); return won; }) };
    } }
  };
}
