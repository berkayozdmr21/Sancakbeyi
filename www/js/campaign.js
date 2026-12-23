// Sefer: zaman, ekonomi, beyler, kuşatmalar, savaş-barış, asker toplama, seviye ve kayıt. Çizim bilmez.
import { chance, clamp, lerp, mulberry, pick, read, rint, rnd, smooth, write } from './core.js';
import { addTroop, BUILD, count, CULTURE, FACTIONS, HAYDUT, ITEMS, LORDS, LORDS_C, LORDS_K, mix, PLACES, rankOf, strength, TPOW, TROOP, VNAMES } from './data.js';
import { EVENTS } from './events.js';
import { MX, MY } from './world.js';

export const SAVE = 'ucbeyi.kayit.v1', SEASON = ['İlkbahar', 'Yaz', 'Sonbahar', 'Kış'], SDAY = 24;
const NEAR = .075, d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const P = PLACES.map(p => ({ ad: p[0], x: p[1], y: p[2], f0: p[3], t: p[4], imp: p[5], cul: FACTIONS[p[3]].cul }));
export const cloneL = l => l.map(t => ({ ...t }));

export class Campaign {
  constructor(world, G) { this.W = world; this.G = G; this.out = []; this.villages(); this.wait = false; this.ver = 0; }
  villages() {
    const r = mulberry(4242), V = this.V = []; let k = 0; P.forEach((p, i) => { const n = p.t === 2 ? 3 : 1 + (i % 2); let c = 0; for (let q = 0; q < 60 && c < n; q++) { const a = r() * 6.283, d = .34 + r() * .22, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d; if (x < .8 || x > MX - .8 || y < .7 || y > MY - .7 || !this.W.free(x, y) || this.W.s(this.W.wa, x, y) > 12 || this.W.slope(x, y) > .035 || P.some(o => d2(o, { x, y }) < .27) || V.some(o => d2(o, { x, y }) < .3)) continue; V.push({ ad: VNAMES[k % VNAMES.length], x, y, p: i, cul: p.cul }); k++; c++; } });
  }
  // ================================================================ yeni oyun
  static create(world, o) {
    const G = { v: 1, t: 9, diff: o.diff, nid: 100, me: { ad: o.ad, lvl: 1, xp: 0, sp: 1, sk: { guc: 0, nisan: 0, dayanik: 0, binici: 0, onder: 0, tabip: 0, ticaret: 0, akil: 0 }, it: { kilic: 0, yay: 0, mizrak: 0, zirh: 0, at: 0 }, own: { kilic: 0, yay: 0, mizrak: 0, zirh: 0, at: 0 }, hp: 100, gold: [900, 650, 450][o.diff], food: 60, ren: 0, mor: 70, x: P[0].x + .09, y: P[0].y - .11, army: [{ id: 'uc_acemi', n: 9 }, { id: 'uc_mizrak', n: 5 }, { id: 'uc_avci', n: 6 }, { id: 'uc_akinci', n: 4 }], yar: [], txp: 0, path: null, tgt: null, in: null, wins: 0, loss: 0, kills: 0, goal: 0, emir: 'savun' }, fac: FACTIONS.map(f => ({ id: f.id, ad: f.ad, bg: f.bg, fg: f.fg, dam: f.dam, cul: f.cul, bas: f.bas, alive: true, gold: 1500, rel: f.id ? rint(-8, 14) : 0, war: [], ally: false, trib: 0, truce: {}, wt: {} })), pl: [], vil: [], par: [], q: [], ev: { next: 30, seen: {} }, log: [], over: null };
    const f = G.fac[0]; f.ad = o.bey; f.bas = o.ad; f.dam = o.dam; f.bg = o.bg; f.fg = o.fg; G.fac[1].rel = -12; const c = new Campaign(world, G);
    P.forEach((p, i) => { const n = p.f0 === 0 ? 34 : Math.round((p.t === 2 ? rnd(52, 80) : rnd(32, 52)) * (.8 + p.imp * .18) * [.8, 1, 1.18][o.diff] * (p.f0 === 1 ? .66 : 1) * (p.imp === 1 ? .74 : 1)); G.pl.push({ o: p.f0, gar: mix(p.cul, n, .25 + p.imp * .13), b: { sur: p.imp > 2 ? 2 : p.imp > 1 ? 1 : 0, kisla: 0, pazar: p.t === 2 ? 1 : 0, ambar: 0, tekke: 0 }, loy: p.f0 ? rint(60, 85) : 80, pros: rint(35, 60), rec: [], sg: null }); c.refill(G.pl[i], p.cul, p.t * 5 + 4, .3); }); c.V.forEach(v => { const e = { pros: rint(35, 65), rec: [], raid: 0 }; c.refill(e, v.cul, rint(5, 10), .08); G.vil.push(e); });
    for (const [a, b] of [[2, 7], [4, 6], [5, 9], [8, 11]]) c.setWar(a, b, true, true); for (const fc of G.fac) if (fc.id) { const n = Math.max(1, Math.round(c.owned(fc.id).length * .62)); for (let i = 0; i < n; i++) c.spawnLord(fc.id, i === 0); } for (let i = 0; i < 13; i++) c.spawnBandit(); for (let i = 0; i < 5; i++) c.spawnCaravan(); c.banditNear(); c.note('Uçkale sancağın altında. Komşular seni tartıyor.', 'iyi'); return c;
  }
  // ================================================================ yardımcılar
  get me() { return this.G.me; }
  placeName(i) { return P[i]?.ad || ''; }
  F(i) { return i === -1 ? HAYDUT : this.G.fac[i]; }
  owned(f) { const l = []; this.G.pl.forEach((p, i) => { if (p.o === f) l.push(i); }); return l; }
  war(a, b) { return a !== b && (a === -1 || b === -1 || this.G.fac[a].war.includes(b)); }
  setWar(a, b, on, quiet) { const A = this.G.fac[a], B = this.G.fac[b]; if (on) { if (!A.war.includes(b)) { A.war.push(b); B.war.push(a); } A.wt[b] = B.wt[a] = this.G.t; if (a === 0) B.ally = false; if (b === 0) A.ally = false; } else { A.war = A.war.filter(x => x !== b); B.war = B.war.filter(x => x !== a); A.truce[b] = B.truce[a] = this.G.t + 24 * 12; for (let i = 0; i < this.G.pl.length; i++) { const p = this.G.pl[i]; if (p.sg && (p.sg.by === a && p.o === b || p.sg.by === b && p.o === a)) this.liftSiege(i); } } if (!quiet) this.note(`${A.ad} ile ${B.ad} ${on ? 'savaşta' : 'barıştı'}.`, a === 0 || b === 0 ? (on ? 'kotu' : 'iyi') : ''); this.ver++; }
  truce(a, b) { return (this.G.fac[a].truce[b] || 0) > this.G.t; }
  day() { return Math.floor(this.G.t / 24); }
  date() { const d = this.day(), y = SDAY * 4, s = Math.floor(d / SDAY) % 4; return `${SEASON[s]}, ${d % SDAY + 1}. gün`; }
  year() { return Math.floor(this.day() / (SDAY * 4)) + 1; }
  /** kış şiddeti 0-1 */
  winter() { const d = (this.G.t / 24) % (SDAY * 4); return clamp(smooth(SDAY * 2.75, SDAY * 3.2, d) * (1 - smooth(SDAY * 3.8, SDAY * 4, d)) + .5 * (1 - smooth(0, 5, d))) * .95; }
  hour() { return this.G.t % 24; }
  note(s, c = '') { this.G.log.unshift({ t: this.G.t, s, c }); if (this.G.log.length > 80) this.G.log.length = 80; this.out.push({ k: 'not', s, c }); }
  cap() { const m = this.me; return Math.round(36 + m.lvl * 5 + m.sk.onder * 12 + Math.min(90, m.ren * .3) + this.owned(0).length * 7); }
  get homeless() { return !this.G.pl.some(p => p.o === 0); }
  wages() { let g = 0, a = 0; for (const t of this.me.army) a += t.n * TROOP[t.id].w * (this.homeless ? .25 : .75); for (const i of this.owned(0)) for (const t of this.G.pl[i].gar) g += t.n * TROOP[t.id].w * .3; for (const p of this.G.par) if (p.f === 0) g += strengthW(p.army) * .5; return { a: Math.round(a), g: Math.round(g) }; }
  incomeOf(i) { const p = this.G.pl[i], s = P[i]; let v = (s.t === 2 ? 62 + p.pros * 1.4 : 64 + p.pros * .7) * (1 + p.b.pazar * .28) * (.35 + p.loy / 130); this.V.forEach((w, k) => { if (w.p === i) v += this.G.vil[k].raid > this.G.t ? 0 : 8 + this.G.vil[k].pros * .24; }); if (p.sg) v *= .2; return v; }
  income() { let v = 0; for (const i of this.owned(0)) v += this.incomeOf(i); let t = 0; for (const f of this.G.fac) if (f.id && f.alive && f.trib) t += f.trib; return Math.round(v * (1 + this.me.sk.ticaret * .06) * (1 - Math.min(.35, this.owned(0).length * .014)) + t); }
  foodUse() { return count(this.me.army) / 11 + count(this.me.yar) / 16 + .4; }
  foodMake() { let v = 0; for (const i of this.owned(0)) v += this.G.pl[i].sg ? 0 : 1.2 + this.G.pl[i].b.ambar * 2.6; return v * (1 - this.winter() * .5); }
  xp(n) { const m = this.me; m.xp += n; while (m.xp >= this.xpNeed()) { m.xp -= this.xpNeed(); m.lvl++; m.sp++; this.note(`Seviye ${m.lvl}: dağıtacak bir beceri puanın var.`, 'iyi'); } }
  xpNeed() { return Math.round(70 * Math.pow(this.me.lvl, 1.35)); }
  gold(n) { this.me.gold = Math.max(0, Math.round(this.me.gold + n)); }
  food(n) { this.me.food = Math.max(0, this.me.food + n); }
  mor(n) { this.me.mor = clamp(this.me.mor + n, 0, 100); }
  ren(n) { this.me.ren = Math.max(0, this.me.ren + n); }
  rel(f, n) { const F = this.G.fac[f]; if (F && f) F.rel = clamp(F.rel + n, -100, 100); }
  hp(n) { this.me.hp = clamp(this.me.hp + n, 5, 100); }
  refill(e, cul, n, q) { e.rec = mix(cul, n, q); }
  power(f) { let s = 0; for (const i of this.owned(f)) s += strength(this.G.pl[i].gar); for (const p of this.G.par) if (p.f === f) s += strength(p.army); if (f === 0) s += this.myPow(); return s; }
  neighbours(a, b) { let m = 99; for (const i of this.owned(a)) for (const j of this.owned(b)) m = Math.min(m, d2(P[i], P[j])); return m; }
  heroPow() { const m = this.me, k = m.sk; return (9 + m.lvl * 1.3 + (k.guc + k.nisan + k.dayanik) * .8 + (m.it.zirh + m.it.kilic + m.it.at) * 1.2) * (.4 + m.hp / 166) + strength(m.army) * k.onder * .02; }
  myPow() { return (strength(this.me.army) + this.heroPow()) * (.62 + this.me.mor / 175); }
  hero() { const m = this.me, k = m.sk, I = ITEMS, i = m.it; const max = 105 + m.lvl * 4 + k.dayanik * 12, z = I.zirh[i.zirh], y = I.yay[i.yay], a = I.at[i.at]; return { ad: m.ad, hp: Math.max(25, max * m.hp / 100), max, arm: z.a, dSword: I.kilic[i.kilic].d * (1 + k.guc * .07), dBow: y.d * (1 + k.nisan * .07), vBow: y.v, dLance: I.mizrak[i.mizrak].d * (1 + k.guc * .07), hhp: a.h * (1 + k.binici * .05), hs: a.s * (1 + k.binici * .02), mesh: 'bey', hmesh: i.at > 1 ? 'atzirh' : 'at', nis: k.nisan, coat: [[.42, .22, .12], [.50, .24, .12], [.78, .76, .72], [.13, .11, .10]][i.at] }; }
  lordHero(p) { const f = this.F(p.f), l = p.f === -1 ? .5 : p.lead ? 1.25 : 1; return { ad: p.ad, hp: 135 * l, arm: .22 + .16 * l, dSword: 30 + 6 * l, dBow: 28, vBow: 54, dLance: 40, hhp: 150, hs: 11.6, mesh: CULTURE[f.cul].m[8], hmesh: l > 1 ? 'atzirh' : 'at', troop: f.cul + '_hassa' }; }
  // ================================================================ kollar
  spawnLord(f, lead) {
    const o = this.owned(f); if (!o.length) return null; const F = this.F(f), i = lead ? o[0] : pick(o), names = F.cul === 'kuzey' ? LORDS_K : F.cul === 'col' ? LORDS_C : LORDS, used = new Set(this.G.par.map(p => p.ad)); let ad = F.cul === 'kuzey' ? pick(names) : pick(names) + (F.cul === 'col' ? ' Emir' : F.cul === 'bozkir' ? ' Noyan' : ' Bey'); for (let k = 0; k < 9 && used.has(ad); k++) ad = pick(names) + (F.cul === 'kuzey' ? '' : F.cul === 'col' ? ' Emir' : F.cul === 'bozkir' ? ' Noyan' : ' Bey'); if (lead && f) ad = F.bas;
    const n = Math.round((lead ? rnd(36, 52) : rnd(20, 36)) * (f === 0 ? .8 : [.8, 1, 1.2][this.G.diff]) * (1 + Math.min(.6, this.day() / 200))), p = { id: this.G.nid++, type: 'bey', f, ad, lead: !!lead, x: P[i].x + rnd(-.1, .1), y: P[i].y + rnd(-.1, .1), army: mix(F.cul, n, rnd(.3, .55)), path: null, st: 'bos', tg: -1, w: rnd(1, 9), gold: 200 }; this.G.par.push(p); return p;
  }
  spawnBandit(x, y, n) { for (let k = 0; k < 40; k++) { const a = x ?? rnd(1.2, 18.8), b = y ?? rnd(1, 10.2); if (!this.W.free(a, b) || x === undefined && P.some(p => d2(p, { x: a, y: b }) < .4)) { if (x !== undefined) break; continue; } const g = Math.min(1, this.day() / 90), m = n || Math.round(rnd(7, 15) + g * rnd(6, 26)); const p = { id: this.G.nid++, type: 'eskiya', f: -1, ad: pick(['Yol kesenler', 'Dağ çetesi', 'Kaçak askerler', 'Eşkıya bölüğü']), x: a, y: b, hx: a, hy: b, army: mix('haydut', m, .1 + g * .3), path: null, st: 'dolan', tg: -1, w: rnd(6), gold: rint(20, 60) + m * 4 }; this.G.par.push(p); return p; } return null; }
  banditNear() { for (let k = 0; k < 30; k++) { const a = rnd(6.28), x = P[0].x + Math.cos(a) * .55, y = P[0].y + Math.sin(a) * .55; if (this.W.free(x, y)) return this.spawnBandit(x, y, 9); } return null; }
  spawnCaravan() { const c = P.map((p, i) => i).filter(i => P[i].t === 2 && !this.G.pl[i].sg), i = pick(c), f = this.G.pl[i].o, cu = P[i].cul; const p = { id: this.G.nid++, type: 'kervan', f, ad: pick(['Baharat kervanı', 'İpek kervanı', 'Tuz kervanı', 'Demir kervanı', 'At tüccarları']), x: P[i].x, y: P[i].y, army: mix(cu, rint(10, 20), .3), path: null, st: 'yol', tg: -1, from: i, w: rnd(4), gold: rint(180, 420) }; this.G.par.push(p); return p; }
  kill(p) { const i = this.G.par.indexOf(p); if (i >= 0) this.G.par.splice(i, 1); for (let k = 0; k < this.G.pl.length; k++) if (this.G.pl[k].sg?.lord === p.id) this.liftSiege(k); if (this.me.tgt?.type === 'kol' && this.me.tgt.id === p.id) { this.me.tgt = null; this.me.path = null; } }
  liftSiege(i) { const s = this.G.pl[i].sg; if (!s) return; this.G.pl[i].sg = null; this.G.pl[i].cd = this.G.t + 24 * [15, 10, 6][this.G.diff]; const l = this.G.par.find(p => p.id === s.lord); if (l) { l.st = 'bos'; l.w = 2; } if (s.by === 0) this.me.siege = null; this.ver++; }
  lordCost() { return 350 + 150 * this.G.par.filter(p => p.f === 0).length; }
  lordMax() { return Math.floor(this.owned(0).length / 2); }
  hireLord() { const c = this.lordCost(); if (this.me.gold < c || this.G.par.filter(p => p.f === 0).length >= this.lordMax()) return null; const p = this.spawnLord(0); if (p) { this.gold(-c); this.note(`${p.ad} artık senin sancağını taşıyor.`, 'iyi'); } return p; }
  par(id) { return this.G.par.find(p => p.id === id); }
  speedOf(p) { const n = count(p.army), h = n ? p.army.reduce((s, t) => s + (TROOP[t.id].horse ? t.n : 0), 0) / n : 1; let v = .052 * (1 + h * .28) * (1 - Math.min(.30, n / 700)); if (p === this.me) v *= (1 + this.me.sk.binici * .015 + this.me.it.at * .02) * (this.me.food <= 0 ? .8 : 1) * (1 - Math.min(.12, count(this.me.yar) / Math.max(20, n) * .2)); else if (p.type === 'kervan') v *= .82; else if (p.type === 'eskiya') v *= .80; const hr = this.hour(); if (hr < 5 || hr > 21) v *= .82; return v * (.35 + .65 * this.W.speed(p.x, p.y)) * (1 - this.winter() * .14); }
  advance(p, dt) { let v = this.speedOf(p) * dt; while (p.path && p.path.length && v > 0) { const q = p.path[0], dx = q[0] - p.x, dy = q[1] - p.y, l = Math.hypot(dx, dy); if (l <= v) { p.x = q[0]; p.y = q[1]; v -= l; p.path.shift(); } else { p.x += dx / l * v; p.y += dy / l * v; v = 0; } } if (p.path && !p.path.length) p.path = null; return !p.path; }
  go(p, x, y) { p.path = this.W.path(p.x, p.y, x, y); return !!p.path; }
  // ================================================================ oyuncu yolu
  travel(t) { // {type,id} ya da {type:'arazi',x,y}
    const m = this.me; let x = t.x, y = t.y; if (t.type === 'yer') { x = P[t.id].x; y = P[t.id].y; } else if (t.type === 'koy') { x = this.V[t.id].x; y = this.V[t.id].y; } else if (t.type === 'kol') { const p = this.par(t.id); if (!p) return false; x = p.x; y = p.y; } const path = this.W.path(m.x, m.y, x, y); if (!path) return false; if (m.siege != null) this.liftSiege(m.siege); m.path = path; m.tgt = t; m.in = null; m.rt = 0; return true;
  }
  stop() { this.me.path = null; this.me.tgt = null; }
  eta(path) { let l = 0, x = this.me.x, y = this.me.y; for (const q of path) { l += Math.hypot(q[0] - x, q[1] - y) / (.35 + .65 * this.W.speed((x + q[0]) / 2, (y + q[1]) / 2)); x = q[0]; y = q[1]; } const v = this.speedOf(this.me) / (.35 + .65 * this.W.speed(this.me.x, this.me.y)); return l / v; }
  get moving() { return !!this.me.path; }
  // ================================================================ ana adım
  step(h) {
    const G = this.G; let left = h; while (left > 0) { const dt = Math.min(.5, left); left -= dt; const d0 = this.day(); G.t += dt; this.moveMe(dt); this.moveAI(dt); this.sieges(); if (this.day() !== d0) this.daily(); if (G.t > G.ev.next && !this.block()) this.fireEvent(); if (this.block()) break; }
  }
  block() { return this.out.some(o => o.k !== 'not'); }
  moveMe(dt) {
    const m = this.me; if (!m.path) return; if (m.tgt?.type === 'kol') { const p = this.par(m.tgt.id); if (!p) { this.stop(); return; } m.rt -= dt; if (m.rt <= 0) { m.rt = 1.5; const q = this.W.path(m.x, m.y, p.x, p.y); if (q) m.path = q; } if (d2(m, p) < NEAR) { this.stop(); this.meet(p, true); return; } }
    if (this.advance(m, dt)) { const t = m.tgt; m.tgt = null; if (t && t.type !== 'arazi' && t.type !== 'kol') { m.in = { type: t.type, id: t.id }; this.out.push({ k: 'var', type: t.type, id: t.id }); this.arrive(t); } }
  }
  meet(p, mine) { if (p.type !== 'eskiya' && !this.war(0, p.f)) { this.out.push({ k: 'konus', id: p.id }); return; } if (this.met && this.met.id === p.id && this.met.t > this.G.t) return; this.out.push({ k: 'karsi', id: p.id, mine }); }
  arrive(t) { for (const q of this.G.q) if (!q.done && q.to === t.id && t.type === 'yer') { if (q.type === 'mektup') this.questDone(q); else if (q.type === 'erzak' && this.me.food >= q.n) { this.food(-q.n); this.questDone(q); } } }
  // ================================================================ yapay zekâ
  moveAI(dt) {
    const G = this.G, m = this.me, mp = this.myPow();
    for (const p of [...G.par]) {
      if (!G.par.includes(p)) continue; const hostile = p.type !== 'kervan' && this.war(0, p.f) && !(m.safe > G.t) && m.army.length > 0, dm = d2(p, m);
      if (hostile && !m.in && p.st !== 'kusatma' && m.siege == null) { // oyuncuyu kovala ya da kaç
        const r = strength(p.army) / Math.max(1, mp), shy = this.met && this.met.id === p.id && this.met.t > G.t; if (dm < NEAR && !shy && r > .45) { p.path = null; this.meet(p, false); return; }
        const see = p.type === 'eskiya' ? .42 : .62; if (dm < see && !shy) { if (r > (p.type === 'eskiya' ? 1.15 : 1.05)) { p.ch = (p.ch || 0) - dt; if (p.ch <= 0) { p.ch = 1.4; this.go(p, m.x, m.y); p.st = 'kovala'; } } else if (r < .7 && dm < see * .75) { p.ch = (p.ch || 0) - dt; if (p.ch <= 0) { p.ch = 2; const a = Math.atan2(p.y - m.y, p.x - m.x) + rnd(-.5, .5); const x = clamp(p.x + Math.cos(a) * .5, .6, 19.4), y = clamp(p.y + Math.sin(a) * .5, .6, 10.4); if (this.W.free(x, y)) this.go(p, x, y); p.st = 'kac'; } } } else if (p.st === 'kovala') { p.st = 'bos'; p.path = null; p.w = 0; }
      } else if (p.st === 'kovala') { p.st = 'bos'; p.path = null; p.w = 0; }
      if (hostile && m.siege != null && p.type === 'bey' && G.pl[m.siege].o === p.f && dm < NEAR * 1.4 && !(this.met && this.met.id === p.id && this.met.t > G.t)) { this.meet(p, false); return; }
      if (p.path) { this.advance(p, dt); if (!p.path) this.arrived(p); } else if (p.st !== 'kusatma') { p.w -= dt; if (p.w <= 0) this.think(p); }
    }
    // kolların birbiriyle çarpışması
    this.ct = (this.ct || 0) - dt; if (this.ct > 0) return; this.ct = 1; const L = G.par; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (Math.abs(a.x - b.x) > .09 || Math.abs(a.y - b.y) > .09 || a.f === b.f || !this.war(a.f, b.f) || a.cd > G.t || b.cd > G.t) continue; this.clash(a, b); return; }
  }
  clash(a, b) {
    const r = this.fight(a.army, b.army); const [w, l] = r.win ? [a, b] : [b, a]; this.sub(a.army, r.la); this.sub(b.army, r.lb); w.gold += Math.round(l.gold * .6); w.cd = this.G.t + 14; l.cd = this.G.t + 20; const near = d2(this.me, a) < 1.6 || a.f === 0 || b.f === 0;
    if (count(l.army) < 6 || l.type !== 'bey' || chance(.35)) { this.kill(l); if (near) this.note(`${w.ad}, ${l.type === 'kervan' ? l.ad.toLocaleLowerCase('tr') + 'nı yağmaladı' : l.ad + ' kolunu dağıttı'}.`, w.f === 0 ? 'iyi' : l.f === 0 ? 'kotu' : ''); } else { l.st = 'topla'; l.path = null; const o = this.owned(l.f); if (o.length) { const q = o.sort((x, y) => d2(P[x], l) - d2(P[y], l))[0]; this.go(l, P[q].x, P[q].y); l.tg = q; } if (near) this.note(`${w.ad}, ${l.ad} kolunu bozguna uğrattı.`, w.f === 0 ? 'iyi' : l.f === 0 ? 'kotu' : ''); }
    if (count(w.army) < 4) this.kill(w);
  }
  fight(A, B, dB = 1, mA = 1) {
    const a = strength(A) * mA * rnd(.86, 1.14), b = strength(B) * dB * rnd(.86, 1.14), win = a > b, k = win ? b / a : a / b, wl = clamp(.62 * Math.pow(k, 1.25), .02, .7), ll = clamp(.62 + rnd(.3), .5, .95); return { win, k, la: this.pickLoss(A, win ? wl : ll), lb: this.pickLoss(B, win ? ll : wl) };
  }
  pickLoss(l, f) { const o = []; for (const t of l) { const T = TROOP[t.id], q = clamp(f * (1.28 - T.t * .1) * rnd(.8, 1.2)); let n = Math.floor(t.n * q); if (chance(t.n * q - n)) n++; if (n > 0) o.push({ id: t.id, n: Math.min(n, t.n) }); } return o; }
  sub(l, x) { for (const t of x) addTroop(l, t.id, -t.n); }
  think(p) {
    const G = this.G, W = this.W; p.w = rnd(3, 9);
    if (p.type === 'eskiya') { const a = rnd(6.28), d = rnd(.2, .7), x = clamp(p.hx + Math.cos(a) * d, .7, 19.3), y = clamp(p.hy + Math.sin(a) * d, .7, 10.3); p.st = 'dolan'; if (W.free(x, y)) this.go(p, x, y); return; }
    if (p.type === 'kervan') { const c = P.map((q, i) => i).filter(i => i !== p.from && P[i].t === 2 && d2(P[i], p) < 6 && !this.war(p.f, G.pl[i].o)); if (!c.length) { this.kill(p); return; } p.tg = pick(c); p.st = 'yol'; if (!this.go(p, P[p.tg].x, P[p.tg].y)) this.kill(p); return; }
    const mine = G.pl.some(q => q.o === 0 && q.sg), own = this.owned(p.f), n = count(p.army), lim = (p.f === 0 ? 34 + this.me.lvl * 2 : 36 + Math.min(70, this.day() * .42)) * (p.lead ? 1.35 : 1) * [.85, 1, 1.15][G.diff]; if (!own.length) { this.kill(p); return; }
    const sg = own.filter(i => G.pl[i].sg); if (sg.length && n > 18) { const i = sg.sort((a, b) => d2(P[a], p) - d2(P[b], p))[0], s = this.par(G.pl[i].sg.lord), en = s ? strength(s.army) : G.pl[i].sg.by === 0 ? strength(this.me.army) : 1; if (d2(P[i], p) < 4 && strength(p.army) + strength(G.pl[i].gar) * .5 > en * .85) { p.st = 'savun'; p.tg = i; this.go(p, P[i].x + rnd(-.03, .03), P[i].y - .06); return; } }
    if (n < lim * .62) { p.st = 'topla'; p.tg = own.sort((a, b) => d2(P[a], p) - d2(P[b], p))[Math.min(own.length - 1, rint(0, 1))]; this.go(p, P[p.tg].x, P[p.tg].y); if (!p.path) this.arrived(p); return; }
    const foes = this.F(p.f).war.filter(f => G.fac[f].alive), may = p.f !== 0 || this.me.emir === 'fetih';
    if (foes.length && may && chance(.72)) {
      let best = -1, bs = 0; const s = strength(p.army); G.pl.forEach((q, i) => { if (!foes.includes(q.o) || q.sg || q.o === 0 && (mine && G.diff < 2 || (q.cd || 0) > G.t)) return; const d = d2(P[i], p); if (d > 4.2) return; const df = strength(q.gar) * (1.3 + q.b.sur * .2), v = s / Math.max(8, df) / (1 + d * .45) * (q.o === 0 ? [.24, .52, 1][G.diff] : 1) * rnd(.7, 1.3); if (s > df * .92 && v > bs) { bs = v; best = i; } }); if (best >= 0 && !(G.pl[best].o === 0 && this.day() < (this.owned(0).length > 1 ? [26, 14, 8] : [95, 55, 26])[G.diff])) { p.st = 'kusat'; p.tg = best; if (this.go(p, P[best].x + .02, P[best].y - .07)) return; }
      const v = this.V.map((q, i) => i).filter(i => foes.includes(G.pl[this.V[i].p].o) && G.vil[i].raid < G.t && d2(this.V[i], p) < 3); if (v.length && chance(.6)) { p.tg = pick(v); p.st = 'yagma'; if (this.go(p, this.V[p.tg].x, this.V[p.tg].y)) return; }
    }
    const i = pick(own), a = rnd(6.28); p.st = 'devriye'; const x = P[i].x + Math.cos(a) * .4, y = P[i].y + Math.sin(a) * .4; if (W.free(x, y)) this.go(p, x, y);
  }
  arrived(p) {
    const G = this.G; if (p.type === 'kervan') { if (p.st === 'yol' && p.tg >= 0) { const q = G.pl[p.tg]; q.pros = clamp(q.pros + 1.5, 0, 100); if (q.o === 0 && p.f !== 0) this.gold(18); p.from = p.tg; p.gold = rint(180, 420); if (chance(.3)) { this.kill(p); return; } } p.w = rnd(8, 20); return; } if (p.type === 'eskiya') { p.w = rnd(2, 10); return; }
    if (p.st === 'topla' && p.tg >= 0 && G.pl[p.tg]?.o === p.f) { const F = this.F(p.f), n = rint(8, 16), q = G.pl[p.tg]; for (const t of mix(F.cul, n, rnd(.2, .6))) addTroop(p.army, t.id, t.n); if (count(q.gar) > 70 && chance(.4)) { const t = pick(q.gar), k = Math.min(8, t.n); const id = t.id; addTroop(q.gar, id, -k); addTroop(p.army, id, k); } p.w = rnd(6, 14); return; }
    if (p.st === 'kusat') { const i = p.tg, q = G.pl[i]; if (q.o === p.f || !this.war(p.f, q.o) || q.sg) { p.st = 'bos'; p.w = 1; return; } q.sg = { by: p.f, lord: p.id, t0: G.t, end: G.t + 34 + q.b.sur * 12 + rnd(16) }; p.st = 'kusatma'; this.ver++; if (q.o === 0) { this.note(`${p.ad} ${P[i].ad} önünde ordugâh kurdu!`, 'kotu'); this.out.push({ k: 'kusatildi', i, id: p.id }); } else if (d2(P[i], this.me) < 2.2) this.note(`${this.F(p.f).ad} ordusu ${P[i].ad} kuşatmasına başladı.`); return; }
    if (p.st === 'savun') { const q = G.pl[p.tg], s = q.sg && this.par(q.sg.lord); if (s && d2(s, p) < .25) { p.cd = s.cd = 0; this.clash(p, s); } p.st = 'bos'; p.w = 3; return; }
    if (p.st === 'yagma') { const v = this.V[p.tg], e = G.vil[p.tg]; if (this.war(p.f, G.pl[v.p].o) && e.raid < G.t) { e.raid = G.t + 24 * 7; e.pros = clamp(e.pros - 14, 5, 100); G.pl[v.p].pros = clamp(G.pl[v.p].pros - 4, 5, 100); p.gold += 80; if (G.pl[v.p].o === 0) this.note(`${p.ad} ${v.ad} köyünü yağmaladı!`, 'kotu'); this.ver++; } p.st = 'bos'; p.w = 6; return; } p.st = 'bos'; p.w = rnd(2, 8);
  }
  sieges() {
    const G = this.G; for (let i = 0; i < G.pl.length; i++) {
      const q = G.pl[i], s = q.sg; if (!s || s.by === 0) continue; const p = this.par(s.lord); if (!p || !this.war(s.by, q.o)) { this.liftSiege(i); continue; } if (G.t < s.end) continue;
      if (q.o === 0 && this.me.in?.type === 'yer' && this.me.in.id === i) { s.end = G.t + 30; this.out.push({ k: 'savunma', i, id: p.id }); return; }
      const r = this.fight(p.army, q.gar, WALL(q) + (q.o === 0 ? .15 : 0)); this.sub(p.army, r.la); this.sub(q.gar, r.lb); if (r.win) this.capture(i, p.f, p); else { if (q.o === 0) this.note(`${P[i].ad} hücumu püskürttü. ${p.ad} çekiliyor.`, 'iyi'); this.liftSiege(i); if (count(p.army) < 8) this.kill(p); }
    }
  }
  capture(i, f, lord) {
    const G = this.G, q = G.pl[i], old = q.o; q.sg = null; q.o = f; q.loy = P[i].cul === this.F(f).cul ? 48 : 34; q.pros = clamp(q.pros - 10, 10, 100); q.gar = []; q.b.sur = Math.max(0, q.b.sur - (chance(.5) ? 1 : 0)); if (lord) { lord.st = 'bos'; lord.w = 5; for (const t of cloneL(lord.army)) { const k = Math.floor(t.n * .45); if (k) { addTroop(lord.army, t.id, -k); addTroop(q.gar, t.id, k); } } } if (f === 0) { this.me.siege = null; this.ren(P[i].t === 2 ? 14 : 8); } this.ver++;
    this.note(f === 0 ? `${P[i].ad} artık senin!` : old === 0 ? `${P[i].ad} düştü. ${this.F(f).ad} sancağı surlarda.` : `${this.F(f).ad}, ${P[i].ad} ${P[i].t === 2 ? 'şehrini' : 'kalesini'} aldı.`, f === 0 ? 'iyi' : old === 0 ? 'kotu' : '');
    if (old > 0 && !this.owned(old).length) { G.fac[old].alive = false; for (const p of G.par.filter(p => p.f === old)) this.kill(p); for (const w of [...G.fac[old].war]) this.setWar(old, w, false, true); this.note(`${this.F(old).ad} tarihe karıştı.`, f === 0 ? 'iyi' : ''); } if (f === 0 && this.owned(0).length === P.length && !G.over) { G.over = 'zafer'; this.out.push({ k: 'zafer' }); } if (old === 0 && !this.owned(0).length) { for (const j of [i, 0]) { const g = G.pl[j].gar; if (count(g) > 22) this.sub(g, g.map(t => ({ id: t.id, n: Math.floor(t.n * .45) }))); } this.out.push({ k: 'yurtsuz' }); }
  }
  // ================================================================ gün dönümü
  daily() {
    const G = this.G, m = this.me, w = this.wages(), inc = this.income(); this.gold(inc - w.a - w.g); if (m.gold <= 0 && w.a + w.g > inc) { this.mor(-9); this.note('Hazine boş. Ulufesini alamayan asker homurdanıyor.', 'kotu'); if (chance(.5)) this.desert(.08); }
    this.food(this.foodMake() - this.foodUse()); if (m.food <= 0) { this.mor(-10); this.note('Erzak bitti, asker aç.', 'kotu'); if (chance(.6)) this.desert(.07); } else { const b = 60 + m.sk.onder * 3 + Math.min(12, m.ren * .06); this.mor((b - m.mor) * .15); } if (count(m.army) > this.cap()) this.mor(-3);
    const own = m.in?.type === 'yer' && G.pl[m.in.id].o === 0 ? G.pl[m.in.id] : null, rest = !!m.in; this.hp((rest ? 16 : 7) + (own ? own.b.tekke * 9 : 0) + m.sk.tabip * 1.5); const hr = .10 + (rest ? .10 : 0) + (own ? own.b.tekke * .10 : 0) + m.sk.tabip * .02; for (const t of cloneL(m.yar)) { let n = 0; for (let i = 0; i < t.n; i++) if (chance(hr)) n++; if (n) { addTroop(m.yar, t.id, -n); addTroop(m.army, t.id, n); } }
    m.txp += count(m.army) * .12 + (own ? own.b.kisla * 2 : 0);
    this.campDay(); G.pl.forEach((q, i) => {
      const s = P[i], cul = s.cul; if (!q.sg) { q.pros = clamp(q.pros + (q.b.pazar * .25 + .18 - (q.pros > 70 ? .3 : 0)) * (1 - this.winter() * .6), 5, 100); const g = 1 + q.b.kisla * .6; if (count(q.rec) < (s.t * 5 + 4) * g && chance(.55)) { for (const t of mix(cul, rint(1, 2 + q.b.kisla), .25 + q.b.kisla * .2)) addTroop(q.rec, t.id, t.n); } }
      if (q.o === 0) { q.loy = clamp(q.loy + (q.b.tekke * .5 + .25 + (count(q.gar) > 18 ? .4 : -.5) + m.sk.akil * .08) - (m.gold <= 0 ? 1 : 0), 0, 100); if (q.loy < 16 && count(q.gar) < 14 && i && chance(.12)) this.revolt(i); }
      else { const mx = (s.t === 2 ? 74 : 40) * (.8 + s.imp * .15) * [.85, 1, 1.2][G.diff] * (!s.f0 && this.homeless ? .35 : 1) + (!s.f0 ? 0 : Math.min(50, this.day() * .25)); if (!q.sg && count(q.gar) < mx && chance(.6)) for (const t of mix(this.F(q.o).cul, rint(1, 4), rnd(.25, .7))) addTroop(q.gar, t.id, t.n); if (chance(.004)) { const k = pick(Object.keys(BUILD)); if (q.b[k] < 3) q.b[k]++; } }
    });
    G.vil.forEach((v, i) => { if (v.raid > G.t) return; v.pros = clamp(v.pros + .3, 5, 100); if (count(v.rec) < 10 && chance(.45)) for (const t of mix(this.V[i].cul, rint(1, 2), .06)) addTroop(v.rec, t.id, t.n); });
    // beyler, eşkıya, kervan
    for (const f of G.fac) if (f.id && f.alive) { const o = this.owned(f.id).length, l = G.par.filter(p => p.f === f.id && p.type === 'bey').length; if (l < Math.max(1, Math.round(o * .62)) && chance(.16)) this.spawnLord(f.id, !G.par.some(p => p.f === f.id && p.lead)); }
    if (G.par.filter(p => p.type === 'eskiya').length < 20 && chance(.8)) { const o = this.owned(0); if (chance(.55)) { const q = o.length ? P[pick(o)] : m, a = rnd(6.28), d = rnd(.45, 1.3), x = q.x + Math.cos(a) * d, y = q.y + Math.sin(a) * d; if (x > .8 && x < 19.2 && y > .8 && y < 10.2 && this.W.free(x, y) && !P.some(p => d2(p, { x, y }) < .3)) this.spawnBandit(x, y); } else this.spawnBandit(); } if (G.par.filter(p => p.type === 'kervan').length < 7 && chance(.5)) this.spawnCaravan(); this.politics(); for (const q of [...G.q]) if (!q.done && G.t > q.end) { G.q.splice(G.q.indexOf(q), 1); this.rel(G.pl[q.from].o, -4); this.note(`Görev süresi doldu: ${q.s}`, 'kotu'); } G.q = G.q.filter(q => !q.done || G.t - q.dt < 24 * 5); this.save();
  }
  desert(f) { const l = this.pickLoss(this.me.army, f), n = count(l); if (!n) return 0; this.sub(this.me.army, l); this.note(`${n} asker geceleyin firar etti.`, 'kotu'); return n; }
  revolt(i) { const q = this.G.pl[i], f = this.F(P[i].f0).alive && P[i].f0 ? P[i].f0 : this.G.fac.find(x => x.id && x.alive)?.id; if (!f) return; q.o = f; q.gar = mix(P[i].cul, rint(24, 40), .2); q.loy = 60; this.ver++; if (!this.war(0, f)) this.setWar(0, f, true, true); this.note(`${P[i].ad} ayaklandı ve ${this.F(f).ad} sancağını çekti!`, 'kotu'); if (!this.owned(0).length) this.out.push({ k: 'yurtsuz' }); }
  politics() {
    const G = this.G, d = this.day(), A = G.fac.filter(f => f.alive); for (const f of A) if (f.id) f.rel += (0 - f.rel) * .006;
    for (const a of A) for (const b of A) { if (b.id <= a.id || a.id === 0) continue; const w = this.war(a.id, b.id); if (w) { if (G.t - (a.wt[b.id] || 0) > 24 * 9 && chance(.045)) this.setWar(a.id, b.id, false); } else if (!this.truce(a.id, b.id) && a.war.length < 2 && b.war.length < 2 && chance(.0075) && this.neighbours(a.id, b.id) < 1.9) this.setWar(a.id, b.id, true); }
    const pw = this.power(0), nw = G.fac[0].war.length; for (const a of A) {
      if (!a.id) continue; if (!this.war(0, a.id)) { if (a.ally || this.truce(0, a.id) || d < [14, 9, 6][G.diff] || nw >= 1 + G.diff || a.war.length > 1) continue; const n = this.neighbours(0, a.id); if (n > 2) continue; const c = (.004 + clamp(-a.rel, 0, 60) * .0009 + (this.power(a.id) > pw * 1.6 ? .010 : 0)) * [.4, .75, 1.4][G.diff]; if (chance(c)) { this.setWar(0, a.id, true, true); this.rel(a.id, -20); this.out.push({ k: 'ilan', f: a.id }); this.note(`${a.ad} sana savaş ilan etti!`, 'kotu'); break; } }
      else if (G.t - (a.wt[0] || 0) > 24 * 8 && chance(.05) && this.wantPeace(a.id) > .4) { this.out.push({ k: 'baris', f: a.id, g: Math.round(clamp((pw / Math.max(20, this.power(a.id)) - 1) * 220, -500, 700) / 10) * 10 }); break; }
    }
  }
  wantPeace(f) { const r = this.power(0) / Math.max(20, this.power(f)), F = this.F(f); return clamp(.28 + (r - .8) * .34 + F.rel * .004 + this.me.sk.akil * .05 + (F.war.length - 1) * .14, 0, 1); }
  // ================================================================ şehir işleri
  buyPrice(id, own) { return Math.round(TROOP[id].c * (own ? .8 : 1.15)); }
  recruit(src, id, own) { const m = this.me, c = this.buyPrice(id, own), e = src.rec.find(t => t.id === id); if (!e || m.gold < c || count(m.army) >= this.cap()) return false; this.gold(-c); addTroop(src.rec, id, -1); addTroop(m.army, id, 1); if (m.goal === 0 && count(m.army) >= 30) this.goal(1); return true; }
  upCost(id, to) { return { g: Math.round((TROOP[to].c - TROOP[id].c) * .7 + 8), x: Math.round(TROOP[to].t * 5) }; }
  upgrade(id, to, n = 1) { const m = this.me, c = this.upCost(id, to); let k = 0; while (k < n) { const e = m.army.find(t => t.id === id); if (!e || m.gold < c.g || m.txp < c.x) break; this.gold(-c.g); m.txp -= c.x; addTroop(m.army, id, -1); addTroop(m.army, to, 1); k++; } return k; }
  foodPrice() { return Math.round((1.6 + this.winter() * 1.4) * 10) / 10; }
  build(i, k) { const q = this.G.pl[i], l = q.b[k], c = BUILD[k].c[l]; if (l >= 3 || this.me.gold < c) return false; this.gold(-c); q.b[k]++; if (k !== 'sur') q.loy = clamp(q.loy + 5, 0, 100); return true; }
  camp(i) { this.G.pl[i].sg = { by: 0, lord: null, t0: this.G.t, d: 0 }; this.me.siege = i; this.me.in = null; this.me.x = P[i].x + .02; this.me.y = P[i].y - .09; this.stop(); this.ver++; this.note(`${P[i].ad} çevrildi. Ambarları her gün biraz daha boşalacak.`, 'iyi'); }
  campDay() { const i = this.me.siege; if (i == null) return; const q = this.G.pl[i]; if (!q.sg || q.sg.by !== 0) { this.me.siege = null; return; } q.sg.d++; this.sub(q.gar, this.pickLoss(q.gar, .055 / (1 + q.b.ambar * .5))); q.pros = clamp(q.pros - 2, 5, 100); if (q.sg.d % 4 === 0 && q.b.sur > 0) { q.b.sur--; this.note(`Mancınıklar ${P[i].ad} surlarını yıprattı.`, 'iyi'); } }
  gift(f, g) { if (this.me.gold < g) return false; this.gold(-g); this.rel(f, g / 9); return true; }
  askPeace(f) { const F = this.F(f); if ((F.ask || 0) > this.G.t) return null; F.ask = this.G.t + 48; if (chance(this.wantPeace(f))) { this.setWar(0, f, false); return true; } return false; }
  askAlly(f) { const F = this.F(f); if ((F.ask || 0) > this.G.t) return null; F.ask = this.G.t + 72; if (F.rel >= 40 && chance(.45 + F.rel / 200 + this.me.sk.akil * .05)) { F.ally = true; this.ver++; this.note(`${F.ad} ile ittifak kuruldu.`, 'iyi'); for (const e of this.G.fac[0].war) if (!this.war(f, e) && !this.truce(f, e) && this.F(e).alive && chance(.6)) this.setWar(f, e, true); return true; } return false; }
  askTrib(f) { const F = this.F(f); if ((F.ask || 0) > this.G.t) return null; F.ask = this.G.t + 96; const r = this.power(0) / Math.max(10, this.power(f)); if (chance(clamp((r - 1.3) * .5))) { F.trib = 30 + this.owned(f).length * 14; F.rel -= 10; return true; } F.rel = clamp(F.rel - 14, -100, 100); return false; }
  declare(f) { const F = this.F(f); const al = F.ally; F.ally = false; F.trib = 0; this.setWar(0, f, true); this.rel(f, -30); if (al || this.truce(0, f)) this.ren(-8); for (const a of this.G.fac) if (a.ally && a.alive && a.id !== f && !this.war(a.id, f) && !this.truce(a.id, f) && chance(.6)) this.setWar(a.id, f, true); if (this.me.goal <= 2) this.goal(3); }
  ransom(l) { return Math.round(l.reduce((s, t) => s + TROOP[t.id].c * t.n * .4, 0)); }
  // ================================================================ savaş hazırlığı ve sonucu
  weather(x, y, b) { const w = this.winter(), r = Math.random(); if (b.desert > .5) return r < .86 ? 'acik' : 'bulutlu'; if (b.snow > .4 || w > .5) return r < .36 ? 'acik' : r < .55 ? 'bulutlu' : r < .82 ? 'kar' : 'kapali'; return r < .56 ? 'acik' : r < .77 ? 'bulutlu' : r < .90 ? 'yagmur' : r < .96 ? 'kapali' : 'sis'; }
  side(f, army, hero, mor) { const F = this.F(f); return { ad: F.ad, bg: F.bg, fg: F.fg, dam: F.dam, cul: F.cul, troops: cloneL(army), hero, morale: mor }; }
  base(mode, x, y) { const b = this.W.biome(x, y, this.winter()), h = this.hour(); return { mode, seed: Math.floor(x * 977 + y * 7919) % 99991 + 3, biome: b, hour: h, weather: this.weather(x, y, b) }; }
  fieldCfg(p, help) { const m = this.me, a = cloneL(m.army); if (help) for (const t of help) addTroop(a, t.id, t.n); return { ...this.base('meydan', m.x, m.y), sides: [this.side(0, a, this.hero(), m.mor), this.side(p.f, p.army, this.lordHero(p), p.type === 'eskiya' ? 48 : 72)] }; }
  siegeCfg(i) { const q = this.G.pl[i], s = P[i]; return { ...this.base('kusatma', s.x, s.y), castle: { lvl: clamp(1 + q.b.sur, 1, 3), style: CULTURE[s.cul].st }, sides: [this.side(0, this.me.army, this.hero(), this.me.mor), this.side(q.o, q.gar, null, 76)] }; }
  defCfg(i, p) { const q = this.G.pl[i], s = P[i], a = cloneL(this.me.army); for (const t of q.gar) addTroop(a, t.id, t.n); return { ...this.base('savunma', s.x, s.y), castle: { lvl: clamp(1 + q.b.sur, 1, 3), style: CULTURE[s.cul].st }, sides: [this.side(0, a, this.hero(), Math.max(60, this.me.mor)), this.side(p.f, p.army, this.lordHero(p), 74)] }; }
  raidCfg(v) { const w = this.V[v], q = this.G.pl[w.p], n = rint(12, 20) + Math.round(this.G.vil[v].pros * .15); this.militia = mix(w.cul, n, .12); return { ...this.base('yagma', w.x, w.y), castle: { lvl: 1, style: CULTURE[w.cul].st }, sides: [this.side(0, this.me.army, this.hero(), this.me.mor), this.side(q.o, this.militia, null, 50)] }; }
  rideCfg() { const m = this.me, b = this.base('gezinti', m.x, m.y); b.weather = b.weather === 'sis' ? 'acik' : b.weather; if (b.hour < 6 || b.hour > 19.5) b.hour = 8; return { ...b, sides: [this.side(0, [], this.hero(), 80), this.side(1, [], null, 80)] }; }
  /** kayıpları işle: res.lost = [{id:n},{id:n}] */
  applyLoss(res, extra) { // extra: garnizon listesi (savunmada ortak kayıp)
    const m = this.me, o = { dead: 0, yar: 0, foe: 0 }; const pr = .32 + m.sk.tabip * .06 + (res.win === 0 ? .14 : 0); for (const [id, n0] of Object.entries(res.lost[0])) { let n = n0; if (extra) { const g = extra.find(t => t.id === id), mine = m.army.find(t => t.id === id)?.n || 0, tot = mine + (g?.n || 0), k = Math.min(g?.n || 0, Math.round(n * (g?.n || 0) / Math.max(1, tot))); if (k) { addTroop(extra, id, -k); n -= k; o.dead += k; } } const have = m.army.find(t => t.id === id)?.n || 0; n = Math.min(n, have); if (!n) continue; let y = 0; for (let i = 0; i < n; i++) if (chance(pr)) y++; addTroop(m.army, id, -n); if (y) addTroop(m.yar, id, y); o.dead += n - y; o.yar += y; }
    for (const n of Object.values(res.lost[1])) o.foe += n; m.kills += res.kills || 0; m.hp = clamp(Math.round((res.down ? .2 : res.hp / this.hero().max) * 100), 12, 100); return o;
  }
  /** Meydan, baskın: {gold, ren, xp, esir} */
  spoils(lost, gold, k = 1) { let v = 0, x = 0; for (const [id, n] of Object.entries(lost)) { v += TROOP[id].c * n * .27; x += TPOW(id) * n; } const m = this.me, g = Math.round((v + gold) * (1 + m.sk.ticaret * .06) * k), xp = Math.round(x * 2.1 + 8), ren = Math.max(1, Math.round(x * .07)); this.gold(g); this.xp(xp); m.txp += x * 2.6; this.ren(ren); return { gold: g, xp, ren }; }
  afterField(p, res, auto, help) {
    const m = this.me, o = this.applyLoss(res, help); let r = { ...o, win: res.win === 0 }; if (r.win) { const f = Object.entries(res.lost[1]); for (const [id, n] of f) addTroop(p.army, id, -n); const left = count(p.army); r = { ...r, ...this.spoils(res.lost[1], p.gold) }; this.mor(7); m.wins++; r.esir = this.prisoners(res.lost[1], left ? p.army : []); this.kill(p); if (p.f > 0) this.rel(p.f, -2); if (p.type === 'eskiya') { for (const q of this.G.q) if (!q.done && q.type === 'eskiya' && ++q.k >= q.n) this.questDone(q); if (m.goal <= 1) this.goal(2); const i = P.map((q, k) => k).sort((a, b) => d2(P[a], m) - d2(P[b], m))[0]; if (this.G.pl[i].o > 0) this.rel(this.G.pl[i].o, 3); } }
    else { for (const [id, n] of Object.entries(res.lost[1])) addTroop(p.army, id, -n); r = { ...r, ...this.defeat(p) }; if (count(p.army) < 3) this.kill(p); } this.met = { id: p.id, t: this.G.t + 10 }; void auto; return r;
  }
  prisoners(lost, left) { const l = []; for (const [id, n] of Object.entries(lost)) { let k = 0; for (let i = 0; i < n; i++) if (chance(.16)) k++; if (k) l.push({ id, n: k }); } for (const t of left) { const k = Math.round(t.n * .3); if (k) addTroop(l, t.id, k); } return l; }
  defeat(p) { const m = this.me, g = Math.round(m.gold * .28), keep = m.army.length; m.loss++; this.gold(-g); if (p) p.gold += g; this.mor(-18); this.ren(-3); for (const t of cloneL(m.army)) { const k = Math.round(t.n * .35); addTroop(m.army, t.id, -k); } const o = this.owned(0); this.stop(); m.siege = null; this.G.t += 30; m.safe = this.G.t + 30; if (o.length) { const i = o.sort((a, b) => d2(P[a], m) - d2(P[b], m))[0]; m.x = P[i].x + .03; m.y = P[i].y - .08; m.in = { type: 'yer', id: i }; } void keep; return { lostG: g }; }
  afterSiege(i, res) { const q = this.G.pl[i], o = this.applyLoss(res); let r = { ...o, win: res.win === 0 }; const f = q.o; for (const [id, n] of Object.entries(res.lost[1])) addTroop(q.gar, id, -n); if (r.win) { r = { ...r, ...this.spoils(res.lost[1], P[i].t === 2 ? 420 + q.pros * 6 : 200 + q.pros * 2) }; r.esir = this.prisoners(res.lost[1], q.gar); this.mor(10); this.me.wins++; this.rel(f, -10); this.capture(i, 0); this.me.in = { type: 'yer', id: i }; this.me.x = P[i].x + .02; this.me.y = P[i].y - .07; if (this.me.goal <= 3) this.goal(4); } else { this.liftSiege(i); r = { ...r, ...this.defeat(null) }; } return r; }
  afterDef(i, p, res) { const q = this.G.pl[i], o = this.applyLoss(res, q.gar); let r = { ...o, win: res.win === 0 }; for (const [id, n] of Object.entries(res.lost[1])) addTroop(p.army, id, -n); if (r.win) { r = { ...r, ...this.spoils(res.lost[1], p.gold) }; r.esir = this.prisoners(res.lost[1], []); this.mor(12); this.me.wins++; this.kill(p); q.sg = null; q.cd = this.G.t + 24 * [15, 10, 6][this.G.diff]; q.loy = clamp(q.loy + 12, 0, 100); this.ver++; } else { this.capture(i, p.f, p); r = { ...r, ...this.defeat(p) }; } return r; }
  afterRaid(v, res) { const w = this.V[v], e = this.G.vil[v], o = this.applyLoss(res); let r = { ...o, win: res.win === 0 }; const f = this.G.pl[w.p].o; if (r.win) { r = { ...r, ...this.spoils(res.lost[1], 70 + e.pros * 3) }; this.food(30); r.food = 30; e.raid = this.G.t + 24 * 7; e.pros = clamp(e.pros - 18, 5, 100); this.rel(f, -9); this.ren(-2); this.ver++; } else r = { ...r, ...this.defeat(null) }; return r; }
  /** askeri gönder: kendin girmeden */
  auto(B, dB = 1, help) { const A = cloneL(this.me.army); if (help) for (const t of help) addTroop(A, t.id, t.n); const r = this.fight(A, B, dB, this.myPow() / Math.max(1, strength(this.me.army)) * (help ? .92 : 1)), z = l => Object.fromEntries(l.map(t => [t.id, t.n])); return { win: r.win ? 0 : 1, lost: [z(r.la), z(r.lb)], fled: [0, 0], kills: 0, hp: this.hero().hp, down: false, auto: true }; }
  odds(B, dB = 1, help) { const a = this.myPow() + (help ? strength(help) : 0), b = strength(B) * dB; return a / Math.max(1, a + b); }
  // ================================================================ görevler
  offer(i) { const r = mulberry(i * 31 + Math.floor(this.day() / 3) * 7), k = r(); if (this.G.q.some(q => !q.done && q.from === i)) return null; const near = P.map((p, j) => j).filter(j => j !== i && d2(P[i], P[j]) < 3.2 && this.W.path(P[i].x, P[i].y, P[j].x, P[j].y)), j = near[Math.floor(r() * near.length)], d = Math.round(d2(P[i], P[j]) * 100); if (k < .4) { const n = 1 + Math.floor(r() * 2); return { type: 'eskiya', from: i, n, k: 0, g: 130 * n + 40, days: 12, s: `${n} eşkıya kolunu dağıt`, d: `${P[i].ad} yolları güvenli değil. Çevrede dolanan ${n > 1 ? n + ' eşkıya kolunu' : 'bir eşkıya kolunu'} dağıtan bey ödülünü alır.` }; } if (k < .72) { const n = 20 + Math.floor(r() * 3) * 10; return { type: 'erzak', from: i, to: j, n, g: n * 5 + Math.round(d * .4), days: 10, s: `${P[j].ad} yoluna ${n} erzak götür`, d: `${P[j].ad} ambarları boşaldı. ${n} birim erzakı oraya ulaştır.` }; } return { type: 'mektup', from: i, to: j, g: 60 + Math.round(d * .6), days: Math.ceil(d / 70) + 4, s: `${P[j].ad} beyine mektubu ulaştır`, d: `Mühürlü bir mektup ${P[j].ad} beyine varacak. Yolu sorma, içini de.` }; }
  accept(q) { this.G.q.push({ ...q, id: this.G.nid++, end: this.G.t + q.days * 24 }); }
  questDone(q) { q.done = true; q.dt = this.G.t; this.gold(q.g); this.xp(30); this.ren(2); this.rel(this.G.pl[q.from].o, 7); this.note(`Görev tamam: ${q.s}. ${q.g} akçe aldın.`, 'iyi'); }
  goal(n) { const m = this.me; if (n <= m.goal) return; m.goal = n; this.gold(80); this.xp(20); this.note('Hedef tamamlandı: 80 akçe.', 'iyi'); }
  goalText() { const m = this.me; return [`Köylerden asker topla (${Math.min(30, count(m.army))}/30)`, 'Uçkale çevresindeki eşkıyayı dağıt', 'Bir komşuya savaş ilan et', 'İlk kaleni ya da şehrini al', this.owned(0).length < 4 ? `Dört yerleşime sahip ol (${this.owned(0).length}/4)` : null][m.goal] || (this.owned(0).length < 9 ? `Büyük Bey ol (${this.owned(0).length}/9 yerleşim)` : `Kıtayı tek sancakta topla (${this.owned(0).length}/${P.length})`); }
  rank() { return rankOf(this.owned(0).length); }
  // ================================================================ olaylar
  fireEvent(id) { const G = this.G; G.ev.next = G.t + rnd(20, 46); const l = EVENTS.filter(e => (id ? e.id === id : (!e.once || !G.ev.seen[e.id]) && G.t - (G.ev.seen[e.id] || -999) > 24 * 14 && (!e.if || e.if(this)))); if (!l.length) return; let s = l.reduce((a, e) => a + (e.w || 1), 0) * Math.random(), e = l[l.length - 1]; for (const q of l) { s -= q.w || 1; if (s <= 0) { e = q; break; } } G.ev.seen[e.id] = G.t; this.out.push({ k: 'olay', e }); }
  nearest(fn) { const m = this.me; let b = -1, bd = 99; P.forEach((p, i) => { if (fn && !fn(this.G.pl[i], i)) return; const d = d2(p, m); if (d < bd) { bd = d; b = i; } }); return b; }
  // ================================================================ harita için görünüm
  view() { const m = this.me, F = this.G.fac[0], o = [{ id: 1, x: m.x, y: m.y, n: count(m.army), cul: 'uc', bg: F.bg, fg: F.fg, type: 'bey', ply: true, lead: m.it.at > 1, mv: !!m.path }]; for (const p of this.G.par) { const f = this.F(p.f); o.push({ id: p.id, x: p.x, y: p.y, n: count(p.army), cul: f.cul, bg: f.bg, fg: f.fg, type: p.type, lead: p.lead, mv: !!p.path, foe: p.type !== 'kervan' && this.war(0, p.f) }); } return o; }
  save() { return write(SAVE, this.G); }
  static load(world) { const G = read(SAVE); return G && G.v === 1 && G.pl?.length === P.length ? new Campaign(world, G) : null; }
  static peek() { const G = read(SAVE); return G && G.v === 1 && G.pl?.length === P.length ? { ad: G.me.ad, bey: G.fac[0].ad, n: G.pl.filter(p => p.o === 0).length, d: Math.floor(G.t / 24) + 1 } : null; }
}
export const WALL = q => 1.3 + q.b.sur * .2;
const strengthW = l => l.reduce((s, t) => s + t.n * TROOP[t.id].w, 0); void lerp;
