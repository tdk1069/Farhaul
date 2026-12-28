'use strict';
/* Farhaul: the saved game, moving between places, controls and the main loop. */

let mode = 'title', paused = false, G = null;
/* If a browser has cached an older page without net.js, carry on offline. */
const net = typeof Net === 'undefined' ? { report() {}, pilots: () => '', invite: () => '', hello(next) { next(); }, mailIcon: () => '', docked() {}, launched() {}, claim() {}, version: () => '', update() {}, upgrade() {}, resuming: () => false, trade() {}, look() {}, mood: () => '', found: () => '', pm() {}, msgs() {}, settings: () => '', sheets: {}, actions: {} } : Net;
const KEY = 'farhaul.save', KEYD = 'farhaul.dock';
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
let dockCopy = store.get(KEYD);

function fresh() {
  const g = {
    v: 1, cr: 150, ship: 'wren', hold: GOODS.map(() => 0), paid: GOODS.map(() => 0), stock: [], haul: [], log: [], taken: [],
    eq: { laser: 0, shield: 0, hold: 0, scoop: 0, prospect: 0, fuelc: 0, dock: 0, pod: 0, ecm: 0, rack: 0, cool: 0, plate: 0, racks: 0, tank: 0, thrust: 0, engine: 0, boost: 0, drone: 0 }, missiles: 3, fuel: 7, hull: 90,
    sys: '0,0', day: 1, kills: 0, wanted: 0, jumps: 0, earned: 0, seen: { '0,0': 1 }, dest: null, place: 'dock', taught: 0, tally: { run: Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('') }, opt: { easy: true, invert: false, sound: true, music: true }
  };
  g.stock = GOODS.map((_, i) => stockOf(sysK(g.sys), i, g.day)); return g;
}
function load(txt) { try { const g = JSON.parse(txt); if (!g || g.v !== 1 || !SHIPS[g.ship] || !sysK(g.sys)) return null; const f = fresh(); if (!g.tally || typeof g.tally !== 'object' || !g.tally.run) g.tally = { run: 'first', kills: +g.kills || 0, jumps: +g.jumps || 0, earned: Math.round(+g.earned) || 0 }; /* saves from before records began */ return { ...f, ...g, eq: { ...f.eq, ...g.eq }, opt: { ...f.opt, ...g.opt } }; } catch (e) { return null; } }
function save() {
  if (!G || mode === 'dead') return;
  if (mode === 'space') G.at = F.hidden ? null : [...F.pos.toArray(), ...F.q.toArray()].map(n => +n.toFixed(4));
  const t = JSON.stringify(G); store.set(KEY, t); if (mode === 'dock') { dockCopy = t; store.set(KEYD, t); }
}

/* ---------- messages ---------- */
let msgT = 0;
function say(t, warn) { const m = $('msg'); m.innerHTML = ''; const d = document.createElement('div'); d.textContent = t; if (warn) d.style.color = '#ff9a82'; m.append(d); msgT = 3.6; }
let toastT; function toast(t, ms = 2200, fly = false) { const e = $('toast'); e.textContent = t; e.classList.toggle('fly', fly); e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, ms); } // fly: sits below the flight messages
function flash(c = '#fff', o = 1, t = .7) { const f = $('flash'); f.style.transition = 'none'; f.style.background = c; f.style.opacity = o; f.offsetWidth; f.style.transition = `opacity ${t}s`; f.style.opacity = 0; }

/* ---------- moving between places ---------- */
function show(m) { mode = m; for (const [k, id] of [['title', 'title'], ['space', 'fly'], ['dock', 'dock']]) $(id).hidden = k !== m; if (m !== 'dock') $('chart').hidden = true; resize(); }
function launch() {
  net.launched(); G.place = 'space'; if (F.sys !== here() || F.hidden) setSystem(here()); else clearSpace();
  F.t = 0; F.streak = 0; refreshShip(); placeLaunch(); show('space'); setThr(); flash('#04100f', 1, 1.1); Snd.dock(); $('ecm').hidden = !G.eq.ecm;
  const h = nextHop(); say(h && h.s ? `Clear of the station. Next stop ${h.s.name}.` : 'Clear of the station.'); save();
}
/* Notes how a contract ended, for the box shown when docking and the list on the Work tab. how: done, late or lost. */
function ended(c, pay, how) { const e = { t: c.title, k: c.kind, to: c.to, pay, how, day: Math.floor(G.day) }; G.log = [e, ...(Array.isArray(G.log) ? G.log : [])].slice(0, 8); return e; }
function docked(manual) {
  const bonus = manual ? 25 : 0; if (F.auto && !G.eq.dock) G.cr = Math.max(0, G.cr - 10); G.cr += bonus; record('docks'); if (manual) record('manual'); Snd.dock(); flash('#04100f', 1, 1.2); clearSpace();
  G.place = 'dock'; G.at = null; const got = [];
  G.haul = G.haul.filter(c => { if (c.kind === 'bounty' || c.to !== G.sys) { if (daysLeft(c) > -20) return true; got.push(ended(c, 0, 'lost')); record('missed'); return false; } const late = daysLeft(c) < 0, pay = Math.round(c.pay * (late ? .4 : 1)); G.cr += pay; G.earned += pay; got.push(ended(c, pay, late ? 'late' : 'done')); record(c.kind === 'haul' ? 'hauls' : 'parcels'); record('hauled', c.t || 0); if (late) record('late'); record('jobcr', pay); record('earned', pay); recordBest('bestjob', pay); return false; });
  if (G.dest === G.sys) G.dest = null;
  UI.tab = 'home'; net.docked(); show('dock'); drawDock(false); save();
  net.report();
  if (got.length) { got.some(e => e.pay) ? Snd.ok() : Snd.no(); sheet('paid', got); } else if (bonus) toast('Clean manual docking. Harbourmaster’s bonus: 25 cr.');
}
function doJump() {
  const k = F.jump.k, to = sysK(k), from = here(), wasVoid = F.hidden;
  if (!wasVoid) { G.fuel = Math.max(0, G.fuel - dist(from, to)); G.day += 1 + dist(from, to) * .3; G.jumps++; record('jumps'); record('ly', dist(from, to)); recordBest('longest', dist(from, to) * 10); recordBest('farthest', Math.hypot(to.x, to.y)); }
  if (G.wanted && Math.random() < .3) G.wanted--;
  F.jump = null; mode = 'jump'; F.tun = 0; F.trap = !wasVoid && G.jumps > 9 && Math.random() < .045; if (F.trap) record('traps'); G.sys = k; Snd.jump(); if (navigator.vibrate) try { navigator.vibrate([30, 50, 80]); } catch (e) {}
  const a = SKIES[from.sky], b = SKIES[to.sky]; tunnelMat.uniforms.a.value.set(a[1]); tunnelMat.uniforms.b.value.set(b[2]); $('msg').innerHTML = ''; F.live = false; $('fly').hidden = true;
}
function arrive() {
  const s = here(); setSystem(s, F.trap); refreshShield(); F.sprung = false; placeArrival(); F.t = 0; show('space'); setThr(); flash('#fff', .9, .9); Snd.drop();
  if (F.trap) { F.pos.set(0, 0, 0); G.sys = s.k; return; }
  const first = !G.seen[s.k]; G.seen[s.k] = 1; G.stock = GOODS.map((_, i) => stockOf(s, i, G.day));
  say(`${s.name}. ${first ? 'First visit. ' : ''}${ECON[s.econ]}.`); save(); net.report(); net.look();
}
const refreshShield = () => { F.shield = Math.max(F.shield, maxShield() * .7); };
function die() {
  mode = 'dead'; record('lost'); if (G.eq.pod) record('pods'); boom(F.pos.clone().add(fwd(F.q).multiplyScalar(40)), 40); flash('#ff6f52', .9, 1.6); $('fly').hidden = true; Snd.engine(0, 0, false);
  setTimeout(() => {
    if (G.eq.pod) {
      const lost = holdUsed(); G.hold.fill(0); G.paid.fill(0); G.haul = G.haul.filter(c => !c.t); G.eq.pod = 0; G.hull = ship().hull; G.fuel = ship().range; G.missiles = 0; G.place = 'dock'; G.at = null; F.trap = false;
      G.stock = GOODS.map((_, i) => stockOf(here(), i, G.day)); G.seen[G.sys] = 1;
      sheet('dead', { pod: 1, lost });
    } else sheet('dead', { pod: 0 });
  }, 1500);
}
function toDock() { closeSheet(); setSystem(here()); refreshShip(); UI.tab = 'home'; show('dock'); drawDock(false); save(); }
function resume() {
  closeSheet(); Snd.init(); Snd.set(G.opt.sound); Snd.setMusic(G.opt.music); setSystem(here()); refreshShip();
  if (G.place === 'space') {
    if (G.at) { F.pos.fromArray(G.at); F.q.fromArray(G.at, 3); F.enc = { h: 0, b: 1 }; F.speed = 80; F.thr = .6; F.mark = G.haul.find(c => c.kind === 'bounty' && c.to === G.sys) || null; } else { G.stock = GOODS.map((_, i) => stockOf(here(), i, G.day)); G.seen[G.sys] = 1; placeArrival(); }
    F.t = 9; show('space'); setThr(); $('ecm').hidden = !G.eq.ecm; say(`${here().name}. You have control.`);
  } else { show('dock'); drawDock(false); net.claim(); }
  net.look();
}

/* ---------- sheets ---------- */
const opt = (k, n, t) => `<label class="o"><span>${n}<small>${t}</small></span><input type="checkbox" id="o-${k}" data-o="${k}" ${G.opt[k] ? 'checked' : ''}></label>`;
function sheet(k, d) {
  UI.sheet = k; UI.at = performance.now(); const inFlight = mode === 'space'; if (inFlight) paused = true;
  const H1 = {
    settings: () => `<h2>${inFlight ? 'Paused' : 'Settings'}</h2><div>${opt('easy', 'Easy controls', 'Turns instead of rolls, helps you aim and lines you up to dock. Off is classic roll and pitch.')}${opt('invert', 'Flight-stick pitch', 'Drag down to pull the nose up.')}${opt('sound', 'Sound', 'Turns everything on or off.')}${opt('music', 'Music', 'Calm while flying, driving in a fight, and a waltz for docking.')}</div>${net.settings(inFlight)}${inFlight ? '<button class="go" data-s="close">Back to the cockpit</button><div class="two"><button data-s="chart">Star chart</button><button data-s="help">How to fly</button></div>' : `<p class="dim sm">The game saves itself in this browser. To move it to another device, copy the save code and paste it there.</p><div class="two"><button data-s="copy">Copy save code</button><button data-s="paste">Load a code</button></div><button data-s="newask">Start again</button><button class="go" data-s="close">Done</button>`}`,
    help: () => `<h2>How to fly</h2><div style="display:grid;gap:10px;line-height:1.4"><p><b>Steer</b> by dragging anywhere on the left or middle of the screen. The strip on the right is your speed.</p><p><b>Jump</b> takes you to the next star on your course. You arrive a long way out.</p><p><b>Cruise</b> covers the distance and steers you to the target. It cuts out near ships, planets and stations.</p><p><b>Target</b> steps through what is on the scanner. Ships ahead of you are in the top half of the oval; stalks show above or below.</p><p><b>Fire</b> by holding the button. Watch the heat. Missiles follow whatever you have targeted.</p><p><b>Dock</b> hands you to a tug for 10 cr. Or fly through the lit gates into the slot yourself and earn 25.</p></div><button class="go" data-s="close">Got it</button>`,
    paid: () => { const n = d.filter(e => e.pay).length, sum = d.reduce((a, e) => a + e.pay, 0); return `<h2>${n > 1 ? 'Contracts done' : n ? 'Contract done' : 'Contract lost'}</h2><div>${d.map(endedRow).join('')}</div>${n ? `<p>You now have <b>${cr(G.cr)}</b>${n > 1 ? `, up ${cr(sum)}` : ''}.</p>` : ''}<button class="go" data-s="close">${n ? 'Good' : 'Right'}</button>`; },
    dead: () => d.pod ? `<h2>Ship lost</h2><p>The pod got you out. A patrol towed you to ${esc(here().name)}, where the insurers have found you another ${ship().n}.${d.lost ? ` ${d.lost} t of cargo is gone.` : ''}</p><p class="dim">Your escape pod is spent. Fit another before you leave.</p><button class="go" data-s="pod">Carry on</button>` : `<h2>Ship lost</h2><p>No escape pod was fitted. You can go back to the last station you docked at, as you were before launch.</p><button class="go" data-s="back">Back to the station</button>`,
    newask: () => `<h2>Start again?</h2><p>This wipes your current pilot, ship and credits.</p><div class="two"><button data-s="newgo">Wipe and start</button><button class="go" data-s="close">Keep playing</button></div>`,
    paste: () => `<h2>Load a save code</h2><p class="dim">This replaces the game on this device.</p><input class="tx" id="code" placeholder="Paste the code here" autocomplete="off"><div class="two"><button data-s="close">Cancel</button><button class="go" data-s="loadcode">Load</button></div>`,
    copy: () => `<h2>Your save code</h2><p class="dim">If the copy button does nothing, select the text and copy it.</p><input class="tx" id="code" readonly value="${btoa(unescape(encodeURIComponent(JSON.stringify(G))))}"><div class="two"><button data-s="close">Done</button><button class="go" data-s="docopy">Copy</button></div>`
  };
  Object.assign(H1, net.sheets);
  $('sheet').innerHTML = `<div>${H1[k](d)}</div>`; $('sheet').hidden = false;
}
function closeSheet() { $('sheet').hidden = true; UI.sheet = null; paused = false; }
const SH = {
  close() { closeSheet(); if (mode === 'dock') drawDock(); }, help() { sheet('help'); }, newask() { sheet('newask'); }, paste() { sheet('paste'); }, copy() { sheet('copy'); },
  chart() { closeSheet(); openChart(); }, pod() { toDock(); }, back() { const t = G.tally; G = load(dockCopy) || fresh(); G.tally = t; toDock(); },
  newgo() { G = fresh(); mode = 'dock'; hopKey = ''; toDock(); },
  docopy() { const i = $('code'); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(() => toast('Copied.')).catch(() => toast('Select the text and copy it.')); },
  loadcode() { let g = null; try { g = load(decodeURIComponent(escape(atob($('code').value.trim())))); } catch (e) {} if (!g) { toast('That code is not complete. Copy it again.'); return Snd.no(); } G = g; hopKey = ''; resume(); save(); }
};
Object.assign(SH, net.actions);
$('sheet').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b || UI.sheet === 'paid' && performance.now() - UI.at < 1300) return; /* not while the screen is still fading in */ SH[b.dataset.s](b.dataset.v); });
$('sheet').addEventListener('change', e => { const k = e.target.dataset.o; if (!k) return; G.opt[k] = e.target.checked; Snd.init(); Snd.set(G.opt.sound); Snd.setMusic(G.opt.music); save(); });
for (const id of ['dock', 'chart']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled || (id === 'dock' && b.closest('#chart'))) return; Snd.init(); ACT[b.dataset.a](b.dataset.v); if (mode === 'dock') { save(); if (b.dataset.a !== 'tab') drawDock(b.dataset.a !== 'look'); } else if (!$('chart').hidden) { chartInfo(); chartSize(); } });

/* ---------- controls ---------- */
const stick = { on: false, id: null, x: 0, y: 0 };
{
  const pad = $('pad'); let t0 = 0, far = 0;
  pad.addEventListener('pointerdown', e => { if (stick.on) return; Snd.init(); stick.on = true; stick.id = e.pointerId; stick.x = e.clientX; stick.y = e.clientY; t0 = performance.now(); far = 0; try { pad.setPointerCapture(e.pointerId); } catch (x) {} });
  pad.addEventListener('pointermove', e => {
    if (e.pointerId !== stick.id) return; let dx = e.clientX - stick.x, dy = e.clientY - stick.y; const d = Math.hypot(dx, dy); far = Math.max(far, d);
    if (d > 64) { stick.x += dx * (1 - 64 / d); stick.y += dy * (1 - 64 / d); dx *= 64 / d; dy *= 64 / d; }
    const c = v => { const a = clamp(Math.abs(v / 52), 0, 1); return Math.sign(v) * (a < .07 ? 0 : Math.pow(a, 1.45)); }; F.sx = c(dx); F.sy = -c(dy);
  });
  const end = e => {
    if (e.pointerId !== stick.id) return; stick.on = false; stick.id = null; F.sx = F.sy = 0;
    if (e.type === 'pointerup' && far < 9 && performance.now() - t0 < 280 && mode === 'space') { // a tap picks a target
      let b = null, bd = 48; const L = F.ents.filter(o => !(o.k === 'mis' && o.own)).map(o => [o, o.pos]); if (!F.hidden) L.push(['station', new V3()]);
      for (const [o, p] of L) { const q = proj(p), d = Math.hypot(q.x - e.clientX, q.y - e.clientY); if (q.z > 1 && d < bd) { b = o; bd = d; } } if (b) { F.tgt = b; Snd.tick(); }
    }
  };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  const th = $('thr'), set = e => { const r = th.getBoundingClientRect(); let v = clamp((r.bottom - 6 - e.clientY) / (r.height - 12), 0, 1); F.thr = v > .94 ? 1 : v < .05 ? 0 : v; if (F.thr < .3) F.cruise = false; setThr(); };
  th.addEventListener('pointerdown', e => { try { th.setPointerCapture(e.pointerId); } catch (x) {} th.d = 1; set(e); }); th.addEventListener('pointermove', e => th.d && set(e)); for (const k of ['pointerup', 'pointercancel']) th.addEventListener(k, () => th.d = 0);
  const fb = $('fire'); fb.addEventListener('pointerdown', e => { Snd.init(); try { fb.setPointerCapture(e.pointerId); } catch (x) {} F.fire = true; }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) fb.addEventListener(k, () => F.fire = false);
  for (const [id, c] of [['cru', 'cruise'], ['tar', 'target'], ['jmp', 'jump'], ['dok', 'dock'], ['mis', 'missile'], ['ecm', 'ecm']]) $(id).addEventListener('pointerdown', e => { e.preventDefault(); Snd.init(); if (!paused && mode === 'space') CMD[c](); });
  $('pause').addEventListener('click', () => mode === 'space' && sheet('settings')); $('mail').addEventListener('click', () => mode === 'space' && !paused && net.msgs());
  $('sheet').addEventListener('keydown', e => { if (e.key === 'Enter' && UI.sheet === 'name' && e.target.id === 'code') SH.named(); });
  addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });
}
function setThr() { $('thr').firstElementChild.style.height = F.thr * 100 + '%'; }
const keys = {};
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase(); if (mode !== 'space' || e.ctrlKey || e.metaKey) return;
  if (k === 'escape' || k === 'p') { if (!$('chart').hidden) closeChart(); else UI.sheet ? closeSheet() : sheet('settings'); return; }
  if (paused) return; keys[k] = 1; if (k === ' ' || k.startsWith('arrow')) e.preventDefault(); if (e.repeat) return;
  const c = { c: 'cruise', t: 'target', j: 'jump', d: 'dock', m: 'missile', e: 'ecm' }[k]; if (c) CMD[c](); if (k === 'g') openChart(); if (k === ' ') F.fire = true;
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = 0; if (k === ' ') F.fire = false; });
function pollKeys(dt) {
  if (!stick.on) { const x = (keys.arrowright | 0) - (keys.arrowleft | 0), y = (keys.arrowup | 0) - (keys.arrowdown | 0); F.sx += (x - F.sx) * Math.min(1, dt * 9); F.sy += (y - F.sy) * Math.min(1, dt * 9); if (!x && Math.abs(F.sx) < .02) F.sx = 0; if (!y && Math.abs(F.sy) < .02) F.sy = 0; }
  if (keys.w || keys.s) { F.thr = clamp(F.thr + (keys.w ? dt : -dt) * .9, 0, 1); setThr(); }
}

/* ---------- first flight ---------- */
const LESSONS = [
  [() => F.t > 1.2, () => Math.abs(F.wx) + Math.abs(F.wy) > .45, 'Drag on the left of the screen to steer.'],
  [() => 1, () => F.jump || G.jumps > 0, 'Tap Jump to leave for the next star.'],
  [() => G.jumps > 0 && F.t > 2.5, () => F.cruise, 'The station is a long way off. Tap Cruise to head for it.'],
  [() => G.jumps > 0 && F.pos.length() < 4900 && !F.hidden, () => F.auto, 'Tap Dock and a tug will bring you in.']
];
function lesson() { const L = LESSONS[G.taught], h = $('hint'); if (!L || F.jump && G.taught > 1) return h.hidden = true; if (L[1]()) { G.taught++; h.hidden = true; return; } const on = !!L[0](); if (on && h.textContent !== L[2]) h.textContent = L[2]; h.hidden = !on; }

/* ---------- the hangar and title pictures ---------- */
const hang = new THREE.Scene(), hCam = new THREE.PerspectiveCamera(34, 1, 1, 900); let hShip = null, hKind = '';
{
  hang.background = new THREE.Color('#0d2624'); hang.fog = new THREE.Fog('#0d2624', 120, 330);
  const k = new THREE.DirectionalLight('#fff0dc', 1.1); k.position.set(-40, 70, 60); const r = new THREE.DirectionalLight('#8fe6d0', .6); r.position.set(60, 10, -60); hang.add(k, r, new THREE.HemisphereLight('#a8d0c4', '#3a2a24', .55));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(33, 48), new THREE.MeshLambertMaterial({ color: '#1d4541' })); floor.rotation.x = -Math.PI / 2; floor.position.y = -15; hang.add(floor);
  const rg = new THREE.Mesh(new THREE.RingGeometry(33, 34.2, 64), new THREE.MeshBasicMaterial({ color: '#ff6f52' })); rg.rotation.x = -Math.PI / 2; rg.position.y = -14.8; hang.add(rg);
  const g = new THREE.GridHelper(700, 28, '#2f6a62', '#1f4a45'); g.position.y = -15.4; hang.add(g);
  for (let i = -4; i <= 4; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(5, 90, 5), new THREE.MeshLambertMaterial({ color: '#1b3d3a' })); p.position.set(i * 38, 30, -125); hang.add(p); const l = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 54), new THREE.MeshBasicMaterial({ color: i % 2 ? '#8fe6d0' : '#ffe2b4' })); l.position.set(i * 38 + 19, 22, -124); hang.add(l); }
}
function drawHangar(t) {
  const v = $('view'); if (v.hidden) return; const r = v.getBoundingClientRect(); if (r.height < 20) return;
  const k = UI.yard || G.ship; if (k !== hKind) { if (hShip) hang.remove(hShip); hShip = makeShip(k, 'player'); hang.add(hShip); hKind = k; }
  hShip.rotation.y = t * .28 + 2.6; hShip.position.y = Math.sin(t * .8) * .5 - 1; const a = r.width / r.height, big = SHIPS[k].big || 1;
  hCam.aspect = a; hCam.updateProjectionMatrix(); hCam.position.set(0, 26 * big, 84 * big); hCam.lookAt(0, -2, 0);
  R3.setScissorTest(true); R3.setScissor(r.left, H - r.bottom, r.width, r.height); R3.setViewport(r.left, H - r.bottom, r.width, r.height); R3.clear(); R3.render(hang, hCam); R3.setScissorTest(false); R3.setViewport(0, 0, W, H);
}
let tShip = null;
function titleScene() { const s = sysAt(3, 2) || sysK('0,0'); setSystem({ ...s, pt: 0, ring: true, sky: 0, seed: 1234, tech: 11 }); F.sunDir.set(.75, .35, .5).normalize(); sun.visible = false; sunL.position.copy(F.sunDir).multiplyScalar(100); station.position.set(-420, 300, -1500); tShip = makeShip('wren', 'player'); fg.add(tShip); }
function drawTitle(t, dt) {
  F.pos.set(9000, 3000, 6500); F.q.setFromEuler(new THREE.Euler(-.2 + Math.sin(t * .13) * .01, .36 + Math.sin(t * .1) * .015, 0)); F.speed = 170; F.v = 170; F.shake = 0;
  const o = new V3(Math.sin(t * .31) * 6 + 5, -6 + Math.sin(t * .47) * 2.4, -88).applyQuaternion(F.q); tShip.position.copy(F.pos).add(o); tShip.quaternion.copy(F.q).multiply(_q.setFromEuler(new THREE.Euler(.16, .5 + Math.sin(t * .31) * .08, -.32 - Math.cos(t * .31) * .16)));
  station.position.copy(F.pos).add(new V3(-330, 380, -2100).applyQuaternion(F.q)); station.rotation.set(.25, .6, t * .1); tShip.glows.forEach(g => g.scale.setScalar(g.base * (1.25 + Math.random() * .2)));
  dust.forEach(m => m.addScaledVector(fwd(F.q, _a), -170 * dt)); stepDust(dt); camTo(F.pos, F.q); render();
}

/* ---------- size and loop ---------- */
let lowRes = 1;
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
  const cs = getComputedStyle(document.documentElement), pr = document.createElement('i'); pr.style.cssText = 'position:fixed;padding:var(--t) var(--r) var(--b) var(--l);visibility:hidden'; document.body.append(pr); const p = getComputedStyle(pr); INS.t = parseFloat(p.paddingTop) || 0; INS.b = parseFloat(p.paddingBottom) || 0; INS.l = parseFloat(p.paddingLeft) || 0; INS.r = parseFloat(p.paddingRight) || 0; pr.remove();
  CON = H < 520 ? 116 : clamp(H * .2, 140, 176); document.documentElement.style.setProperty('--con', CON + 'px');
  R3.setPixelRatio(DPR * lowRes); R3.setSize(W, H, false); const c = $('hud'); c.width = W * DPR; c.height = H * DPR; pMat.uniforms.h.value = H * DPR * lowRes * .7; stars.material.uniforms.pr.value = DPR * lowRes;
  const a = W / H, off = mode === 'title' ? 0 : (CON + INS.b) / 2;
  for (const k of [cam, bgCam]) { k.fov = a < .8 ? 74 : 58; k.aspect = a; k.setViewOffset(W, H, 0, off, W, H); k.updateProjectionMatrix(); }
  if (!$('chart').hidden) chartSize();
}
addEventListener('resize', resize);
const tun = new THREE.Scene(); tun.background = new THREE.Color('#eefaf4'); const tCam = new THREE.PerspectiveCamera(80, 1, .1, 400); { const c = new THREE.Mesh(new THREE.CylinderGeometry(3, 9, 200, 40, 1, true), tunnelMat); c.rotation.x = -Math.PI / 2; c.position.z = -96; tun.add(c); }

/* which piece suits the moment */
function tuneFor(dt) {
  F.brawl = hostileNear() ? 3 : Math.max(0, (F.brawl || 0) - dt); if (F.brawl) return 'battle';
  if (F.auto) return 'waltz';
  const d = F.pos.length(); if (F.hidden || F.cruise || d > 4200) return 'calm';
  return F.tune === 'waltz' || d < 2600 && F.pos.z > 0 && fwd(F.q, _a).dot(_b.copy(F.pos).normalize()) < -.8 ? 'waltz' : 'calm'; // lining up by hand
}
let last = 0, slow = 0, saveT = 0, T0 = 0;
function step(dt) { // one tick of the world
  F.t += dt; F.srot += dt * .22; station.rotation.z = F.srot;
  if (mode === 'space') { pollKeys(dt); stepShip(dt); }
  if (mode === 'space' || mode === 'dead') { stepEnts(dt); stepFx(dt); }
  F.hurtT = Math.max(0, F.hurtT - dt); F.hitT = Math.max(0, (F.hitT || 0) - dt); F.shake = Math.max(0, F.shake - dt * 1.6);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || .016); if (last && now - last > 26 && now - last < 200) slow++; else slow = Math.max(0, slow - 1); last = now; T0 += dt;
  if (slow > 90 && lowRes > .55) { lowRes *= .8; slow = 0; resize(); }
  if (document.hidden) return;
  if (mode === 'title') return drawTitle(T0, dt);
  if (mode === 'dock') { if (!UI.sheet) drawHangar(T0); Snd.engine(0, 0, false); return Snd.music(Snd.playing === 'waltz' && !Snd.ended ? 'waltz' : 'calm', here().seed); }
  if (mode === 'jump') {
    F.tun += dt; const u = tunnelMat.uniforms; u.t.value = F.tun; u.k.value = clamp(F.tun * 2.5, 0, 1); tCam.aspect = W / H; tCam.rotation.z = F.tun * .5; tCam.fov = 80 + Math.sin(F.tun) * 14; tCam.updateProjectionMatrix(); R3.clear(); R3.render(tun, tCam); hx.clearRect(0, 0, W, H);
    text(`${here().name}`, W / 2, H * .46, 'center', '#fff', 30, 600); Snd.engine(1, 1, true); Snd.music('calm', here().seed); if (F.tun > 3.1) arrive(); return;
  }
  if (!paused) {
    step(dt);
    if (mode === 'space') {
      F.roll += (-F.wy * .16 * (G.opt.easy ? 1 : 0) - F.roll) * Math.min(1, dt * 6); if (msgT > 0 && (msgT -= dt) <= 0) $('msg').innerHTML = ''; lesson();
      if ((saveT += dt) > 8) { saveT = 0; if (!hostileNear()) save(); }
      $('cru').classList.toggle('on', F.cruise); $('dok').classList.toggle('on', !!F.auto); $('jmp').classList.toggle('on', !!F.jump); $('fire').classList.toggle('on', F.fire && !F.over); $('mis').textContent = 'Missile'; $('ecm').style.opacity = F.ecm > 0 ? .4 : 1;
      Snd.engine(F.speed / ship().speed, clamp((F.cr - 1) / 31, 0, 1), true); Snd.music(F.tune = tuneFor(dt), F.sys.seed);
    }
    if (mode === 'jump' || mode === 'dock') return;
    planet.children[0].rotation.y += dt * .004; planet.u.tm.value += dt * .004; station.blink.forEach(b => b.visible = F.t % 1.6 < .8);
    stepDust(dt); camTo(F.pos, F.q, F.roll);
  } else { Snd.engine(0, 0, false); Snd.music(F.tune || 'calm', F.sys.seed); }
  render(); drawHud();
}
addEventListener('visibilitychange', () => { if (document.hidden) { save(); F.fire = false; Snd.set(false); if (mode === 'space' && !UI.sheet && $('chart').hidden) sheet('settings'); } else if (G) Snd.set(G.opt.sound); });
addEventListener('pagehide', save);

function boot(d) {
  const g = load(d && d.g ? JSON.stringify(d.g) : store.get(KEY)); titleScene(); resize();
  $('tb').innerHTML = (g ? `<button class="go" id="cont">Continue</button><p class="sm" style="margin:0">${SHIPS[g.ship].n} at ${esc(sysK(g.sys).name)}, ${cr(g.cr)}, ${RANKS[rankOf(g.kills)][1]}</p>` : '') + `<button ${g ? '' : 'class="go"'} id="new">${g ? 'New pilot' : 'Start flying'}</button>` + (net.version() ? `<p class="dim sm" id="ver" style="margin:0;text-align:center;grid-column:1/-1">Version ${net.version()}</p>` : '');
  const go = n => net.hello(() => { fg.remove(tShip); G = n; F.pos.set(0, 0, 0); hopKey = ''; resume(); save(); });
  if (g) $('cont').onclick = () => go(g);
  {
    net.update(v => { const b = $('cont'); if (mode !== 'title' || !b) return; b.textContent = 'Update and continue'; b.onclick = () => { b.disabled = true; b.textContent = 'Updating…'; net.upgrade(v, () => go(g)); }; }, t => { const e = $('ver'); if (e) e.textContent = `Version ${net.version()}. ${t}`; });
  }
  $('new').onclick = () => { if (g) { G = g; $('sheet').innerHTML = `<div><h2>Start a new pilot?</h2><p>This replaces your ${SHIPS[g.ship].n} and ${cr(g.cr)}.</p><div class="two"><button id="ny">Start new</button><button class="go" id="nn">Go back</button></div></div>`; $('sheet').hidden = false; $('nn').onclick = () => { $('sheet').hidden = true; }; $('ny').onclick = () => go(fresh()); } else go(fresh()); };
  if (g && (net.resuming() || d && d.g)) go(g); // straight back in after an update
  requestAnimationFrame(frame);
}
try { window.claude?.hot?.snapshot(() => { if (G && mode !== 'title') save(); return G && mode !== 'title' ? { g: G } : {}; }); } catch (e) {}
const hot = window.claude?.hot; hot?.ready ? hot.ready(boot) : boot(hot?.data ?? {});
