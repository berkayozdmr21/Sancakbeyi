// Tamamı sentezlenen sesler: nal, çelik, ok, kalabalık, rüzgâr, davul ve kopuz ezgisi.
import { clamp, pick, rnd, settings } from './core.js';

let C = null, out, sfx, mus, noise, rev, amb = {}, last = {}, lis = { x: 0, z: 0, yaw: 0 };
export function initAudio() {
  if (C) { C.resume?.(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { C = new AC(); } catch { C = null; return; }
  out = C.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 5; out.connect(C.destination);
  sfx = C.createGain(); mus = C.createGain(); sfx.connect(out); mus.connect(out);
  noise = C.createBuffer(1, C.sampleRate * 2, C.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  rev = C.createConvolver(); const ir = C.createBuffer(2, C.sampleRate * 1.6, C.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); } rev.buffer = ir; const rg = C.createGain(); rg.gain.value = .22; rev.connect(rg); rg.connect(out);
  volumes();
}
export function volumes() { if (!C) return; sfx.gain.value = settings.ses; mus.gain.value = settings.muzik * .55; }
export const suspend = v => { if (C) v ? C.suspend() : C.resume(); };
export function listener(x, z, yaw) { lis.x = x; lis.z = z; lis.yaw = yaw; }

function env(g, t, a, p, d) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(p, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
function dest(pos, vol, far = 60) {
  const g = C.createGain(); if (!pos) { g.gain.value = vol; g.connect(sfx); return g; }
  const dx = pos[0] - lis.x, dz = pos[1] - lis.z, d = Math.hypot(dx, dz); if (d > far) return null;
  g.gain.value = vol / (1 + d * d / 90); const p = C.createStereoPanner(), a = Math.atan2(dx, dz) - lis.yaw; p.pan.value = clamp(-Math.sin(a) * Math.min(1, d / 6), -1, 1) * .85;
  if (d > 14) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 9000 / (1 + d / 16); g.connect(f); f.connect(p); } else g.connect(p); p.connect(sfx); if (d > 5) p.connect(rev); return g;
}
function nz(o, t, { f = 1000, q = 1, type = 'bandpass', a = .002, p = 1, d = .1, f1 }) { const s = C.createBufferSource(); s.buffer = noise; s.loop = true; const b = C.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); if (f1) b.frequency.exponentialRampToValueAtTime(f1, t + a + d); b.Q.value = q; const g = C.createGain(); env(g, t, a, p, d); s.connect(b); b.connect(g); g.connect(o); s.start(t, rnd(1.5)); s.stop(t + a + d + .05); }
function tone(o, t, { f = 440, f1, type = 'sine', a = .002, p = .5, d = .2 }) { const s = C.createOscillator(); s.type = type; s.frequency.setValueAtTime(f, t); if (f1) s.frequency.exponentialRampToValueAtTime(f1, t + a + d); const g = C.createGain(); env(g, t, a, p, d); s.connect(g); g.connect(o); s.start(t); s.stop(t + a + d + .05); }
const gate = (k, ms) => { const n = performance.now(); if (n - (last[k] || 0) < ms) return true; last[k] = n; return false; };

export const snd = {
  hoof(pos, v = 1, hard) { if (!C || gate('hoof', 18)) return; const o = dest(pos, .30 * v, 45); if (!o) return; const t = C.currentTime; tone(o, t, { f: rnd(78, 105), f1: 42, p: .9, d: .09 }); nz(o, t, { f: hard ? 1900 : 420, q: .8, p: hard ? .6 : .55, d: .05 }); },
  step(pos, v = 1) { if (!C || gate('step', 40)) return; const o = dest(pos, .10 * v, 18); if (!o) return; nz(o, C.currentTime, { f: rnd(500, 900), q: .7, p: .6, d: .06 }); },
  swing(pos, v = 1) { if (!C || gate('sw', 30)) return; const o = dest(pos, .30 * v, 30); if (!o) return; nz(o, C.currentTime, { f: 480, f1: 2300, q: 1.3, a: .07, p: .8, d: .13 }); },
  clang(pos, v = 1) { if (!C || gate('cl', 25)) return; const o = dest(pos, .40 * v, 70); if (!o) return; const t = C.currentTime, b = rnd(620, 1250); for (const [m, p, d] of [[1, .30, .5], [2.32, .26, .34], [3.61, .20, .24], [5.2, .16, .15], [7.3, .10, .09]]) tone(o, t, { f: b * m * rnd(.99, 1.01), p, d: d * rnd(.7, 1.2), type: 'triangle' }); nz(o, t, { f: 5200, q: .6, type: 'highpass', p: .55, d: .035 }); },
  shield(pos, v = 1) { if (!C || gate('sh', 25)) return; const o = dest(pos, .50 * v, 60); if (!o) return; const t = C.currentTime; tone(o, t, { f: rnd(150, 210), f1: 80, p: .9, d: .13, type: 'triangle' }); nz(o, t, { f: 900, q: 1, p: .7, d: .07 }); },
  flesh(pos, v = 1) { if (!C || gate('fl', 25)) return; const o = dest(pos, .50 * v, 40); if (!o) return; const t = C.currentTime; nz(o, t, { f: 340, q: .7, p: .9, d: .11, f1: 160 }); nz(o, t + .015, { f: 1500, q: 1.4, p: .35, d: .06 }); tone(o, t, { f: 95, f1: 45, p: .6, d: .1 }); },
  bow(pos, v = 1) { if (!C || gate('bw', 25)) return; const o = dest(pos, .42 * v, 45); if (!o) return; const t = C.currentTime; tone(o, t, { f: 170, f1: 88, p: .6, d: .12, type: 'triangle' }); nz(o, t, { f: 1500, f1: 600, q: 1, p: .55, d: .09 }); },
  draw() { if (!C) return; const o = dest(null, .12), t = C.currentTime; for (let i = 0; i < 7; i++) nz(o, t + i * .075 + rnd(.03), { f: rnd(500, 900), q: 7, p: .7, d: .03 }); },
  whiz(pos) { if (!C || gate('wz', 60)) return; const o = dest(pos, .28, 25); if (!o) return; nz(o, C.currentTime, { f: 3000, f1: 1100, q: 3, a: .05, p: .7, d: .16 }); },
  thunk(pos, v = 1) { if (!C || gate('th', 30)) return; const o = dest(pos, .35 * v, 35); if (!o) return; const t = C.currentTime; tone(o, t, { f: 230, f1: 120, p: .7, d: .06 }); nz(o, t, { f: 700, q: 1.2, p: .5, d: .04 }); },
  boom(pos, v = 1) { if (!C) return; const o = dest(pos, .9 * v, 320); if (!o) return; const t = C.currentTime; tone(o, t, { f: 72, f1: 26, p: 1, d: .6 }); nz(o, t, { f: 260, f1: 70, q: .5, type: 'lowpass', p: 1, d: .8 }); nz(o, t + .05, { f: 1600, q: .5, p: .3, d: .5 }); },
  ram(pos) { if (!C) return; const o = dest(pos, 1, 260); if (!o) return; const t = C.currentTime; tone(o, t, { f: 90, f1: 38, p: 1, d: .32 }); nz(o, t, { f: 420, q: .6, p: .8, d: .14 }); },
  cry(pos, v = 1, pain) { if (!C || gate(pain ? 'pain' : 'cry', pain ? 70 : 110)) return; const o = dest(pos, .16 * v, 55); if (!o) return; const t = C.currentTime, f = rnd(105, 175), s = C.createOscillator(), g = C.createGain(), d = pain ? rnd(.22, .5) : rnd(.5, 1.1); s.type = 'sawtooth'; s.frequency.setValueAtTime(f * (pain ? 1.5 : 1), t); s.frequency.linearRampToValueAtTime(f * (pain ? 1.9 : 1.6), t + d * .25); s.frequency.linearRampToValueAtTime(f * (pain ? .8 : 1.1), t + d); env(g, t, .03, .9, d); for (const [ff, q, a] of [[rnd(620, 820), 6, 1], [rnd(1080, 1350), 8, .6], [2500, 8, .25]]) { const b = C.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; const k = C.createGain(); k.gain.value = a; s.connect(b); b.connect(k); k.connect(g); } g.connect(o); s.start(t); s.stop(t + d + .1); nz(o, t, { f: 1900, q: .8, a: .03, p: .22, d }); },
  neigh(pos, v = 1) { if (!C || gate('ne', 500)) return; const o = dest(pos, .16 * v, 70); if (!o) return; const t = C.currentTime, s = C.createOscillator(), g = C.createGain(), l = C.createOscillator(), lg = C.createGain(); s.type = 'sawtooth'; s.frequency.setValueAtTime(700, t); s.frequency.linearRampToValueAtTime(1250, t + .15); s.frequency.exponentialRampToValueAtTime(420, t + 1); l.frequency.value = 13; lg.gain.value = 110; l.connect(lg); lg.connect(s.frequency); env(g, t, .06, .7, .95); const b = C.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 1600; b.Q.value = 1.1; s.connect(b); b.connect(g); g.connect(o); s.start(t); l.start(t); s.stop(t + 1.1); l.stop(t + 1.1); },
  horn(v = 1) { if (!C || gate('horn', 900)) return; const o = dest(null, .24 * v), t = C.currentTime; for (const [f, a, d] of [[146.8, 0, .55], [220, .5, 1.5]]) for (const k of [1, 2, 3, 4]) tone(o, t + a, { f: f * k * rnd(.998, 1.002), p: .5 / k, a: .07, d, type: k < 3 ? 'sawtooth' : 'sine' }); o.connect(rev); },
  ui() { if (!C) return; const o = dest(null, .10), t = C.currentTime; nz(o, t, { f: 1300, q: 2, p: .6, d: .035 }); tone(o, t, { f: 320, f1: 240, p: .3, d: .05, type: 'triangle' }); },
  coin() { if (!C) return; const o = dest(null, .12), t = C.currentTime; for (let i = 0; i < 4; i++) for (const m of [1, 1.51]) tone(o, t + i * .055 + rnd(.02), { f: rnd(2300, 3300) * m, p: .3, d: .10 }); },
  page() { if (!C) return; const o = dest(null, .16); nz(o, C.currentTime, { f: 2600, f1: 1100, q: .6, a: .05, p: .6, d: .18 }); },
  thunder() { if (!C) return; const o = dest(null, .5), t = C.currentTime; nz(o, t, { f: 150, f1: 50, q: .4, type: 'lowpass', a: .08, p: 1, d: 3 }); },
};

// ---------------------------------------------------------------- ortam uğultusu
function loop(f, q, type) { const s = C.createBufferSource(); s.buffer = noise; s.loop = true; const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = C.createGain(); g.gain.value = 0; s.connect(b); b.connect(g); g.connect(sfx); s.start(); return { s, g, b }; }
export function ambience(o) { // {wind, crowd, rain, gallop}
  if (!C) return; if (!amb.wind) { amb.wind = loop(320, .5, 'lowpass'); amb.crowd = loop(620, .9, 'bandpass'); amb.rain = loop(3200, .4, 'highpass'); amb.rush = loop(800, .6, 'bandpass'); }
  const t = C.currentTime, s = (k, v) => amb[k].g.gain.setTargetAtTime(v || 0, t, .35); s('wind', (o.wind || 0) * (.10 + .04 * Math.sin(t * .4))); s('crowd', (o.crowd || 0) * (.15 + .05 * Math.sin(t * 2.3))); s('rain', (o.rain || 0) * .06); s('rush', (o.rush || 0) * .10);
}

// ---------------------------------------------------------------- müzik: davul + kopuz + ney, usule göre üretilir
const MODE = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16], DORI = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15];
let M = { k: null, n: 0, next: 0, mel: 4, id: 0 };
export function music(kind) { if (M.k === kind) return; M.k = kind; if (!C) return; clearInterval(M.id); M.next = C.currentTime + .15; M.n = 0; if (kind) M.id = setInterval(sched, 90); }
function drum(t, big, p) { const g = C.createGain(); g.gain.value = p; g.connect(mus); g.connect(rev); if (big) { tone(g, t, { f: 98, f1: 46, p: 1, d: .38 }); nz(g, t, { f: 240, q: .6, p: .4, d: .05 }); } else { tone(g, t, { f: 260, f1: 190, p: .35, d: .07 }); nz(g, t, { f: 1900, q: .8, p: .5, d: .05 }); } }
function pluck(t, f, p, d = .9) { const g = C.createGain(); g.gain.value = p; g.connect(mus); g.connect(rev); for (const [m, a, k] of [[1, .6, 1], [2, .36, .6], [3, .22, .4], [4.01, .12, .25], [5.02, .07, .16]]) tone(g, t, { f: f * m, p: a, d: d * k, type: m === 1 ? 'triangle' : 'sine' }); nz(g, t, { f: f * 5, q: 3, p: .25, d: .02 }); }
function reed(t, f, p, d) { const g = C.createGain(); g.gain.value = p; g.connect(mus); g.connect(rev); for (const [m, a] of [[1, .6], [2, .16], [3, .07]]) tone(g, t, { f: f * m, p: a, a: .12, d }); nz(g, t, { f: f * 3, q: 2, a: .1, p: .10, d }); }
function sched() {
  if (!C || C.state !== 'running') return; if (M.next < C.currentTime - 1) M.next = C.currentTime + .1;
  while (M.next < C.currentTime + .28) {
    const t = M.next, n = M.n++, k = M.k; if (k === 'savas') {
      const st = .148, b = n % 16; M.next += st; if ([0, 3, 6, 10, 12].includes(b)) drum(t, true, b === 0 ? .95 : .6); if ([2, 5, 8, 9, 13, 14, 15].includes(b)) drum(t, false, .32); const bar = Math.floor(n / 16) % 8; if (bar >= 2 && b % 2 === 0 && Math.random() < .68) { M.mel = clamp(M.mel + pick([-2, -1, -1, 0, 1, 1, 2]), 0, 9); pluck(t, 146.8 * Math.pow(2, MODE[M.mel] / 12), .30, .35); } if (b === 0 && bar % 2 === 0) reed(t, 73.4, .5, st * 15); if (bar >= 6 && b % 8 === 0) reed(t, 293.7 * Math.pow(2, MODE[pick([0, 2, 3, 4])] / 12), .22, st * 7);
    } else {
      const st = k === 'menu' ? .42 : .36, b = n % 10; M.next += st; if (b === 0 && k !== 'menu') drum(t, true, .30); if ((b === 4 || b === 7) && k !== 'menu') drum(t, false, .12); const ph = Math.floor(n / 20) % 4; if (Math.random() < (ph === 3 ? .2 : .6)) { M.mel = clamp(M.mel + pick([-2, -1, -1, 0, 1, 1, 2]) + (M.mel > 7 ? -1 : 0), 0, 9); pluck(t, 146.8 * Math.pow(2, DORI[M.mel] / 12), .26, 1.6); } if (b === 0) { pluck(t, 73.4, .28, 2.4); if (ph % 2) reed(t, 293.7 * Math.pow(2, DORI[pick([0, 2, 3, 4, 6])] / 12), .16, st * 7); }
    }
  }
}
