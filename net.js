'use strict';
/* Farhaul: the optional online part. The game never waits for anything here, and
   with no server, or on any other site, it plays exactly as it does alone. */

const Net = (() => {
  const HOME = 'https://farhaul-api.litening.uk', KEYN = 'farhaul.net';
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  /* Online only on the live site. To test locally: localStorage['farhaul.api'] = 'http://localhost:8787' */
  const local = ['localhost', '127.0.0.1'].includes(location.hostname) && read('farhaul.api');
  const api = location.hostname === 'tdk1069.github.io' ? HOME : local && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(local) ? local : null;
  const on = !!api, GAP = 30000, FRESH = 60000;

  let me = null; // { token, name }: kept out of G, because players share save codes
  if (on) try { const m = JSON.parse(read(KEYN)); if (m && typeof m.token === 'string' && typeof m.name === 'string') me = { token: m.token, name: m.name }; } catch (e) {}
  const keep = m => { me = m; try { m ? localStorage.setItem(KEYN, JSON.stringify(m)) : localStorage.removeItem(KEYN); } catch (e) {} };

  let fails = 0, retryAt = 0, down = false, board = null, boardAt = -1e9, loading = false, pending = null, sentAt = -1e9, sending = false, timer = 0, news = 0;
  const now = () => performance.now();

  async function call(method, path, body, ms = 4000) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms), who = me;
    try {
      const r = await fetch(api + path, { method, signal: c.signal, credentials: 'omit', cache: 'no-store', headers: { ...(who && { Authorization: 'Bearer ' + who.token }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
      const d = await r.json(); if (r.status >= 500 || !d || typeof d !== 'object') throw 0;
      down = false; fails = 0;
      if (r.status === 401 && me === who) { keep(null); board = null; pending = null; paint(); }
      return r.ok ? d : { error: String(d.error) };
    } catch (e) { down = true; fails++; retryAt = now() + Math.min(600000, 15000 * 2 ** fails) * (.75 + Math.random() * .5); return { error: 'offline' }; } finally { clearTimeout(t); }
  }

  /* ---------- telling the server how you are doing ---------- */
  function report() {
    if (!me || !G) return;
    const n = v => Math.max(0, Math.round(+v || 0));
    pending = { credits: n(G.cr), ship: G.ship, kills: n(G.kills), systems: Object.keys(G.seen).length, jumps: n(G.jumps), sys: G.sys }; flush();
  }
  function flush() {
    clearTimeout(timer); if (!pending || !me || sending || document.hidden) return;
    const wait = Math.max(sentAt + GAP, retryAt) - now(); if (wait > 0) { timer = setTimeout(flush, wait + 50); return; }
    const p = pending; pending = null; sending = true; sentAt = now();
    call('POST', '/v1/report', p).then(r => { sending = false; if ((r.error === 'offline' || r.error === 'slow_down') && me && !pending) pending = p; if (!r.error) { news++; boardAt = -1e9; } refresh(); flush(); });
  }
  function refresh() {
    if (!me || loading || sending || document.hidden || mode !== 'dock' || now() < Math.max(boardAt + FRESH, retryAt)) return;
    loading = true; const who = me, asked = news;
    call('GET', '/v1/board').then(r => { loading = false; if (r.error || me !== who || !Array.isArray(r.top) || !r.me) return paint(); board = r; boardAt = asked === news ? now() : -1e9; if (r.me.name && r.me.name !== me.name) keep({ ...me, name: String(r.me.name) }); paint(); refresh(); }); // again if a report landed meanwhile
  }
  if (on) addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });

  /* ---------- what the player sees ---------- */
  const ago = ms => { const m = ms / 60000; return m < 5 ? 'now' : m < 60 ? Math.round(m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  const sysName = k => { const s = /^-?\d{1,5},-?\d{1,5}$/.test(k) ? sysK(k) : null; return s ? s.name : 'deep space'; };
  function inner() {
    if (!me) return `<h3 style="margin-top:24px">Pilots</h3><div class="row"><p>See how you compare with everyone else flying the Reach.</p><button data-a="online">Join</button></div>`;
    if (!board) return '';
    const m = board.me, listed = board.top.some(p => p.name === m.name);
    return `<h3 style="margin-top:24px">Pilots</h3>` + board.top.map((p, i) => `<div class="row"><div><b class="${p.name === m.name ? 'mint' : ''}">${i + 1}. ${esc(p.name)}</b><p class="sm">${RANKS[rankOf(+p.kills || 0)][1]}, ${esc((Object.hasOwn(SHIPS, p.ship) ? SHIPS[p.ship] : SHIPS.wren).n)}, ${esc(sysName(p.sys))}, ${ago(board.now - p.seen)}</p></div><span>${cr(+p.credits || 0)}</span></div>`).join('') +
      `<p class="dim sm" style="margin-top:8px">${listed || !m.rank ? '' : `You are number ${+m.rank} of ${+board.total}. `}Ranked by the most credits each pilot has held.</p>`;
  }
  /* Only this box is redrawn when news arrives, so buttons never move under a finger mid-tap elsewhere. */
  function paint() { const e = document.getElementById('pilots'); if (e) e.innerHTML = inner(); const s = document.getElementById('netnote'); if (s) s.textContent = note(); }
  function pilots() { if (!on) return ''; refresh(); return `<div id="pilots">${inner()}</div>`; }
  /* Near the top of the station until the player joins or says no; the section lower down stays. */
  const invite = () => !on || me || read('farhaul.nojoin') ? '' : `<div class="row" style="margin-top:16px"><div><b>Fly with others</b><p>Pick a pilot name and join the leaderboard.</p></div><div style="display:grid;gap:6px"><button class="go" data-a="online">Join</button><button data-a="notnow">Not now</button></div></div>`;
  const later = () => { try { localStorage.setItem('farhaul.nojoin', '1'); } catch (e) {} };
  const note = () => !me ? '' : down ? `Offline. Playing as ${me.name}` : `Online as ${me.name}`;
  const settings = fly => !on ? '' : `<p class="dim sm" id="netnote">${esc(note())}</p>${fly ? '' : '<button data-s="online">Online pilots</button>'}`;

  const WHY = { offline: 'The server is not answering. Try again later.', taken: 'Another pilot has that name.', bad_name: 'Use 3 to 16 letters, numbers or spaces.', closed: 'New pilots are not being taken on right now.', full: 'The register is full.', slow_down: 'Too many tries. Wait a while.', bad_code: 'That code is wrong or has expired.', signed_out: 'You have been signed out. Join again.' };
  const why = e => WHY[e] || 'That did not work. Try again.';
  const SHEETS = {
    online: () => me ? `<h2>Online pilots</h2><p>You fly as <b>${esc(me.name)}</b></p><p class="dim sm">Others can see your name, credits, kills, ship and last system.</p><button data-s="netlink">Link another device</button><button data-s="netleaveask">Leave</button><button class="go" data-s="close">Done</button>`
      : `<h2>Online pilots</h2><p>Pick a pilot name to appear on the leaderboard. Your game stays on this device.</p><p class="dim sm">Everyone who joins can see your name, credits, kills, ship and last system. Don’t use your real name.</p><input class="tx" id="code" maxlength="16" placeholder="Pilot name" aria-label="Pilot name" autocomplete="off"><div class="two"><button data-s="close">Not now</button><button class="go" data-s="netjoin">Join</button></div><button data-s="netredeemask">I have a link code</button>`,
    netredeem: () => `<h2>Link this device</h2><p class="dim">On your other device, open Settings, Online pilots, Link another device. This does not move your saved game.</p><input class="tx" id="code" maxlength="12" placeholder="Code, like ABCD-2345" aria-label="Link code" autocomplete="off" autocapitalize="characters"><div class="two"><button data-s="online">Back</button><button class="go" data-s="netredeem">Link</button></div>`,
    netcode: d => `<h2>Link another device</h2><p>Enter this code there within ${+d.minutes} minutes. It works once.</p><p style="font-size:32px;letter-spacing:.08em;text-align:center"><b>${esc(d.code)}</b></p><button class="go" data-s="close">Done</button>`,
    netleave: () => `<h2>Leave the leaderboard?</h2><p>This deletes your online pilot and frees the name. Your game is not touched.</p><div class="two"><button data-s="netleave">Leave</button><button class="go" data-s="online">Stay</button></div>`
  };
  let busy = false;
  /* Runs one request for a sheet, and ignores the answer if the player has moved on. */
  async function ask(kind, path, body, done) {
    if (busy) return; busy = true; const r = await call('POST', path, body, 10000); busy = false;
    if (r.error) { if (UI.sheet === kind) { toast(why(r.error)); Snd.no(); } return; }
    done(r, UI.sheet === kind);
  }
  const typed = () => document.getElementById('code').value.trim();
  const signedIn = (r, here) => { keep({ token: String(r.token), name: String(r.name) }); board = null; boardAt = sentAt = -1e9; report(); if (here) { closeSheet(); drawDock(); } toast(`Welcome aboard, ${me.name}`); Snd.ok(); };
  const actions = {
    online() { sheet('online'); }, netredeemask() { sheet('netredeem'); }, netleaveask() { sheet('netleave'); },
    netjoin() { const name = typed(); if (name.length < 3) { toast(WHY.bad_name); return Snd.no(); } ask('online', '/v1/join', { name }, signedIn); },
    netredeem() { ask('netredeem', '/v1/redeem', { code: typed() }, signedIn); },
    netlink() { ask('online', '/v1/link', null, (r, here) => { if (here) sheet('netcode', r); }); },
    netleave() { ask('netleave', '/v1/leave', null, (r, here) => { keep(null); board = pending = null; if (here) { closeSheet(); drawDock(); } toast('You have left the leaderboard.'); }); }
  };
  return { on, report, pilots, invite, later, settings, sheets: on ? SHEETS : {}, actions: on ? actions : {} };
})();
