// Savaş alanı: birlikler, at fiziği, kılıç/ok isabeti, düzenler, komutan yapay zekâsı, kuşatma.
import * as THREE from 'three';
import { tintOf } from './arma.js';
import { ambience, listener, music, snd } from './audio.js';
import { Camp, Castle, CASTLE_R, GATE_Z, Ram, Solids, Trebuchet, Village, WH } from './castle.js';
import { Q, chance, clamp, damp, dampA, lerp, pick, rnd, settings, smooth, TAU, vibrate, wrapA } from './core.js';
import { TROOP } from './data.js';
import { Env, fogU } from './env.js';
import { FX } from './fx.js';
import { lodFor, UnitGfx } from './gfx.js';
import { ATK, humanFreq, horseFreq, IDENT, Pose, poseHorse, poseHuman, Ragdoll, rootMat, W_BOW, W_LANCE, W_NONE, W_SPEAR, W_SWORD } from './rig.js';
import { HALF, Terrain } from './terrain.js';

const G = 9.81, EDGE = HALF - 14, WN = { [W_SWORD]: 'kilic', [W_SPEAR]: 'mizrak', [W_LANCE]: 'kargi', [W_BOW]: 'yay' };
const REACH = { [W_NONE]: .9, [W_SWORD]: 1.75, [W_SPEAR]: 2.75, [W_LANCE]: 3.1, [W_BOW]: 1.2 }, BLADE = { [W_SWORD]: [.12, .98], [W_SPEAR]: [.7, 1.75], [W_LANCE]: [.9, 2.35] };
const COATS = [[.42, .22, .12], [.17, .12, .10], [.70, .66, .60], [.55, .33, .18], [.30, .16, .10], [.62, .46, .30], [.09, .08, .08], [.48, .44, .41]];
const CLOTH = [[.52, .44, .33], [.40, .32, .24], [.62, .56, .46], [.34, .30, .27], [.47, .38, .24]];
const NOFX = [0, 0, 0], M1 = new Float32Array(12), V0 = [0, 0, 0];
let GID = 1;

/** düşük eğri için atış açısı */
export function ballistic(d, h, v) { const q = v * v * v * v - G * (G * d * d + 2 * h * v * v); if (q < 0) return Math.PI / 4; return Math.atan((v * v - Math.sqrt(q)) / (G * d)); }
function toWorld(P, m, j, h) { const a = P.j, b = P.h; for (let i = 0; i < a.length; i += 3) { const x = a[i], y = a[i + 1], z = a[i + 2]; j[i] = m[0] * x + m[1] * y + m[2] * z + m[3]; j[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; j[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11]; } for (let i = 0; i < b.length; i += 3) { const x = b[i], y = b[i + 1], z = b[i + 2]; h[i] = m[0] * x + m[1] * y + m[2] * z; h[i + 1] = m[4] * x + m[5] * y + m[6] * z; h[i + 2] = m[8] * x + m[9] * y + m[10] * z; } }

export class Battle {
  /** cfg: {mode, seed, biome, hour, weather, sides:[{ad,bg,fg,dam,cul,troops,hero,morale}], castle:{lvl,style}, bonus} */
  constructor(renderer, post, cfg) {
    this.r = renderer; this.post = post; this.cfg = cfg; this.mode = cfg.mode; this.t = 0; this.over = null; this.slow = 1; this.slowT = 0; this.shake = 0; this.feed = []; this.ev = [];
    const sc = this.scene = new THREE.Scene(), cam = this.cam = new THREE.PerspectiveCamera(55, 1, .12, 6200); cam.layers.enable(1);
    const b = cfg.biome, siege = this.siege = this.mode === 'kusatma' || this.mode === 'savunma';
    this.env = new Env(renderer, sc); this.env.set({ hour: cfg.hour, weather: cfg.weather, az: siege ? -.35 : .45, ground: b.desert > .4 ? [.34, .25, .15] : b.snow > .4 ? [.5, .52, .56] : [.20, .18, .11] });
    const o = { seed: cfg.seed, hill: b.hill, mount: b.mount, lush: b.lush, desert: b.desert, snow: b.snow, forest: b.forest, kinds: b.kinds, wet: this.env.wet, flats: [], roads: [], pave: [] };
    if (siege) { o.flats.push({ x: 0, z: 0, r: 62, s: 46, t: 3.5, clear: true }); o.roads.push([[0, 310], [14, 170], [0, 92], [0, 30]]); o.pave.push({ x: 0, z: 0, r: 43 }); o.forest *= .6; }
    else if (this.mode === 'yagma') { o.hill *= .55; o.flats.push({ x: 0, z: 0, r: 34, s: 80 }); o.keepout = [{ x: 0, z: 0, w: 66, d: 54 }]; o.roads.push([[-310, 40], [-60, 8], [0, 0], [60, -10], [310, -50]]); }
    else { o.flats.push({ x: 0, z: 0, r: 40, s: 110 }); if (this.mode === 'gezinti') o.roads.push([[-310, 60], [-90, 20], [0, 6], [120, -30], [310, 20]]); }
    const T = this.T = new Terrain(sc, renderer, o); this.cs = null; this.props = [];
    const S0 = cfg.sides[0], S1 = cfg.sides[1];
    if (siege) { const d = this.mode === 'kusatma' ? S1 : S0; this.cs = new Castle(sc, T, { seed: cfg.seed, style: cfg.castle.style, lvl: cfg.castle.lvl, bg: d.bg, fg: d.fg, dam: d.dam }); this.S = this.cs.S; }
    else if (this.mode === 'yagma') { this.vl = new Village(sc, T, { seed: cfg.seed, style: cfg.castle?.style || 'kiremit' }); this.S = this.vl.S; } else this.S = new Solids();
    for (const c of T.colliders) this.S.circle(c.x, c.z, c.r, T.h(c.x, c.z) + (c.rock ? c.rock * .7 : 7), { tag: c.rock ? 'kaya' : 'agac' });
    if (siege) { const at = this.mode === 'kusatma' ? S0 : S1; this.props.push(new Camp(sc, T, 26, 236, 12, tintOf(at.bg), cfg.seed, at)); }
    this.cap = Q.units; const rows = this.rows = Math.round(this.cap * 3.4) + 24; this.gfx = new UnitGfx(sc, rows); this.gfx.wet.value = this.env.wet * .8; this.gfx.snow.value = cfg.weather === 'kar' ? .45 : 0; this.free = []; for (let i = rows - 1; i >= 0; i--) this.free.push(i);
    this.fx = new FX(sc, this.env, this.gfx); this.fx.gh = (x, z) => T.h(x, z); this.fx.gn = (x, z) => T.normal(x, z); this.fx.snow = b.snow; this.fx.setLight(); this.fx.weather(cfg.weather);
    this.units = []; this.dead = []; this.alive1 = [1, 1]; this.stp = 0; this.horses = []; this.hash = new Map();
    this.team = cfg.sides.map((s, i) => { const l = []; for (const t of s.troops) for (let k = 0; k < t.n; k++) l.push(t.id); shuffle(l); return { ...s, i, res: l, tint: tintOf(s.bg), fgT: tintOf(s.fg), lost: {}, start: l.length + (s.hero ? 1 : 0), kills: 0, fled: 0, mor: s.morale ?? 70, spawnT: 0, grp: [0, 1, 2].map(k => ({ k, cmd: 'mevzi', form: 'hat', x: 0, z: 0, yaw: i ? 0 : Math.PI, n: 0 })), brain: { t: 0, st: 'hazir' } }; });
    this.cy = Math.PI; this.cp = .12; this.look = new THREE.Vector3(); this.camP = new THREE.Vector3(0, 10, 200); this.camD = 1;
    this.inp = { mx: 0, my: 0, lx: 0, ly: 0, atk: false, sw: null, blk: false, jump: false, mount: false, wpn: null };
    this.deploy(); if (this.mode === 'gezinti' && this.player) this.cy = this.player.yaw; this.hitT = 0; this.hurt = 0; this.kills = 0;
    if (this.mode === 'gezinti') this.archery(); if (siege) this.setupSiege(); this.follow(1); snd.horn();
  }
  // ================================================================ yerleştirme
  deploy() {
    const tot = this.team[0].res.length + this.team[1].res.length || 1, capN = this.cap - 2, sum = Math.min(tot, capN); this.capT = this.team.map((t, i) => clamp(Math.round(sum * t.res.length / tot), Math.min(t.res.length, Math.round(capN * .32)), t.res.length || 0)); while (this.capT[0] + this.capT[1] > capN) this.capT[this.capT[0] > this.capT[1] ? 0 : 1]--;
    for (const t of this.team) {
      if (t.hero) { const u = this.spawn(t.i, t.hero.troop || t.cul + '_hassa', t.hero); t.heroU = u; if (t.i === 0) this.player = u; }
      for (let i = 0; i < this.capT[t.i] && t.res.length; i++) this.spawn(t.i, t.res.pop());
    }
    const D = this.siege ? 0 : this.mode === 'yagma' ? 62 : 78;
    for (const t of this.team) {
      const s = t.i ? -1 : 1; let ax = 0, az = s * D, yaw = t.i ? 0 : Math.PI; if (this.siege) { const att = (this.mode === 'kusatma') === (t.i === 0); if (att) { az = 150; yaw = Math.PI; } else { az = 24; yaw = 0; } t.att = att; }
      if (this.mode === 'yagma' && t.i === 1) az = 4; t.home = [ax, (this.siege ? (t.att ? 1 : 0) : s) * (this.siege ? 246 : EDGE - 6)]; if (this.siege && !t.att) t.home = [0, -8];
      t.grp[0].x = ax; t.grp[0].z = az; t.grp[1].x = ax; t.grp[1].z = az + (this.siege ? (t.att ? 14 : -8) : s * -9); t.grp[2].x = ax + (t.i ? -34 : 34); t.grp[2].z = az + (this.siege ? (t.att ? 6 : -4) : s * 6); if (this.siege && !t.att) t.grp[2].x = 0; for (const g of t.grp) g.yaw = yaw;
      this.assign(t); for (const u of this.units) if (u.team === t.i) { const p = this.slot(u); u.x = p[0]; u.z = p[1]; u.yaw = yaw; this.ground(u, true); }
      if (t.heroU) { const u = t.heroU; u.x = ax; u.z = az + (this.siege ? (t.att ? 7 : 5) : t.i ? s * 8 : -s * 6); u.yaw = yaw; this.ground(u, true); }
      if (this.siege && !t.att) { const ps = this.cs.posts.slice().sort((a, b) => a.front - b.front || rnd(-1, 1)); for (const u of this.units) if (u.team === t.i && u.T.k === 1 && !u.hero && ps.length) { const p = ps.shift(); u.post = p; u.x = p.x; u.z = p.z; u.y = p.y; u.yaw = p.a; } }
    }
  }
  setupSiege() {
    const T = this.T, at = this.team.find(t => t.att); this.trebs = [-34, 34].slice(0, 2).map(x => new Trebuchet(this.scene, T, x, 176, Math.PI)); for (const t of this.trebs) { this.S.add(t.x, t.z, 3.6, 8, 0, t.y + 6); t.t = rnd(3); } this.ram = new Ram(this.scene, T, 0, 132); this.capt = 0; at.crew = true;
    if (this.cfg.hour > 19 || this.cfg.hour < 6) { this.fx.fire(-7, this.cs.gy, 34, .7); this.fx.fire(9, this.cs.gy, 10, .7); this.fx.fire(16, T.h(16, 158), 158, .8); }
  }
  spawn(team, id, hero) {
    const T = TROOP[id], t = this.team[team]; if (!T) throw new Error('Birlik yok: ' + id); const row = this.free.pop(), hrow = T.horse || hero ? this.free.pop() : undefined; if (row === undefined) { return null; }
    const h = hero || {}, sk = hero ? .92 : T.sk, u = {
      id: GID++, gen: GID, team, T, tid: id, hero: !!hero, name: h.ad || '', ply: hero && team === 0, k: hero ? 3 : T.k, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, kx: 0, kz: 0, yaw: 0, sp: 0, ss: 0, turn: 0, air: 0, ph: rnd(1), hph: rnd(1), seed: rnd(100), t: rnd(100),
      hp: hero ? h.hp : T.hp * rnd(.9, 1.1), arm: hero ? h.arm : T.arm, sk, dmg: hero ? h.dSword : T.dmg, wpn: T.wpn, wmain: T.wpn, sh: hero ? 'kalkan' : T.shield, mesh: hero ? (h.mesh || 'bey') : T.mesh, sword: T.sword, row, hrow, P: new Pose('human'), m: new Float32Array(12),
      mounted: !!(T.horse || hero), hmesh: hero ? (h.hmesh || 'atzirh') : T.horse, H: null, hhp: hero ? h.hhp : T.hhp || 0, hmax: hero ? h.hhp : T.hhp || 0, hsMul: hero ? h.hs / 11.6 : rnd(.9, 1.0), coat: hero ? (h.coat || [.80, .77, .72]) : pick(COATS), cloth: hero ? t.tint : lerp3(pick(CLOTH), t.tint, T.t >= 3 ? .78 : T.k === 1 ? .55 : .62), atk: null, at: 1, cd: rnd(1), blk: 0, blkT: 0, aim: 0, draw: 0, rel: rnd(1.5), ready: 0, tw: 0, ap: 0, hx: 0, hz: 0, hitT: 9, st: 100, mor: 100, tgt: null, tT: rnd(.6), blood: 0, dust: rnd(.05, .3), scale: hero ? 1.03 : rnd(.96, 1.05), down: 0, rag: null, mode: 'dövüş', slot: 0, combo: 0, orb: chance(.5) ? 1 : -1, vis: true, lod: 1, skip: 0, fx: [0, 0, rnd(10)], arrows: hero ? 40 : 30,
    };
    if (u.mounted) u.H = new Pose('horse'); u.max = u.hp; if (hero) { u.nis = h.nis || 0; u.dBow = h.dBow; u.vBow = h.vBow; u.dLance = h.dLance; u.has = [W_SWORD, W_BOW, W_LANCE]; if (u.ply) { u.wpn = u.wmain = W_SWORD; } }
    this.units.push(u); return u;
  }
  freeRow() { if (this.free.length < 6) { const d = this.dead.shift(); if (d) { this.fx.clearRow(d.row); this.free.push(d.row); } } }
  assign(t) { const c = [0, 0, 0]; for (const u of this.units) if (u.team === t.i && !u.hero && !u.post && u.mode !== 'kaç') u.slot = c[u.k]++; for (let k = 0; k < 3; k++) t.grp[k].n = c[k]; }
  /** Düzen içindeki yer */
  slot(u) {
    const g = this.team[u.team].grp[Math.min(u.k, 2)], n = Math.max(1, g.n), i = u.slot, cav = u.k === 2; let sx = cav ? 2.5 : u.k === 1 ? 1.9 : 1.35, sz = cav ? 3.6 : 1.7, lx, lz; const F = g.form;
    if (F === 'dagil') { sx *= 2; sz *= 1.6; } if (F === 'kalkan') { sx *= .72; sz *= .8; }
    if (F === 'kama') { let r = 0, c = i; while (c > r) { c -= r + 1; r++; } lx = (c - r / 2) * sx * 1.2; lz = -r * sz * .9; }
    else { const rows = F === 'kalkan' ? 3 : F === 'dagil' ? 2 : n > 26 ? 3 : 2, cols = Math.ceil(n / rows), c = i % cols, r = Math.floor(i / cols); lx = (c - (cols - 1) / 2) * sx + (r % 2) * sx * .5; lz = -r * sz; if (F === 'hilal') lz += Math.pow(Math.abs(c - (cols - 1) / 2) / (cols / 2 + .01), 2) * cols * sx * .24; }
    const cy = Math.cos(g.yaw), s = Math.sin(g.yaw); return [clamp(g.x + lx * cy + lz * s, -EDGE, EDGE), clamp(g.z - lx * s + lz * cy, -EDGE, EDGE)];
  }
  // ================================================================ oyuncu emirleri
  order(k, cmd, form) { // k: -1 hepsi
    const t = this.team[0], p = this.player; for (const g of t.grp) { if (k >= 0 && g.k !== k) continue; if (form) g.form = form; if (cmd) { g.cmd = cmd; if (cmd === 'mevzi' && p) { const f = p.alive === false ? 0 : 8 + g.k * 2; g.x = p.x + Math.sin(this.cy) * f + Math.cos(this.cy) * (g.k === 2 ? 22 : 0); g.z = p.z + Math.cos(this.cy) * f - Math.sin(this.cy) * (g.k === 2 ? 22 : 0); if (g.k === 1) { g.x -= Math.sin(this.cy) * 9; g.z -= Math.cos(this.cy) * 9; } g.yaw = this.cy; } if (cmd === 'ilerle') { const c = this.cent(0, g.k); if (c) { g.x = c[0]; g.z = c[1]; } } } }
    this.assign(t); snd.horn(.6); if (cmd === 'hucum') for (let i = 0; i < 6; i++) setTimeout(() => this.player && snd.cry([this.player.x + rnd(-15, 15), this.player.z + rnd(-15, 15)], 1.5), 300 + i * 90);
  }
  cent(team, k) { let x = 0, z = 0, n = 0; for (const u of this.units) if (u.team === team && (k === undefined || u.k === k) && !u.post && u.mode !== 'kaç') { x += u.x; z += u.z; n++; } return n ? [x / n, z / n, n] : null; }
  // ================================================================ komutan zekâsı
  brain(t, dt) {
    const B = t.brain; B.t -= dt; const e = this.team[1 - t.i];
    for (const g of t.grp) { // takip / ilerle çapaları
      if (g.cmd === 'takip' && this.player && t.i === 0) { const p = this.player, b = g.k === 2 ? 9 : 7 + g.k * 7, s = g.k === 2 ? 13 : 0; const tx = p.x - Math.sin(p.yaw) * b + Math.cos(p.yaw) * s, tz = p.z - Math.cos(p.yaw) * b - Math.sin(p.yaw) * s; g.x = damp(g.x, tx, 2.5, dt); g.z = damp(g.z, tz, 2.5, dt); g.yaw = dampA(g.yaw, p.yaw, 1.2, dt); }
      else if (g.cmd === 'ilerle') { const c = this.cent(1 - t.i); if (c) { const dx = c[0] - g.x, dz = c[1] - g.z, d = Math.hypot(dx, dz), stop = g.k === 1 ? 62 : 16; g.yaw = dampA(g.yaw, Math.atan2(dx, dz), .8, dt); if (d > stop) { const v = g.k === 2 ? 4.4 : 2.7; g.x += dx / d * v * dt; g.z += dz / d * v * dt; } else if (g.k !== 1) g.cmd = 'hucum'; } }
    }
    if (B.t > 0) return; B.t = 1.6; this.assign(t); if (t.i === 0 && !this.auto && !(this.pdead && this.pdT > 4)) return;
    const me = this.cent(t.i), en = this.cent(e.i); if (!me || !en) return; const d = Math.hypot(me[0] - en[0], me[1] - en[1]), n = this.alive(t.i), m = this.alive(e.i), cul = t.cul, set = (k, cmd, form) => { const g = t.grp[k]; if (form) g.form = form; if (g.cmd !== cmd) { g.cmd = cmd; if (cmd === 'ilerle') { const c = this.cent(t.i, k); if (c) { g.x = c[0]; g.z = c[1]; } } if (cmd === 'hucum') snd.horn(.4); } };
    if (this.siege) { if (t.att) { const open = this.cs.openings().length > 0; if (!open) { set(0, 'mevzi', 'dagil'); t.grp[0].z = 128; set(1, 'mevzi', 'dagil'); t.grp[1].z = 96; set(2, 'mevzi', 'hat'); t.grp[2].z = 150; } else { set(0, 'hucum'); set(2, 'hucum'); t.grp[1].z = 74; if (n < 22 || this.near(0, 0, 40, t.i) > 10 || this.t > 170) set(1, 'hucum'); } } else { const open = this.cs.openings()[0]; set(0, 'mevzi', 'kalkan'); set(2, 'mevzi', 'hat'); const gx = open ? open[2] * .72 : 0, gz = open ? open[3] * .72 : 25; t.grp[0].x = gx; t.grp[0].z = gz; t.grp[0].yaw = Math.atan2(gx, gz + .01); t.grp[2].x = gx * .4; t.grp[2].z = gz * .4 - 2; t.grp[2].yaw = t.grp[0].yaw; if (open && this.near(gx, gz, 16, e.i) > 3) { set(0, 'hucum'); set(2, 'hucum'); } } return; }
    if (this.mode === 'yagma' && t.i === 1) { if (d < 70) for (let k = 0; k < 3; k++) set(k, 'hucum'); return; }
    // meydan savaşı
    if (this.t > 75 || n < t.start * .4 || m < e.start * .4) { for (let k = 0; k < 3; k++) set(k, 'hucum'); return; }
    if (B.st === 'hazir') { B.st = n > m * .75 || cul === 'bozkir' ? 'ilerle' : 'bekle'; B.t0 = this.t; }
    if (B.st === 'bekle' && (d < 75 || this.t - B.t0 > 18 || this.lossR(t) > .12)) B.st = 'ilerle';
    if (B.st === 'bekle') { set(0, 'mevzi', 'kalkan'); set(1, 'mevzi', 'hat'); return; }
    set(1, d > 85 ? 'ilerle' : 'mevzi', 'hat'); if (cul === 'bozkir') set(2, 'hucum', 'hilal'); else if (d < 74 || this.lossR(t) > .15) { const g = t.grp[2]; if (!B.fl) { B.fl = chance(.5) ? 1 : -1; g.cmd = 'mevzi'; g.form = 'kama'; g.x = en[0] + B.fl * 58; g.z = lerp(me[1], en[1], .45); g.yaw = Math.atan2(en[0] - g.x, en[1] - g.z); B.ft = this.t; } else if (this.t - B.ft > 9 || d < 36) set(2, 'hucum'); } else set(2, 'ilerle', 'kama');
    if (d < 42) set(0, 'hucum'); else set(0, 'ilerle', this.near(me[0], me[1], 999, -1) && d < 100 ? 'kalkan' : 'hat'); if (d < 22) set(1, this.near(me[0], me[1], 25, e.i) > 5 ? 'hucum' : 'mevzi');
  }
  lossR(t) { return (t.kills0 || 0) / Math.max(1, t.start); }
  near(x, z, r, team) { let n = 0; for (const u of this.units) if ((team < 0 || u.team === team) && (u.x - x) ** 2 + (u.z - z) ** 2 < r * r) n++; return n; }
  alive(i) { return this.units.reduce((s, u) => s + (u.team === i && u.mode !== 'kaç' ? 1 : 0), 0) + this.team[i].res.length; }
  // ================================================================ hedef seçimi
  target(u) {
    let b = null, bs = 1e9; const bow = u.wpn === W_BOW;
    for (const e of this.units) { if (e.team === u.team || e.gone) continue; const dx = e.x - u.x, dz = e.z - u.z, d2 = dx * dx + dz * dz; let s = Math.sqrt(d2); if (e.mode === 'kaç') s += 25; if (!bow && e.post) s += 60; if (!bow) s += (e.eng || 0) * 2.2; if (e.rag) s += 14; if (this.cs && !bow && !u.post) { const a = this.cs.inside(u.x, u.z, 1), c = this.cs.inside(e.x, e.z, 1); if (a !== c) s += 45; } if (e === u.tgt) s -= 3; if (s < bs) { bs = s; b = e; } }
    if (u.tgt !== b) { if (u.tgt) u.tgt.eng = Math.max(0, (u.tgt.eng || 1) - 1); if (b) b.eng = (b.eng || 0) + 1; u.tgt = b; } return b;
  }
  // ================================================================ birlik zekâsı → istenen yön/hız (u.wy, u.ws) ve silah
  think(u, dt) {
    const t = this.team[u.team], g = t.grp[Math.min(u.k, 2)], H = u.mounted; u.tT -= dt; if (u.tT <= 0 || (u.tgt && (u.tgt.gone || u.tgt.rag && u.tgt.hp <= 0))) { u.tT = rnd(.35, .75); this.target(u); }
    const e = u.tgt; let gx = u.x, gz = u.z, sp = 0, face = null; u.wb = false;
    if (u.mode === 'kaç') { const [hx, hz] = t.home; const a = Math.atan2(u.x, u.z); gx = this.siege && !t.att ? Math.sin(a) * 20 : lerp(u.x, hx, .3); gz = this.siege && !t.att ? -40 : hz * 1.2; sp = H ? 10 : 4.8; this.steer(u, gx, gz, sp, dt); if (Math.abs(u.z) > EDGE - 4 || Math.abs(u.x) > EDGE - 4) this.leave(u); return; }
    if (u.crew && !(e && Math.hypot(e.x - u.x, e.z - u.z) < 3.2)) { const [cx, cz] = u.crew, q = Math.hypot(cx - u.x, cz - u.z); u.ready = 0; if (q > .4) { this.steer(u, cx, cz, q > 8 ? 4.6 : Math.min(2.6, q * 1.8), dt); } else { u.ws = 0; u.wss = 0; u.wy = Math.PI; } return; }
    if (u.post && u.arrows <= 0 && (t.outA = (t.outA || 0) + 1)) { const f = this.cs.S.floor(u.x * .9, u.z * .9, 0, this.cs.gy); u.post = null; u.wmain = u.wpn = W_SWORD; u.k = 0; const a = Math.atan2(u.x, u.z), q = Math.hypot(u.x, u.z) - 5; u.x = Math.sin(a) * q; u.z = Math.cos(a) * q; u.y = f; }
    if (u.post) { u.ws = 0; u.wy = u.post.a; if (e) this.shoot(u, e, dt); if (e && Math.hypot(e.x - u.x, e.z - u.z) < 3 && Math.abs(e.y - u.y) < 2) this.melee(u, e, dt); return; }
    const d = e ? Math.hypot(e.x - u.x, e.z - u.z) : 1e9, charge = u.hero ? t.grp[0].cmd === 'hucum' || t.grp[2].cmd === 'hucum' || d < 18 : g.cmd === 'hucum', bow = u.wmain === W_BOW;
    // silah seçimi
    if (bow && u.arrows <= 0 && !u.hero && !u.post) { u.wmain = u.wpn = W_SWORD; u.k = H ? 2 : 0; }
    if (bow && !u.hero && u.arrows > 0) { const cl = d < (H ? 5 : 3.4); if (cl && u.wpn === W_BOW && u.draw < .3) { u.wpn = W_SWORD; u.aim = 0; } else if (d > (H ? 9 : 7) && u.wpn !== W_BOW && u.at >= 1) u.wpn = W_BOW; }
    if (u.wmain === W_LANCE && !u.hero) { if (u.wpn === W_LANCE && u.lbrk) u.wpn = W_SWORD; if (!u.lbrk && u.wpn === W_SWORD && d > 16 && u.at >= 1) u.wpn = W_LANCE; if (u.wpn === W_LANCE && d < 5 && u.sp < 3.5) u.wpn = W_SWORD; }
    if (bow && u.wpn === W_BOW && e && u.arrows > 0) {
      const R = H ? 58 : 118; if (H && (charge || d < 42)) { // atlı okçu: hedefin çevresinde çark
        const a = Math.atan2(u.x - e.x, u.z - e.z) + u.orb * .55, q = d > 60 ? 46 : 38; gx = e.x + Math.sin(a) * q; gz = e.z + Math.cos(a) * q; if (Math.abs(gx) > EDGE - 10 || Math.abs(gz) > EDGE - 10) u.orb *= -1; this.steer(u, gx, gz, 8.4, dt); if (d < R) this.shoot(u, e, dt); return;
      }
      if (d < R) { if (charge && d > 88) this.steer(u, e.x, e.z, 3.2, dt); else { const s = this.slot(u), sd = Math.hypot(s[0] - u.x, s[1] - u.z); if (!charge && sd > 3) this.steer(u, s[0], s[1], sd > 9 ? 4 : 2, dt); else { u.ws = 0; u.wy = Math.atan2(e.x - u.x, e.z - u.z); } } this.shoot(u, e, dt); return; }
    }
    const eng = charge ? 400 : g.cmd === 'cekil' ? 2.5 : H ? 14 : g.form === 'kalkan' ? 3.6 : 7.5;
    if (e && d < eng) {
      const rt = REACH[u.wpn] + (H ? .35 : 0) + (e.mounted ? .5 : 0); face = Math.atan2(e.x - u.x, e.z - u.z);
      if (H && !(this.cs && this.cs.inside(u.x, u.z))) { // süvari: vur-geç
        if (u.pass > 0) { u.pass -= dt; this.steer(u, u.x + Math.sin(u.py) * 30, u.z + Math.cos(u.py) * 30, 10.5, dt); if (d < 3.6) this.melee(u, e, dt); u.ready = u.wpn === W_LANCE ? damp(u.ready, 1, 5, dt) : .5; return; }
        const slow = d < 5 && u.sp < 3; const off = u.wpn === W_LANCE ? .9 : 1.5, s = u.orb * Math.min(1, d / 8) * off; gx = e.x + Math.cos(face) * s + (e.vx || 0) * d * .06; gz = e.z - Math.sin(face) * s + (e.vz || 0) * d * .06; this.steer(u, gx, gz, slow ? 3 : d > 45 ? 8 : 11, dt); u.ready = damp(u.ready, d < 30 ? 1 : .2, 5, dt); if (d < rt + 1.6) this.melee(u, e, dt); if (d < 3.4 && u.sp > 5.5 && !(u.pass > 0)) { u.pass = rnd(1.5, 2.8); u.py = u.yaw + rnd(-.3, .3); if (chance(.4)) u.orb *= -1; } return;
      }
      const tw = rt * .86; if (d > tw) this.steer(u, e.x, e.z, H ? 4 : d > 7 ? 5 : 3, dt, true); else { u.wy = face; u.ws = d < tw * .6 ? -1.1 : 0; u.wss = Math.sin(this.t * .7 + u.seed) * .55; } u.ready = damp(u.ready, 1, 6, dt); if (d < 9) u.wy = face; if (d < rt + .5) this.melee(u, e, dt);
      if (e.at < .4 && e.atk && e.tgt === u && d < 3.4 && u.blkT <= 0 && chance((u.sh ? 3.2 : 1.6) * u.sk * dt * 4)) u.blkT = rnd(.4, .8); if (e.ply && e.at < .4 && e.atk && d < 3.2 && u.blkT <= 0 && chance(u.sk * dt * 5)) u.blkT = rnd(.35, .7); return;
    }
    u.ready = damp(u.ready, d < 26 ? 1 : 0, 3, dt); if (g.form === 'kalkan' && u.sh && d < 130 && !H) u.wb = true;
    if (u.hero && t.i === 1) { const s = t.grp[0]; gx = s.x; gz = s.z + 0; } else { const s = this.slot(u); gx = s[0]; gz = s[1]; }
    const sd = Math.hypot(gx - u.x, gz - u.z); if (sd > .6) this.steer(u, gx, gz, H ? (sd > 24 ? 9 : sd > 6 ? 5 : 1.7) : sd > 14 ? 4.6 : sd > 4 ? 3 : 1.5, dt); else { u.ws = 0; u.wss = 0; u.wy = g.yaw; }
  }
  steer(u, x, z, sp, dt, keep) {
    if (this.cs && !u.post) { const r = this.cs.route(u.x, u.z, x, z); if (r === false) { const a = Math.atan2(u.x, u.z), inn = this.cs.inside(u.x, u.z, 1.5); if (inn) { x = 0; z = 18; } else { x = Math.sin(a) * 88; z = Math.cos(a) * 88; if (this.team[u.team].att) { x = lerp(x, (u.id % 40) - 20, .5); z = 118 + u.id % 13; } } if (Math.hypot(x - u.x, z - u.z) < 3) { u.ws = 0; u.wy = Math.atan2(-u.x, -u.z); return; } } else if (r) { x = r[0]; z = r[1]; } }
    let dx = x - u.x, dz = z - u.z; const d = Math.hypot(dx, dz) || .01; dx /= d; dz /= d;
    // engelden kaçınma
    const look = u.mounted ? 7 + u.sp * .5 : 3; const ob = this.S.near(u.x + dx * look * .6, u.z + dz * look * .6); if (ob && this.t > .5) { let sx = 0, sz = 0; for (const s of ob) { if (s.off || s.walk || s.rad > 14) continue; const ox = s.x - u.x, oz = s.z - u.z, f = ox * dx + oz * dz; if (f < 0 || f > look + s.rad) continue; const lt = ox * dz - oz * dx, w = s.rad + (u.mounted ? 1.3 : .7) - Math.abs(lt); if (w > 0) { const q = (lt > 0 ? -1 : 1) * w / (f + 1) * 1.5; sx += dz * q; sz += -dx * q; } } dx += sx; dz += sz; }
    u.wy = Math.atan2(dx, dz); u.ws = sp; u.wss = 0; void keep;
  }
  // ================================================================ dövüş
  melee(u, e, dt) {
    u.cd -= dt * (.7 + u.sk * .6); if (u.at < 1 || u.cd > 0 || u.rag || u.hitT < .35 || u.blkT > 0 || u.draw > .2) return; if (u.wpn === W_BOW) return; const rel = wrapA(Math.atan2(e.x - u.x, e.z - u.z) - u.yaw); if (!u.mounted && Math.abs(rel) > .9) return;
    if (u.mounted && u.wpn !== W_SWORD && Math.abs(rel) > 1.2) return; this.swing(u, u.wpn === W_SPEAR || u.wpn === W_LANCE ? 'durtme' : u.mounted ? (rel > 0 ? 'atsol' : 'atsag') : pick(['sagdan', 'soldan', 'tepeden', 'sagdan'])); u.cd = rnd(.5, 1.5) * (1.3 - u.sk * .5);
  }
  swing(u, key, hold) { u.atk = key; u.at = 0; u.hold = !!hold; u.pow = 0; u.hits = null; u.did = false; if (chance(.25)) snd.cry([u.x, u.z], .8); }
  shoot(u, e, dt) {
    if (u.arrows <= 0) return; const dx = e.x - u.x, dz = e.z - u.z, d = Math.hypot(dx, dz) || 1, v = u.mounted ? 47 : 53, ty = e.y + (e.mounted ? 1.75 : 1.1) - (u.y + (u.mounted ? 2.35 : 1.5)), tt = d / v, lx = (e.vx || 0) * tt * u.sk, lz = (e.vz || 0) * tt * u.sk; const ay = Math.atan2(dx + lx, dz + lz); u.wa = ay; u.wp = ballistic(Math.hypot(dx + lx, dz + lz), ty, v);
    if (u.mounted) { const r = wrapA(ay - u.yaw); if (Math.abs(r) > 2.7) { u.aim = damp(u.aim, 0, 4, dt); u.draw = 0; return; } } u.rel -= dt; u.aim = damp(u.aim, u.rel < .7 ? 1 : .35, 6, dt); if (u.rel > .2 || u.aim < .85) return;
    if (u.draw === 0 && u.lod < 2) snd.draw && 0; u.draw = Math.min(1, u.draw + dt / lerp(1.35, .85, u.sk)); if (u.draw < 1) { return; } u.holdT = (u.holdT || 0) + dt; if (u.holdT < .25) return; u.holdT = 0; const er = lerp(.045, .011, u.sk) * (u.mounted ? 1.35 : 1) * (this.cfg.weather === 'yagmur' ? 1.4 : 1); this.release(u, u.wa + gauss() * er, u.wp + gauss() * er * .7, v, u.dmg); u.rel = rnd(1.4, 2.9) * (1.35 - u.sk * .5);
  }
  release(u, yaw, pitch, v, dmg, fire) {
    const cy = Math.sin(yaw) * Math.cos(pitch), cz = Math.cos(yaw) * Math.cos(pitch), hy = u.y + (u.mounted ? 2.38 : 1.52); u.draw = 0; u.arrows--; u.rec = .2; this.fx.arrow(u.x + cy * .7, hy + Math.sin(pitch) * .5, u.z + cz * .7, cy * v + (u.mounted ? (u.vx || 0) * .6 : 0), Math.sin(pitch) * v, cz * v + (u.mounted ? (u.vz || 0) * .6 : 0), u, dmg, fire); snd.bow([u.x, u.z], u.ply ? 1.3 : 1);
  }
  // ================================================================ at gezintisi: ok hedefleri
  archery() {
    const T = this.T, cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#b99a5c'; g.fillRect(0, 0, 256, 256); [['#efe6d0', 118], ['#1d3f74', 92], ['#a8301f', 64], ['#e0b13a', 34], ['#a8301f', 7]].forEach(([c, r]) => { g.fillStyle = c; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); }); g.globalAlpha = .16; for (let i = 0; i < 900; i++) { g.strokeStyle = i % 2 ? '#000' : '#fff'; g.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; g.moveTo(x, y); g.lineTo(x + rnd(-9, 9), y + rnd(-9, 9)); g.stroke(); }
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const mk = o => { const m = new THREE.MeshStandardMaterial({ roughness: .95, ...o }); m.onBeforeCompile = fogU; return m; }, face = mk({ map: tx }), straw = mk({ color: '#a98a4f' }), wood = mk({ color: '#5a4128' }), dg = new THREE.CylinderGeometry(.8, .8, .2, 30).rotateX(Math.PI / 2), lg = new THREE.BoxGeometry(.09, 2.3, .09); this.tg = []; this.pts = 0; this.shots = 0;
    const road = x => { const R = [[-310, 60], [-90, 20], [0, 6], [120, -30], [310, 20]]; for (let i = 1; i < R.length; i++) if (x <= R[i][0]) return lerp(R[i - 1][1], R[i][1], (x - R[i - 1][0]) / (R[i][0] - R[i - 1][0])); return 20; }, L = [[-7, 50, 0], [3, 34, 0], [13, 14, 0]]; for (let i = 0; i < 14; i++) { const x = -190 + i * 29, s = i % 2 ? 1 : -1, z = road(x) + s * (11 + i * 7 % 15); L.push([x, z, s > 0 ? Math.PI : 0]); }
    for (const [x, z, yaw] of L) { const y = T.h(x, z), o = new THREE.Group(), d = new THREE.Mesh(dg, [straw, face, face]); d.position.y = 1.45; d.castShadow = d.receiveShadow = true; o.add(d); for (const k of [-1, 1]) { const l = new THREE.Mesh(lg, wood); l.position.set(k * .5, 1, -.16); l.rotation.z = k * -.16; l.castShadow = true; o.add(l); } o.position.set(x, y, z); o.rotation.y = yaw; this.scene.add(o); this.tg.push({ x, y: y + 1.45, z, s: Math.sin(yaw), c: Math.cos(yaw), o, sw: 0 }); this.S.circle(x, z, .45, y + .7, { tag: 'hedef' }); }
    this.tgD = [cv, tx, face, straw, wood, dg, lg];
  }
  hitTarget(a) {
    for (const t of this.tg) { if (Math.abs(a.x - t.x) > 4 || Math.abs(a.z - t.z) > 4) continue; const d0 = (a.px - t.x) * t.s + (a.pz - t.z) * t.c, d1 = (a.x - t.x) * t.s + (a.z - t.z) * t.c; if (d0 * d1 > 0 || Math.abs(d0 - d1) < 1e-5) continue; const k = d0 / (d0 - d1), x = lerp(a.px, a.x, k), y = lerp(a.py, a.y, k), z = lerp(a.pz, a.z, k), r = Math.hypot((x - t.x) * t.c - (z - t.z) * t.s, y - t.y) / .8; if (r > 1) continue; a.x = x; a.y = y; a.z = z; snd.thunk([x, z], 1.4); this.fx.chips(x, y, z, 5, [.7, .56, .3]); const p = r < .27 ? 10 : r < .51 ? 7 : r < .73 ? 4 : 2, u = this.player, m = Math.round(Math.hypot(x - u.x, z - u.z)), n = p * (u.mounted && u.sp > 5 ? 2 : 1); this.pts += n; this.hitT = .35; this.hitK = p === 10 ? 'kafa' : 'et'; this.ev.push({ k: 'söz', s: `${p === 10 ? 'Tam isabet' : 'İsabet'}: ${n} puan, ${m} m${n > p ? ', at üstünde' : ''}. Toplam ${this.pts}` }); return true; } return false;
  }
  arrowHit(a) { // uçuştaki okun çarpışması
    if (this.tg && this.hitTarget(a)) return { g: 1 };
    const L = Math.hypot(a.x - a.px, a.y - a.py, a.z - a.pz), n = Math.max(1, Math.ceil(L / .35)), T = this.T;
    for (let i = 1; i <= n; i++) {
      const k = i / n, x = lerp(a.px, a.x, k), y = lerp(a.py, a.y, k), z = lerp(a.pz, a.z, k);
      if (Math.abs(x) < HALF && Math.abs(z) < HALF && y < T.h(x, z) + .02) { a.x = x; a.y = y - .04; a.z = z; if (a.own.ply || chance(.3)) { snd.thunk([x, z], .6); this.fx.dust(x, y, z, .35); } return { g: 1 }; }
      if (a.t > .10) { const s = this.S.inside(x, y, z); if (s) { a.x = x; a.y = y; a.z = z; snd.thunk([x, z]); this.fx.chips(x, y, z, 3, s.tag === 'agac' || s.tag === 'kapi' ? [.4, .3, .2] : [.5, .47, .42]); return { g: 1 }; } }
      if (this.ram && this.ram.hp > 0 && a.own.team !== (this.team[0].att ? 0 : 1) && Math.abs(x - this.ram.x) < 1.5 && Math.abs(z - this.ram.z) < 3.3 && y < this.ram.y + 3.6) { this.ram.hp -= a.fire ? 22 : 2; return { gone: 1 }; }
      const l = this.hash.get(hk(x, z)); if (!l) continue;
      for (const e of l) {
        if (e.team === a.own.team || e.rag || e.gone) continue; const dx = x - e.x, dz = z - e.z, d2 = dx * dx + dz * dz, s = Math.sin(e.yaw), c = Math.cos(e.yaw);
        if (e.mounted) {
          const u = dx * c - dz * s, w = dx * s + dz * c, yy = y - e.y; if (yy > 1.45 && yy < 2.95 && d2 < .11) return this.arrowOn(a, e, x, y, z, yy > 2.45 ? 2 : yy > 1.95 ? 1 : 0); if (Math.abs(u) < .34 && Math.abs(w) < 1.25 && yy > .85 && yy < 1.75) return this.arrowHorse(a, e, x, y, z, w > .1 ? 1 : 0); if (Math.abs(u) < .16 && w > .8 && w < 1.7 && yy > 1.4 && yy < 2.3) return this.arrowHorse(a, e, x, y, z, 3);
        } else { const yy = y - e.y, tall = 1.80 - e.down * .5; if (yy > 0 && yy < tall && d2 < (yy > 1.45 ? .032 : .085)) return this.arrowOn(a, e, x, y, z, yy > 1.5 ? 2 : yy > .95 ? 1 : yy > .75 ? 0 : 9 + (chance(.5) ? 3 : 0)); }
      }
    }
    if (this.player && !a.own.ply && a.t < 6) { const p = this.player, d = Math.hypot(a.x - p.x, a.y - p.y - 1.6, a.z - p.z); if (d < 2.4 && a.own.team !== 0 && !a.wz) { a.wz = 1; snd.whiz([a.x, a.z]); } }
    return Math.abs(a.x) > HALF + 60 || Math.abs(a.z) > HALF + 60 ? { gone: 1 } : null;
  }
  arrowOn(a, e, x, y, z, bone) {
    a.x = x; a.y = y; a.z = z; const v = Math.hypot(a.vx, a.vy, a.vz), l = Math.hypot(a.vx, a.vz) || 1, fd = -(a.vx * Math.sin(e.yaw + e.tw) + a.vz * Math.cos(e.yaw + e.tw)) / l;
    if (e.sh && e.wpn !== W_BOW && fd > .25 && (e.blk > .5 || chance(e.wb ? .85 : .38))) { snd.shield([x, z], .7); this.fx.chips(x, y, z, 3); if (e.ply) { this.shake = Math.max(this.shake, .25); e.st -= 6; } return { row: e.row, bone: 16, gen: e.gen, unit: e }; }
    const k = Math.pow(v / 54, 1.7), hd = bone === 2; this.damage(e, a.dmg * k * (hd ? 2.3 : bone >= 9 ? .6 : 1), a.own, { x, y, z, dx: a.vx / v, dy: a.vy / v, dz: a.vz / v, imp: 1.6, head: hd, arrow: true }); return { row: e.row, bone, gen: e.gen, unit: e };
  }
  arrowHorse(a, e, x, y, z, bone) { a.x = x; a.y = y; a.z = z; const v = Math.hypot(a.vx, a.vy, a.vz); this.hurtHorse(e, a.dmg * .8 * Math.pow(v / 54, 1.6) * (e.hmesh === 'atzirh' ? .55 : 1), a.own, a.vx / v, a.vz / v); this.fx.blood(x, y, z, a.vx / v, 0, a.vz / v, 4); return { row: e.hrow, bone, gen: e.gen, unit: e }; }
  /** Yakın dövüş isabet anı */
  strike(u) {
    const R = REACH[u.wpn] + (u.mounted ? .35 : 0), ang = u.ply ? this.cy : u.yaw + (u.mounted ? (u.atk === 'atsol' ? .7 : u.atk === 'atsag' ? -.7 : 0) : 0); let best = null, bs = 1e9; const cand = [];
    for (const e of this.around(u.x, u.z)) { if (e.team === u.team || e.gone || e === u) continue; const dx = e.x - u.x, dz = e.z - u.z, d = Math.hypot(dx, dz), rr = R + (e.mounted ? .55 : .3) + (u.ply ? .35 : 0); if (d > rr || Math.abs(e.y - u.y) > 1.9) continue; const a = Math.abs(wrapA(Math.atan2(dx, dz) - ang)), lim = u.atk === 'durtme' ? .42 : u.mounted ? 1.25 : .95; if (a > lim + .35 / Math.max(d, .5)) continue; cand.push([a + d * .3, e, d]); }
    cand.sort((a, b) => a[0] - b[0]); const n = u.atk === 'durtme' ? 1 : u.ply ? 3 : 1; for (let i = 0; i < Math.min(n, cand.length); i++) this.hitMelee(u, cand[i][1], cand[i][2], i); void best; void bs; return cand.length;
  }
  hitMelee(u, e, d, idx) {
    const dx = (e.x - u.x) / (d || 1), dz = (e.z - u.z) / (d || 1), rv = Math.max(0, ((u.vx || 0) - (e.vx || 0)) * dx + ((u.vz || 0) - (e.vz || 0)) * dz), up = u.y + (u.mounted ? 1.2 : 0) - (e.y + (e.mounted ? 1.2 : 0)); const px = e.x - dx * .25, pz = e.z - dz * .25, py = e.y + (e.mounted ? 2.0 : 1.25);
    let dm = (u.hero && u.wpn === W_LANCE ? u.dLance : u.dmg) * (.85 + .3 * Math.random()) * (1 + rv * (u.wpn === W_LANCE ? .20 : u.wpn === W_SPEAR ? .07 : .085)) * (1 + (u.pow || 0) * .7) * (idx ? .6 : 1); if (u.ply && u.combo > 1) dm *= 1.08;
    // binekliye yerden: at da yaralanabilir
    if (e.mounted && !u.mounted && chance(u.wpn === W_SPEAR ? .55 : .4)) { this.hurtHorse(e, dm * .9, u, dx, dz); this.fx.blood(px, e.y + 1.2, pz, dx, 0, dz, 6); snd.flesh([e.x, e.z]); if (u.ply) this.mark(false); return; }
    const fd = -(dx * Math.sin(e.yaw + e.tw) + dz * Math.cos(e.yaw + e.tw)); if (e.blk > .5 && fd > .1 && !e.rag) {
      const brk = (u.pow || 0) > .8 || rv > 8; this.fx.spark(px, py, pz, 9, -dx, -dz); e.sh ? snd.shield([e.x, e.z]) : snd.clang([e.x, e.z]); if (e.ply) { e.st -= 14; this.shake = Math.max(this.shake, .35); vibrate(18); } e.kx += dx * (1.4 + rv * .4); e.kz += dz * (1.4 + rv * .4); if (!brk && e.st > 0) { u.stag = .35; if (u.ply) this.mark('blok'); if (chance(.35)) e.cd = 0; e.blkT = 0; if (e.st < 0) e.st = 0; return; } e.blk = 0; e.blkT = -.8; dm *= .45;
    }
    const head = up > .5 ? chance(.45) : u.atk === 'tepeden' ? chance(.4) : chance(.12); this.damage(e, dm * (head ? 1.7 : 1), u, { x: px, y: head ? py + .4 : py, z: pz, dx, dy: .1, dz, imp: (u.wpn === W_LANCE ? 5 : 2.6) + rv * .75, head, rv }); if (u.wpn === W_LANCE && rv > 6 && chance(.5) && !u.ply) { u.lbrk = true; this.fx.chips(px, py, pz, 8); }
  }
  damage(e, dm, by, i) {
    if (e.gone || e.hp <= 0 || this.over) return; let a = e.arm * (i.head ? .75 : 1); dm *= 1 - a; if (e.ply) dm *= .62; if (by?.ply) dm *= 1.1; e.hp -= dm; e.hitT = 0; e.blood = Math.min(1, e.blood + dm / e.max * .7); e.hz = -clamp(i.dx * Math.sin(e.yaw) + i.dz * Math.cos(e.yaw)) * .4 || .2; e.hx = clamp(i.dx * Math.cos(e.yaw) - i.dz * Math.sin(e.yaw), -1, 1) * .5; if (!e.hero || dm > 25) { if (e.at < .42) { e.at = 1; e.atk = null; } if (e.draw > 0 && !e.ply) e.draw = 0; }
    const ml = !i.arrow; if (e.arm > .35 && ml) snd.clang([e.x, e.z], .6); snd.flesh([e.x, e.z], i.arrow ? .6 : 1); if (e.arm > .35) this.fx.spark(i.x, i.y, i.z, 4, -i.dx, -i.dz); this.fx.blood(i.x, i.y, i.z, i.dx, i.dy, i.dz, clamp(Math.round(dm / 5), 3, 11)); if (chance(.5)) snd.cry([e.x, e.z], 1, true); if (by && by.blood !== undefined && ml) by.blood = Math.min(.7, by.blood + .03);
    if (e.ply) { this.hurt = Math.min(1, this.hurt + dm / 45); this.shake = Math.max(this.shake, .5); vibrate(40); } if (by?.ply) { this.mark(i.head ? 'kafa' : true); by.st = Math.min(100, by.st + 4); }
    if (e.hp <= 0) this.kill(e, by, i); else if (i.imp > 7 && !e.hero && !e.mounted || (i.imp > 9 && e.mounted && !e.ply && chance(.7))) this.knock(e, i.dx * i.imp * .6, 2.2, i.dz * i.imp * .6); else { const k = Math.min(3.5, i.imp * .5); e.kx += i.dx * k; e.kz += i.dz * k; }
  }
  hurtHorse(e, dm, by, dx, dz) {
    if (!e.mounted) return; e.hhp -= e.ply ? dm * .7 : dm; e.hbl = Math.min(1, (e.hbl || 0) + dm / e.hmax * .8); if (chance(.3)) snd.neigh([e.x, e.z]); if (by?.ply) this.mark(true); if (e.hhp > 0) { if (dm > 22 && chance(.3) && e.sp < 5) e.rearT = 1; return; }
    // at düştü
    const sp = e.sp, vx = Math.sin(e.yaw) * sp, vz = Math.cos(e.yaw) * sp, H = e.H, hrow = e.hrow, y0 = e.y; if (!e.rag) this.knock(e, vx * .85 + dx, 2.6 + sp * .12, vz * .85 + dz, true);
    rootMat(M1, e.x, y0, e.z, e.yaw, e.pit || 0, 0); const rag = new Ragdoll(H, M1, 1, (i, x, y, z) => [vx * .85 + dx + (i >= 10 && i < 20 ? -vx * .5 : 0), (y - y0 - 1) * -.6, vz * .85 + dz + (i >= 10 && i < 20 ? -vz * .5 : 0)]); this.freeRow(); this.dead.push({ kind: 'at', P: H, row: hrow, rag, mesh: e.hmesh, coat: e.coat, tint: this.team[e.team].tint, bl: Math.max(.5, e.hbl), seed: e.fx[2] }); snd.neigh([e.x, e.z], 1.6); for (let i = 0; i < 10; i++) this.fx.dust(e.x + rnd(-1, 1), y0, e.z + rnd(-1, 1), 1.1, vx, vz);
    e.mounted = false; e.H = null; e.hrow = undefined; e.k = e.hero ? 3 : e.T.wpn === W_BOW ? 1 : 0; if (e.wpn === W_LANCE) { e.wpn = W_SWORD; e.wmain = W_SWORD; } if (e.ply) this.say('Atın yere serildi!'); if (sp > 7) { e.hp -= e.ply ? 8 : 14; if (e.hp <= 0) this.kill(e, by, { dx, dy: 0, dz, imp: 2 }); }
  }
  knock(e, vx, vy, vz, keep) { // yere serme (kalkabilir)
    if (e.rag) { for (const i of [1, 2, 0]) e.rag.push(i, vx * .5, vy * .5, vz * .5); return; }
    rootMat(e.m, e.x, e.y, e.z, e.yaw); this.poseNow(e); if (e.mounted && !keep) this.loose(e); const y0 = e.y;
    e.rag = new Ragdoll(e.P, e.m, e.scale, (i, x, y) => [vx * (.7 + (y - y0) * .25) + rnd(-.4, .4), vy, vz * (.7 + (y - y0) * .25) + rnd(-.4, .4)]); e.up = 0; e.at = 1; e.atk = null; e.draw = 0; e.aim = 0; e.blk = 0; e.sp = 0; e.vx = e.vz = 0; e.upT = rnd(1.3, 2.2); this.dropItem(e);
  }
  loose(e) { // binicisiz at
    this.horses.push({ P: e.H, row: e.hrow, mesh: e.hmesh, coat: e.coat, tint: this.team[e.team].tint, x: e.x, y: e.y, z: e.z, yaw: e.yaw, sp: e.sp, wy: e.yaw + rnd(-.7, .7), ph: e.hph, hp: e.hhp, max: e.hmax, s: e.hsMul, bl: e.hbl || 0, gen: e.gen, seed: e.seed, t: rnd(9), fx: [e.hbl || 0, .3, e.seed] }); e.mounted = false; e.H = null; e.hrow = undefined; e.k = e.hero ? 3 : e.T.wpn === W_BOW ? 1 : 0; if (e.wpn === W_LANCE) e.wpn = e.wmain = W_SWORD;
  }
  kill(e, by, i) {
    e.hp = 0; const t = this.team[e.team], o = this.team[1 - e.team]; t.kills0 = (t.kills0 || 0) + 1; o.kills++; const vx = (e.vx || 0) + i.dx * i.imp, vz = (e.vz || 0) + i.dz * i.imp; if (e.tgt) e.tgt.eng = Math.max(0, (e.tgt.eng || 1) - 1);
    if (!e.rag) this.knock(e, vx, 1.2 + i.imp * .22, vz); else this.dropItem(e); if (!e.hero) t.lost[e.tid] = (t.lost[e.tid] || 0) + 1; e.gone = true; this.units.splice(this.units.indexOf(e), 1); this.freeRow(); if (e.hrow !== undefined) this.free.push(e.hrow);
    this.dead.push({ kind: 'er', P: e.P, row: e.row, rag: e.rag, u: e, bl: Math.max(.6, e.blood) }); if (chance(.7)) snd.cry([e.x, e.z], 1.4, true); this.fx.decal(e.x, e.z, rnd(.8, 1.5));
    if (by?.ply) { this.kills++; this.ev.push({ k: 'öldür', ad: e.name || e.T.ad, head: i.head, arrow: i.arrow, d: Math.hypot(e.x - by.x, e.z - by.z) }); if (i.head && i.arrow || i.rv > 8) { this.slow = .35; this.slowT = .45; } }
    const near = 14; for (const u of this.units) { const d2 = (u.x - e.x) ** 2 + (u.z - e.z) ** 2; if (d2 < near * near) u.mor += u.team === e.team ? -(e.hero ? 26 : 5.5) * (1.25 - u.sk * .6) : 1.6; }
    if (e.hero) { for (const u of this.units) if (u.team === e.team && !u.hero) u.mor -= 16; this.say(e.ply ? 'Yere düştün!' : `${e.name} düştü!`, true); if (e.ply) { this.pdead = true; this.pdT = 0; this.dcam = [e.P, 0]; } else this.team[e.team].heroDown = by?.ply ? 'oyuncu' : 'asker'; }
  }
  dropItem(e) { e.drop = { x: e.x + rnd(-.6, .6), y: e.y + 1.1, z: e.z + rnd(-.6, .6), vy: 1.5, a: rnd(TAU), p: .3, w: rnd(3, 7) }; e.drop2 = { x: e.x + rnd(-.7, .7), y: e.y + 1, z: e.z + rnd(-.7, .7), vy: 1, a: rnd(TAU), p: .3, w: rnd(2, 5) }; }
  leave(u) { const t = this.team[u.team]; u.gone = true; t.fled++; this.units.splice(this.units.indexOf(u), 1); this.fx.clearRow(u.row); this.free.push(u.row); if (u.hrow !== undefined) { this.fx.clearRow(u.hrow); this.free.push(u.hrow); } }
  mark(k) { this.hitT = .28; this.hitK = k; if (k !== 'blok') vibrate(12); }
  say(s, big) { this.ev.push({ k: big ? 'büyük' : 'söz', s }); }
  around(x, z) { const o = [], c = 3, S = ++this.stp; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = this.hash.get(hk(x + i * c, z + j * c)); if (l) for (const u of l) if (u.stp !== S) { u.stp = S; o.push(u); } } return o; }
  // ================================================================ oyuncu
  control(u, dt) {
    const I = this.inp, H = u.mounted; this.cy = wrapA(this.cy + I.lx); this.cp = clamp(this.cp + I.ly, -.75, .85); I.lx = I.ly = 0; if (u.rag) return; const mag = Math.min(1, Math.hypot(I.mx, I.my)), ja = Math.atan2(-I.mx, I.my), mv = mag > .12;
    if (I.wpn !== null && u.at >= 1) { let w = I.wpn === 'next' ? u.has[(u.has.indexOf(u.wpn) + 1) % u.has.length] : I.wpn; if (w === W_LANCE && !H) w = I.wpn === 'next' ? W_SWORD : u.wpn; if (w !== u.wpn) { u.wpn = w; u.draw = 0; u.aim = 0; snd.ui(); } I.wpn = null; }
    if (I.mount) { I.mount = false; this.mountToggle(u); } const st = u.st; u.st = Math.min(100, u.st + dt * (mag > .85 ? 3 : 9));
    if (H) {
      if (mv) { u.wy = this.cy + ja; const back = Math.abs(ja) > 2.5 && u.sp < 2.4; if (back) { u.wy = u.yaw; u.ws = -1.6; } else { u.ws = mag < .45 ? 2 + mag * 3 : mag < .86 ? 3 + mag * 5.5 : 13.2 * u.hsMul * (st > 2 || !I.run ? .92 : .75); if (I.run && st > 2) { u.ws *= 1.12; u.st -= dt * 14; } } if (!I.look && Math.abs(ja) < 1.4) { this.lookIdle = (this.lookIdle || 0) + dt; if (this.lookIdle > 1.1 && u.wpn !== W_BOW) this.cy = dampA(this.cy, u.yaw, .9, dt); } else this.lookIdle = 0; } else { u.ws = 0; u.wy = u.yaw; }
      if (I.jump) { I.jump = false; if (!u.air && u.sp > 4 && u.st > 12) { u.vy = 5.0; u.air = .01; u.st -= 14; snd.hoof([u.x, u.z], 1.5); } else if (!u.air && u.sp < 1.5) { u.rearT = 1; snd.neigh([u.x, u.z]); } }
    } else {
      const fight = u.at < 1 || I.blk || u.aim > .3 || (u.tgt && Math.hypot(u.tgt.x - u.x, u.tgt.z - u.z) < 6); const sp = mag < .5 ? 1.8 : mag < .86 ? 3.6 : 5.7 * (fight ? .72 : 1); if (mv) { if (fight) { u.wy = this.cy; u.ws = Math.cos(ja) * sp * (Math.cos(ja) < 0 ? .6 : 1); u.wss = Math.sin(ja) * sp * .75; } else { u.wy = this.cy + ja; u.ws = sp; u.wss = 0; } } else { u.ws = 0; u.wss = 0; if (fight) u.wy = this.cy; } u.ready = damp(u.ready, fight ? 1 : .15, 6, dt); if (I.jump) { I.jump = false; if (!u.air && u.st > 8) { u.vy = 3.7; u.air = .01; u.st -= 8; } }
    }
    u.tT -= dt; if (u.tT <= 0) { u.tT = .3; this.target(u); }
    // silah
    const tw = wrapA(this.cy - u.yaw); u.blk = damp(u.blk, I.blk && u.st > 3 && u.at >= .7 ? 1 : 0, 14, dt); if (I.blk) u.st -= dt * 3;
    if (u.wpn === W_BOW) {
      u.wa = this.cy; u.blk = 0; if (I.atk && u.arrows > 0 && !(u.rec > 0)) { if (u.draw === 0 && u.aim > .5) snd.draw(); u.aim = damp(u.aim, 1, 12, dt); if (u.aim > .7) u.draw = Math.min(1, u.draw + dt / (.85 / (1 + .06 * (u.nis || 0)))); u.wp = this.aimAt(u).p; } else { if (u.draw > .28) { const A = this.aimAt(u), v = u.vBow * lerp(.55, 1, u.draw), e = .004 + (1 - u.draw) * .02 + (H ? .0015 * u.sp * .3 : 0); this.release(u, A.y + gauss() * e, A.p + gauss() * e, v, u.dBow * lerp(.5, 1, u.draw)); this.shake = Math.max(this.shake, .12); vibrate(10); } u.draw = 0; u.aim = damp(u.aim, 0, 2.2, dt); }
      if (I.sw) I.sw = null; u.tw2 = clamp(tw, -2.6, 2.6); return;
    }
    u.aim = damp(u.aim, 0, 8, dt); u.tw2 = H ? clamp(tw, -1.9, 1.9) * (u.at < 1 || I.blk ? .8 : .25) : clamp(tw, -1, 1) * .5; const ready = u.wpn === W_LANCE; if (H) u.ready = damp(u.ready, ready && (u.sp > 6 || I.atk) ? 1 : 0, 5, dt);
    if (I.atk && u.at >= 1 && !(u.stag > 0) && u.st > 4 && !ready) { const near = u.tgt, rel = near ? wrapA(Math.atan2(near.x - u.x, near.z - u.z) - u.yaw) : tw; let key = H ? ((Math.abs(tw) > .35 ? tw : rel) > 0 ? 'atsol' : 'atsag') : ['sagdan', 'soldan', 'tepeden'][u.combo % 3]; if (I.sw && !H) key = I.sw; u.combo = this.t - (u.lastA || 0) < 1.4 ? u.combo + 1 : 0; u.lastA = this.t; this.swing(u, key, true); u.st -= 6; I.sw = null; }
    if (ready && I.atk && u.at >= 1 && u.sp < 6 && u.st > 4) { this.swing(u, 'durtme', true); u.st -= 7; } if (u.hold && I.sw && u.at < .36 && !H) { u.atk = I.sw; I.sw = null; } if (u.hold && !I.atk) u.hold = false;
  }
  /** Kamera ışınından ok açısı */
  aimAt(u) {
    const ox = this.cam.position.x, oy = this.cam.position.y, oz = this.cam.position.z, cp = Math.cos(this.cp), dx = Math.sin(this.cy) * cp, dy = -Math.sin(this.cp), dz = Math.cos(this.cy) * cp; let D = 130, hit = null; for (let t = 5; t < 170; t += 1.2) { const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t; if (Math.abs(x) > HALF || Math.abs(z) > HALF) break; if (y < this.T.h(x, z) || (this.cs && t > 8 && this.S.inside(x, y, z))) { D = t; break; } }
    for (const t of this.tg || []) { const q = dx * t.s + dz * t.c, k = ((t.x - ox) * t.s + (t.z - oz) * t.c) / q; if (Math.abs(q) > .05 && k > 3 && k < D && Math.hypot(ox + dx * k - t.x, oy + dy * k - t.y, oz + dz * k - t.z) < .95) D = k; }
    let tx = ox + dx * D, ty = oy + dy * D, tz = oz + dz * D, bs = settings.nisan ? .040 : .012; const v = u.vBow * lerp(.55, 1, Math.max(u.draw, .7)), hy = u.y + (u.mounted ? 2.38 : 1.52);
    for (const e of this.units) { if (e.team === u.team || e.rag) continue; const ex = e.x - ox, ey = e.y + (e.mounted ? 2.0 : 1.3) - oy, ez = e.z - oz, l = Math.hypot(ex, ey, ez); if (l > D + 6 || l > 150) continue; const c = (ex * dx + ey * dy + ez * dz) / l, a = Math.acos(clamp(c, -1, 1)); if (a < bs + .35 / l) { bs = a; hit = e; } }
    this.aimE = hit; if (hit) { const d = Math.hypot(hit.x - u.x, hit.z - u.z), tt = d / v, q = settings.nisan ? .9 : 0; const rx = ox + dx * d / cp, rz = oz + dz * d / cp; tx = lerp(rx, hit.x, q) + (hit.vx || 0) * tt * q; tz = lerp(rz, hit.z, q) + (hit.vz || 0) * tt * q; ty = lerp(oy + dy * d / cp, hit.y + (hit.mounted ? 1.95 : 1.25), settings.nisan ? .55 : 0); }
    const fl = Math.hypot(tx - u.x, tz - u.z) / v * .6, ax = tx - u.x - (u.mounted ? (u.vx || 0) * fl : 0), az = tz - u.z - (u.mounted ? (u.vz || 0) * fl : 0), d = Math.hypot(ax, az); return { y: Math.atan2(ax, az), p: clamp(ballistic(Math.max(2, d), ty - hy, v * d * .0038 / (Math.exp(d * .0038) - 1 || 1)), -1.2, 1), d };
  }
  mountToggle(u) {
    if (u.mounted) { if (u.sp > 4) { this.say('Önce yavaşla'); return; } this.loose(u); const h = this.horses[this.horses.length - 1]; h.wy = h.yaw; h.stay = 1e9; h.sp = 0; u.x += Math.cos(u.yaw) * 1.1; u.z -= Math.sin(u.yaw) * 1.1; u.k = 3; return; }
    let b = null, bd = 9; for (const h of this.horses) { const d = Math.hypot(h.x - u.x, h.z - u.z); if (d < bd && d < (h.stay ? 9 : 4)) { bd = d; b = h; } } if (!b) { this.say('Yakında boş at yok'); return; }
    this.horses.splice(this.horses.indexOf(b), 1); u.mounted = true; u.H = b.P; u.hrow = b.row; u.hmesh = b.mesh; u.coat = b.coat; u.hhp = b.hp; u.hmax = b.max; u.hsMul = b.s; u.hbl = b.bl; u.x = b.x; u.y = b.y; u.z = b.z; u.yaw = b.yaw; u.sp = b.sp; u.hph = b.ph; u.gen = b.gen === u.gen ? u.gen : u.gen; snd.neigh([u.x, u.z], .8);
  }
  canMount() { const u = this.player; return u && !u.rag && !u.mounted && this.horses.some(h => Math.hypot(h.x - u.x, h.z - u.z) < (h.stay ? 9 : 4)); }
  // ================================================================ hareket
  ground(u, snap) { const g = Math.abs(u.x) < HALF && Math.abs(u.z) < HALF ? this.T.h(u.x, u.z) : 0, f = this.S.floor(u.x, u.z, snap ? g + .5 : u.y, g); if (snap) u.y = f; return f; }
  move(u, dt) {
    const H = u.mounted; u.t += dt; u.hitT += dt; u.hx = damp(u.hx, 0, 7, dt); u.hz = damp(u.hz, 0, 7, dt); if (u.stag > 0) u.stag -= dt; if (u.rec > 0) u.rec -= dt; const wy = u.wy ?? u.yaw; let ws = u.ws || 0; const oy = u.yaw;
    if (H) {
      const g = this.slopeAt(u); if (u.rearT > 0) { u.rearT -= dt * .75; ws = 0; } const mx = 13.4 * u.hsMul * (u.hhp < u.hmax * .35 ? .8 : 1); ws = Math.min(ws, mx) * clamp(1 - g * 1.5, .45, 1.08); const dy = wrapA(wy - u.yaw), tr = lerp(2.9, .95, clamp(Math.abs(u.sp) / 12)); if (!u.ply && Math.abs(dy) > 1.3 && u.sp > 5) ws = Math.min(ws, 5.5); const k = clamp(dy * 3.2, -tr, tr); u.turn = damp(u.turn, u.air ? 0 : k * clamp(Math.abs(u.sp) / 3 + .25), 7, dt); if (!u.air) u.yaw += u.turn * dt;
      const acc = ws > u.sp ? (u.sp < 3 ? 4.2 : lerp(5.2, 2.4, u.sp / 12)) : u.sp > 8 ? 6.5 : 8; if (!u.air) u.sp += clamp(ws - u.sp, -acc * dt, acc * dt); if (Math.abs(u.sp) < .05 && !ws) u.sp = 0; u.vx = Math.sin(u.yaw) * u.sp + u.kx; u.vz = Math.cos(u.yaw) * u.sp + u.kz;
      const p0 = u.hph; u.hph += dt * horseFreq(u.sp) * (Math.abs(u.sp) > .1 ? 1 : 0) * (u.sp < 0 ? -1 : 1); if (Math.abs(u.sp) > .8 && !u.air) { const b = u.sp > 7 ? 3 : 2; if (Math.floor(p0 * b) !== Math.floor(u.hph * b)) { snd.hoof([u.x, u.z], clamp(u.sp / 9, .3, 1), this.cs && this.cs.inside(u.x, u.z)); if (u.sp > 4 && u.lod < 2) this.fx.dust(u.x - Math.sin(u.yaw) * .7, u.y, u.z - Math.cos(u.yaw) * .7, clamp(u.sp / 9, .4, 1), u.vx, u.vz); } }
    } else {
      const sl = clamp(1 - this.slopeAt(u) * 1.1, .5, 1.05), stag = u.stag > 0 || u.hitT < .25 ? .3 : 1, ar = 1 - u.arm * .22; const dy = wrapA(wy - u.yaw); u.yaw += clamp(dy * 9, -7, 7) * dt; if (!u.air) { u.sp = damp(u.sp, ws * sl * stag * ar * (u.blk > .5 ? .6 : 1), 7, dt); u.ss = damp(u.ss, (u.wss || 0) * sl * stag * ar, 7, dt); } const s = Math.sin(u.yaw), c = Math.cos(u.yaw); u.vx = s * u.sp + c * u.ss + u.kx; u.vz = c * u.sp - s * u.ss + u.kz; const tot = Math.hypot(u.sp, u.ss), p0 = u.ph; if (tot > .12) u.ph += dt * humanFreq(tot) * (u.sp < -.1 ? -1 : 1); if (tot > .8 && Math.floor(p0 * 2) !== Math.floor(u.ph * 2) && u.lod < 2) snd.step([u.x, u.z], u.ply ? 1.5 : 1);
    }
    u.kx *= Math.exp(-5 * dt); u.kz *= Math.exp(-5 * dt); u.x += u.vx * dt; u.z += u.vz * dt;
    if (u.ply && this.mode === 'gezinti' || u.mode !== 'kaç') { u.x = clamp(u.x, -EDGE, EDGE); u.z = clamp(u.z, -EDGE, EDGE); }
    const r = H ? .75 : .38, hit = this.S.push(u, r); if (H) { FR.x = u.x + Math.sin(u.yaw) * 1.05; FR.y = u.y; FR.z = u.z + Math.cos(u.yaw) * 1.05; const hx = FR.x, hz = FR.z, h2 = this.S.push(FR, .45); if (h2) { u.x += FR.x - hx; u.z += FR.z - hz; const into = -(Math.sin(u.yaw) * h2[0] + Math.cos(u.yaw) * h2[1]); if (into > .5 && u.sp > 3) { if (u.sp > 8) { if (u.ply) { this.shake = .6; vibrate(30); } u.rearT = .7; snd.neigh([u.x, u.z]); } u.sp *= .25; } } } void hit;
    const g = this.ground(u); if (u.air || u.y > g + .35) { u.vy -= G * dt * 1.15; u.y += u.vy * dt; u.air = Math.min(1, (u.air || .01) + dt * 5); if (u.y <= g) { const v = -u.vy; u.y = g; u.air = 0; u.vy = 0; if (v > 2) { snd.hoof([u.x, u.z], H ? 1.3 : .5); for (let i = 0; i < (H ? 5 : 1); i++) this.fx.dust(u.x, u.y, u.z, .9); if (u.ply && H) this.shake = Math.max(this.shake, .3); } if (v > 9.5) this.damage(u, (v - 9) * 14, null, { x: u.x, y: u.y, z: u.z, dx: 0, dy: 0, dz: 0, imp: 0 }); } } else { u.y = g > u.y ? lerp(u.y, g, Math.min(1, dt * 18)) : lerp(u.y, g, Math.min(1, dt * 14)); u.vy = 0; }
    void oy;
  }
  slopeAt(u) { const s = Math.sin(u.yaw), c = Math.cos(u.yaw), sg = u.sp < 0 ? -1 : 1; if (Math.abs(u.x) > HALF - 3 || Math.abs(u.z) > HALF - 3) return 0; u.grade = (this.T.h(u.x + s * 1.2, u.z + c * 1.2) - this.T.h(u.x - s * 1.2, u.z - c * 1.2)) / 2.4; return u.grade * sg; }
  collide(dt) {
    this.hash.clear(); for (const u of this.units) { const k = hk(u.x, u.z); let l = this.hash.get(k); if (!l) this.hash.set(k, l = []); l.push(u); if (u.mounted) { const k2 = hk(u.x + Math.sin(u.yaw) * 1.1, u.z + Math.cos(u.yaw) * 1.1); if (k2 !== k) { let q = this.hash.get(k2); if (!q) this.hash.set(k2, q = []); q.push(u); } const k3 = hk(u.x - Math.sin(u.yaw), u.z - Math.cos(u.yaw)); if (k3 !== k && k3 !== k2) { let q = this.hash.get(k3); if (!q) this.hash.set(k3, q = []); q.push(u); } } }
    for (const u of this.units) {
      if (u.rag || u.gone) continue; for (const e of this.around(u.x, u.z)) {
        if (e.id <= u.id && !(u.mounted && !e.mounted) || e === u || e.rag || e.gone || Math.abs(e.y - u.y) > 1.6) continue; if (e.mounted && !u.mounted) continue; const dx = e.x - u.x, dz = e.z - u.z;
        if (u.mounted) { // at gövdesi kapsülü
          const s = Math.sin(u.yaw), c = Math.cos(u.yaw), f = clamp(dx * s + dz * c, -.9, 1.35), qx = dx - s * f, qz = dz - c * f, d = Math.hypot(qx, qz) || .01, R = e.mounted ? 1.02 : .82; if (d > R) continue; const nx = qx / d, nz = qz / d, o = R - d;
          if (!e.mounted && e.team !== u.team && u.sp > 4.6 && !u.air && f > .2) { this.trample(u, e, nx, nz); continue; } const k = e.mounted ? .5 : .88; e.x += nx * o * k; e.z += nz * o * k; u.x -= nx * o * (1 - k); u.z -= nz * o * (1 - k); if (e.team !== u.team && u.sp > 2 && f > .8) u.sp *= 1 - dt * 3;
        } else { const d = Math.hypot(dx, dz) || .01, R = .74; if (d > R) continue; const o = (R - d) * .5; if (u.post || e.post) continue; e.x += dx / d * o; e.z += dz / d * o; u.x -= dx / d * o; u.z -= dz / d * o; }
      }
    }
  }
  trample(u, e, nx, nz) {
    if (e.trT > this.t) return; e.trT = this.t + .7; const s = Math.sin(u.yaw), c = Math.cos(u.yaw), fd = -(s * Math.sin(e.yaw) + c * Math.cos(e.yaw)); if (e.wpn === W_SPEAR && e.ready > .5 && fd > .55 && !e.hero && e.at >= 1) { this.fx.blood(e.x + s * .4, e.y + 1.2, e.z + c * .4, -s, .2, -c, 8); snd.flesh([e.x, e.z], 1.5); this.hurtHorse(u, u.sp * 7 * (u.hmesh === 'atzirh' ? .6 : 1), e, -s, -c); u.sp *= .35; u.rearT = 1; if (chance(.4)) this.knock(e, s * 4, 2, c * 4); return; }
    const v = u.sp; this.damage(e, (v - 3) * 3.6 * (u.hmesh === 'atzirh' ? 1.25 : 1), u, { x: e.x, y: e.y + 1, z: e.z, dx: s, dy: .2, dz: c, imp: 1 }); if (!e.gone) { if (v > 5.5) this.knock(e, s * v * .75 + nx * 2, 2 + v * .18, c * v * .75 + nz * 2); else { e.kx += nx * 4; e.kz += nz * 4; } } u.sp *= e.arm > .3 ? .80 : .87; snd.shield([e.x, e.z], 1); if (u.ply) { this.shake = Math.max(this.shake, .4); vibrate(20); }
  }
  // ================================================================ ana döngü
  update(dt0) {
    if (this.slowT > 0) { this.slowT -= dt0; if (this.slowT <= 0) this.slow = 1; } const dt = dt0 * (this.slow < 1 ? this.slow : 1); this.t += dt; const p = this.player;
    if (p && !p.gone) this.control(p, dt); else { this.cy = wrapA(this.cy + this.inp.lx); this.cp = clamp(this.cp + this.inp.ly, -.3, .8); this.inp.lx = this.inp.ly = 0; } for (const t of this.team) this.brain(t, dt); this.collide(dt);
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; if (!u) continue; if (u.rag) { this.ragUnit(u, dt); continue; } if (!u.ply) { this.think(u, dt); if (u.gone) continue; this.morale(u, dt); u.blkT = u.blkT > 0 ? u.blkT - dt : Math.min(0, u.blkT + dt); u.blk = damp(u.blk, u.blkT > 0 && u.at >= .7 || u.wb && u.at >= 1 ? 1 : 0, 12, dt); u.tw2 = u.wpn === W_BOW && u.aim > .05 ? clamp(wrapA((u.wa ?? u.yaw) - u.yaw), -2.6, 2.6) : u.mounted && u.at < 1 && u.tgt ? clamp(wrapA(Math.atan2(u.tgt.x - u.x, u.tgt.z - u.z) - u.yaw), -1.5, 1.5) * .6 : 0; if (u.wpn !== W_BOW) { u.aim = damp(u.aim, 0, 8, dt); u.draw = 0; } } this.move(u, dt); this.weapon(u, dt); }
    this.looseHorses(dt); this.reinforce(dt); if (this.siege) this.siegeStep(dt); this.cs?.update(dt); this.fx.update(dt, this.cam, a => this.arrowHit(a), (x, z) => this.T.h(clamp(x, -HALF, HALF), clamp(z, -HALF, HALF))); this.env.update(dt);
    this.follow(dt0); this.draw(dt); this.T.update(dt, this.cam, p ? p.x : 0, p ? p.y : 0, p ? p.z : 0); this.sound(dt0); this.check(dt); this.hitT -= dt0; this.hurt = Math.max(0, this.hurt - dt0 * .55); this.shake = Math.max(0, this.shake - dt0 * 1.7);
  }
  weapon(u, dt) {
    u.tw = dampA(u.tw, u.tw2 || 0, 9, dt); u.ap = damp(u.ap, u.wpn === W_BOW ? (u.wp || 0) : 0, 9, dt); if (u.at >= 1) { u.atk = null; } else {
      const sp = (u.wpn === W_SWORD ? 1.28 : u.wpn === W_SPEAR ? 1.12 : 1.05) * (u.stag > 0 ? .35 : 1) * (.85 + u.sk * .3); if (u.hold && u.at >= .335) { u.at = .335; u.pow = Math.min(1, u.pow + dt * 1.4); } else { const a0 = u.at; u.at += dt * sp * (u.at < .34 ? 1.15 : u.at < .66 ? .92 : 1.25); if (a0 < .36 && u.at >= .36) snd.swing([u.x, u.z], u.ply ? 1.3 : .8); } if (!u.did && u.at >= .47) { const n = this.strike(u); u.did = u.at > .60 || n > 0; if (n && u.ply) this.shake = Math.max(this.shake, .22); }
    }
    // koltuk altı kargı
    if (u.mounted && u.wpn === W_LANCE && u.ready > .7 && u.sp > 6 && !(u.lcT > this.t)) { const s = Math.sin(u.yaw), c = Math.cos(u.yaw); for (const e of this.around(u.x + s * 2.4, u.z + c * 2.4)) { if (e.team === u.team || e.gone || e.rag) continue; const dx = e.x - u.x, dz = e.z - u.z, f = dx * s + dz * c, l = dx * c - dz * s; if (f < 1.2 || f > 3.7 || l > .55 || l < -1.35) continue; u.lcT = this.t + .55; u.pow = .5; u.atk = 'durtme'; this.hitMelee(u, e, Math.hypot(dx, dz), 0); u.atk = null; if (u.ply) this.shake = .5; break; } }
  }
  morale(u, dt) {
    if (u.hero || this.mode === 'yagma' && u.team === 1 && 0) return; const t = this.team[u.team], a = this.alive1[u.team], b = this.alive1[1 - u.team], r = a / Math.max(1, a + b); const cap = (20 + 80 * clamp(r * 1.3) * (.4 + .6 * clamp((a + t.res.length) / t.start)) + u.sk * 14) * (.7 + t.mor / 233); u.mor = u.mor > cap ? Math.max(cap, u.mor - dt * 3.5) : Math.min(cap, u.mor + dt * 1.6 * (.6 + u.sk)); if (u.mode === 'kaç') { if (u.mor > 45) { u.mode = 'dövüş'; } return; } if (a <= 4 && b > a * 3) u.mor -= dt * 14; if (u.mor < 31 - u.sk * 12 && !(this.siege && !t.att && u.post) && this.t > 12) { u.mode = 'kaç'; u.post = null; u.aim = u.draw = 0; if (chance(.4)) snd.cry([u.x, u.z], 1.2, true); }
  }
  ragUnit(u, dt) {
    if (!u.up) { u.rag.step(dt, this.gr); const j = u.P.j; u.x = clamp(j[0], -EDGE, EDGE); u.z = clamp(j[2], -EDGE, EDGE); const g = this.ground(u); u.y = Math.min(u.y, Math.max(g, j[1] - .4)); u.y = lerp(u.y, g, .2); u.upT -= dt; if (u.rag.age > 1 && u.upT <= 0) { u.up = 0.001; u.y = this.ground(u, !this.cs); u.J0 = j.slice(); u.H0 = u.P.h.slice(); u.yaw = Math.atan2(j[6] - j[0], j[8] - j[2]); if (u.tgt) u.yaw = Math.atan2(u.tgt.x - u.x, u.tgt.z - u.z); if (u.ply) u.yaw = this.cy; u.Pn = u.Pn || new Pose('human'); } return; }
    u.up += dt / (u.ply ? .95 : 1.25); u.sp = u.ss = u.vx = u.vz = 0; u.t += dt; if (u.up >= 1) { u.up = 0; u.rag = null; u.down = 0; u.J0 = u.H0 = null; u.drop = u.drop2 = null; u.at = 1; u.cd = rnd(.3, .8); }
  }
  looseHorses(dt) {
    for (let i = this.horses.length - 1; i >= 0; i--) { const h = this.horses[i]; h.t += dt; const ws = h.stay ? 0 : 7.5; if (h.stay && this.player && this.player.gone) h.stay = 0; if (!h.stay && Math.random() < dt * .5) h.wy += rnd(-.6, .6); if (Math.abs(h.x) > EDGE - 20 || Math.abs(h.z) > EDGE - 20) { if (this.cs === null && Math.hypot(h.x, h.z) > EDGE) { this.horses.splice(i, 1); this.fx.clearRow(h.row); this.free.push(h.row); continue; } } h.yaw = dampA(h.yaw, h.wy, 1.4, dt); h.sp = damp(h.sp, ws * h.s, 1.1, dt); h.ph += dt * (h.sp > .1 ? horseFreq(h.sp) : 0); h.x += Math.sin(h.yaw) * h.sp * dt; h.z += Math.cos(h.yaw) * h.sp * dt; if (this.S.push(h, .8)) h.wy += rnd(1, 2) * dt * 6; if (Math.abs(h.x) > EDGE || Math.abs(h.z) > EDGE) { this.horses.splice(i, 1); this.fx.clearRow(h.row); this.free.push(h.row); continue; } h.y = lerp(h.y, this.T.h(h.x, h.z), .3); }
  }
  reinforce(dt) {
    this.alive1 = [0, 0]; for (const u of this.units) if (u.mode !== 'kaç') this.alive1[u.team]++; for (const t of this.team) { t.spawnT -= dt; if (!t.res.length || t.spawnT > 0 || this.over) continue; const n = this.units.reduce((s, u) => s + (u.team === t.i ? 1 : 0), 0), gap = this.capT[t.i] - n; if (gap < Math.min(5, t.res.length)) continue; t.spawnT = 7; let c = 0; const [hx, hz] = t.home; for (let i = 0; i < Math.min(gap, 10) && t.res.length && this.free.length > 10; i++) { const u = this.spawn(t.i, t.res.pop()); if (!u) break; u.x = hx + rnd(-16, 16); u.z = hz + rnd(-3, 3); if (this.siege && !t.att) { u.x = rnd(-8, 8); u.z = rnd(-12, -8); if (u.T.k === 1) { const p = this.cs.posts.find(p => !this.units.some(q => q.post === p)); if (p) { u.post = p; u.x = p.x; u.z = p.z; u.y = p.y; } } } u.yaw = hz > 0 ? Math.PI : 0; if (!u.post) this.ground(u, true); c++; } if (c) { this.assign(t); this.say(t.i ? `Düşmana takviye geldi: ${c} asker` : `Takviye geldi: ${c} asker`); snd.horn(.35); } }
  }
  siegeStep(dt) {
    const c = this.cs, at = this.team.find(t => t.att), df = this.team[1 - at.i]; let crew = 0; for (const u of this.units) if (u.team === at.i && !u.mounted && !u.rag && Math.hypot(u.x - this.ram.x, u.z - this.ram.z) < 7) crew++;
    if (!c.gateOpen && this.ram.hp > 0) { // itici ekip
      if ((this.crT = (this.crT || 0) - dt) <= 0) { this.crT = .5; let k = 0; for (const u of this.units) { u.crew = null; if (u.team !== at.i || u.k !== 0 || u.hero || u.rag || u.mounted || u.mode === 'kaç' || k >= 8) continue; u.crewI = k++; u.crew = [0, 0]; } } for (const u of this.units) if (u.crew) { const s = u.crewI % 2 ? 1 : -1; u.crew[0] = this.ram.x + s * 2.15; u.crew[1] = this.ram.z + 2.3 - Math.floor(u.crewI / 2) * 1.5; }
      if (this.ram.update(dt, crew, GATE_Z)) { const br = c.hitGate(48 + crew * 3); snd.ram([0, GATE_Z]); this.fx.chips(0, c.gy + 1.6, GATE_Z + 1, 9); this.fx.dust(0, c.gy + 1, GATE_Z + 1, 1.2); const p = this.player; if (p && Math.hypot(p.x, p.z - GATE_Z) < 40) this.shake = Math.max(this.shake, .35); if (br) this.opened('Kapı kırıldı!'); }
    } else { if (this.crT !== null) { this.crT = null; for (const u of this.units) u.crew = null; } if (this.ram.hp <= 0 && !this.ramF) { this.ramF = 1; this.fx.fire(this.ram.x, this.ram.y + 1, this.ram.z, 1.1); this.say('Koçbaşı yandı!', true); } }
    for (const t of this.trebs) if (t.update(dt, this.units.length > 0 && this.t > 6)) { const [x, y, z] = t.tip(); const b = !c.breach, [bx, bz] = c.breachPos, tx = b ? bx + rnd(-4, 4) : rnd(-26, 26), tz = b ? bz + rnd(-.5, 2) : rnd(-20, 24), ty = c.gy + (b ? rnd(2, 6.5) : 1), d = Math.hypot(tx - x, tz - z), h = ty - y, a = .82, v = Math.sqrt(G * d * d / (2 * Math.cos(a) ** 2 * (d * Math.tan(a) - h))) * rnd(.985, 1.015), ya = Math.atan2(tx - x, tz - z); this.fx.rock(x, y, z, Math.sin(ya) * Math.cos(a) * v, Math.sin(a) * v, Math.cos(ya) * Math.cos(a) * v, .55, true, r => this.boulder(r, at.i)); snd.swing([t.x, t.z], 3); }
    // bayrak ele geçirme
    let A = 0, D = 0; for (const u of this.units) { if (u.rag) continue; const d = Math.hypot(u.x, u.z); if (d < 11) u.team === at.i ? A += u.hero ? 2 : 1 : D += u.hero ? 2 : 1; } if (A > D && (c.gateOpen || c.breach)) this.capt = Math.min(1, this.capt + dt * clamp((A - D) / 6, .2, 1) / 16); else if (D >= A) this.capt = Math.max(0, this.capt - dt / 14); c.mainFlag.position.y = c.gy + 6.9 - this.capt * 4.2; if (this.capt >= 1) this.end(at.i, 'bayrak'); void df;
  }
  opened(s) { this.say(s, true); snd.boom([0, GATE_Z], .8); snd.horn(); this.shake = Math.max(this.shake, .5); for (const u of this.units) u.mor += u.team === this.team.find(t => t.att).i ? 16 : -8; }
  boulder(r, team) {
    const c = this.cs, s = this.S.inside(r.x, r.y, r.z); const boom = () => { this.fx.burst(r.x, r.y, r.z); snd.boom([r.x, r.z]); const p = this.player; if (p) this.shake = Math.max(this.shake, clamp(1.1 - Math.hypot(p.x - r.x, p.z - r.z) / 60)); for (const u of [...this.units]) { const d = Math.hypot(u.x - r.x, u.z - r.z); if (d < 4.2 && Math.abs(u.y - r.y) < 5) { const k = 1 - d / 4.2, dx = (u.x - r.x) / (d + .1), dz = (u.z - r.z) / (d + .1); this.damage(u, 95 * k, null, { x: u.x, y: u.y + 1, z: u.z, dx, dy: .5, dz, imp: 4 }); if (!u.gone && k > .3) this.knock(u, dx * 6 * k, 4 * k + 1, dz * 6 * k); } } };
    if (s && r.t > .8) { boom(); const l = Math.hypot(r.x, r.z) || 1; this.fx.rubble(r.x, r.y, r.z, 9, r.x / l, r.z / l); const [bx, bz] = c.breachPos; if (Math.hypot(r.x - bx, r.z - bz) < 10 && c.hitWall(85)) { this.fx.rubble(bx, c.gy + 4, bz, 40, bx / l * .6, bz / l * .6); for (let i = 0; i < 3; i++) this.fx.burst(bx + rnd(-3, 3), c.gy + rnd(1, 6), bz + rnd(-3, 3)); this.opened('Sur yıkıldı, gedik açıldı!'); for (const u of [...this.units]) if (u.post && Math.hypot(u.x - bx, u.z - bz) < 6) { u.post = null; this.damage(u, 80, null, { x: u.x, y: u.y, z: u.z, dx: 0, dy: 0, dz: 0, imp: 2 }); if (!u.gone) this.knock(u, 0, 1, 0); } } return true; }
    if (r.y < this.T.h(clamp(r.x, -HALF, HALF), clamp(r.z, -HALF, HALF)) + .3) { boom(); this.fx.rubble(r.x, r.y + .5, r.z, 4, 0, 0); return true; } void team; return false;
  }
  check(dt) {
    if (this.over || this.mode === 'gezinti') return; if (this.pdead) this.pdT += dt; const a = this.alive1, w = this.team.map((t, i) => a[i] + t.res.length); if (w[1] === 0) this.end(0, 'imha'); else if (w[0] === 0) this.end(1, 'imha');
  }
  end(win, why) { if (this.over) return; this.over = { win, why }; this.endT = 0; snd.horn(); if (win === 0) for (let i = 0; i < 12; i++) setTimeout(() => snd.cry(null, 1.2), 300 + i * 120); this.slow = .4; this.slowT = 1.2; for (const u of this.units) if (u.team !== win) u.mode = 'kaç'; this.say(win === 0 ? 'Zafer!' : 'Bozgun', true); }
  /** Çabuk bitir: kalan kuvvetlere göre */
  resolve() {
    const pw = this.team.map((t, i) => { let s = 0; for (const u of this.units) if (u.team === i) s += u.max * (1 + u.arm) * (.6 + u.sk) * (u.mounted ? 1.6 : 1); for (const id of t.res) { const T = TROOP[id]; s += T.hp * (1 + T.arm) * (.6 + T.sk) * (T.horse ? 1.6 : 1); } return s * (this.siege && !t.att ? 1.5 : 1) * rnd(.85, 1.15); }), win = pw[0] >= pw[1] ? 0 : 1, r = Math.pow(pw[1 - win] / Math.max(1, pw[win]), 1.35);
    for (const t of this.team) { const k = t.i === win ? r * .75 : .82; for (const u of this.units) if (u.team === t.i && !u.hero && chance(k)) t.lost[u.tid] = (t.lost[u.tid] || 0) + 1; for (const id of t.res) if (chance(k)) t.lost[id] = (t.lost[id] || 0) + 1; } this.over = { win, why: 'hesap' }; return this.result();
  }
  result() { return { win: this.over ? this.over.win : -1, why: this.over?.why, lost: this.team.map(t => t.lost), fled: this.team.map(t => t.fled), kills: this.kills, down: !!this.pdead, hp: this.player ? Math.max(0, this.player.hp / this.player.max) : 1, heroDown: this.team[1].heroDown, t: this.t }; }
  // ================================================================ çizim
  poseNow(u) { // poz hesapla (kök yerelde)
    const s = PS; s.t = u.t; s.ph = u.ph; s.sp = u.mounted ? 0 : u.sp; s.ss = u.mounted ? 0 : u.ss; s.mount = u.mounted ? u.H : null; s.hsp = u.mounted ? u.sp : 0; if (u.mounted) s.ph = u.hph; s.twist = u.tw; s.aimP = u.ap; s.wpn = u.wpn; s.shield = !!u.sh && u.wpn !== W_BOW && u.wpn !== W_NONE; s.atk = u.atk; s.at = u.at; s.draw = u.draw; s.aim = u.aim; s.ready = u.ready; s.block = u.blk; s.lean = u.mounted && u.sp > 10 ? .12 : 0; s.roll = u.mounted ? u.turn * -.10 : 0; s.hx = u.hx; s.hz = u.hz; s.down = u.down; s.seed = u.seed; poseHuman(u.P, s);
  }
  draw(dt) {
    const F = this.gfx, cp = this.cam.position; FM.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse); FRU.setFromProjectionMatrix(FM); F.begin(); this.frame = (this.frame || 0) + 1;
    const put = (u, lod) => { const t = this.team[u.team], fx = u.fx; fx[0] = u.blood; fx[1] = u.dust; const ok = u.rag && !u.up; F.add(u.mesh, lod, u.row, u.cloth, t.tint, fx); const wl = lod > 1 ? 1 : 0; F.add(u.wpn === W_SWORD ? (u.sword || 'kilic') : WN[u.wpn] || 'kilic', wl, u.row, t.tint, t.tint, fx); if (u.sh && u.wpn !== W_BOW) F.add(u.sh, wl, u.row, t.tint, t.fgT, fx); if (u.wpn === W_BOW && u.aim > .3 && !ok && lod < 2 && !(u.rec > 0)) F.add('ok_el', 0, u.row, t.tint, t.tint, fx); };
    for (const u of this.units) {
      const d = Math.hypot(u.x - cp.x, u.y - cp.y, u.z - cp.z); SP.center.set(u.x, u.y + 1.2, u.z); SP.radius = 3.2; const vis = d < 20 || FRU.intersectsSphere(SP) || d < Q.shadowR; u.lod = lodFor(d); if (!vis) { u.vis = false; continue; } const step = u.lod === 2 ? 3 : u.lod === 1 ? (Q.tier === 'dusuk' ? 2 : 1) : 1; const upd = !u.vis || step === 1 || (this.frame + u.id) % step === 0; u.vis = true;
      if (u.rag) { if (!u.up) { F.ragdoll(u.row, u.P); this.items(u, dt); } else { const k = u.up, P = u.Pn, m = u.m, S = u.P; u.down = 1 - smooth(.45, 1, k); u.P = P; this.poseNow(u); u.P = S; rootMat(m, u.x, u.y, u.z, u.yaw); toWorld(P, m, JT, HT); const q = smooth(0, .62, k); for (let i = 0; i < S.j.length; i++) S.j[i] = lerp(u.J0[i], JT[i], q); for (let i = 0; i < S.h.length; i++) S.h[i] = lerp(u.H0[i], HT[i], q); F.ragdoll(u.row, S); this.items(u, 0); } put(u, u.lod); continue; }
      if (upd) {
        let roll = 0, pit = 0; if (u.mounted) { pit = u.pit = damp(u.pit || 0, u.air ? -clamp(u.vy * .045, -.25, .25) : -Math.atan(u.grade || 0) * .85, 9, dt * step); roll = u.rol = damp(u.rol || 0, clamp(-u.turn * u.sp * .030, -.32, .32), 6, dt * step); }
        rootMat(u.m, u.x, u.y, u.z, u.yaw, pit, roll); if (u.mounted) { const s = HS; s.t = u.t; s.ph = u.hph; s.sp = u.sp; s.turn = clamp(u.turn, -1.5, 1.5); s.rear = u.rearT > 0 ? Math.sin(clamp(1 - u.rearT) * Math.PI) : 0; s.air = u.air; s.airV = u.vy; s.seed = u.seed; s.graze = 0; poseHorse(u.H, s); F.pose(u.hrow, u.H, u.m); } this.poseNow(u); F.pose(u.row, u.P, u.m, u.scale);
      }
      if (u.mounted) { HF[0] = u.hbl || 0; HF[1] = .35; HF[2] = u.seed; F.add(u.hmesh, u.lod, u.hrow, u.coat, this.team[u.team].tint, HF); } put(u, u.lod);
    }
    for (const h of this.horses) { rootMat(M1, h.x, h.y, h.z, h.yaw); HS.t = h.t; HS.ph = h.ph; HS.sp = h.sp; HS.turn = 0; HS.rear = 0; HS.air = 0; HS.airV = 0; HS.seed = h.seed; HS.graze = h.stay ? smooth(2, 4, h.t % 14) * (1 - smooth(9, 11, h.t % 14)) : 0; poseHorse(h.P, HS); F.pose(h.row, h.P, M1); F.add(h.mesh, lodFor(Math.hypot(h.x - cp.x, h.z - cp.z)), h.row, h.coat, h.tint, h.fx); }
    for (const c of this.dead) { const j = c.P.j, d = Math.hypot(j[0] - cp.x, j[2] - cp.z); if (!c.rag.done) { c.rag.step(dt, this.gr); F.ragdoll(c.row, c.P); if (c.kind === 'er') this.items(c.u, dt, c.row); if (c.rag.done && Math.random() < .6) this.fx.decal(j[3], j[5], rnd(.9, 1.8)); } if (d > 150) continue; const l = lodFor(d); if (c.kind === 'at') { CF[0] = c.bl; CF[1] = .7; CF[2] = c.seed; F.add(c.mesh, l, c.row, c.coat, c.tint, CF); } else { c.u.blood = c.bl; c.u.dust = .8; put(c.u, l); } }
    F.end();
  }
  items(u, dt, row = u.row) { for (const [k, sl] of [['drop', 0], ['drop2', 1]]) { const d = u[k]; if (!d) continue; if (d.y !== undefined) { d.vy -= G * dt; d.y += d.vy * dt; const g = this.T.h(clamp(d.x, -HALF, HALF), clamp(d.z, -HALF, HALF)) + (sl ? .10 : .04), f = Math.max(g, this.cs ? this.S.floor(d.x, d.z, d.y + .5, g) : g); if (d.y <= f) { d.y = f; d.vy = 0; d.p = lerp(d.p, sl ? 0 : Math.PI / 2, .3); } else d.p += d.w * dt; } if (sl) { rootMat(M1, d.x, d.y, d.z, d.a, d.p - Math.PI / 2 * (d.vy === 0 ? 1 : 0), 0); } else rootMat(M1, d.x, d.y, d.z, d.a, d.p, 0); this.gfx.item(row, sl, M1); } }
  // ================================================================ kamera
  follow(dt) {
    const p = this.player, c = this.cam; let tx, ty, tz, dist, hgt, side = 0, fov = 55; const cp = this.cp, cy = this.cy; if (!p) { tx = 0; ty = this.T.h(0, 0) + 3; tz = 0; dist = 20; hgt = 0; }
    else if (p.gone || p.rag) { const j = p.P.j; tx = j[3]; ty = j[4] + .8; tz = j[5]; dist = p.gone ? lerp(5, 11, clamp(this.pdT / 6)) : 5; hgt = .6; if (p.gone && this.pdT > 5 && this.units.length) { const e = this.cent(0) || this.cent(1); this.sx = damp(this.sx ?? tx, e[0], .5, dt); this.sz = damp(this.sz ?? tz, e[1], .5, dt); tx = this.sx; tz = this.sz; ty = this.T.h(clamp(tx, -HALF, HALF), clamp(tz, -HALF, HALF)) + 2; dist = 22; hgt = 5; } }
    else { const aim = p.wpn === W_BOW ? smooth(.3, 1, p.aim) : 0, H = p.mounted, v = clamp(p.sp / 13); tx = p.x; ty = p.y + (H ? 2.45 : 1.55); tz = p.z; dist = H ? lerp(lerp(5.6, 6.6, v), 3.0, aim) : lerp(3.7, 2.1, aim); hgt = H ? lerp(.55, .22, aim) : lerp(.35, .18, aim); side = lerp(H ? .5 : .45, .72, aim); fov = lerp(lerp(56, 68, v), 40, aim * (.6 + p.draw * .4)); }
    const w = c.aspect > 1.9 ? -3 : 0; const K = 1 - Math.exp(-dt * 11); this.look.x = damp(this.look.x, tx, p?.gone ? 4 : 22, dt); this.look.z = damp(this.look.z, tz, p?.gone ? 4 : 22, dt); this.look.y = damp(this.look.y, ty, 13, dt); if (dt >= 1) this.look.set(tx, ty, tz); this.camD = lerp(this.camD, dist, K * .7); this.camH = lerp(this.camH ?? hgt, hgt, K * .7); this.camS = lerp(this.camS ?? 0, side * (settings.solak ? -1 : 1), K * .7); if (dt >= 1) this.camD = dist;
    const s = Math.sin(cy), k = Math.cos(cy), cc = Math.cos(cp), D = this.camD; let bx = -s * cc, by = Math.sin(cp), bz = -k * cc; const L = this.look, ox = L.x - k * this.camS, oz = L.z + s * this.camS, oy = L.y + this.camH; let far = D; for (let q = .5; q <= D; q += .3) { const x = ox + bx * q, y = oy + by * q, z = oz + bz * q; if (Math.abs(x) < HALF && Math.abs(z) < HALF && y < this.T.h(x, z) + .3 || (this.cs || this.vl) && this.S.inside(x, y - .1, z)) { far = Math.max(.5, q - .35); break; } } this.camF = far < (this.camF ?? D) ? far : damp(this.camF ?? D, far, 5, dt);
    c.position.set(ox + bx * this.camF, oy + by * this.camF, oz + bz * this.camF); const g = this.T.h(clamp(c.position.x, -HALF, HALF), clamp(c.position.z, -HALF, HALF)) + .32; if (c.position.y < g) c.position.y = g;
    const sh = this.shake * this.shake * .16, T = this.t * 31, bob = p && !p.gone && p.mounted && !p.rag ? clamp(p.sp / 12) * .028 : 0; c.position.y += Math.sin(p ? p.hph * TAU : 0) * bob; c.lookAt(c.position.x + s * cc + Math.sin(T) * sh * .4, c.position.y - Math.sin(cp) + Math.sin(T * 1.3) * sh * .4, c.position.z + k * cc); c.rotateZ(Math.sin(T * .9) * sh * .25 + (p?.mounted && !p.gone ? clamp(p.turn, -1.4, 1.4) * -.012 * clamp(p.sp / 8) : 0));
    const f = lerp(c.fov, fov + w, K * .6); if (Math.abs(f - c.fov) > .02) { c.fov = f; } c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  }
  sound(dt) { const c = this.cam.position; listener(c.x, c.z, this.cy); const p = this.player, n = this.near(c.x, c.z, 60, -1); ambience({ wind: 1, crowd: this.mode === 'gezinti' ? 0 : clamp(n / 50) * (this.t > 3 ? 1 : .4), rain: this.cfg.weather === 'yagmur' ? 1 : 0, rush: p?.mounted ? clamp((p.sp - 5) / 8) : 0 }); if (this.cfg.weather === 'yagmur' && Math.random() < dt * .04) snd.thunder(); }
  render() { const f = this.post.fin.uniforms; f.hurt.value = Math.max(this.hurt * .8, this.player && !this.player.gone ? smooth(.35, .05, this.player.hp / this.player.max) * .6 : 0); f.slow.value = this.slow < 1 ? 1 : 0; f.warm.value = this.env.dusk; f.sat.value = this.pdead ? .55 : this.cfg.weather === 'yagmur' || this.cfg.weather === 'kapali' ? .88 : 1.04; this.post.render(this.scene, this.cam, this.env.exposure); }
  resize(w, h) { this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  dispose() { this.disposed = true; for (const d of this.tgD || []) d.dispose?.(); ambience({}); this.fx.dispose(); this.gfx.dispose(); this.cs?.dispose(); this.vl?.dispose(); for (const p of this.props) p.dispose(); this.trebs?.forEach(t => t.dispose()); this.ram?.dispose(); this.T.dispose(); this.env.dispose(); const f = this.post.fin.uniforms; f.hurt.value = 0; f.slow.value = 0; f.sat.value = 1; f.warm.value = 0; void music; }
  gr = (x, z, y) => { const g = this.T.h(x, z); return this.cs ? this.S.floor(x, z, y, g) : g; };
}
const PS = { aim: 0 }, HS = {}, HF = [0, 0, 0], CF = [0, 0, 0], FR = { x: 0, y: 0, z: 0 }, FM = new THREE.Matrix4(), FRU = new THREE.Frustum(), SP = new THREE.Sphere(), JT = new Float32Array(63), HT = new Float32Array(45);
const hk = (x, z) => (Math.floor(x / 3) + 400) * 1000 + Math.floor(z / 3) + 400;
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
void NOFX; void V0; void ATK; void IDENT; void BLADE;
