'use strict';
/* Farhaul: the galaxy. Everything here is worked out from a system's grid square,
   so the map never ends and never needs storing. */

const CELL = 4.2; // light years per grid square

function hash(a, b, c) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 974634777) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519 | 0);
  return (h ^ (h >>> 15)) >>> 0;
}
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/* Other pilots' effect on a price. Always 1 unless net.js says otherwise. */
let shared = (key, gi) => 1;
const pick = (r, a) => a[Math.floor(r() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* econ 0 = most industrial, 7 = most agricultural */
const ECON = ['Heavy industry', 'Shipyards', 'Refineries', 'Mixed trade', 'Mining colony', 'Frontier settlement', 'Farmland', 'Garden world'];
const ECOL = ['#ff7a5c', '#f79a72', '#eebb93', '#e9e0c4', '#c3d9c4', '#a3d8c6', '#7fd0b4', '#5fc79c'];
const GOV = [
  { n: 'No law', d: .85 }, { n: 'Clan rule', d: .68 }, { n: 'Feuding barons', d: .52 }, { n: 'Free port', d: .38 },
  { n: 'Workers’ union', d: .24 }, { n: 'Republic', d: .14 }, { n: 'Concord member', d: .07 }
];
const DANGER = d => d > .6 ? 'High' : d > .3 ? 'Some' : d > .1 ? 'Low' : 'Very low';

/* g: above 0 is cheap on farms, below 0 is cheap in industry */
const GOODS = [
  { n: 'Grain', b: 8, g: .46, q: 44 },
  { n: 'Textiles', b: 12, g: .36, q: 34 },
  { n: 'Timber', b: 17, g: .4, q: 30 },
  { n: 'Ore', b: 14, g: .24, q: 36 },
  { n: 'Alloys', b: 22, g: -.3, q: 30 },
  { n: 'Machinery', b: 31, g: -.42, q: 26 },
  { n: 'Spirits', b: 42, g: .32, q: 20 },
  { n: 'Medicines', b: 52, g: -.4, q: 18, tl: 4 },
  { n: 'Electronics', b: 74, g: -.44, q: 18, tl: 5 },
  { n: 'Silks', b: 88, g: .42, q: 14 },
  { n: 'Robotics', b: 118, g: -.42, q: 12, tl: 7 },
  { n: 'Gemstones', b: 165, g: .16, q: 6 },
  { n: 'Arms', b: 92, g: -.45, q: 14, bad: 1 },
  { n: 'Dreamdust', b: 104, g: .4, q: 12, bad: 1 },
  { n: 'Hush relics', b: 420, g: 0, q: 0 }
];

/* In price order. tl: the tech level a station needs to sell it. big: how far the hangar camera stands back. */
const SHIPS = {
  wren:      { n: 'Wren', cost: 6000, tl: 1, hold: 20, speed: 165, shield: 70, hull: 90, range: 7, turn: 1.15, miss: 3, blurb: 'A stubby courier with folding wings. Honest, cheap to run, and yours.' },
  finch:     { n: 'Finch', cost: 12000, tl: 2, hold: 26, speed: 195, shield: 80, hull: 95, range: 8, turn: 1.35, miss: 2, blurb: 'What a Wren wants to be when it grows up. Quicker, roomier and a little vain.' },
  magpie:    { n: 'Magpie', cost: 18500, tl: 3, hold: 42, speed: 150, shield: 95, hull: 140, range: 7, turn: 1, miss: 3, blurb: 'A salvage boat with a wide mouth. Nobody asks where the cargo came from.' },
  kestrel:   { n: 'Kestrel', cost: 26000, tl: 4, hold: 16, speed: 240, shield: 130, hull: 120, range: 7, turn: 1.6, miss: 4, blurb: 'A light interceptor. Very little room for cargo, very little reason to run.' },
  swift:     { n: 'Swift', cost: 34000, tl: 5, hold: 12, speed: 310, shield: 95, hull: 85, range: 8.5, turn: 1.85, miss: 2, blurb: 'A racing hull with a licence plate. Nothing catches it. Nothing had better hit it, either.' },
  drover:    { n: 'Drover', cost: 42000, tl: 3, hold: 85, speed: 135, shield: 120, hull: 180, range: 7.5, turn: .85, miss: 3, blurb: 'A plain box hauler. Four times the hold and the handling of a barn.' },
  harrier:   { n: 'Harrier', cost: 64000, tl: 6, hold: 28, speed: 225, shield: 195, hull: 210, range: 7.5, turn: 1.45, miss: 6, blurb: 'A bounty hunter’s gunship. Pays for itself, if you do your part.' },
  heron:     { n: 'Heron', cost: 88000, tl: 6, hold: 50, speed: 190, shield: 160, hull: 160, range: 11, turn: 1.15, miss: 4, blurb: 'Long legs. Built for pilots who want to see what is out past the charts.' },
  petrel:    { n: 'Petrel', cost: 125000, tl: 7, hold: 36, speed: 215, shield: 185, hull: 175, range: 14, turn: 1.2, miss: 4, blurb: 'Carries the biggest jump drive in its class, and a kettle. Made for going first.' },
  pelican:   { n: 'Pelican', cost: 150000, tl: 5, hold: 145, speed: 150, shield: 190, hull: 250, range: 8, turn: .8, miss: 4, big: 1.3, blurb: 'A deep-bellied freighter. Flies like a full bath, earns like a small bank.' },
  albatross: { n: 'Albatross', cost: 190000, tl: 6, hold: 190, speed: 140, shield: 220, hull: 320, range: 9, turn: .75, miss: 6, big: 1.42, blurb: 'A wide-winged bulk freighter. Pirates can see it from two systems away.' },
  osprey:    { n: 'Osprey', cost: 235000, tl: 8, hold: 110, speed: 200, shield: 265, hull: 290, range: 9.5, turn: 1.1, miss: 8, big: 1.15, blurb: 'An armed merchant. For cargo worth stealing and captains who object.' },
  shrike:    { n: 'Shrike', cost: 285000, tl: 8, hold: 60, speed: 265, shield: 300, hull: 280, range: 8.5, turn: 1.55, miss: 8, blurb: 'A warship with a cargo bay as an afterthought. The last ship most pilots buy.' },
  condor:    { n: 'Condor', cost: 460000, tl: 9, hold: 300, speed: 145, shield: 330, hull: 480, range: 9, turn: .7, miss: 8, big: 1.75, blurb: 'The largest hull that still fits through a docking slot. Harbourmasters look away.' },
  phoenix:   { n: 'Phoenix', cost: 720000, tl: 11, hold: 90, speed: 290, shield: 420, hull: 390, range: 12, turn: 1.6, miss: 12, big: 1.2, blurb: 'Only a few yards can build one. Does everything, and looks pleased about it.' }
};
/* A ship's figures with the pilot's equipment aboard. */
const fitted = (S, eq) => ({ ...S, range: +(S.range * (eq.tank ? 1.2 : 1)).toFixed(1), speed: Math.round(S.speed * (eq.engine ? 1.12 : 1)), turn: +(S.turn * (eq.thrust ? 1.15 : 1)).toFixed(2), hull: Math.round(S.hull * (eq.plate ? 1.35 : 1)), miss: S.miss + (eq.rack ? 3 : 0) });
const LASERS = [
  { n: 'Pulse laser', dmg: 9, rate: .2, heat: 5, col: 0xff7a5c, cost: 0 },
  { n: 'Twin pulse', dmg: 15, rate: .19, heat: 6, col: 0xffa07a, cost: 2400 },
  { n: 'Beam laser', dmg: 10, rate: .07, heat: 2.5, col: 0x9af0dc, cost: 9500 },
  { n: 'Lance', dmg: 19, rate: .07, heat: 3.1, col: 0xf4f0ff, cost: 38000 }
];
const EQUIP = [
  { id: 'scoop', n: 'Cargo scoop', cost: 300, tl: 1, t: 'Picks up drifting canisters. Fly close and they come to you.' },
  { id: 'hold', n: 'Hold extension', cost: 700, tl: 1, t: 'Adds a quarter more cargo space to any ship you fly.' },
  { id: 'prospect', n: 'Prospecting head', cost: 900, tl: 2, t: 'Asteroids you break up give more ore, and sometimes gemstones.' },
  { id: 'fuelc', n: 'Sun skimmer', cost: 1400, tl: 3, t: 'Fly close to a star to refill your tank for nothing. Mind the heat.' },
  { id: 'dock', n: 'Docking computer', cost: 1800, tl: 3, t: 'Autodock with no tug fee, from anywhere near the station.' },
  { id: 'pod', n: 'Escape pod', cost: 2200, tl: 4, t: 'If the ship is lost you keep your money, rank and equipment. The cargo goes.' },
  { id: 'rack', n: 'Missile rack', cost: 2400, tl: 4, t: 'Room for three more missiles. Fill it at the service bay.' },
  { id: 'ecm', n: 'Missile jammer', cost: 2600, tl: 4, t: 'One tap destroys every missile nearby. Recharges in eight seconds.' },
  { id: 'cool', n: 'Heat sink', cost: 3200, tl: 4, t: 'Lasers cool 40% faster, so you can hold the trigger longer.' },
  { id: 'plate', n: 'Armour plating', cost: 3600, tl: 3, t: 'A third more hull, for when the shields are gone.' },
  { id: 'racks', n: 'Cargo racks', cost: 4800, tl: 4, t: 'Another quarter more cargo space, on top of a hold extension.' },
  { id: 'tank', n: 'Long-range tank', cost: 5200, tl: 5, t: 'Jump a fifth further. New routes, and fewer stops.' },
  { id: 'thrust', n: 'Vector thrusters', cost: 5400, tl: 5, t: 'Turns 15% faster. Helps most in the big ships.' },
  { id: 'engine', n: 'Tuned engines', cost: 6800, tl: 5, t: '12% more speed, in a fight or running from one.' },
  { id: 'boost', n: 'Shield charger', cost: 8500, tl: 6, t: 'Shields recover twice as fast while you are under fire.' },
  { id: 'drone', n: 'Repair drones', cost: 12000, tl: 7, t: 'Mend the hull up to 80% between fights, as you fly.' }
];
const SHIELDS = [{ n: 'Standard shields', m: 1, cost: 0 }, { n: 'Hardened shields', m: 1.5, cost: 3200, tl: 4 }, { n: 'Layered shields', m: 2.1, cost: 14000, tl: 7 }, { n: 'Bastion shields', m: 3, cost: 52000, tl: 9 }];
/* The flight record: running totals in G.tally, sent with each report for the statistics page. Names are listed in server/src/statistics.js. */
const record = (k, n = 1) => { if (G && G.tally && n > 0) G.tally[k] = (G.tally[k] || 0) + n; };
const recordBest = (k, n) => { if (G && G.tally && n > (G.tally[k] || 0)) G.tally[k] = n; };

const RANKS = [[0, 'Rookie'], [4, 'Drifter'], [14, 'Gunner'], [36, 'Hunter'], [90, 'Veteran'], [200, 'Ace'], [450, 'Legend of the Reach']];
const rankOf = k => RANKS.reduce((a, r, i) => k >= r[0] ? i : a, 0);

const N1 = 'Ar Be Cor Da El Fen Gal Hes Ith Jor Kel Lo Mar Nev Or Pel Qua Ras Sel Tor Ul Ves Wyn Xan Yar Zel Bri Cae Dro Esh Hal Mo Ny Os Rhe Sha Tav Vor'.split(' ');
const N2 = ['a', 'e', 'i', 'o', 'u', 'an', 'ir', 'ol', 'en', 'ai', 'or', '', ''];
const N3 = 'dra thos lin mar nis ra ven sk tha rune dis bos lia ton reth via gar mis dell phi rox sa wen que'.split(' ');

const PLANETS = [
  { n: 'ocean', a: '#0d3a52', b: '#2f7a6c', c: '#d8cfa4', atm: '#8fd0e8', cl: .8 },
  { n: 'desert', a: '#7a3b22', b: '#c9824a', c: '#f0d6a0', atm: '#f2b98a', cl: .15 },
  { n: 'ice', a: '#5f8a9c', b: '#bcd8dc', c: '#f6faf6', atm: '#cfeef4', cl: .4 },
  { n: 'gas', a: '#8c5a48', b: '#dcb48c', c: '#f4e6cc', atm: '#f0c8a4', cl: 0, gas: 1 },
  { n: 'gas', a: '#2c5a60', b: '#7fb8ac', c: '#e4efdc', atm: '#a8e4d8', cl: 0, gas: 1 },
  { n: 'forest', a: '#123c48', b: '#3f6b38', c: '#a89a5c', atm: '#a4dcc0', cl: .65 },
  { n: 'ash', a: '#241c1e', b: '#5a4440', c: '#ff6a3a', atm: '#d0705a', cl: .25 }
];
/* sky: base, two cloud colours */
const SKIES = [
  ['#04100f', '#0f5a58', '#c4553c'], ['#0b0a10', '#7a2c3c', '#e09468'], ['#050d14', '#1e5478', '#7cc4b4'],
  ['#0e0b08', '#8a5a2a', '#3c7a70'], ['#0a0c0e', '#4a5a64', '#c8b896'], ['#0c0810', '#6a2f55', '#4a9a9c'], ['#070e09', '#3a6a3c', '#d8c070']
];
const SUNS = ['#ffe9c8', '#ffd09a', '#ffb08a', '#e8f2ff', '#cfe4ff', '#fff6e4'];

const FOLK = ['patient beekeepers', 'retired smugglers', 'argumentative poets', 'cheerful undertakers', 'competitive gardeners', 'very tall accountants', 'amateur astronomers', 'nocturnal bakers', 'unlicensed plumbers', 'devout chess players', 'feral librarians', 'opera-loving miners', 'polite mercenaries', 'lapsed monks'];
const FAME = ['its three-day sunsets', 'singing glaciers', 'edible moss', 'an unbeaten zero-gravity rowing team', 'soup', 'tax law of great beauty', 'the longest fence in the Reach', 'carnivorous orchards', 'storms you can set a clock by', 'a museum of lost luggage', 'wind organs', 'its suspiciously cheap hotels', 'tree-dwelling goats', 'pickled lightning', 'a volcano nobody will discuss', 'its blue cheese and bluer moons'];
const WOE = ['plagued by a slow civil war', 'troubled by frequent earthquakes', 'recovering from a disastrous festival', 'short of spare parts', 'owned, on paper, by a horse', 'waiting for a ship that left ninety years ago', 'home to no birds, which no one can explain', 'best visited in winter', 'loudly proud of its ring road', 'cut off for half of every year'];

const sysCache = new Map();
function sysAt(cx, cy) {
  const k = cx + ',' + cy;
  if (sysCache.has(k)) return sysCache.get(k);
  const r = rng(hash(cx, cy, 77));
  let s = null;
  if (r() < .8 || (cx === 0 && cy === 0)) {
    const x = (cx + .14 + r() * .72) * CELL, y = (cy + .14 + r() * .72) * CELL;
    let name = pick(r, N1) + pick(r, N2) + pick(r, N3);
    if (r() < .1) name += ' ' + pick(r, ['Prime', 'Minor', 'Deep', 'Gate', 'Rest']);
    let econ = Math.floor(r() * 8), gov = Math.min(6, Math.floor(r() * 7.4));
    const far = Math.hypot(cx, cy);
    if (far < 2.5) gov = Math.max(gov, 4);
    if (!cx && !cy) { econ = 6; gov = 6; name = 'Halden'; }
    const tech = clamp(Math.round((7 - econ) * .9 + gov * .55 + r() * 4), 1, 12);
    const pt = econ > 5 ? pick(r, [0, 5, 5, 0]) : econ === 4 ? pick(r, [1, 2, 6]) : Math.floor(r() * PLANETS.length);
    s = {
      k, cx, cy, x, y, name, econ, gov, tech, pt, seed: hash(cx, cy, 5),
      pop: (.3 + r() * r() * 9 + (7 - econ) * .3).toFixed(1),
      sky: Math.floor(r() * SKIES.length), sun: pick(r, SUNS), ring: r() < .3,
      danger: far < 1.6 ? Math.min(.05, GOV[gov].d) : GOV[gov].d,
      text: r() < .5
        ? `${name} is known for ${pick(r, FAME)} and its ${pick(r, FOLK)}.`
        : `A world of ${pick(r, FOLK)}, ${pick(r, WOE)}.`
    };
  }
  sysCache.set(k, s);
  return s;
}
const sysK = k => { const p = k.split(','); return sysAt(+p[0], +p[1]); };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function near(s, R) {
  const n = Math.ceil(R / CELL) + 1, out = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const o = sysAt(s.cx + i, s.cy + j);
    if (o && o !== s && dist(s, o) <= R) out.push(o);
  }
  return out;
}

/* Shortest chain of jumps, or null if there is no way with this range. */
function route(a, b, R) {
  if (a === b) return [a];
  const open = [{ s: a, f: dist(a, b), g: 0 }], from = new Map([[a.k, null]]), best = new Map([[a.k, 0]]);
  let n = 0;
  while (open.length && n++ < 2500) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const c = open.splice(bi, 1)[0];
    if (c.s === b) {
      const p = [b]; let k = b.k;
      while (from.get(k)) { k = from.get(k); p.unshift(sysK(k)); }
      return p;
    }
    for (const o of near(c.s, R)) {
      const g = c.g + dist(c.s, o) + 1.2;
      if (g < (best.get(o.k) ?? 1e9)) { best.set(o.k, g); from.set(o.k, c.s.k); open.push({ s: o, g, f: g + dist(o, b) }); }
    }
  }
  return null;
}

const EVENTS = [
  { g: 0, m: 1.9, t: 'Failed harvest. Grain is fetching silly money.' },
  { g: 7, m: 1.8, t: 'An outbreak of spotted fever. Medicines wanted.' },
  { g: 5, m: 1.7, t: 'A new orbital yard is going up. Machinery wanted.' },
  { g: 6, m: 1.7, t: 'Festival season. The bars are running dry of spirits.' },
  { g: 8, m: 1.6, t: 'The planetary network burned out. Electronics wanted.' },
  { g: 4, m: .55, t: 'Smelters are overproducing. Alloys are going cheap.' },
  { g: 9, m: .6, t: 'A silk mill has gone bust and is clearing its stock.' },
  { g: 1, m: 1.8, t: 'A cruel winter. Textiles wanted.' },
  { g: 10, m: .65, t: 'A robotics maker is dumping last year’s models.' }
];
function eventAt(s, day) {
  const h = hash(s.cx * 31 + 7, s.cy * 17 + 3, Math.floor(day / 14));
  return h % 100 < 16 ? EVENTS[(h >>> 8) % EVENTS.length] : null;
}
/* What the market charges. null when a system will not trade the goods at all. */
function price(s, gi, day) {
  const g = GOODS[gi], t = (s.econ - 3.5) / 3.5;
  if (g.bad && s.gov >= 5) return null;
  const n = (hash(s.cx * 13 + gi, s.cy * 29, Math.floor(day / 4)) % 1000) / 1000;
  let m = 1 - g.g * t + (n - .5) * .18;
  if (g.bad) m *= 1.25 - s.gov * .05;
  const e = eventAt(s, day);
  if (e && e.g === gi) m *= e.m;
  return Math.max(2, Math.round(g.b * m * shared(s.k, gi)));
}
const sellPrice = (s, gi, day) => { const p = price(s, gi, day); return p === null ? null : Math.max(1, Math.floor(p * .96)); };
function stockOf(s, gi, day) {
  const g = GOODS[gi], t = (s.econ - 3.5) / 3.5, r = rng(hash(s.cx + gi * 91, s.cy - gi * 13, Math.floor(day)));
  if (price(s, gi, day) === null || (g.tl && s.tech < g.tl)) return 0;
  const e = eventAt(s, day);
  let q = g.q * (1 + g.g * t * 1.6) * (.5 + r());
  if (e && e.g === gi) q *= e.m > 1 ? .15 : 2;
  return Math.max(0, Math.round(q));
}
/* Best single trade within reach, for the broker's tip. */
function bestTrade(s, day, R, money, space) {
  let best = null;
  for (const o of near(s, R)) GOODS.forEach((g, gi) => {
    if (g.bad) return;
    const p = price(s, gi, day), q = stockOf(s, gi, day);
    if (!p || p > money || !q) return;
    const gain = sellPrice(o, gi, day + 2) - p, n = Math.min(q, space, Math.floor(money / p)), v = gain * n * (1 - o.danger * .5);
    if (gain > 0 && (!best || v > best.v)) best = { v, gi, o, gain, n, p };
  });
  return best;
}

const CLIENTS = ['Odalys Finch', 'the Tern Bank', 'a nervous botanist', 'Marrow & Daughters', 'Captain Ilse Roe', 'the Museum of Ice', 'Brother Anselm', 'a retired judge', 'Coppice Freight', 'Dr Imre Vale', 'someone who gave no name'];
const PARCEL = ['a sealed letter', 'a crate of seedlings', 'a clockwork bird', 'court papers', 'a violin', 'blood samples', 'a very old map', 'a wedding dress', 'encrypted ledgers', 'a sleeping cat'];
const CROOK = ['Red Maeve', 'Tully Crane', 'the Widow Sark', 'Little Osric', 'Gannet Joe', 'Nine-Finger Ama', 'Doctor Hollow', 'Brisk', 'Silas Thorn', 'Mother Pike', 'Jun the Quiet'];

function contractsAt(s, day, rank, hold) {
  const r = rng(hash(s.cx, s.cy, 400 + Math.floor(day / 3))), out = [];
  const all = near(s, 20), close = all.filter(o => dist(s, o) > 4 && dist(s, o) < 13);
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const kind = i === 0 ? 'parcel' : pick(r, ['parcel', 'haul', 'haul', 'bounty']);
    const o = pick(r, r() < .7 && close.length ? close : all); if (!o) continue;
    const d = dist(s, o), id = s.k + ':' + Math.floor(day / 3) + ':' + i, due = Math.round(day + 6 + d * 1.3 + r() * 6);
    if (kind === 'parcel') {
      const hot = r() < .22;
      out.push({ id, kind, to: o.k, due, t: 0, hot, pay: Math.round((45 + d * 11 + o.danger * 90) * (hot ? 2.3 : 1)), title: `Carry ${pick(r, PARCEL)}`, who: pick(r, CLIENTS) });
    } else if (kind === 'haul') {
      const gi = Math.floor(r() * 11), t = clamp(Math.round(hold * (.25 + r() * .6)), 4, 120);
      out.push({ id, kind, to: o.k, due, t, pay: Math.round(60 + t * (3 + d * .55) + o.danger * 120), title: `Deliver ${t} t of ${GOODS[gi].n.toLowerCase()}`, who: pick(r, CLIENTS) });
    } else {
      const tier = clamp(rank + Math.floor(r() * 2), 0, 5);
      out.push({ id, kind, to: o.k, due: due + 6, t: 0, tier, pay: Math.round((220 + tier * 420) * (.8 + r() * .5)), title: `Stop ${pick(r, CROOK)}`, who: pick(r, ['the Concord marshals', 'the free traders’ guild', 'the station master']) });
    }
  }
  return out;
}
