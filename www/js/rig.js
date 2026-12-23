// Konum tabanlı iskelet: prosedürel animasyon, 2 kemikli IK ve verlet ragdoll aynı eklem dizisini kullanır.
// Yerel eksenler: +x sol, +y yukarı, +z ileri.
import { clamp, lerp, smooth, TAU } from './core.js';

const HN = ['pelvis', 'spine', 'neck', 'head', 'crown', 'shL', 'elL', 'wrL', 'haL', 'shR', 'elR', 'wrR', 'haR', 'hipL', 'knL', 'anL', 'toL', 'hipR', 'knR', 'anR', 'toR'];
const RN = ['mid', 'rump', 'chest', 'nk0', 'nk1', 'poll', 'muz', 'tl0', 'tl1', 'tl2',
  'fsL', 'feL', 'fkL', 'ffL', 'fhL', 'fsR', 'feR', 'fkR', 'ffR', 'fhR', 'hhL', 'hsL', 'hkL', 'hfL', 'hoL', 'hhR', 'hsR', 'hkR', 'hfR', 'hoR'];
export const HJ = Object.fromEntries(HN.map((n, i) => [n, i]));
export const RJ = Object.fromEntries(RN.map((n, i) => [n, i]));
export const BONES_PER_ROW = 24;
export const ROW_FLOATS = BONES_PER_ROW * 12;
export const RIG = { human: null, horse: null };

export function initRigs(data) {
  for (const [k, names] of [['human', HN], ['horse', RN]]) {
    const d = data[k], bind = new Float32Array(names.length * 3);
    names.forEach((n, i) => bind.set(d.joints[n], i * 3));
    const nb = d.bones.length, A = new Uint8Array(nb), B = new Uint8Array(nb), basis = new Float32Array(nb * 9), len = new Float32Array(nb);
    d.bones.forEach((b, i) => {
      A[i] = names.indexOf(b[1]); B[i] = names.indexOf(b[2]);
      let hx = 1, hy = 0, hz = 0;
      if (k === 'human' && /^(ua|fa|hn)/.test(b[0])) { hx = -.766; hy = b[0][2] === 'L' ? -.643 : .643; }
      const a = A[i] * 3, c = B[i] * 3;
      len[i] = Math.hypot(bind[c] - bind[a], bind[c + 1] - bind[a + 1], bind[c + 2] - bind[a + 2]);
      frame(basis, i * 9, bind[c] - bind[a], bind[c + 1] - bind[a + 1], bind[c + 2] - bind[a + 2], hx, hy, hz);
    });
    RIG[k] = { nj: names.length, nb, A, B, bind, basis, len };
  }
}
// ortonormal çerçeve: X,Y,Z satır satır yazılır
function frame(o, i, dx, dy, dz, hx, hy, hz) {
  let l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
  dx *= l; dy *= l; dz *= l;
  let zx = hy * dz - hz * dy, zy = hz * dx - hx * dz, zz = hx * dy - hy * dx;
  l = Math.sqrt(zx * zx + zy * zy + zz * zz);
  if (l < 1e-4) { zx = 0; zy = 0; zz = 1; l = 1; }
  zx /= l; zy /= l; zz /= l;
  o[i] = dy * zz - dz * zy; o[i + 1] = dz * zx - dx * zz; o[i + 2] = dx * zy - dy * zx;
  o[i + 3] = dx; o[i + 4] = dy; o[i + 5] = dz;
  o[i + 6] = zx; o[i + 7] = zy; o[i + 8] = zz;
}
const fr = new Float32Array(9);

/** Kemik matrislerini (3x4) dokuya yazar. m: 3x4 satır öncelikli kök dönüşümü, s: ölçek */
export function writeBones(rig, P, m, s, out, o) {
  const j = P.j, h = P.h, bs = rig.basis, bd = rig.bind;
  for (let b = 0; b < rig.nb; b++) {
    const a = rig.A[b] * 3, c = rig.B[b] * 3, q = b * 9, k = b * 3;
    frame(fr, 0, j[c] - j[a], j[c + 1] - j[a + 1], j[c + 2] - j[a + 2], h[k], h[k + 1], h[k + 2]);
    const r00 = fr[0] * bs[q] + fr[3] * bs[q + 3] + fr[6] * bs[q + 6], r01 = fr[0] * bs[q + 1] + fr[3] * bs[q + 4] + fr[6] * bs[q + 7], r02 = fr[0] * bs[q + 2] + fr[3] * bs[q + 5] + fr[6] * bs[q + 8];
    const r10 = fr[1] * bs[q] + fr[4] * bs[q + 3] + fr[7] * bs[q + 6], r11 = fr[1] * bs[q + 1] + fr[4] * bs[q + 4] + fr[7] * bs[q + 7], r12 = fr[1] * bs[q + 2] + fr[4] * bs[q + 5] + fr[7] * bs[q + 8];
    const r20 = fr[2] * bs[q] + fr[5] * bs[q + 3] + fr[8] * bs[q + 6], r21 = fr[2] * bs[q + 1] + fr[5] * bs[q + 4] + fr[8] * bs[q + 7], r22 = fr[2] * bs[q + 2] + fr[5] * bs[q + 5] + fr[8] * bs[q + 8];
    const bx = bd[a], by = bd[a + 1], bz = bd[a + 2];
    put(out, o + b * 12, m, s, r00, r01, r02, r10, r11, r12, r20, r21, r22,
      j[a] - (r00 * bx + r01 * by + r02 * bz), j[a + 1] - (r10 * bx + r11 * by + r12 * bz), j[a + 2] - (r20 * bx + r21 * by + r22 * bz));
  }
}
function put(out, o, m, s, r00, r01, r02, r10, r11, r12, r20, r21, r22, tx, ty, tz) {
  for (let i = 0; i < 3; i++) {
    const a = m[i * 4] * s, b = m[i * 4 + 1] * s, c = m[i * 4 + 2] * s;
    out[o + i * 4] = a * r00 + b * r10 + c * r20;
    out[o + i * 4 + 1] = a * r01 + b * r11 + c * r21;
    out[o + i * 4 + 2] = a * r02 + b * r12 + c * r22;
    out[o + i * 4 + 3] = a * tx + b * ty + c * tz + m[i * 4 + 3];
  }
}
/** Silah kemiği: konum + yön (Y) + ağız/normal (Z) */
export function writeItem(m, s, out, o, w, i) {
  const px = w[i], py = w[i + 1], pz = w[i + 2];
  let yx = w[i + 3], yy = w[i + 4], yz = w[i + 5], zx = w[i + 6], zy = w[i + 7], zz = w[i + 8];
  let l = 1 / (Math.hypot(yx, yy, yz) || 1); yx *= l; yy *= l; yz *= l;
  const d = yx * zx + yy * zy + yz * zz; zx -= yx * d; zy -= yy * d; zz -= yz * d;
  l = 1 / (Math.hypot(zx, zy, zz) || 1); zx *= l; zy *= l; zz *= l;
  const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx;
  put(out, o, m, s, xx, yx, zx, xy, yy, zy, xz, yz, zz, px, py, pz);
}

export class Pose {
  constructor(kind) {
    this.kind = kind; this.rig = RIG[kind];
    this.j = new Float32Array(this.rig.nj * 3); this.j.set(this.rig.bind);
    this.h = new Float32Array(this.rig.nb * 3);
    this.w = new Float32Array(27);     // sağ el eşyası, sol el eşyası, kiriş
    this.seat = [0, 1.6, .08]; this.seatP = 0; this.seatR = 0;
  }
}

// --- küçük dönüşüm yardımcıları (geçici matrisler yeniden kullanılır)
const M = () => new Float32Array(9);
function ypr(o, y, p, r) { // Ry * Rx * Rz ; p>0 öne eğilme
  const cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
  o[0] = cy * cr + sy * sp * sr; o[1] = -cy * sr + sy * sp * cr; o[2] = sy * cp;
  o[3] = cp * sr; o[4] = cp * cr; o[5] = -sp;
  o[6] = -sy * cr + cy * sp * sr; o[7] = sy * sr + cy * sp * cr; o[8] = cy * cp;
  return o;
}
function at(j, i, R, b, x, y, z) {
  i *= 3; b *= 3;
  j[i] = j[b] + R[0] * x + R[1] * y + R[2] * z;
  j[i + 1] = j[b + 1] + R[3] * x + R[4] * y + R[5] * z;
  j[i + 2] = j[b + 2] + R[6] * x + R[7] * y + R[8] * z;
}
function hint(h, b, x, y, z) { h[b * 3] = x; h[b * 3 + 1] = y; h[b * 3 + 2] = z; }
const hv = [0, 0, 0];
/** a->m->e iki kemik IK; menteşe ekseni hv'ye yazılır */
function ik(j, a, m, e, l1, l2, px, py, pz) {
  a *= 3; m *= 3; e *= 3;
  let dx = j[e] - j[a], dy = j[e + 1] - j[a + 1], dz = j[e + 2] - j[a + 2];
  let d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
  dx /= d; dy /= d; dz /= d;
  const mx = (l1 + l2) * .9985, mn = Math.abs(l1 - l2) * 1.02 + .02;
  if (d > mx || d < mn) { d = d > mx ? mx : mn; j[e] = j[a] + dx * d; j[e + 1] = j[a + 1] + dy * d; j[e + 2] = j[a + 2] + dz * d; }
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  const k = px * dx + py * dy + pz * dz;
  px -= dx * k; py -= dy * k; pz -= dz * k;
  const l = Math.sqrt(px * px + py * py + pz * pz) || 1;
  px /= l; py /= l; pz /= l;
  j[m] = j[a] + dx * x + px * hh; j[m + 1] = j[a + 1] + dy * x + py * hh; j[m + 2] = j[a + 2] + dz * x + pz * hh;
  hv[0] = py * dz - pz * dy; hv[1] = pz * dx - px * dz; hv[2] = px * dy - py * dx;
}

// ================================================================ AT
const Rb = M(), Rf = M(), Rh = M(), Rn = M(), Rn2 = M(), Rhd = M(), Rt = M(), Rl = M();
const OFF = [[0, .25, .5, .75], [0, .5, .5, 1], [0, .3, .3, .6], [0, .42, .12, .55]]; // HL FL HR FR
const DUTY = [.62, .42, .33, .24], LIFT = [.10, .19, .27, .34];
export function gaitOf(sp) { return sp < 2 ? 0 : sp < 3 ? sp - 2 : sp < 5 ? 1 : sp < 6.5 ? 1 + (sp - 5) / 1.5 : sp < 8 ? 2 : sp < 10.5 ? 2 + (sp - 8) / 2.5 : 3; }
export function horseFreq(sp) { sp = Math.abs(sp); return sp < 2.5 ? .55 + .24 * sp : sp < 6 ? 1.15 + .07 * (sp - 2.5) + .02 : sp < 9 ? 1.42 + .09 * (sp - 6) : 1.69 + .042 * (sp - 9); }

/** S: {t, ph, sp, turn, rear, air, lean, graze, headP} */
export function poseHorse(P, S) {
  const j = P.j, h = P.h, bd = P.rig.bind, sp = Math.abs(S.sp), dir = S.sp < 0 ? -1 : 1;
  const mv = smooth(.05, .9, sp), g = gaitOf(sp), g0 = Math.min(2, Math.floor(g)), gf = g - g0;
  const mix = a => lerp(a[g0], a[g0 + 1], gf);
  const f = horseFreq(sp), L = Math.min(sp * mix(DUTY) / f, 1.24) * dir, duty = Math.min(mix(DUTY), 1.3 * f / Math.max(sp, .1));
  const lift = mix(LIFT) * mv, ph = S.ph * TAU, gal = smooth(5.5, 9, sp), tro = smooth(2.2, 3.4, sp) * (1 - gal), rear = S.rear || 0, air = S.air || 0;
  const br = Math.sin(S.t * 1.7) * .006 * (1 - mv);
  let bob = tro * .030 * Math.cos(ph * 2 - .9) + gal * .052 * Math.sin(ph - .6) + (1 - tro - gal) * mv * .012 * Math.cos(ph * 2) + br - gal * .045;
  let pit = -gal * .062 * Math.cos(ph - .55) * (1 - air) + (1 - gal) * mv * .010 * Math.sin(ph * 2);
  pit += -rear * .92 - air * .10 * (S.airV > 0 ? 1 : -1.4);
  bob += rear * .34;
  const flex = gal * .07 * Math.sin(ph - .2) - rear * .12, turn = S.turn || 0;
  ypr(Rb, 0, pit, 0); ypr(Rf, turn * .10, pit + flex, 0); ypr(Rh, -turn * .10, pit - flex, 0);
  j[0] = Math.sin(ph) * .012 * mv * (1 - gal); j[1] = bd[1] + bob; j[2] = bd[2] + rear * -.20;
  const mx = bd[0], my = bd[1], mz = bd[2];
  const fromBind = (i, R) => at(j, i, R, 0, bd[i * 3] - mx, bd[i * 3 + 1] - my, bd[i * 3 + 2] - mz);
  fromBind(1, Rh); fromBind(2, Rf); fromBind(3, Rf); fromBind(7, Rh); fromBind(10, Rf); fromBind(15, Rf); fromBind(20, Rh); fromBind(25, Rh);
  // boyun ve baş
  const gz = S.graze || 0, idle = (1 - mv) * (1 - gz) * (1 - rear);
  const nod = gal * .13 * Math.cos(ph - .15) + (1 - gal) * mv * .045 * Math.sin(ph * 2 + .6) + idle * .05 * Math.sin(S.t * .53);
  const np = pit * .35 + .10 * mv + gal * .30 + nod + gz * 1.45 - rear * .10 + (S.headP || 0), ny = turn * .34 + idle * .20 * Math.sin(S.t * .31 + (S.seed || 0));
  ypr(Rn, ny * .5, np, 0); ypr(Rn2, ny, np * 1.12 + gz * .45, 0); ypr(Rhd, ny * 1.15, pit * .2 - gal * .22 + nod * .5 + gz * .75 + idle * .06 * Math.sin(S.t * .77) + rear * .3, 0);
  const seg = (a, b, R) => at(j, b, R, a, bd[b * 3] - bd[a * 3], bd[b * 3 + 1] - bd[a * 3 + 1], bd[b * 3 + 2] - bd[a * 3 + 2]);
  seg(3, 4, Rn); seg(4, 5, Rn2); seg(5, 6, Rhd);
  // kuyruk
  const tl = .95 * gal + .16 * mv, sw = Math.sin(S.t * 1.9 + (S.seed || 0)) * .16 * (1 - gal) + Math.sin(ph) * .07 * mv - turn * .2;
  ypr(Rt, sw, tl * .9 + Math.sin(ph + 1) * .08 * gal, sw * .5); seg(7, 8, Rt);
  ypr(Rt, sw * 1.8, tl * 1.15 + Math.sin(ph) * .16 * gal, sw); seg(8, 9, Rt);
  // bacaklar
  for (let l = 0; l < 4; l++) {
    const front = l & 1, left = l < 2, b0 = front ? (left ? 10 : 15) : (left ? 20 : 25);
    const off = lerp(OFF[g0][l], OFF[g0 + 1][l], gf);
    let p = (S.ph + off) % 1; if (p < 0) p += 1;
    const z0 = bd[(b0 + 4) * 3 + 2] + (front ? .0 : gal * .10), x0 = bd[(b0 + 4) * 3];
    let hz, hy, fold;
    if (p < duty) { const u = p / duty; hz = L * (.5 - u); hy = 0; fold = Math.max(0, u - .75) * 1.6 * mv; }
    else { const u = (p - duty) / (1 - duty), e = u * u * (3 - 2 * u); hz = L * (-.5 + e); hy = lift * Math.sin(Math.PI * Math.pow(u, .85)); fold = Math.sin(Math.PI * Math.min(1, u * 1.12)) * (front ? 1.75 : 1.25) * smooth(0, .22, lift); }
    hz *= mv;
    if (air > 0) { const k = air; hy = lerp(hy, front ? .55 : .30, k); hz = lerp(hz, front ? .18 : -.34, k); fold = lerp(fold, front ? 1.9 : 1.2, k); }
    let tx = x0 + (j[0]) * .3 + turn * (front ? .05 : -.03) * mv, ty = bd[(b0 + 4) * 3 + 1] + hy, tz = z0 + hz;
    if (rear > 0) {
      if (front) { const pw = Math.sin(S.t * 7 + (left ? 0 : 2)) * .14; ty = lerp(ty, 1.30 + pw, rear); tz = lerp(tz, .80 + pw * .5, rear); fold = lerp(fold, 1.7, rear); }
      else tz = lerp(tz, z0 + .16, rear);
    }
    // omuz / kalça kayması
    const dz = tz - z0;
    j[b0 * 3 + 2] += dz * (front ? .20 : .10);
    const th = clamp(dz * (front ? .62 : .50) + fold * (front ? .20 : .24) + pit * .5, -.75, .95), c = Math.cos(th), s = Math.sin(th);
    const ox = bd[(b0 + 1) * 3] - bd[b0 * 3], oy = bd[(b0 + 1) * 3 + 1] - bd[b0 * 3 + 1], oz = bd[(b0 + 1) * 3 + 2] - bd[b0 * 3 + 2];
    j[(b0 + 1) * 3] = j[b0 * 3] + ox; j[(b0 + 1) * 3 + 1] = j[b0 * 3 + 1] + oy * c + oz * s; j[(b0 + 1) * 3 + 2] = j[b0 * 3 + 2] + oz * c - oy * s;
    const py = bd[(b0 + 4) * 3 + 1] - bd[(b0 + 3) * 3 + 1], pz = bd[(b0 + 4) * 3 + 2] - bd[(b0 + 3) * 3 + 2], pl = Math.hypot(py, pz), be = Math.atan2(pz, -py) - fold;
    const ex = 0, ey = -Math.cos(be) * pl, ez = Math.sin(be) * pl;
    j[(b0 + 3) * 3] = tx; j[(b0 + 3) * 3 + 1] = ty - ey; j[(b0 + 3) * 3 + 2] = tz - ez;
    const bi = 7 + (front ? (left ? 0 : 4) : (left ? 8 : 12)), ln = P.rig.len;
    ik(j, b0 + 1, b0 + 2, b0 + 3, ln[bi + 1], ln[bi + 2], 0, 0, front ? 1 : -1);
    j[(b0 + 4) * 3] = j[(b0 + 3) * 3] + ex; j[(b0 + 4) * 3 + 1] = j[(b0 + 3) * 3 + 1] + ey; j[(b0 + 4) * 3 + 2] = j[(b0 + 3) * 3 + 2] + ez;
    for (let k = 0; k < 4; k++) hint(h, bi + k, 1, 0, 0);
  }
  hint(h, 0, Rh[0], Rh[3], Rh[6]); hint(h, 1, Rf[0], Rf[3], Rf[6]); hint(h, 2, Rn[0], Rn[3], Rn[6]); hint(h, 3, Rn2[0], Rn2[3], Rn2[6]); hint(h, 4, Rhd[0], Rhd[3], Rhd[6]);
  hint(h, 5, 1, 0, -sw); hint(h, 6, 1, 0, -sw * 1.8);
  // eyer
  const sx = 0, sy = 1.585 - my, sz = .09 - mz;
  P.seat[0] = j[0] + Rb[1] * sy + Rb[2] * sz + sx; P.seat[1] = j[1] + Rb[4] * sy + Rb[5] * sz; P.seat[2] = j[2] + Rb[7] * sy + Rb[8] * sz;
  P.seatP = pit;
}

// ================================================================ İNSAN
const Rp = M(), Rc = M(), Rd = M(), Ra = M();
export const W_NONE = 0, W_SWORD = 1, W_SPEAR = 2, W_LANCE = 3, W_BOW = 4;
// t, el (omuza göre), yön, gövde burulması, ağız yönü x
const K = (t, h, d, tw, e) => ({ t, h, d, tw, e });
export const ATK = {
  sagdan: [K(.34, [-.28, .20, -.18], [-.55, .65, -.5], -.7, [.8, 0, .6]), K(.50, [-.12, -.02, .50], [-.1, .1, 1], .05, [1, 0, 0]), K(.66, [.32, -.18, .34], [.92, -.18, .33], .55, [.4, 0, -.9])],
  soldan: [K(.34, [.36, .14, .20], [.75, .55, -.35], .6, [-.8, 0, .6]), K(.50, [0, 0, .52], [.15, .05, 1], 0, [-1, 0, 0]), K(.66, [-.42, -.10, .20], [-.95, -.15, .25], -.55, [-.4, 0, -.9])],
  tepeden: [K(.36, [-.06, .50, -.10], [.05, .45, -.89], -.25, [0, .8, .6]), K(.50, [-.04, .16, .50], [0, .35, .93], .1, [0, -1, .3]), K(.66, [.06, -.34, .42], [.12, -.72, .68], .3, [0, -.7, -.7])],
  durtme: [K(.36, [-.16, -.12, -.24], [.03, .02, 1], -.55, [0, -1, 0]), K(.50, [-.02, -.02, .56], [.02, -.02, 1], .5, [0, -1, 0]), K(.62, [-.03, -.04, .48], [.02, -.02, 1], .4, [0, -1, 0])],
  atsag: [K(.36, [-.26, .42, -.12], [-.25, .8, -.55], -.55, [-.3, .2, .9]), K(.50, [-.42, -.04, .30], [-.72, -.35, .6], -.15, [-.2, -.9, .2]), K(.66, [-.30, -.40, -.22], [-.5, -.55, -.68], -.45, [0, -.5, -.8])],
  atsol: [K(.36, [.10, .40, .12], [.45, .85, -.25], .25, [.3, .2, .9]), K(.50, [.36, .02, .42], [.78, -.32, .55], .7, [.2, -.9, .2]), K(.66, [.40, -.28, .06], [.82, -.52, -.25], .85, [0, -.5, -.8])],
};
const kh = [0, 0, 0], kd = [0, 0, 0], ke = [0, 0, 1];
let ktw = 0;
const mix3 = (o, a, b, t) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; };
function keyed(keys, t, ih, id, ie) {
  let a = { t: 0, h: ih, d: id, tw: 0, e: ie }, b = null;
  for (const k of keys) { if (t < k.t) { b = k; break; } a = k; }
  b = b || { t: 1, h: ih, d: id, tw: 0, e: ie };
  let u = clamp((t - a.t) / (b.t - a.t)); u = a.t < .3 || a.t > .6 ? u * u * (3 - 2 * u) : u;
  mix3(kh, a.h, b.h, u); mix3(kd, a.d, b.d, u); mix3(ke, a.e, b.e, u); ktw = lerp(a.tw, b.tw, u);
}
export function humanFreq(sp) { sp = Math.abs(sp); return sp < 2.2 ? .55 + .30 * sp : 1.02 + .095 * sp; }

/** S: {t, ph, sp, ss, mount(Pose|null), hsp, twist, aimP, wpn, shield, atk, at, draw, aim, ready, block, lean, hx, hz, down, seed} */
export function poseHuman(P, S) {
  const j = P.j, h = P.h, bd = P.rig.bind, ln = P.rig.len, w = P.w, mt = S.mount;
  const sp = Math.abs(S.sp), ss = S.ss || 0, tot = Math.hypot(sp, ss), mv = mt ? 0 : smooth(.05, .8, tot), run = smooth(2.2, 4.2, tot), ph = S.ph * TAU;
  const br = Math.sin(S.t * 1.9 + S.seed), aim = S.aim || 0, draw = S.draw || 0, blk = S.block || 0, ready = S.ready || 0;
  const hx = S.hx || 0, hz = S.hz || 0, hsp = S.hsp || 0, dn = S.down || 0;
  // silah durumu -> hedef el
  let ih, id, ie = [0, .1, 1];
  const swg = Math.sin(ph) * .13 * mv * (1 - ready * .7);
  if (S.wpn === W_SWORD) { ih = mt ? [-.10, -.34, .26] : [-.06 - .03 * ready, -.40 + .14 * ready + run * .08, .16 + .14 * ready - swg]; id = mt ? [-.18, .88, .42] : [-.12, .45 + .35 * ready, .85 - .2 * ready]; }
  else if (S.wpn === W_SPEAR) { const r = ready; ih = [lerp(-.10, -.10, r), lerp(-.26, -.20, r), lerp(.26, .10, r) - swg * .4]; id = [lerp(-.05, .02, r), lerp(1, .06 + .10 * Math.sin(S.seed * 7), r), lerp(.12, 1, r)]; ie = [0, -1, .2]; }
  else if (S.wpn === W_LANCE) { const r = ready; ih = [-.15, lerp(-.36, -.27, r), lerp(.20, .12, r)]; id = [lerp(-.10, .07, r), lerp(.98, -.045, r), lerp(.14, 1, r)]; ie = [0, -1, .2]; }
  else { ih = mt ? [.02, -.42, .30] : [-.03, -.52 + run * .16, .05 - swg * 1.5 + run * .12]; id = [0, .3, 1]; }
  if (S.atk && S.at < 1) keyed(ATK[S.atk], S.at, ih, id, ie); else { mix3(kh, ih, ih, 0); mix3(kd, id, id, 0); mix3(ke, ie, ie, 0); ktw = 0; }
  // gövde yönleri
  const bowTw = (S.wpn === W_BOW ? aim : 0);
  const tw = (S.twist || 0), aimP = S.aimP || 0;
  let py, pz = 0, pP, pY = tw * (mt ? .12 : .35) - bowTw * .55 * (mt ? .25 : 1), lean = (S.lean || 0);
  if (mt) {
    const rise = smooth(6, 11, hsp);
    py = mt.seat[1] + .045 + rise * .075; pz = mt.seat[2] - .03 + rise * .05; pP = mt.seatP * .45 + rise * .18; lean += rise * .30 + smooth(2, 6, hsp) * .06 - mt.seatP * .30;
  } else {
    const dip = Math.cos(ph * 2) * (.018 * mv + .024 * run);
    py = .945 - .012 * mv - .055 * run + dip - .10 * ready * (1 - mv) * .45 - dn * .52; pP = .05 * run + dn * .5; lean += .05 * mv + .13 * run + ready * .09 + dn * .55;
  }
  ypr(Rp, pY, pP, mt ? 0 : Math.sin(ph) * .035 * mv);
  j[0] = mt ? mt.seat[0] : Math.sin(ph) * .018 * mv; j[1] = py; j[2] = pz;
  at(j, 1, Rp, 0, 0, .14, 0);
  const cY = tw * (1 - .35 * (mt ? 0 : 1)) + pY * (mt ? 0 : 1) + ktw - bowTw * .95 - Math.sin(ph) * .10 * mv * (1 - ready) + hx * .5;
  ypr(Rc, cY, lean + br * .010 - aimP * .35 * Math.max(bowTw, .3) + hz * .6, hx * .35 - (S.roll || 0));
  at(j, 2, Rc, 1, 0, .37, -.01);
  ypr(Rd, lerp(cY, tw, .8), lean * .25 - aimP * .6 + hz * .3, 0);
  at(j, 3, Rc, 2, 0, .085, .012); at(j, 4, Rd, 3, 0, .23, 0);
  at(j, 5, Rc, 1, .185, .315 + br * .003, -.01); at(j, 9, Rc, 1, -.185, .315 + br * .003, -.01);
  hint(h, 0, Rp[0], Rp[3], Rp[6]); hint(h, 1, Rc[0], Rc[3], Rc[6]); hint(h, 2, Rd[0], Rd[3], Rd[6]);
  // --- kollar
  const arm = (R, s, m, e, hd, tx, ty, tz, px, py2, pz2, bi) => {
    // hedef: kavrama noktası
    const S3 = s * 3; let dx = tx - j[S3], dy = ty - j[S3 + 1], dz = tz - j[S3 + 2]; const l = Math.hypot(dx, dy, dz) || 1;
    const k = Math.max(l - .085, .12) / l;
    j[e * 3] = j[S3] + dx * k; j[e * 3 + 1] = j[S3 + 1] + dy * k; j[e * 3 + 2] = j[S3 + 2] + dz * k;
    ik(j, s, m, e, ln[bi], ln[bi + 1], R[0] * px + R[1] * py2 + R[2] * pz2, R[3] * px + R[4] * py2 + R[5] * pz2, R[6] * px + R[7] * py2 + R[8] * pz2);
    for (let q = 0; q < 3; q++) hint(h, bi + q, hv[0], hv[1], hv[2]);
    dx = j[e * 3] - j[m * 3]; dy = j[e * 3 + 1] - j[m * 3 + 1]; dz = j[e * 3 + 2] - j[m * 3 + 2]; const q = .1 / (Math.hypot(dx, dy, dz) || 1);
    j[hd * 3] = j[e * 3] + dx * q; j[hd * 3 + 1] = j[e * 3 + 1] + dy * q; j[hd * 3 + 2] = j[e * 3 + 2] + dz * q;
  };
  const rot = (R, v, o) => { const x = v[0], y = v[1], z = v[2]; o[0] = R[0] * x + R[1] * y + R[2] * z; o[1] = R[3] * x + R[4] * y + R[5] * z; o[2] = R[6] * x + R[7] * y + R[8] * z; };
  const a3 = [0, 0, 0], b3 = [0, 0, 0], c3 = [0, 0, 0];
  if (S.wpn === W_BOW && aim > .02) {
    ypr(Ra, tw, -aimP, 0);
    const ad = [Ra[2], Ra[5], Ra[8]], gx = j[15] + ad[0] * .60, gy = j[16] + ad[1] * .60, gz = j[17] + ad[2] * .60;
    // dinlenmeden nişana geçiş
    rot(Rc, [.10, -.40, .24], a3);
    const lx = lerp(j[15] + a3[0], gx, aim), ly = lerp(j[16] + a3[1], gy, aim), lz = lerp(j[17] + a3[2], gz, aim);
    arm(Rc, 5, 6, 7, 8, lx, ly, lz, .3, -.7, -.2, 3);
    const dd = .165 + draw * .455, nx = j[24] - ad[0] * dd, ny = j[25] - ad[1] * dd, nz = j[26] - ad[2] * dd;
    arm(Rc, 9, 10, 11, 12, nx, ny + .01, nz, -.5, .35, -.8, 6);
    const up = [Ra[1] - Ra[0] * .22, Ra[4] - Ra[3] * .22, Ra[7] - Ra[6] * .22];
    w[9] = j[24]; w[10] = j[25]; w[11] = j[26]; w[12] = up[0]; w[13] = up[1]; w[14] = up[2]; w[15] = ad[0]; w[16] = ad[1]; w[17] = ad[2];
    w[18] = nx + ad[0] * .165; w[19] = ny + ad[1] * .165; w[20] = nz + ad[2] * .165; for (let i = 0; i < 6; i++) w[21 + i] = w[12 + i];
    w[0] = 0; w[1] = -50; w[2] = 0; w[3] = 0; w[4] = 1; w[5] = 0; w[6] = 0; w[7] = 0; w[8] = 1;
  } else {
    // sağ kol
    rot(Rc, kh, a3); rot(Rc, kd, b3); rot(Rc, ke, c3);
    if (mt && !S.atk) { b3[1] += 0; }
    arm(Rc, 9, 10, 11, 12, j[27] + a3[0], j[28] + a3[1], j[29] + a3[2], -.55, -.75, -.45, 6);
    w[0] = j[36]; w[1] = j[37]; w[2] = j[38]; for (let i = 0; i < 3; i++) { w[3 + i] = b3[i]; w[6 + i] = c3[i]; }
    // sol kol
    let lh;
    if (S.wpn === W_BOW) lh = mt ? [.02, -.40, .30] : [.03, -.50 + run * .1, .10 + swg];
    else if (S.shield) lh = mt ? [.05, -.33 + blk * .22, .30 + blk * .06] : [.02 - .06 * blk, -.34 + .10 * ready + .24 * blk, .24 + .10 * ready + .08 * blk + swg * .4];
    else if (S.wpn === W_SPEAR) lh = null;
    else lh = mt ? [-.10, -.40, .32] : [.03, -.52 + run * .16, .05 + swg * 1.5 + run * .12];
    if (lh) { rot(Rc, lh, a3); arm(Rc, 5, 6, 7, 8, j[15] + a3[0], j[16] + a3[1], j[17] + a3[2], .55, -.75, -.45, 3); }
    else { // mızrağı iki elle tut
      const k = .42 * (.3 + .7 * ready), n = 1 / (Math.hypot(b3[0], b3[1], b3[2]) || 1);
      arm(Rc, 5, 6, 7, 8, j[36] + b3[0] * n * k, j[37] + b3[1] * n * k, j[38] + b3[2] * n * k, .55, -.75, -.3, 3);
    }
    if (S.shield) {
      rot(Rc, [.55 - .45 * blk - .15 * ready, .06, .83], a3); rot(Rc, [-.05, 1, 0], b3);
      const k = .045; w[9] = lerp(j[24], j[21], .4) + a3[0] * k; w[10] = lerp(j[25], j[22], .4) + a3[1] * k; w[11] = lerp(j[26], j[23], .4) + a3[2] * k;
      for (let i = 0; i < 3; i++) { w[12 + i] = b3[i]; w[15 + i] = a3[i]; }
    } else {
      rot(Rc, mt ? [.30, .75, .55] : [.05, .42, .90], b3); rot(Rc, [.2, -.8, .5], a3);
      w[9] = j[24]; w[10] = j[25]; w[11] = j[26]; for (let i = 0; i < 3; i++) { w[12 + i] = b3[i]; w[15 + i] = a3[i]; }
    }
    for (let i = 0; i < 9; i++) w[18 + i] = w[9 + i];
  }
  // --- bacaklar
  at(j, 13, Rp, 0, .095, -.03, 0); at(j, 17, Rp, 0, -.095, -.03, 0);
  if (mt) {
    const sy = mt.seat[1] - 1.585, sz = mt.seat[2] - .09;
    for (let s = 0; s < 2; s++) {
      const q = s ? -1 : 1, hp = s ? 17 : 13, bi = s ? 12 : 9, sw = Math.sin(ph + s * .4) * .02 * smooth(4, 10, hsp);
      const ax = q * .365, ay = .855 + sy * .9 + Math.abs(sw), az = .185 + sz * .8 + sw - smooth(7, 12, hsp) * .06;
      j[(hp + 2) * 3] = ax; j[(hp + 2) * 3 + 1] = ay; j[(hp + 2) * 3 + 2] = az;
      ik(j, hp, hp + 1, hp + 2, ln[bi], ln[bi + 1], q * .55, .25, 1);
      hint(h, bi, hv[0], hv[1], hv[2]); hint(h, bi + 1, hv[0], hv[1], hv[2]); hint(h, bi + 2, 1, 0, -q * .3);
      const T = (hp + 3) * 3, A = (hp + 2) * 3; j[T] = j[A] + q * .035; j[T + 1] = j[A + 1] - .030; j[T + 2] = j[A + 2] + .150;
    }
  } else {
    const f = humanFreq(tot), duty = lerp(.62, .36, run), Lz = Math.min(sp * duty / f, 1.02) * (S.sp < 0 ? -1 : 1), Lx = clamp(ss * duty / f, -.7, .7);
    for (let s = 0; s < 2; s++) {
      const q = s ? -1 : 1, hp = s ? 17 : 13, bi = s ? 12 : 9;
      let p = (S.ph + (s ? .5 : 0)) % 1, z, y, tp, x;
      if (p < duty) { const u = p / duty; z = .5 - u; y = 0; tp = u < .12 ? -(.12 - u) * 2.6 : u > .6 ? (u - .6) * 1.9 : 0; }
      else { const u = (p - duty) / (1 - duty), e = u * u * (3 - 2 * u); z = -.5 + e; y = Math.sin(Math.PI * Math.pow(u, .8)) * lerp(.11, .34, run); tp = lerp(.76, -.3, smooth(.2, 1, u)) * lerp(1, 1.5, run * (1 - u)); }
      x = z * Lx * mv; z = z * Lz * mv; y *= mv; tp *= mv;
      const st = ready * (1 - mv), stz = q * .19 * st, stx = .02 * st;
      const kx = q * (.115 + stx + dn * .04) + x, kz = z - .02 + stz + run * .02 + (dn ? (s ? -.42 : .18) * dn : 0);
      const A = (hp + 2) * 3; j[A] = kx; j[A + 1] = .09 + y + Math.max(0, tp) * .10; j[A + 2] = kz - Math.max(0, tp) * -.03;
      ik(j, hp, hp + 1, hp + 2, ln[bi], ln[bi + 1], q * (.12 + .15 * st), 0, 1);
      hint(h, bi, hv[0], hv[1], hv[2]); hint(h, bi + 1, hv[0], hv[1], hv[2]); hint(h, bi + 2, 1, 0, -q * .15);
      const T = (hp + 3) * 3, ca = Math.cos(tp + .35), sa = Math.sin(tp + .35);
      j[T] = j[A] + q * .02; j[T + 1] = j[A + 1] - .16 * sa; j[T + 2] = j[A + 2] + .16 * ca;
    }
  }
}

// ================================================================ RAGDOLL (verlet)
const LINKS = {
  human: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20],
    [5, 9], [5, 2], [9, 2], [5, 1], [9, 1], [5, 0], [9, 0], [13, 17], [13, 0], [17, 0], [13, 1], [17, 1], [2, 4], [5, 17], [9, 13], [14, 16], [18, 20]],
  horse: [[0, 1], [0, 2], [1, 2], [2, 3], [0, 3], [3, 4], [4, 5], [5, 6], [1, 7], [0, 7], [7, 8], [8, 9], [3, 5],
    [10, 11], [11, 12], [12, 13], [13, 14], [15, 16], [16, 17], [17, 18], [18, 19], [20, 21], [21, 22], [22, 23], [23, 24], [25, 26], [26, 27], [27, 28], [28, 29],
    [10, 15], [20, 25], [10, 2], [15, 2], [10, 0], [15, 0], [10, 3], [15, 3], [20, 1], [25, 1], [20, 0], [25, 0], [10, 20], [15, 25], [10, 25], [15, 20], [11, 0], [16, 0], [21, 0], [26, 0], [21, 1], [26, 1], [11, 2], [16, 2]],
};
// en az mesafe (eklem sınırı yerine)
const MINS = { human: [[5, 7, .24], [9, 11, .24], [13, 15, .34], [17, 19, .34], [14, 18, .12], [4, 5, .28], [4, 9, .28], [6, 0, .22], [10, 0, .22], [15, 19, .1], [13, 5, .42], [17, 9, .42]], horse: [[11, 13, .3], [16, 18, .3], [21, 23, .35], [26, 28, .35], [5, 2, .55], [6, 2, .5], [6, 4, .35], [12, 17, .12], [22, 27, .12]] };
const RAD = { human: [.13, .13, .10, .09, .10, .09, .055, .045, .04, .09, .055, .045, .04, .11, .075, .055, .035, .11, .075, .055, .035], horse: [.30, .27, .27, .17, .12, .10, .06, .07, .04, .03, .15, .10, .055, .045, .04, .15, .10, .055, .045, .04, .19, .12, .055, .045, .04, .19, .12, .055, .045, .04] };

export class Ragdoll {
  /** joints: dünya konumları, v: başlangıç hızı fonksiyonu (i,x,y,z)->[vx,vy,vz] */
  constructor(P, m, s, vel) {
    const n = P.rig.nj; this.kind = P.kind; this.P = P; this.n = n; this.age = 0; this.still = 0; this.done = false;
    this.q = new Float32Array(n * 3);
    const j = P.j;
    for (let i = 0; i < n; i++) {
      const x = j[i * 3] * s, y = j[i * 3 + 1] * s, z = j[i * 3 + 2] * s;
      j[i * 3] = m[0] * x + m[1] * y + m[2] * z + m[3]; j[i * 3 + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; j[i * 3 + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
      const v = vel(i, j[i * 3], j[i * 3 + 1], j[i * 3 + 2]);
      this.q[i * 3] = j[i * 3] - v[0] / 60; this.q[i * 3 + 1] = j[i * 3 + 1] - v[1] / 60; this.q[i * 3 + 2] = j[i * 3 + 2] - v[2] / 60;
    }
    const bd = P.rig.bind;
    this.links = LINKS[this.kind].map(([a, b]) => [a * 3, b * 3, Math.hypot(bd[a * 3] - bd[b * 3], bd[a * 3 + 1] - bd[b * 3 + 1], bd[a * 3 + 2] - bd[b * 3 + 2])]);
    this.acc = 0;
  }
  step(dt, ground) {
    if (this.done) return;
    this.acc = Math.min(this.acc + dt, .05); this.age += dt;
    while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.sub(ground); }
  }
  sub(ground) {
    const j = this.P.j, q = this.q, n = this.n, rad = RAD[this.kind], g = 9.81 / 3600;
    let mot = 0;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      let vx = (j[k] - q[k]) * .994, vy = (j[k + 1] - q[k + 1]) * .994, vz = (j[k + 2] - q[k + 2]) * .994;
      mot += vx * vx + vy * vy + vz * vz;
      q[k] = j[k]; q[k + 1] = j[k + 1]; q[k + 2] = j[k + 2];
      j[k] += vx; j[k + 1] += vy - g; j[k + 2] += vz;
    }
    for (let it = 0; it < 7; it++) {
      for (const [a, b, l] of this.links) {
        const dx = j[b] - j[a], dy = j[b + 1] - j[a + 1], dz = j[b + 2] - j[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, f = (d - l) / d * .5;
        j[a] += dx * f; j[a + 1] += dy * f; j[a + 2] += dz * f; j[b] -= dx * f; j[b + 1] -= dy * f; j[b + 2] -= dz * f;
      }
      for (const [A, B, l] of MINS[this.kind]) {
        const a = A * 3, b = B * 3, dx = j[b] - j[a], dy = j[b + 1] - j[a + 1], dz = j[b + 2] - j[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5;
        if (d < l) { const f = (d - l) / d * .5; j[a] += dx * f; j[a + 1] += dy * f; j[a + 2] += dz * f; j[b] -= dx * f; j[b + 1] -= dy * f; j[b + 2] -= dz * f; }
      }
      if (it > 3) for (let i = 0; i < n; i++) {
        const k = i * 3, gy = ground(j[k], j[k + 2], j[k + 1]) + rad[i];
        if (j[k + 1] < gy) { j[k + 1] = gy; const fr = .42; q[k] += (j[k] - q[k]) * fr; q[k + 2] += (j[k + 2] - q[k + 2]) * fr; }
      }
    }
    if (mot / n < 2e-6) this.still++; else this.still = 0;
    if ((this.still > 25 && this.age > 1.2) || this.age > 9) this.done = true;
    this.hints();
  }
  push(i, vx, vy, vz) { const k = i * 3; this.q[k] -= vx / 60; this.q[k + 1] -= vy / 60; this.q[k + 2] -= vz / 60; this.done = false; this.still = 0; this.age = Math.min(this.age, 7); }
  hints() {
    const j = this.P.j, h = this.P.h, df = (b, a, i) => { hint(h, i, j[b * 3] - j[a * 3], j[b * 3 + 1] - j[a * 3 + 1], j[b * 3 + 2] - j[a * 3 + 2]); };
    if (this.kind === 'human') {
      df(13, 17, 0); df(5, 9, 1); df(5, 9, 2);
      const lim = (s, m, e, bi, back) => { // menteşe: bükülme yönü x kemik yönü
        const S = s * 3, E = e * 3, K2 = m * 3; const dx = j[E] - j[S], dy = j[E + 1] - j[S + 1], dz = j[E + 2] - j[S + 2];
        const X = [h[3] * (back ? 1 : 0) + h[0] * (back ? 0 : 1), h[4] * (back ? 1 : 0) + h[1] * (back ? 0 : 1), h[5] * (back ? 1 : 0) + h[2] * (back ? 0 : 1)];
        const u = back ? [j[6] - j[3], j[7] - j[4], j[8] - j[5]] : [j[3] - j[0], j[4] - j[1], j[5] - j[2]];
        let fx = X[1] * u[2] - X[2] * u[1], fy = X[2] * u[0] - X[0] * u[2], fz = X[0] * u[1] - X[1] * u[0]; const l = (back ? -.10 : .10) / (Math.hypot(fx, fy, fz) || 1);
        const px = j[K2] - (j[S] + j[E]) / 2 + fx * l, py = j[K2 + 1] - (j[S + 1] + j[E + 1]) / 2 + fy * l, pz = j[K2 + 2] - (j[S + 2] + j[E + 2]) / 2 + fz * l;
        const hx = py * dz - pz * dy, hy = pz * dx - px * dz, hz = px * dy - py * dx;
        for (let i = 0; i < 3; i++) hint(h, bi + i, hx, hy, hz);
      };
      lim(5, 6, 7, 3, true); lim(9, 10, 11, 6, true); lim(13, 14, 15, 9, false); lim(17, 18, 19, 12, false);
    } else {
      df(20, 25, 0); df(10, 15, 1); for (const i of [2, 3, 4]) df(10, 15, i); for (const i of [5, 6]) df(20, 25, i);
      for (let i = 7; i < 15; i++) df(10, 15, i); for (let i = 15; i < 23; i++) df(20, 25, i);
    }
  }
}
export const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
/** Kök 3x4: konum, yön, eğim, yatma */
const Rr = M();
export function rootMat(o, x, y, z, yaw, pitch = 0, roll = 0) {
  ypr(Rr, yaw, pitch, roll);
  o[0] = Rr[0]; o[1] = Rr[1]; o[2] = Rr[2]; o[3] = x; o[4] = Rr[3]; o[5] = Rr[4]; o[6] = Rr[5]; o[7] = y; o[8] = Rr[6]; o[9] = Rr[7]; o[10] = Rr[8]; o[11] = z;
  return o;
}
export function xform(m, v, o = [0, 0, 0]) {
  const x = v[0], y = v[1], z = v[2];
  o[0] = m[0] * x + m[1] * y + m[2] * z + m[3]; o[1] = m[4] * x + m[5] * y + m[6] * z + m[7]; o[2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  return o;
}
export function xdir(m, v, o = [0, 0, 0]) {
  const x = v[0], y = v[1], z = v[2];
  o[0] = m[0] * x + m[1] * y + m[2] * z; o[1] = m[4] * x + m[5] * y + m[6] * z; o[2] = m[8] * x + m[9] * y + m[10] * z;
  return o;
}
