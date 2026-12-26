'use strict';
/* Farhaul: all sound is synthesised here; there are no audio files. */

const Snd = (() => {
  let C = null, out, eng, engF, engG, hiss, hissG, noise, mus, on = true;
  function init() {
    if (C) { if (C.state === 'suspended') C.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try {
      C = new A();
      out = C.createGain(); out.gain.value = on ? .7 : 0;
      const lim = C.createDynamicsCompressor(); out.connect(lim); lim.connect(C.destination);
      noise = C.createBuffer(1, C.sampleRate * 2, C.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      engF = C.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 160;
      engG = C.createGain(); engG.gain.value = 0; engF.connect(engG); engG.connect(out);
      eng = [41, 61.7, 82.6].map((f, i) => { const o = C.createOscillator(); o.type = i ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.f = f; o.connect(engF); o.start(); return o; });
      hiss = C.createBufferSource(); hiss.buffer = noise; hiss.loop = true;
      const hf = C.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 520; hf.Q.value = .6;
      hissG = C.createGain(); hissG.gain.value = 0; hiss.connect(hf); hf.connect(hissG); hissG.connect(out); hiss.start();
      mus = C.createGain(); mus.gain.value = .62; mus.connect(out);
      const hall = C.createConvolver(), ir = C.createBuffer(1, C.sampleRate * 1.8 | 0, C.sampleRate), h = ir.getChannelData(0), hg = C.createGain();
      for (let i = 0; i < h.length; i++) h[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / h.length, 3.2);
      hall.buffer = ir; hg.gain.value = .3; mus.connect(hall); hall.connect(hg); hg.connect(out);
      if (C.state === 'suspended') C.resume().catch(() => {});
    } catch (e) { C = null; }
  }
  const env = (g, a, v, d) => { const t = C.currentTime; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
  function tone(f0, f1, d, v = .2, type = 'square', a = .004, to) {
    if (!C) return;
    const o = C.createOscillator(), g = C.createGain(), t = C.currentTime; o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    env(g, a, v, d); o.connect(g); g.connect(to || out); o.start(); o.stop(t + d + a + .05);
  }
  function burst(d, v, f0, f1, type = 'lowpass') {
    if (!C) return;
    const s = C.createBufferSource(), g = C.createGain(), f = C.createBiquadFilter(), t = C.currentTime;
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d);
    env(g, .005, v, d); s.connect(f); f.connect(g); g.connect(out); s.start(0, Math.random()); s.stop(t + d + .1);
  }
  /* ---------- music ----------
     Three pieces, played by a small synthesised orchestra. Each one is a function that
     writes one bar at time t and returns how long that bar lasts. */
  const INS = { // a: attack, r: release, lp: tone, det: detuned voices, pl: plucked
    violin: { w: 'sawtooth', a: .06, r: .09, lp: 2100, det: [-5, 5], v: .5 },
    pad: { w: 'sawtooth', a: 1.3, r: .9, lp: 620, det: [-7, 6], v: .5 },
    chop: { w: 'sawtooth', a: .015, r: .07, lp: 1100, det: [0], v: .6 },
    wind: { w: 'triangle', a: .03, r: .07, lp: 3400, det: [0], v: 1 },
    horn: { w: 'sawtooth', a: .04, r: .1, lp: 1250, det: [-4, 4], v: .62 },
    bass: { w: 'triangle', a: .01, r: .1, lp: 900, det: [0], v: 1, pl: 1 },
    harp: { w: 'triangle', a: .006, r: .1, lp: 2400, det: [0], v: 1, pl: 1 },
    drive: { w: 'sawtooth', a: .005, r: .04, lp: 520, det: [0], v: 1 }
  };
  let bus = null, cur = null, next = 0, bar = 0, seed = 1, ended = false, musOn = true;
  function note(t, m, d, v, ins) {
    const I = INS[ins], g = C.createGain(), f = C.createBiquadFilter(); v *= I.v;
    f.type = 'lowpass'; f.frequency.value = I.lp; f.connect(g); g.connect(bus);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(I.a, d * .7));
    if (I.pl) g.gain.exponentialRampToValueAtTime(.0002, t + d + .02); else { g.gain.setValueAtTime(v, t + Math.max(I.a, d)); g.gain.setTargetAtTime(0, t + Math.max(I.a, d), I.r); }
    for (const c of I.det) { const o = C.createOscillator(); o.type = I.w; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12); o.detune.value = c; o.connect(f); o.start(t); o.stop(t + Math.max(I.a, d) + I.r * 5 + .05); }
  }
  function drum(t, k, v) {
    const g = C.createGain(); g.connect(bus); g.gain.setValueAtTime(v, t);
    if (k === 'kick') { const o = C.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .11); g.gain.exponentialRampToValueAtTime(.0005, t + .24); o.connect(g); o.start(t); o.stop(t + .26); return; }
    const L = { snare: [.16, 1700, 'bandpass'], hat: [.045, 7000, 'highpass'], crash: [1.5, 4200, 'highpass'] }[k], s = C.createBufferSource(), f = C.createBiquadFilter();
    s.buffer = noise; f.type = L[2]; f.frequency.value = L[1]; g.gain.exponentialRampToValueAtTime(.0005, t + L[0]); s.connect(f); f.connect(g); s.start(t, Math.random() * .4); s.stop(t + L[0] + .02);
  }

  /* Johann Strauss II, The Blue Danube, op. 314 (1867), main theme. Public domain.
     Tune written in C and played in D, as Strauss had it. One string per bar:
     beat:pitch:length, with ! for the staccato answers. */
  const DANUBE = [
    '2:60:1', '0:60:1 1:64:1 2:67:1', '0:67:2 2:76.79:!', '0:76.79:! 2:72.76:!', '0:72.76:! 2:60:1', '0:60:1 1:64:1 2:67:1', '0:67:2 2:77.79:!', '0:77.79:! 2:71.77:!',
    '0:71.77:! 2:59:1', '0:59:1 1:62:1 2:69:1', '0:69:2 2:77.81:!', '0:77.81:! 2:71.77:!', '0:71.77:! 2:59:1', '0:59:1 1:62:1 2:69:1', '0:69:2 2:76.81:!', '0:76.81:! 2:72.76:!',
    '0:72.76:! 2:60:1', '0:60:1 1:64:1 2:67:1', '0:72:2 2:79.84:!', '0:79.84:! 2:76.79:!', '0:76.79:! 2:60:1', '0:60:1 1:64:1 2:67:1', '0:72:2 2:81.84:!', '0:81.84:! 2:77.81:!',
    '0:77.81:! 2:62:1', '0:62:1 1:65:1 2:69:1', '0:69:3', '0:69:1 1:66:1 2:67:1', '0:76:3', '0:76:1 1:72:1 2:64:1', '0:64:2 2:62:1', '0:69:2 2:67:1', '0:60:1.4 1.5:72:.4 2:72:.8', '0:72:.8'
  ].map(b => b.split(' ').map(n => { const [t, m, d] = n.split(':'); return { t: +t, m: m.split('.').map(Number), d: d === '!' ? .3 : +d, x: d === '!' }; }));
  const DH = '. . C C C C G G G G G G G G C C C C C C C C D D D D G G C C F G C C'.split(' ');
  const DC = { C: [36, 52, 55, 60], G: [43, 53, 55, 59], D: [38, 53, 57, 62], F: [41, 53, 57, 60] };
  function waltz(t, n) {
    const L = DANUBE.length, i = n % L, again = n >= L, up = 2, q = !again && n < 3 ? .43 - n * .02 : i > 30 ? .4 : .365;
    for (const o of DANUBE[i]) for (const m of o.m) {
      if (o.x) note(t + o.t * q, m + up, o.d * q, .1, 'wind');
      else { note(t + o.t * q, m + up, o.d * q * .94, .13, 'violin'); note(t + o.t * q, m + up + (again ? 12 : -12), o.d * q * .9, .05, again ? 'violin' : 'horn'); }
    }
    const c = DC[DH[i]];
    if (c) {
      note(t, c[0] + up + (i % 2 && c[0] > 40 ? -5 : 0), q * 1.5, .22, 'bass');
      if (i < L - 1) for (const b of i > 30 ? [1] : [1, 2]) for (const m of c.slice(1)) note(t + b * q, m + up, q * .34, .042, 'chop');
    }
    ended = i === L - 1; return i === L - 1 ? q * 6 : q * 3;
  }

  /* Flying: slow and quiet. The key, chords and tune come from the star, so each system has its own. */
  const PROG = [[0, 5, 3, 4], [0, 3, 0, 4], [5, 3, 0, 4], [0, 2, 3, 4], [0, 5, 1, 4]], SC = [0, 2, 4, 5, 7, 9, 11];
  const deg = (k, d) => k + 12 * Math.floor(d / 7) + SC[((d % 7) + 7) % 7];
  let air = null;
  function calm(t, n) {
    if (!air || air.s !== seed) {
      const r = rng(seed ^ 0x51ab), P = pick(r, PROG), hum = () => { let d = 4 + Math.floor(r() * 4), b = 0; const o = []; while (b < 7) { const l = pick(r, [1, 1, 2, 2, 3]); o.push([b, d, l]); b += l; d = clamp(d + pick(r, [-2, -1, -1, 1, 1, 2]), 2, 10); } return o; };
      air = { s: seed, k: 48 + Math.floor(r() * 8), P, a: hum(), b: hum(), q: .84 + r() * .2, arp: pick(r, [[0, 2, 4, 7, 4, 2, 4, 2], [0, 4, 2, 4, 7, 4, 2, 4], [0, 2, 4, 2, 7, 2, 4, 2]]) };
    }
    const { k, P, q } = air, e = q / 2, i = n % 32, sec = Math.floor(i / 8), c = P[Math.floor(i / 2) % 4];
    if (i % 2 === 0) { for (const d of [0, 2, 4]) note(t, deg(k, c + d) + (c > 3 ? 0 : 12), q * 7, .05, 'pad'); note(t, deg(k - 12, c), q * 7.4, .16, 'bass'); note(t + q * 4, deg(k - 12, c), q * 3.6, .09, 'bass'); }
    if (sec !== 0) air.arp.forEach((a, j) => { if (!(j % 2 && sec === 3)) note(t + j * e, deg(k + 12, c + a), 1.5, .045 + (j ? 0 : .015), 'harp'); });
    if (sec === 1 || sec === 2) { // two-bar phrases, nudged onto the chord at each start
      const ph = i % 4 < 2 ? air.a : air.b, off = i % 2 * 4;
      for (const [b, d, l] of ph) if (b >= off && b < off + 4) { let x = d; if (b === 0) while (![0, 2, 4].includes((((x - c) % 7) + 7) % 7)) x++; note(t + (b - off) * q, deg(k + 12, x) , l * q * .9, .05, 'wind'); }
    }
    return q * 4;
  }

  /* Fighting: driving strings and drums in E minor. */
  const BC = { e: [40, 52, 55, 59], c: [36, 52, 55, 60], d: [38, 54, 57, 62], b: [35, 51, 54, 59], a: [33, 52, 57, 60] }, BH = 'e e c d e e c b a a e e c d b b'.split(' ');
  const BM = ['64 1.5 67 .5 71 2', '69 1 67 .5 66 .5 67 2', '76 1.5 74 .5 72 1 67 1', '69 3 66 1', '64 1.5 67 .5 71 2', '69 1 67 .5 66 .5 67 2', '76 1.5 74 .5 72 1 76 1', '75 3 71 1',
    '72 1.5 71 .5 69 1 72 1', '76 3 74 1', '71 1.5 69 .5 67 1 71 1', '64 4', '67 1 72 1 76 2', '78 1.5 76 .5 74 2', '75 2 78 2', '71 4'].map(b => b.split(' ').map(Number));
  function battle(t, n) {
    const q = 60 / 138, e = q / 2, i = n % 16, c = BC[BH[i]], tune = n >= 4;
    if (n % 8 === 0) drum(t, 'crash', .1);
    [0, 0, 12, 0, 7, 0, 12, 0].forEach((a, j) => note(t + j * e, c[0] + a, e * .7, j % 4 ? .14 : .2, 'drive'));
    for (const b of [0, 1.5, 2]) drum(t + b * q, 'kick', .5); for (const b of [1, 3]) drum(t + b * q, 'snare', .2); for (let j = 0; j < 8; j++) drum(t + j * e, 'hat', j % 2 ? .05 : .025);
    if (i % 8 === 7) for (const b of [3.25, 3.5, 3.75]) drum(t + b * q, 'snare', .16);
    for (const b of n % 2 ? [0, .75, 1.5, 3] : [0, 1.5, 3]) for (const m of c.slice(1)) note(t + b * q, m, q * .3, .05, 'chop');
    if (tune) { let b = 0; const M = BM[i]; for (let j = 0; j < M.length; j += 2) { note(t + b * q, M[j], M[j + 1] * q * .9, .085, 'horn'); if (n >= 20) note(t + b * q, M[j] + 12, M[j + 1] * q * .88, .04, 'violin'); b += M[j + 1]; } }
    return q * 4;
  }
  const TUNES = { waltz, calm, battle };
  /* Call every frame with what should be playing. Changes fade across. */
  function music(kind, sd) {
    if (!C) return; if (!on || !musOn) kind = null;
    const now = C.currentTime, moved = kind === 'calm' && cur === 'calm' && sd !== undefined && sd !== seed;
    if (kind !== cur || moved) {
      if (bus) { const b = bus; b.gain.cancelScheduledValues(now); b.gain.setTargetAtTime(0, now, kind === 'battle' ? .25 : .8); setTimeout(() => b.disconnect(), 6000); }
      const gap = !cur ? .15 : kind === 'battle' ? .1 : kind === 'waltz' ? .5 : 1.6;
      cur = kind; bar = 0; ended = false; bus = null; if (sd !== undefined) seed = sd;
      if (kind) { bus = C.createGain(); bus.gain.value = { waltz: 1.9, calm: 1.35, battle: 1.1 }[kind]; bus.connect(mus); next = now + gap; }
    }
    if (!cur) return;
    if (next < now - .02) next = now + .06; // came back from a pause or a hidden tab
    while (next < now + .4) next += TUNES[cur](next, bar++);
  }
  return {
    init, music, get playing() { return cur; }, get ended() { return ended; },
    setMusic(v) { musOn = v; },
    set(v) { on = v; if (C) out.gain.setTargetAtTime(v ? .7 : 0, C.currentTime, .05); },
    engine(sp, cruise, live) {
      if (!C) return; const t = C.currentTime;
      engG.gain.setTargetAtTime(live ? .07 + sp * .1 : 0, t, .15);
      engF.frequency.setTargetAtTime(120 + sp * 260 + cruise * 700, t, .2);
      hissG.gain.setTargetAtTime(live ? sp * .025 + cruise * .1 : 0, t, .3);
      eng.forEach(o => o.frequency.setTargetAtTime(o.f * (.8 + sp * .4 + cruise * .9), t, .25));
    },
    laser(l) { [() => tone(980, 190, .13, .11, 'square'), () => { tone(1100, 210, .12, .1, 'square'); tone(760, 160, .14, .08, 'sawtooth'); }, () => tone(640, 560, .08, .07, 'sawtooth'), () => { tone(420, 380, .09, .1, 'sawtooth'); tone(1270, 1180, .07, .04, 'square'); }][l](); },
    enemy() { tone(520, 120, .16, .06, 'sawtooth'); },
    hit() { burst(.12, .16, 3200, 500, 'bandpass'); },
    shield() { tone(300, 90, .25, .16, 'triangle'); burst(.15, .12, 1800, 300); },
    hull() { burst(.4, .4, 900, 70); tone(110, 38, .35, .3, 'square'); },
    boom(v = 1) { burst(1.3, .65 * v, 1500, 45); tone(95, 24, .9, .4 * v, 'sine'); },
    missile() { burst(.8, .25, 500, 3200, 'bandpass'); },
    alarm() { tone(880, 880, .11, .1, 'square'); setTimeout(() => tone(660, 660, .11, .1, 'square'), 140); },
    jam() { tone(2200, 90, .7, .16, 'sawtooth'); burst(.6, .14, 5000, 200, 'bandpass'); },
    scoop() { [520, 780].forEach((f, i) => setTimeout(() => tone(f, f, .12, .1, 'triangle'), i * 80)); },
    tick() { tone(1400, 1300, .03, .04, 'square'); },
    ok() { [392, 494, 587].forEach((f, i) => setTimeout(() => tone(f, f, .16, .07, 'triangle'), i * 70)); },
    no() { tone(170, 120, .2, .12, 'square'); },
    count() { tone(440, 440, .09, .12, 'square'); },
    jump() { tone(50, 1500, 1.5, .2, 'sawtooth', .5); burst(3.4, .35, 200, 4200, 'bandpass'); },
    drop() { tone(900, 40, .9, .2, 'sawtooth'); burst(.9, .3, 4000, 100); },
    dock() { burst(.5, .4, 500, 60); tone(70, 40, .5, .3, 'sine'); setTimeout(() => burst(1, .12, 3000, 700, 'bandpass'), 350); }
  };
})();
