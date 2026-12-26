'use strict';
/* Farhaul: flying, fighting, docking and the cockpit display. Station sits at the origin. */

const $ = id => document.getElementById(id);
const R3 = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
R3.autoClear = false;
const fg = new THREE.Scene(), bg = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(70, 1, 1.5, 40000), bgCam = new THREE.PerspectiveCamera(70, 1, .5, 6000);
const sunL = new THREE.DirectionalLight('#fff4e0', .82), hemi = new THREE.HemisphereLight('#8fb8b0', '#2a2420', .42), head = new THREE.DirectionalLight('#ffffff', .12);
fg.add(sunL, sunL.target, hemi, head, head.target);
const BG = .01; // the sky scene is drawn at 1/100 scale so planets can be huge
const stars = makeStars(); bg.add(stars);
let planet = null, station = null, sun = null, W = 1, H = 1, DPR = 1, CON = 170;
const PC = new V3(-7000, -7000, -34000), PR = 15000, SUND = 190000, SUNR = 15000;
const hx = $('hud').getContext('2d');

const F = {
  live: false, sys: null, pos: new V3(), q: new THREE.Quaternion(), speed: 0, thr: .6, wx: 0, wy: 0, wz: 0, sx: 0, sy: 0,
  shield: 0, heat: 0, over: false, cr: 1, cruise: false, t: 0, ents: [], tgt: 'station', fire: false, cd: 0, ecm: 0, hurtT: 0, shake: 0,
  jump: null, auto: null, enc: { h: 0, b: 0 }, encT: 5, srot: 0, sunDir: new V3(1, 0, 0), sunPos: new V3(), roll: 0, miss: 0, scan: 0, hidden: false, voidT: 0
};
const _a = new V3(), _b = new V3(), _c = new V3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const fwd = (q, o = new V3()) => o.set(0, 0, -1).applyQuaternion(q);
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const rv = r => new V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(r);
const lookQ = (from, to, up, o = new THREE.Quaternion()) => o.setFromRotationMatrix(_m.lookAt(from, to, up || _c.set(0, 1, 0)));
let shipIs = '', shipNow = null;
const ship = () => { const e = G.eq, k = G.ship + (e.tank | 0) + (e.engine | 0) + (e.thrust | 0) + (e.plate | 0) + (e.rack | 0); if (k !== shipIs) { shipIs = k; shipNow = fitted(SHIPS[G.ship], e); } return shipNow; };
const maxShield = () => ship().shield * SHIELDS[G.eq.shield].m;
const km = d => d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(d < 10000 ? 1 : 0) + ' km';

/* ---------- particles, beams, dust ---------- */
const PN = 700, P = { i: 0, v: new Float32Array(PN * 3), l: new Float32Array(PN), m: new Float32Array(PN) };
const pGeo = new THREE.BufferGeometry();
for (const [n, k] of [['position', 3], ['color', 3], ['sz', 1], ['al', 1]]) pGeo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(PN * k), k));
const pMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { h: { value: 800 } },
  vertexShader: 'attribute float sz,al;attribute vec3 color;varying vec4 c;uniform float h;void main(){c=vec4(color,al);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(sz*h/max(1.,-p.z),h*.25);}',
  fragmentShader: 'precision mediump float;varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;float g=pow(max(0.,1.-d),1.8);gl_FragColor=vec4(c.rgb*g*c.a+vec3(g*g*g*c.a*.6),1.);}'
});
const parts = new THREE.Points(pGeo, pMat); parts.frustumCulled = false; fg.add(parts);
const _col = new THREE.Color();
function puff(pos, vel, life, size, col) {
  const i = P.i = (P.i + 1) % PN, a = pGeo.attributes;
  a.position.setXYZ(i, pos.x, pos.y, pos.z); P.v[i * 3] = vel.x; P.v[i * 3 + 1] = vel.y; P.v[i * 3 + 2] = vel.z;
  _col.set(col); a.color.setXYZ(i, _col.r, _col.g, _col.b); a.sz.array[i] = size; P.l[i] = P.m[i] = life;
}
const rings = [];
function boom(pos, r, col = '#ff8a50') {
  const n = Math.min(90, 26 + r * 1.6);
  for (let i = 0; i < n; i++) puff(pos, rv(rnd(10, 90) * (.5 + r / 30)), rnd(.4, 1.7), rnd(4, 16) * (.4 + r / 26), i % 3 ? col : '#fff0cc');
  puff(pos, new V3(), .35, r * 14, '#fff4dc');
  const g = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.position.copy(pos); g.quaternion.setFromEuler(new THREE.Euler(rnd(3), rnd(3), 0)); g.t = 0; g.r = r * 7; fg.add(g); rings.push(g);
  Snd.boom(clamp(1.4 - pos.distanceTo(F.pos) / 3000, .15, 1));
}
const beamG = new THREE.BoxGeometry(1, 1, 1); beamG.translate(0, 0, -.5);
const beams = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(beamG, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.frustumCulled = false; m.l = 0; fg.add(m); return m; });
let bi = 0;
function beam(a, b, col, w = .8, life = .09) {
  const m = beams[bi = (bi + 1) % beams.length]; m.position.copy(a); lookQ(a, b, _c.set(.01, 1, .02), m.quaternion);
  m.scale.set(w, w, a.distanceTo(b)); m.material.color.set(col); m.l = m.L = life; m.visible = true;
}
const DN = 170, DB = 900, dust = Array.from({ length: DN }, () => new V3(rnd(DB), rnd(DB), rnd(DB)));
const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 6), 3));
const dustL = new THREE.LineSegments(dGeo, new THREE.LineBasicMaterial({ color: '#cfe6dc', transparent: true, opacity: .5, blending: THREE.AdditiveBlending })); dustL.frustumCulled = false; fg.add(dustL);

/* ---------- entering a system ---------- */
function clearSpace() {
  F.ents.forEach(e => fg.remove(e.m)); F.ents = []; rings.splice(0).forEach(g => fg.remove(g));
  F.tgt = 'station'; F.cruise = false; F.cr = 1; F.jump = F.auto = null; F.heat = 0; F.over = false; F.scan = 0;
}
function setSystem(s, isVoid = false) {
  clearSpace();
  F.sys = s; F.hidden = isVoid; F.voidT = 0;
  const r = rng(s.seed + 3);
  F.sunDir.set(r() * 2 - 1, r() * .7 - .1, .25 + r() * .9).normalize(); F.sunPos.copy(F.sunDir).multiplyScalar(SUND);
  if (planet) bg.remove(planet); if (sun) bg.remove(sun); if (station) fg.remove(station);
  const sky = isVoid ? { sky: 5, seed: 4242 } : s;
  bg.background = bakeSky(R3, sky);
  const k = SKIES[sky.sky]; hemi.color.set(k[2]).lerp(new THREE.Color('#ffffff'), .35); hemi.groundColor.set(k[1]);
  sunL.color.set(s.sun); sunL.position.copy(F.sunDir).multiplyScalar(100);
  planet = makePlanet(s, PR * BG, F.sunDir); planet.position.copy(PC).multiplyScalar(BG); bg.add(planet);
  sun = new THREE.Group(); sun.add(glow(s.sun, SUNR * BG * 8, .5), glow(s.sun, SUNR * BG * 3.4, .9), glow('#ffffff', SUNR * BG * 2.3)); sun.position.copy(F.sunPos).multiplyScalar(BG); bg.add(sun);
  station = makeStation(s); fg.add(station);
  planet.visible = sun.visible = station.visible = !isVoid;
}
function refreshShip() { F.shield = maxShield(); F.miss = ship().miss; }
function placeArrival() {
  const a = rnd(-.9, .9), e = rnd(-.45, .55), d = 60000;
  F.pos.set(Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d, Math.cos(a) * Math.cos(e) * d);
  lookQ(F.pos, _a.set(rnd(-14000, 14000), rnd(-8000, 14000), 0), null, F.q);
  F.speed = ship().speed * .7; F.thr = .7;
  const s = F.sys, d0 = s.danger;
  F.enc = { h: 0, b: rnd() < .75 ? 1 : 0 };
  if (G.jumps > 1) { if (rnd() < d0 + .08) F.enc.h++; if (rnd() < d0 * .7) F.enc.h++; }
  if (G.jumps === 2) F.enc.h = Math.max(1, F.enc.h);
  if (G.haul.some(c => c.hot) && rnd() < .7) F.enc.h++;
  F.mark = G.haul.find(c => c.kind === 'bounty' && c.to === s.k && !c.done) || null;
  F.encT = rnd(2, 4);
}
function placeLaunch() {
  F.pos.set(0, 0, 330); F.srot = 0; F.q.setFromAxisAngle(_a.set(0, 1, 0), Math.PI); F.speed = 90; F.thr = .6;
  F.enc = { h: 0, b: 0 }; F.mark = null; F.encT = 9;
  if (rnd() < .5) spawnShip('trader', F.pos.clone().add(new V3(rnd(-900, 900), rnd(-300, 300), rnd(1200, 2400))));
}

/* ---------- other ships ---------- */
const HP = [60, 105, 165, 240, 340, 470], KIND = ['dart', 'dart', 'kestrel', 'kestrel', 'shrike', 'shrike'];
function spawnShip(role, pos, tier = 0, name) {
  let kind = KIND[tier], paint = 'pirate', e = { k: 'ship', role, tier, r: 16, turn: .75 + tier * .1, spd: 105 + tier * 17, acc: .36 + tier * .07, dmg: 5 + tier * 2.1, rate: 1.05 - tier * .07, cd: rnd(1, 2.5), st: 0, stT: 0, side: rv(1), v: 90, name: name || 'Pirate', hostile: role === 'pirate' || role === 'mark' };
  e.hp = HP[tier];
  if (role === 'mark') { paint = 'mark'; kind = tier > 2 ? 'shrike' : 'kestrel'; e.hp *= 1.7; e.acc += .06; }
  if (role === 'trader') { kind = pick(Math.random, ['barge', 'barge', 'drover', 'albatross', 'pelican', 'magpie', 'finch']); paint = 'trader'; e.name = 'Trader'; e.hp = 130; e.spd = 95; e.turn = .35; e.r = 26; e.dest = rnd() < .5 ? new V3(0, 0, 800) : pos.clone().add(rv(40000)); }
  if (role === 'police') { kind = 'kestrel'; paint = 'police'; e.name = 'Patrol'; e.hp = 170; e.spd = 190; e.acc = .55; e.dmg = 9; e.turn = 1.2; }
  if (role === 'alien') { kind = 'hush'; paint = 'alien'; e.name = 'Hush'; e.hp = 340; e.r = 26; e.spd = 150; e.dmg = 15; e.acc = .5; e.hostile = true; e.turn = .7; }
  if (role === 'mote') { kind = 'mote'; paint = 'alien'; e.name = 'Mote'; e.hp = 26; e.r = 11; e.spd = 185; e.dmg = 4; e.acc = .4; e.hostile = true; e.turn = 1.5; }
  e.max = e.hp; e.m = makeShip(kind, paint); e.m.position.copy(pos); e.pos = e.m.position; e.m.quaternion.copy(lookQ(pos, F.pos)); fg.add(e.m); F.ents.push(e); return e;
}
function spawnRock(pos, R, vel) {
  const e = { k: 'rock', name: 'Asteroid', r: R * .9, hp: R * 1.5, m: makeRock(Math.random() * 1e9, R), vel: vel || rv(6), spin: rv(rnd(.1, .4)), R }; e.max = e.hp;
  e.m.position.copy(pos); e.pos = e.m.position; fg.add(e.m); F.ents.push(e); return e;
}
function spawnCan(pos, gi, t = 1) {
  const e = { k: 'can', name: GOODS[gi].n, r: 9, hp: 6, max: 6, gi, t, m: makeShip('can', 'cargo'), vel: rv(rnd(6, 16)), spin: rv(1), life: 240 };
  e.m.scale.setScalar(1.3); e.m.position.copy(pos); e.pos = e.m.position; fg.add(e.m); F.ents.push(e); return e;
}
function spawnMissile(pos, q, tgt, own) {
  const e = { k: 'mis', name: 'Missile', r: 7, hp: 1, max: 1, m: makeShip('missile', own ? 'player' : 'pirate'), v: 230, tgt, own, life: 14, hostile: !own };
  e.m.position.copy(pos); e.m.quaternion.copy(q); e.pos = e.m.position; fg.add(e.m); F.ents.push(e); Snd.missile(); return e;
}
function drop(e) { e.dead = true; fg.remove(e.m); if (F.tgt === e) F.tgt = 'station'; }
const ahead = (d, s = .16) => F.pos.clone().add(fwd(F.q).add(rv(s)).normalize().multiplyScalar(d));

function encounter() {
  const tierBase = rankOf(G.kills) * .7;
  if (F.mark) {
    const c = F.mark; F.mark = null;
    const e = spawnShip('mark', ahead(3600), c.tier, c.title.replace('Stop ', '')); e.contract = c.id;
    if (c.tier > 1) spawnShip('pirate', ahead(3900), Math.max(0, c.tier - 2));
    F.tgt = e; say(`${cap1(e.name)} has seen you coming.`, 1); return Snd.alarm();
  }
  if (F.enc.h > 0 && (F.enc.b <= 0 || rnd() < .6)) {
    F.enc.h--;
    const n = G.jumps < 4 ? 1 : 1 + (rnd() < .3 + F.sys.danger * .5 ? 1 : 0) + (rnd() < F.sys.danger * .4 && G.kills > 12 ? 1 : 0);
    let e; for (let i = 0; i < n; i++) e = spawnShip('pirate', ahead(3500 + i * 160), G.jumps < 4 ? 0 : clamp(Math.floor(rnd(tierBase - .8, tierBase + 1 + F.sys.danger)), 0, 5));
    F.tgt = e; say(n > 1 ? `${n} pirates closing. Cruise cut.` : 'Pirate closing. Cruise cut.', 1); return Snd.alarm();
  }
  if (F.enc.b > 0) {
    F.enc.b--; const x = rnd();
    if (x < .36) { const p = ahead(3300, .3); for (let i = 0; i < 6; i++) spawnRock(p.clone().add(rv(rnd(100, 700))), rnd(22, 58)); say('Asteroids ahead.'); }
    else if (x < .56) { const p = ahead(3000, .2); for (let i = 0; i < 3; i++) spawnCan(p.clone().add(rv(120)), Math.floor(rnd(9)), 1 + Math.floor(rnd(2))); say(G.eq.scoop ? 'Drifting cargo ahead. Finders keepers.' : 'Drifting cargo ahead. A cargo scoop would pick it up.'); }
    else if (x < .8 || F.sys.gov < 3) { spawnShip('trader', ahead(3000, .3)); say('A trader is passing.'); }
    else { spawnShip('police', ahead(3000, .3)); say('System patrol nearby.'); }
  }
}

function hurtEnt(e, dmg, byPlayer) {
  if (e.dead) return;
  e.hp -= dmg; e.lit = .12;
  if (byPlayer && e.k === 'ship') {
    if (e.role === 'trader' || e.role === 'police') {
      if (!e.angry) { e.angry = true; G.wanted = Math.min(6, G.wanted + (e.role === 'police' ? 2 : 1)); say('You fired on a lawful ship. You are wanted.', 1); }
      e.hostile = e.role === 'police'; if (e.role === 'trader') { e.spd = 135; e.dest = e.pos.clone().sub(F.pos).setLength(40000).add(e.pos); }
    }
    e.tgtP = true; if (e.st === 0 && rnd() < .05 + e.tier * .015) { e.st = 1; e.stT = 1.8; e.side = rv(1); }
  }
  if (e.hp > 0) return;
  if (e.k === 'mis') { if (byPlayer) record('shotdown'); boom(e.pos, 6); return drop(e); }
  boom(e.pos, e.r, e.role === 'alien' || e.role === 'mote' ? '#7affc8' : e.k === 'rock' ? '#c8a880' : '#ff8a50'); F.shake = Math.max(F.shake, clamp(1 - e.pos.distanceTo(F.pos) / 900, 0, .8));
  drop(e);
  if (e.k === 'rock') {
    if (byPlayer) record('rocks');
    if (e.R > 26) for (let i = 0; i < 2; i++) spawnRock(e.pos.clone().add(rv(e.R * .5)), e.R * .48, rv(22));
    else if (byPlayer && rnd() < (G.eq.prospect ? .95 : .45)) spawnCan(e.pos, G.eq.prospect && rnd() < .16 ? 11 : 3, G.eq.prospect ? 2 : 1);
    return;
  }
  if (e.k !== 'ship') return;
  if (byPlayer) {
    const r0 = rankOf(G.kills); if (e.hostile || e.role !== 'trader') { G.kills++; record('kills'); } record({ pirate: 'pirates', mark: 'marks', alien: 'hush', mote: 'motes', police: 'police', trader: 'traders' }[e.role]);
    F.streak = (F.streak || 0) + 1; recordBest('bestrun', F.streak);
    let b = e.role === 'pirate' ? 35 + e.tier * 60 + Math.floor(rnd(25)) : e.role === 'alien' ? 900 : e.role === 'mote' ? 40 : 0;
    if (b) { G.cr += b; G.earned += b; record('rewards', b); record('earned', b); say(`${e.name} destroyed. Reward ${b} cr.`); }
    if (e.contract) { const c = G.haul.find(c => c.id === e.contract); if (c) { c.done = true; G.cr += c.pay; G.earned += c.pay; record('bounties'); record('jobcr', c.pay); record('earned', c.pay); recordBest('bestjob', c.pay); G.haul = G.haul.filter(x => x !== c); ended(c, c.pay, 'done'); toast(`Contract done: ${c.title}. +${cr(c.pay)}`, 6000, true); Snd.ok(); } }
    const r1 = rankOf(G.kills); if (r1 > r0) setTimeout(() => say(`Promoted: ${RANKS[r1][1]}.`), 1600);
  }
  const n = e.role === 'alien' ? 2 : e.role === 'mote' ? 0 : e.role === 'trader' ? 1 + Math.floor(rnd(4)) : Math.floor(rnd(3));
  for (let i = 0; i < n; i++) spawnCan(e.pos.clone().add(rv(14)), e.role === 'alien' ? 14 : Math.floor(rnd() < .1 ? 11 : rnd(11)), 1);
}
function hurtMe(d, from) {
  if (mode !== 'space') return;
  F.hurtT = .4; F.shake = Math.max(F.shake, .35);
  if (F.shield > 0) { F.shield -= d; Snd.shield(); if (F.shield < 0) { d = -F.shield; F.shield = 0; } else d = 0; F.hurtC = '143,230,208'; }
  if (d > 0) { record('damage', Math.min(d, Math.max(0, G.hull))); G.hull -= d; F.hurtC = '255,80,50'; Snd.hull(); if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {} }
  if (from) F.from = from.clone();
  if (G.hull <= 0) die();
}

/* ---------- AI ---------- */
function steer(e, to, dt, up) {
  lookQ(e.pos, to, up || _b.set(0, 1, 0).applyQuaternion(e.m.quaternion), _q);
  e.m.quaternion.rotateTowards(_q, e.turn * dt);
}
function think(e, dt) {
  let T = null, tp = null;
  if (e.role === 'police') {
    if (G.wanted > 1 || e.angry) { T = 'P'; e.hostile = true; }
    else T = F.ents.find(o => o.hostile && o.k === 'ship' && !o.dead) || null;
    if (!T && mode === 'space') {
      const bad = GOODS.some((g, i) => g.bad && G.hold[i]);
      if (bad && F.sys.gov >= 2 && e.pos.distanceTo(F.pos) < 2200) { if (!F.scan) say('Patrol is scanning your hold.', 1); F.scan += dt; if (F.scan > 6) { G.wanted = Math.max(2, G.wanted + 1); F.scan = -999; say('Contraband found. The patrol is attacking.', 1); Snd.alarm(); } }
    }
  } else if (e.role === 'trader') T = null;
  else {
    T = 'P';
    if (e.role === 'pirate' && !e.tgtP) { const o = F.ents.find(o => o.role === 'police' && !o.dead); if (o) T = o; }
  }
  const d = T ? (tp = T === 'P' ? F.pos : T.pos).distanceTo(e.pos) : 0;
  e.stT -= dt;
  let want = e.spd;
  if (!T) {
    if (!e.dest) e.dest = rnd() < .5 ? new V3(0, 0, 1500) : e.pos.clone().add(rv(30000));
    steer(e, e.dest, dt); want = e.spd * .8;
    const dd = e.pos.distanceTo(e.dest);
    if (dd < 500 || e.pos.distanceTo(F.pos) > 9000) return drop(e);
  } else {
    if (e.st === 0) {
      _a.copy(tp).addScaledVector(e.side, Math.min(60, d * .03)); steer(e, _a, dt);
      if (d < 260 + e.spd) { e.st = 1; e.stT = rnd(1.8, 3.2); e.side = rv(1); }
      if (d < 700 && T === 'P') want = Math.min(e.spd, F.speed * .9 + 50);
    } else {
      _a.copy(e.pos).addScaledVector(fwd(e.m.quaternion), 300).addScaledVector(e.side, 420); steer(e, _a, dt * 1.3); want = e.spd * 1.25;
      if (e.stT <= 0) e.st = 0;
    }
    // hurt pirates may run for it
    if (e.role === 'pirate' && e.hp < e.max * .25 && !e.brave) { e.brave = rnd() < .6 ? 1 : 2; if (e.brave === 2) { e.st = 1; e.stT = 9; e.side = e.pos.clone().sub(F.pos).normalize(); } }
    e.cd -= dt;
    const ang = fwd(e.m.quaternion, _a).angleTo(_b.copy(tp).sub(e.pos));
    if (e.cd <= 0 && d < 2300 && ang < .13 && e.st === 0) {
      e.cd = e.rate * rnd(.75, 1.3);
      const dodge = T === 'P' ? clamp((Math.abs(F.wx) + Math.abs(F.wy)) * .3 + F.speed / 1100, 0, .24) : .1;
      const hit = rnd() < (e.acc - dodge) * (d < 1000 ? 1.3 : .95);
      const muzzle = e.pos.clone().addScaledVector(fwd(e.m.quaternion), e.r);
      const to = tp.clone().add(hit ? new V3() : rv(rnd(25, 60)));
      if (T === 'P') { to.y -= hit ? 4 : 0; }
      beam(muzzle, T === 'P' && !hit ? to.clone().sub(muzzle).multiplyScalar(1.4).add(muzzle) : to, e.role === 'police' ? 0x8fe0ff : e.role === 'alien' || e.role === 'mote' ? 0x7affc8 : 0xff5540, 1.3, .13);
      Snd.enemy();
      if (hit) T === 'P' ? hurtMe(e.dmg * rnd(.8, 1.2), e.pos) : hurtEnt(T, e.dmg * 1.6, false);
      if (T === 'P' && e.role !== 'police' && e.tier > 2 && !e.shotM && rnd() < .12) { e.shotM = true; spawnMissile(muzzle, e.m.quaternion, 'P', false); say(G.eq.ecm ? 'Missile inbound. Jam it.' : 'Missile inbound. Shoot it or turn hard.', 1); Snd.alarm(); }
      if (e.role === 'alien' && (e.motes = e.motes || 0) < 4 && rnd() < .4) { e.motes++; spawnShip('mote', e.pos.clone().add(rv(50))); }
    }
    if (e.brave === 2 && d > 2300 && T === 'P') { say(`${e.name} has fled.`); return drop(e); }
    if (d > 11000 && T === 'P') return drop(e);
  }
  e.v += clamp(want - e.v, -90 * dt, 70 * dt);
  e.pos.addScaledVector(fwd(e.m.quaternion, _a), e.v * dt);
  if (T && e.role !== 'police') { // jink
    e.ph = (e.ph ?? rnd(6)) + dt * (1.1 + e.tier * .12); const j = (24 + e.tier * 8) * dt;
    e.pos.addScaledVector(_a.set(1, 0, 0).applyQuaternion(e.m.quaternion), Math.sin(e.ph) * j).addScaledVector(_a.set(0, 1, 0).applyQuaternion(e.m.quaternion), Math.sin(e.ph * 1.7 + 1) * j);
   
  }
  // stay out of the station and out of each other's cockpit
  if (!F.hidden && e.pos.length() < 480) e.pos.setLength(480);
  const dp = e.pos.distanceTo(F.pos), min = e.r + 12;
  if (dp < min && mode === 'space') { hurtMe(14, e.pos); hurtEnt(e, 25, true); e.pos.sub(F.pos).setLength(min + 25).add(F.pos); e.st = 1; e.stT = 2; }
  e.m.glows.forEach(g => g.scale.setScalar(g.base * (.8 + e.v / 200 + Math.random() * .25)));
}
function stepEnts(dt) {
  for (const e of F.ents) {
    if (e.dead) continue;
    if (e.k === 'ship') think(e, dt);
    else if (e.k === 'mis') {
      e.life -= dt; e.v = Math.min(430, e.v + 200 * dt); e.turn = e.own ? 2.4 : 1.25;
      const tp = e.tgt === 'P' ? F.pos : e.tgt && !e.tgt.dead ? e.tgt.pos : null;
      if (tp) steer(e, tp, dt);
      e.pos.addScaledVector(fwd(e.m.quaternion, _a), e.v * dt);
      puff(e.pos, rv(4), .5, 5, e.own ? '#ffb08a' : '#ff5540');
      if (tp && e.pos.distanceTo(tp) < (e.tgt === 'P' ? 20 : e.tgt.r + 14)) { boom(e.pos, 14); const t = e.tgt; drop(e); t === 'P' ? hurtMe(52, e.pos) : hurtEnt(t, 140, e.own); }
      else if (e.life < 0) { boom(e.pos, 5); drop(e); }
    } else {
      e.pos.addScaledVector(e.vel, dt); e.m.rotation.x += e.spin.x * dt; e.m.rotation.y += e.spin.y * dt;
      const d = e.pos.distanceTo(F.pos);
      if (d > 11000 || (e.life && (e.life -= dt) < 0)) { drop(e); continue; }
      if (e.k === 'can' && G.eq.scoop && mode === 'space') {
        if (d < 420) { e.vel.lerp(_a.copy(F.pos).addScaledVector(fwd(F.q, _b), 20).sub(e.pos).normalize().multiplyScalar(110 + F.speed), dt * 5); }
        if (d < 36) {
          const room = holdMax() - holdUsed();
          if (room >= 1) { const n = Math.min(room, e.t); G.hold[e.gi] += n; record('scooped', n); if (e.gi === 14) record('relics', n); say(`Scooped ${n} t of ${e.name.toLowerCase()}.`); Snd.scoop(); drop(e); }
          else { if (!e.full) say('Hold full.'); e.full = 1; e.vel.copy(rv(60)); }
        }
      } else if (e.k === 'rock' && d < e.R + 10 && mode === 'space') { hurtMe(10 + F.speed * .08, e.pos); F.pos.sub(e.pos).setLength(e.R + 22).add(e.pos); F.speed *= .3; }
    }
    if (e.lit) { e.lit = Math.max(0, e.lit - dt); }
  }
  F.ents = F.ents.filter(e => !e.dead);
}

/* ---------- the player's ship ---------- */
const hostileNear = () => F.ents.some(e => e.hostile && !e.dead && e.k !== 'can' && e.pos.distanceTo(F.pos) < 6500);
function massLock() {
  if (F.hidden) return 'No star to steer by here';
  if (F.pos.length() < 4300) return 'Too close to the station';
  if (F.ents.some(e => e.hostile && e.k === 'ship' && e.pos.distanceTo(F.pos) < 6000)) return 'Hostile ship too close';
  if (F.ents.some(e => (e.k === 'ship' && e.pos.distanceTo(F.pos) < 1300) || (e.k === 'rock' && e.pos.distanceTo(F.pos) < 1100))) return 'Traffic too close';
  if (F.pos.distanceTo(PC) - PR < 2200) return 'Too close to the planet';
  return null;
}
function tgtPos() { return F.tgt === 'station' ? (F.hidden ? null : _dockP) : F.tgt === 'sun' ? F.sunPos : F.tgt && !F.tgt.dead ? F.tgt.pos : null; }
const _dockP = new V3(0, 0, 600);
function shoot(dt) {
  F.cd -= dt;
  const L = LASERS[G.eq.laser];
  if (!F.fire || F.over || F.cd > 0 || F.auto) return;
  F.cd = L.rate; F.heat += L.heat; if (F.heat >= 100) { F.heat = 100; F.over = true; say('Laser overheated.', 1); Snd.no(); }
  Snd.laser(G.eq.laser); record('shots');
  const f = fwd(F.q), as = G.opt.easy ? .026 : .011; let hit = null, hd = 2300;
  for (const e of F.ents) {
    if (e.dead || (e.k === 'mis' && e.own)) continue;
    const v = _a.copy(e.pos).sub(F.pos), d = v.length();
    if (d < hd && f.angleTo(v) < Math.atan(e.r * 1.1 / d) + as && !(e.k === 'can' && G.eq.scoop && F.tgt !== e)) { hit = e; hd = d; }
  }
  const end = hit ? hit.pos.clone().add(rv(hit.r * .25)) : F.pos.clone().addScaledVector(f, 3300);
  for (const s of [-1, 1]) beam(new V3(s * 7, -6, -8).applyQuaternion(F.q).add(F.pos), end, L.col, .32, L.rate < .1 ? .08 : .11);
  if (hit) { record('hits'); Snd.hit(); for (let i = 0; i < 4; i++) puff(end, rv(rnd(10, 50)), rnd(.15, .4), rnd(3, 7), i % 2 ? '#fff0cc' : '#ff9a60'); hurtEnt(hit, L.dmg * clamp(1.25 - hd / 3000, .5, 1), true); F.hitT = .1; }
}
function bump(d) {
  hurtMe(9 + d * .12, null); F.speed = 0; F.thr = 0; setThr(); Snd.hull(); say('Hull scraped. Back off and line up again.', 1);
}
function stationCollide() {
  if (F.hidden || F.pos.length() > 700 || (F.auto && F.auto.ph === 0)) return;
  const l = _a.copy(F.pos).applyAxisAngle(_b.set(0, 0, 1), -F.srot), ax = Math.abs(l.x), ay = Math.abs(l.y), { w, h, z0, z1 } = SLOT;
  if (l.z > z0 && l.z < z1 + 8 && ax < w + 24 && ay < h + 24) {
    if (ax < w - 5 && ay < h - 3) {
      const r = _b.set(1, 0, 0).applyQuaternion(F.q).applyAxisAngle(_c.set(0, 0, 1), -F.srot), f = fwd(F.q, _c);
      if (F.t < 6 && f.z > 0) return; // leaving
      if (Math.abs(r.y) > .5 || f.z > -.7) { bump(F.speed); F.pos.addScaledVector(_c.set(0, 0, 1), 90); }
      else if (l.z < z0 + 50) docked(!F.auto);
      return;
    }
    bump(F.speed); F.pos.z += 90; return;
  }
  const rr = Math.hypot(l.x, l.y);
  if (rr < 176 && l.z > -335 && l.z < 190) { bump(F.speed); l.z > 150 ? F.pos.z += 70 : F.pos.setLength(F.pos.length() + 80); }
  else if (Math.abs(l.z + 20) < 38 && rr > 292 && rr < 368) { bump(F.speed); F.pos.addScaledVector(_c.copy(F.pos).normalize(), 90); }
}
function autopilot(dt) {
  const A = F.auto, p = F.pos;
  if (A.ph === 0) {
    const wp = p.z < 500 && Math.hypot(p.x, p.y) < 700 ? _a.set(p.x || 1, p.y, 0).setLength(1000).setZ(p.z) : p.z < 500 ? _a.set(p.x, p.y, 1100) : _a.set(0, 0, 1250);
    lookQ(p, wp, _b.set(0, 1, 0).applyQuaternion(F.q), _q); F.q.rotateTowards(_q, 1.5 * dt);
    const d = p.distanceTo(wp), sp = clamp(d * .9, 60, 620); F.speed += clamp(sp - F.speed, -900 * dt, 420 * dt);
    p.addScaledVector(_c.copy(wp).sub(p).normalize(), Math.min(d, F.speed * dt));
    if (d < 30 && p.z > 1200) A.ph = 1;
  } else {
    const right = _a.set(Math.cos(F.srot), Math.sin(F.srot), 0), up = _b.set(0, 0, 1).cross(right);
    lookQ(p, _c.set(0, 0, 0), up, _q); F.q.rotateTowards(_q, 1.3 * dt);
    const off = F.q.angleTo(_q);
    F.speed = off > .2 ? 20 : clamp((p.z - 150) * .55, 70, 330);
    p.x *= Math.exp(-3 * dt); p.y *= Math.exp(-3 * dt); p.z -= F.speed * dt;
  }
}
function stepShip(dt) {
  record('secs', dt);
  const S = ship();
  if (F.auto) autopilot(dt);
  else {
    let ix = F.sx, iy = F.sy, iz = 0;
    if (G.opt.invert) iy = -iy;
    const easy = G.opt.easy, tp = tgtPos();
    // help the nose along: to the waypoint while cruising, to the target while fighting
    if (easy && tp) {
      const v = _a.copy(tp).sub(F.pos).applyQuaternion(_q.copy(F.q).invert()), d = v.length();
      const ey = Math.atan2(v.x, -v.z), ex = Math.atan2(v.y, Math.hypot(v.x, v.z)), idle = Math.hypot(ix, iy) < .08;
      if (F.cruise && idle) { ix = clamp(ey * 2.2, -.9, .9); iy = clamp(ex * 2.2, -.9, .9); }
      else if (F.tgt.hostile && Math.abs(ey) < .26 && Math.abs(ex) < .26 && d < 3300) { ix += clamp(ey * 3, -.42, .42); iy += clamp(ex * 3, -.42, .42); }
    }
    ix = clamp(ix, -1, 1); iy = clamp(iy, -1, 1);
    const k = 1 - Math.exp(-dt * 7), T = S.turn;
    let ty = ix * T * .95, tx = iy * T * .85;
    if (!easy) { iz = -ix * 1.9; ty = 0; }
    else if (!F.hidden && F.pos.length() < 1700 && F.pos.z > 200) { // match the slot's turn for the pilot
      const r = _a.set(Math.cos(F.srot), Math.sin(F.srot), 0).applyQuaternion(_q.copy(F.q).invert());
      let a = Math.atan2(r.y, r.x); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
      if (fwd(F.q, _b).z < -.6) iz = clamp(a * 3, -1.3, 1.3);
    }
    F.wx += (tx - F.wx) * k; F.wy += (ty - F.wy) * k; F.wz += (iz - F.wz) * k;
    F.q.multiply(_q.setFromEuler(new THREE.Euler(F.wx * dt, -F.wy * dt, F.wz * dt))).normalize();
    F.speed += clamp(F.thr * S.speed - F.speed, -S.speed * .8 * dt, S.speed * .55 * dt);
    if (F.cruise) { const m = massLock(); if (m) { F.cruise = false; if (!hostileNear()) say(F.pos.length() < 4400 ? 'Station ahead. Out of cruise.' : m + '. Out of cruise.'); } }
    F.cr += ((F.cruise ? 32 : 1) - F.cr) * (1 - Math.exp(-dt * (F.cruise ? 1.1 : 6)));
    let v = F.speed * F.cr + (F.cruise ? 60 * F.cr : 0);
    if (F.cr > 1.2) v = Math.min(v, Math.max(F.speed, (F.pos.length() - 4000) * .8 + 200), Math.max(F.speed, (F.pos.distanceTo(PC) - PR - 1500) * .7), Math.max(F.speed, (F.pos.distanceTo(F.sunPos) - SUNR * 1.95) * .6));
    F.v = v; F.pos.addScaledVector(fwd(F.q, _a), v * dt);
    if (!F.hidden) {
      const pd = F.pos.distanceTo(PC); if (pd < PR + 260) { F.pos.sub(PC).setLength(PR + 300).add(PC); hurtMe(20 * dt * 10, null); say('Terrain. Pull up.', 1); }
      const sd = F.pos.distanceTo(F.sunPos);
      if (sd < SUNR * 3) {
        if (G.eq.fuelc && G.fuel < S.range) { G.fuel = Math.min(S.range, G.fuel + dt * .55 * clamp(3 - sd / SUNR, .2, 1.6)); if (!F.skim) { F.skim = 1; say('Skimming fuel.'); } }
        if (sd < SUNR * 1.7) { hurtMe(dt * 26 * clamp(2.2 - sd / SUNR, .3, 1.2), null); }
      } else F.skim = 0;
    }
  }
  stationCollide();
  if (mode !== 'space') return;
  shoot(dt);
  F.heat = Math.max(0, F.heat - dt * (F.over ? 34 : F.fire ? 8 : 27) * (G.eq.cool ? 1.4 : 1)); if (F.over && F.heat < 25) F.over = false;
  F.shield = Math.min(maxShield(), F.shield + dt * (hostileNear() ? (1.4 + .006 * maxShield()) * (G.eq.boost ? 2 : 1) : .16 * maxShield())); F.ecm = Math.max(0, F.ecm - dt);
  if (G.eq.drone && G.hull < S.hull * .8 && !hostileNear()) G.hull = Math.min(S.hull * .8, G.hull + dt * .008 * S.hull);
  // things happen while you travel
  if (F.hidden) {
    F.voidT += dt;
    if (F.voidT > 1.5 && !F.sprung) { F.sprung = true; const n = clamp(1 + Math.floor(G.kills / 40), 1, 3); for (let i = 0; i < n; i++) F.tgt = spawnShip('alien', ahead(2600 + i * 200, .3)); Snd.alarm(); say('Something pulled you out of the jump.', 1); }
  } else if ((F.cr > 4 && F.pos.length() > 9000 || F.mark && F.t > 20) && !F.ents.some(e => e.hostile)) { F.encT -= dt; if (F.encT < 0) { F.encT = rnd(3.5, 7); encounter(); } }
  if (F.jump) {
    const n = Math.ceil(F.jump.t); F.jump.t -= dt;
    if (Math.ceil(F.jump.t) !== n && F.jump.t > 0) Snd.count();
    if (F.jump.t <= 0) return doJump();
  }
}

/* ---------- commands ---------- */
const CMD = {
  cruise() { if (F.auto) return; if (F.cruise) return F.cruise = false; const m = massLock(); if (m) { say(m + '.'); return Snd.no(); } if (F.thr < .5) { F.thr = 1; setThr(); } F.cruise = true; Snd.missile(); },
  target() {
    const L = [...F.ents].filter(e => e.k !== 'mis' || e.hostile).sort((a, b) => (b.hostile | 0) - (a.hostile | 0) || a.pos.distanceTo(F.pos) - b.pos.distanceTo(F.pos)).filter(e => e.pos.distanceTo(F.pos) < 7000);
    if (!F.hidden) { L.push('station'); if (G.eq.fuelc) L.push('sun'); }
    if (L.length) F.tgt = L[(L.indexOf(F.tgt) + 1) % L.length]; Snd.tick();
  },
  jump() {
    if (F.jump) { F.jump = null; return say('Jump cancelled.'); }
    if (F.auto) return;
    if (F.hidden) { if (F.voidT < 25) { say(`Drive recovering: ${Math.ceil(25 - F.voidT)} s.`); return Snd.no(); } F.jump = { t: 3.2, k: G.sys }; return; }
    const hop = nextHop();
    if (!hop) { openChart(); return say('Pick a destination first.'); }
    if (hop.err) { say(hop.err); return Snd.no(); }
    F.jump = { t: 4.2, k: hop.s.k }; say(`Jumping to ${hop.s.name}.`); Snd.count();
  },
  dock() {
    if (F.auto) { F.auto = null; F.thr = .3; setThr(); return say('Autodock off. You have control.'); }
    if (F.hidden) return;
    const d = F.pos.length(), lim = G.eq.dock ? 9000 : 5000;
    if (d > lim) { F.tgt = 'station'; say(`Autodock works within ${km(lim)}. Cruise to the station.`); return Snd.no(); }
    if (hostileNear()) { say('No autodock while under attack.'); return Snd.no(); }
    F.auto = { ph: 0 }; F.cr = 1; F.cruise = false; F.jump = null; F.tgt = 'station'; say(G.eq.dock ? 'Docking computer has the ship.' : 'A tug has you. Fee: 10 cr.'); Snd.ok();
  },
  missile() {
    if (F.auto) return; const e = F.tgt;
    if (F.missiles() <= 0) { say('No missiles left.'); return Snd.no(); }
    if (typeof e === 'string' || !e || e.k === 'can' || e.dead) { say('Target a ship first.'); return Snd.no(); }
    G.missiles--; record('missiles'); spawnMissile(new V3(0, -8, -14).applyQuaternion(F.q).add(F.pos), F.q, e, true);
  },
  ecm() { if (!G.eq.ecm || F.ecm > 0) return Snd.no(); F.ecm = 8; record('jams'); Snd.jam(); let n = 0; for (const e of F.ents) if (e.k === 'mis') { n++; boom(e.pos, 7); drop(e); } $('flash').style.transition = 'none'; $('flash').style.opacity = .25; setTimeout(() => { $('flash').style.transition = 'opacity .5s'; $('flash').style.opacity = 0; }, 30); }
};
F.missiles = () => G.missiles;

/* ---------- drawing ---------- */
function stepFx(dt) {
  const a = pGeo.attributes, p = a.position.array;
  for (let i = 0; i < PN; i++) { if (P.l[i] <= 0) { a.al.array[i] = 0; continue; } P.l[i] -= dt; a.al.array[i] = Math.max(0, P.l[i] / P.m[i]); for (let j = 0; j < 3; j++) p[i * 3 + j] += P.v[i * 3 + j] * dt; }
  a.position.needsUpdate = a.color.needsUpdate = a.sz.needsUpdate = a.al.needsUpdate = true;
  for (const b of beams) if (b.visible) { b.l -= dt; b.material.opacity = Math.max(0, b.l / b.L); if (b.l <= 0) b.visible = false; }
  for (let i = rings.length; i--;) { const g = rings[i]; g.t += dt; g.scale.setScalar(.1 + g.r * (1 - Math.exp(-g.t * 2.2))); g.material.opacity = Math.max(0, .8 - g.t * .75); if (g.t > 1.1) { fg.remove(g); g.geometry.dispose(); g.material.dispose(); rings.splice(i, 1); } }
}
function stepDust(dt) {
  const f = fwd(F.q, _a), d = dGeo.attributes.position, v = F.auto ? F.speed : F.v || F.speed, len = clamp(v * .028, .8, 260);
  dust.forEach((m, i) => {
    const w = (x, c) => c + (((x - c + DB / 2) % DB) + DB) % DB - DB / 2;
    m.set(w(m.x, F.pos.x), w(m.y, F.pos.y), w(m.z, F.pos.z));
    d.setXYZ(i * 2, m.x, m.y, m.z); d.setXYZ(i * 2 + 1, m.x - f.x * len, m.y - f.y * len, m.z - f.z * len);
  });
  d.needsUpdate = true; dustL.material.opacity = clamp(.28 + v / 900, .28, .62);
}
function camTo(pos, q, roll = 0) {
  cam.position.copy(pos); cam.quaternion.copy(q); if (roll) cam.quaternion.multiply(_q.setFromAxisAngle(_a.set(0, 0, 1), roll));
  if (F.shake > 0) { const s = F.shake * .016; cam.quaternion.multiply(_q.setFromEuler(new THREE.Euler(rnd(-s, s), rnd(-s, s), rnd(-s, s)))); }
  bgCam.position.copy(pos).multiplyScalar(BG); bgCam.quaternion.copy(cam.quaternion); stars.position.copy(bgCam.position);
  head.position.copy(pos); head.target.position.copy(pos).add(fwd(q, _a));
  cam.updateMatrixWorld(); bgCam.updateMatrixWorld();
}
function render() { R3.clear(); R3.render(bg, bgCam); R3.clearDepth(); R3.render(fg, cam); }
const pv = new V3();
function proj(v) {
  pv.copy(v).applyMatrix4(cam.matrixWorldInverse); const z = -pv.z, x0 = pv.x, y0 = pv.y; pv.applyMatrix4(cam.projectionMatrix);
  return { x: (pv.x * .5 + .5) * W, y: (.5 - pv.y * .5) * H, z, x0, y0 };
}
const MINT = '#8fe6d0', HOT = '#ff6f52', INK = '#efe9da', MARK = '#ffd84a';
const colOf = e => e === 'station' || e === 'sun' ? INK : e.contract ? MARK : e.hostile ? HOT : e.k === 'can' ? '#f2d49a' : e.k === 'rock' ? '#b8a88c' : e.role === 'police' ? '#8fd0ff' : MINT;
function text(s, x, y, a = 'left', c = INK, f = 13, w = 500) { hx.font = `${w} ${f}px Saira,system-ui,sans-serif`; hx.textAlign = a; hx.fillStyle = '#04100fb0'; hx.fillText(s, x + 1, y + 1); hx.fillStyle = c; hx.fillText(s, x, y); }
function bracket(x, y, s, c, w = 2) {
  hx.strokeStyle = c; hx.lineWidth = w; hx.beginPath(); const l = s * .42;
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { hx.moveTo(x + i * s, y + j * (s - l)); hx.lineTo(x + i * s, y + j * s); hx.lineTo(x + i * (s - l), y + j * s); } hx.stroke();
}
const INS = { b: 0, l: 0, r: 0, t: 0 };
/* The job to do in this system, most pressing first, or null. */
function jobLine() {
  if (F.hidden) return null; const L = G.haul.filter(c => c.to === G.sys); if (!L.length) return null;
  const say1 = c => {
    if (c.kind !== 'bounty') return [2, `Dock here: ${c.title}`];
    const who = c.title.replace('Stop ', '');
    if (F.ents.some(e => e.contract === c.id && !e.dead)) return [0, `Bounty: destroy ${who}`, MARK];
    return F.mark === c ? [1, `Bounty: ${who} is nearby`, MARK] : [3, `Bounty: jump away and back to find ${who}`];
  };
  const A = L.map(say1).sort((a, b) => a[0] - b[0]); return { t: A[0][1] + (A.length > 1 ? ` (+${A.length - 1} more)` : ''), c: A[0][2] || '#e8cf9a' };
}
function drawHud() {
  hx.setTransform(DPR, 0, 0, DPR, 0, 0); hx.clearRect(0, 0, W, H);
  if (mode !== 'space') return;
  const cx = W / 2, vh = H - CON - INS.b, cy = vh / 2 + 0;
  // being hit
  if (F.hurtT > 0) { const g = hx.createRadialGradient(cx, cy, Math.min(W, vh) * .3, cx, cy, Math.max(W, vh) * .7); g.addColorStop(0, `rgba(${F.hurtC || '255,80,50'},0)`); g.addColorStop(1, `rgba(${F.hurtC || '255,80,50'},${F.hurtT})`); hx.fillStyle = g; hx.fillRect(0, 0, W, vh); }
  // station and sun labels, target frame
  const T = F.tgt, tp = tgtPos();
  if (!F.auto) for (const e of F.ents) {
    if (e === T) continue; const p = proj(e.pos); if (p.z < 1 || p.x < 0 || p.x > W || p.y > vh) continue;
    hx.fillStyle = colOf(e); hx.globalAlpha = .8; const s = 3; hx.beginPath(); hx.moveTo(p.x, p.y - 12 - s); hx.lineTo(p.x + s, p.y - 12); hx.lineTo(p.x, p.y - 12 + s); hx.lineTo(p.x - s, p.y - 12); hx.fill(); hx.globalAlpha = 1; if (e.contract) text('Bounty target', p.x, p.y - 22, 'center', MARK, 13, 600);
  }
  if (tp && !(F.auto && F.auto.ph)) {
    const p = proj(T === 'station' && (F.pos.length() > 1500 || F.pos.z < 900) ? _b.set(0, 0, 0) : tp), d = T === 'station' ? F.pos.length() : tp.distanceTo(F.pos), c = colOf(T);
    const name = T === 'station' ? F.sys.name + ' station' : T === 'sun' ? 'Star' : (T.contract ? 'Bounty target: ' : '') + cap1(T.name), edge = T.contract ? 108 : 70, dl = km(d) + (F.cruise && F.v > 900 ? `, ${Math.max(1, Math.round(d / F.v))} s` : '');
    const on = p.z > 1 && p.x > 24 && p.x < W - 24 && p.y > 60 && p.y < vh - 20;
    if (on) {
      const s = clamp((T.r || 200) * H * .75 / Math.max(p.z, 1), 14, T === 'station' ? 30 : 90);
      bracket(p.x, p.y, s, c); text(name, p.x, p.y + s + 17, 'center', c, 14, 600); text(dl, p.x, p.y + s + 33, 'center', INK, 13);
      if (T.max) { hx.fillStyle = '#04100fb0'; hx.fillRect(p.x - 24, p.y - s - 11, 48, 5); hx.fillStyle = T.lit ? '#fff' : c; hx.fillRect(p.x - 24, p.y - s - 11, 48 * clamp(T.hp / T.max, 0, 1), 5); }
    } else {
      let a = Math.atan2(-p.y0, p.x0); const R = Math.min(W * .36, vh * .36), x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
      hx.save(); hx.translate(x, y); hx.rotate(a); hx.fillStyle = c; hx.beginPath(); hx.moveTo(15, 0); hx.lineTo(-5, 10); hx.lineTo(0, 0); hx.lineTo(-5, -10); hx.fill(); hx.restore();
      text(name, clamp(x, edge, W - edge), y + (Math.sin(a) > .3 ? -18 : 27), 'center', c, 14, 600); text(dl, clamp(x, edge, W - edge), y + (Math.sin(a) > .3 ? -34 : 43), 'center', INK, 13);
    }
  }
  // sight
  if (!F.auto) {
    const c = F.hitT > 0 ? '#fff' : F.over ? HOT : MINT, r = F.hitT > 0 ? 9 : 12; hx.strokeStyle = c; hx.lineWidth = 1.8; hx.beginPath();
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { hx.moveTo(cx + x * r, cy + y * r); hx.lineTo(cx + x * (r + 11), cy + y * (r + 11)); } hx.stroke(); hx.fillStyle = c; hx.fillRect(cx - 1, cy - 1, 2, 2);
    if (stick.on) { hx.strokeStyle = '#8fe6d066'; hx.lineWidth = 2; hx.beginPath(); hx.arc(stick.x, stick.y, 52, 0, 7); hx.stroke(); hx.fillStyle = '#8fe6d0a0'; hx.beginPath(); hx.arc(stick.x + F.sx * 52, stick.y - F.sy * 52, 17, 0, 7); hx.fill(); }
  }
  if (F.jump) { text(Math.ceil(F.jump.t) + '', cx, cy - 46, 'center', INK, 54, 600); }
  if (F.hidden) text('Between stars', 18 + INS.l, 32 + INS.t, 'left', MINT, 17, 600); else { text(F.sys.name, 18 + INS.l, 32 + INS.t, 'left', INK, 19, 600); text(GOV[F.sys.gov].n + (G.wanted ? ', you are wanted' : ''), 18 + INS.l, 51 + INS.t, 'left', G.wanted ? HOT : '#b8ccc4', 14); }
  const job = jobLine(); if (job) { const room = W - 36 - INS.l - INS.r; hx.font = '600 13px Saira,system-ui,sans-serif'; text(job.t, 18 + INS.l, 70 + INS.t, 'left', job.c, Math.max(9, Math.min(13, 13 * room / hx.measureText(job.t).width)), 600); }
  const hop = !F.hidden && nextHop(); if (hop && hop.s) { text('Next: ' + hop.s.name, W - 72 - INS.r, 32 + INS.t, 'right', MINT, 14, 600); }

  /* console */
  const top = H - CON - INS.b; const g = hx.createLinearGradient(0, top, 0, H); g.addColorStop(0, '#12302e'); g.addColorStop(1, '#0a1c1b'); hx.fillStyle = g;
  hx.beginPath(); hx.moveTo(0, top + 16); hx.quadraticCurveTo(cx, top - 14, W, top + 16); hx.lineTo(W, H); hx.lineTo(0, H); hx.fill(); hx.strokeStyle = '#8fe6d060'; hx.lineWidth = 1.5; hx.beginPath(); hx.moveTo(0, top + 16); hx.quadraticCurveTo(cx, top - 14, W, top + 16); hx.stroke();
  const inW = W - INS.l - INS.r, rx = Math.min(inW * .285, 190, (CON - 34) * 1.05), ry = Math.min(rx * .5, CON / 2 - 26), sy = top + CON / 2 + 5, RG = 6000;
  hx.fillStyle = '#04100f'; hx.beginPath(); hx.ellipse(cx, sy, rx, ry, 0, 0, 7); hx.fill(); hx.strokeStyle = MINT; hx.lineWidth = 1.6; hx.stroke();
  hx.strokeStyle = '#8fe6d038'; hx.lineWidth = 1; hx.beginPath(); hx.ellipse(cx, sy, rx * .5, ry * .5, 0, 0, 7); hx.moveTo(cx - rx, sy); hx.lineTo(cx + rx, sy); hx.moveTo(cx, sy - ry); hx.lineTo(cx, sy + ry); hx.moveTo(cx, sy); hx.lineTo(cx - rx * .42, sy - ry * .9); hx.moveTo(cx, sy); hx.lineTo(cx + rx * .42, sy - ry * .9); hx.stroke();
  const iq = _q.copy(F.q).invert();
  const blip = (pos, c, big) => { const v = _a.copy(pos).sub(F.pos).applyQuaternion(iq).multiplyScalar(1 / RG); if (v.length() > 1) return; const x = cx + v.x * rx, y = sy + v.z * ry, h = v.y * ry * 1.15; hx.strokeStyle = c; hx.lineWidth = 2; hx.globalAlpha = .7; hx.beginPath(); hx.moveTo(x, y); hx.lineTo(x, y - h); hx.stroke(); hx.globalAlpha = 1; hx.fillStyle = c; hx.fillRect(x - big, y - h - big * .7, big * 2, big * 1.4); };
  if (!F.hidden) blip(_b.set(0, 0, 0), INK, 4);
  for (const e of F.ents) blip(e.pos, e === T ? '#fff' : colOf(e), e.k === 'ship' ? 3.4 : 2.2);
  const L = 14 + INS.l, bw = cx - rx - L - 12, Rr = W - 14 - INS.r, RL = cx + rx + 12, n = 3, gap = (CON - 34) / n, S = ship();
  const bar = (i, right, label, v, c, val) => { const y = top + 34 + i * gap, x = right ? RL : L, w = right ? Rr - RL : bw; text(label, x, y, 'left', '#c2d4cc', 13); if (val) text(val, x + w, y, 'right', INK, 13, 600); hx.fillStyle = '#04100f'; hx.fillRect(x, y + 6, w, 8); hx.fillStyle = c; hx.fillRect(x, y + 6, w * clamp(v, 0, 1), 8); };
  bar(0, 0, 'Shield', F.shield / maxShield(), F.shield < maxShield() * .25 ? HOT : MINT);
  bar(1, 0, 'Hull', G.hull / S.hull, G.hull < S.hull * .35 ? HOT : INK);
  bar(2, 0, 'Heat', F.heat / 100, F.over ? HOT : '#f2b48a');
  bar(0, 1, F.cr > 2 ? 'Cruise' : 'Speed', F.cr > 2 ? F.cr / 32 : F.speed / S.speed, F.cr > 2 ? '#fff' : MINT);
  bar(1, 1, 'Fuel', G.fuel / S.range, G.fuel < 2 ? HOT : '#e8cf9a', '');
  { const y = top + 34 + 2 * gap; text('Missiles', RL, y, 'left', '#c2d4cc', 13); const k = Math.max(S.miss, 1), w = (Rr - RL) / k; for (let i = 0; i < S.miss; i++) { hx.fillStyle = i < G.missiles ? HOT : '#04100f'; hx.fillRect(RL + i * w, y + 6, w - Math.min(3, w * .35), 8); } }
}
const cap1 = s => s[0].toUpperCase() + s.slice(1);
