import { nameKey } from './pilots.js';

const MIN = 6e4, DAY = 864e5;
const LINK = /:\/\/|www\.|@\w+\.|\b[\w-]+\.(?:com|net|org|io|gg|me|co|uk|ru|xyz|info|biz|app|dev|link|site|online|shop|tv|ly|be)\b/i;

/* Returns { body } or { error }. Control and direction-changing characters are dropped. */
export function cleanBody(raw, blocked = []) {
  if (typeof raw !== 'string' || raw.length > 1000) return { error: 'bad_message' };
  const body = raw.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\ud800-\udfff]/gu, '').replace(/\s+/g, ' ').trim();
  if (!body || [...body].length > 140) return { error: 'bad_message' };
  if (LINK.test(body)) return { error: 'no_links' };
  const words = body.split(' ').map(nameKey); if (blocked.some(w => w && words.some(x => x.includes(w)))) return { error: 'bad_words' };
  return { body };
}

export function messages({ db, now, need, lim, blocked }) {
  const q = {
    who: db.prepare('SELECT * FROM pilots WHERE name_key = ? AND revoked = 0'),
    flown: db.prepare(`SELECT 1 WHERE EXISTS (SELECT 1 FROM stats WHERE pilot_id = :me AND jumps > 0)
      OR EXISTS (SELECT 1 FROM discoveries WHERE pilot_id = :me) OR EXISTS (SELECT 1 FROM trades WHERE pilot_id = :me)`),
    barred: db.prepare('SELECT 1 FROM blocks WHERE (pilot_id = ? AND blocked_id = ?) OR (pilot_id = ? AND blocked_id = ?)'),
    replied: db.prepare('SELECT 1 FROM messages WHERE from_id = ? AND to_id = ? LIMIT 1'),
    sent: db.prepare('SELECT count(*) n FROM messages WHERE from_id = ? AND to_id = ?'),
    add: db.prepare('INSERT INTO messages (from_id, to_id, body, at) VALUES (?, ?, ?, ?)'),
    list: db.prepare(`SELECT m.id, m.from_id = :me mine, p.name "with", m.body, m.at, (m.to_id = :me AND m.read_at IS NULL) unread, m.reported_at IS NOT NULL reported
      FROM messages m JOIN pilots p ON p.id = CASE WHEN m.from_id = :me THEN m.to_id ELSE m.from_id END
      WHERE (m.from_id = :me OR m.to_id = :me) AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.pilot_id = :me AND b.blocked_id = p.id) ORDER BY m.id DESC LIMIT 150`),
    blocks: db.prepare('SELECT p.name FROM blocks b JOIN pilots p ON p.id = b.blocked_id WHERE b.pilot_id = ? ORDER BY p.name'),
    read: db.prepare('UPDATE messages SET read_at = ? WHERE to_id = ? AND from_id = ? AND read_at IS NULL AND id <= ?'),
    block: db.prepare('INSERT INTO blocks VALUES (?, ?) ON CONFLICT DO NOTHING'), unblock: db.prepare('DELETE FROM blocks WHERE pilot_id = ? AND blocked_id = ?'),
    nblocks: db.prepare('SELECT count(*) n FROM blocks WHERE pilot_id = ?'),
    report: db.prepare('UPDATE messages SET reported_at = ? WHERE to_id = ? AND from_id = ? AND reported_at IS NULL'),
    inbox: db.prepare('UPDATE pilots SET inbox = ? WHERE id = ?')
  };
  const other = (pilot, name) => { need(typeof name === 'string' && name.length <= 64, 400, 'no_pilot'); const p = q.who.get(nameKey(name)); need(p && p.id !== pilot.id, 404, 'no_pilot'); return p; };
  const calm = pilot => need(lim.hit('mail:' + pilot.id, 30, MIN), 429, 'slow_down');
  return {
    'GET /v1/messages': { auth: 1, run: ({ pilot }) => ({ now: now(), inbox: !!pilot.inbox, blocked: q.blocks.all(pilot.id).map(b => b.name), list: q.list.all({ me: pilot.id }).reverse().map(m => ({ ...m, mine: !!m.mine, unread: !!m.unread, reported: !!m.reported })) }) },
    'POST /v1/message': { auth: 1, body: 1, run({ pilot, body }) {
      need(!pilot.muted, 403, 'muted');
      const to = other(pilot, body.to), m = cleanBody(body.body, blocked), known = q.replied.get(to.id, pilot.id); need(known || q.flown.get({ me: pilot.id }), 403, 'fly_first'); need(!m.error, 400, m.error);
      // One answer for both cases, so nobody is told that they were blocked.
      need(to.inbox && !q.barred.get(to.id, pilot.id, pilot.id, to.id), 403, 'not_taking');
      if (!known) { // a stranger until they answer
        const n = q.sent.get(pilot.id, to.id).n; need(n < 3, 403, 'await_reply'); need(n || lim.hit('strangers:' + pilot.id, 10, DAY), 429, 'slow_down');
      }
      need(lim.hit('send:' + pilot.id, 10, MIN) && lim.hit('sendday:' + pilot.id, 300, DAY), 429, 'slow_down');
      q.add.run(pilot.id, to.id, m.body, now()); return { ok: true };
    } },
    'POST /v1/messages/read': { auth: 1, body: 1, run({ pilot, body }) { calm(pilot); need(Number.isSafeInteger(body.upto), 400, 'bad_message'); q.read.run(now(), pilot.id, other(pilot, body.with).id, body.upto); return { ok: true }; } },
    'POST /v1/messages/block': { auth: 1, body: 1, run({ pilot, body }) {
      calm(pilot); const p = other(pilot, body.name);
      if (body.report === true) q.report.run(now(), pilot.id, p.id);
      if (body.on === false) q.unblock.run(pilot.id, p.id); else { need(q.nblocks.get(pilot.id).n < 500, 403, 'slow_down'); q.block.run(pilot.id, p.id); }
      return { ok: true };
    } },
    'POST /v1/messages/inbox': { auth: 1, body: 1, run({ pilot, body }) { calm(pilot); need(typeof body.open === 'boolean', 400, 'bad_message'); q.inbox.run(+body.open, pilot.id); return { ok: true }; } }
  };
}
