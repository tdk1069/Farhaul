import { dirname, join } from 'node:path';
import { backup, getSetting, openDb, setSetting } from './db.js';
import { cleanName, issueLink, nameKey } from './pilots.js';

const HELP = `Usage: node src/cli.js <command>
  list                 every pilot, best credits first
  flagged              pilots with odd-looking reports
  hide <name>          take off the leaderboard (the pilot is not told)
  show <name>          put back on the leaderboard and clear the flag
  rename <name> <new>  quote names that contain spaces
  revoke <name>        sign out everywhere and keep the name blocked
  restore <name>       undo revoke (the pilot needs a link code to return)
  delete <name>        remove the pilot and free the name
  link <name>          a sign-in code for a pilot who lost their device, valid 60 minutes
  joins open|closed    allow or stop new pilots
  reports              messages that players have reported
  handled <name>       clear the reports against a pilot
  mute|unmute <name>   stop a pilot sending messages, or let them again
  undiscover <name>    remove every first discovery a pilot has claimed
  resetprices          put every market back to normal
  backup               write a backup now`;

const path = process.env.DB_PATH || './data/farhaul.db', db = openDb(path), [cmd, a, b] = process.argv.slice(2);
const stop = m => { console.error(m); process.exit(1); };
const find = () => (a && db.prepare('SELECT * FROM pilots WHERE name_key = ?').get(nameKey(a))) || stop(`No pilot called ${a ?? '(no name given)'}`);
const set = (sql, msg) => { const p = find(); db.prepare(sql).run(p.id); console.log(`${p.name}: ${msg}`); };
const table = where => console.table(db.prepare(`SELECT p.name, s.best_credits, s.best_kills, s.jumps, s.ship, p.hidden, p.revoked, p.flag, datetime(p.last_seen / 1000, 'unixepoch') last_seen
  FROM pilots p LEFT JOIN stats s ON s.pilot_id = p.id ${where} ORDER BY s.best_credits DESC`).all());

const CMD = {
  list() { table(''); console.log('New pilots:', getSetting(db, 'joins', 'open')); },
  flagged() { table('WHERE p.flag IS NOT NULL'); },
  hide() { set('UPDATE pilots SET hidden = 1 WHERE id = ?', 'hidden'); },
  show() { set('UPDATE pilots SET hidden = 0, flag = NULL, flagged_at = NULL WHERE id = ?', 'shown, flag cleared'); },
  rename() {
    const p = find(), n = cleanName(b); if (!n) stop('That name is not allowed');
    const other = db.prepare('SELECT id FROM pilots WHERE name_key = ?').get(nameKey(n)); if (other && other.id !== p.id) stop('That name is taken');
    db.prepare('UPDATE pilots SET name = ?, name_key = ? WHERE id = ?').run(n, nameKey(n), p.id); console.log(`${p.name} is now ${n}`);
  },
  revoke() { const p = find(); db.prepare('DELETE FROM tokens WHERE pilot_id = ?').run(p.id); db.prepare('DELETE FROM link_codes WHERE pilot_id = ?').run(p.id); set('UPDATE pilots SET revoked = 1 WHERE id = ?', 'revoked'); },
  restore() { set('UPDATE pilots SET revoked = 0 WHERE id = ?', 'restored; use "link" to let them back in'); },
  delete() { set('DELETE FROM pilots WHERE id = ?', 'deleted'); },
  link() { const p = find(); if (p.revoked) stop('Restore this pilot first'); console.log(`${p.name}: ${issueLink(db, p.id, Date.now(), 60)} (60 minutes, one use)`); },
  reports() { console.table(db.prepare(`SELECT f.name "from", t.name "to", m.body, datetime(m.at / 1000, 'unixepoch') sent, f.muted FROM messages m JOIN pilots f ON f.id = m.from_id JOIN pilots t ON t.id = m.to_id
    WHERE m.reported_at IS NOT NULL ORDER BY m.id DESC LIMIT 200`).all().map(r => ({ ...r }))); },
  handled() { set('UPDATE messages SET reported_at = NULL WHERE from_id = ?', 'reports cleared'); },
  mute() { set('UPDATE pilots SET muted = 1 WHERE id = ?', 'muted'); },
  unmute() { set('UPDATE pilots SET muted = 0 WHERE id = ?', 'may send again'); },
  undiscover() { set('DELETE FROM discoveries WHERE pilot_id = ?', 'discoveries removed'); },
  resetprices() { db.exec('DELETE FROM pressure'); console.log('Every market is back to normal'); },
  joins() { if (!['open', 'closed'].includes(a)) stop(HELP); setSetting(db, 'joins', a); console.log('New pilots:', a); },
  backup() { console.log(backup(db, process.env.BACKUP_DIR || join(dirname(path), 'backups'))); }
};
if (!Object.hasOwn(CMD, cmd ?? '')) stop(HELP);
CMD[cmd](); db.close();
