import { createHash, randomBytes, randomInt } from 'node:crypto';

export const sha = s => createHash('sha256').update(s).digest('hex');
export const nameKey = n => n.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const RESERVED = ['admin', 'administrator', 'moderator', 'owner', 'system', 'server', 'farhaul', 'support', 'staff'];
const NAME = /^[A-Za-z0-9À-ÖØ-öø-ÿ](?:[A-Za-z0-9À-ÖØ-öø-ÿ .'_-]*[A-Za-z0-9À-ÖØ-öø-ÿ.])?$/;

/* Returns the tidied name, or null if it is not allowed. `blocked` holds extra words, matched anywhere. */
export function cleanName(raw, blocked = []) {
  if (typeof raw !== 'string' || raw.length > 64) return null;
  const n = raw.normalize('NFKC').trim().replace(/\s+/g, ' '), k = nameKey(n);
  if (n.length < 3 || n.length > 16 || k.length < 2 || !NAME.test(n)) return null;
  if (RESERVED.includes(k) || blocked.some(w => w && k.includes(w))) return null;
  return n;
}

export function issueToken(db, pilotId, now) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO tokens VALUES (?, ?, ?)').run(sha(token), pilotId, now);
  return token;
}

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0 or 1
export const normCode = c => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
export function issueLink(db, pilotId, now, minutes = 10) {
  const code = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  db.prepare('DELETE FROM link_codes WHERE pilot_id = ? OR expires_at < ?').run(pilotId, now);
  db.prepare('INSERT INTO link_codes VALUES (?, ?, ?)').run(sha(code), pilotId, now + minutes * 6e4);
  return code.slice(0, 4) + '-' + code.slice(4);
}

export const cleanSys = s => typeof s === 'string' && /^(0|-?[1-9]\d{0,4}),(0|-?[1-9]\d{0,4})$/.test(s);
const SHIPS = ['wren', 'finch', 'magpie', 'kestrel', 'swift', 'drover', 'harrier', 'heron', 'petrel', 'pelican', 'albatross', 'osprey', 'shrike', 'condor', 'phoenix']; // SHIPS in world.js; a test checks they match
const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
export { SHIPS };
export function cleanReport(b) {
  if (!int(b.credits, 1e12) || !int(b.kills, 1e7) || !int(b.systems, 1e6) || !int(b.jumps, 1e7)) return null;
  if (!SHIPS.includes(b.ship) || !cleanSys(b.sys)) return null;
  return { credits: b.credits, kills: b.kills, systems: b.systems, jumps: b.jumps, ship: b.ship, sys: b.sys };
}

/* Loose sanity checks. They only leave a note for the owner; nothing is refused. */
export function oddity(prev, r, now) {
  if (r.systems > r.jumps + 1) return `${r.systems} systems in ${r.jumps} jumps`;
  if (!prev) return r.credits > 1e5 && r.jumps < 5 ? `${r.credits} cr after ${r.jumps} jumps` : null;
  const secs = Math.max(0, now - prev.updated_at) / 1000, dj = r.jumps - prev.jumps, dc = r.credits - prev.best_credits, dk = r.kills - prev.best_kills;
  if (dj > secs / 3 + 5) return `${dj} jumps in ${Math.round(secs)} s`;
  if (dc > 1e5 + secs * 500) return `+${dc} cr in ${Math.round(secs)} s`;
  if (dk > secs / 2 + 20) return `+${dk} kills in ${Math.round(secs)} s`;
  return null;
}
