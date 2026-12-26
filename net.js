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
    pending = { credits: n(G.cr), ship: G.ship, kills: n(G.kills), systems: Object.keys(G.seen).length, jumps: n(G.jumps), sys: G.sys, tally: Object.fromEntries(Object.entries(G.tally || {}).map(([k, v]) => [k, k === 'run' ? String(v) : n(v)])) }; flush();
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
  if (on) addEventListener('visibilitychange', () => { if (!document.hidden) { flush(); post(); } });

  /* ---------- the shared galaxy: prices and first discoveries ---------- */
  const HALF = 12 * 36e5, seen = new Map(), asking = new Set(); // seen: system key -> { v: multipliers, by: discoverer, at }
  let Q = { out: [], open: null, held: null }; // waiting to be sent; trades since docking; prices fixed while docked
  if (on) try { const q = JSON.parse(read('farhaul.netq')); if (q && Array.isArray(q.out)) Q = { out: q.out, open: q.open || null, held: q.held || null }; } catch (e) {}
  const keepQ = () => { try { localStorage.setItem('farhaul.netq', JSON.stringify(Q)); } catch (e) {} };
  const faded = (e, g) => { const age = Date.now() - e.at, m = e.v[g]; return m && age < HALF ? Math.exp(Math.log(m) * 2 ** (-Math.max(0, age) / HALF)) : 1; };
  function multiplier(k, g) {
    if (!me || !G) return 1;
    if (G.place === 'dock' && k === G.sys) return Q.held && Q.held.sys === k && Q.held.v[g] || 1; // never moves under a finger
    const e = seen.get(k); return e ? faded(e, g) : 1;
  }
  if (on) shared = multiplier;

  let postT = 0, posting = false, postWait = 0;
  function post() {
    clearTimeout(postT); if (!me || posting || !Q.out.length || document.hidden) return;
    const wait = Math.max(postWait, retryAt) - now(); if (wait > 0) { postT = setTimeout(post, wait + 50); return; }
    const m = Q.out[0], who = me; posting = true;
    call('POST', m.p, m.b).then(r => {
      posting = false; if (me !== who) return;
      if (r.error === 'offline' || r.error === 'slow_down') { postWait = now() + 60000; return post(); }
      Q.out.shift(); keepQ();
      if (r.first) { const s = sysK(m.b.sys); seen.set(m.b.sys, { v: {}, at: Date.now(), ...seen.get(m.b.sys), by: me.name }); boardAt = -1e9; if (s) toast(`You are the first pilot to dock at ${s.name}.`); refresh(); paintFound(); }
      post();
    });
  }
  const queue = (p, b) => { Q.out.push({ p, b }); Q.out = Q.out.slice(-40); keepQ(); post(); };
  const closeTrade = () => { const o = Q.open; Q.open = null; if (!o) return; const goods = {}; for (const g in o.goods) if (o.goods[g]) goods[g] = clamp(o.goods[g], -300, 300); if (Object.keys(goods).length) queue('/v1/trade', { id: o.id, sys: o.sys, goods }); };
  function trade(g, n) { // counted up while docked and sent at launch, so changing your mind leaves no mark
    if (!me || g > 13 || !n) return; if (Q.open && Q.open.sys !== G.sys) closeTrade();
    if (!Q.open) Q.open = { id: Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join(''), sys: G.sys, goods: {} };
    Q.open.goods[g] = (Q.open.goods[g] || 0) + n; keepQ();
  }
  function claim() { // the first pilot to dock somewhere gets their name on it
    const k = G && G.sys, e = seen.get(k); if (!me || !G || G.place !== 'dock' || k === '0,0' || e && e.by || Q.out.some(m => m.p === '/v1/dock' && m.b.sys === k)) return; queue('/v1/dock', { sys: k });
  }
  function docked() { if (!me) return; const e = seen.get(G.sys), v = {}; if (e) for (const g in e.v) v[g] = faded(e, g); Q.held = { sys: G.sys, v }; keepQ(); claim(); look(); }
  function launched() { if (!on) return; closeTrade(); Q.held = null; keepQ(); look(); report(); } // the report made on docking came before any buying or selling

  /* Fetches news of these systems, or of everywhere within a jump. */
  function look(k) {
    if (!me || !G || document.hidden || now() < retryAt) return;
    const s = here(), old = Date.now() - 120000, keys = [...new Set(k ? [k] : [G.sys, G.dest, ...near(s, ship().range).map(o => o.k)])].filter(x => x && !asking.has(x) && !((seen.get(x) || {}).at > old)).slice(0, 80); if (!keys.length) return;
    const who = me; keys.forEach(x => asking.add(x));
    call('GET', '/v1/systems?at=' + encodeURIComponent(keys.join(';'))).then(r => {
      keys.forEach(x => asking.delete(x)); if (r.error || !r.systems || me !== who) return;
      if (seen.size > 2000) seen.clear();
      for (const x of keys) { const d = Object.hasOwn(r.systems, x) ? r.systems[x] : {}, v = {}; for (const g in d.v || {}) if (+d.v[g] > 0) v[g] = clamp(+d.v[g], .6, 1.5); seen.set(x, { v, by: d.by ? String(d.by) : null, at: Date.now() }); }
      paintFound();
    });
  }
  /* A word in the market when other pilots have moved a price. */
  const mood = (k, g) => { const m = multiplier(k, g); return m < .97 ? '<small class="hot">Other pilots have been selling</small>' : m > 1.03 ? '<small class="mint">Other pilots have been buying</small>' : ''; };
  let foundK = null;
  const foundText = () => { const e = seen.get(foundK); return !me || !e || foundK === '0,0' ? '' : e.by ? `First docked at by ${e.by}` : 'No online pilot has docked here yet'; };
  function paintFound() { const e = document.getElementById('found'); if (e) e.textContent = foundText(); }
  function found(k) { if (!on || !me) return ''; foundK = k; look(k); return `<p class="sm mint" id="found">${esc(foundText())}</p>`; }

  /* ---------- new versions of the game ---------- */
  /* index.html names the version in its script tags. Browsers may hold an old page for 10 minutes, so ask the site directly. */
  const sess = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} } };
  const page = (q, cache, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(location.pathname + q, { cache, signal: c.signal }).then(r => { if (!r.ok) throw 0; return r.text(); }).finally(() => clearTimeout(t)); };
  const verOf = s => (/main\.js\?v=(\d+(?:\.\d+){0,2})(?![\d.])/.exec(s) || [])[1] || ''; // '11.1.2'
  const newer = (a, b) => { const x = a.split('.'), y = b.split('.'); for (let i = 0; i < 3; i++) { const d = (+x[i] || 0) - (+y[i] || 0); if (d) return d > 0; } return false; };
  const version = () => { const tag = document.querySelector('script[src^="main.js?v="]'); return tag ? verOf(tag.getAttribute('src')) : ''; };
  /* Calls found(version) if there is a newer one, offering each only once a visit, and tell(text) with the result. */
  function update(found, tell) {
    const mine = version(); if (!on || !mine) return; tell('Checking for updates…');
    page('?t=' + Date.now(), 'no-store', 5000).then(s => {
      const v = verOf(s); if (!v) throw 0; if (!newer(v, mine)) return tell('Up to date'); // an older answer is only a slow copy of the site
      if (sess.get('farhaul.tried') === v) return tell(`Version ${v} has not reached this device yet. Try again in 10 minutes`); tell(`Version ${v} is ready`); found(v);
    }).catch(() => tell('Could not check for updates'));
  }
  function upgrade(v, giveUp) { page('', 'reload', 6000).then(() => { sess.set('farhaul.tried', v); sess.set('farhaul.go', '1'); location.replace(location.pathname + '?v=' + v); }).catch(giveUp); }
  function resuming() { const g = sess.get('farhaul.go') === '1'; sess.set('farhaul.go', null); return g; }

  /* ---------- messages between pilots ---------- */
  let mail = null, mailT = 0;
  function loadMail() {
    clearTimeout(mailT); if (!me || document.hidden || !['msgs', 'chat'].includes(UI.sheet)) return Promise.resolve();
    const who = me; return call('GET', '/v1/messages').then(r => {
      if (me !== who) return; if (!r.error && Array.isArray(r.list)) { mail = r; if (UI.sheet === 'chat') markRead(); }
      paintMail(); if (['msgs', 'chat'].includes(UI.sheet)) mailT = setTimeout(loadMail, r.error ? 60000 : 15000);
    });
  }
  let chatWith = '';
  const talk = () => mail ? mail.list.filter(m => m.with === chatWith) : [];
  function markRead() { const u = talk().filter(m => m.unread); if (!u.length) return; const w = chatWith; u.forEach(m => m.unread = false); if (board) board.me.unread = Math.max(0, (+board.me.unread || 0) - u.length); paint(); call('POST', '/v1/messages/read', { with: w, upto: +u.at(-1).id }); }
  const wait = () => `<p class="dim">${down ? 'The server is not answering. Try again later.' : 'Fetching messages…'}</p>`;
  function threads() {
    if (!mail) return wait(); const T = new Map(); for (const m of mail.list) { const t = T.get(m.with) || { n: 0 }; if (m.unread) t.n++; t.last = m; T.delete(m.with); T.set(m.with, t); }
    const L = [...T].reverse();
    return (L.length ? L.map(([w, t]) => `<div class="row"><div><b>${esc(w)}</b><p class="sm" style="overflow-wrap:anywhere">${t.last.mine ? 'You: ' : ''}${esc(String(t.last.body).slice(0, 60))}</p></div><button data-s="chat" data-v="${esc(w)}" class="${t.n ? 'go' : ''}">${t.n ? t.n + ' new' : 'Open'}</button></div>`).join('') : '<p class="dim">Nothing yet. Tap Message beside a pilot on the leaderboard.</p>') +
      (mail.blocked || []).map(b => `<div class="row"><p>${esc(b)} is blocked.</p><button data-s="unblock" data-v="${esc(b)}">Unblock</button></div>`).join('');
  }
  const log = () => !mail ? wait() : talk().slice(-30).map(m => `<p style="overflow-wrap:anywhere;${m.mine ? 'text-align:right' : ''}" class="${m.mine ? 'dim' : ''}">${esc(m.body)}<br><span class="dim sm">${ago(mail.now - m.at)}</span></p>`).join('') || '<p class="dim">Say hello. New pilots get three messages until they answer.</p>';
  function paintMail() { const t = document.getElementById('threads'), c = document.getElementById('chatlog'), i = document.getElementById('inbox'); if (t) t.innerHTML = threads(); if (c) { c.innerHTML = log(); c.scrollTop = 1e6; } if (i) i.textContent = inboxText(); }
  const inboxText = () => mail && !mail.inbox ? 'Turn messages on' : 'Turn messages off';

  /* ---------- what the player sees ---------- */
  const ago = ms => { const m = ms / 60000; return m < 5 ? 'now' : m < 60 ? Math.round(m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  const sysName = k => { const s = /^-?\d{1,5},-?\d{1,5}$/.test(k) ? sysK(k) : null; return s ? s.name : 'deep space'; };
  const more = '<p style="margin-top:14px"><a href="stats.html" class="mint">See the galaxy’s statistics</a></p>';
  function inner() {
    if (!me) return `<h3 style="margin-top:24px">Pilots</h3><div class="row"><p>See how you compare with everyone else flying the Reach.</p><button data-a="online">Join</button></div>${more}`;
    if (!board) return '';
    const m = board.me, listed = board.top.some(p => p.name === m.name);
    return `<h3 style="margin-top:24px">Pilots</h3>` + board.top.map((p, i) => `<div class="row"><div><b class="${p.name === m.name ? 'mint' : ''}">${i + 1}. ${esc(p.name)}</b><p class="sm">${RANKS[rankOf(+p.kills || 0)][1]}, ${esc((Object.hasOwn(SHIPS, p.ship) ? SHIPS[p.ship] : SHIPS.wren).n)}, ${esc(sysName(p.sys))}, ${ago(board.now - p.seen)}${+p.found ? `, ${+p.found} first dock${+p.found > 1 ? 's' : ''}` : ''}</p></div><div style="display:grid;gap:4px;text-align:right"><span>${cr(+p.credits || 0)}</span>${p.name === m.name ? '' : `<button data-a="pm" data-v="${esc(p.name)}">Message</button>`}</div></div>`).join('') +
      `<p class="dim sm" style="margin-top:8px">${listed || !m.rank ? '' : `You are number ${+m.rank} of ${+board.total}. `}Ranked by the most credits each pilot has held.</p><div class="wide"><button data-a="msgs">${+m.unread ? `Messages, ${+m.unread} new` : 'Messages'}</button></div>${more}`;
  }
  /* Only this box is redrawn when news arrives, so buttons never move under a finger mid-tap elsewhere. */
  function paint() { const e = document.getElementById('pilots'); if (e) e.innerHTML = inner(); const s = document.getElementById('netnote'); if (s) s.textContent = note(); }
  function pilots() { if (!on) return ''; refresh(); return `<div id="pilots">${inner()}</div>`; }
  /* Near the top of the station until the player joins or says no; the section lower down stays. */
  const invite = () => me && board && +board.me.unread ? `<div class="row" style="margin-top:16px"><b>${+board.me.unread} new message${+board.me.unread > 1 ? 's' : ''}</b><button class="go" data-a="msgs">Read</button></div>` : !on || me || read('farhaul.nojoin') ? '' : `<div class="row" style="margin-top:16px"><div><b>Fly with others</b><p>Pick a pilot name and join the leaderboard.</p></div><div style="display:grid;gap:6px"><button class="go" data-a="online">Join</button><button data-a="notnow">Not now</button></div></div>`;
  const later = () => { try { localStorage.setItem('farhaul.nojoin', '1'); } catch (e) {} };
  const note = () => !me ? '' : down ? `Offline. Playing as ${me.name}` : `Online as ${me.name}`;
  const settings = fly => !on ? '' : `<p class="dim sm" id="netnote">${esc(note())}</p>${fly ? '' : '<button data-s="online">Online pilots</button>'}`;

  const WHY = { offline: 'The server is not answering. Try again later.', taken: 'Another pilot has that name.', bad_name: 'Use 3 to 16 letters, numbers or spaces.', closed: 'New pilots are not being taken on right now.', full: 'The register is full.', slow_down: 'Too many tries. Wait a while.', no_links: 'Links are not allowed.', bad_words: 'Try other words.', bad_message: 'Write up to 140 characters.', not_taking: 'That pilot is not taking messages from you.', await_reply: 'Wait for them to answer first.', fly_first: 'Make your first jump before sending messages.', muted: 'The game’s owner has stopped your messages.', no_pilot: 'That pilot has gone.', bad_code: 'That code is wrong or has expired.', signed_out: 'You have been signed out. Join again.' };
  const why = e => WHY[e] || 'That did not work. Try again.';
  const SHEETS = {
    msgs: () => `<h2>Messages</h2><div id="threads" style="max-height:46vh;overflow-y:auto">${threads()}</div><p class="dim sm">Messages last 30 days. Don’t share personal details: the game’s owner can read them.</p><button data-s="inbox" id="inbox">${inboxText()}</button><button class="go" data-s="close">Done</button>`,
    chat: () => `<h2>${esc(chatWith)}</h2><div id="chatlog" style="max-height:38vh;overflow-y:auto;display:grid;gap:10px;user-select:text;-webkit-user-select:text">${log()}</div><input class="tx" id="code" maxlength="140" placeholder="Message" aria-label="Message to ${esc(chatWith)}" autocomplete="off"><div class="two"><button data-s="msgs">Back</button><button class="go" data-s="send">Send</button></div><button data-s="blockask">Block or report</button>`,
    blockask: () => `<h2>Block ${esc(chatWith)}?</h2><p>Neither of you will be able to message the other. Reporting also shows their messages to the game’s owner.</p><div class="two"><button data-s="block">Block</button><button data-s="blockreport">Block and report</button></div><button class="go" data-s="chat">Go back</button>`,
    online: () => me ? `<h2>Online pilots</h2><p>You fly as <b>${esc(me.name)}</b></p><p class="dim sm">Other pilots can see your name, credits, kills, ship, last system and first docks. Your name and flight record are also on the public <a href="stats.html" class="mint">statistics page</a>.</p><button data-s="msgs">Messages</button><button data-s="netlink">Link another device</button><button data-s="netleaveask">Leave</button><button class="go" data-s="close">Done</button>`
      : `<h2>Online pilots</h2><p>Pick a pilot name to appear on the leaderboard. Your game stays on this device.</p><p class="dim sm">Everyone who joins can see your name, credits, kills, ship and last system. Your name, first docks and flight record are also on a public statistics page. Don’t use your real name.</p><input class="tx" id="code" maxlength="16" placeholder="Pilot name" aria-label="Pilot name" autocomplete="off"><div class="two"><button data-s="close">Not now</button><button class="go" data-s="netjoin">Join</button></div><button data-s="netredeemask">I have a link code</button>`,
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
  const signedIn = (r, here) => { keep({ token: String(r.token), name: String(r.name) }); board = mail = null; boardAt = sentAt = -1e9; Q = { out: [], open: null, held: null }; keepQ(); report(); look(); claim(); if (here) { closeSheet(); drawDock(); } toast(`Welcome aboard, ${me.name}`); Snd.ok(); };
  const block = report => { const w = chatWith; ask('blockask', '/v1/messages/block', { name: w, on: true, report }, () => { mail = null; toast(report ? `${w} is blocked and reported.` : `${w} is blocked.`); sheet('msgs'); loadMail(); }); };
  const actions = {
    msgs() { sheet('msgs'); loadMail(); }, chat(w) { if (w) chatWith = w; sheet('chat'); paintMail(); if (mail) markRead(); loadMail(); }, blockask() { sheet('blockask'); },
    block() { block(false); }, blockreport() { block(true); },
    unblock(w) { ask('msgs', '/v1/messages/block', { name: w, on: false }, () => { toast(`${w} is unblocked.`); loadMail(); }); },
    inbox() { if (!mail) return; const open = !mail.inbox; ask('msgs', '/v1/messages/inbox', { open }, () => { if (mail) mail.inbox = open; paintMail(); toast(open ? 'You can get messages.' : 'Nobody can message you.'); }); },
    send() { const i = document.getElementById('code'), body = typed(); if (!body) return; ask('chat', '/v1/message', { to: chatWith, body }, (r, here) => { if (here && i.isConnected) i.value = ''; Snd.tick(); loadMail(); }); },
    online() { sheet('online'); }, netredeemask() { sheet('netredeem'); }, netleaveask() { sheet('netleave'); },
    netjoin() { const name = typed(); if (name.length < 3) { toast(WHY.bad_name); return Snd.no(); } ask('online', '/v1/join', { name }, signedIn); },
    netredeem() { ask('netredeem', '/v1/redeem', { code: typed() }, signedIn); },
    netlink() { ask('online', '/v1/link', null, (r, here) => { if (here) sheet('netcode', r); }); },
    netleave() { ask('netleave', '/v1/leave', null, (r, here) => { keep(null); board = mail = pending = null; Q = { out: [], open: null, held: Q.held }; keepQ(); if (here) { closeSheet(); drawDock(); } toast('You have left the leaderboard.'); }); }
  };
  return { on, report, pilots, invite, later, docked, launched, claim, version, update, upgrade, resuming, trade, look, mood, found, pm(w) { actions.chat(w); }, msgs() { actions.msgs(); }, settings, sheets: on ? SHEETS : {}, actions: on ? actions : {} };
})();
