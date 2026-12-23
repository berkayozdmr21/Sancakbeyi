// Sefer haritası: kabartma arazi, deniz, ormanlar, şehirler, sancaklı atlı kolları, sınırlar, etiketler ve dokunma.
import * as THREE from 'three';
import { tintOf } from './arma.js';
import { A, LY } from './assets.js';
import { hipRoof, tent, yurt } from './castle.js';
import { Q, TAU, clamp, damp, dampA, lerp, mulberry, smooth } from './core.js';
import { Env, FOGU, fogU, noiseTex } from './env.js';
import { UnitGfx } from './gfx.js';
import { horseFreq, Pose, poseHorse, poseHuman, rootMat, W_LANCE, W_NONE, W_SWORD } from './rig.js';
import { Geo, archMaterial } from './terrain.js';
import { MX, MY } from './world.js';

const SX = 200, SZ = 110, K = .00082, CH = 64, FIG = .42;
export const wx = x => (x - MX / 2) * 10, wz = y => (MY / 2 - y) * 10, mx = X => X / 10 + MX / 2, my = Z => MY / 2 - Z / 10;
const RIDER = { uc: ['bey', 'sipahi', 'at'], kuzey: ['bizans', 'bizans', 'at'], bozkir: ['mogol', 'mogol', 'at'], col: ['bey', 'azap', 'at'], haydut: ['haydut', 'haydut', 'at'], kervan: ['azap', 'azap', 'at'] };
const COAT = [[.42, .22, .12], [.17, .12, .10], [.70, .66, .60], [.55, .33, .18], [.62, .46, .30]];
const V = new THREE.Vector3(), M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), SC = new THREE.Vector3(), COL = new THREE.Color(), FR = new THREE.Frustum(), SPH = new THREE.Sphere();

// ---------------------------------------------------------------- yerleşim maketleri (metre; sonra küçültülür)
const PAL = { uc: { w: [1.05, .98, .86], h: [[1, .93, .8], [.98, .82, .66], [.93, .9, .86]], roof: [1.05, 1, 1], dome: [.42, .86, .84] }, kuzey: { w: [.86, .90, .96], h: [[.86, .84, .8], [.95, .92, .86], [.72, .62, .52]], roof: [.52, .66, .82], dome: null }, bozkir: { w: [.95, .82, .62], h: [[.96, .92, .84], [.9, .8, .66]], roof: [.9, .8, .7], dome: [.85, .72, .42] }, col: { w: [1.25, 1.02, .74], h: [[1, .82, .6], [.94, .76, .54], [1.05, .92, .74]], roof: null, dome: [.95, .95, .92] } };
function model(cul, type, seed) {
  const G = new Geo(), rn = mulberry(seed), P = PAL[cul], TX = 9, box = (x, y, z, w, h, d, r, ly, col, o = {}) => G.box(x, y, z, w, h, d, r, ly, { s: TX, col, ...o });
  const hs = (x, z, r, big = 1) => {
    if (cul === 'bozkir' && rn() < .7) { yurt(G, x, z, 0, (3.4 + rn() * 1.6) * big, P.h[0], r); return; } const w = (7.5 + rn() * 4) * big, d = (6 + rn() * 2.5) * big, h = (4.2 + rn() * 3.6) * big, c = P.h[Math.floor(rn() * P.h.length)]; box(x, -2, z, w, h + 2, d, r, LY.siva, c, { aoB: .4 });
    if (cul === 'col') box(x, h, z, w * 1.04, .7, d * 1.04, r, LY.siva, c.map(v => v * .86)); else hipRoof(G, x, h, z, w, d, (cul === 'kuzey' ? 5.4 : 2.9) * big, r, .8, LY.kiremit, P.roof, cul === 'kuzey' && rn() < .6);
    const q = Math.sin(r), k = Math.cos(r); box(x + q * d * .5, .1, z + k * d * .5, 1.5, 2.6, .3, r, LY.ahsap, [.35, .25, .18]);
  };
  const tw = (x, z, r, h, cone = true) => { G.lathe(x, -4, z, [[r * 1.12, 0], [r, 5], [r * .97, h + 1], [r * 1.18, h + 2.6], [r * 1.18, h + 4], [0, h + 4]], 9, LY.duvar, { s: TX, col: P.w }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; box(x + Math.sin(a) * r * 1.02, h, z + Math.cos(a) * r * 1.02, r * .62, 1.8, .9, a, LY.duvar, P.w); } if (cone && P.roof && cul !== 'bozkir') G.lathe(x, h + 1.6, z, [[r * 1.35, 0], [r * .62, cul === 'kuzey' ? 5.4 : 3], [0, cul === 'kuzey' ? 11 : 6.4]], 9, LY.kiremit, { s: 5, col: P.roof, ao0: .8 }); };
  if (type === 0) { const n = 7; for (let i = 0; i < n; i++) { const a = i / n * TAU + rn() * .6, d = 11 + rn() * 11; hs(Math.sin(a) * d, Math.cos(a) * d, rn() * TAU, 1.25); } for (let i = 0; i < 3; i++) { const a = rn() * TAU; G.lathe(Math.sin(a) * 27, -.2, Math.cos(a) * 27, [[2.6, 0], [2.2, 1.8], [.2, 4], [0, 4]], 8, LY.bozkir, { col: [1.4, 1.15, .7], s: 4 }); } if (P.dome && cul !== 'bozkir') { box(0, -1, 0, 7, 6, 7, .3, LY.duvar, P.w); G.lathe(0, 5, 0, [[3.4, 0], [3.2, 1.6], [2, 3.2], [0, 4]], 10, LY.siva, { col: P.dome, s: 6 }); } else if (cul === 'kuzey') { box(0, -1, 0, 6, 9, 9, .3, LY.duvar, P.w); hipRoof(G, 0, 8, 0, 6, 9, 5, .3, .6, LY.kiremit, P.roof, true); } return G; }
  const N = type === 2 ? 9 : 6, R = type === 2 ? 47 : 27, H = type === 2 ? 10 : 11.5;
  if (type === 1) G.lathe(0, -9, 0, [[R * 1.75, 0], [R * 1.42, 5.5], [R * 1.2, 9.2], [0, 9.4]], 14, LY.kaya, { s: 16, col: [.95, .92, .85] });
  for (let e = 0; e < N; e++) {
    const a = (e + .5) * TAU / N, ap = R * Math.cos(Math.PI / N), len = 2 * R * Math.sin(Math.PI / N), x = Math.sin(a) * ap, z = Math.cos(a) * ap; box(x, -4, z, len, H + 4, 3.4, a, LY.duvar, P.w, { aoB: .4 }); const n = Math.round(len / 4.6); for (let i = 0; i < n; i++) { const u = -len / 2 + len / n * (i + .5); box(x + Math.cos(a) * u + Math.sin(a) * 1.3, H, z - Math.sin(a) * u + Math.cos(a) * 1.3, len / n * .55, 1.9, 1, a, LY.duvar, P.w); }
    const v = e * TAU / N; if (type === 1 || e % (cul === 'bozkir' ? 2 : 1) === 0) tw(Math.sin(v) * R, Math.cos(v) * R, type === 2 ? 4.4 : 4.8, H + (type === 1 ? 4 : 2.6), cul !== 'col');
  }
  { const a = Math.PI / N, ap = R * Math.cos(a), s = Math.sin(a), c = Math.cos(a), x = s * ap, z = c * ap; box(x, -1, z, 11, H + 4, 7, a, LY.duvar, P.w); box(x + s * 3.3, 0, z + c * 3.3, 5, 7.4, .8, a, LY.ahsap, [.28, .2, .14]); }
  if (type === 2) {
    for (const [d, n, o] of [[36, 17, 0], [24.5, 11, .3], [14.5, 6, .1]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + o + (rn() - .5) * .12; hs(Math.sin(a) * d, Math.cos(a) * d, a + (rn() < .5 ? 0 : Math.PI / 2), 1.05); }
    if (cul === 'kuzey') { box(0, -1, 0, 11, 17, 20, .4, LY.duvar, P.w); hipRoof(G, 0, 16, 0, 11, 20, 9, .4 + Math.PI / 2 * 0, .8, LY.kiremit, P.roof, true); box(5, -1, 9.5, 7, 27, 7, .4, LY.duvar, P.w); G.lathe(5, 26, 9.5, [[5.4, 0], [2.4, 8], [0, 19]], 8, LY.kiremit, { s: 5, col: P.roof }); }
    else if (cul === 'bozkir') { for (let i = 0; i < 1; i++) { yurt(G, 0, 0, 0, 9, P.h[0], 0); G.lathe(0, 6, 0, [[8.6, 0], [4, 5.4], [0, 7]], 14, LY.siva, { col: P.dome, s: 6 }); } }
    else { box(0, -1, 0, 16, 11, 16, .4, LY.duvar, P.w); G.lathe(0, 10, 0, [[7.6, 0], [7.6, 2.4], [7.2, 5], [5.6, 7.9], [3, 9.8], [.3, 10.8], [.2, 13], [0, 13]], 16, LY.siva, { col: P.dome, s: 7 }); for (const s of [-1, 1]) G.lathe(s * 10.5, -1, 8 * s, [[1.9, 0], [1.6, 21], [2.4, 22], [2.4, 23.4], [1.3, 23.6], [1.2, 29], [0, 35]], 8, LY.duvar, { col: P.w, s: 6 }); }
  } else { box(0, 0, -3, 15, 19, 13, .2, LY.duvar, P.w); for (let i = 0; i < 4; i++) box(Math.sin(i * 1.571 + .2) * 6.6, 19, -3 + Math.cos(i * 1.571 + .2) * 5.8, 9, 2, 1, i * 1.571 + .2, LY.duvar, P.w); if (P.roof && cul !== 'bozkir') hipRoof(G, 0, 20.4, -3, 12, 10, cul === 'kuzey' ? 11 : 6, .2, 1, LY.kiremit, P.roof); else G.lathe(0, 19, -3, [[5.6, 0], [5, 3], [3, 5.4], [0, 6.4]], 12, LY.siva, { col: P.dome, s: 6 }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .9; hs(Math.sin(a) * 17, Math.cos(a) * 17, a, .9); } }
  return G;
}
function treeGeo(kind) {
  const p = [], c = [], n = [], ix = [], cone = (y0, y1, r, seg, a, b, tip = 0) => { const o = p.length / 3; for (let i = 0; i <= seg; i++) { const t = i / seg * TAU, s = Math.sin(t), k = Math.cos(t); p.push(s * r, y0, k * r, s * r * tip, y1, k * r * tip); n.push(s * .8, .45, k * .8, s * .5, .85, k * .5); c.push(...a.map(v => v * v * 1.15), ...b.map(v => v * v * 1.15)); } for (let i = 0; i < seg; i++) { const q = o + i * 2; ix.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } };
  if (kind === 0) { cone(0, .3, .05, 4, [.25, .17, .1], [.2, .14, .08], .8); cone(.18, .62, .30, 6, [.10, .15, .07], [.26, .36, .16], .25); cone(.42, .86, .22, 6, [.12, .18, .08], [.32, .42, .19], .2); cone(.66, 1.12, .15, 6, [.15, .22, .09], [.38, .48, .22], 0); }
  else { cone(0, .4, .055, 4, [.3, .21, .13], [.24, .17, .1], .8); const g = new THREE.IcosahedronGeometry(1, 1), q = g.attributes.position, o = p.length / 3, r = mulberry(kind * 7); for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), h = Math.sin(x * 5.1 + z * 3.7 + kind) * .13 + Math.sin(y * 6 + x * 4) * .09 + 1; p.push(x * .36 * h, .68 + y * .34 * h, z * .36 * h); n.push(x, y * .8 + .25, z); const t = clamp(y * .5 + .5 + (h - 1) * 1.4); c.push(lerp(.022, .15, t), lerp(.035, .215, t), lerp(.008, .038, t)); ix.push(o + i); } void r; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g;
}

/** Haritada göz uyumu: alacakaranlık kararmasın, gece gündüz gibi olmasın. [saat, pozlama çarpanı] */
const GOZ = [[0, .44], [3.5, .46], [4, .9], [4.5, 1.65], [5, 1.42], [5.5, 1.1], [6, 1], [18, 1], [18.5, 1.18], [19, 1.9], [19.5, 2.2], [20, 1.16], [20.5, .54], [21, .46], [24, .44]];
const goz = h => { let i = 1; while (i < GOZ.length - 1 && h > GOZ[i][0]) i++; const [a, x] = GOZ[i - 1], [b, y] = GOZ[i]; return lerp(x, y, clamp((h - a) / (b - a))); };
export class CampaignMap {
  /** W: World, places:[{ad,x,y,t,cul}], vil:[{ad,x,y,p,cul}] */
  constructor(renderer, post, W, places, vil, labels) {
    this.r = renderer; this.post = post; this.W = W; this.places = places; this.vil = vil; this.lab = labels; this.t = 0;
    const sc = this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(36, 1, 1, 420); this.env = new Env(renderer, sc); this.env.sun.shadow.bias = -.0009; this.env.sun.shadow.normalBias = .02;
    this.tx = 0; this.tz = 0; this.D = 26; this.wantD = 26; this.vx = 0; this.vz = 0; this.fol = null; this.hour = -9; this.bakeH = -9; this.uSnow = { value: 0 }; this.season = 0;
    this.heights(); this.terrain(); this.settle(); this.trees(); this.markers(); this.smoke();
    this.nP = { dusuk: 14, orta: 24, yuksek: 36, ultra: 48 }[Q.tier]; this.gfx = new UnitGfx(sc, this.nP * 4 + 8); this.figs = new Map(); this.freeRow = []; for (let i = this.nP * 4 + 7; i >= 0; i--) this.freeRow.push(i); this.el = new Map(); this.light(10, 0, true);
  }
  // ================================================================ arazi
  heights() {
    const W = this.W, n = W.W * W.H, h = this.hy = new Float32Array(n); for (let i = 0; i < n; i++) h[i] = Math.max(-.01, W.el[i] * K) * (1 + Math.min(1, Math.max(0, W.el[i] - 1200) / 2600) * .45);
    const flat = (x, y, r0, r1) => { const u = x / MX * W.W, v = (MY - y) / MY * W.H, R = r1 * W.W / SX, c = this.Y(wx(x), wz(y)); for (let j = Math.floor(v - R); j <= v + R; j++) for (let i = Math.floor(u - R); i <= u + R; i++) { if (i < 0 || j < 0 || i >= W.W || j >= W.H || W.wa[j * W.W + i] > 60) continue; const d = Math.hypot(i + .5 - u, j + .5 - v) * SX / W.W, k = 1 - smooth(r0, r1, d); h[j * W.W + i] = lerp(h[j * W.W + i], Math.max(c, .03), k); } };
    for (const p of this.places) flat(p.x, p.y, p.t === 2 ? 1.15 : .75, p.t === 2 ? 2.3 : 1.7); for (const v of this.vil) flat(v.x, v.y, .4, 1.1);
  }
  /** dünya koordinatında zemin yüksekliği */
  Y(X, Z) { const W = this.W.W, H = this.W.H, u = clamp((X / SX + .5) * W - .5, 0, W - 1.001), v = clamp((Z / SZ + .5) * H - .5, 0, H - 1.001), i = u | 0, j = v | 0, fx = u - i, fy = v - j, k = j * W + i, a = this.hy; return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + W] * (1 - fx) + a[k + W + 1] * fx) * fy; }
  terrain() {
    const W = this.W.W, H = this.W.H, sc = this.scene, h = this.hy, sx = SX / W, sz = SZ / H; const mat = this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    const wd = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { wd[i * 4] = this.W.wa[i]; wd[i * 4 + 1] = this.W.co[i]; wd[i * 4 + 2] = this.W.fo[i]; wd[i * 4 + 3] = 255; } const dt = (d, srgb) => { const t = new THREE.DataTexture(d, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    this.wt = dt(wd); this.terD = new Uint8Array(W * H * 4); this.terT = dt(this.terD, true); this.uTer = { value: 1 };
    const U = { uC: { value: A.map.color }, uNm: { value: A.map.normal }, uW: { value: this.wt }, uT: { value: this.terT }, uTa: this.uTer, uAl: { value: A.albedo }, uNo: { value: A.normal }, uN: { value: noiseTex() }, uSnow: this.uSnow };
    mat.onBeforeCompile = sh => {
      fogU(sh); Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP=position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2D uC,uNm,uW,uT,uN; uniform sampler2DArray uAl,uNo; uniform float uSnow,uTa,uTime; varying vec3 vP; float wat,sno; vec3 wn; float rgh;`)
        .replace('#include <normal_fragment_begin>', `float faceDirection=1.; vec3 normal=normalize((viewMatrix*vec4(wn,0.)).xyz); vec3 nonPerturbedNormal=normal;`)
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <color_fragment>', `
  vec2 uv=vec2(vP.x/200.+.5,.5-vP.z/110.), ud=vec2(uv.x,1.-uv.y); vec4 wm=texture2D(uW,ud); float a1=texture2D(uN,vP.xz*.06).g, a2=texture2D(uN,vP.xz*.35).b, a3=texture2D(uN,vP.xz*1.3).g; float px=clamp(length(vViewPosition)/60.,0.,1.);
  wat=smoothstep(.40,.56,wm.r+(a2-.5)*.22*(1.-px)); vec3 mc=texture2D(uC,uv).rgb; vec3 nm=texture2D(uNm,uv).xyz*2.-1.; wn=normalize(vec3(nm.x,nm.z,-nm.y)); float st=1.-wn.y;
  vec3 land=mc*1.42; float lm=dot(land,vec3(.3,.6,.1)); land=mix(vec3(lm),land,1.18);
  float rk=smoothstep(.16,.42,st); float ly=rk>.5?3.:(land.g>land.r*1.02?0.:1.); float dl=0.; { float av=ly>2.5?.20:ly>.5?.19:.10; dl=dot(texture(uAl,vec3(vP.xz*.83,ly)).rgb,vec3(.333))/av*.5+dot(texture(uAl,vec3(vP.zx*2.3+.3,ly)).rgb,vec3(.333))/av*.5; } land*=mix(1.,clamp(1.+(dl-1.)*1.05,.45,1.6),1.-.55*px); land*=.74+.34*a1+.20*a2;
  vec3 dn=texture(uNo,vec3(vP.xz*.83,ly)).xyz*2.-1.; wn=normalize(wn+vec3(dn.x,0.,-dn.y)*.46*(1.-px*.7));
  float snl=mix(2.15,.05,clamp(uSnow*1.1*(.45+wm.g*.9),0.,1.))-wm.g*1.1; sno=smoothstep(snl-.12,snl+.32,vP.y+(a1-.5)*.7+(a2-.5)*.3)*(1.-smoothstep(.34,.62,st)*.75); land=mix(land,vec3(.80,.84,.90),sno);
  vec4 tc=texture2D(uT,ud); land=mix(land,tc.rgb*(.55+.6*lm*3.),tc.a*uTa);
  float sh1=smoothstep(.12,.40,wm.r), wv=sin((wm.r*26.-uTime*1.1)+a1*9.)*.5+.5; vec3 sand=vec3(.50,.41,.27); land=mix(land,sand,sh1*(1.-rk)*.75);
  vec3 sea=mc*vec3(.62,.80,.86); sea+=vec3(.55,.62,.60)*(1.-smoothstep(.56,.99,wm.r))*(.18+.55*pow(wv,5.)*a2*1.6)*(1.-px*.5);
  if(wat>.01){ vec2 q=vP.xz*.55; vec2 w1=texture2D(uN,q*.5+uTime*vec2(.006,.004)).gb-.5, w2=texture2D(uN,q*1.7-uTime*vec2(.009,-.005)).gb-.5; wn=normalize(mix(wn,vec3((w1.x+w2.x)*.30,1.,(w1.y+w2.y)*.30),wat)); }
  diffuseColor.rgb=mix(land,sea,wat); rgh=mix(mix(.95,.72,sno),.20+.25*px,wat);
  diffuseColor.rgb*=1.-.34*smoothstep(.50,.74,texture2D(uN,vP.xz*.0065+uTime*.0011).r)*(1.-wat*.6);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rgh;')
        .replace('#include <fog_fragment>', '#include <fog_fragment>\n float ed=min(min(vP.x+100.,100.-vP.x),min(vP.z+55.,55.-vP.z))+(a1-.5)*9.; gl_FragColor.rgb=mix(fogColor,gl_FragColor.rgb,smoothstep(1.2,9.,ed));');
    };
    // parçalar
    this.chunks = []; const ex = [0, 1, 2].map(l => this.index(1 << l));
    for (let cj = 0; cj * CH < H - 1; cj++) for (let ci = 0; ci * CH < W - 1; ci++) {
      const P = new Float32Array((CH + 1) ** 2 * 3 + (CH + 1) * 4 * 3), N = new Int8Array(P.length / 3 * 4); let k = 0, lo = 9, hi = -9; const at = (i, j) => h[Math.min(H - 1, j) * W + Math.min(W - 1, i)];
      const v = (i, j, dy) => { i = Math.min(W - 1, i); j = Math.min(H - 1, j); const y = at(i, j), o = k * 3; P[o] = (i + .5) * sx - SX / 2; P[o + 1] = y - dy; P[o + 2] = (j + .5) * sz - SZ / 2; const dx = (at(i + 1, j) - at(Math.max(0, i - 1), j)) / (2 * sx), dz = (at(i, j + 1) - at(i, Math.max(0, j - 1))) / (2 * sz), l = 127 / Math.hypot(dx, 1, dz); N[k * 4] = -dx * l; N[k * 4 + 1] = l; N[k * 4 + 2] = -dz * l; lo = Math.min(lo, y); hi = Math.max(hi, y); k++; };
      for (let j = 0; j <= CH; j++) for (let i = 0; i <= CH; i++) v(ci * CH + i, cj * CH + j, 0); for (let i = 0; i <= CH; i++) v(ci * CH + i, cj * CH, .5); for (let i = 0; i <= CH; i++) v(ci * CH + i, cj * CH + CH, .5); for (let j = 0; j <= CH; j++) v(ci * CH, cj * CH + j, .5); for (let j = 0; j <= CH; j++) v(ci * CH + CH, cj * CH + j, .5);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setIndex(ex[0]); const x = (ci + .5) * CH * sx - SX / 2, z = (cj + .5) * CH * sz - SZ / 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, (lo + hi) / 2, z), Math.hypot(CH * sx, CH * sz) / 2 + hi - lo);
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; sc.add(m); this.chunks.push({ m, x, z, l: 0, ex });
    }
    this.voidM = new THREE.MeshBasicMaterial({ color: 0x888888, fog: false, toneMapped: true }); const vo = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), this.voidM); vo.position.y = -.6; sc.add(vo);
    // her karenin en yakın yerleşimi
    const own = this.near = new Uint8Array(W * H), n = this.places.map(p => [p.x / MX * W, (MY - p.y) / MY * H, p.t === 2 ? .86 : 1.05]); const jit = mulberry(5), nz = new Float32Array(64 * 64).map(() => jit() - .5), ns = (x, y) => { const i = x | 0, j = y | 0, a = x - i, b = y - j, g = (p, q) => nz[(q & 63) * 64 + (p & 63)]; return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; };
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const e = v => v * v * (3 - 2 * v), sm = v => Math.floor(v) + e(v - Math.floor(v)), x = i + ns(sm(i / 15), sm(j / 15)) * 17, y = j + ns(sm(i / 15 + 30), sm(j / 15 + 7)) * 17; let b = 0, bd = 1e9; for (let q = 0; q < n.length; q++) { const a = n[q], d = ((a[0] - x) ** 2 + (a[1] - y) ** 2) * a[2]; if (d < bd) { bd = d; b = q; } } own[j * W + i] = b; }
  }
  index(s) {
    const a = [], n = CH + 1, q = (i, j) => j * n + i; for (let j = 0; j < CH; j += s) for (let i = 0; i < CH; i += s) a.push(q(i, j), q(i, j + s), q(i + s, j), q(i + s, j), q(i, j + s), q(i + s, j + s)); const b = n * n;
    for (let i = 0; i < CH; i += s) { a.push(q(i, 0), q(i + s, 0), b + i, b + i, q(i + s, 0), b + i + s); a.push(q(i, CH), b + n + i, q(i + s, CH), q(i + s, CH), b + n + i, b + n + i + s); a.push(q(0, i), b + 2 * n + i, q(0, i + s), q(0, i + s), b + 2 * n + i, b + 2 * n + i + s); a.push(q(CH, i), q(CH, i + s), b + 3 * n + i, b + 3 * n + i, q(CH, i + s), b + 3 * n + i + s); }
    return new THREE.BufferAttribute(new Uint16Array(a), 1);
  }
  /** own[i] = i. yerleşimin beyliği; col[f] = '#rrggbb' */
  owners(own, col) {
    const W = this.W.W, H = this.W.H, n = W * H, d = this.terD, near = this.near, wa = this.W.wa, o = new Int8Array(n), ds = new Uint8Array(n).fill(255); for (let i = 0; i < n; i++) o[i] = wa[i] > 120 ? -1 : own[near[i]];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (o[k] < 0) continue; for (const e of [k - 1, k + 1, k - W, k + W]) if (o[e] >= 0 && o[e] !== o[k]) { ds[k] = 0; break; } }
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; ds[k] = Math.min(ds[k], ds[k - 1] + 2, ds[k - W] + 2, ds[k - W - 1] + 3, ds[k - W + 1] + 3); } for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; ds[k] = Math.min(ds[k], ds[k + 1] + 2, ds[k + W] + 2, ds[k + W + 1] + 3, ds[k + W - 1] + 3); }
    const rgb = col.map(c => tintOf(c).map(v => v * 255)); for (let i = 0; i < n; i++) { const c = rgb[own[near[i]]] || [90, 90, 90], q = ds[i] / 2; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = o[i] < 0 ? 0 : q < 1 ? 205 : q < 2 ? 120 : 12 + 62 * Math.max(0, 1 - (q - 2) / 6); } this.terT.needsUpdate = true; this.own = own; this.colr = col; this.flagCol();
  }
  // ================================================================ şehirler
  settle() {
    this.sets = []; const S = .0225, SY = .036, g = {}; const add = (cul, type, x, y, i, seed) => { const k = cul + type; (g[k] = g[k] || { cul, type, l: [] }).l.push([x, y, i, seed]); }; this.places.forEach((p, i) => add(p.cul, p.t, p.x, p.y, i, i)); this.vil.forEach((v, i) => add(v.cul, 0, v.x, v.y, i, i + 60));
    for (const k in g) { const e = g[k], G = model(e.cul, e.type, 11 + e.type * 7).build(); G.scale(S, SY, S); G.computeVertexNormals === undefined; const m = new THREE.InstancedMesh(G, archMaterial(), e.l.length); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; e.l.forEach((q, i) => { const X = wx(q[0]), Z = wz(q[1]), s = e.type === 0 ? 1.1 : 1; QT.setFromAxisAngle(UP, e.type === 0 ? q[3] * 1.7 : (q[3] * .37 % .8) - .4 - Math.PI / (e.type === 2 ? 9 : 6)); M4.compose(V.set(X, this.Y(X, Z) + (e.type === 1 ? .16 : 0), Z), QT, SC.set(s, s, s)); m.setMatrixAt(i, M4); }); this.scene.add(m); this.sets.push(m); }
    // sancaklar
    const f = new THREE.PlaneGeometry(.62, .36, 6, 1); f.translate(.33, 0, 0); this.uF = { value: 0 }; const fm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8 }); fm.onBeforeCompile = sh => { sh.uniforms.uF = FOGU.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uF;').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z+=sin(position.x*9.-uF*5.+float(gl_InstanceID))*.06*position.x*2.; transformed.y+=sin(position.x*6.-uF*4.)*.02;'); };
    this.fl = new THREE.InstancedMesh(f, fm, this.places.length); this.fl.frustumCulled = false; const pg = new THREE.CylinderGeometry(.012, .016, 1, 5); const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0x4a3320, roughness: .9 }), this.places.length); pm.frustumCulled = false; this.pole = pm;
    this.places.forEach((p, i) => { const X = wx(p.x), Z = wz(p.y), y = this.Y(X, Z) + (p.t === 2 ? 1.42 : 1.62); QT.identity(); M4.compose(V.set(X, y, Z), QT, SC.set(1, 1, 1)); pm.setMatrixAt(i, M4); M4.compose(V.set(X, y + .32, Z), QT.setFromAxisAngle(UP, -.35), SC.set(1, 1, 1)); this.fl.setMatrixAt(i, M4); }); this.scene.add(this.fl, pm);
  }
  flagCol() { this.places.forEach((p, i) => this.fl.setColorAt(i, COL.set(this.colr[this.own[i]] || '#777'))); this.fl.instanceColor.needsUpdate = true; }
  trees() {
    const r = mulberry(77), W = this.W, max = Math.round(24000 * Q.trees), L = this.tl = [], st = .52 / Math.sqrt(Q.trees); this.bin = new Map();
    for (let Z = -SZ / 2 + 2; Z < SZ / 2 - 2; Z += st) for (let X = -SX / 2 + 2; X < SX / 2 - 2; X += st) { const x = X + r() * st, z = Z + r() * st, a = mx(x), b = my(z), f = W.s(W.fo, a, b) / 255, d = W.desert(a, b), q = r(); if (q > f * 1.7 - .05 + (1 - d) * (.010 + .055 * smooth(.45, .9, W.s(W.mo, a, b) / 212)) || W.s(W.wa, a, b) > 20) continue; if (this.places.some(p => (wx(p.x) - x) ** 2 + (wz(p.y) - z) ** 2 < (p.t === 2 ? 2.1 : 1.6)) || this.vil.some(p => (wx(p.x) - x) ** 2 + (wz(p.y) - z) ** 2 < .75)) continue; const co = W.s(W.co, a, b) / 255, y = this.Y(x, z); L.push({ x, y: y - .03, z, k: r() < co * .8 + smooth(.5, 1.5, y) * .7 + .12 ? 0 : 1, s: .42 + r() * .30, a: r() * 6, t: .8 + r() * .45, d }); }
    while (L.length > max) L.splice(Math.floor(r() * L.length), 1); L.forEach(t => { const k = Math.floor((t.x + 100) / 8) * 100 + Math.floor((t.z + 55) / 8); let b = this.bin.get(k); if (!b) this.bin.set(k, b = []); b.push(t); });
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }); mat.onBeforeCompile = fogU; this.tcap = Math.round(7500 * Q.trees); this.tm = [0, 1].map(k => { const m = new THREE.InstancedMesh(treeGeo(k), mat, this.tcap); m.count = 0; m.frustumCulled = false; m.castShadow = Q.tier !== 'dusuk'; m.receiveShadow = false; m.setColorAt(0, COL); this.scene.add(m); return m; }); this.tk = '';
  }
  fillTrees() {
    const R = clamp(this.D * 1.15 + 6, 12, 74), q = Math.max(3, R * .16), k = Math.round(this.tx / q) + ',' + Math.round(this.tz / q) + ',' + Math.round(R / 4) + ',' + Math.round(this.uSnow.value * 5); if (k === this.tk) return; this.tk = k; const cx = this.tx, cz = this.tz - this.D * .18, n = [0, 0], step = this.D > 62 ? 3 : this.D > 40 ? 2 : 1; let c = 0;
    for (let i = Math.floor((cx - R + 100) / 8); i <= (cx + R + 100) / 8; i++) for (let j = Math.floor((cz - R + 55) / 8); j <= (cz + R + 55) / 8; j++) { const b = this.bin.get(i * 100 + j); if (!b) continue; for (const t of b) { if (c++ % step) continue; const m = this.tm[t.k]; if (n[t.k] >= this.tcap) continue; const s = t.s * (step > 1 ? 1.25 : 1); M4.compose(V.set(t.x, t.y, t.z), QT.setFromAxisAngle(UP, t.a), SC.set(s, s * t.t, s)); m.setMatrixAt(n[t.k], M4); const w = clamp(this.uSnow.value * 1.5 - .5) * .6 * (1 - t.d); COL.setRGB(lerp(t.t * (1 + t.d * .4), 2.0, w), lerp(t.t, 1.7, w), lerp(t.t * (1 - t.d * .2), 3.0, w)); m.setColorAt(n[t.k]++, COL); } }
    for (const k of [0, 1]) { const m = this.tm[k]; m.count = n[k]; for (const a of [m.instanceMatrix, m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, n[k] * a.itemSize); a.needsUpdate = true; } }
  }
  // ================================================================ işaretler
  markers() {
    const rg = (r0, r1) => new THREE.RingGeometry(r0, r1, 40).rotateX(-Math.PI / 2), mk = (g, c, o = .9) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, depthTest: false, fog: false })); m.visible = false; m.renderOrder = 5; this.scene.add(m); return m; };
    this.selR = mk(rg(.92, 1), 0xffd98a); this.meR = mk(rg(.86, 1), 0xffffff, .55); this.dst = mk(rg(.6, 1), 0xffd98a); const g = new THREE.CircleGeometry(.055, 8).rotateX(-Math.PI / 2); this.dots = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: .85, depthWrite: false, depthTest: false, fog: false }), 160); this.dots.count = 0; this.dots.frustumCulled = false; this.dots.renderOrder = 4; this.scene.add(this.dots);
  }
  route(x, y, path) { // oyuncunun güzergâhı
    let n = 0; if (path?.length) { let px = wx(x), pz = wz(y), rest = .45; for (const q of path) { const X = wx(q[0]), Z = wz(q[1]), l = Math.hypot(X - px, Z - pz); for (let s = rest; s < l && n < 160; s += .52) { const a = lerp(px, X, s / l), b = lerp(pz, Z, s / l); M4.makeTranslation(a, this.Y(a, b) + .05, b); this.dots.setMatrixAt(n++, M4); rest = s + .52 - l; } px = X; pz = Z; } const e = path[path.length - 1], X = wx(e[0]), Z = wz(e[1]); this.dst.visible = true; const s = .3 + Math.sin(this.t * 4) * .03; this.dst.scale.set(s, 1, s); this.dst.position.set(X, this.Y(X, Z) + .06, Z); } else this.dst.visible = false; this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true;
  }
  smoke() {
    const n = this.sn = 140, g = new THREE.BufferGeometry(); this.sp = new Float32Array(n * 3); this.sa = new Float32Array(n * 2); this.ps = [...Array(n)].map(() => ({ l: 0 })); g.setAttribute('position', new THREE.BufferAttribute(this.sp, 3)); g.setAttribute('a', new THREE.BufferAttribute(this.sa, 2)); this.spi = 0;
    const m = this.smM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { s: { value: 1 }, c: { value: new THREE.Color(.1, .1, .1) } }, vertexShader: 'attribute vec2 a; varying float o; uniform float s; void main(){ o=a.y; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=a.x*s/-p.z; }', fragmentShader: 'varying float o; uniform vec3 c; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(c,o*smoothstep(1.,.1,d)); }' }); const p = new THREE.Points(g, m); p.frustumCulled = false; this.scene.add(p); this.burn = [];
  }
  smokeStep(dt) { for (const b of this.burn) { if (Math.random() > dt * 9) continue; const p = this.ps[this.spi = (this.spi + 1) % this.sn]; p.x = wx(b[0]) + (Math.random() - .5) * .9; p.z = wz(b[1]) + (Math.random() - .5) * .9; p.y = this.Y(p.x, p.z) + .3; p.l = 1; p.v = .35 + Math.random() * .3; } this.ps.forEach((p, i) => { if (p.l > 0) { p.l -= dt * .30; p.y += p.v * dt; p.x += dt * .22; this.sp[i * 3] = p.x; this.sp[i * 3 + 1] = p.y; this.sp[i * 3 + 2] = p.z; this.sa[i * 2] = .5 + (1 - p.l) * 1.6; this.sa[i * 2 + 1] = Math.max(0, p.l) * .42; } else this.sa[i * 2 + 1] = 0; }); const g = this.smM; void g; }
  // ================================================================ ışık ve kamera
  light(hour, win, force) {
    this.uSnow.value = win; if (!force && Math.abs(hour - this.hour) < .08) return; this.hour = hour; const every = Q.tier === 'dusuk' ? 6 : 3, bake = force || Math.abs(hour - this.bakeH) >= every || hour < this.bakeH - .5; if (bake) this.bakeH = hour; this.env.set({ hour, weather: 'acik', fog: .0021, lat: .55, az: .55, bake, ground: [.2, .2, .12] }); this.scene.environmentIntensity *= .72 * clamp(this.env.lum / (this.env.lumB || 1), .01, 12); // çevre haritası 3 saatte bir pişer, arada oranla
  }
  resize(w, h) { this.vw = w; this.vh = h; this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.tk = ''; }
  focus(x, y, D, snap) { this.gox = wx(x); this.goz = wz(y); if (D) this.wantD = D; if (snap) { this.tx = this.gox; this.tz = this.goz; this.D = this.wantD; this.gox = null; } this.vx = this.vz = 0; }
  camera(dt) {
    this.wantD = clamp(this.wantD, 8, 92); this.D = damp(this.D, this.wantD, 7, dt); if (this.gox != null) { this.tx = damp(this.tx, this.gox, 5, dt); this.tz = damp(this.tz, this.goz, 5, dt); if (Math.hypot(this.tx - this.gox, this.tz - this.goz) < .1) this.gox = null; } this.tx += this.vx * dt; this.tz += this.vz * dt; const f = Math.exp(-dt * 5); if (!this.drag) { this.vx *= f; this.vz *= f; }
    this.tx = clamp(this.tx, -94, 94); this.tz = clamp(this.tz, -46, 50); const c = this.cam, D = this.D, p = lerp(.80, 1.12, smooth(12, 80, D)), y = this.ty = damp(this.ty ?? 0, Math.max(0, this.Y(this.tx, this.tz)), 6, dt); c.position.set(this.tx, y + Math.sin(p) * D, this.tz + Math.cos(p) * D); c.lookAt(this.tx, y + .3, this.tz - D * .04); c.near = Math.max(.6, D * .36); c.far = 420; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.env.sun.shadow.camera.far = D * (D > 40 ? 1.75 : 2.1);
  }
  ground(px, py) { // ekrandan araziye
    const c = this.cam; V.set(px / this.vw * 2 - 1, 1 - py / this.vh * 2, .5).unproject(c); const o = c.position, d = V.sub(o).normalize(); if (d.y > -.02) return null; let t = Math.max(0, (6 - o.y) / d.y), s = .25; for (let i = 0; i < 600; i++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < this.Y(x, z) + .01) return [x, z]; t += Math.max(s * .4, (y - this.Y(x, z)) * .45); } return null;
  }
  proj(X, Y, Z) { V.set(X, Y, Z).project(this.cam); return V.z > 1 ? null : [(V.x * .5 + .5) * this.vw, (.5 - V.y * .5) * this.vh]; }
  pick(px, py, ps, fat = 34) {
    let b = null, bd = 1; const tr = (X, Y, Z, r, o) => { const q = this.proj(X, Y, Z); if (!q) return; const d = Math.hypot(q[0] - px, q[1] - py) / r; if (d < bd) { bd = d; b = o; } }, Rk = this.vh / (2 * Math.tan(this.cam.fov * .00873)) / this.D;
    for (const p of ps) if (!p.ply) tr(wx(p.x), this.Y(wx(p.x), wz(p.y)) + .35, wz(p.y), Math.max(fat, Rk * .42), { type: 'kol', id: p.id }); this.places.forEach((p, i) => tr(wx(p.x), this.Y(wx(p.x), wz(p.y)) + .4, wz(p.y), Math.max(fat + 4, Rk * (p.t === 2 ? 1.05 : .8)), { type: 'yer', id: i })); if (this.D < 34) this.vil.forEach((p, i) => tr(wx(p.x), this.Y(wx(p.x), wz(p.y)) + .15, wz(p.y), Math.max(fat * .8, Rk * .6), { type: 'koy', id: i }));
    if (b) return b; const g = this.ground(px, py); return g ? { type: 'arazi', x: clamp(mx(g[0]), .3, 19.7), y: clamp(my(g[1]), .3, 10.7) } : null;
  }
  /** dokunma: pan, iki parmak yakınlaştırma, tık */
  attach(el, on) {
    const P = new Map(); let sx, sy, moved = 0, t0, pd = 0, lt = 0; const L = this.L = []; const add = (n, e, f, o) => { n.addEventListener(e, f, o); L.push([n, e, f, o]); }, U = () => 2 * Math.tan(this.cam.fov * .00873) * this.D / this.vh;
    add(el, 'pointerdown', e => { if (this.off) return; P.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); if (P.size === 1) { sx = e.clientX; sy = e.clientY; moved = 0; t0 = performance.now(); this.vx = this.vz = 0; this.drag = true; lt = t0; } else { const [a, b] = [...P.values()]; pd = Math.hypot(a[0] - b[0], a[1] - b[1]); moved = 99; } });
    add(el, 'pointermove', e => {
      const p = P.get(e.pointerId); if (!p || this.off) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (P.size === 1) moved = Math.max(moved, Math.hypot(e.clientX - sx, e.clientY - sy)); if (moved < 9) return; this.gox = null; on.pan?.(); const u = U() / P.size, X = -dx * u, Z = -dy * u / Math.sin(lerp(.80, 1.12, smooth(12, 80, this.D))); this.tx += X; this.tz += Z; const n = performance.now(), q = Math.max(8, n - lt) / 1000; lt = n; if (P.size === 1) { this.vx = lerp(this.vx, X / q, .4); this.vz = lerp(this.vz, Z / q, .4); }
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd > 0) { this.wantD = clamp(this.wantD * pd / d, 8, 92); this.D = lerp(this.D, this.wantD, .6); } pd = d; }
    });
    const up = e => { if (!P.has(e.pointerId)) return; P.delete(e.pointerId); if (!P.size) { this.drag = false; if (performance.now() - lt > 90) this.vx = this.vz = 0; if (e.type === 'pointerup' && moved < 9 && performance.now() - t0 < 600 && !this.off) on.tap(e.clientX, e.clientY, e.pointerType); } else pd = 0; }; add(el, 'pointerup', up); add(el, 'pointercancel', up);
    add(el, 'wheel', e => { if (this.off) return; e.preventDefault(); this.wantD = clamp(this.wantD * Math.exp(clamp(e.deltaY, -240, 240) * .0014), 8, 92); }, { passive: false });
  }
  // ================================================================ atlı kolları
  fig(p) {
    let f = this.figs.get(p.id); if (f) return f; if (this.freeRow.length < 2) return null; const cul = p.type === 'kervan' ? 'kervan' : p.cul, m = RIDER[cul] || RIDER.uc, big = p.n > 60 && this.freeRow.length >= 4 && Q.tier !== 'dusuk'; f = { r: [], ph: Math.random(), t: Math.random() * 9, sp: 0, yaw: p.yaw || 0, tint: tintOf(p.bg), fgt: tintOf(p.fg) };
    for (let i = 0; i < (big ? 2 : 1); i++) f.r.push({ row: this.freeRow.pop(), hrow: this.freeRow.pop(), P: new Pose('human'), H: new Pose('horse'), m: new Float32Array(12), mesh: m[i ? 1 : 0], hm: p.lead && !i ? 'atzirh' : 'at', coat: p.ply ? [.80, .77, .72] : COAT[(p.id * 7 + i * 3) % COAT.length], wpn: p.type === 'kervan' ? W_NONE : i ? W_LANCE : p.type === 'eskiya' ? W_SWORD : W_LANCE, it: i ? 'kargi' : p.type === 'eskiya' ? 'kilic' : 'tug' }); this.figs.set(p.id, f); return f;
  }
  drop(id) { const f = this.figs.get(id); if (!f) return; for (const r of f.r) this.freeRow.push(r.row, r.hrow); this.figs.delete(id); }
  parties(dt, ps, run) {
    const G = this.gfx; G.begin(); const live = new Set(), l = ps.filter(p => this.D < 58 || p.ply).map(p => ({ p, d: Math.hypot(wx(p.x) - this.tx, wz(p.y) - this.tz) - (p.ply ? 99 : 0) })).filter(e => e.d < this.D * 1.35 + 5).sort((a, b) => a.d - b.d).slice(0, this.nP); for (const e of l) live.add(e.p.id); for (const id of [...this.figs.keys()]) if (!live.has(id)) this.drop(id);
    const big = FIG * lerp(1, 1.75, smooth(18, 62, this.D)), lod = this.D < 17 ? 1 : 2;
    for (const { p } of l) {
      const f = this.fig(p); if (!f) continue; const X = wx(p.x), Z = wz(p.y); if (f.x === undefined) { f.x = X; f.z = Z; } const vx = X - f.x, vz = Z - f.z, v = Math.hypot(vx, vz) / Math.max(dt, .001); if (Math.hypot(vx, vz) > 3) f.sp = 0; if (v > .02) f.yaw = dampA(f.yaw, Math.atan2(vx, vz), 8, dt); f.x = X; f.z = Z; const mv = run && p.mv; f.sp = damp(f.sp, mv ? (p.ply ? 7.6 : 5.6) : 0, 5, dt); f.ph = (f.ph + horseFreq(f.sp) * dt * (f.sp > .3 ? 1 : .3)) % 1; f.t += dt;
      f.r.forEach((r, i) => {
        const o = i ? 1 : 0, ox = o * big * 2.0, s = Math.sin(f.yaw), c = Math.cos(f.yaw), x = X - s * ox * 1.1 + c * ox * .55, z = Z - c * ox * 1.1 - s * ox * .55, y = Math.max(this.Y(x, z), 0) + .012; rootMat(r.m, x, y, z, f.yaw);
        const S = { t: f.t + i * 3, ph: (f.ph + i * .37) % 1, sp: f.sp, turn: 0, rear: 0, air: 0, airV: 0, seed: p.id + i, graze: 0 }; poseHorse(r.H, S); poseHuman(r.P, { t: S.t, ph: S.ph, sp: 0, ss: 0, mount: r.H, hsp: f.sp, twist: 0, aimP: 0, wpn: r.wpn, shield: false, atk: null, at: 1, draw: 0, aim: 0, ready: 0, block: 0, lean: 0, roll: 0, hx: 0, hz: 0, down: 0, seed: p.id + i });
        G.pose(r.hrow, r.H, r.m, big); G.pose(r.row, r.P, r.m, big); const fx = [0, .15, p.id]; G.add(r.hm, lod, r.hrow, r.coat, f.tint, fx); G.add(r.mesh, lod, r.row, f.tint, f.tint, fx); if (r.wpn !== W_NONE) G.add(r.it, 0, r.row, f.tint, f.tint, fx);
      });
      if (p.ply) { const s = big * 1.5; this.meR.visible = true; this.meR.position.set(X, this.Y(X, Z) + .03, Z); this.meR.scale.set(s, 1, s); }
    } G.end();
  }
  // ================================================================ etiketler
  tag(k, cls, html) { let e = this.el.get(k); if (!e) { e = { n: document.createElement('div'), v: false, h: null, c: null }; e.n.style.display = 'none'; this.lab.appendChild(e.n); this.el.set(k, e); } if (e.c !== cls) { e.c = cls; e.n.className = 'etk ' + cls; e.w = 0; } if (e.h !== html) { e.h = html; e.n.innerHTML = html; e.w = 0; } e.seen = this.fr; return e; }
  labels(ps, info) {
    this.fr = (this.fr || 0) + 1; const D = this.D, out = [], put = (e, X, Y, Z, pr) => { const q = this.proj(X, Y, Z); if (!q || q[0] < -90 || q[0] > this.vw + 90 || q[1] < 26 || q[1] > this.vh + 30) return; e.x = q[0]; e.y = q[1]; e.pr = pr; out.push(e); };
    this.places.forEach((p, i) => { if (p.t === 1 && D > 60) return; const X = wx(p.x), Z = wz(p.y), q = info(i); put(this.tag('y' + i, (p.t === 2 ? '' : 'kucuk') + (q.sg ? ' kus' : ''), `${p.ad}<i style="background:${q.bg}"></i>`), X, this.Y(X, Z) - .1, Z + (p.t === 2 ? 1.25 : 1), p.t === 2 ? 3 : 2); }); if (D < 23) this.vil.forEach((p, i) => { const X = wx(p.x), Z = wz(p.y); if (Math.abs(X - this.tx) < D && Math.abs(Z - this.tz) < D) put(this.tag('k' + i, 'koy', p.ad), X, this.Y(X, Z), Z + .72, 0); });
    if (D < 48) for (const p of ps) { if (p.ply) continue; const X = wx(p.x), Z = wz(p.y); if (Math.abs(X - this.tx) < D * 1.1 && Math.abs(Z - this.tz) < D) put(this.tag('p' + p.id, 'ordu', `<span style="--bey:${p.bg};--yz:${p.fg};${p.foe ? 'outline:1.5px solid #ff6a4a' : ''}">${p.n}</span>`), X, this.Y(X, Z) + FIG * lerp(1, 1.75, smooth(18, 62, D)) * 3.6, Z, 1); }
    if (this.fr % 6 === 1) { out.sort((a, b) => b.pr - a.pr); const box = []; for (const e of out) { if (!e.w) { e.n.style.display = ''; e.w = e.n.offsetWidth || 40; e.hh = e.n.offsetHeight || 14; } const b = [e.x - e.w / 2 - 2, e.y - 1, e.x + e.w / 2 + 2, e.y + e.hh]; e.hid = box.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]); if (!e.hid) box.push(b); } }
    const on = new Set(out); for (const [k, e] of this.el) { const v = on.has(e) && !e.hid; if (v) e.n.style.transform = `translate(${e.x.toFixed(1)}px,${e.y.toFixed(1)}px) translateX(-50%)`; if (v !== e.v) { e.v = v; e.n.style.display = v ? '' : 'none'; } if (k[0] === 'p' && this.fr - e.seen > 400) { e.n.remove(); this.el.delete(k); } }
  }
  /** ps: kollar [{id,x,y,n,cul,bg,fg,type,ply,mv,lead,foe}], info(i) -> {bg, sg} */
  update(dt, ps, info, run) {
    this.t += dt; this.env.update(dt); this.camera(dt); this.fillTrees(); FR.setFromProjectionMatrix(M4.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)); const cp = this.cam.position, q0 = Q.tier === 'dusuk' ? 1 : 0;
    for (const c of this.chunks) { const d = Math.hypot(c.x - cp.x, c.z - cp.z, cp.y), l = clamp(d < 40 * Q.map ? q0 : d < 78 * Q.map ? 1 : 2, q0, 2); if (l !== c.l) { c.l = l; c.m.geometry.setIndex(c.ex[l]); } }
    this.parties(dt, ps, run); this.labels(ps, info); this.smokeStep(dt); this.voidM.color.copy(this.scene.fog.color); if (this.sel) { const s = this.sel; this.selR.visible = true; const X = wx(s.x), Z = wz(s.y), r = s.r * (1 + Math.sin(this.t * 3) * .03); this.selR.position.set(X, this.Y(X, Z) + .06, Z); this.selR.scale.set(r, 1, r); } else this.selR.visible = false; this.smM.uniforms.s.value = this.vh * this.r.getPixelRatio() / (2 * Math.tan(this.cam.fov * .00873)); const n = 1 - this.env.night * .7; this.smM.uniforms.c.value.setRGB(.13 * n, .125 * n, .12 * n);
  }
  render() { const s = archMaterial().userData, f = this.post.fin.uniforms; s.snow.value = clamp(this.uSnow.value * 1.4 - .55); s.wet.value = 0; f.hurt.value = 0; f.slow.value = 0; f.warm.value = this.env.dusk; f.sat.value = 1.06; this.post.render(this.scene, this.cam, this.env.exposure * 1.08 * goz(this.hour)); }
  show(v) { this.off = !v; this.lab.style.display = v ? '' : 'none'; if (!v) { this.drag = false; this.vx = this.vz = 0; } }
  dispose() { for (const [n, e, f, o] of this.L || []) n.removeEventListener(e, f, o); this.gfx.dispose(); this.env.dispose(); this.lab.innerHTML = ''; this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); this.mat.dispose(); this.wt.dispose(); this.terT.dispose(); void SPH; void tent; }
}
