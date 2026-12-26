import { dirname, join } from 'node:path';
import { backup, listBackups, openDb, prune } from './db.js';
import { createApp } from './app.js';

const env = process.env, list = s => (s || '').split(',').map(x => x.trim()).filter(Boolean);
const port = +(env.PORT || 8787), dbPath = env.DB_PATH || './data/farhaul.db', backups = env.BACKUP_DIR || join(dirname(dbPath), 'backups');
const origins = list(env.ALLOWED_ORIGINS);
if (!origins.length) { console.error('Set ALLOWED_ORIGINS, for example https://tdk1069.github.io'); process.exit(1); }

const db = openDb(dbPath);
const server = createApp({ db, origins, trustCf: env.TRUST_CF_IP === '1', maxPilots: +(env.MAX_PILOTS || 5000), blocked: list(env.BLOCKED_WORDS).map(w => w.toLowerCase()) });
server.listen(port, env.HOST || '127.0.0.1', () => console.log(`farhaul-server on ${port}, origins ${origins.join(' ')}`));

/* Backs up at about 23:00 UTC, ahead of the midnight VM backup, or at once if a day was missed. */
function nightly() {
  try {
    const now = new Date(), today = now.toISOString().slice(0, 10), last = listBackups(backups).at(-1)?.slice(8, 18);
    const missed = !last || last < new Date(now - 864e5).toISOString().slice(0, 10);
    if (missed || (now.getUTCHours() === 23 && last !== today)) { const n = prune(db); console.log(`backup ${backup(db, backups)}, ${n} unused names freed`); }
  } catch (e) { console.error('backup failed:', e.message); }
}
nightly(); setInterval(nightly, 10 * 6e4).unref();

for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); server.closeIdleConnections(); setTimeout(() => process.exit(0), 4000).unref(); });
