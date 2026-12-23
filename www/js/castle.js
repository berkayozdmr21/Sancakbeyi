// Kale, şehir, köy, çadır ve kuşatma makineleri. Geometri + çarpışma + yürünebilir zeminler.
import * as THREE from 'three';
import { LY } from './assets.js';
import { clamp, lerp, mulberry, TAU } from './core.js';
import { Geo, archMaterial } from './terrain.js';
import { flag } from './arma.js';

export const WH = 7.4;                       // sur yürüyüş yolu yüksekliği
const R = 50, N = 8, AP = R * Math.cos(Math.PI / N), EL = 2 * R * Math.sin(Math.PI / N);
export const GATE_Z = AP, CASTLE_R = R;
const DARK = [.05, .045, .04], ST = [1.0, .97, .92], ST2 = [1.12, 1.08, 1.0], WD = [.80, .68, .56], WD2 = [.52, .42, .34];

/** Dikdörtgen katı: y < üst-0.9 ise iter, üstündeyse zemin olur */
export class Solids {
  constructor() { this.a = []; this.grid = new Map(); this.big = []; }
  add(x, z, w, d, r, h0, h1 = h0, o = {}) {
    const s = { x, z, w: w / 2, d: d / 2, c: Math.cos(r), s: Math.sin(r), h0, h1, y0: o.y0 ?? -1e9, walk: o.walk || false, off: false, tag: o.tag || '', rad: Math.hypot(w, d) / 2 };
    this.a.push(s); this.put(s, s.rad); return s;
  }
  circle(x, z, r, h, o = {}) { const s = { x, z, r, h0: h, h1: h, y0: o.y0 ?? -1e9, circ: true, off: false, tag: o.tag || '', rad: r }; this.a.push(s); this.put(s, r); return s; }
  put(s, r) { const c = 12; for (let i = Math.floor((s.x - r - 1.5) / c); i <= Math.floor((s.x + r + 1.5) / c); i++) for (let j = Math.floor((s.z - r - 1.5) / c); j <= Math.floor((s.z + r + 1.5) / c); j++) { const k = (i + 500) * 1000 + j + 500; let l = this.grid.get(k); if (!l) this.grid.set(k, l = []); l.push(s); } }
  near(x, z) { return this.grid.get((Math.floor(x / 12) + 500) * 1000 + Math.floor(z / 12) + 500); }
  /** p:{x,y,z} yarıçap r — itilirse çarpma normalini döndürür */
  push(p, r) {
    const l = this.near(p.x, p.z); if (!l) return null; let hit = null;
    for (const s of l) {
      if (s.off || p.y + 1.6 < s.y0) continue; const dx = p.x - s.x, dz = p.z - s.z;
      if (s.circ) { const d2 = dx * dx + dz * dz, m = s.r + r; if (d2 >= m * m || p.y > s.h0 - .9) continue; const d = Math.sqrt(d2) || .01; p.x = s.x + dx / d * m; p.z = s.z + dz / d * m; hit = [dx / d, dz / d, s]; continue; }
      const u = dx * s.c - dz * s.s, v = dx * s.s + dz * s.c, au = s.w + r - Math.abs(u), av = s.d + r - Math.abs(v); if (au <= 0 || av <= 0) continue;
      const top = lerp(s.h0, s.h1, clamp((u / s.w + 1) / 2)); if (p.y > top - .9) continue;
      let nu = 0, nv = 0; if (au < av) nu = Math.sign(u) || 1; else nv = Math.sign(v) || 1; const nx = nu * s.c + nv * s.s, nz = -nu * s.s + nv * s.c, k = Math.min(au, av);
      p.x += nx * k; p.z += nz * k; hit = [nx, nz, s];
    }
    return hit;
  }
  floor(x, z, y, g) {
    const l = this.near(x, z); if (!l) return g;
    for (const s of l) { if (!s.walk || s.off) continue; const dx = x - s.x, dz = z - s.z, u = dx * s.c - dz * s.s, v = dx * s.s + dz * s.c; if (Math.abs(u) > s.w || Math.abs(v) > s.d) continue; const t = lerp(s.h0, s.h1, (u / s.w + 1) / 2); if (y >= t - .9 && t > g) g = t; }
    return g;
  }
  /** Ok/taş için nokta testi */
  inside(x, y, z) {
    const l = this.near(x, z); if (!l) return null;
    for (const s of l) { if (s.off || y < s.y0) continue; const dx = x - s.x, dz = z - s.z; if (s.circ) { if (dx * dx + dz * dz < s.r * s.r && y < s.h0) return s; continue; } const u = dx * s.c - dz * s.s, v = dx * s.s + dz * s.c; if (Math.abs(u) < s.w && Math.abs(v) < s.d && y < lerp(s.h0, s.h1, (u / s.w + 1) / 2)) return s; }
    return null;
  }
}

// ---------------------------------------------------------------- parça yapıcılar
export const loc = (x, z, r) => (a, b) => [x + a * Math.cos(r) + b * Math.sin(r), z - a * Math.sin(r) + b * Math.cos(r)];
function merlons(G, x, z, len, r, y, ly, off, col = ST) {
  const L = loc(x, z, r), n = Math.max(1, Math.round(len / 1.75)), st = len / n;
  const [px, pz] = L(0, off); G.box(px, y - .36, pz, len, 1.08, .46, r, ly, { col, aoB: .7, noBottom: false });
  for (let i = 0; i < n; i++) { const [mx, mz] = L(-len / 2 + st * (i + .5), off); G.box(mx, y + .72, mz, st * .58, .82, .46, r, ly, { col, aoB: .95 }); G.box(mx, y + 1.54, mz, st * .66, .12, .56, r, ly, { col: ST2, aoB: 1 }); }
}
function wall(G, x, z, len, r, gy) {
  const L = loc(x, z, r); // yerel +z = dışarı
  G.box(x, gy - 2.5, z, len, WH + 2.5, 2.6, r, LY.duvar, { col: ST, top: LY.cakil, aoB: .4 });
  const [tx, tz] = L(0, .55); G.box(tx, gy - 2.5, tz, len, 4.4, 2.5, r, LY.duvar, { col: [.92, .89, .84], aoB: .35, ts: 0 });
  const [cx, cz] = L(0, .12); G.box(cx, gy + WH - .62, cz, len, .30, 3.0, r, LY.duvar, { col: ST2, aoB: .5, noBottom: false });
  const n = Math.round(len / 1.5); for (let i = 0; i < n; i++) { const [a, b] = L(-len / 2 + len / n * (i + .5), 1.42); G.box(a, gy + WH - 1.15, b, .34, .55, .42, r, LY.duvar, { col: ST2, aoB: .5, noBottom: false }); }
  merlons(G, x, z, len, r, gy + WH, LY.duvar, 1.36);
}
function slit(G, x, y, z, r, w = .22, h = 1.1) { const L = loc(x, z, r), a = L(-w / 2, 0), b = L(w / 2, 0); G.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]], [[0, 0], [.1, 0], [.1, .3], [0, .3]], LY.ahsap, DARK); }
function tower(G, x, z, r, h, gy, roof) {
  G.lathe(x, gy - 2.5, z, [[r * 1.16, 0], [r * 1.02, 4.5], [r, 4.6], [r * .985, h + 1.7], [r * 1.10, h + 2.35], [r * 1.10, h + 2.5], [r * .82, h + 2.5], [0, h + 2.5]], 22, LY.duvar, { col: ST });
  const y = gy + h, n = 11, R1 = r * 1.03;
  for (let i = 0; i < n; i++) { const a = i / n * TAU, wd = TAU * R1 / n; G.box(x + Math.sin(a) * R1, y - .1, z + Math.cos(a) * R1, wd * 1.02, .80, .44, a, LY.duvar, { col: ST, aoB: .8, noBottom: false }); G.box(x + Math.sin(a) * R1, y + .7, z + Math.cos(a) * R1, wd * .56, .85, .44, a, LY.duvar, { col: ST2, aoB: .95 }); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .3; slit(G, x + Math.sin(a) * r * 1.012, y - 2.8, z + Math.cos(a) * r * 1.012, a); }
  if (roof) { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; G.box(x + Math.sin(a) * r * .8, y, z + Math.cos(a) * r * .8, .22, 2.7, .22, a, LY.ahsap, { col: WD2, s: 1.6 }); } G.lathe(x, y + 2.5, z, [[r * 1.22, 0], [r * .62, 2.5], [.10, 5.6], [0, 5.9]], 18, LY.kiremit, { s: 2.4, ao0: .85 }); G.lathe(x, y + 2.47, z, [[0, .02], [r * 1.235, 0]], 18, LY.ahsap, { col: WD2, s: 2 }); }
}
function arch(G, x, z, r, w, ys, yt, dep, gy, col) { // kapı kemeri
  const L = loc(x, z, r), n = 10, q = w / 2;
  for (let s = 0; s < 2; s++) {
    const o = (s ? -1 : 1) * dep / 2;
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI * i / n, a1 = Math.PI * (i + 1) / n, P = (a, top) => { const [X, Z] = L(Math.cos(a) * q, o); return [X, gy + (top ? yt : ys + Math.sin(a) * q), Z]; }, A0 = P(a0), A1 = P(a1), B1 = P(a1, 1), B0 = P(a0, 1), uv = p => [(p[0] + p[2]) / 3.2, -p[1] / 3.2];
      if (s) G.quad(A1, A0, B0, B1, [uv(A1), uv(A0), uv(B0), uv(B1)], LY.duvar, col); else G.quad(A0, A1, B1, B0, [uv(A0), uv(A1), uv(B1), uv(B0)], LY.duvar, col);
      if (!s) { const [x0, z0] = L(Math.cos(a0) * q, -dep / 2), [x1, z1] = L(Math.cos(a1) * q, -dep / 2), y0 = gy + ys + Math.sin(a0) * q, y1 = gy + ys + Math.sin(a1) * q; G.quad(A1, A0, [x0, y0, z0], [x1, y1, z1], [[i * .2, 0], [i * .2 + .2, 0], [i * .2 + .2, dep / 3], [i * .2, dep / 3]], LY.duvar, [.7, .68, .64], [.6, .6, .6, .6]); }
    }
  }
}
export function hipRoof(G, x, y, z, w, d, h, r, ov, ly = LY.kiremit, col = [1, 1, 1], gable = false) {
  const L = loc(x, z, r), W = w / 2 + ov, D = d / 2 + ov, rl = gable ? W : Math.max(.05, W - D * .95), P = (a, b, c) => { const [X, Z] = L(a, c); return [X, y + b, Z]; }, s = 2.3, sl = Math.hypot(h, D) / s;
  G.quad(P(-W, 0, D), P(W, 0, D), P(rl, h, 0), P(-rl, h, 0), [[0, 0], [2 * W / s, 0], [(W + rl) / s, -sl], [(W - rl) / s, -sl]], ly, col, [.9, .9, 1, 1]);
  G.quad(P(W, 0, -D), P(-W, 0, -D), P(-rl, h, 0), P(rl, h, 0), [[0, 0], [2 * W / s, 0], [(W + rl) / s, -sl], [(W - rl) / s, -sl]], ly, col, [.9, .9, 1, 1]);
  if (gable) { const q = LY.siva; G.tri(P(W - ov, 0, D - ov), P(W - ov, 0, -D + ov), P(W - ov, h * .94, 0), [[0, 0], [d / 3, 0], [d / 6, -h / 3]], q, [.95, .9, .82]); G.tri(P(-W + ov, 0, -D + ov), P(-W + ov, 0, D - ov), P(-W + ov, h * .94, 0), [[0, 0], [d / 3, 0], [d / 6, -h / 3]], q, [.95, .9, .82]); }
  else { G.tri(P(W, 0, D), P(W, 0, -D), P(rl, h, 0), [[0, 0], [2 * D / s, 0], [D / s, -sl]], ly, col); G.tri(P(-W, 0, -D), P(-W, 0, D), P(-rl, h, 0), [[0, 0], [2 * D / s, 0], [D / s, -sl]], ly, col); }
  G.quad(P(-W, -.02, -D), P(W, -.02, -D), P(W, -.02, D), P(-W, -.02, D), [[0, 0], [w, 0], [w, d], [0, d]], LY.ahsap, WD2, [.4, .4, .4, .4]);
}
function windowAt(G, L, r, a, b, y, side, w = .7, h = 1.05) { // side: 0 +z,1 +x,2 -z,3 -x
  const rr = r + side * Math.PI / 2, [x, z] = L(a, b);
  G.box(x, y, z, w + .22, h + .22, .10, rr, LY.ahsap, { col: WD, s: 1.4 }); const M = loc(x, z, rr), p = M(-w / 2, .056), q = M(w / 2, .056);
  G.quad([p[0], y + .11, p[1]], [q[0], y + .11, q[1]], [q[0], y + .11 + h, q[1]], [p[0], y + .11 + h, p[1]], [[0, 0], [.1, 0], [.1, .1], [0, .1]], LY.ahsap, DARK);
  for (let i = -1; i <= 1; i++) { const [bx, bz] = M(i * w * .27, .07); G.box(bx, y + .11, bz, .05, h, .04, rr, LY.ahsap, { col: WD, s: 1 }); }
}
export function house(G, S, x, z, r, gy, style, rn) {
  const w = lerp(6, 9.5, rn()), d = lerp(5, 7, rn()), L = loc(x, z, r), tone = lerp(.86, 1.06, rn()), pl = [[1.0, .93, .80], [.98, .82, .66], [.93, .90, .86], [.86, .76, .62]][Math.floor(rn() * 4)].map(v => v * tone);
  if (style === 'col') { // düz damlı kerpiç
    const h = rn() < .4 ? 5.6 : 3.4, c = [.98 * tone, .80 * tone, .58 * tone]; G.box(x, gy - 1, z, w, h + 1, d, r, LY.siva, { col: c, ts: .02 }); for (const s of [-1, 1]) { const [a, b] = L(0, s * (d / 2 - .15)); G.box(a, gy + h, b, w * .98, .55, .3, r, LY.siva, { col: c }); const [e, f] = L(s * (w / 2 - .15), 0); G.box(e, gy + h, f, .3, .55, d * .98, r, LY.siva, { col: c }); }
    for (let i = 0; i < 6; i++) { const [a, b] = L(-w / 2 + (i + .5) * w / 6, d / 2 + .1); G.box(a, gy + h - .45, b, .14, .14, .55, r, LY.ahsap, { col: WD2, noBottom: false }); }
    windowAt(G, L, r, w * .28, d / 2 * .985, gy + 1.5, 0, .5, .7); windowAt(G, L, r, -w * .3, d / 2 * .98, gy + h - 1.5, 0, .5, .7); windowAt(G, L, r, w / 2 * .985, 0, gy + 1.6, 1, .5, .7);
    const [dx, dz] = L(-w * .05, d / 2); G.box(dx, gy - .1, dz, 1.15, 2.1, .14, r, LY.ahsap, { col: WD2, s: 1.5 });
  } else if (style === 'bozkir' && rn() < .62) { yurt(G, x, z, gy, lerp(2.6, 3.7, rn()), pl, r); S.circle(x, z, 3.4, gy + 3); return 4; }
  else {
    const two = rn() < .62, h0 = 2.7, h = two ? 5.3 : 3.0;
    G.box(x, gy - 1.2, z, w, h0 + 1.2, d, r, LY.duvar, { col: [1.05, 1, .92], s: 2.6, aoB: .45 });
    if (two) {
      const ov = .55; G.box(x, gy + h0, z, w + ov * 2 * .6, .2, d + ov * 2, r, LY.ahsap, { col: WD2, noBottom: false }); G.box(x, gy + h0 + .2, z, w + ov, h - h0 - .2, d + ov * 1.7, r, LY.siva, { col: pl });
      const W2 = (w + ov) / 2, D2 = (d + ov * 1.7) / 2; for (const s of [-1, 1]) for (const k of [-1, -.34, .34, 1]) { const [a, b] = L(k * (W2 - .07), s * (D2 + .01)); G.box(a, gy + h0 + .2, b, .16, h - h0 - .2, .08, r, LY.ahsap, { col: WD2, s: 1.4 }); }
      for (const s of [-1, 1]) { const [a, b] = L(0, s * (D2 + .01)); G.box(a, gy + h - .18, b, W2 * 2, .16, .1, r, LY.ahsap, { col: WD2 }); for (const k of [-.66, 0, .66]) windowAt(G, L, r, k * W2, s * (D2 + .01), gy + h0 + .85, s > 0 ? 0 : 2, .62, 1.0); }
      for (const s of [-1, 1]) windowAt(G, L, r, s * (W2 + .01), 0, gy + h0 + .85, s > 0 ? 1 : 3, .62, 1.0);
      hipRoof(G, x, gy + h, z, w + ov, d + ov * 1.7, 1.9, r, .7);
    } else { G.box(x, gy + h0, z, w, h - h0, d, r, LY.siva, { col: pl }); windowAt(G, L, r, w * .28, d / 2 + .01, gy + 1.1, 0); windowAt(G, L, r, -w * .32, d / 2 + .01, gy + 1.1, 0); windowAt(G, L, r, w / 2 + .01, 0, gy + 1.1, 1); hipRoof(G, x, gy + h, z, w, d, 2.0, r, .55, LY.kiremit, [1, 1, 1], rn() < .5); }
    const [dx, dz] = L(0, d / 2 + .02); G.box(dx, gy - .1, dz, 1.35, 2.25, .16, r, LY.ahsap, { col: [.62, .45, .32], s: 1.5 }); const [cx, cz] = L(w * .3, -d * .2); G.box(cx, gy + h, cz, .6, 2.6, .6, r, LY.duvar, { col: ST2, s: 2 });
  }
  S.add(x, z, w + .6, d + .6, r, gy + 5); return Math.max(w, d) * .62;
}
export function yurt(G, x, z, gy, r, col, a) {
  const c = [.96, .92, .84]; G.lathe(x, gy - .3, z, [[r, 0], [r * 1.02, 1.95], [r * .97, 2.05]], 18, LY.siva, { col: c }); G.lathe(x, gy + 1.7, z, [[r * 1.05, 0], [r * .72, .95], [r * .28, 1.55], [r * .16, 1.62]], 18, LY.siva, { col: [c[0] * .96, c[1] * .95, c[2] * .92] });
  G.lathe(x, gy + 3.3, z, [[r * .19, 0], [r * .17, .16], [0, .2]], 10, LY.ahsap, { col: WD2 }); for (const y of [.55, 1.25]) G.lathe(x, gy + y, z, [[r * 1.03, 0], [r * 1.035, .12]], 18, LY.siva, { col: [.55, .13, .10] });
  G.box(x + Math.sin(a) * r, gy - .1, z + Math.cos(a) * r, 1.05, 1.75, .3, a, LY.ahsap, { col: [.60, .24, .16], s: 1.4 });
}
export function tent(G, x, z, gy, r, col, big = 1) { // sefer çadırı
  const L = loc(x, z, r), w = 2.1 * big, d = 2.7 * big, h = 2.5 * big, P = (a, b, c) => { const [X, Z] = L(a, c); return [X, gy + b, Z]; };
  for (const s of [-1, 1]) { const q = [P(s * w, 0, s * d), P(s * w, 0, -s * d), P(0, h, -s * d), P(0, h, s * d)]; G.quad(...q, [[0, 0], [2, 0], [2, -1.2], [0, -1.2]], LY.siva, col, [.6, .6, 1, 1]); G.quad(q[1], q[0], q[3], q[2], [[0, 0], [2, 0], [2, -1.2], [0, -1.2]], LY.siva, col.map(v => v * .4)); }
  G.tri(P(w, 0, -d), P(-w, 0, -d), P(0, h, -d), [[0, 0], [1.6, 0], [.8, -1]], LY.siva, col); G.tri(P(-w * .95, 0, d), P(-w * .16, 0, d), P(0, h, d), [[0, 0], [1, 0], [1, -1]], LY.siva, col); G.tri(P(w * .16, 0, d), P(w * .95, 0, d), P(0, h, d), [[0, 0], [1, 0], [0, -1]], LY.siva, col);
  for (const s of [-1, 1]) { const [a, b] = L(0, s * d); G.box(a, gy, b, .1, h + .35, .1, r, LY.ahsap, { col: WD, s: 1 }); }
}
function temple(G, S, x, z, r, gy, col) {
  const L = loc(x, z, r); G.box(x, gy - 1, z, 12, 7, 12, r, LY.duvar, { col: ST2, aoB: .45 }); G.box(x, gy + 6, z, 12.6, .4, 12.6, r, LY.duvar, { col: ST2, noBottom: false });
  G.lathe(x, gy + 6.4, z, [[4.9, 0], [4.9, 1.5], [5.2, 1.6], [5.0, 1.9], [4.7, 3.2], [3.8, 4.7], [2.2, 5.9], [.5, 6.5], [.14, 6.8], [.10, 8.0], [0, 8.1]], 26, LY.siva, { col, s: 4 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; slit(G, x + Math.sin(a) * 4.93, gy + 6.6, z + Math.cos(a) * 4.93, a, .6, 1.0); } for (const s of [0, 1, 2, 3]) for (const k of [-3.4, 0, 3.4]) { const rr = r + s * Math.PI / 2, M = loc(x, z, rr), [a, b] = M(k, 6.02); if (s || k) windowAt(G, M, rr, k, 6.02, gy + 2.2, 0, .9, 1.8); else G.box(a, gy - .1, b, 2, 3.4, .2, rr, LY.ahsap, { col: [.5, .35, .25], s: 1.5 }); }
  const [mx, mz] = L(7.6, 5); G.lathe(mx, gy - 1, mz, [[1.5, 0], [1.5, 5], [1.12, 6], [1.05, 17], [1.65, 17.8], [1.65, 18.7], [1.5, 18.7], [.92, 18.8], [.88, 22], [1.1, 22.1], [.06, 26.5], [0, 26.6]], 14, LY.duvar, { col: ST2, s: 2.8 });
  S.add(x, z, 12.6, 12.6, r, gy + 9); S.circle(mx, mz, 1.6, gy + 20);
}
function clutter(G, S, x, z, gy, r, rn) {
  const L = loc(x, z, r), k = Math.floor(rn() * 5);
  if (k === 0) { const c = [[.62, .16, .12], [.18, .34, .40], [.80, .62, .25]][Math.floor(rn() * 3)]; for (const a of [-1.5, 1.5]) for (const b of [-.9, .9]) { const [p, q] = L(a, b); G.box(p, gy, q, .1, b > 0 ? 2.1 : 2.6, .1, r, LY.ahsap, { col: WD }); } const P = (a, y, b) => { const [X, Z] = L(a, b); return [X, gy + y, Z]; }; G.quad(P(-1.8, 2.05, 1.2), P(1.8, 2.05, 1.2), P(1.8, 2.65, -1.1), P(-1.8, 2.65, -1.1), [[0, 0], [1.2, 0], [1.2, .8], [0, .8]], LY.siva, c); G.quad(P(1.8, 2.04, 1.2), P(-1.8, 2.04, 1.2), P(-1.8, 2.64, -1.1), P(1.8, 2.64, -1.1), [[0, 0], [1.2, 0], [1.2, .8], [0, .8]], LY.siva, c.map(v => v * .5)); const [p, q] = L(0, .3); G.box(p, gy, q, 2.9, .85, .9, r, LY.ahsap, { col: WD, s: 1.5 }); S.add(x, z, 3.2, 2, r, gy + 2); }
  else if (k === 1) { for (let i = 0; i < 4; i++) { const [p, q] = L(rn() * 1.8 - .9, rn() * 1.4 - .7); G.lathe(p, gy - .05, q, [[.30, 0], [.38, .45], [.30, .9], [.27, .9], [0, .86]], 10, LY.ahsap, { col: WD, s: 1.2 }); } S.circle(x, z, .9, gy + 1); }
  else if (k === 2) { G.lathe(x, gy - .1, z, [[1.9, 0], [1.75, 1.2], [1.0, 2.3], [.1, 3.0], [0, 3.0]], 12, LY.bozkir, { col: [1.35, 1.15, .75], s: 2 }); S.circle(x, z, 1.7, gy + 2); }
  else if (k === 3) { G.box(x, gy + .55, z, 1.5, .16, 2.7, r, LY.ahsap, { col: WD, noBottom: false }); for (const s of [-1, 1]) { const [a, b] = L(s * .78, 0); G.box(a, gy + .7, b, .08, .5, 2.7, r, LY.ahsap, { col: WD }); for (let i = 0; i < 8; i++) { const t = i / 8 * TAU, [p, q] = L(s * .92, Math.cos(t) * .55); G.box(p, gy + .5 + Math.sin(t) * .55, q, .1, .16, .40, r, LY.ahsap, { col: WD2, noBottom: false }); } } S.add(x, z, 2, 3, r, gy + 1.2); }
  else { G.lathe(x, gy - .4, z, [[1.15, 0], [1.15, 1.3], [.85, 1.3], [.85, .2], [0, .2]], 14, LY.duvar, { col: ST2, s: 2 }); for (const s of [-1, 1]) { const [a, b] = L(s * 1.05, 0); G.box(a, gy, b, .16, 2.7, .16, r, LY.ahsap, { col: WD }); } hipRoof(G, x, gy + 2.6, z, 2.4, 1.6, .8, r, .3, LY.ahsap, WD, true); S.circle(x, z, 1.2, gy + 1.4); }
}
function fence(G, x0, z0, x1, z1, H) {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), n = Math.round(l / 2.2), r = Math.atan2(-dz, dx);
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = x0 + dx * t, z = z0 + dz * t, y = H(x, z); G.box(x, y - .3, z, .14, 1.5, .14, r, LY.ahsap, { col: WD, s: 1 }); for (const k of [.45, .95]) G.box(x, y + k, z, l / n * 1.02, .11, .07, r, LY.ahsap, { col: WD, noBottom: false }); }
}

// ================================================================ KALE
export class Castle {
  /** o: {seed, style:'kiremit'|'col'|'bozkir', lvl 1-3, bg, fg, dam, camps:[hex], gy} */
  constructor(scene, T, o) {
    this.scene = scene; this.T = T; this.o = o; this.S = new Solids(); this.g = new THREE.Group(); scene.add(this.g); this.geos = [];
    const gy = this.gy = T.h(0, 0), rn = mulberry(o.seed + 5), G = new Geo(), S = this.S, st = o.style, mat = archMaterial();
    this.gateHp = this.gateMax = [700, 1000, 1400][o.lvl - 1]; this.wallHp = this.wallMax = [420, 620, 860][o.lvl - 1]; this.gateOpen = false; this.breach = false; this.bs = rn() < .5 ? 1 : 7;
    this.posts = []; // sur okçu yerleri
    for (let e = 0; e < N; e++) {
      const a = e * TAU / N, mx = Math.sin(a) * AP, mz = Math.cos(a) * AP, L = loc(mx, mz, a);
      if (e === 0) { // kapı kenarı
        const seg = (EL - 17) / 2; for (const s of [-1, 1]) { const [x, z] = L(s * (8.5 + seg / 2), 0); wall(G, x, z, seg, a, gy); S.add(x, z, seg, 3.2, a, gy + WH, gy + WH, { walk: true }); }
        this.gatehouse(G, S, L, a, gy);
      } else if (e === this.bs) {
        const bl = 9, seg = (EL - bl) / 2; for (const s of [-1, 1]) { const [x, z] = L(s * (bl / 2 + seg / 2), 0); wall(G, x, z, seg, a, gy); S.add(x, z, seg, 3.2, a, gy + WH, gy + WH, { walk: true }); }
        const B = new Geo(); wall(B, mx, mz, bl, a, gy); this.breachMesh = this.mesh(B, mat); this.breachSolid = S.add(mx, mz, bl, 3.2, a, gy + WH, gy + WH, { walk: true, tag: 'gedik' }); this.breachPos = [mx, mz, a];
        const U = new Geo(); for (let i = 0; i < 90; i++) { const u = (rn() + rn() - 1) * bl * .62, v = (rn() + rn() - 1) * 6.5, [x, z] = L(u, v), hh = Math.max(0, 1 - Math.hypot(u / 6.5, v / 6.5)); U.box(x, gy - .3 + hh * 1.4 * rn(), z, .4 + rn() * .9, .35 + rn() * .6, .4 + rn() * .8, rn() * 6, LY.duvar, { col: ST, s: 2.2 }); }
        U.lathe(mx, gy - .3, mz, [[7.2, 0], [4.6, .7], [2.6, 1.25], [0, 1.4]], 16, LY.cakil, { col: [.9, .86, .8], s: 2.4 }); this.rubble = this.mesh(U, mat); this.rubble.visible = false;
      } else { wall(G, mx, mz, EL, a, gy); S.add(mx, mz, EL, 3.2, a, gy + WH, gy + WH, { walk: true }); }
      const v = a + Math.PI / N, vx = Math.sin(v) * R, vz = Math.cos(v) * R; tower(G, vx, vz, 4.1, WH + 2.6, gy, st !== 'col' && (e % 2 === 0 || o.lvl > 2)); S.circle(vx, vz, 4.3, gy + WH + 2.6);
      if (e < 3 || e > 5) for (let i = 0; i < 7; i++) { const u = -EL / 2 + EL * (i + 1.0) / 8; if (e === 0 && Math.abs(u) < 9.5) continue; if (Math.abs(u) > EL / 2 - 4.6) continue; const [x, z] = L(u, .62); this.posts.push({ x, z, y: gy + WH, a, e, u, used: null, front: e === 0 ? 0 : 1 }); }
    }
    // merdivenler (kapının iki yanı)
    for (const s of [-1, 1]) {
      const len = 9.6, x = s * (8 + len / 2), z = AP - 2.65, n = 22; for (let i = 0; i < n; i++) { const t = (i + .5) / n, h = WH * (i + 1) / n; G.box(s * (8 + len * t), gy - .5, z, len / n * 1.01, h + .5, 2.1, 0, LY.duvar, { col: ST, top: LY.cakil, aoB: .5 }); }
      S.add(x, z, len, 2.1, 0, s > 0 ? gy : gy + WH, s > 0 ? gy + WH : gy, { walk: true });
    }
    // iç kale
    this.keep(G, S, 0, -25, gy, st, o.lvl);
    // şehir dokusu
    const used = [[0, -25, 13], [0, 0, 12], [0, 22, 8], [0, 40, 9]], free = (x, z, r) => !used.some(u => Math.hypot(u[0] - x, u[1] - z) < u[2] + r) && Math.hypot(x, z) < AP - 5 - r;
    const tp = rn() < .5 ? [-24, -10] : [24, -10]; temple(G, S, tp[0], tp[1], tp[0] < 0 ? Math.PI / 2 : -Math.PI / 2, gy, st === 'col' ? [.35, .62, .60] : [.42, .50, .56]); used.push([tp[0], tp[1], 9.5]);
    for (let i = 0; i < 90; i++) { const a = rn() * TAU, q = 14 + rn() * 26, x = Math.sin(a) * q, z = Math.cos(a) * q; if (free(x, z, 5.4)) { const r = Math.round((Math.atan2(-x, -z) + (rn() - .5) * .3) / .26) * .26; house(G, S, x, z, r, gy, st, rn); used.push([x, z, 5.4]); } }
    for (let i = 0; i < 80 && i < 80; i++) { const a = rn() * TAU, q = 9 + rn() * 32, x = Math.sin(a) * q, z = Math.cos(a) * q; if (free(x, z, 1.7)) { clutter(G, S, x, z, gy, a, rn); used.push([x, z, 2.2]); } }
    this.mesh(G, mat);
    // kapı kanatları
    this.doors = []; for (const s of [-1, 1]) { const D = new Geo(); D.box(-s * 1.12, 0, 0, 2.24, 5.1, .22, 0, LY.ahsap, { col: [.62, .47, .34], s: 1.6 }); for (const y of [.5, 1.9, 3.3]) D.box(-s * 1.12, y, 0, 2.2, .2, .30, 0, LY.ahsap, { col: [.13, .12, .12], s: 3 }); for (let i = 0; i < 12; i++) D.box(-s * (.25 + (i % 4) * .58), .55 + Math.floor(i / 4) * 1.4, .16, .09, .09, .08, 0, LY.ahsap, { col: [.2, .19, .18] }); const m = this.mesh(D, mat); m.position.set(s * 2.24, gy - .05, AP - .2); this.doors.push(m); }
    this.gateSolid = S.add(0, AP - .2, 4.6, .6, 0, gy + 5, gy + 5, { tag: 'kapi' });
    // sancaklar
    this.flags = []; const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, 7, 6), new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: .9 })); this.poleG = pole;
    const put = (x, y, z, w, h) => { const p = pole.clone(); p.position.set(x, y + 3.5, z); p.castShadow = true; const f = flag(o.dam, o.bg, o.fg, w, h); f.position.set(x, y + 6.9, z); this.g.add(p, f); this.flags.push(f); return f; };
    const tl = gy + WH + 2.6; for (const e of [0, N - 1]) { const v = (e + .5) * TAU / N; put(Math.sin(v) * R, tl + (st !== 'col' ? 5.4 : 0), Math.cos(v) * R, 3, 1.9); }
    put(0, gy + this.keepH, -25, 5, 3.1); this.mainFlag = put(0, gy, 0, 4, 2.5); S.circle(0, 0, .3, gy + 4);
    this.flagPos = [0, 0];
  }
  mesh(G, mat) { const g = G.build(), m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; this.g.add(m); this.geos.push(g); return m; }
  gatehouse(G, S, L, a, gy) {
    const top = WH + 2.4; for (const s of [-1, 1]) { const [x, z] = L(s * 5.5, .8); tower(G, x, z, 3.1, top + .6, gy, false); S.circle(x, z, 3.3, gy + top + .6); const [bx, bz] = L(s * 3.9, -1.1); G.box(bx, gy - 1, bz, 3.4, top + 1, 5, a, LY.duvar, { col: ST, top: LY.cakil }); S.add(bx, bz, 3.4, 5.2, a, gy + WH, gy + WH, { walk: true }); const [cx, cz] = L(s * 7.3, 0); G.box(cx, gy - 1, cz, 2.6, WH + 1, 2.6, a, LY.duvar, { col: ST, top: LY.cakil }); S.add(cx, cz, 3.2, 3.2, a, gy + WH, gy + WH, { walk: true }); }
    const [x, z] = L(0, -.4); arch(G, x, z, a, 4.5, 3.0, 5.6, 6.2, gy, ST); G.box(x, gy + 5.55, z, 4.6, top - 5.55, 6.2, a, LY.duvar, { col: ST, top: LY.cakil, noBottom: false }); S.add(x, z, 4.8, 6.2, a, gy + top, gy + top, { y0: gy + 5.4, walk: true });
    const [mx, mz] = L(0, 0); merlons(G, mx, mz, 5.2, a, gy + top, LY.duvar, 2.5); for (const k of [-1.2, 0, 1.2]) { const [p, q] = L(k, 2.9); G.box(p, gy + top - .9, q, .4, .9, .6, a, LY.duvar, { col: ST2, noBottom: false }); slit(G, ...(() => { const [i, j] = L(k * .9, 2.72); return [i, gy + 6.4, j]; })(), a, .24, 1.0); }
  }
  keep(G, S, x, z, gy, st, lvl) {
    const w = 13 + lvl, h = 11 + lvl * 2, d = 12 + lvl; this.keepH = h; G.box(x, gy - 2, z, w + 1.6, 4.5, d + 1.6, 0, LY.duvar, { col: [.93, .9, .85], ts: .02, aoB: .35 }); G.box(x, gy - 2, z, w, h + 2, d, 0, LY.duvar, { col: ST, top: LY.cakil, aoB: .4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { G.box(x + sx * (w / 2 - .5), gy - 2, z + sz * (d / 2 - .5), 3, h + 4.2, 3, 0, LY.duvar, { col: ST2, top: LY.cakil }); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, [mx, mz] = loc(x + sx * (w / 2 - .5), z + sz * (d / 2 - .5), a)(0, 0); merlons(G, mx, mz, 3.1, a, gy + h + 2.2, LY.duvar, 1.4); } }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, dd = k % 2 ? w : d, ww = k % 2 ? d : w; merlons(G, x, z, ww - 2, a, gy + h, LY.duvar, dd / 2 - .2); G.box(...(() => { const [p, q] = loc(x, z, a)(0, dd / 2 + .05); return [p, gy + h - 1, q]; })(), ww, .3, .4, a, LY.duvar, { col: ST2, noBottom: false }); const L = loc(x, z, a); for (let r = 0; r < 2 + (lvl > 1); r++) for (const u of [-.28, 0, .28]) if (r || k) windowAt(G, L, a, u * ww, dd / 2 + .02, gy + 4.4 + r * 3.1, 0, .55, 1.3); }
    G.box(x, gy - .2, z + d / 2 + .9, 2, 3.2, .22, 0, LY.ahsap, { col: [.55, .4, .3], s: 1.5 }); for (let i = 0; i < 4; i++) G.box(x, gy - .5, z + d / 2 + 1.5 + i * .5, 5 - i * .3, .5 + (3 - i) * .22, .55, 0, LY.duvar, { col: ST2, top: LY.cakil });
    if (st === 'kiremit') hipRoof(G, x, gy + h + .3, z, w - 3.4, d - 3.4, 3.2, 0, .3); S.add(x, z, w + 1.8, d + 1.8, 0, gy + h); S.add(x, z + d / 2 + 2, 5, 2, 0, gy + .9);
  }
  inside(x, z, m = 0) { if (Math.abs(x) > R + 2 || Math.abs(z) > R + 2) return false; for (let e = 0; e < N; e++) { const a = e * TAU / N; if (x * Math.sin(a) + z * Math.cos(a) > AP + m) return false; } return true; }
  hitGate(d) { if (this.gateOpen) return false; this.gateHp -= d; this.shakeT = .25; if (this.gateHp <= 0) { this.gateOpen = true; this.gateSolid.off = true; this.fallT = 0; return true; } return false; }
  hitWall(d) { if (this.breach) return false; this.wallHp -= d; if (this.wallHp <= 0) { this.breach = true; this.breachSolid.off = true; this.breachMesh.visible = false; this.rubble.visible = true; const [x, z, a] = this.breachPos; this.S.add(x + Math.sin(a) * 3, z + Math.cos(a) * 3, 6, 6, a - Math.PI / 2, this.gy + 1.1, this.gy, { walk: true }); this.S.add(x - Math.sin(a) * 3, z - Math.cos(a) * 3, 6, 6, a - Math.PI / 2, this.gy, this.gy + 1.1, { walk: true }); return true; } return false; }
  openings() { const o = []; if (this.gateOpen) o.push([0, AP + 7, 0, AP - 8]); if (this.breach) { const [x, z, a] = this.breachPos; o.push([x + Math.sin(a) * 8, z + Math.cos(a) * 8, x - Math.sin(a) * 9, z - Math.cos(a) * 9]); } return o; }
  /** Birlikler için ara nokta: null => dümdüz git, false => geçiş yok */
  route(x, z, tx, tz) {
    const a = this.inside(x, z, 1.5), b = this.inside(tx, tz, 1.5); if (a && b) return null;
    if (a === b) { // ikisi de dışarıda: kalenin çevresinden dolaş
      const dx = tx - x, dz = tz - z, l2 = dx * dx + dz * dz, t = clamp(-(x * dx + z * dz) / (l2 || 1)); if (Math.hypot(x + dx * t, z + dz * t) > R + 3) return null; return this.around(x, z, tx, tz);
    }
    const O = this.openings(); if (!O.length) return false; let best = null, bd = 1e9; for (const o of O) { const d = a ? Math.hypot(o[2] - x, o[3] - z) : Math.hypot(o[0] - x, o[1] - z); if (d < bd) { bd = d; best = o; } }
    const [ox, oz, ix, iz] = best, dx = ix - ox, dz = iz - oz, l = Math.hypot(dx, dz), u = ((x - ox) * dx + (z - oz) * dz) / l, v = Math.abs((x - ox) * dz - (z - oz) * dx) / l;
    if (v < 2.0 && u > -4 && u < l + 2) return a ? [ox, oz] : [ix, iz]; // geçidin içindeyiz
    if (!a) { const w = this.around(x, z, ox, oz, true); if (w) return w; return [ox, oz]; } return [ix, iz];
  }
  around(x, z, tx, tz, only) { const a0 = Math.atan2(x, z), a1 = Math.atan2(tx, tz); let d = (a1 - a0 + Math.PI * 3) % TAU - Math.PI; if (Math.abs(d) < .5) return only ? null : [tx, tz]; const a = a0 + Math.sign(d) * Math.min(.55, Math.abs(d)), q = Math.max(R + 9, Math.min(Math.hypot(x, z), R + 26)); return [Math.sin(a) * q, Math.cos(a) * q]; }
  update(dt) {
    if (this.shakeT > 0) { this.shakeT -= dt; const k = Math.sin(this.shakeT * 70) * .05 * Math.max(0, this.shakeT * 4); for (const d of this.doors) d.position.z = AP - .2 + k; }
    if (this.fallT !== undefined && this.fallT < 1) { this.fallT = Math.min(1, this.fallT + dt * 1.25); const t = this.fallT * this.fallT; this.doors.forEach((d, i) => { d.rotation.set(-Math.PI / 2 * .985 * t, (i ? -1 : 1) * .22 * t, 0); d.position.y = this.gy - .05 + .14 * t; }); }
  }
  dispose() { this.scene.remove(this.g); for (const g of this.geos) g.dispose(); for (const f of this.flags) { f.geometry.dispose(); f.material.dispose(); } }
}

// ================================================================ KÖY
export class Village {
  constructor(scene, T, o) {
    this.scene = scene; this.S = new Solids(); this.g = new THREE.Group(); scene.add(this.g); this.spots = []; const rn = mulberry(o.seed + 9), G = new Geo(), used = [[0, 0, 9]], S = this.S;
    for (let i = 0; i < 260 && this.spots.length < (o.n || 15); i++) { const a = rn() * TAU, q = 14 + rn() * 46, x = Math.sin(a) * q, z = Math.cos(a) * q * .8; if (T.roadD(x, z) < 8 || used.some(u => Math.hypot(u[0] - x, u[1] - z) < u[2] + 6.5)) continue; const gy = Math.min(T.h(x, z), T.h(x + 3, z), T.h(x, z + 3), T.h(x - 3, z), T.h(x, z - 3)) + .1; house(G, S, x, z, Math.atan2(-x, -z) + (rn() - .5) * .7, gy, o.style, rn); used.push([x, z, 6]); this.spots.push([x, z, gy]); }
    for (let i = 0; i < 40; i++) { const a = rn() * TAU, q = 7 + rn() * 50, x = Math.sin(a) * q, z = Math.cos(a) * q; if (T.roadD(x, z) < 4 || used.some(u => Math.hypot(u[0] - x, u[1] - z) < u[2] + 2)) continue; clutter(G, S, x, z, T.h(x, z), a, rn); used.push([x, z, 2.5]); }
    for (let i = 0; i < 5; i++) { const a = rn() * TAU, q = 52 + rn() * 26, x = Math.sin(a) * q, z = Math.cos(a) * q, w = 8 + rn() * 8, d = 6 + rn() * 7; if (T.roadD(x, z) < 12) continue; const H = (p, r) => T.h(p, r); fence(G, x - w, z - d, x + w, z - d, H); fence(G, x + w, z - d, x + w, z + d, H); fence(G, x - w, z + d, x - w, z - d, H); }
    this.geo = G.build(); const m = new THREE.Mesh(this.geo, archMaterial()); m.castShadow = m.receiveShadow = true; this.g.add(m);
  }
  update() { }
  dispose() { this.scene.remove(this.g); this.geo.dispose(); }
}
export class Camp { // ordugâh çadırları
  constructor(scene, T, x, z, n, col, seed, o) {
    this.scene = scene; this.g = new THREE.Group(); scene.add(this.g); const G = new Geo(), rn = mulberry(seed); for (let i = 0; i < n; i++) { const a = x + (i % 5 - 2) * 8 + rn() * 3, b = z + Math.floor(i / 5) * 9 + rn() * 3; tent(G, a, b, T.h(a, b) - .1, rn() * .6 - .3 + (z > 0 ? Math.PI : 0), i === 2 ? col : [.82, .76, .64], i === 2 ? 1.8 : 1); }
    this.geo = G.build(); const m = new THREE.Mesh(this.geo, archMaterial()); m.castShadow = m.receiveShadow = true; this.g.add(m);
    if (o) { const f = flag(o.dam, o.bg, o.fg, 3.4, 2.1), y = T.h(x, z - 5), p = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, 6.4, 6), new THREE.MeshStandardMaterial({ color: 0x5a4330 })); p.position.set(x, y + 3.2, z - 5); f.position.set(x, y + 6.3, z - 5); this.g.add(p, f); }
  }
  dispose() { this.scene.remove(this.g); this.geo.dispose(); }
}

// ================================================================ KUŞATMA MAKİNELERİ
export class Trebuchet {
  constructor(scene, T, x, z, yaw) {
    const mat = archMaterial(), F = new Geo(), A = new Geo(), b = (g, ...a) => g.box(...a.slice(0, 7), LY.ahsap, { col: WD, s: 1.8, noBottom: false });
    for (const s of [-1, 1]) { b(F, s * 1.5, 0, 0, .4, .4, 7.5, 0); b(F, s * 1.5, .3, 0, .36, 6.4, .36, 0); for (const k of [-1, 1]) for (let i = 0; i < 7; i++) b(F, s * 1.5, .4 + i * .85, k * (2.9 - i * .41), .26, .95, .62, 0); }
    b(F, 0, 0, -3.3, 3.4, .36, .36, 0); b(F, 0, 0, 3.3, 3.4, .36, .36, 0); b(F, 0, 6.45, 0, 3.5, .3, .3, 0);
    for (let i = 0; i < 11; i++) b(A, 0, -.2, 2.6 - i * .95 - .5, .34 - i * .014, .34 - i * .014, 1, 0); b(A, 0, -2.6, 2.7, 1.9, 2.2, 1.7, 0); b(A, 0, -.5, 2.7, .3, .7, .3, 0); // karşı ağırlık +z ucunda (önde aşağı)
    this.G = new THREE.Group(); this.gA = F.build(); this.gB = A.build(); const f = new THREE.Mesh(this.gA, mat); this.arm = new THREE.Mesh(this.gB, mat); f.castShadow = this.arm.castShadow = f.receiveShadow = this.arm.receiveShadow = true; this.arm.position.y = 6.6; this.G.add(f, this.arm); this.G.position.set(x, T.h(x, z), z); this.G.rotation.y = yaw; scene.add(this.G);
    this.x = x; this.z = z; this.yaw = yaw; this.t = 0; this.st = 0; this.scene = scene; this.arm.rotation.x = -.62; this.y = T.h(x, z);
  }
  /** döner: fırlatma anında true */
  update(dt, ready) {
    this.t += dt; const a = this.arm.rotation; // -x: atış ucu aşağıda
    if (this.st === 0) { a.x = lerp(a.x, -.62, dt * 1.2); if (ready && this.t > 5.5) { this.st = 1; this.t = 0; } }
    else if (this.st === 1) { const k = clamp(this.t / .62); a.x = -.62 + (k * k) * 2.1; if (this.t > .62) { this.st = 2; this.t = 0; return true; } }
    else { a.x = 1.48 + Math.sin(this.t * 5) * .22 * Math.exp(-this.t * 1.3); if (this.t > 2.6) { this.st = 0; this.t = 0; } }
    return false;
  }
  tip() { const a = this.arm.rotation.x, l = 8; const y = this.y + 6.6 + Math.sin(a) * l, f = -Math.cos(a) * l; return [this.x + Math.sin(this.yaw) * f, y, this.z + Math.cos(this.yaw) * f]; }
  dispose() { this.scene.remove(this.G); this.gA.dispose(); this.gB.dispose(); }
}
export class Ram {
  constructor(scene, T, x, z) {
    const F = new Geo(), A = new Geo(), mat = archMaterial(), b = (g, ...a) => g.box(...a.slice(0, 7), LY.ahsap, { col: WD, s: 1.8, noBottom: false });
    for (const s of [-1, 1]) { b(F, s * 1.25, .6, 0, .3, .3, 6, 0); for (const k of [-2.6, 0, 2.6]) b(F, s * 1.25, .6, k, .24, 2.2, .24, 0); for (const k of [-2.1, 2.1]) for (let i = 0; i < 10; i++) { const t = i / 10 * TAU; b(F, s * 1.5, .55 + Math.sin(t) * .45, k + Math.cos(t) * .45, .16, .2, .30, 0); } }
    hipRoof(F, 0, 2.7, 0, 2.9, 6.4, 1.1, 0, .3, LY.ahsap, [.72, .58, .46], false);
    for (let i = 0; i < 6; i++) b(A, 0, 1.35, -2.5 + i * 1.1, .5, .5, 1.12, 0); A.box(0, 1.28, -3.6, .62, .62, .9, 0, LY.ahsap, { col: [.2, .19, .18], noBottom: false });
    this.G = new THREE.Group(); this.gA = F.build(); this.gB = A.build(); const f = new THREE.Mesh(this.gA, mat); this.log = new THREE.Mesh(this.gB, mat); f.castShadow = this.log.castShadow = f.receiveShadow = true; this.G.add(f, this.log); scene.add(this.G); this.scene = scene; this.T = T; this.x = x; this.z = z; this.hp = 420; this.t = 0; this.at = false; this.y = T.h(x, z); this.G.position.set(x, this.y, z);
  }
  /** crew: yakındaki itici sayısı; döner: vuruş anında true */
  update(dt, crew, gz) {
    if (this.hp <= 0) return false; const stop = gz + 4.3; this.at = this.z <= stop + .1;
    if (!this.at && crew > 0) this.z = Math.max(stop, this.z - Math.min(1.5, .35 + crew * .2) * dt); this.x = lerp(this.x, 0, dt * .4); this.y = this.T.h(this.x, this.z); this.G.position.set(this.x, this.y, this.z);
    if (this.at && crew > 0) { this.t += dt * Math.min(1.2, .5 + crew * .12); const p = this.t % 2.4; this.log.position.z = p < 1.7 ? Math.sin(p / 1.7 * Math.PI / 2) * 1.3 : lerp(1.3, -.9, clamp((p - 1.7) / .22)) * (p > 2.0 ? 1 - (p - 2.0) / .4 : 1); if (p >= 1.92 && !this.hit) { this.hit = true; return true; } if (p < 1.7) this.hit = false; }
    return false;
  }
  dispose() { this.scene.remove(this.G); this.gA.dispose(); this.gB.dispose(); }
}
