'use strict';
/* Farhaul: every shape in the game, built from a few numbers. Ships point along -z. */

const V3 = THREE.Vector3;
const hex = (z, w, h, k = .55, y = 0) => ({ z, p: [[w, y], [w * k, y + h], [-w * k, y + h], [-w, y], [-w * k, y - h], [w * k, y - h]] });
const quad = (z, w, h, y = 0, top = 1) => ({ z, p: [[w, y - h], [w * top, y + h], [-w * top, y + h], [-w, y - h]] });

function tris(list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  return g;
}
/* skin a run of cross-sections */
function loft(secs, dx = 0) {
  const o = [], put = (s, i) => o.push(s.p[i][0] + dx, s.p[i][1], s.z);
  const n = secs[0].p.length;
  for (let a = 0; a < secs.length - 1; a++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, A = secs[a], B = secs[a + 1];
    put(A, i); put(A, j); put(B, i); put(B, i); put(A, j); put(B, j);
  }
  const cap = (s, f) => { for (let i = 1; i < n - 1; i++) { put(s, 0); put(s, f ? i : i + 1); put(s, f ? i + 1 : i); } };
  cap(secs[0], 0); cap(secs[secs.length - 1], 1);
  return o;
}
/* flat wing with a diamond edge, mirrored. root and tip are [x, y, zFront, zBack] */
function wing(r, t, th = .7) {
  const o = [];
  for (const m of [1, -1]) {
    const a = [r[0] * m, r[1], r[2]], b = [r[0] * m, r[1], r[3]], c = [t[0] * m, t[1], t[3]], d = [t[0] * m, t[1], t[2]];
    const mid = [(a[0] + b[0]) / 2, r[1], (a[2] + b[2]) / 2];
    for (const s of [1, -1]) {
      const u = [mid[0], mid[1] + th * s, mid[2]];
      o.push(...a, ...u, ...d, ...d, ...u, ...c, ...c, ...u, ...b, ...b, ...u, ...a);
    }
  }
  return o;
}
const fin = (x, z0, z1, y0, y1, z2, z3) => {
  const o = [];
  for (const m of x ? [1, -1] : [1]) for (const s of [.35, -.35])
    o.push(x * m + s, y0, z0, x * m, y1, z2, x * m, y1, z3, x * m + s, y0, z0, x * m, y1, z3, x * m + s, y0, z1);
  return o;
};

/* a: hull, b: painted parts, e: engine glows [x, y, z, size] */
const HULLS = {
  wren: () => ({
    a: [...loft([hex(-17, 1.2, .7), hex(-6, 5, 3, .6, .3), hex(6, 7.5, 3.8, .6), hex(13, 5.5, 2.8)])],
    b: [...wing([6, 0, -3, 10], [18, -2.4, 6, 13]), ...fin(4.2, 5, 13, 2.5, 8, 11, 15), ...loft([hex(-10, 1.4, .5, .6, 2.6), hex(-4, 2.6, 1.3, .6, 3.3), hex(3, 2, .6, .6, 3.7)])],
    e: [[-3, 0, 13.4, 5], [3, 0, 13.4, 5]]
  }),
  kestrel: () => ({
    a: [...loft([hex(-24, .6, .4), hex(-6, 3, 2.2), hex(8, 4.4, 2.6), hex(13, 3.4, 2)])],
    b: [...wing([3, 0, -10, 9], [17, -1, 10, 16]), ...wing([3.4, 1, 6, 12], [9, 7, 13, 17], .5), ...loft([hex(-10, .8, .3, .6, 1.8), hex(-4, 1.7, 1, .6, 2.4), hex(3, 1, .3, .6, 2.6)])],
    e: [[0, 0, 13.4, 7]]
  }),
  drover: () => ({
    a: [...loft([quad(-15, 5, 2.6, 0, .7), quad(-9, 8, 4.5, 0, .85)]), ...loft([quad(-7, 10, 6), quad(3, 10, 6)]), ...loft([quad(5, 10, 6), quad(15, 10, 6)]), ...loft([quad(-9, 6, 3), quad(20, 6, 3)])],
    b: [...loft([quad(-12, 3.6, 1.4, 5.4, .7), quad(-8, 4, 1.6, 5.6)]), ...loft([quad(10, 2, 2.4), quad(22, 2, 2)], 12.4), ...loft([quad(10, 2, 2.4), quad(22, 2, 2)], -12.4)],
    e: [[12.4, 0, 22.4, 5], [-12.4, 0, 22.4, 5], [0, 0, 20.4, 6]]
  }),
  heron: () => ({
    a: [...loft([hex(-32, .8, .6), hex(-20, 2.6, 2), hex(-4, 3.4, 2.4), hex(6, 7, 4.2), hex(18, 6, 3.4)])],
    b: [...wing([5, 1, 2, 16], [24, 6, 12, 17]), ...wing([5, -1, 4, 15], [15, -7, 13, 17]), ...loft([hex(-26, .6, .3, .6, 1.4), hex(-20, 1.6, .9, .6, 2.2), hex(-12, 1, .3, .6, 2.4)])],
    e: [[-3.6, 0, 18.4, 5.5], [3.6, 0, 18.4, 5.5]]
  }),
  albatross: () => ({
    a: [...loft([hex(-34, 3, 2), hex(-24, 9, 6, .65), hex(16, 11, 7.5, .65), hex(28, 7, 5)])],
    b: [...wing([10, 2, -10, 20], [42, 5, 8, 20], 1.8), ...loft([hex(2, 1.5, 1.5, .55, 4), hex(8, 3.4, 3, .55, 4), hex(26, 3, 2.6, .55, 4)], 25), ...loft([hex(2, 1.5, 1.5, .55, 4), hex(8, 3.4, 3, .55, 4), hex(26, 3, 2.6, .55, 4)], -25), ...fin(0, 14, 28, 6, 19, 26, 34)],
    e: [[25, 4, 26.4, 7], [-25, 4, 26.4, 7], [0, 0, 28.4, 9]]
  }),
  shrike: () => ({
    a: [...loft([hex(-22, 1, .8), hex(-8, 5, 3), hex(8, 8, 4), hex(16, 6, 3)])],
    b: [...wing([5, 0, -4, 14], [20, -4, -20, 4], 1.1), ...wing([5, 1, 2, 14], [16, 9, 16, 21], .7), ...loft([hex(-14, 1, .3, .6, 2.2), hex(-6, 2.2, 1.2, .6, 3.4), hex(4, 1.6, .4, .6, 4.2)])],
    e: [[-4, 0, 16.4, 6], [4, 0, 16.4, 6], [0, 1, 16.4, 4]]
  }),
  finch: () => ({
    a: [...loft([hex(-19, .9, .5), hex(-8, 4, 2.4, .6, .2), hex(4, 6, 3, .6), hex(12, 4.4, 2.2)])],
    b: [...wing([5, 0, -4, 8], [19, 2.6, 7, 13]), ...fin(0, 3, 12, 2.6, 9, 11, 15), ...loft([hex(-11, 1, .4, .6, 1.8), hex(-5, 2.1, 1.2, .6, 2.6), hex(2, 1.5, .4, .6, 3)])],
    e: [[-2.4, 0, 12.4, 5], [2.4, 0, 12.4, 5]]
  }),
  magpie: () => ({
    a: [...loft([quad(-10, 7, 4, 0, .8), quad(12, 9, 5.5, 0, .75), quad(18, 6, 4, 0, .8)]), ...loft([quad(-24, 1.6, 1.4), quad(-8, 2.4, 2.6)], 6), ...loft([quad(-24, 1.6, 1.4), quad(-8, 2.4, 2.6)], -6)],
    b: [...loft([hex(-9, 1.6, .5, .6, 4), hex(-3, 3, 1.7, .6, 5), hex(5, 2.2, .5, .6, 5.6)]), ...wing([8, -1, 4, 15], [16, -5, 11, 17], 1), ...fin(6, 8, 17, 4.5, 11, 15, 19)],
    e: [[-3.4, 0, 18.4, 6], [3.4, 0, 18.4, 6]]
  }),
  swift: () => ({
    a: [...loft([hex(-32, .4, .3), hex(-10, 2, 1.5), hex(6, 3, 2), hex(12, 2.2, 1.5)])],
    b: [...wing([1.8, 0, -8, 9], [12, -1.4, 12, 18], .5), ...loft([hex(2, .8, .8), hex(6, 1.9, 1.8), hex(17, 1.5, 1.4)], 12), ...loft([hex(2, .8, .8), hex(6, 1.9, 1.8), hex(17, 1.5, 1.4)], -12), ...loft([hex(-12, .6, .3, .6, 1.3), hex(-5, 1.2, .9, .6, 1.8), hex(3, .7, .3, .6, 2)])],
    e: [[12, 0, 17.4, 6], [-12, 0, 17.4, 6], [0, 0, 12.4, 4]]
  }),
  harrier: () => ({
    a: [...loft([hex(-20, 1.6, 1), hex(-8, 5, 3), hex(10, 7, 3.6), hex(17, 5, 2.6)]), ...loft([quad(-16, .7, .7, -1.4), quad(4, 1.6, 1.4, -1.4)], 11), ...loft([quad(-16, .7, .7, -1.4), quad(4, 1.6, 1.4, -1.4)], -11)],
    b: [...wing([5, .4, -4, 12], [21, -4, 6, 14], 1.1), ...fin(5, 6, 16, 3, 11, 14, 19), ...loft([hex(-13, 1.1, .4, .6, 2.2), hex(-6, 2.3, 1.3, .6, 3.2), hex(3, 1.6, .4, .6, 4)])],
    e: [[-3.4, 0, 17.4, 6], [3.4, 0, 17.4, 6]]
  }),
  petrel: () => ({
    a: [...loft([hex(-34, .7, .5), hex(-22, 2.4, 1.8), hex(2, 3.2, 2.4), hex(16, 4.6, 3.4), hex(22, 3.4, 2.4)])],
    b: [...wing([3, 0, -6, 6], [30, 4, 10, 15], .8), ...fin(0, 10, 21, 3, 12, 19, 24), ...loft([hex(4, 1, 1), hex(8, 2.4, 2.2), hex(24, 2, 1.8)], 9), ...loft([hex(4, 1, 1), hex(8, 2.4, 2.2), hex(24, 2, 1.8)], -9), ...loft([hex(-27, .8, .4, .6, 1.2), hex(-21, 1.6, 1, .6, 1.9), hex(-13, 1, .4, .6, 2.2)])],
    e: [[9, 0, 24.4, 6], [-9, 0, 24.4, 6], [0, 0, 22.4, 5]]
  }),
  pelican: () => ({
    a: [...loft([quad(-28, 3, 1.6, 2, .7), quad(-18, 7, 5.5, -.6, .75), quad(12, 10, 8.5, -1.6, .8), quad(24, 6, 4.5, 1, .8)])],
    b: [...loft([hex(-24, 2, .6, .6, 4), hex(-18, 3.6, 1.6, .6, 5.4), hex(-10, 2.6, .5, .6, 6.2)]), ...wing([8, 5, -6, 10], [33, 8, 2, 11], 1.4), ...loft([hex(-7, 1.4, 1.4, .55, 6), hex(-3, 2.8, 2.5, .55, 6), hex(12, 2.2, 2, .55, 6)], 19), ...loft([hex(-7, 1.4, 1.4, .55, 6), hex(-3, 2.8, 2.5, .55, 6), hex(12, 2.2, 2, .55, 6)], -19), ...fin(0, 12, 24, 5, 17, 22, 29)],
    e: [[19, 6, 12.4, 6], [-19, 6, 12.4, 6], [0, 1, 24.4, 7]]
  }),
  osprey: () => ({
    a: [...loft([hex(-30, 2, 1.2), hex(-18, 6, 3.6), hex(4, 9, 5), hex(20, 8, 4.4), hex(26, 5, 3)]), ...loft([quad(-8, 3, 2.6, -2), quad(18, 3, 2.6, -2)], 12), ...loft([quad(-8, 3, 2.6, -2), quad(18, 3, 2.6, -2)], -12)],
    b: [...wing([8, 1, -6, 14], [29, -5, 12, 22], 1.3), ...fin(7, 12, 24, 4, 14, 21, 28), ...loft([hex(-23, 1.6, .5, .6, 2.8), hex(-15, 3, 1.5, .6, 4.2), hex(-4, 2, .5, .6, 5.2)])],
    e: [[-4, 0, 26.4, 7], [4, 0, 26.4, 7]]
  }),
  condor: () => ({
    a: [...loft([hex(-44, 4, 2.5), hex(-34, 10, 7, .7), hex(-26, 10, 7, .7)]), ...[-23, -5, 13].flatMap(z => loft([quad(z, 13, 9), quad(z + 16, 13, 9)])), ...loft([quad(-30, 6, 5), quad(34, 6, 5)]), ...loft([hex(31, 11, 8, .7), hex(42, 7, 5, .7)])],
    b: [...loft([quad(-24, 2.4, 3), quad(38, 2.4, 3)], 17), ...loft([quad(-24, 2.4, 3), quad(38, 2.4, 3)], -17), ...loft([hex(-36, 2.4, .7, .6, 7), hex(-31, 4.6, 2, .6, 8.4), hex(-25, 3.6, .7, .6, 9)]), ...wing([17, 0, 20, 36], [32, 4, 32, 42], 1.6), ...fin(8, 30, 42, 7, 20, 40, 47)],
    e: [[17, 0, 38.6, 8], [-17, 0, 38.6, 8], [-3.6, 0, 42.4, 8], [3.6, 0, 42.4, 8]]
  }),
  phoenix: () => ({
    a: [...loft([hex(-34, .6, .4), hex(-16, 4, 2.4), hex(4, 7, 3.8), hex(16, 6, 3.2), hex(22, 4, 2.2)])],
    b: [...wing([4, 0, -14, 10], [18, 1, 0, 8], 1), ...wing([17, 1, -1, 8], [34, 9, 16, 21], .8), ...wing([5, -1, 8, 18], [15, -7, 20, 26], .7), ...fin(4.5, 8, 20, 3, 13, 20, 27), ...loft([hex(-22, 1, .4, .6, 1.7), hex(-13, 2.2, 1.3, .6, 2.8), hex(-1, 1.5, .4, .6, 4)])],
    e: [[-3, 0, 22.4, 7], [3, 0, 22.4, 7], [0, 1.4, 22.4, 5]]
  }),
  dart: () => ({
    a: [...loft([hex(-14, .5, .4), hex(2, 4, 2.4), hex(9, 3, 1.8)])],
    b: [...wing([3, 0, -2, 8], [11, 3, 4, 13]), ...wing([3, 0, -2, 8], [11, -3, 4, 13])],
    e: [[0, 0, 9.4, 5]]
  }),
  barge: () => ({
    a: [...loft([quad(-22, 4, 3, 0, .6), quad(-14, 7, 5, 1, .8)]), ...loft([hex(-12, 9, 8), hex(-2, 9, 8)]), ...loft([hex(0, 9, 8), hex(10, 9, 8)]), ...loft([hex(12, 9, 8), hex(22, 9, 8)])],
    b: [...loft([quad(-14, 2.5, 2.5), quad(28, 2.5, 2.5)]), ...fin(0, 20, 28, 2, 14, 26, 30)],
    e: [[0, 0, 28.6, 9]]
  }),
  hush: () => {
    const b = [];
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), P = (r, z, t = 0) => [Math.cos(a + t) * r, Math.sin(a + t) * r, z];
      b.push(...P(7, 0, -.3), ...P(7, 0, .3), ...P(34, -26), ...P(7, 0, -.3), ...[c * 9, s * 9, 8], ...P(34, -26), ...P(7, 0, .3), ...[c * 9, s * 9, 8], ...P(34, -26));
    }
    return { a: [...loft([hex(-10, 2, 2, .5), hex(0, 9, 8, .5), hex(10, 2, 2, .5)])], b, e: [[0, 0, -11, 12]] };
  },
  mote: () => ({ a: [...loft([hex(-8, .3, .3), hex(0, 4, 3.6, .5), hex(8, .3, .3)])], b: [...wing([2, 0, -3, 3], [9, 0, -6, -4], .4)], e: [[0, 0, 0, 9]] }),
  missile: () => ({ a: [...loft([hex(-4, .2, .2), hex(-2, .7, .7), hex(4, .7, .7)])], b: [...wing([.5, 0, 2, 4], [2, 0, 3.5, 5], .2)], e: [[0, 0, 4.5, 5]] }),
  can: () => ({ a: [...loft([hex(-4, 2.6, 2.4), hex(4, 2.6, 2.4)])], b: [...loft([hex(-1, 2.9, 2.7), hex(1, 2.9, 2.7)])], e: [] })
};

const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(255,255,255,.75)'); g.addColorStop(.42, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const glow = (col, size, op = 1) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: op }));
  s.scale.setScalar(size); return s;
};

const geoCache = {};
const matCache = {};
const mat = (c, em = 0) => matCache[c + '|' + em] ||= new THREE.MeshPhongMaterial({ color: c, flatShading: true, side: THREE.DoubleSide, shininess: 24, specular: 0x141819, emissive: em, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
const lineMat = (c, o = .85) => matCache['l' + c + o] ||= new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o });

const PAINT = {
  player: ['#d9d4c4', '#e4573a', '#fff6e0', '#ffb08a'], pirate: ['#5b3a38', '#c23a2c', '#ff9a80', '#ff7a50'],
  trader: ['#7f918c', '#d8b978', '#eef2e4', '#a8e8dc'], police: ['#dfe8e8', '#2f7f94', '#ffffff', '#9fe8ff'],
  alien: ['#1c2a26', '#3e8a70', '#b4ffe0', '#8affd0'], cargo: ['#b8a078', '#e4573a', '#fff0d0', '#ffffff'], mark: ['#2a2426', '#e8b04a', '#ffd890', '#ffb060']
};
function makeShip(kind, paint) {
  const G = geoCache[kind] ||= (() => {
    const h = HULLS[kind](), a = tris(h.a), b = tris(h.b);
    return { a, b, ea: new THREE.EdgesGeometry(a, 14), eb: new THREE.EdgesGeometry(b, 14), e: h.e };
  })();
  const p = PAINT[paint], g = new THREE.Group();
  g.add(new THREE.Mesh(G.a, mat(p[0])), new THREE.Mesh(G.b, mat(p[1])), new THREE.LineSegments(G.ea, lineMat(p[2])), new THREE.LineSegments(G.eb, lineMat(p[2])));
  g.glows = G.e.map(e => { const s = glow(p[3], e[3]); s.position.set(e[0], e[1], e[2]); s.base = e[3]; g.add(s); return s; });
  return g;
}

function makeRock(seed, R) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(R, 1), p = g.attributes.position, m = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join();
    if (!m.has(k)) m.set(k, .66 + r() * .55);
    const s = m.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * .82, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  const o = new THREE.Group();
  o.add(new THREE.Mesh(g, mat('#6e6459')), new THREE.LineSegments(new THREE.EdgesGeometry(g, 10), lineMat('#c8baa0', .45)));
  return o;
}

/* The station turns about z. Its slot opens towards +z. */
const SLOT = { w: 48, h: 21, z0: 180, z1: 262 };
function makeStation(s) {
  const g = new THREE.Group(), r = rng(s.seed), box = (w, h, d, x, y, z, c) => {
    const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z);
    const o = new THREE.Group(); o.add(new THREE.Mesh(b, mat(c)), new THREE.LineSegments(new THREE.EdgesGeometry(b), lineMat('#f4efdf', .5))); g.add(o); return o;
  };
  const body = pick(r, ['#8b948f', '#a39a88', '#7d8f94', '#998a84']), trim = pick(r, ['#d4553a', '#2f8a86', '#c99a4a', '#4a7a9c']);
  const drum = (R, z0, z1, R0, c, n = 12) => {
    const sec = (z, rad) => ({ z, p: Array.from({ length: n }, (_, i) => { const a = (i + .5) / n * Math.PI * 2; return [Math.cos(a) * rad, Math.sin(a) * rad]; }) });
    const ge = tris(loft([sec(z0, R0), sec(z0 + 34, R), sec(z1 - 34, R), sec(z1, R0)]));
    g.add(new THREE.Mesh(ge, mat(c)), new THREE.LineSegments(new THREE.EdgesGeometry(ge, 8), lineMat('#f4efdf', .55)));
  };
  drum(150, -190, 180, 112, body); drum(163, -60, 20, 150, trim); drum(60, -330, -188, 30, body, 8);
  const T = new THREE.TorusGeometry(330, 26, 6, 28);
  T.translate(0, 0, -20);
  g.add(new THREE.Mesh(T, mat(body)), new THREE.LineSegments(new THREE.EdgesGeometry(T, 10), lineMat('#f4efdf', .45)));
  box(330, 18, 26, 0, 0, -20, trim).scale.x = 1.92; box(18, 330, 26, 0, 0, -20, trim).scale.y = 1.92;
  // docking collar
  const { w, h, z0, z1 } = SLOT, d = z1 - z0, zc = (z0 + z1) / 2, c = '#c4c0b2';
  box(w * 2 + 44, 22, d, 0, h + 11, zc, c); box(w * 2 + 44, 22, d, 0, -h - 11, zc, c);
  box(22, h * 2, d, w + 11, 0, zc, c); box(22, h * 2, d, -w - 11, 0, zc, c);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h * 2), new THREE.MeshBasicMaterial({ color: '#04100f' })); back.position.z = z0 + 2; g.add(back);
  const fr = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w * 2, h * 2)), lineMat('#8fe6d0', 1)); fr.position.z = z1 + 1; g.add(fr);
  for (let i = 0; i < 4; i++) for (const m of [-1, 1]) { const s1 = glow(m < 0 ? '#ff6243' : '#8fe6d0', 20); s1.position.set(m * w, 0, z0 + 16 + i * 22); g.add(s1); }
  // approach gates
  const gate = new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1));
  g.gates = [460, 700, 980, 1300].map((z, i) => { const o = new THREE.LineSegments(gate, lineMat('#8fe6d0', .7 - i * .13)); o.scale.set(w * 2 + 30 + i * 26, h * 2 + 30 + i * 26, 1); o.position.z = z; g.add(o); return o; });
  // windows
  const wp = [];
  for (let i = 0; i < 420; i++) {
    if (r() < .55) { const a = (Math.floor(r() * 12) + .5 + (r() - .5) * .7) / 12 * Math.PI * 2 + Math.PI / 12, R = 151 * Math.cos(Math.PI / 12) / Math.cos(((a % (Math.PI / 6)) + Math.PI / 6) % (Math.PI / 6) - Math.PI / 12) + 1; wp.push(Math.cos(a) * R, Math.sin(a) * R, -140 + Math.floor(r() * 18) * 15); }
    else { const a = r() * Math.PI * 2; wp.push(Math.cos(a) * 330, Math.sin(a) * 330, 4 + r() * 4); }
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  g.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: '#ffe6b4', size: 5, map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  for (const [x, y] of [[330, 0], [-330, 0], [0, 330], [0, -330]]) { const b = glow('#ff6243', 60); b.position.set(x, y, 14); g.add(b); (g.blink ||= []).push(b); }
  return g;
}

/* ---------- sky, sun and planet ---------- */
const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, sd: { value: 0 } },
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `precision highp float;varying vec3 d;uniform vec3 a,b,c;uniform float sd;${NOISE}
  void main(){vec3 n=normalize(d);vec3 p=n*1.9+sd;float w=fbm(p*1.3);float f=fbm(p+w*2.2);float g=fbm(p*1.7+9.+w*1.6);
  float band=exp(-pow(n.y*1.5+n.x*.6+(w-.5)*1.5,2.)*2.2);
  float m=smoothstep(.36,.82,f)*(.18+band);float k=smoothstep(.48,.86,g)*(.08+band);float dark=smoothstep(.45,.72,fbm(p*3.1+3.));
  vec3 col=a+b*m*.85+c*k*.6;col*=mix(1.,.45,dark*band);
  col+=(h3(n*431.)-.5)*.012;gl_FragColor=vec4(col,1.);}`
});
const skyScene = new THREE.Scene();
skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), skyMat));
let skyRT = null;
function bakeSky(renderer, s) {
  const k = SKIES[s.sky];
  skyMat.uniforms.a.value.set(k[0]); skyMat.uniforms.b.value.set(k[1]); skyMat.uniforms.c.value.set(k[2]); skyMat.uniforms.sd.value = s.seed % 97;
  skyRT ||= new THREE.WebGLCubeRenderTarget(512, { generateMipmaps: false });
  new THREE.CubeCamera(.1, 100, skyRT).update(renderer, skyScene);
  return skyRT.texture;
}
function makeStars() {
  const r = rng(991), p = [], c = [], z = [], col = new THREE.Color();
  for (let i = 0; i < 2600; i++) {
    const u = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - u * u);
    p.push(q * Math.cos(a) * 900, u * 900, q * Math.sin(a) * 900);
    const b = .25 + Math.pow(r(), 5) * 1.1; col.set(pick(r, ['#ffffff', '#ffe2c4', '#cfe6ff', '#fff4e0'])).multiplyScalar(b);
    c.push(col.r, col.g, col.b); z.push(1.3 + Math.pow(r(), 9) * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('sz', new THREE.Float32BufferAttribute(z, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { pr: { value: 1 } },
    vertexShader: 'attribute float sz;attribute vec3 color;varying vec3 c;uniform float pr;void main(){c=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=sz*pr;}',
    fragmentShader: 'precision mediump float;varying vec3 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c*smoothstep(.5,.1,d),1.);}'
  });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = -5; return o;
}
function makePlanet(s, R, sunDir) {
  const t = PLANETS[s.pt], C = c => ({ value: new THREE.Color(c) }), g = new THREE.Group();
  const U = { a: C(t.a), b: C(t.b), c: C(t.c), atm: C(t.atm), cl: { value: t.cl }, gas: { value: t.gas ? 1 : 0 }, sun: { value: sunDir }, sd: { value: s.seed % 53 }, tm: { value: 0 }, city: { value: s.pt === 3 || s.pt === 4 ? 0 : s.tech / 12 } };
  const vs = 'varying vec3 o,n,w;void main(){o=normalize(position);n=normalize(mat3(modelMatrix)*normal);vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}';
  const m = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: vs,
    fragmentShader: `precision highp float;varying vec3 o,n,w;uniform vec3 a,b,c,atm,sun;uniform float cl,gas,sd,tm,city;${NOISE}
    void main(){vec3 N=normalize(n),V=normalize(cameraPosition-w);vec3 col;float land=0.;
    if(gas>.5){float q=fbm(o*3.+sd);float k=fbm(vec3(o.x*.7+tm,o.y*7.+q*1.6,o.z*.7)+sd);col=mix(a,b,smoothstep(.3,.6,k));col=mix(col,c,smoothstep(.55,.75,k));}
    else{float h=fbm(o*2.3+sd+fbm(o*4.+sd)*.6);land=smoothstep(.60,.63,h);col=mix(a*(.7+h*.5),mix(b,c,smoothstep(.64,.86,h+fbm(o*13.)*.12)),land);
    float ice=smoothstep(.8,.93,abs(o.y)+h*.12);col=mix(col,vec3(.92,.96,.95),ice*step(.2,cl));
    float k=smoothstep(.52,.74,fbm(o*3.4+vec3(tm,sd,0.)+fbm(o*2.)*.9));col=mix(col,vec3(1.),k*cl);}
    float l=dot(N,sun);float day=smoothstep(-.12,.5,l);float rim=pow(1.-max(dot(N,V),0.),2.6);
    vec3 r=col*(day*1.05+.015)+atm*rim*(day*.9+.03);
    float lit=step(.66,ns(o*60.))*smoothstep(.5,.72,fbm(o*7.+3.))*land*city*(1.-smoothstep(-.18,.05,l));r+=vec3(1.,.78,.45)*lit*.9;
    gl_FragColor=vec4(r,1.);}`
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(R, 64, 40), m));
  const h = new THREE.ShaderMaterial({
    uniforms: { atm: U.atm, sun: U.sun }, vertexShader: vs, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: 'precision highp float;varying vec3 o,n,w;uniform vec3 atm,sun;void main(){vec3 N=normalize(n),V=normalize(cameraPosition-w);float f=pow(clamp(-dot(N,V)*2.1,0.,1.),2.4);gl_FragColor=vec4(atm*f*smoothstep(-.3,.6,dot(N,sun))*.75,1.);}'
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.09, 48, 32), h));
  if (s.ring) {
    const q = new THREE.Mesh(new THREE.RingGeometry(R * 1.35, R * 2.25, 96, 1), new THREE.ShaderMaterial({
      uniforms: { b: U.b, c: U.c, sd: U.sd, R: { value: R }, sun: U.sun }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 o,w;void main(){o=position;vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
      fragmentShader: `precision highp float;varying vec3 o,w;uniform vec3 b,c,sun;uniform float sd,R;${NOISE}
      void main(){float r=length(o)/R;float k=ns(vec3(r*26.,sd,1.))*.6+ns(vec3(r*90.,sd,4.))*.4;float e=smoothstep(1.35,1.42,r)*smoothstep(2.25,2.1,r);
      gl_FragColor=vec4(mix(b,c,k)*.9,e*smoothstep(.25,.7,k)*.7);}`
    }));
    q.rotation.set(1.25, .3, 0); g.add(q);
  }
  g.u = U; return g;
}
const tunnelMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, uniforms: { t: { value: 0 }, a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, k: { value: 1 } },
  vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `precision highp float;varying vec2 u;uniform float t,k;uniform vec3 a,b;${NOISE}
  void main(){float an=u.x*6.2832;vec3 q=vec3(cos(an),sin(an),0.);float z=u.y;float s=fbm(q*2.4+vec3(0.,0.,z*7.+t*5.));float l=pow(ns(q*22.+vec3(0.,0.,z*3.+t*9.)),7.);
  float r=smoothstep(.93,1.,sin(z*46.+t*26.+s*5.));vec3 c=mix(a,b,smoothstep(.3,.7,s))*(.25+s*.9)+b*l*3.+b*r*.35;c+=vec3(1.)*pow(1.-z,14.)*1.2;gl_FragColor=vec4(c*k,1.);}`
});
