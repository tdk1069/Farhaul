/* The public statistics page: lasting totals, flight records and the map of first discoveries. */

/* Counters a game may send, in G.tally. SUM adds up over games and pilots; BEST keeps the highest. A test checks the game uses only these. */
export const SUM = ['kills', 'pirates', 'marks', 'hush', 'motes', 'police', 'traders', 'rocks', 'shots', 'hits', 'missiles', 'jams', 'shotdown', 'lost', 'pods', 'damage',
  'jumps', 'ly', 'secs', 'docks', 'manual', 'traps', 'scooped', 'relics',
  'bought', 'sold', 'spent', 'sales', 'profit', 'smuggled', 'earned', 'rewards', 'parcels', 'hauls', 'hauled', 'bounties', 'late', 'missed', 'jobcr', 'ships', 'shipcr', 'gear', 'gearcr'];
export const BEST = ['longest', 'farthest', 'bestsale', 'bestjob', 'bestrun'];
const ALL = new Set([...SUM, ...BEST]), MAX = 1e12, GAMES = 50, MIN = 6e4, ONLINE = 10 * MIN, LISTED = 300; // a playing game checks in every 3 minutes

/* { run, data } from a report, or null. Unknown counters are dropped, so a newer game can talk to an older server. */
export function cleanTally(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t) || typeof t.run !== 'string' || !/^[\w-]{1,24}$/.test(t.run)) return null;
  const data = {}; for (const [k, v] of Object.entries(t)) if (ALL.has(k) && Number.isInteger(v) && v > 0 && v <= MAX) data[k] = v;
  return { run: t.run, data };
}

export function statistics({ db, now }) {
  const day = t => new Date(t).toISOString().slice(0, 10), seen = 'p.hidden = 0 AND p.revoked = 0';
  const q = {
    get: db.prepare('SELECT data FROM records WHERE pilot_id = ? AND run = ?'),
    games: db.prepare('SELECT count(*) n FROM records WHERE pilot_id = ?'),
    set: db.prepare('INSERT INTO records VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET data = excluded.data'),
    daily: db.prepare(`INSERT INTO daily VALUES (:day, :pilots, :kills, :jumps, :trades, :tonnes, :finds) ON CONFLICT DO UPDATE SET pilots = pilots + excluded.pilots, kills = kills + excluded.kills,
      jumps = jumps + excluded.jumps, trades = trades + excluded.trades, tonnes = tonnes + excluded.tonnes, finds = finds + excluded.finds`),
    good: db.prepare('INSERT INTO goods_total VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET bought = bought + excluded.bought, sold = sold + excluded.sold'),
    sys: db.prepare('INSERT INTO sys_total VALUES (?, 1, ?) ON CONFLICT DO UPDATE SET trades = trades + 1, tonnes = tonnes + excluded.tonnes'),
    pilots: db.prepare(`SELECT p.id, p.name, p.last_seen, s.credits, s.best_credits, s.best_kills, s.systems, s.jumps, s.ship, (SELECT count(*) FROM discoveries d WHERE d.pilot_id = p.id) finds FROM stats s JOIN pilots p ON p.id = s.pilot_id WHERE ${seen}`),
    records: db.prepare(`SELECT r.pilot_id id, r.data FROM records r JOIN pilots p ON p.id = r.pilot_id WHERE ${seen}`),
    finds: db.prepare(`SELECT d.sys, d.pilot_id id FROM discoveries d JOIN pilots p ON p.id = d.pilot_id WHERE ${seen} ORDER BY d.at DESC, d.sys LIMIT 5000`),
    goods: db.prepare('SELECT good, bought, sold FROM goods_total ORDER BY good'),
    busy: db.prepare('SELECT sys, trades, tonnes FROM sys_total ORDER BY tonnes DESC, sys LIMIT 12'),
    ports: db.prepare('SELECT count(*) ports, total(trades) trades, total(tonnes) tonnes FROM sys_total'),
    days: db.prepare('SELECT * FROM daily WHERE day > ? ORDER BY day')
  };
  const count = o => q.daily.run({ day: day(now()), pilots: 0, kills: 0, jumps: 0, trades: 0, tonnes: 0, finds: 0, ...o });
  const join = (a, b, add) => { for (const k in b) a[k] = add && !BEST.includes(k) ? (a[k] || 0) + b[k] : Math.max(a[k] || 0, b[k]); return a; };

  /* These three run inside the caller's transaction. */
  function reported(pilot, prev, r, tally) {
    const t = now(), step = (a, b) => prev ? Math.min(500, Math.max(0, a - b)) : 0; // a first report brings a whole career, which is not today's news
    count({ pilots: +(!prev || day(prev.updated_at) !== day(t)), kills: step(r.kills, prev?.best_kills), jumps: step(r.jumps, prev?.jumps) });
    if (!tally) return;
    const old = q.get.get(pilot.id, tally.run); if (!old && q.games.get(pilot.id).n >= GAMES) return;
    q.set.run(pilot.id, tally.run, JSON.stringify(join(old ? JSON.parse(old.data) : {}, tally.data)));
  }
  function traded(sys, goods) {
    let tonnes = 0; for (const [g, n] of goods) { tonnes += Math.abs(n); q.good.run(+g, Math.max(n, 0), Math.max(-n, 0)); }
    q.sys.run(sys, tonnes); count({ trades: 1, tonnes });
  }
  const discovered = () => count({ finds: 1 });

  /* Says who is flying now, but not where any pilot is, or when the others last played. */
  function build() {
    const P = new Map(q.pilots.all().map(p => [p.id, { ...p, t: {} }])), total = {}, ships = {};
    for (const r of q.records.all()) { const p = P.get(r.id); if (p) join(p.t, JSON.parse(r.data), true); }
    let credits = 0, best = 0, finds = 0;
    for (const p of P.values()) {
      p.t.kills = Math.max(p.t.kills || 0, p.best_kills); p.t.jumps = Math.max(p.t.jumps || 0, p.jumps); p.t.systems = p.systems; p.t.finds = p.finds; p.t.credits = p.best_credits;
      credits += p.credits; best = Math.max(best, p.best_credits); finds += p.finds; ships[p.ship] = (ships[p.ship] || 0) + 1; join(total, p.t, true);
    }
    // Everyone, or in a crowd the richest and the leaders in every column, so the page can rank by any of them.
    const all = [...P.values()], keep = new Set([...all].sort((a, b) => b.best_credits - a.best_credits || a.id - b.id).slice(0, LISTED)), here = all.filter(p => now() - p.last_seen < ONLINE).sort((a, b) => a.name.localeCompare(b.name));
    for (const k of ['credits', 'kills', 'finds', 'systems', 'jumps', 'ly', 'profit', 'sales', 'sold', 'docks', 'manual', 'bounties', 'parcels', 'hauls', 'hits', 'secs', 'hush', 'rocks', 'scooped', 'smuggled', 'lost', ...BEST])
      all.filter(p => p.t[k]).sort((a, b) => b.t[k] - a.t[k] || a.id - b.id).slice(0, 10).forEach(p => keep.add(p));
    const F = q.finds.all(); let owners = new Map(), named = all.filter(p => keep.has(p)).sort((a, b) => b.t.credits - a.t.credits || a.id - b.id);
    named.forEach((p, i) => owners.set(p.id, i)); const extra = [];
    for (const f of F) if (!owners.has(f.id)) { owners.set(f.id, named.length + extra.length); extra.push(P.get(f.id)?.name ?? ''); }
    for (const k of ['systems', 'credits', 'finds']) delete total[k];
    return {
      at: now(), online: { n: here.length, names: here.slice(0, 60).map(p => p.name) }, pilots: named.map(p => ({ name: p.name, ship: p.ship, t: p.t })), others: extra,
      total: { ...total, pilots: P.size, credits, best, finds, ...q.ports.get() }, ships,
      goods: q.goods.all().map(g => [g.good, g.bought, g.sold]), busy: q.busy.all().map(s => [s.sys, s.trades, s.tonnes]),
      finds: F.map(f => [f.sys, owners.get(f.id)]), days: q.days.all(day(now() - 30 * 864e5))
    };
  }
  let page = null;
  return {
    reported, traded, discovered, stale() { page = null; },
    routes: { 'GET /v1/stats': { run() { if (!page || now() - page.at >= MIN || now() < page.at) page = build(); return page; } } }
  };
}
