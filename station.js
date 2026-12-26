'use strict';
/* Farhaul: everything you do while docked, and the star chart. */

const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const cr = n => Math.round(n).toLocaleString('en-GB') + ' cr';
const here = () => sysK(G.sys);
const holdOf = S => Math.round(S.hold * (1 + (G.eq.hold ? .25 : 0) + (G.eq.racks ? .25 : 0)));
const holdMax = () => holdOf(ship());
const holdUsed = () => G.hold.reduce((a, b) => a + b, 0) + G.haul.reduce((a, c) => a + c.t, 0);
const daysLeft = c => c.due - Math.floor(G.day);

let hopKey = '', hopVal = null;
/* The next jump on the way to the chosen destination. */
function nextHop() {
  if (!G.dest || G.dest === G.sys) return null;
  const k = G.sys + '|' + G.dest + '|' + G.ship;
  if (k !== hopKey) { hopKey = k; const p = route(here(), sysK(G.dest), ship().range); hopVal = p && { s: p[1], path: p }; }
  if (!hopVal) return { err: 'No route there with this ship’s range.' };
  const d = dist(here(), hopVal.s);
  return { ...hopVal, d, err: d > G.fuel + .001 ? `Not enough fuel: ${hopVal.s.name} is ${d.toFixed(1)} ly away.` : null };
}
function setDest(k) { G.dest = k; hopKey = ''; save(); net.look(k); }

let sellKey = '', sellVal = null;
/* The nearest station advanced enough to sell a ship, preferring ones this ship can reach: { s, d, jumps }, jumps 0 if out of reach. */
function seller(tl) {
  const me = here(), R = ship().range, k = [me.k, tl, R].join('|'); if (k === sellKey) return sellVal;
  sellKey = k; sellVal = null; let first = null;
  for (const r of [20, 45, 90]) {
    const L = near(me, r).filter(s => s.tech >= tl).map(s => ({ s, d: dist(me, s), jumps: 0 })).sort((a, b) => a.d - b.d); first ||= L[0];
    for (const o of L.slice(0, 3)) { const p = route(me, o.s, R); if (p) return sellVal = { ...o, jumps: p.length - 1 }; }
    if (L.length > 2) break;
  }
  return sellVal = first;
}

const UI = { tab: 'home', open: -1, yard: null, sheet: null };
const TABS = [['home', 'Station'], ['market', 'Market'], ['work', 'Work'], ['chart', 'Chart'], ['yard', 'Yard']];

function drawDock(keep = true) {
  if (mode !== 'dock') return;
  const s = here(), b = $('body'), y = b.scrollTop;
  $('dhead').innerHTML = `<h2>${esc(s.name)}<small>${ECON[s.econ]}, tech ${s.tech}</small></h2><b>${cr(G.cr)}<small>Hold ${holdUsed()} / ${holdMax()} t</small></b>`;
  $('nav').innerHTML = TABS.map(([k, n]) => `<button data-a="tab" data-v="${k}" class="${UI.tab === k ? 'on' : ''}">${n}</button>`).join('');
  $('dock').classList.toggle('ch', UI.tab === 'chart');
  $('view').hidden = !(UI.tab === 'home' || UI.tab === 'yard');
  if (UI.tab === 'chart') { $('dock').insertBefore($('chart'), $('nav')); $('chart').hidden = false; chartInfo(); requestAnimationFrame(chartSize); return; }
  $('chart').hidden = true;
  b.innerHTML = { home: homeTab, market: marketTab, work: workTab, yard: yardTab }[UI.tab](s);
  b.scrollTop = keep ? y : 0;
}

function services() {
  const S = ship(), f = S.range - G.fuel, h = S.hull - G.hull, m = S.miss - G.missiles, k = G.ship === 'wren' ? 1 : 1.8;
  return [
    { id: 'fuel', n: 'Fuel', need: f > .05, c: Math.ceil(f * 3), t: `${G.fuel.toFixed(1)} of ${S.range} ly in the tank`, b: 'Fill' },
    { id: 'hull', n: 'Hull', need: h > .5, c: Math.ceil(h * k), t: `${Math.round(G.hull / S.hull * 100)}% intact`, b: 'Repair' },
    { id: 'miss', n: 'Missiles', need: m > 0, c: m * 45, t: `${G.missiles} of ${S.miss} aboard`, b: 'Rearm' }
  ];
}
function homeTab(s) {
  const hop = nextHop(), ev = eventAt(s, G.day), dst = G.dest && G.dest !== G.sys ? sysK(G.dest) : null, sv = services().filter(x => x.need), r = rankOf(G.kills), nx = RANKS[r + 1];
  let tip = '';
  if (G.earned < 1500) {
    const t = bestTrade(s, G.day, ship().range, G.cr, holdMax() - holdUsed());
    if (dst && G.hold.some(x => x)) tip = `You have cargo and a course for <b>${esc(dst.name)}</b>. Launch, tap Jump, then Cruise to the station there.`;
    else if (t) tip = `Broker’s tip: buy <b>${GOODS[t.gi].n.toLowerCase()}</b> here at ${t.p} cr and sell it at <b>${esc(t.o.name)}</b>, about ${t.gain} cr more a tonne.<div class="two" style="margin-top:10px"><button class="go" data-a="tip" data-v="${t.gi}|${t.o.k}|${t.n}">Buy ${t.n} t, set course</button><button data-a="tab" data-v="market" style="color:#efe9da">See the market</button></div>`;
  }
  const mine = G.haul.filter(c => c.to === G.sys);
  return `${tip ? `<div class="tip">${tip}</div>` : ''}
  <div class="wide" style="margin-top:0"><button class="go" data-a="launch">${dst ? 'Launch for ' + esc(dst.name) : 'Launch'}</button></div>
  ${hop && hop.err ? `<p class="hot sm" style="margin-top:8px">${esc(hop.err)}</p>` : hop ? `<p class="dim sm" style="margin-top:8px">${hop.path.length - 1} jump${hop.path.length > 2 ? 's' : ''}, ${hop.d.toFixed(1)} ly to the first stop. Pirate risk at ${esc(hop.s.name)}: ${DANGER(hop.s.danger).toLowerCase()}.</p>` : `<p class="dim sm" style="margin-top:8px">No course set. Pick a destination on the chart.</p>`}
  ${net.invite()}
  ${G.wanted ? `<h3 class="hot">You are wanted</h3><div class="row"><p>Patrols will attack you on sight. Paying the fine clears your name everywhere.</p><button data-a="fine" ${G.cr < fine() ? 'disabled' : ''}>Pay ${cr(fine())}</button></div>` : ''}
  ${sv.length ? `<h3>Service bay</h3>` + sv.map(x => `<div class="row"><div><b>${x.n}</b><p>${x.t}</p></div><button data-a="serve" data-v="${x.id}">${x.id === 'fuel' && G.cr < x.c ? (G.cr < 8 ? 'Free top-up' : 'Part fill') : x.b + ' ' + cr(x.c)}</button></div>`).join('') : ''}
  <h3>${esc(s.name)}</h3><p>${esc(s.text)}${ev ? ` <b class="mint">${ev.t}</b>` : ''}</p>
  <div class="facts"><div>Government<b>${GOV[s.gov].n}</b></div><div>Economy<b>${ECON[s.econ]}</b></div><div>Population<b>${s.pop} billion</b></div><div>Pirate risk<b>${DANGER(s.danger)}</b></div></div>
  <h3>Pilot</h3><div class="facts"><div>Rank<b>${RANKS[r][1]}</b></div><div>Ships destroyed<b>${G.kills}</b></div><div>Systems visited<b>${Object.keys(G.seen).length}</b></div><div>Day<b>${Math.floor(G.day)}</b></div></div>
  ${nx ? `<p class="dim sm">${nx[0] - G.kills} more to become ${nx[1]}.</p><div class="bar"><i style="width:${(G.kills - RANKS[r][0]) / (nx[0] - RANKS[r][0]) * 100}%"></i></div>` : ''}
  ${net.pilots()}
  <div class="wide two"><button data-a="settings">Settings and saves</button><button data-a="help">How to fly</button></div>`;
}
const fine = () => G.wanted * 220;

function marketTab(s) {
  const dst = G.dest && G.dest !== G.sys ? sysK(G.dest) : null, free = holdMax() - holdUsed();
  const rows = GOODS.map((g, i) => {
    const p = price(s, i, G.day), q = G.stock[i], have = G.hold[i];
    if (i === 14 && !have) return '';
    if (p === null && !have) return '';
    const sp = sellPrice(s, i, G.day), op = dst ? sellPrice(dst, i, G.day + 2) : null, d = op === null || p === null ? null : op - p;
    const n = p === null ? 0 : Math.min(q, free, Math.floor(G.cr / p)), paid = have ? G.paid[i] / have : 0;
    return `<button class="g" data-a="good" data-v="${i}" aria-expanded="${UI.open === i}"><span>${g.n}${g.bad ? '<small class="hot">Contraband</small>' : ''}${have ? `<small class="mint">You have ${have} t${paid ? `, paid ${Math.round(paid)}` : ''}</small>` : ''}${net.mood(s.k, i)}</span><span>${q ? q + ' t' : '<span class="dim">none</span>'}</span><b>${p === null ? '–' : p}</b><span class="${d === null ? 'dim' : d > 0 ? 'mint' : 'hot'}">${dst ? (d === null ? 'banned' : (d > 0 ? '+' : '') + d) : ''}</span></button>` +
      (UI.open === i ? `<div class="gx"><button class="go" data-a="buy" data-v="${i}|1" ${n ? '' : 'disabled'}>Buy 1</button><button class="go" data-a="buy" data-v="${i}|${n}" ${n ? '' : 'disabled'}>Buy ${n || 'max'}</button><button data-a="sell" data-v="${i}|1" ${have && sp ? '' : 'disabled'}>Sell 1</button><button data-a="sell" data-v="${i}|${have}" ${have && sp ? '' : 'disabled'}>Sell all</button></div>` : '');
  }).join('');
  const ev = eventAt(s, G.day), any = G.hold.some((h, i) => h && sellPrice(s, i, G.day));
  return `${ev ? `<div class="tip">${ev.t}</div>` : ''}<div class="mh"><span>Per tonne, in credits</span><span>Stock</span><span>Price</span><span>${dst ? 'At ' + esc(dst.name) : ''}</span></div>${rows}
  ${any ? `<div class="wide"><button data-a="sellall">Sell everything for ${cr(G.hold.reduce((a, h, i) => a + h * (sellPrice(s, i, G.day) || 0), 0))}</button></div>` : ''}
  <p class="dim sm" style="margin-top:14px">${dst ? 'The last column is what you would gain or lose on each tonne there.' : 'Set a destination on the chart to compare prices there.'} Farm worlds sell food and cloth cheaply; industrial worlds sell machines.${s.gov >= 5 ? ' Contraband is not traded here.' : ''}</p>`;
}

function endedRow(e) {
  const o = sysK(e.to), at = o ? esc(o.name) : 'its destination', why = e.how === 'lost' ? 'Too late. The client gave up waiting.' : e.k === 'bounty' ? `Destroyed at ${at}.` : `Delivered to ${at}${e.how === 'late' ? ', late, so 40% pay' : ''}.`;
  return `<div class="row"><div><b>${esc(e.t)}</b><p>${why}</p></div><b class="${e.pay ? 'mint' : 'hot'}">${e.pay ? '+' + cr(e.pay) : 'No pay'}</b></div>`;
}
function workTab(s) {
  const card = (c, on) => { const o = sysK(c.to), d = dist(s, o), left = daysLeft(c); return `<div class="row"><div><b>${esc(c.title)}</b><p>${c.kind === 'bounty' ? 'Last seen at' : 'To'} ${esc(o.name)}, ${c.to === G.sys ? 'here' : d.toFixed(1) + ' ly'}. ${on ? (left < 0 ? 'Overdue.' : left + ' days left.') : left + ' days. For ' + esc(c.who) + '.'}${c.hot ? ' <span class="hot">Someone else wants it.</span>' : ''}${c.kind === 'bounty' ? ` <span class="${c.tier > 2 ? 'hot' : ''}">Threat ${c.tier + 1} of 6.</span>` : ''}</p><p class="mint">${cr(c.pay)}</p></div><div style="display:grid;gap:6px">${on ? `<button data-a="course" data-v="${c.to}">Set course</button><button data-a="dropjob" data-v="${c.id}">Give up</button>` : `<button data-a="take" data-v="${c.id}" ${G.haul.length >= 5 || c.t > holdMax() - holdUsed() ? 'disabled' : ''}>Accept</button><button data-a="look" data-v="${c.to}">On chart</button>`}</div></div>`; };
  const L = offers();
  return `${G.haul.length ? '<h3>Your contracts</h3>' + G.haul.map(c => card(c, 1)).join('') : ''}<h3>On the board</h3>${L.length ? L.map(c => card(c, 0)).join('') : '<p class="dim">Nothing left today. New work is posted every few days.</p>'}<p class="dim sm" style="margin-top:14px">You can carry five contracts at once. Cargo contracts need the space free in your hold, and the goods are loaded for you: there is nothing to buy. Deliveries are paid as soon as you dock.</p>${Array.isArray(G.log) && G.log.length ? '<h3>Finished lately</h3>' + G.log.map(endedRow).join('') : ''}`;
}
const offers = () => contractsAt(here(), G.day, rankOf(G.kills), ship().hold).filter(c => !G.taken.includes(c.id));

function soldAt(S, s) {
  const o = seller(S.tl), t = `<p class="dim">Needs a station of tech ${S.tl} or better. ${esc(s.name)} is tech ${s.tech}.</p>`; if (!o) return t;
  const way = `${o.d.toFixed(1)} ly, ${o.jumps ? `${o.jumps} jump${o.jumps > 1 ? 's' : ''}` : 'out of reach for this ship'}`;
  return t + `<p>Nearest: <b>${esc(o.s.name)}</b>, tech ${o.s.tech}. <span class="dim">${way}</span></p><div class="wide"><button data-a="course" data-v="${o.s.k}" ${o.jumps && G.dest !== o.s.k ? '' : 'disabled'}>${G.dest === o.s.k ? 'Course is set' : 'Set course'}</button></div>`;
}
function yardTab(s) {
  const L = LASERS[G.eq.laser + 1], Sd = SHIELDS[G.eq.shield + 1], ltl = [0, 1, 5, 8][G.eq.laser + 1];
  const btn = (id, cost, tl) => s.tech < (tl || 0) ? `<span class="dim sm">Needs tech ${tl}</span>` : `<button data-a="equip" data-v="${id}" ${G.cr < cost ? 'disabled' : ''}>${cr(cost)}</button>`;
  const v = UI.yard || G.ship, S = SHIPS[v], cur = SHIPS[G.ship], trade = Math.round(cur.cost * .7), pay = S.cost - trade, fit = x => ({ ...fitted(x, G.eq), hold: holdOf(x), shield: Math.round(x.shield * SHIELDS[G.eq.shield].m) }), all = Object.values(SHIPS).map(fit), mx = k => Math.max(...all.map(x => x[k])), Y = fit(S), av = s.tech >= S.tl;
  const st = (n, k, u) => `<div>${n}<b>${Y[k]}${u}</b><div class="bar"><i style="width:${Y[k] / mx(k) * 100}%"></i></div></div>`;
  return `<div class="two" style="grid-template-columns:52px 1fr 52px;align-items:center;text-align:center"><button data-a="ship" data-v="-1" aria-label="Previous ship">‹</button><div><h3 style="margin:0;font-size:24px">${S.n}</h3><span class="dim sm">${v === G.ship ? 'Your ship' : cr(S.cost)}, ${Object.keys(SHIPS).indexOf(v) + 1} of ${all.length}</span></div><button data-a="ship" data-v="1" aria-label="Next ship">›</button></div>
  <p style="margin-top:10px">${S.blurb}</p><div class="facts">${st('Hold', 'hold', ' t')}${st('Speed', 'speed', '')}${st('Shield', 'shield', '')}${st('Hull', 'hull', '')}${st('Jump range', 'range', ' ly')}${st('Agility', 'turn', '')}${st('Missiles', 'miss', '')}</div><p class="dim sm">Figures include the equipment you have fitted.</p>
  ${v === G.ship ? '' : av ? `<div class="wide"><button class="go" data-a="buyship" data-v="${v}" ${G.cr < pay ? 'disabled' : ''}>${pay > 0 ? 'Trade up for ' + cr(pay) : 'Trade down, get ' + cr(-pay)}</button><p class="dim sm">Includes ${cr(trade)} for your ${cur.n}. Your equipment moves across.</p></div>` : soldAt(S, s)}
  <h3>Equipment</h3>
  <div class="row"><div><b>${L ? L.n : LASERS[G.eq.laser].n}</b><p>${L ? 'Replaces your ' + LASERS[G.eq.laser].n.toLowerCase() + '. Hits harder.' : 'The best there is. Fitted.'}</p></div>${L ? btn('laser', L.cost, ltl) : ''}</div>
  <div class="row"><div><b>${Sd ? Sd.n : SHIELDS[G.eq.shield].n}</b><p>${Sd ? `${Math.round(Sd.m / SHIELDS[G.eq.shield].m * 100 - 100)}% stronger than what you have.` : 'The best there is. Fitted.'}</p></div>${Sd ? btn('shield', Sd.cost, Sd.tl) : ''}</div>
  ${EQUIP.map(e => `<div class="row"><div><b>${e.n}</b><p>${e.t}</p></div>${G.eq[e.id] ? '<span class="mint">Fitted</span>' : btn(e.id, e.cost, e.tl)}</div>`).join('')}`;
}

function buy(i, n) { const p = price(here(), i, G.day); n = Math.min(n, G.stock[i], holdMax() - holdUsed(), Math.floor(G.cr / p)); if (n < 1) return Snd.no(); G.cr -= n * p; G.stock[i] -= n; G.hold[i] += n; G.paid[i] += n * p; record('bought', n); record('spent', n * p); net.trade(i, n); Snd.tick(); }
function sell(i, n) {
  const p = sellPrice(here(), i, G.day); n = Math.min(n, G.hold[i]); if (!p || n < 1) return 0;
  const cost = G.paid[i] / G.hold[i] * n; G.paid[i] -= cost; G.hold[i] -= n; G.stock[i] += n; G.cr += n * p; net.trade(i, -n); record('sold', n); record('sales', n * p); if (GOODS[i].bad) record('smuggled', n); if (n * p > cost) { G.earned += n * p - cost; record('profit', n * p - cost); record('earned', n * p - cost); recordBest('bestsale', n * p - cost); } return Math.round(n * p - cost);
}
const ACT = {
  tab(v) { UI.tab = v; UI.open = -1; UI.yard = null; if (v === 'chart') { const s = here(); CH.sel = G.dest || G.sys; const o = sysK(CH.sel); CH.x = (s.x + o.x) / 2; CH.y = (s.y + o.y) / 2 - 1.2; } Snd.tick(); drawDock(false); },
  tip(v) { const [i, k, n] = v.split('|'); buy(+i, +n); setDest(k); Snd.ok(); toast(`Bought ${n} t. Course set for ${sysK(k).name}.`); $('body').scrollTop = 0; },
  good(v) { UI.open = UI.open === +v ? -1 : +v; Snd.tick(); },
  buy(v) { const [i, n] = v.split('|'); buy(+i, +n); },
  sell(v) { const [i, n] = v.split('|'), r = sell(+i, +n); Snd.scoop(); if (+n > 1) toast(r >= 0 ? `Profit ${cr(r)}` : `Loss ${cr(-r)}`); },
  sellall() { let t = 0; G.hold.forEach((h, i) => { if (h) t += sell(i, h); }); Snd.ok(); toast(t >= 0 ? `Profit ${cr(t)}` : `Loss ${cr(-t)}`); },
  serve(v) {
    const x = services().find(x => x.id === v), S = ship(); if (!x) return;
    if (v === 'fuel') { if (G.cr >= x.c) { G.cr -= x.c; G.fuel = S.range; } else if (G.cr < 8) { G.fuel = Math.max(G.fuel, S.range); toast('The stationmaster takes pity on you.'); } else { const l = Math.floor(G.cr / 3); G.fuel += l; G.cr -= l * 3; } }
    else if (v === 'hull') { const f = Math.min(1, G.cr / x.c); G.hull += (S.hull - G.hull) * f; G.cr = Math.max(0, Math.floor(G.cr - x.c * f)); }
    else { const n = Math.min(S.miss - G.missiles, Math.floor(G.cr / 45)); if (!n) return Snd.no(); G.missiles += n; G.cr -= n * 45; }
    Snd.ok();
  },
  fine() { if (G.cr < fine()) return; G.cr -= fine(); G.wanted = 0; Snd.ok(); },
  take(v) { const c = offers().find(c => c.id === v); if (!c || G.haul.length >= 5 || c.t > holdMax() - holdUsed()) return; G.haul.push(c); G.taken.push(c.id); G.taken = G.taken.slice(-60); if (!G.dest || G.dest === G.sys) setDest(c.to); Snd.ok(); toast(G.dest === c.to ? `Accepted. Course set for ${sysK(c.to).name}.` : 'Accepted.'); },
  dropjob(v) { G.haul = G.haul.filter(c => c.id !== v); },
  course(v) { setDest(v); toast(`Course set for ${sysK(v).name}.`); Snd.tick(); },
  look(v) { UI.tab = 'chart'; const s = sysK(v), h = here(); CH.x = (s.x + h.x) / 2; CH.y = (s.y + h.y) / 2; CH.sel = v; },
  equip(id) {
    const e = EQUIP.find(e => e.id === id), c = id === 'laser' ? LASERS[G.eq.laser + 1].cost : id === 'shield' ? SHIELDS[G.eq.shield + 1].cost : e.cost;
    if (G.cr < c) return Snd.no(); const hull = ship().hull; G.cr -= c; G.eq[id] = (G.eq[id] || 0) + 1; G.hull += ship().hull - hull; record('gear'); record('gearcr', c); hopKey = ''; Snd.ok(); toast('Fitted.');
  },
  ship(v) { const k = Object.keys(SHIPS), i = k.indexOf(UI.yard || G.ship); UI.yard = k[(i + +v + k.length) % k.length]; Snd.tick(); },
  buyship(v) {
    const S = SHIPS[v], c = S.cost - Math.round(ship().cost * .7); if (G.cr < c) return;
    if (holdUsed() > holdOf(S)) { toast('Your cargo will not fit. Sell some first.'); return Snd.no(); }
    G.cr -= c; record('ships'); record('shipcr', Math.max(0, c)); G.ship = v; G.hull = ship().hull; G.fuel = ship().range; G.missiles = ship().miss; UI.yard = null; hopKey = ''; Snd.ok(); toast(`The ${S.n} is yours.`);
  },
  launch() { launch(); },
  settings() { sheet('settings'); }, online() { sheet('online'); }, notnow() { net.later(); }, pm(v) { net.pm(v); }, msgs() { net.msgs(); }, help() { sheet('help'); },
  dest() { setDest(CH.sel); Snd.ok(); if (mode === 'space') closeChart(); else { UI.tab = 'home'; toast(`Course set for ${sysK(CH.sel).name}.`); } },
  centre() { const s = here(); CH.x = s.x; CH.y = s.y; CH.sel = G.sys; }, chartclose() { closeChart(); }, zoom(v) { CH.z = clamp(CH.z * +v, 5, 60); }
};

/* ---------- star chart ---------- */
const CH = { x: 0, y: 0, z: 21, sel: null };
const cx2 = $('cv').getContext('2d');
function chartSize() { const r = $('cwrap').getBoundingClientRect(), c = $('cv'); CH.w = r.width; CH.h = r.height; c.width = r.width * DPR; c.height = r.height * DPR; drawChart(); }
function drawChart() {
  const c = cx2, { w, h, z } = CH; if (!w) return;
  const X = v => (v - CH.x) * z + w / 2, Y = v => (v - CH.y) * z + h / 2, me = here(), R = ship().range;
  c.setTransform(DPR, 0, 0, DPR, 0, 0); c.fillStyle = '#04100f'; c.fillRect(0, 0, w, h);
  const g = c.createRadialGradient(X(me.x), Y(me.y), 0, X(me.x), Y(me.y), R * z * 2.4); g.addColorStop(0, '#12403c'); g.addColorStop(.42, '#0b2826'); g.addColorStop(1, '#04100f00'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.lineWidth = 1.5; c.strokeStyle = '#8fe6d070'; c.beginPath(); c.arc(X(me.x), Y(me.y), R * z, 0, 7); c.stroke();
  c.setLineDash([4, 5]); c.strokeStyle = '#e8cf9aa0'; c.beginPath(); c.arc(X(me.x), Y(me.y), G.fuel * z, 0, 7); c.stroke(); c.setLineDash([]);
  const hop = nextHop();
  if (hop && hop.path) { c.strokeStyle = HOT; c.lineWidth = 2.5; c.beginPath(); hop.path.forEach((s, i) => i ? c.lineTo(X(s.x), Y(s.y)) : c.moveTo(X(s.x), Y(s.y))); c.stroke(); }
  const i0 = Math.floor((CH.x - w / 2 / z) / CELL) - 1, i1 = Math.ceil((CH.x + w / 2 / z) / CELL), j0 = Math.floor((CH.y - h / 2 / z) / CELL) - 1, j1 = Math.ceil((CH.y + h / 2 / z) / CELL);
  const jobs = new Map(G.haul.map(j => [j.to, 1]));
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const s = sysAt(i, j); if (!s) continue; const x = X(s.x), y = Y(s.y), r = clamp((2 + s.pop * .22) * Math.sqrt(z / 20), 1.6, 7), far = dist(s, me) > R;
    c.globalAlpha = far ? .62 : 1; c.fillStyle = ECOL[s.econ]; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    if (s.danger > .5) { c.strokeStyle = '#ff6f52b0'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, r + 3, 0, 7); c.stroke(); }
    if (jobs.has(s.k)) { c.fillStyle = '#f2d49a'; c.beginPath(); c.moveTo(x, y - r - 5); c.lineTo(x + 6, y - r - 15); c.lineTo(x - 6, y - r - 15); c.fill(); }
    if (z > 14 || s.k === CH.sel || s === me) { c.font = `${s === me || s.k === CH.sel ? 600 : 400} 13px Saira,sans-serif`; c.textAlign = 'center'; c.fillStyle = G.seen[s.k] ? '#efe9da' : '#a9beb7'; c.fillText(s.name, x, y + r + (s === me || s.k === CH.sel ? 24 : 15)); }
    c.globalAlpha = 1;
    if (s.k === CH.sel) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r + 7, 0, 7); c.stroke(); }
    if (s === me) { c.strokeStyle = MINT; c.lineWidth = 2; const k = r + 11; c.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + a * (k - 4), y + b * (k - 4)); c.lineTo(x + a * (k + 4), y + b * (k + 4)); } c.stroke(); }
  }
}
function chartInfo() {
  const s = sysK(CH.sel || G.sys), me = here(), d = dist(s, me), fly = mode === 'space';
  $('ctools').innerHTML = `<span style="display:flex;gap:8px"><button data-a="centre">Find me</button><button data-a="zoom" data-v="1.4" aria-label="Zoom in">+</button><button data-a="zoom" data-v=".7" aria-label="Zoom out">−</button></span>${fly ? '<button data-a="chartclose">Close</button>' : ''}`;
  let way = '', ok = false;
  if (s !== me) { const p = route(me, s, ship().range); ok = !!p; way = p ? `${d.toFixed(1)} ly, ${p.length - 1} jump${p.length > 2 ? 's' : ''}` : `${d.toFixed(1)} ly, out of reach for this ship`; }
  const best = s === me ? [] : GOODS.map((g, i) => { const p = price(me, i, G.day), o = sellPrice(s, i, G.day + 2); return { i, v: g.bad || !p || !o || (!stockOf(me, i, G.day) && !G.hold[i]) ? 0 : o - p }; }).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 3), ev = eventAt(s, G.day);
  $('cinfo').innerHTML = `<h2>${esc(s.name)}</h2><p class="dim">${s === me ? 'You are here' : way}</p>${net.found(s.k)}
  <div class="facts" style="grid-template-columns:repeat(2,1fr);margin:10px auto"><div>Economy<b>${ECON[s.econ]}</b></div><div>Tech level<b>${s.tech}<span class="dim sm"> of 12</span></b></div><div>Government<b>${GOV[s.gov].n}</b></div><div>Pirate risk<b class="${s.danger > .5 ? 'hot' : ''}">${DANGER(s.danger)}</b></div></div>
  <p class="sm">${best.length ? 'Carry from ' + esc(me.name) + ': ' + best.map(b => `${GOODS[b.i].n.toLowerCase()} <span class="mint">+${b.v}</span>`).join(', ') + '.' : s === me ? esc(s.text) : 'Nothing sold at ' + esc(me.name) + ' makes a profit there.'}${ev ? ` <span class="mint">${ev.t}</span>` : ''}</p>
  ${s === me ? '' : `<div class="wide" style="margin-top:12px"><button class="go" style="min-height:50px" data-a="dest" ${ok ? '' : 'disabled'}>${G.dest === s.k ? 'Course is set' : 'Set course'}</button></div>`}`;
}
function openChart() { if (mode !== 'space' || F.auto) return; paused = true; document.body.insertBefore($('chart'), $('sheet')); $('chart').hidden = false; const s = here(); CH.x = s.x; CH.y = s.y; CH.sel = G.dest || G.sys; chartInfo(); chartSize(); }
function closeChart() { $('chart').hidden = true; paused = false; }
{
  const pts = new Map(), w = $('cwrap'); let moved = 0, gap = 0;
  w.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; try { w.setPointerCapture(e.pointerId); } catch (x) {} pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; gap = 0; });
  w.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.hypot(dx, dy); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { CH.x -= dx / CH.z; CH.y -= dy / CH.z; } else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) CH.z = clamp(CH.z * d / gap, 5, 60); gap = d; moved = 99; } drawChart();
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return; gap = 0; if (e.type !== 'pointerup' || moved > 9 || pts.size) return;
    const r = w.getBoundingClientRect(), x = (e.clientX - r.left - CH.w / 2) / CH.z + CH.x, y = (e.clientY - r.top - CH.h / 2) / CH.z + CH.y; let b = null, bd = 34 / CH.z;
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL); for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) { const s = sysAt(i + a, j + c); if (s && Math.hypot(s.x - x, s.y - y) < bd) { b = s; bd = Math.hypot(s.x - x, s.y - y); } }
    if (b) { CH.sel = b.k; Snd.tick(); chartInfo(); requestAnimationFrame(chartSize); }
  };
  w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
  w.addEventListener('wheel', e => { e.preventDefault(); CH.z = clamp(CH.z * Math.exp(-e.deltaY * .0015), 5, 60); drawChart(); }, { passive: false });
}
