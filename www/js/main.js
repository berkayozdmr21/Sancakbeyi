// Giriş noktası: yükleme, ana döngü, harita ile savaş arasında geçiş, kare hızı ve çözünürlük yönetimi.
import * as THREE from 'three';
import { A, loadAll } from './assets.js';
import { ambience, initAudio, music, snd, suspend } from './audio.js';
import { Battle } from './battle.js';
import { Campaign, P } from './campaign.js';
import { applyTier, clamp, guessTier, pick, Q, settings, TIERS } from './core.js';
import { FACTIONS } from './data.js';
import { Post } from './env.js';
import { Hud } from './hud.js';
import { CampaignMap } from './map.js';
import { UI } from './ui.js';
import { World } from './world.js';

const $ = s => document.querySelector(s), cv = $('#c'), yuk = $('#yuk'), IPUCU = ['Dörtnala giderken vurduğun kılıç daha ağır iner.', 'Yayı sonuna kadar ger: ok hem uzağa hem düz gider.', 'Okçularını tepeye, süvarini yana koy.', 'Garnizonu boş bırakılan kale, davetiyedir.', 'Kışın yollar ağırlaşır, erzak pahalanır.', 'Düşman kaçarken kovalamak süvarinin işidir.', 'Kargı at üstünde en uzun silahındır.'];
const wait = ms => new Promise(r => setTimeout(r, ms));

const app = window.app = {
  C: null, M: null, B: null, hud: null, state: 'yuk', run: false, spd: 1, prev: null, scale: 1,
  async boot() {
    yuk.querySelector('p').textContent = pick(IPUCU); const r = this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', stencil: false }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.debug.checkShaderErrors = false;
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.C?.save(); fail('Ekran kartı bağlantısı koptu.', 'Seferin kayıtlı. Oyunu yeniden aç.'); });
    const gl = r.getContext(); if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) for (const t of Object.values(TIERS)) t.post = 0; applyTier(settings.tier || guessTier(gl)); this.post = new Post(r); this.ui = new UI($('#ui'), this); await loadAll(k => { yuk.querySelector('i').style.width = Math.round(k * 88) + '%'; }); await document.fonts?.ready; this.W = new World(A.map); this.tmpl = new Campaign(this.W, null); yuk.querySelector('i').style.width = '94%'; await wait(30);
    this.map(); this.fit(); addEventListener('resize', () => this.fit()); this.toMenu(); this.M.update(.016, [], this.info, false); this.M.render(); yuk.querySelector('i').style.width = '100%'; await wait(60); yuk.classList.add('bitti');
    const un = () => { initAudio(); this.tune(); }; addEventListener('pointerdown', un, { once: true }); addEventListener('keydown', un, { once: true });
    document.addEventListener('visibilitychange', () => { const h = document.hidden; suspend(h); if (h) { if (this.state !== 'yuk') this.C?.save(); if (this.B && !this.paused && !this.B.over) this.pauseBattle(); } last = performance.now(); });
    addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (e.code === 'Escape' && this.ui.pens.length) { const p = this.ui.pens[this.ui.pens.length - 1]; if (p.o.x !== false) p.close(); } else if (this.state === 'harita' && !this.ui.busy && e.code === 'Space') { e.preventDefault(); this.speed(this.run ? 0 : this.spd); } });
    requestAnimationFrame(loop);
  },
  // ---------------------------------------------------------------- harita kurulumu
  map() {
    this.M?.dispose(); this.M = new CampaignMap(this.r, this.post, this.W, P, this.tmpl.V, $('#lab')); this.info = i => { const G = this.C?.G; if (!G) return { bg: FACTIONS[P[i].f0].bg, sg: false }; const p = G.pl[i]; return { bg: G.fac[p.o].bg, sg: !!p.sg }; };
    this.M.attach(cv, { tap: (x, y, t) => this.tap(x, y, t), pan: () => { this.follow = false; } }); this.ver = -1; this.colors();
  },
  colors() { const G = this.C?.G; this.M.owners(G ? G.pl.map(p => p.o) : P.map(p => p.f0), (G ? G.fac : FACTIONS).map(f => f.bg)); this.ver = this.C?.ver ?? -1; this.M.burn = G ? this.C.V.map((v, i) => i).filter(i => G.vil[i].raid > G.t).map(i => [this.C.V[i].x, this.C.V[i].y]).concat(G.pl.map((p, i) => p.sg ? [P[i].x + .06, P[i].y - .05] : null).filter(Boolean)) : []; },
  fit() {
    const w = innerWidth, h = innerHeight, d = this.dpr = Math.min(devicePixelRatio || 1, Q.pr) * this.scale; this.r.setPixelRatio(d); this.r.setSize(w, h, false); const W = Math.floor(w * d), H = Math.floor(h * d); this.post.size(W, H); this.M?.resize(w, h); this.B?.resize(w, h);
  },
  tune() { music(this.state === 'menu' ? 'menu' : this.state === 'harita' ? 'harita' : this.B?.mode === 'gezinti' ? 'harita' : 'savas'); },
  // ---------------------------------------------------------------- sefer
  toMenu() { this.state = 'menu'; this.run = false; this.C = null; this.prev = null; if (!this.M) this.map(); this.colors(); this.M.show(true); this.M.lab.style.display = 'none'; this.M.sel = null; this.M.route(0, 0, null); this.M.meR.visible = false; this.M.light(17.4, 0, true); this.M.focus(12.2, 6.5, 26, true); this.ui.menu(); this.tune(); },
  enter(C) { this.C = C; this.state = 'harita'; this.run = false; this.spd = 1; this.follow = true; this.colors(); this.M.show(true); this.M.light(C.hour(), C.winter(), true); this.M.focus(C.me.x, C.me.y, 17, true); this.ui.closeAll(); this.ui.hud(true); this.tune(); },
  create(o) { const C = Campaign.create(this.W, o); C.save(); this.enter(C); this.ui.say('Uçkale', `Babandan kalan tek kale burası. Duvarları sağlam, kasası hafif, komşuları aç. Yakındaki köylerden asker topla, yolları kesen eşkıyayı dağıt, gücün yetince gözüne bir kale kestir. Haritada bir yere dokun, sonra ${'“Buraya git”'}i seç.`, 'Atımı getirin'); },
  load() { const C = Campaign.load(this.W); if (C) this.enter(C); else this.ui.menu(); },
  center() { this.follow = true; this.M.focus(this.C.me.x, this.C.me.y, Math.min(this.M.wantD, 24)); },
  speed(v) { if (!v) this.run = false; else { this.spd = v; this.run = true; this.free = !this.C.me.path; } this.ui.tick(0, true); },
  preview(t) { if (!t) { this.prev = null; this.M.sel = null; this.route(); return; } const C = this.C, o = t.type === 'yer' ? P[t.id] : t.type === 'koy' ? C.V[t.id] : t; this.prev = { path: this.W.path(C.me.x, C.me.y, o.x, o.y) }; this.M.sel = { x: o.x, y: o.y, r: t.type === 'yer' ? 1.35 : t.type === 'koy' ? .8 : .45 }; this.route(); },
  route() { const m = this.C?.me; if (m) this.M.route(m.x, m.y, this.prev?.path || m.path); },
  go(t) { const ok = this.C.travel(t); this.prev = null; this.M.sel = null; if (!ok) { this.ui.toast('Oraya karadan geçit yok.', 'kotu'); return false; } this.follow = true; this.run = true; this.free = false; this.route(); return true; },
  tap(x, y, type) {
    if (this.state !== 'harita' || this.ui.busy) return; const t = this.M.pick(x, y, this.view || [], type === 'mouse' ? 20 : 34); if (!t) return; const s = this.ui.sel; snd.ui(); if (s && s.type === t.type && (t.type === 'arazi' ? Math.hypot(s.x - t.x, s.y - t.y) < .12 : s.id === t.id)) { if (this.ui.at(t)) this.ui.card('gir'); else if (this.prev?.path || t.type === 'kol') this.ui.card('git'); return; } if (t.type === 'kol') { this.prev = null; this.M.sel = null; } this.ui.select(t);
  },
  stepMap(dt) {
    const C = this.C, M = this.M, ui = this.ui; if (C && this.state === 'harita') {
      if (!ui.busy) { const i = C.out.findIndex(o => o.k !== 'not'); for (let k = C.out.length - 1; k >= 0; k--) if (C.out[k].k === 'not') { const o = C.out.splice(k, 1)[0]; this.pend = this.pend || []; this.pend.unshift(o); } if (this.pend) { for (const o of this.pend.slice(-4)) ui.toast(o.s, o.c); this.pend = null; } if (i >= 0) { const o = C.out.shift(); ui.select(null); this.preview(null); this.colorsIf(); ui.handle(o); } else if (this.run) { const mv = C.moving; C.step(Math.min(.25, dt * 1.32 * this.spd)); if (mv && !C.moving && !this.free) this.run = false; if (C.G.t % 1 < .2) this.route(); } }
      this.colorsIf(); this.view = C.view(); if (this.follow && C.moving && this.run) M.focus(C.me.x, C.me.y); M.light(C.hour(), C.winter()); if (this.ui.sel?.type === 'kol') { const p = C.par(this.ui.sel.id); M.sel = p ? { x: p.x, y: p.y, r: .6 } : null; } ui.tick(dt); this.rt = (this.rt || 0) - dt; if (this.rt < 0) { this.rt = .25; this.route(); } ambience({ wind: .35, crowd: 0, rain: 0, rush: 0 });
    } else { M.tx += dt * .25; this.view = []; } M.update(dt, this.view, this.info, this.run && !ui.busy); M.render();
  },
  colorsIf() { if (this.C.ver !== this.ver) this.colors(); },
  // ---------------------------------------------------------------- savaş
  async battle(cfg, done) {
    this.C?.save(); this.ui.closeAll(); const from = this.state; this.state = 'yuk'; this.run = false; yuk.querySelector('p').textContent = pick(IPUCU); yuk.querySelector('i').style.width = '30%'; yuk.classList.remove('bitti'); this.ui.hud(false); this.ui.g?.remove(); this.ui.g = null; this.M.show(false); await wait(380);
    if (Q.tier === 'dusuk' || Q.tier === 'orta') { this.M.dispose(); this.M = null; }
    try { this.B = new Battle(this.r, this.post, cfg); } catch (e) { console.error(e); this.B = null; fail('Savaş alanı kurulamadı.', 'Ayarlardan daha düşük bir kalite seçip yeniden dene.'); return; }
    this.done = done; this.from = from; this.fin = false; this.hud = new Hud($('#ui'), this.B, { pause: () => this.pauseBattle(), resolve: () => this.resolveBattle() }); this.paused = false; yuk.querySelector('i').style.width = '70%'; await wait(30); this.fit(); this.B.update(.016); this.B.render(); yuk.querySelector('i').style.width = '100%'; await wait(120); this.state = 'savas'; last = performance.now(); perf.reset(); yuk.classList.add('bitti'); this.tune();
  },
  pauseBattle() { if (!this.B || this.paused || this.fin) return; this.paused = true; this.hud.show(false); suspend(true); this.ui.battlePause(this.B, () => this.resume()); },
  resume() { this.paused = false; suspend(false); this.hud.show(true); last = performance.now(); },
  resolveBattle() { if (this.fin) return; suspend(false); this.finish(this.B.over ? this.B.result() : this.B.resolve()); },
  endRide() { suspend(false); this.finish({ ...this.B.result(), pts: this.B.pts || 0 }); },
  async finish(res) {
    if (this.fin) return; this.fin = true; yuk.querySelector('i').style.width = '20%'; yuk.querySelector('p').textContent = pick(IPUCU); yuk.classList.remove('bitti'); await wait(420); this.state = 'yuk'; this.hud.dispose(); this.hud = null; this.B.dispose(); this.B = null; this.paused = false; if (!this.M) this.map(); this.fit(); yuk.querySelector('i').style.width = '90%'; await wait(20);
    if (this.from === 'harita') { this.state = 'harita'; const C = this.C; this.M.show(true); this.ui.hud(true); this.M.light(C.hour(), C.winter(), true); this.M.focus(C.me.x, C.me.y, 17, true); this.colors(); } else this.state = 'menu'; const d = this.done; this.done = null; d(res); if (this.C) { this.M.focus(this.C.me.x, this.C.me.y, 17, true); this.colors(); } this.tune(); last = performance.now(); perf.reset(); yuk.classList.add('bitti');
  },
  /** Android geri tuşu: true dönerse oyun karşıladı */
  geri() {
    const p = this.ui?.pens[this.ui.pens.length - 1]; if (this.state === 'yuk') return true;
    if (p) { if (p.o.x !== false) p.close(); else p.e.querySelector('[data-a=dev]')?.click(); return true; }
    if (this.state === 'savas') { this.pauseBattle(); return true; } if (this.state === 'harita') { if (this.ui.sel) this.ui.select(null); else this.ui.pause(); return true; } return false;
  },
  back() { this.route(); this.ui.tick(0, true); },
  tier(inBattle) { applyTier(settings.tier); if (inBattle) return; this.scale = 1; this.map(); this.fit(); const C = this.C; if (C) { this.M.light(C.hour(), C.winter(), true); this.M.focus(C.me.x, C.me.y, 17, true); this.M.show(true); } else this.toMenu(); },
  settingsChanged() { if (!settings.dyn && this.scale !== 1) { this.scale = 1; this.fit(); } if (this.hud) this.hud.el.classList.toggle('solak', settings.solak); perf.reset(); },
};

// ---------------------------------------------------------------- kare hızı ve uyarlanır çözünürlük
const perf = {
  s: 0, n: 0, hold: 0, back: 12, reset() { this.s = this.n = 0; this.hold = 2.5; },
  add(dt, cap) { this.fps = this.fps ? this.fps * .95 + .05 / Math.max(.001, dt) : 60; if (!settings.dyn) return; if (this.hold > 0) { this.hold -= dt; return; } this.s += Math.min(dt, .12); this.n++; if (this.s < 1.4) return; const ms = this.s / this.n * 1000, want = 1000 / Math.min(cap, 60); this.s = this.n = 0; if (ms > want * 1.22 && app.scale > .56) { app.scale = clamp(app.scale * clamp(Math.sqrt(want * 1.05 / ms), .82, .95), .55, 1); this.back = Math.min(90, this.back * 1.6); this.up = this.back; app.fit(); this.hold = .6; } else if (ms < want * 1.06 && app.scale < 1) { this.up = (this.up ?? 6) - 1.4; if (this.up <= 0) { app.scale = Math.min(1, app.scale + .06); this.up = 6; app.fit(); this.hold = .6; } } },
};
window.perf = perf; let last = performance.now(), acc = 0;
function loop(now) {
  requestAnimationFrame(loop); if (document.hidden || app.state === 'yuk') { last = now; return; } const idle = app.state === 'menu' || app.state === 'harita' && !app.run && !app.M.drag && Math.abs(app.M.vx) + Math.abs(app.M.vz) < .02 && app.M.gox == null && Math.abs(app.M.wantD - app.M.D) < .05 || app.paused, cap = idle ? Math.min(30, settings.fps) : settings.fps;
  acc = now - last; if (acc < 1000 / cap - 2.5) return; last = now; const dt = clamp(acc / 1000, .001, .05); if (!idle) perf.add(acc / 1000, cap);
  try { if (app.state === 'savas') { const B = app.B; if (!B) return; if (!app.paused) { B.update(dt); app.hud?.update(dt); if (B.over && !app.fin && (app.endT = (app.endT || 0) + dt) > 4.6) { app.endT = 0; app.finish(B.result()); } } if (app.B && (!app.paused || !app.froze)) app.B.render(); app.froze = app.paused; } else app.stepMap(dt); } catch (e) { console.error(e); app.C?.save(); app.state = 'yuk'; fail('Beklenmedik bir hata oldu.', String(e.message || e)); }
}
function fail(t, s) { yuk.classList.remove('bitti'); yuk.innerHTML = '<h1></h1><p></p><button class="b">Yeniden aç</button>'; yuk.querySelector('h1').textContent = t; yuk.querySelector('p').textContent = s; yuk.querySelector('button').onclick = () => location.reload(); }

try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) throw new Error('WebGL2'); g.getExtension('WEBGL_lose_context')?.loseContext(); app.boot().catch(e => { console.error(e); fail('Oyun açılamadı.', String(e.message || e)); }); } catch { fail('Bu cihaz oyunu çalıştıramıyor.', 'Oyun için WebGL 2 destekleyen bir telefon ya da tarayıcı gerekiyor.'); }
