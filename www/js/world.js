// Kıta verisi: yükseklik, su, orman, geçiş hızı, yol bulma ve savaş alanı iklimi. Çizimden bağımsızdır.
// Harita birimi: x 0-20 (doğu +), y 0-11 (kuzey +), 1 birim = 100 km.
import { clamp, smooth } from './core.js';

export const MX = 20, MY = 11, GW = 240, GH = 132;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];

export class World {
  constructor(map) {
    const h = map.h, W = this.W = h.w, H = this.H = h.h, n = W * H; this.el = new Float32Array(n); this.wa = new Uint8Array(n); this.fo = new Uint8Array(n); this.mo = new Uint8Array(n); this.co = new Uint8Array(n); const m = map.m.d;
    for (let i = 0; i < n; i++) { const o = i * 4; this.el[i] = (h.d[o] * 256 + h.d[o + 1]) / 65535 * 8000 - 2000; this.wa[i] = h.d[o + 2]; this.fo[i] = m[o]; this.mo[i] = m[o + 1]; this.co[i] = m[o + 2]; }
    this.cost = new Float32Array(GW * GH);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = (i + .5) / GW * MX, y = MY - (j + .5) / GH * MY; let w = 0; for (const [a, b] of [[0, 0], [-.03, 0], [.03, 0], [0, .03], [0, -.03]]) w = Math.max(w, this.s(this.wa, x + a, y + b) / 255);
      this.cost[j * GW + i] = w > .45 || i < 2 || j < 2 || i > GW - 3 || j > GH - 3 ? 0 : 1 / this.speed(x, y);
    }
    this.g = new Float32Array(GW * GH); this.from = new Int32Array(GW * GH); this.mark = new Int32Array(GW * GH); this.stamp = 0; this.heapK = new Float32Array(GW * GH * 4); this.heapV = new Int32Array(GW * GH * 4);
  }
  s(a, x, y) { const W = this.W, H = this.H, u = clamp(x / MX * W - .5, 0, W - 1.001), v = clamp((MY - y) / MY * H - .5, 0, H - 1.001), i = u | 0, j = v | 0, fx = u - i, fy = v - j, k = j * W + i; return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + W] * (1 - fx) + a[k + W + 1] * fx) * fy; }
  metre(x, y) { return this.s(this.el, x, y); }
  slope(x, y) { const e = .05; return Math.hypot(this.metre(x + e, y) - this.metre(x - e, y), this.metre(x, y + e) - this.metre(x, y - e)) / 10000; }
  water(x, y) { return this.s(this.wa, x, y) > 115; }
  desert(x, y) { return smooth(11.4, 14, 20 - x) * (1 - smooth(3.9, 5.4, y)); }
  /** 1 = düz ova */
  speed(x, y) { const f = this.s(this.fo, x, y) / 255, sl = this.slope(x, y), h = this.metre(x, y); return clamp((1 - f * .32) * (1 - this.desert(x, y) * .16) / (1 + sl * 9 + smooth(1400, 3200, h) * 1.6), .22, 1); }
  cell(x, y) { return clamp(Math.floor((MY - y) / MY * GH), 0, GH - 1) * GW + clamp(Math.floor(x / MX * GW), 0, GW - 1); }
  free(x, y) { return this.cost[this.cell(x, y)] > 0; }
  xy(c) { return [(c % GW + .5) / GW * MX, MY - ((c / GW | 0) + .5) / GH * MY]; }
  nearest(x, y, r = 14) { let c = this.cell(x, y); if (this.cost[c] > 0) return c; const ci = c % GW, cj = c / GW | 0; let b = -1, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const a = ci + i, e = cj + j; if (a < 0 || e < 0 || a >= GW || e >= GH || !(this.cost[e * GW + a] > 0)) continue; const d = i * i + j * j; if (d < bd) { bd = d; b = e * GW + a; } } return b; }
  /** A*: [[x,y],...] ya da null (denizin öte yakası) */
  path(x0, y0, x1, y1) {
    const a = this.nearest(x0, y0), b = this.nearest(x1, y1); if (a < 0 || b < 0) return null; const end = this.free(x1, y1) ? [x1, y1] : this.xy(b); if (a === b || this.clear(x0, y0, end[0], end[1])) return [end];
    const S = ++this.stamp, { g, from, mark, cost, heapK: K, heapV: V } = this, bi = b % GW, bj = b / GW | 0; let n = 0; const DONE = S * 2 + 1, OPEN = S * 2; this.stamp++;
    const push = (k, v) => { let i = n++; while (i) { const p = i - 1 >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; };
    const pop = () => { const r = V[0], k = K[--n], v = V[n]; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; return r; };
    const hh = c => { const dx = Math.abs(c % GW - bi), dy = Math.abs((c / GW | 0) - bj); return Math.max(dx, dy) + .4142 * Math.min(dx, dy); };
    g[a] = 0; from[a] = -1; mark[a] = OPEN; push(hh(a), a); let ok = false;
    while (n) {
      const c = pop(); if (mark[c] === DONE) continue; mark[c] = DONE; if (c === b) { ok = true; break; } const ci = c % GW, cj = c / GW | 0;
      for (let d = 0; d < 8; d++) { const i = ci + DX[d], j = cj + DY[d]; if (i < 0 || j < 0 || i >= GW || j >= GH) continue; const e = j * GW + i, w = cost[e]; if (!(w > 0) || mark[e] === DONE) continue; if (d > 3 && !(cost[cj * GW + i] > 0 && cost[j * GW + ci] > 0)) continue; const q = g[c] + DL[d] * (w + cost[c]) * .5; if (mark[e] !== OPEN || q < g[e]) { g[e] = q; from[e] = c; mark[e] = OPEN; push(q + hh(e), e); } }
    }
    if (!ok) return null; const raw = []; for (let c = b; c >= 0; c = from[c]) raw.push(this.xy(c)); raw.reverse(); raw[raw.length - 1] = end;
    // köşe yumuşatma: maliyeti artırmayan kestirmeler
    const out = []; let p = [x0, y0], i = 0; while (i < raw.length - 1) { let j = Math.min(raw.length - 1, i + 12); while (j > i + 1 && !this.cheap(p, raw, i, j)) j--; p = raw[j]; out.push(p); i = j; } if (!out.length) out.push(end); return out;
  }
  clear(x0, y0, x1, y1) { const l = Math.hypot(x1 - x0, y1 - y0); if (l > 1.2) return false; const n = Math.ceil(l / .035); for (let i = 1; i <= n; i++) if (!this.free(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false; return true; }
  cheap(p, raw, i, j) { const q = raw[j], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.ceil(l / .04)); let s = 0; for (let k = 1; k <= n; k++) { const c = this.cost[this.cell(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n)]; if (!(c > 0)) return false; s += c * l / n; } let r = 0, o = p; for (let k = i + 1; k <= j; k++) { const e = raw[k]; r += Math.hypot(e[0] - o[0], e[1] - o[1]) * (this.cost[this.cell(e[0], e[1])] || 1); o = e; } return s <= r * 1.06; }
  static len(p, x, y) { let l = 0; for (const q of p) { l += Math.hypot(q[0] - x, q[1] - y); x = q[0]; y = q[1]; } return l; }
  /** Noktanın iklimine göre savaş alanı ayarları; win: kış şiddeti 0-1 */
  biome(x, y, win = 0) {
    const f = this.s(this.fo, x, y) / 255, m = this.s(this.mo, x, y) / 255 * 1.2, c = this.s(this.co, x, y) / 255, h = Math.max(0, this.metre(x, y)), sl = this.slope(x, y), d = this.desert(x, y); let mt = 0; for (let a = 0; a < 8; a++) mt = Math.max(mt, this.metre(x + Math.cos(a * .785) * .35, y + Math.sin(a * .785) * .35));
    const snow = clamp(smooth(.45, 1, c * .55 + win * .55 + smooth(1200, 2600, h) * .5) * (1 - d)); return { hill: clamp(3.5 + sl * 90, 3.5, 13), mount: clamp(90 + (mt - h * .5) * .20, 70, 620), lush: clamp(m * .95 * (1 - d)), desert: d, snow, forest: clamp(.06 + f * .75) * (1 - d * .85), kinds: d > .5 ? ['zeytin'] : c > .55 || h > 1300 ? ['cam', 'cam', 'mese'] : y < 5 ? ['zeytin', 'mese', 'kavak'] : ['mese', 'cam', 'kavak'] };
  }
}
