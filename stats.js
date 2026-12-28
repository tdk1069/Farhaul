'use strict';
/* Farhaul: the public statistics page. Uses world.js for the galaxy, ships and goods, and models.js for the hologram. */
(() => {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname) && (() => { try { return localStorage.getItem('farhaul.api'); } catch (e) { return null; } })();
  const API = local && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(local) ? local : 'https://farhaul-api.litening.uk';
  const $ = id => document.getElementById(id), safe = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const whole = n => Math.round(+n || 0).toLocaleString('en-GB'), short = n => (n = +n || 0) < 1e5 ? whole(n) : n.toLocaleString('en-GB', { notation: 'compact', maximumSignificantDigits: 3 });
  const cred = n => short(n) + ' cr', ly = n => short(n) + ' ly', tons = n => short(n) + ' t', pc = n => Math.round(n * 100) + '%';
  const time = s => s < 5400 ? Math.round(s / 60) + ' min' : short(s / 3600) + ' h', tenth = n => (n / 10).toFixed(1) + ' ly';
  const place = k => /^-?\d{1,5},-?\d{1,5}$/.test(k) ? sysK(k) : null, hullOf = k => Object.hasOwn(SHIPS, k) ? SHIPS[k] : SHIPS.wren;
  let D = null, by = 'credits', picked = 0, ship = null, every = false, air = new Set();

  /* Every way to rank pilots: name, figure, how to write it. */
  const BY = {
    credits: ['Most credits held', t => t.credits, cred], kills: ['Ships destroyed', t => t.kills, short], finds: ['First discoveries', t => t.finds, short], systems: ['Systems visited', t => t.systems, short],
    jumps: ['Jumps', t => t.jumps, short], ly: ['Distance flown', t => t.ly, ly], profit: ['Trading profit', t => t.profit, cred], sold: ['Tonnes sold', t => t.sold, tons], bounties: ['Bounties collected', t => t.bounties, short],
    jobs: ['Deliveries', t => (t.parcels || 0) + (t.hauls || 0), short], aim: ['Accuracy, after 200 shots', t => t.shots >= 200 ? Math.min(1, (t.hits || 0) / t.shots) : 0, pc], manual: ['Manual dockings', t => t.manual, short],
    secs: ['Time in the cockpit', t => t.secs, time], rocks: ['Asteroids broken up', t => t.rocks, short], smuggled: ['Contraband sold', t => t.smuggled, tons], lost: ['Ships lost', t => t.lost, short]
  };
  const rankName = k => RANKS[rankOf(k || 0)][1];
  const BADGES = [
    ['Sharpshooter', 'hits with over half their shots', t => t.shots >= 200 && t.hits / t.shots > .5], ['Pathfinder', '25 first discoveries', t => t.finds >= 25], ['Tycoon', 'has held 100,000 cr', t => t.credits >= 1e5],
    ['Steady hands', '25 manual dockings', t => t.manual >= 25], ['Hush hunter', 'destroyed a Hush ship', t => t.hush >= 1], ['Smuggler', 'sold contraband', t => t.smuggled >= 1], ['Long hauler', 'delivered 500 t on contract', t => t.hauled >= 500],
    ['Deep ranger', 'went 150 ly from Halden', t => t.farthest >= 150], ['Bounty hunter', '10 bounties collected', t => t.bounties >= 10], ['Nine lives', 'lost five ships', t => t.lost >= 5], ['Prospector', 'broke up 100 asteroids', t => t.rocks >= 100]
  ];

  /* ---------- one tooltip for everything marked data-tip ---------- */
  const tip = $('tip');
  function show(x, y, head, text) { tip.textContent = ''; const b = document.createElement('b'); b.textContent = head; tip.append(b, text); tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 14)) + 'px'; tip.style.top = (y - r.height - 12 < 8 ? y + 18 : y - r.height - 12) + 'px'; }
  const hide = () => tip.hidden = true, tipFor = e => e.target.closest && e.target.closest('[data-tip]');
  addEventListener('pointermove', e => { const m = tipFor(e); if (m) { const [a, b] = m.dataset.tip.split('|'); show(e.clientX, e.clientY, a, b); } else if (e.target !== $('map')) hide(); });
  addEventListener('focusin', e => { const m = tipFor(e); if (m) { const r = m.getBoundingClientRect(), [a, b] = m.dataset.tip.split('|'); show(r.left, r.top, a, b); } }); addEventListener('focusout', hide); addEventListener('scroll', hide, { passive: true });

  const none = t => `<p class="none">${t}</p>`, SOON = 'Nothing recorded yet. This fills up as pilots fly version 11.2.0 or later.';
  /* rows: [name, value, written, tooltip] */
  function bars(rows, empty = SOON) {
    const top = Math.max(...rows.map(r => r[1]), 0); if (!top) return none(empty);
    return rows.map(([n, v, w, t]) => `<div class="bar" data-tip="${safe(w)}|${safe(t || n)}"><b>${safe(n)}</b><span><span class="t" style="display:block;width:${v / top * 100}%${v ? '' : ';background:var(--rule)'}"></span></span><span class="n num">${safe(w)}</span></div>`).join('');
  }
  const figures = L => L.filter(x => x[1]).map(([n, , w]) => `<div><dt>${n}</dt><dd class="num">${safe(w)}</dd></div>`).join('');

  /* ---------- drawing the page ---------- */
  let counted = false;
  function heads(t) {
    const L = [['Ships destroyed', t.kills], ['Credits traded', (t.spent || 0) + (t.sales || 0), 'cr'], ['Tonnes moved', t.tonnes], ['Systems discovered', t.finds], ['Jumps made', t.jumps], ['Light years flown', t.ly], ['Trading stops', t.trades], ['Pilots', t.pilots]].map(x => [x[0], +x[1] || 0, x[2]]);
    $('heads').innerHTML = L.map(([n, v]) => `<li><span class="big num">${v ? short(v) : '–'}</span><span class="dim">${n}</span></li>`).join('');
    if (counted || calm) return; counted = true; const E = [...document.querySelectorAll('#heads .big')], t0 = performance.now();
    (function step(now) { if (!E[0].isConnected) return; const k = Math.min(1, (now - t0) / 1100), e = 1 - (1 - k) ** 4; E.forEach((x, i) => { if (L[i][1]) x.textContent = short(k < 1 ? Math.floor(L[i][1] * e) : L[i][1]); }); if (k < 1) requestAnimationFrame(step); })(t0);
  }
  function flying() {
    const o = D.online, e = $('now'); e.hidden = !o; if (!o) return; const L = o.names.slice(0, 12), left = o.n - L.length;
    e.innerHTML = o.n ? `<i class="on-air"></i>${o.n === 1 ? '1 pilot' : whole(o.n) + ' pilots'} flying now: ${L.map(n => `<b>${safe(n)}</b>`).join(', ')}${left > 0 ? ` and ${whole(left)} more` : ''}` : 'Nobody is flying right now.';
  }
  function ranking() {
    const [name, f, w] = BY[by], L = D.pilots.map((p, i) => [p, +f(p.t) || 0, i]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]), all = L.length, top = all ? L[0][1] : 1; if (!every) L.length = Math.min(all, 10);
    $('more').hidden = all <= 10; $('more').textContent = every ? 'Show the top 10' : `Show all ${whole(all)} pilots`;
    if (L.length && !L.some(x => x[2] === picked)) picked = L[0][2];
    $('rank').innerHTML = L.length ? L.map(([p, v, i], n) => `<button class="bar" data-p="${i}" aria-pressed="${i === picked}"><span class="dim num">${n + 1}</span><b>${air.has(p.name) ? '<i class="on-air" title="Flying now"></i>' : ''}${safe(p.name)}</b><span><span class="t" style="display:block;width:${v / top * 100}%"></span></span><span class="n num">${safe(w(v))}</span></button>`).join('') : none(D.pilots.length ? SOON : 'No pilots yet. Be the first to join.');
    who();
  }
  function who() {
    const p = D.pilots[picked]; if (!p) { $('who').innerHTML = none('No pilots yet. Join from the station in the game.'); return holo('wren'); }
    const t = p.t, got = BADGES.filter(b => b[2](t)), x = (n, v, f = short) => [n, v, f(v || 0)];
    $('who').innerHTML = `<h2>${safe(p.name)}</h2><p class="dim">${rankName(t.kills)}, flying ${/^[AEIOU]/.test(hullOf(p.ship).n) ? 'an' : 'a'} ${hullOf(p.ship).n}${air.has(p.name) ? '. <i class="on-air" style="margin-left:8px"></i><span class="mint" style="color:var(--mint)">Flying now</span>' : ''}</p>${got.length ? `<ul id="badges">${got.map(b => `<li><b>${b[0]}</b> <span class="dim sm">${b[1]}</span></li>`).join('')}</ul>` : ''}<dl>` +
      figures([x('Most credits held', t.credits, cred), x('Ships destroyed', t.kills), x('First discoveries', t.finds), x('Systems visited', t.systems), x('Jumps', t.jumps), x('Distance flown', t.ly, ly), x('Time in the cockpit', t.secs, time), x('Trading profit', t.profit, cred), x('Tonnes sold', t.sold, tons),
        x('Accuracy', t.shots >= 200 ? Math.min(1, (t.hits || 0) / t.shots) : 0, pc), x('Bounties', t.bounties), x('Deliveries', (t.parcels || 0) + (t.hauls || 0)), x('Best single sale', t.bestsale, cred), x('Best run without docking', t.bestrun, v => `${short(v)} kill${v > 1 ? 's' : ''}`), x('Manual dockings', t.manual), x('Ships lost', t.lost)]) + '</dl>';
    holo(p.ship);
  }
  function rest() {
    const t = D.total, v = k => +t[k] || 0;
    const kinds = [['Pirates', 'pirates'], ['Bounty targets', 'marks'], ['Motes', 'motes'], ['Hush ships', 'hush'], ['Patrols', 'police'], ['Traders', 'traders']].map(([n, k]) => [n, v(k), short(v(k))]);
    const early = v('kills') - ['pirates', 'marks', 'motes', 'hush', 'police'].reduce((a, k) => a + v(k), 0); if (early > 0) kinds.push(['Before records', early, short(early), 'Destroyed before the kind of ship was recorded']);
    $('kills').innerHTML = bars(kinds, 'No ships destroyed yet.');
    $('gauge').innerHTML = v('shots') ? `<span class="big num">${pc(Math.min(1, v('hits') / v('shots')))}</span><p>of shots hit<br><span class="dim">${short(v('shots'))} fired, ${short(v('missiles'))} missiles launched, ${short(v('lost'))} ships lost</span></p>` : `<span class="big num">${short(v('kills'))}</span><p>ships destroyed<br><span class="dim">Shots and hits are counted from version 11.2.0</span></p>`;
    $('fleet').innerHTML = bars(Object.entries(D.ships).filter(x => Object.hasOwn(SHIPS, x[0])).sort((a, b) => b[1] - a[1]).map(([k, n]) => [SHIPS[k].n, n, short(n), `${SHIPS[k].n}: ${n === 1 ? '1 pilot' : n + ' pilots'}`]), 'No ships flying yet.');
    $('goods').innerHTML = bars(D.goods.filter(g => GOODS[g[0]]).map(([g, b, s]) => [GOODS[g].n, b + s, tons(b + s), `${GOODS[g].n}: ${whole(b)} t bought, ${whole(s)} t sold`]).sort((a, b) => b[1] - a[1]), 'No trades yet.');
    const B = D.busy.map(b => [place(b[0]), b[1], b[2]]).filter(b => b[0]).slice(0, 8);
    $('busy').innerHTML = B.length ? `<table><tr><th>Station</th><th>Stops</th><th>Tonnes</th></tr>${B.map(([s, n, q]) => `<tr><td>${safe(s.name)} <span class="dim sm">${ECON[s.econ]}</span></td><td>${whole(n)}</td><td>${whole(q)}</td></tr>`).join('')}</table>` : none('No trades yet.');
    $('money').innerHTML = figures([['Spent on cargo', v('spent'), cred(v('spent'))], ['Cargo sold for', v('sales'), cred(v('sales'))], ['Trading profit', v('profit'), cred(v('profit'))], ['Spent on ships', v('shipcr'), cred(v('shipcr'))], ['Spent on equipment', v('gearcr'), cred(v('gearcr'))], ['Contraband sold', v('smuggled'), tons(v('smuggled'))], ['Held by pilots now', v('credits'), cred(v('credits'))]]);
    const R = [['Richest pilot', 'credits', cred], ['Best single sale', 'bestsale', cred], ['Best paid contract', 'bestjob', cred], ['Longest jump', 'longest', tenth], ['Farthest from Halden', 'farthest', ly], ['Most kills without docking', 'bestrun', short], ['Most discoveries', 'finds', short], ['Most time flown', 'secs', time], ['Most tonnes sold', 'sold', tons], ['Most ships lost', 'lost', short]]
      .map(([n, k, w]) => { const p = D.pilots.reduce((a, p) => (p.t[k] || 0) > (a ? a.t[k] || 0 : 0) ? p : a, null); return p && [n, w(p.t[k]), p.name]; }).filter(Boolean);
    $('best').innerHTML = R.length ? R.map(([n, x, p]) => `<li><span class="dim sm">${n}</span><span class="big num">${safe(x)}</span><span>${safe(p)}</span></li>`).join('') : `<li>${none(SOON)}</li>`;
    $('jobs').innerHTML = bars([['Parcels', v('parcels')], ['Cargo hauls', v('hauls')], ['Bounties', v('bounties')], ['Delivered late', v('late')], ['Never delivered', v('missed')]].map(([n, x]) => [n, x, short(x)])) + (v('jobcr') ? `<p style="margin-top:14px">Clients have paid out <b>${cred(v('jobcr'))}</b>${v('hauled') ? ` and had ${tons(v('hauled'))} of freight delivered` : ''}.</p>` : '');
    $('misc').innerHTML = figures([['Time in the cockpit', v('secs'), time(v('secs'))], ['Dockings', v('docks'), short(v('docks'))], ['Flown in by hand', v('manual'), v('docks') ? pc(v('manual') / v('docks')) : ''], ['Asteroids broken up', v('rocks'), short(v('rocks'))], ['Cargo scooped', v('scooped'), tons(v('scooped'))], ['Hush relics recovered', v('relics'), tons(v('relics'))], ['Pulled out of a jump', v('traps'), short(v('traps')) + ' times'], ['Missiles shot down', v('shotdown'), short(v('shotdown'))], ['Jammers fired', v('jams'), short(v('jams'))], ['Escape pods used', v('pods'), short(v('pods'))], ['Ships bought', v('ships'), short(v('ships'))], ['Upgrades fitted', v('gear'), short(v('gear'))]]) || none(SOON);
    const byDay = Object.fromEntries(D.days.map(d => [d.day, d])), days = Array.from({ length: 30 }, (_, i) => new Date(D.at - (29 - i) * 864e5).toISOString().slice(0, 10)), nice = d => new Date(d + 'T12:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    $('days').innerHTML = [['Pilots flying', 'pilots'], ['Ships destroyed', 'kills'], ['Jumps', 'jumps'], ['Trading stops', 'trades'], ['Tonnes moved', 'tonnes'], ['Discoveries', 'finds']].map(([n, k]) => { const V = days.map(d => +(byDay[d] || {})[k] || 0), top = Math.max(...V, 1), sum = V.reduce((a, b) => a + b);
      return `<div><div class="fig"><h3>${n}</h3>${k === 'pilots' ? `<span class="dim sm">most in a day <b>${short(Math.max(...V))}</b></span>` : `<b class="num">${short(sum)}</b>`}</div><div class="cols" role="img" aria-label="${n} by day, highest ${whole(top)}">${V.map((x, i) => `<span data-tip="${whole(x)}|${n}, ${nice(days[i])}"><i style="height:${x ? Math.max(3, x / top * 100) : 0}%"></i></span>`).join('')}</div><div class="ends"><span>${nice(days[0])}</span><span>Today</span></div></div>`; }).join('');
    const N = D.finds.slice(0, 10).map(f => [place(f[0]), owner(f[1])]).filter(f => f[0]);
    $('finds').innerHTML = N.length ? `<table><tr><th>System</th><th>Distance from Halden</th><th>First docked at by</th></tr>${N.map(([s, p]) => `<tr><td>${safe(s.name)} <span class="dim sm">${ECON[s.econ]}, tech ${s.tech}</span></td><td>${ly(Math.hypot(s.x - HOME.x, s.y - HOME.y))}</td><td>${safe(p)}</td></tr>`).join('')}</table>` : none('Every system beyond Halden is still waiting for its first visitor.');
  }
  const owner = i => D.pilots[i] ? D.pilots[i].name : D.others[i - D.pilots.length] || 'an unlisted pilot';

  /* ---------- the map ---------- */
  const HOME = sysK('0,0'), cv = $('map'), M = { x: HOME.x, y: HOME.y, z: 9, only: null, S: [], L: [], hot: null }; let queued = 0, moved = false;
  function chart() {
    const n = {}; D.finds.forEach(f => n[f[1]] = (n[f[1]] || 0) + 1); const lead = Object.keys(n).sort((a, b) => n[b] - n[a] || a - b).slice(0, 3).map(Number), css = getComputedStyle(document.documentElement), col = i => css.getPropertyValue('--c' + (i + 1)).trim();
    const first = !M.S.length, at = new Map(); M.S = D.finds.map(([k, o]) => ({ s: place(k), o, c: lead.includes(o) ? col(lead.indexOf(o)) : css.getPropertyValue('--c0').trim() })).filter(f => f.s).reverse();
    // Join each system to the nearest one found before it, so the lines show how the frontier spread.
    M.L = []; at.set('0,0', { s: HOME });
    for (const f of M.S) { let b = null, bd = 12; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const o = at.get((f.s.cx + i) + ',' + (f.s.cy + j)); if (o) { const d = dist(f.s, o.s); if (d < bd) { bd = d; b = o; } } } if (b) M.L.push([f, b]); at.set(f.s.k, f); }
    M.at = at; if (!n[M.only]) M.only = null;
    $('key').innerHTML = lead.map((o, i) => `<button data-o="${o}" aria-pressed="${M.only === o}"><i style="background:${col(i)}"></i>${safe(owner(o))} <span class="dim num">${whole(n[o])}</span></button>`).join('') + (Object.keys(n).length > 3 ? `<button data-o="rest" disabled style="opacity:1"><i style="background:var(--c0)"></i>Everyone else <span class="dim num">${whole(D.finds.length - lead.reduce((a, o) => a + n[o], 0))}</span></button>` : '');
    if (first && M.S.length) fit(); paint();
  }
  function fit() { // everything found, kept clear of the title
    const X = [HOME.x, ...M.S.map(f => f.s.x)], Y = [HOME.y, ...M.S.map(f => f.s.y)], a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y), w = cv.clientWidth, h = cv.clientHeight, foot = document.querySelector('.lead').offsetHeight - 80;
    M.z = Math.max(1.5, Math.min(26, (w - 70) / (b - a + 6), (h - foot - 90) / (d - c + 6))); M.x = (a + b) / 2; M.y = (c + d) / 2 + (foot - 60) / 2 / M.z;
  }
  const paint = () => { if (!queued) queued = requestAnimationFrame(draw); };
  function draw() {
    queued = 0; const w = cv.clientWidth, h = cv.clientHeight, r = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const c = cv.getContext('2d'), X = s => (s.x - M.x) * M.z + w / 2, Y = s => (s.y - M.y) * M.z + h / 2; c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
    // distance rings around Halden
    c.lineWidth = 1; c.font = '13px Saira,system-ui,sans-serif'; const hx = X(HOME), hy = Y(HOME), gap = [5, 10, 25, 50, 100, 250].find(g => g * M.z > 85) || 500;
    for (let i = 1; i < 9; i++) { const R = gap * i * M.z; c.strokeStyle = '#8fe6d01c'; c.beginPath(); c.arc(hx, hy, R, 0, 7); c.stroke(); c.fillStyle = '#9bb3ac99'; if (hx + R < w - 40) c.fillText(gap * i + ' ly', hx + R + 5, hy + 4); }
    // the undiscovered galaxy, while there is room to draw it
    const W = w / M.z / 2, H = h / M.z / 2, x0 = Math.floor((M.x - W) / CELL), x1 = Math.ceil((M.x + W) / CELL), y0 = Math.floor((M.y - H) / CELL), y1 = Math.ceil((M.y + H) / CELL);
    if ((x1 - x0) * (y1 - y0) < 9000) { c.fillStyle = '#8fb5ac'; c.globalAlpha = Math.min(.42, .12 + M.z / 60); for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const s = sysAt(i, j); if (s) { const d = M.z > 7 ? 1.7 : 1; c.fillRect(X(s) - d / 2, Y(s) - d / 2, d, d); } } c.globalAlpha = 1; }
    const lit = f => M.only === null || f.o === M.only;
    for (const [a, b] of M.L) { c.globalAlpha = lit(a) ? .5 : .08; c.strokeStyle = a.c; c.beginPath(); c.moveTo(X(a.s), Y(a.s)); c.lineTo(X(b.s), Y(b.s)); c.stroke(); }
    const R = Math.max(2.2, Math.min(5, M.z / 3));
    for (const f of M.S) { const x = X(f.s), y = Y(f.s); if (x < -30 || y < -30 || x > w + 30 || y > h + 30) continue; c.fillStyle = f.c; c.globalAlpha = lit(f) ? .2 : .03; c.beginPath(); c.arc(x, y, R * 2.7, 0, 7); c.fill(); c.globalAlpha = lit(f) ? 1 : .18; c.beginPath(); c.arc(x, y, R, 0, 7); c.fill(); }
    c.globalAlpha = 1; c.textAlign = 'center'; const used = [[hx - 30, hy + 8, 60, 20]];
    if (M.z > 9) for (const f of [...M.S].reverse()) { const x = X(f.s), y = Y(f.s) + R + 15, tw = f.s.name.length * 7.4; if (!lit(f) || x < 0 || x > w || y < 60 || y > h - 60 || used.some(u => x - tw / 2 < u[0] + u[2] && x + tw / 2 > u[0] && y - 13 < u[1] + u[3] && y + 4 > u[1])) continue; used.push([x - tw / 2, y - 13, tw, 17]); c.fillStyle = '#cfdcd4cc'; c.fillText(f.s.name, x, y); }
    c.strokeStyle = c.fillStyle = '#efe9da'; c.lineWidth = 1.5; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.beginPath(); c.moveTo(hx + a * 6, hy + b * 6); c.lineTo(hx + a * 12, hy + b * 12); c.stroke(); } c.beginPath(); c.arc(hx, hy, 2.5, 0, 7); c.fill(); c.fillText('Halden', hx, hy + 27);
    if (M.hot) { c.strokeStyle = '#fff'; c.beginPath(); c.arc(X(M.hot), Y(M.hot), R + 5, 0, 7); c.stroke(); } c.textAlign = 'left';
  }
  function point(e) {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / M.z + M.x, y = (e.clientY - r.top - r.height / 2) / M.z + M.y, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL); let b = null, bd = 20 / M.z;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const s = sysAt(cx + i, cy + j); if (s) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; b = s; } } }
    if (b !== M.hot) { M.hot = b; paint(); } if (!b) return hide(); const f = M.at && M.at.get(b.k); show(e.clientX, e.clientY, b.name, `${ECON[b.econ]}, tech ${b.tech}. ${b === HOME ? 'Where every pilot starts.' : f ? 'First docked at by ' + owner(f.o) + '.' : 'Not yet discovered.'}`);
  }
  let drag = null; cv.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; moved = false; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
  cv.addEventListener('pointermove', e => { if (!drag) return point(e); const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true; hide(); M.x -= dx / M.z; M.y -= dy / M.z; drag = [e.clientX, e.clientY]; paint(); });
  cv.addEventListener('pointerup', e => { if (!moved) point(e); drag = null; }); cv.addEventListener('pointercancel', () => drag = null); cv.addEventListener('pointerleave', () => { M.hot = null; hide(); paint(); });
  cv.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : .87); }, { passive: false });
  const zoom = k => { M.z = Math.max(1.5, Math.min(40, M.z * k)); paint(); };
  $('zoom').onclick = e => { if (e.target.dataset.z) zoom(+e.target.dataset.z); };
  $('key').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const o = +b.dataset.o; M.only = M.only === o ? null : o; [...$('key').children].forEach(x => x.setAttribute('aria-pressed', M.only !== null && +x.dataset.o === M.only)); paint(); };
  addEventListener('resize', () => { paint(); });

  /* ---------- the hologram ---------- */
  const H = { ready: 0 };
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
  async function holo(k) {
    ship = Object.hasOwn(SHIPS, k) ? k : 'wren'; $('hull').textContent = `${SHIPS[ship].n}, ${SHIPS[ship].hold} t hold, ${SHIPS[ship].range} ly range`;
    if (H.ready === 2) return model(); if (H.ready) return; H.ready = 1;
    try {
      await script('https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js'); await script('models.js' + (/\?v=[\d.]+$/.exec(document.querySelector('script[src^="stats.js"]').getAttribute('src')) || [''])[0]);
      const c = document.querySelector('#holo canvas'); H.r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true }); H.s = new THREE.Scene(); H.c = new THREE.PerspectiveCamera(32, 1.2, 1, 900); H.turn = 2.5; H.ready = 2;
      const ring = (a, b, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 72), new THREE.MeshBasicMaterial({ color: '#8fe6d0', transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = -15; H.s.add(m); }; ring(37.4, 38, .7); ring(29, 29.2, .3); ring(0, 38, .05);
      let last = null; c.onpointerdown = e => { last = e.clientX; try { c.setPointerCapture(e.pointerId); } catch (x) {} }; c.onpointermove = e => { if (last === null) return; H.turn += (e.clientX - last) * .01; last = e.clientX; if (calm) shot(); }; c.onpointerup = c.onpointercancel = () => last = null;
      let on = false, t0 = 0; const loop = t => { if (!on) return; if (last === null) H.turn += Math.min(50, t - t0) * .00035; t0 = t; shot(); requestAnimationFrame(loop); };
      new IntersectionObserver(x => { const v = x[x.length - 1].isIntersecting && !document.hidden; if (v && !on && !calm) { on = true; requestAnimationFrame(t => { t0 = t; loop(t); }); } else if (!v) on = false; }).observe(c);
      model();
    } catch (e) { H.ready = 3; $('holo').style.display = 'none'; }
  }
  function model() {
    if (H.kind === ship) return; H.kind = ship; if (H.m) H.s.remove(H.m); const m = H.m = makeShip(ship, 'player');
    m.traverse(o => { if (o.isMesh) o.material = H.skin ||= new THREE.MeshBasicMaterial({ color: '#1fa58d', transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }); else if (o.isLineSegments) o.material = H.edge ||= new THREE.LineBasicMaterial({ color: '#8fe6d0', transparent: true, opacity: .9, blending: THREE.AdditiveBlending }); });
    m.scale.setScalar(1.12 / (SHIPS[ship].big || 1)); H.s.add(m); shot();
  }
  function shot() {
    const c = H.r.domElement, w = c.parentNode.clientWidth, h = c.parentNode.clientHeight; if (H.w !== w || H.h !== h) { H.w = w; H.h = h; H.r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); H.r.setSize(w, h, false); H.c.aspect = w / h; H.c.updateProjectionMatrix(); }
    H.m.rotation.y = H.turn; H.c.position.set(0, 42, 118); H.c.lookAt(0, -7, 0); H.r.render(H.s, H.c);
  }

  /* ---------- fetching ---------- */
  $('by').innerHTML = Object.entries(BY).map(([k, b]) => `<option value="${k}">${b[0]}</option>`).join(''); $('by').onchange = e => { by = e.target.value; if (D) { picked = -1; ranking(); } };
  $('rank').onclick = e => { const b = e.target.closest('button'); if (!b) return; picked = +b.dataset.p; [...$('rank').children].forEach(x => x.setAttribute('aria-pressed', x === b)); who(); const r = $('deck').getBoundingClientRect(); if (r.top < 0) $('deck').scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' }); };
  $('more').onclick = () => { every = !every; ranking(); };
  let timer = 0, busy = false;
  async function load() {
    clearTimeout(timer); if (busy || document.hidden) return; busy = true; const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    try {
      const r = await fetch(API + '/v1/stats', { signal: c.signal, credentials: 'omit', cache: 'no-store' }); if (!r.ok) throw 0; const d = await r.json(); if (!Array.isArray(d.pilots) || !Array.isArray(d.finds)) throw 0;
      const name = D && D.pilots[picked] && D.pilots[picked].name; D = d; if (name) picked = D.pilots.findIndex(p => p.name === name);
      air = new Set(D.online ? D.online.names : []); heads(D.total); flying(); ranking(); rest(); chart(); $('live').className = 'on'; $('live').lastChild.textContent = 'Live, refreshed every minute'; $('down').hidden = true;
    } catch (e) { $('live').className = ''; $('live').lastChild.textContent = 'Offline'; $('down').hidden = false; $('down').textContent = D ? 'The server is not answering. These figures may be out of date.' : 'The server is not answering. Trying again in a minute.'; } finally { clearTimeout(t); busy = false; timer = setTimeout(load, 60000); }
  }
  addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  paint(); load();
})();
