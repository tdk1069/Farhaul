'use strict';
/* Farhaul: all sound is synthesised here; there are no audio files. */

const Snd = (() => {
  let C = null, out, eng, engF, engG, hiss, hissG, noise, mus, musT = 0, on = true, step = 0;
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
      mus = C.createGain(); mus.gain.value = .5;
      const dl = C.createDelay(1.5), fb = C.createGain(); dl.delayTime.value = .62; fb.gain.value = .5;
      mus.connect(out); mus.connect(dl); dl.connect(fb); fb.connect(dl); fb.connect(out);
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
  /* a slow original waltz that wanders: heard while docking and in the station */
  const CH = [[0, 7, 16], [-3, 4, 12], [5, 9, 17], [-5, 2, 11], [2, 9, 17], [-3, 7, 16]];
  function music(dt, kind) {
    if (!C || !on || !kind) return;
    musT -= dt; if (musT > 0) return;
    const wal = kind === 'waltz'; musT = wal ? .34 : 1.7;
    const f = n => 220 * Math.pow(2, n / 12);
    if (wal) {
      const c = CH[Math.floor(step / 6) % 6], b = step % 3;
      if (!b) tone(f(c[0] - 12), f(c[0] - 12), .9, .12, 'triangle', .02, mus);
      else tone(f(c[1]), f(c[1]), .3, .05, 'triangle', .02, mus);
      if (b === 0 || Math.random() < .35) tone(f(c[Math.floor(Math.random() * 3)] + 12), f(c[2] + 12), .8, .06, 'sine', .04, mus);
    } else {
      const c = CH[Math.floor(step / 5) % 6];
      if (step % 5 === 0) c.forEach(n => tone(f(n - 12), f(n - 12), 7, .035, 'triangle', 1.8, mus));
      if (Math.random() < .55) { const n = f(c[Math.floor(Math.random() * 3)] + (Math.random() < .4 ? 24 : 12)); tone(n, n, 2.6, .03, 'sine', .08, mus); }
    }
    step++;
  }
  return {
    init, music,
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
