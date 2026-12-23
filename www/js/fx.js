// Toz, kan, kıvılcım, duman, ateş; oklar, mancınık taşları, yağış.
import * as THREE from 'three';
import { LY } from './assets.js';
import { Q, clamp, lerp, rnd, settings, TAU } from './core.js';
import { FOGU, fogU } from './env.js';
import { ROW_FLOATS } from './rig.js';
import { Geo, archMaterial } from './terrain.js';

const G = 9.81;
// ---------------------------------------------------------------- parçacık dokusu: 2x2 atlas (duman, kan, kıvılcım, alev)
function atlas() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S * 2; const g = c.getContext('2d');
  const soft = (x, y, r, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  for (let i = 0; i < 46; i++) { const a = rnd(TAU), d = Math.sqrt(Math.random()) * 34; soft(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rnd(12, 28), rnd(.06, .20)); }
  g.fillStyle = '#fff'; for (let i = 0; i < 26; i++) { const a = rnd(TAU), d = Math.pow(Math.random(), 1.6) * 50, r = lerp(13, 2, d / 50); g.beginPath(); g.ellipse(S + 64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r * 1.5, r * .8, a, 0, TAU); g.fill(); }
  { const q = g.createLinearGradient(S * .5, S, S * .5, S * 2); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.5, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(58, S + 6, 12, S - 12); }
  for (let i = 0; i < 24; i++) { const a = rnd(TAU), d = Math.random() * 22; soft(S + 64 + Math.cos(a) * d * .8, S + 72 + Math.sin(a) * d - (i % 6) * 6, rnd(10, 26), rnd(.10, .30)); }
  const t = new THREE.CanvasTexture(c); return t;
}
const CELL = { duman: 0, kan: 1, kiv: 2, alev: 3 };

class Pool { // eklenebilir (add) ya da saydam karışım
  constructor(scene, tex, n, add) {
    this.n = n; this.i = 0; this.live = 0; this.p = []; for (let i = 0; i < n; i++) this.p.push({ l: 0 });
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (s, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(s, a); return a; };
    this.a = mk('aA', 4); this.b = mk('aB', 4); this.c = mk('aC', 4); g.instanceCount = 0;
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { t: { value: tex }, uL: { value: new THREE.Color(1, 1, 1) }, uF: { value: .001 }, uFc: { value: new THREE.Color() } },
      vertexShader: `attribute vec4 aA,aB,aC; varying vec2 v; varying vec4 vc; varying float vd; void main(){ vec4 p=viewMatrix*vec4(aA.xyz,1.); vec2 q=position.xy; q.y*=aB.z; float c=cos(aB.x),s=sin(aB.x); q=mat2(c,-s,s,c)*q;
        p.xy+=q*aA.w; v=(position.xy+.5)*.49+.005+vec2(mod(aB.y,2.),1.-floor(aB.y*.5+.01))*.5; vc=aC; vd=length(p.xyz); gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform sampler2D t; uniform vec3 uL,uFc; uniform float uF; varying vec2 v; varying vec4 vc; varying float vd; void main(){ float a=texture2D(t,v).a*vc.a*smoothstep(.3,1.6,vd); if(a<.004) discard; vec3 c=vc.rgb${add ? '' : '*uL'}; float f=1.-exp(-pow(uF*vd,1.35)); ${add ? 'a*=1.-f;' : 'c=mix(c,uFc,f);'} gl_FragColor=vec4(c,a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 12 : 10; scene.add(this.mesh); this.scene = scene;
  }
  add(o) { const p = this.p[this.i]; this.i = (this.i + 1) % this.n; Object.assign(p, { vx: 0, vy: 0, vz: 0, s0: 1, s1: 1, g: 0, drag: 1, rot: rnd(TAU), vr: 0, asp: 1, r: 1, gr: 1, b: 1, a: 1, cell: 0, fin: .1, gy: null }, o); p.L = p.l; }
  update(dt) {
    let n = 0; const A = this.a.array, B = this.b.array, C = this.c.array;
    for (const p of this.p) {
      if (p.l <= 0) continue; p.l -= dt; if (p.l <= 0) continue; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k - p.g * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.gy !== null && p.y < p.gy) { p.l = 0; p.land?.(p); continue; } const t = 1 - p.l / p.L, o = n * 4; A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = lerp(p.s0, p.s1, Math.sqrt(t)); B[o] = p.rot; B[o + 1] = p.cell; B[o + 2] = p.asp; B[o + 3] = 0; C[o] = p.r; C[o + 1] = p.gr; C[o + 2] = p.b; C[o + 3] = p.a * Math.min(1, t / p.fin) * (1 - t) * (1.6 - .6 * t); n++;
    }
    this.g.instanceCount = n; this.mesh.visible = n > 0; if (n) for (const a of [this.a, this.b, this.c]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  dispose() { this.scene.remove(this.mesh); this.g.dispose(); this.m.dispose(); }
}

function arrowGeo() { // +y ucu ileri, uzunluk .82
  const g = new Geo(), W = [.72, .55, .38]; g.lathe(0, -.41, 0, [[.0055, 0], [.0055, .76]], 5, LY.ahsap, { col: W, s: .3, ao0: 1 }); g.lathe(0, .33, 0, [[.007, 0], [.016, .02], [0, .085]], 4, LY.ahsap, { col: [.42, .42, .44], s: .3, ao0: 1 });
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, c = Math.cos(a) * .034, s = Math.sin(a) * .034; g.quad([0, -.39, 0], [c, -.40, s], [c, -.29, s], [0, -.25, 0], [[0, 0], [.1, 0], [.1, .1], [0, .1]], LY.siva, [1.1, 1.05, 1]); g.quad([c, -.40, s], [0, -.39, 0], [0, -.25, 0], [c, -.29, s], [[0, 0], [.1, 0], [.1, .1], [0, .1]], LY.siva, [1.1, 1.05, 1]); }
  return g.build();
}
const MX = new THREE.Matrix4(), VA = new THREE.Vector3(), VB = new THREE.Vector3(), QA = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), INV = new THREE.Matrix4();

export class FX {
  constructor(scene, env, gfx) {
    this.scene = scene; this.env = env; this.gfx = gfx; const t = this.tex = atlas(), k = Q.tier === 'dusuk' ? .5 : 1;
    this.al = new Pool(scene, t, Math.round(520 * k), false); this.ad = new Pool(scene, t, Math.round(260 * k), true);
    // oklar
    const n = this.arN = Q.tier === 'dusuk' ? 160 : 360; this.arG = arrowGeo(); this.arM = new THREE.InstancedMesh(this.arG, archMaterial(), n); this.arM.frustumCulled = false; this.arM.castShadow = Q.tier !== 'dusuk'; this.arM.count = n; scene.add(this.arM);
    this.ar = []; for (let i = 0; i < n; i++) { this.ar.push({ st: 0 }); this.arM.setMatrixAt(i, MX.makeScale(0, 0, 0)); } this.ari = 0;
    // taşlar ve moloz
    const rg = new THREE.IcosahedronGeometry(1, 1), nn = rg.attributes.position.count, u = new Float32Array(nn * 3), c = new Float32Array(nn * 4).fill(1); for (let i = 0; i < nn; i++) { const x = rg.attributes.position.getX(i), y = rg.attributes.position.getY(i), z = rg.attributes.position.getZ(i), f = 1 + .18 * Math.sin(x * 5 + y * 7) * Math.cos(z * 6); rg.attributes.position.setXYZ(i, x * f, y * f * .85, z * f); u[i * 3] = x; u[i * 3 + 1] = y + z * .5; u[i * 3 + 2] = LY.kaya; }
    rg.setAttribute('aU', new THREE.BufferAttribute(u, 3)); rg.setAttribute('aC', new THREE.BufferAttribute(c, 4)); rg.computeVertexNormals(); this.rkG = rg; this.rkN = 90; this.rkM = new THREE.InstancedMesh(rg, archMaterial(), this.rkN); this.rkM.frustumCulled = false; this.rkM.castShadow = true; scene.add(this.rkM); this.rk = []; for (let i = 0; i < this.rkN; i++) { this.rk.push({ st: 0 }); this.rkM.setMatrixAt(i, MX.makeScale(0, 0, 0)); } this.rki = 0;
    // yerdeki kan izleri
    this.dN = 70; const dg = new THREE.PlaneGeometry(1, 1); dg.rotateX(-Math.PI / 2); const uv = dg.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, .5 + uv.getX(i) * .49, .5 + uv.getY(i) * .49);
    this.dcG = dg; this.dcM = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ alphaMap: null, map: t, color: 0x3a0503, transparent: true, depthWrite: false, roughness: .35, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, opacity: .85 }), this.dN); this.dcM.frustumCulled = false; this.dcM.receiveShadow = true; this.dcM.renderOrder = 2; for (let i = 0; i < this.dN; i++) this.dcM.setMatrixAt(i, MX.makeScale(0, 0, 0)); scene.add(this.dcM); this.dci = 0;
    this.fires = []; this.lights = [];
  }
  setLight() { // parçacık aydınlatması
    const u = this.env.u, s = u.uSunC.value, h = u.uHor.value, L = this.al.m.uniforms; L.uL.value.setRGB(h.r * .75 + s.r * .30, h.g * .75 + s.g * .30, h.b * .75 + s.b * .30); for (const p of [this.al, this.ad]) { p.m.uniforms.uF.value = this.env.fogD; p.m.uniforms.uFc.value.copy(this.scene.fog.color); }
  }
  dust(x, y, z, k = 1, vx = 0, vz = 0) { const w = this.env.weather; if (w === 'yagmur') return; const sn = this.snow || 0; this.al.add({ l: rnd(.9, 1.9), x, y: y + .1, z, vx: vx * .3 + rnd(-.5, .5), vy: rnd(.3, 1) * k, vz: vz * .3 + rnd(-.5, .5), s0: .35 * k, s1: rnd(1.8, 3.2) * k, drag: 1.3, vr: rnd(-.5, .5), r: lerp(.50, .92, sn), gr: lerp(.41, .94, sn), b: lerp(.30, 1, sn), a: .34 * Math.min(1.2, k), cell: 0 }); }
  smoke(x, y, z, s = 1, dark = .25) { this.al.add({ l: rnd(3, 6), x: x + rnd(-.4, .4), y, z: z + rnd(-.4, .4), vx: FOGU.uWind.value.x * 1.2, vy: rnd(1.4, 2.4), vz: FOGU.uWind.value.y * 1.2, s0: .8 * s, s1: rnd(4, 7) * s, drag: .15, vr: rnd(-.3, .3), r: dark, gr: dark, b: dark * 1.03, a: .42, cell: 0, fin: .2 }); }
  blood(x, y, z, dx, dy, dz, n = 7) {
    if (!settings.kan) { for (let i = 0; i < 3; i++) this.dust(x, y, z, .3); return; } const gy = this.gh ? this.gh(x, z) : 0;
    for (let i = 0; i < n; i++) this.al.add({ l: rnd(.35, .8), x, y, z, vx: dx * rnd(.5, 4) + rnd(-1.2, 1.2), vy: dy * 2 + rnd(.2, 2.6), vz: dz * rnd(.5, 4) + rnd(-1.2, 1.2), s0: rnd(.04, .11), s1: rnd(.10, .26), g: 9.8, drag: .6, r: .30, gr: .012, b: .008, a: 1.4, cell: 1, fin: .02, gy: gy + .02, land: Math.random() < .3 ? p => this.decal(p.x, p.z, rnd(.18, .5)) : null });
    this.al.add({ l: .32, x, y, z, vx: dx * 1.4, vy: .4, vz: dz * 1.4, s0: .12, s1: .75, drag: 2, r: .26, gr: .015, b: .01, a: .55, cell: 0, fin: .05 });
  }
  decal(x, z, s) { if (!settings.kan || !this.gh) return; const n = this.gn(x, z), y = this.gh(x, z); QA.setFromUnitVectors(UP, VB.set(n[0], n[1], n[2])); const q2 = new THREE.Quaternion().setFromAxisAngle(UP, rnd(TAU)); QA.multiply(q2); this.dcM.setMatrixAt(this.dci, MX.compose(VA.set(x, y + .025, z), QA, VB.set(s, 1, s * rnd(.7, 1.3)))); this.dci = (this.dci + 1) % this.dN; this.dcM.instanceMatrix.needsUpdate = true; }
  spark(x, y, z, n = 8, dx = 0, dz = 0) { for (let i = 0; i < n; i++) { const vx = dx * 2 + rnd(-3, 3), vy = rnd(-.5, 3.4), vz = dz * 2 + rnd(-3, 3); this.ad.add({ l: rnd(.14, .42), x, y, z, vx, vy, vz, s0: rnd(.05, .13), s1: .02, g: 9, drag: 1.5, rot: Math.atan2(vx, vy + 2), asp: 3, r: 9, gr: 5.2, b: 1.7, a: 1, cell: 0, fin: .01 }); } this.ad.add({ l: .07, x, y, z, s0: .5, s1: .3, r: 5, gr: 3.6, b: 1.9, a: .8, cell: 0, fin: .01 }); }
  chips(x, y, z, n = 5, col = [.45, .33, .22]) { for (let i = 0; i < n; i++) this.al.add({ l: rnd(.3, .7), x, y, z, vx: rnd(-2.4, 2.4), vy: rnd(.5, 3.4), vz: rnd(-2.4, 2.4), s0: rnd(.04, .1), s1: .04, g: 10, drag: .4, r: col[0], gr: col[1], b: col[2], a: 1.6, cell: 1, vr: rnd(-9, 9), fin: .01 }); }
  fire(x, y, z, s = 1) { this.fires.push({ x, y, z, s, t: 0 }); if (this.lights.length < 3 && Q.tier !== 'dusuk') { const l = new THREE.PointLight(0xff7a28, 30 * s, 22 * s, 1.8); l.position.set(x, y + 1.6 * s, z); this.scene.add(l); this.lights.push(l); } }
  burst(x, y, z) { for (let i = 0; i < 26; i++) { const a = rnd(TAU), v = rnd(1, 7); this.al.add({ l: rnd(1.2, 3.4), x: x + rnd(-1.5, 1.5), y: y + rnd(-1, 1), z: z + rnd(-1.5, 1.5), vx: Math.cos(a) * v, vy: rnd(.5, 5), vz: Math.sin(a) * v, s0: 1, s1: rnd(4, 8), drag: 1.6, vr: rnd(-.6, .6), r: .55, gr: .50, b: .43, a: .5, cell: 0 }); } }
  // ---------------------------------------------------------------- ok
  /** hit(prev,cur,arrow) => null | {row,bone} | {ground} */
  arrow(x, y, z, vx, vy, vz, own, dmg, fire) { const i = this.ari; this.ari = (this.ari + 1) % this.arN; const a = this.ar[i]; Object.assign(a, { st: 1, x, y, z, vx, vy, vz, own, dmg, fire, t: 0, px: x, py: y, pz: z }); return a; }
  rock(x, y, z, vx, vy, vz, s, big, cb) { const i = this.rki; this.rki = (this.rki + 1) % this.rkN; Object.assign(this.rk[i], { st: 1, x, y, z, vx, vy, vz, s, big, cb, t: 0, rx: rnd(TAU), ry: rnd(TAU), wr: rnd(-6, 6), b: 0, life: big ? 30 : 14 }); return this.rk[i]; }
  rubble(x, y, z, n, dx, dz) { for (let i = 0; i < n; i++) this.rock(x + rnd(-3, 3), y + rnd(-3, 3), z + rnd(-1, 1), dx * rnd(1, 6) + rnd(-3, 3), rnd(1, 7), dz * rnd(1, 6) + rnd(-3, 3), rnd(.12, .45), false); }
  update(dt, cam, hit, gh) {
    this.al.update(dt); this.ad.update(dt);
    for (const f of this.fires) { f.t -= dt; if (f.t <= 0) { f.t = .055; const s = f.s; this.ad.add({ l: rnd(.4, .95), x: f.x + rnd(-.5, .5) * s, y: f.y, z: f.z + rnd(-.5, .5) * s, vx: .5, vy: rnd(1.4, 3.2) * s, vz: .2, s0: rnd(.8, 1.5) * s, s1: .3 * s, drag: .3, vr: rnd(-1, 1), r: 3.4, gr: 1.15, b: .22, a: .5, cell: 3 }); if (Math.random() < .3) this.smoke(f.x, f.y + 2 * s, f.z, s * .7, .10); if (Math.random() < .25) this.ad.add({ l: rnd(1, 2.4), x: f.x, y: f.y + 1, z: f.z, vx: rnd(-.6, 1.4), vy: rnd(1.5, 4), vz: rnd(-.6, 1), s0: .07, s1: .03, r: 6, gr: 2, b: .4, a: 1, cell: 0 }); } }
    for (const l of this.lights) l.intensity = 26 + Math.sin(FOGU.uTime.value * 17) * 4 + Math.sin(FOGU.uTime.value * 29) * 3;
    // oklar
    let ch = false; const D = this.gfx?.data;
    for (let i = 0; i < this.arN; i++) {
      const a = this.ar[i]; if (!a.st) continue; ch = true;
      if (a.st === 1) {
        a.t += dt; a.px = a.x; a.py = a.y; a.pz = a.z; const v = Math.hypot(a.vx, a.vy, a.vz), k = 1 - .0038 * v * dt; a.vx *= k; a.vy = a.vy * k - G * dt; a.vz *= k; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
        if (a.fire && Math.random() < .7) this.ad.add({ l: .35, x: a.x, y: a.y, z: a.z, vy: .5, s0: .35, s1: .1, r: 4, gr: 1.4, b: .3, a: .8, cell: 3 });
        const h = hit(a);
        if (h) {
          if (h.gone) { a.st = 0; this.arM.setMatrixAt(i, MX.makeScale(0, 0, 0)); continue; }
          this.mat(a, MX); if (h.row !== undefined && D) { a.st = 3; a.row = h.row; a.bone = h.bone; const o = h.row * ROW_FLOATS + h.bone * 12; INV.set(D[o], D[o + 1], D[o + 2], D[o + 3], D[o + 4], D[o + 5], D[o + 6], D[o + 7], D[o + 8], D[o + 9], D[o + 10], D[o + 11], 0, 0, 0, 1).invert(); a.L = INV.multiply(MX).clone(); } else { a.st = 2; a.life = 45; this.arM.setMatrixAt(i, MX); }
          continue;
        }
        if (a.t > 7) { a.st = 0; this.arM.setMatrixAt(i, MX.makeScale(0, 0, 0)); continue; } this.arM.setMatrixAt(i, this.mat(a, MX));
      } else if (a.st === 3) {
        const o = a.row * ROW_FLOATS + a.bone * 12; MX.set(D[o], D[o + 1], D[o + 2], D[o + 3], D[o + 4], D[o + 5], D[o + 6], D[o + 7], D[o + 8], D[o + 9], D[o + 10], D[o + 11], 0, 0, 0, 1).multiply(a.L); this.arM.setMatrixAt(i, MX);
      }
    }
    if (ch) this.arM.instanceMatrix.needsUpdate = true;
    // taşlar
    let rc = false; for (let i = 0; i < this.rkN; i++) {
      const r = this.rk[i]; if (!r.st) continue; rc = true; r.life -= dt; if (r.life < 0) { r.st = 0; this.rkM.setMatrixAt(i, MX.makeScale(0, 0, 0)); continue; }
      if (r.st === 1) { r.t += dt; r.vy -= G * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.rx += r.wr * dt; r.ry += r.wr * .6 * dt; if (r.big && Math.random() < .4) this.dust(r.x, r.y, r.z, .5);
        if (r.cb && r.cb(r)) { r.st = 0; this.rkM.setMatrixAt(i, MX.makeScale(0, 0, 0)); continue; }
        const g = gh(r.x, r.z) + r.s * .6; if (r.y < g) { r.y = g; if (r.b++ > 3 || Math.hypot(r.vx, r.vy, r.vz) < 1.5) r.st = 2; r.vy = Math.abs(r.vy) * .32; r.vx *= .6; r.vz *= .6; r.wr *= .6; } }
      QA.setFromEuler(new THREE.Euler(r.rx, r.ry, 0)); this.rkM.setMatrixAt(i, MX.compose(VA.set(r.x, r.y, r.z), QA, VB.set(r.s, r.s, r.s)));
    }
    if (rc) this.rkM.instanceMatrix.needsUpdate = true;
    if (this.rain) { this.rain.position.copy(cam.position); }
  }
  clearRow(row) { for (let i = 0; i < this.arN; i++) { const a = this.ar[i]; if (a.st === 3 && a.row === row) { a.st = 0; this.arM.setMatrixAt(i, MX.makeScale(0, 0, 0)); this.arM.instanceMatrix.needsUpdate = true; } } }
  mat(a, m) { VA.set(a.vx, a.vy, a.vz).normalize(); QA.setFromUnitVectors(UP, VA); return m.compose(VB.set(a.x, a.y, a.z), QA, ONE); }
  weather(w) {
    if (this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); this.rain.material.dispose(); this.rain = null; } if (w !== 'yagmur' && w !== 'kar') return; const sn = w === 'kar', n = Math.round((sn ? 2600 : 2200) * (Q.tier === 'dusuk' ? .4 : Q.tier === 'orta' ? .7 : 1));
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: FOGU.uTime, uL: this.al.m.uniforms.uL }, vertexShader: `attribute vec4 aS; uniform float uTime; varying float va; varying vec2 v; void main(){ vec3 B=vec3(34.,20.,34.); float sp=${sn ? '1.5+aS.w*1.2' : '17.+aS.w*6.'}; vec3 w=vec3(aS.x*B.x+uTime*${sn ? '.9' : '2.2'}+${sn ? 'sin(uTime*1.3+aS.w*30.)*.6' : '0.'},aS.y*B.y-uTime*sp,aS.z*B.z+uTime*.6); vec3 c=cameraPosition; vec3 p=mod(w-c,B)-B*.5+c; vec4 q=viewMatrix*vec4(p,1.); ${sn ? 'q.xy+=(position.xy-vec2(0.,.5))*(.025+aS.w*.035);' : 'vec4 q2=viewMatrix*vec4(p+vec3(-.10,.62,-.03),1.); vec4 qq=mix(q,q2,position.y); qq.x+=position.x*.011; q=qq;'} float d=length(q.xyz); va=smoothstep(.5,2.5,d)*(1.-smoothstep(10.,17.,d)); v=position.xy; gl_Position=projectionMatrix*q; }`, fragmentShader: `uniform vec3 uL; varying float va; varying vec2 v; void main(){ float a=va*${sn ? '(1.-smoothstep(.2,.5,length(v-vec2(0.,.5))))*.95' : '.26*(1.-abs(v.x)*2.)*v.y'}; gl_FragColor=vec4(uL*${sn ? '1.1' : '1.'},a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
    this.rain = new THREE.Mesh(g, m); this.rain.frustumCulled = false; this.rain.renderOrder = 14; this.scene.add(this.rain);
  }
  dispose() { this.al.dispose(); this.ad.dispose(); for (const m of [this.arM, this.rkM, this.dcM]) { this.scene.remove(m); m.dispose(); } this.arG.dispose(); this.rkG.dispose(); this.dcG.dispose(); this.dcM.material.dispose(); this.tex.dispose(); this.weather(''); for (const l of this.lights) this.scene.remove(l); }
}
void clamp; void fogU;
