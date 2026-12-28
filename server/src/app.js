import http from 'node:http';
import { getSetting, transaction } from './db.js';
import { cleanName, cleanReport, issueLink, issueToken, nameKey, normCode, oddity, sha } from './pilots.js';
import { galaxy } from './galaxy.js';
import { messages } from './messages.js';
import { cleanTally, statistics } from './statistics.js';
import { ipKey, limiter } from './limits.js';

const HOUR = 36e5, MIN = 6e4, MAX_BODY = 8192, TOP = 20;
class Fail extends Error { constructor(status, code) { super(code); this.status = status; } }

export function createApp({ db, origins, trustCf = false, maxPilots = 5000, blocked = [], now = Date.now, log = console.error }) {
  const lim = limiter(now), sweeper = setInterval(lim.sweep, 10 * MIN); sweeper.unref();
  const q = {
    auth: db.prepare('SELECT p.* FROM tokens t JOIN pilots p ON p.id = t.pilot_id WHERE t.token_hash = ?'),
    seen: db.prepare('UPDATE pilots SET last_seen = ? WHERE id = ?'),
    count: db.prepare('SELECT count(*) n FROM pilots'),
    byKey: db.prepare('SELECT id FROM pilots WHERE name_key = ?'),
    add: db.prepare('INSERT INTO pilots (name, name_key, created_at, last_seen) VALUES (?, ?, ?, ?)'),
    del: db.prepare('DELETE FROM pilots WHERE id = ?'),
    stats: db.prepare('SELECT * FROM stats WHERE pilot_id = ?'),
    report: db.prepare(`INSERT INTO stats VALUES (:id, :credits, :kills, :systems, :jumps, :ship, :sys, :credits, :kills, :at)
      ON CONFLICT(pilot_id) DO UPDATE SET credits = excluded.credits, kills = excluded.kills, systems = excluded.systems, jumps = excluded.jumps,
      ship = excluded.ship, sys = excluded.sys, best_credits = max(best_credits, excluded.credits), best_kills = max(best_kills, excluded.kills), updated_at = excluded.updated_at`),
    flag: db.prepare('UPDATE pilots SET flag = ?, flagged_at = ? WHERE id = ?'),
    top: db.prepare(`SELECT p.name, p.last_seen seen, s.best_credits credits, s.best_kills kills, s.systems, s.ship, s.sys, (SELECT count(*) FROM discoveries d WHERE d.pilot_id = p.id) found FROM stats s JOIN pilots p ON p.id = s.pilot_id
      WHERE p.hidden = 0 AND p.revoked = 0 ORDER BY s.best_credits DESC, s.best_kills DESC, p.id LIMIT ${TOP}`),
    total: db.prepare('SELECT count(*) n FROM stats s JOIN pilots p ON p.id = s.pilot_id WHERE p.hidden = 0 AND p.revoked = 0'),
    above: db.prepare(`SELECT count(*) n FROM stats s JOIN pilots p ON p.id = s.pilot_id WHERE p.hidden = 0 AND p.revoked = 0
      AND (s.best_credits, s.best_kills, -p.id) > (?, ?, ?)`),
    takeLink: db.prepare('DELETE FROM link_codes WHERE code_hash = ? AND expires_at > ? RETURNING pilot_id'),
    unread: db.prepare('SELECT count(*) n FROM messages m WHERE to_id = ? AND read_at IS NULL AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.pilot_id = m.to_id AND b.blocked_id = m.from_id)'),
    pilot: db.prepare('SELECT * FROM pilots WHERE id = ?'),
    tokens: db.prepare('SELECT count(*) n FROM tokens WHERE pilot_id = ?'),
    dropOldest: db.prepare('DELETE FROM tokens WHERE token_hash = (SELECT token_hash FROM tokens WHERE pilot_id = ? ORDER BY created_at LIMIT 1)')
  };
  const need = (ok, status, code) => { if (!ok) throw new Fail(status, code); };
  let board = null, boardAt = 0; const st = statistics({ db, now });

  const routes = {
    ...st.routes, ...galaxy({ db, now, need, lim, st }), ...messages({ db, now, need, lim, blocked }),
    'POST /v1/join': { body: 1, run({ ip, body }) {
      need(getSetting(db, 'joins', 'open') === 'open', 403, 'closed');
      const name = cleanName(body.name, blocked); need(name, 400, 'bad_name');
      need(!q.byKey.get(nameKey(name)), 409, 'taken');
      need(q.count.get().n < maxPilots, 403, 'full');
      // Counted only once the name is good, so typing a few taken names costs nothing here.
      need(lim.hit('join:' + ip, 5, HOUR) && lim.hit('join', 120, HOUR), 429, 'slow_down');
      return transaction(db, () => { const t = now(), id = q.add.run(name, nameKey(name), t, t).lastInsertRowid; return { token: issueToken(db, id, t), name }; });
    } },
    'POST /v1/redeem': { body: 1, run({ ip, body }) {
      need(lim.hit('redeem:' + ip, 10, HOUR), 429, 'slow_down');
      need(typeof body.code === 'string' && body.code.length < 40, 400, 'bad_code');
      return transaction(db, () => {
        const l = q.takeLink.get(sha(normCode(body.code)), now()); need(l, 400, 'bad_code');
        const p = q.pilot.get(l.pilot_id); need(!p.revoked, 400, 'bad_code');
        if (q.tokens.get(p.id).n >= 10) q.dropOldest.run(p.id);
        return { token: issueToken(db, p.id, now()), name: p.name };
      });
    } },
    'POST /v1/link': { auth: 1, run({ pilot }) { need(lim.hit('link:' + pilot.id, 10, HOUR), 429, 'slow_down'); return { code: issueLink(db, pilot.id, now()), minutes: 10 }; } },
    'POST /v1/leave': { auth: 1, run({ pilot }) { q.del.run(pilot.id); board = null; st.stale(); return { ok: true }; } },
    'POST /v1/report': { auth: 1, body: 1, run({ pilot, body }) {
      need(lim.hit('report:' + pilot.id, 6, MIN), 429, 'slow_down');
      const r = cleanReport(body), at = now(); need(r, 400, 'bad_report');
      transaction(db, () => {
        const prev = q.stats.get(pilot.id), odd = oddity(prev, r, at);
        if (!prev || r.credits > prev.best_credits || r.kills > prev.best_kills) board = null; // so players see their own news at once
        q.report.run({ id: pilot.id, ...r, at }); q.seen.run(at, pilot.id); if (odd) q.flag.run(odd, at, pilot.id); st.reported(pilot, prev, r, cleanTally(body.tally));
      });
      return { ok: true, unread: q.unread.get(pilot.id).n };
    } },
    'GET /v1/board': { auth: 1, run({ pilot }) {
      if (!board || now() - boardAt > 5000) { board = { top: q.top.all(), total: q.total.get().n }; boardAt = now(); }
      const s = q.stats.get(pilot.id);
      return { now: now(), ...board, me: { name: pilot.name, unread: q.unread.get(pilot.id).n, ...(s && { rank: q.above.get(s.best_credits, s.best_kills, -pilot.id).n + 1, credits: s.best_credits, kills: s.best_kills }) } };
    } }
  };

  const readJson = req => new Promise((ok, no) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return no(new Fail(415, 'json_only'));
    if (+req.headers['content-length'] > MAX_BODY) return no(new Fail(413, 'too_big'));
    let n = 0; const parts = [];
    req.on('data', c => { if ((n += c.length) > MAX_BODY) { req.pause(); no(new Fail(413, 'too_big')); } else parts.push(c); });
    req.on('error', no); req.on('aborted', () => no(new Fail(400, 'aborted')));
    req.on('end', () => { try { const b = JSON.parse(Buffer.concat(parts)); if (!b || typeof b !== 'object' || Array.isArray(b)) throw 0; ok(b); } catch { no(new Fail(400, 'bad_json')); } });
  });

  async function handle(req) {
    const [path, search] = req.url.split('?'), origin = req.headers.origin;
    if (path === '/health') { db.prepare('SELECT 1').get(); return { ok: true }; }
    need(origin && origins.includes(origin), 403, 'origin');
    const ip = ipKey((trustCf && req.headers['cf-connecting-ip']) || req.socket.remoteAddress);
    need(lim.hit('ip:' + ip, 120, MIN), 429, 'slow_down');
    if (req.method === 'OPTIONS') return null;
    const r = Object.hasOwn(routes, `${req.method} ${path}`) && routes[`${req.method} ${path}`]; need(r, 404, 'not_found');
    let pilot;
    if (r.auth) {
      const t = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || ''); need(t, 401, 'signed_out');
      pilot = q.auth.get(sha(t[1])); need(pilot && !pilot.revoked, 401, 'signed_out');
      if (now() - pilot.last_seen > MIN) q.seen.run(now(), pilot.id);
    }
    return r.run({ ip, pilot, query: new URLSearchParams(search), body: r.body ? await readJson(req) : null });
  }

  const server = http.createServer({ requestTimeout: 10000, headersTimeout: 8000, maxHeaderSize: 16384 }, async (req, res) => {
    const h = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
    if (origins.includes(req.headers.origin)) Object.assign(h, { 'Access-Control-Allow-Origin': req.headers.origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '7200' });
    let status = 200, out;
    try { out = await handle(req); if (out === null) status = 204; }
    catch (e) { status = e instanceof Fail ? e.status : 500; out = { error: e instanceof Fail ? e.message : 'server' }; if (status === 500) log(`${req.method} ${req.url.split('?')[0]}: ${e.stack}`); }
    if (res.destroyed) return;
    if (!req.complete) h.Connection = 'close'; // an unread body must not run into the next request
    if (status === 204) return res.writeHead(204, h).end();
    res.writeHead(status, { ...h, 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(out));
  });
  server.maxConnections = 500;
  server.on('close', () => clearInterval(sweeper));
  return server;
}
