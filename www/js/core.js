// Ortak yardımcılar: matematik, rastgelelik, gürültü, ayarlar, kayıt.
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export const wrapA = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const dampA = (a, b, k, dt) => a + wrapA(b - a) * (1 - Math.exp(-k * dt));
export const hyp = Math.hypot;

export function mulberry(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const rint = (a, b) => Math.floor(rnd(a, b + 1));
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const chance = p => Math.random() < p;

// 2B gradyan gürültüsü
export class Noise2 {
  constructor(seed = 1) {
    const r = mulberry(seed);
    this.p = new Uint8Array(512);
    const q = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = q[i & 255];
    this.gx = new Float32Array(256); this.gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const a = r() * TAU; this.gx[i] = Math.cos(a); this.gy[i] = Math.sin(a); }
  }
  at(x, y) {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, p = this.p;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const xi = X & 255, yi = Y & 255;
    const a = p[p[xi] + yi], b = p[p[xi + 1] + yi], c = p[p[xi] + yi + 1], d = p[p[xi + 1] + yi + 1];
    const gx = this.gx, gy = this.gy;
    const n0 = gx[a] * fx + gy[a] * fy, n1 = gx[b] * (fx - 1) + gy[b] * fy;
    const n2 = gx[c] * fx + gy[c] * (fy - 1), n3 = gx[d] * (fx - 1) + gy[d] * (fy - 1);
    return 1.5 * ((n0 * (1 - u) + n1 * u) * (1 - v) + (n2 * (1 - u) + n3 * u) * v);
  }
  fbm(x, y, o = 4, g = .5) { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { s += a * this.at(x, y); t += a; a *= g; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return s / t; }
  ridge(x, y, o = 4, g = .5) { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) { const n = 1 - Math.abs(this.at(x, y)) * 1.6; s += a * n * n; t += a; a *= g; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return s / t; }
}

// ---- Kalite kademeleri
export const TIERS = {
  dusuk: { ad: 'Düşük', pr: .75, tex: 512, shadow: 1024, shadowR: 34, grass: 3500, trees: .45, units: 56, post: 0, msaa: 0, lod: .55, terra: 0, map: .6 },
  orta: { ad: 'Orta', pr: 1, tex: 512, shadow: 1536, shadowR: 42, grass: 11000, trees: .7, units: 90, post: 1, msaa: 0, lod: .85, terra: 1, map: .8 },
  yuksek: { ad: 'Yüksek', pr: 1.5, tex: 1024, shadow: 2048, shadowR: 52, grass: 24000, trees: 1, units: 130, post: 1, msaa: 4, lod: 1.2, terra: 1, map: 1 },
  ultra: { ad: 'Ultra', pr: 2, tex: 1024, shadow: 4096, shadowR: 64, grass: 46000, trees: 1.25, units: 190, post: 1, msaa: 4, lod: 1.8, terra: 1, map: 1 },
};
const SKEY = 'ucbeyi.ayar.v1';
export const settings = Object.assign({ tier: null, dyn: true, fps: 60, ses: .8, muzik: .5, hassas: 1, nisan: true, kan: true, titresim: true, solak: false }, read(SKEY) || {});
export const Q = {};
export function applyTier(t) { settings.tier = t; Object.assign(Q, TIERS[t]); Q.tier = t; saveSettings(); }
export function saveSettings() { write(SKEY, settings); }
export function guessTier(gl) {
  const mob = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
  let r = '';
  try { const e = gl.getExtension('WEBGL_debug_renderer_info'); r = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; } catch { /* yok */ }
  const mem = navigator.deviceMemory || (mob ? 4 : 8), cpu = navigator.hardwareConcurrency || 4;
  if (!mob) return /RTX|RX [67]|Apple M/i.test(r) ? 'ultra' : /Intel|SwiftShader|Basic/i.test(r) ? 'orta' : 'yuksek';
  if (/Apple GPU/i.test(r)) return cpu >= 6 ? 'yuksek' : 'orta';
  const ad = /Adreno.*?(\d{3})/i.exec(r);
  if (ad) return +ad[1] >= 730 ? 'yuksek' : +ad[1] >= 618 ? 'orta' : 'dusuk';
  if (/Mali-G7[18]|Mali-G[6-9]\d\d|Immortalis|Xclipse/i.test(r)) return 'yuksek';
  return mem >= 6 && cpu >= 8 ? 'orta' : 'dusuk';
}
export function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
export function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
export function vibrate(ms) { if (settings.titresim) try { navigator.vibrate?.(ms); } catch { /* yok */ } }

export const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
export const fmt = n => Math.round(n).toLocaleString('tr-TR');
