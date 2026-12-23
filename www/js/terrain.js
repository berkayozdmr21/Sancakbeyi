// Savaş alanı arazisi: yükselti, katmanlı zemin, ot, ağaç, kaya.
import * as THREE from 'three';
import { A, LY } from './assets.js';
import { Q, Noise2, clamp, lerp, mulberry, smooth, TAU } from './core.js';
import { fogU, noiseTex } from './env.js';

export const HALF = 320;            // iç arazinin yarı kenarı (m)
const OUT = (() => { const o = []; let x = 0, d = 26; while (x < 3900) { x += d; o.push(Math.round(x)); d = Math.min(d * 1.045, 95); } return o; })();

// ================================================================ yapı malzemesi (duvar, ahşap, kiremit, kaya)
let ARCH = null;
export function archMaterial() {
  if (ARCH) return ARCH;
  const m = ARCH = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: false });
  m.userData.snow = { value: 0 }; m.userData.wet = { value: 0 };
  m.onBeforeCompile = sh => {
    fogU(sh); Object.assign(sh.uniforms, { uAl: { value: A.albedo }, uNo: { value: A.normal }, uSnow: m.userData.snow, uWet: m.userData.wet, uN: { value: noiseTex() } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aU; attribute vec4 aC; varying vec3 vU; varying vec4 vC; varying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vU=aU; vC=aC; vec4 wq=vec4(position,1.);\n#ifdef USE_INSTANCING\n wq=instanceMatrix*wq;\n#endif\n vWp=(modelMatrix*wq).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray uAl,uNo; uniform sampler2D uN; uniform float uSnow,uWet; varying vec3 vU; varying vec4 vC; varying vec3 vWp; vec3 aN; float aH;`)
      .replace('#include <color_fragment>', `
  float ly=floor(vU.z+.5); vec3 al=texture(uAl,vec3(vU.xy,ly)).rgb; vec3 nn=texture(uNo,vec3(vU.xy,ly)).rgb; aN=vec3(nn.xy*2.-1.,1.); aH=nn.z;
  float st=texture2D(uN,vWp.xz*.031+vWp.y*.043).r, st2=texture2D(uN,vec2(vWp.x+vWp.z,vWp.y*.22)*.09).g;
  al*=.72+.56*st; al*=mix(1.,.62,smoothstep(.52,.78,st2)*.7);
  diffuseColor.rgb=al*vC.rgb*1.12;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.96,.80,aH); roughnessFactor=mix(roughnessFactor,.35,uWet); diffuseColor.rgb*=1.-uWet*.35;')
      .replace('#include <normal_fragment_maps>', `{ vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(vU.xy),s1=dFdy(vU.xy); vec3 N=normal; vec3 q1p=cross(q1,N),q0p=cross(N,q0);
    vec3 T=q1p*s0.x+q0p*s1.x,B=q1p*s0.y+q0p*s1.y; float im=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-14)); normal=normalize(N+(T*aN.x-B*aN.y)*im*.95); }
  if(uSnow>0.){ float up=dot(normalize((vec4(normal,0.)*viewMatrix).xyz),vec3(0.,1.,0.)); float s=uSnow*smoothstep(.45,.75,up+st*.3-.15); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.84,.90),s); }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vC.a*mix(.55,1.,aH); reflectedLight.directDiffuse*=mix(.7,1.,vC.a)*mix(.80,1.,aH); reflectedLight.indirectSpecular*=vC.a*.5;');
  };
  return m;
}

// ================================================================ geometri toplayıcı
export class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  quad(a, b, c, d, uv, ly, col = [1, 1, 1], ao = [1, 1, 1, 1], nrm = null) { // a,b,c,d saat yönünün tersine
    const o = this.p.length / 3;
    let nx = nrm;
    if (!nx) { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; nx = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...nx) || 1; nx = nx.map(v => v / l); }
    [a, b, c, d].forEach((v, k) => { this.p.push(...v); this.n.push(...nx); this.u.push(uv[k][0], uv[k][1], ly); this.c.push(...col, ao[k]); });
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  /** Yönlü kutu: merkez taban (x,y0,z), genişlik w (yerel x), derinlik d (yerel z), dönüş r */
  box(x, y0, z, w, h, d, r, ly, { s = 3.2, col, top = ly, topS = s, noBottom = true, aoB = .55, ts = .0 } = {}) {
    const c = Math.cos(r), sn = Math.sin(r), P = (a, b, e) => [x + a * c + e * sn, y0 + b, z - a * sn + e * c], W = w / 2, D = d / 2, t = ts;
    const side = (A1, A2, len) => this.quad(P(A1[0], 0, A1[1]), P(A2[0], 0, A2[1]), P(A2[0] * (1 - t), h, A2[1] * (1 - t)), P(A1[0] * (1 - t), h, A1[1] * (1 - t)), [[0, -y0 / s], [len / s, -y0 / s], [len / s, -(y0 + h) / s], [0, -(y0 + h) / s]], ly, col, [aoB, aoB, 1, 1]);
    side([-W, D], [W, D], w); side([W, D], [W, -D], d); side([W, -D], [-W, -D], w); side([-W, -D], [-W, D], d);
    const k = 1 - t; this.quad(P(-W * k, h, D * k), P(W * k, h, D * k), P(W * k, h, -D * k), P(-W * k, h, -D * k), [[0, 0], [w / topS, 0], [w / topS, d / topS], [0, d / topS]], top, col);
    if (!noBottom) this.quad(P(-W, 0, -D), P(W, 0, -D), P(W, 0, D), P(-W, 0, D), [[0, 0], [w / s, 0], [w / s, d / s], [0, d / s]], ly, col, [.4, .4, .4, .4]);
  }
  /** Döner cisim: profil [[r,y],...] */
  lathe(x, y0, z, prof, seg, ly, { s = 3.2, col = [1, 1, 1], ao0 = .55, a0 = 0, a1 = TAU, vflip = 1 } = {}) {
    const o = this.p.length / 3; let L = 0; const n = prof.length;
    for (let j = 0; j < n; j++) {
      if (j) L += Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]);
      const A1 = prof[Math.max(0, j - 1)], B1 = prof[Math.min(n - 1, j + 1)], dr = B1[0] - A1[0], dy = B1[1] - A1[1], l = Math.hypot(dr, dy) || 1, R = Math.max(...prof.map(q => q[0]));
      const cir = Math.max(1, Math.round(R * TAU / s)) / seg;
      for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg, c = Math.cos(a), sn = Math.sin(a); this.p.push(x + c * prof[j][0], y0 + prof[j][1], z + sn * prof[j][0]); this.n.push(c * dy / l, -dr / l, sn * dy / l); this.u.push(-i * cir, -L / s * vflip, ly); this.c.push(...col, j ? 1 : ao0); }
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = o + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; this.i.push(a, c, b, b, c, d); }
  }
  tri(a, b, c, uv, ly, col = [1, 1, 1], ao = 1) { this.quad(a, b, c, c, [uv[0], uv[1], uv[2], uv[2]], ly, col, [ao, ao, ao, ao], (() => { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; return n.map(v => v / l); })()); this.i.length -= 3; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(this.u, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 4));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    return g;
  }
}

function rockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, n = new Noise2(seed), r = mulberry(seed), pl = [...Array(9)].map(() => { const v = new THREE.Vector3(r() - .5, r() - .5, r() - .5).normalize(); return [v, .55 + r() * .35]; });
  const v = new THREE.Vector3(), N = p.count, u = new Float32Array(N * 3), c = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    v.fromBufferAttribute(p, i); for (const [q, d] of pl) { const k = v.dot(q); if (k > d) v.addScaledVector(q, -(k - d) * .9); }
    v.multiplyScalar(1 + .10 * n.fbm(v.x * 2.1 + v.z, v.y * 2.1 - v.z, 3)); v.y *= .72; p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); const nn = g.attributes.normal;
  for (let i = 0; i < N; i += 3) {
    let ax = 0, ay = 0, az = 0; for (let k = 0; k < 3; k++) { ax += Math.abs(nn.getX(i + k)); ay += Math.abs(nn.getY(i + k)); az += Math.abs(nn.getZ(i + k)); }
    for (let k = 0; k < 3; k++) { const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k), o = (i + k) * 3; if (ay > ax && ay > az) { u[o] = x; u[o + 1] = z; } else if (ax > az) { u[o] = z; u[o + 1] = -y; } else { u[o] = x; u[o + 1] = -y; } u[o] *= .42; u[o + 1] *= .42; u[o + 2] = LY.kaya; const q = (i + k) * 4; c[q] = c[q + 1] = c[q + 2] = 1; c[q + 3] = clamp(.55 + y); }
  }
  // yumuşak normal
  const map = new Map(); for (let i = 0; i < N; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!map.has(k)) map.set(k, [0, 0, 0, []]); const m = map.get(k); m[0] += nn.getX(i); m[1] += nn.getY(i); m[2] += nn.getZ(i); m[3].push(i); }
  for (const m of map.values()) { const l = Math.hypot(m[0], m[1], m[2]) || 1; for (const i of m[3]) nn.setXYZ(i, m[0] / l, m[1] / l, m[2] / l); }
  g.setAttribute('aU', new THREE.BufferAttribute(u, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 4)); g.deleteAttribute('uv');
  return g;
}

// ================================================================ ağaçlar
const TREES = {};
function branchTube(G, pts, rad, seg) {
  const o = G.p.length / 3;
  for (let j = 0; j < pts.length; j++) {
    const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)], d = new THREE.Vector3().subVectors(b, a).normalize(), s = Math.abs(d.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), x = new THREE.Vector3().crossVectors(s, d).normalize(), y = new THREE.Vector3().crossVectors(d, x);
    for (let i = 0; i <= seg; i++) { const t = i / seg * TAU, c = Math.cos(t), q = Math.sin(t); const nx = x.x * c + y.x * q, ny = x.y * c + y.y * q, nz = x.z * c + y.z * q; G.p.push(pts[j].x + nx * rad[j], pts[j].y + ny * rad[j], pts[j].z + nz * rad[j]); G.n.push(nx, ny, nz); G.u.push(i / seg * Math.max(1, Math.round(rad[0] * 5)) * .5, pts[j].y * .28, LY.ahsap); G.c.push(.62, .56, .50, .85); }
  }
  for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < seg; i++) { const a = o + j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; G.i.push(a, b, c, b, d, c); }
}
class Leaves {
  constructor() { this.p = []; this.n = []; this.u = []; this.f = []; this.i = []; }
  card(o, up, side, w, h, cen, shade) { // o: dip noktası
    const k = this.p.length / 3, n = new THREE.Vector3();
    [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]].forEach(([a, b]) => { const x = o.x + side.x * a * w + up.x * b * h, y = o.y + side.y * a * w + up.y * b * h, z = o.z + side.z * a * w + up.z * b * h; this.p.push(x, y, z); n.set(x - cen.x, (y - cen.y) * .9 + .35, z - cen.z).normalize(); this.n.push(n.x, n.y, n.z); this.u.push(a + .5, b); this.f.push(shade * (.72 + .28 * b), b); });
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('aF', new THREE.Float32BufferAttribute(this.f, 2)); g.setIndex(this.i); return g; }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function makeTree(kind, seed) {
  const r = mulberry(seed), T = new Geo(), L = new Leaves(), rn = (a, b) => a + r() * (b - a);
  let H = 1, R = 1;
  if (kind === 'mese' || kind === 'kavak' || kind === 'zeytin') {
    const K = { mese: { h: 8.2, r: 3.7, th: 2.0, tr: .30, n: 13, c: 210, s: [1.5, 2.2] }, kavak: { h: 15, r: 1.6, th: 1.8, tr: .24, n: 20, c: 230, s: [1.3, 1.9] }, zeytin: { h: 4.2, r: 2.2, th: 1.0, tr: .26, n: 9, c: 120, s: [.9, 1.4] } }[kind];
    H = K.h; R = K.r; const cen = V(0, K.th + (K.h - K.th) * .48, 0), trunk = []; let x = 0, z = 0;
    for (let i = 0; i <= 6; i++) { trunk.push(V(x, i / 6 * K.h * .86, z)); x += rn(-.16, .16) * (kind === 'kavak' ? .4 : 1.3); z += rn(-.16, .16) * (kind === 'kavak' ? .4 : 1.3); }
    branchTube(T, trunk, trunk.map((_, i) => K.tr * (i ? (1 - i / 7.2) : 1.45)), 7);
    const tips = [];
    for (let b = 0; b < K.n; b++) {
      const t = rn(.24, .92), i = Math.min(5, Math.floor(t * 6)), p0 = trunk[i].clone().lerp(trunk[i + 1], t * 6 - i); if (p0.y < K.th * .8) p0.y = K.th;
      const a = b * 2.4 + rn(-.4, .4), yy = (p0.y - cen.y) / (K.h - K.th) * 2, len = K.r * Math.sqrt(Math.max(.18, 1 - yy * yy * .85)) * rn(.75, 1.05), up = kind === 'kavak' ? 1.7 : rn(.35, .9);
      const d = V(Math.cos(a), up, Math.sin(a)).normalize(), p1 = p0.clone().addScaledVector(d, len * .55), p2 = p1.clone().addScaledVector(d.clone().add(V(rn(-.4, .4), rn(-.1, .3), rn(-.4, .4))).normalize(), len * .55);
      branchTube(T, [p0, p1, p2], [K.tr * .34, K.tr * .20, K.tr * .06], 5); tips.push(p1, p2, p1.clone().lerp(p2, .5));
    }
    for (let c = 0; c < K.c; c++) {
      let p; if (r() < .62) p = tips[Math.floor(r() * tips.length)].clone().add(V(rn(-.6, .6), rn(-.5, .5), rn(-.6, .6)).multiplyScalar(K.r * .30));
      else { const a = r() * TAU, y = rn(-1, 1), q = Math.sqrt(1 - y * y) * rn(.55, 1); p = V(Math.cos(a) * q * K.r * .92, cen.y + y * (K.h - K.th) * .46, Math.sin(a) * q * K.r * .92); }
      const o = p.clone().sub(cen); const out = o.clone().setY(o.y * .4).normalize(), up = out.clone().multiplyScalar(rn(.3, 1)).add(V(rn(-.5, .5), rn(.1, 1), rn(-.5, .5))).normalize(), side = V(rn(-1, 1), rn(-.4, .4), rn(-1, 1)).cross(up).normalize(), s = rn(...K.s);
      const depth = clamp(o.length() / K.r); L.card(p.addScaledVector(up, -s * .5), up, side, s, s, cen, lerp(.50, 1.05, depth) * rn(.88, 1.1));
    }
  } else if (kind === 'cam') {
    H = 13; R = 2.9; const tr = [0, .3, .6, 1].map(t => V(0, t * H * .97, 0)); branchTube(T, tr, [.30, .20, .12, .02], 7);
    const W = 15; for (let w = 0; w < W; w++) {
      const t = w / (W - 1), y = lerp(1.5, H * .90, t), len = lerp(R, .55, Math.pow(t, .85)) * rn(.88, 1.1), n = t > .75 ? 5 : 8, a0 = r() * TAU;
      for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + rn(-.2, .2), dr = lerp(-.30, .45, t) + rn(-.1, .1), up = V(Math.cos(a), dr, Math.sin(a)).normalize(), side = V(-Math.sin(a), rn(-.25, .25), Math.cos(a)).normalize(); L.card(V(0, y, 0), up, side, len * .95, len * 1.12, V(0, y - 1.2, 0), rn(.78, 1.08)); const vs = V(-Math.sin(a) * .25, 1, Math.cos(a) * .25).normalize(); L.card(V(0, y - len * .06, 0), up, vs, len * .62, len * 1.04, V(0, y - 1.2, 0), rn(.66, .95)); }
    }
    for (let i = 0; i < 3; i++) { const a = i * 1.05; L.card(V(0, H * .86, 0), V(0, 1, 0), V(Math.cos(a), 0, Math.sin(a)), 1.1, 1.9, V(0, H * .8, 0), 1); }
  } else { // çalı
    H = 1.1; R = .8; const n = 6; for (let i = 0; i < n; i++) { const a = i / n * Math.PI + rn(-.2, .2), up = V(rn(-.35, .35), 1, rn(-.35, .35)).normalize(); L.card(V(rn(-.12, .12), -.06, rn(-.12, .12)), up, V(Math.cos(a), 0, Math.sin(a)), 1.5, 1.35, V(0, .1, 0), rn(.8, 1.1)); }
  }
  return { kind, H, R, trunk: T.p.length ? T.build() : null, leaf: L.build(), map: kind === 'cam' ? A.cards.cam : kind === 'cali' ? A.cards.cali : A.cards.yaprak };
}
function leafMat(map, { imp = false, tint = 0xffffff } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: .82, metalness: 0, alphaTest: imp ? .01 : .4, color: tint }); m.userData.snow = { value: 0 };
  const pv = sh => { fogU(sh); sh.uniforms.uSnow = m.userData.snow; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aF; uniform float uTime; uniform vec2 uWind; varying float vSh; varying float vHy;')
    .replace('#include <begin_vertex>', `vec3 transformed=vec3(position); vSh=aF.x; vHy=position.y;
    #ifdef USE_INSTANCING
     vec3 ip=instanceMatrix[3].xyz; float ph=dot(ip.xz,vec2(.13,.17)); float am=position.y*${imp ? '.006' : '.010'}; transformed.xz+=uWind*(sin(uTime*1.1+ph)*.6+.5+.4*sin(uTime*2.3+ph*2.))*am; ${imp ? '' : 'transformed+=normal*sin(uTime*3.1+position.x*2.+position.z*1.7+ph)*.035*aF.y;'}
    #endif`); };
  m.onBeforeCompile = sh => {
    pv(sh); if (imp) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor*=texture2D(map,vMapUv,-1.3);'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSh; varying float vHy; uniform float uSnow;')
      .replace('#include <alphatest_fragment>', `{ float dd=length(vViewPosition); if(diffuseColor.a<${imp ? '.36' : 'mix(.42,.24,smoothstep(8.,60.,dd))'}) discard; diffuseColor.a=1.; }`)
      .replace('#include <color_fragment>', `${imp ? 'diffuseColor.rgb/=max(diffuseColor.a,.08); diffuseColor.rgb*=1.12;' : ''} diffuseColor.rgb*=vSh*1.35; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.82,.88)*vSh,uSnow*.72);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize(vNormal);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
   { float bk=pow(max(dot(normalize(vFogW),uSunDir),0.),3.); reflectedLight.directDiffuse+=diffuseColor.rgb*uSunFog*bk*3.2; reflectedLight.directDiffuse*=1.2; }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=clamp(vSh,.35,1.); reflectedLight.indirectSpecular*=.25;');
  };
  const d = new THREE.MeshDepthMaterial({ map, alphaTest: .4, side: THREE.DoubleSide }); d.onBeforeCompile = pv; m.userData.dep = d;
  return m;
}
/** Uzak ağaçlar için yandan görüntü pişirir */
function bakeImpostor(renderer, t) {
  const W = 512, H = 512, rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), sc = new THREE.Scene(), h = t.H * 1.17, w = Math.max(t.R * 2.8, h * .3);
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, .1, 60); cam.position.set(0, 0, 30);
  const bm = new THREE.MeshBasicMaterial({ map: t.map, alphaTest: .35, side: THREE.DoubleSide }); bm.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aF; varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=aF.x;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vS;').replace('#include <color_fragment>', 'diffuseColor.rgb*=vS;'); };
  sc.add(new THREE.Mesh(t.leaf, bm)); if (t.trunk) sc.add(new THREE.Mesh(t.trunk, new THREE.MeshBasicMaterial({ color: 0x3b2e24 })));
  const cc = new THREE.Color(), ca = renderer.getClearAlpha(); renderer.getClearColor(cc); const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(new THREE.Color(0, 0, 0), 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null); renderer.setClearColor(cc, ca); renderer.toneMapping = tm;
  const L = new Leaves(), cen = V(0, h * .45, 0); for (let i = 0; i < 2; i++) { const a = i * Math.PI / 2; L.card(V(0, 0, 0), V(0, 1, 0), V(Math.cos(a), 0, Math.sin(a)), w, h, cen, 1); }
  const g = L.build(); const n = g.attributes.normal, p = g.attributes.position; for (let i = 0; i < n.count; i++) { const q = V(p.getX(i), (p.getY(i) - h * .3) * .5 + 1.2, p.getZ(i)).normalize(); n.setXYZ(i, q.x, q.y, q.z); }
  return { geo: g, map: rt.texture };
}
export function treeKit(renderer, kind) {
  if (TREES[kind]) return TREES[kind];
  const t = makeTree(kind, { mese: 11, kavak: 5, cam: 8, zeytin: 21, cali: 3 }[kind]); t.mat = leafMat(t.map);
  if (kind !== 'cali') { const im = bakeImpostor(renderer, t); t.impGeo = im.geo; t.impMat = leafMat(im.map, { imp: true }); }
  return TREES[kind] = t;
}

// ================================================================ ARAZİ
export class Terrain {
  /** o: {seed, hill, mount, lush, desert, snow, forest, wet, flats:[{x,z,r,s,h}], roads:[[[x,z],...]], pave:[{x,z,r}], kinds} */
  constructor(scene, renderer, o) {
    this.o = o; this.scene = scene; this.r = renderer; this.group = new THREE.Group(); scene.add(this.group);
    this.n1 = new Noise2(o.seed); this.n2 = new Noise2(o.seed + 91); this.res = []; this.colliders = [];
    this.N = Q.tier === 'dusuk' ? 161 : 257; this.cell = HALF * 2 / (this.N - 1);
    for (const f of o.flats || []) if (f.h === undefined) f.h = this.raw(f.x, f.z);
    this.buildHeights(); this.buildMesh(); this.buildGrass(); this.buildTrees(); this.buildRocks();
  }
  raw(x, z) {
    const o = this.o, r = Math.hypot(x, z), a = this.n1, b = this.n2;
    let h = a.fbm(x / 230 + 3.1, z / 230, 3) * o.hill * 1.25 + b.fbm(x / 74, z / 74 + 9, 3) * o.hill * .30 + a.fbm(x / 21, z / 21, 2) * .28;
    if (o.desert > .3) { const q = x * .021 + z * .012 + b.fbm(x / 120, z / 120, 2) * 2.2, s = q - Math.floor(q); h += o.desert * (s < .72 ? smooth(0, .72, s) : smooth(1, .72, s)) * 2.6; }
    const k = smooth(420, 2500, r); if (k > 0) h += k * o.mount * (.10 + 1.25 * Math.pow(b.ridge(x / 1150 + 5, z / 1150, 6, .46), 1.35)) + smooth(200, 700, r) * o.hill * 1.6 * (a.fbm(x / 420, z / 420, 3) + .35);
    return h;
  }
  shaped(x, z) {
    let h = this.raw(x, z);
    for (const f of this.o.flats || []) { const d = Math.hypot(x - f.x, z - f.z), k = 1 - smooth(f.r, f.r + (f.s || 40), d); if (k > 0) h = lerp(h, f.h + (f.t || 0), k); }
    return h;
  }
  roadD(x, z) {
    let b = 1e9; for (const r of this.o.roads || []) for (let i = 0; i < r.length - 1; i++) { const [ax, az] = r[i], [bx, bz] = r[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
    return b;
  }
  buildHeights() {
    const N = this.N, H = this.H = new Float32Array(N * N), ls = [];
    for (let i = -8; i <= 8; i++) ls.push(i * 40);
    this.oL = [...OUT.map(v => -HALF - v).reverse(), ...ls, ...OUT.map(v => HALF + v)];
    const oh = new Map(), oH = (x, z) => { const k = x + ',' + z; if (!oh.has(k)) oh.set(k, this.shaped(x, z)); return oh.get(k); };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -HALF + i * this.cell, z = -HALF + j * this.cell; let h = this.shaped(x, z); const rd = this.roadD(x, z); if (rd < 5) h -= (1 - rd / 5) * .16;
      const e = HALF - Math.max(Math.abs(x), Math.abs(z));
      if (e < 40) { const gx = clamp(Math.floor((x + HALF) / 40), 0, 15), gz = clamp(Math.floor((z + HALF) / 40), 0, 15), x0 = -HALF + gx * 40, z0 = -HALF + gz * 40, u = (x - x0) / 40, v = (z - z0) / 40; h = lerp((oH(x0, z0) * (1 - u) + oH(x0 + 40, z0) * u) * (1 - v) + (oH(x0, z0 + 40) * (1 - u) + oH(x0 + 40, z0 + 40) * u) * v, h, smooth(0, 40, e)); }
      H[j * N + i] = h;
    }
  }
  /** Zemin yüksekliği */
  h(x, z) {
    const N = this.N; let u = (x + HALF) / this.cell, v = (z + HALF) / this.cell; u = clamp(u, 0, N - 1.001); v = clamp(v, 0, N - 1.001);
    const i = u | 0, j = v | 0, fx = u - i, fz = v - j, H = this.H, k = j * N + i;
    return (H[k] * (1 - fx) + H[k + 1] * fx) * (1 - fz) + (H[k + N] * (1 - fx) + H[k + N + 1] * fx) * fz;
  }
  normal(x, z, o = [0, 1, 0]) { const e = 1.2, dx = this.h(x + e, z) - this.h(x - e, z), dz = this.h(x, z + e) - this.h(x, z - e), l = 1 / Math.hypot(dx, 2 * e, dz); o[0] = -dx * l; o[1] = 2 * e * l; o[2] = -dz * l; return o; }
  splat(x, z, ny, out) { // toprak, kaya, yeşillik, taş döşeme
    const o = this.o, n = this.n2.fbm(x / 46, z / 46, 3), rd = this.roadD(x, z); let dirt = smooth(.18, .52, n + .02) * (.55 - o.lush * .3) + smooth(4.2, 1.6, rd + n * 1.4), pave = 0;
    for (const f of o.pave || []) { const d = f.w ? Math.max(Math.abs(x - f.x) - f.w, Math.abs(z - f.z) - f.d) : Math.hypot(x - f.x, z - f.z) - f.r; pave = Math.max(pave, smooth(1.5, -1.5, d + n * 2)); dirt = Math.max(dirt, smooth(9, 0, d + n * 5) * .9); }
    out[0] = clamp(dirt); out[1] = smooth(.86, .70, ny + this.n1.at(x / 13, z / 13) * .05); out[2] = clamp(o.lush + n * .55 + .1 * this.n1.at(x / 17, z / 17)); out[3] = pave;
  }
  buildMesh() {
    const N = this.N, g = new THREE.BufferGeometry(), P = new Float32Array(N * N * 3), Nn = new Float32Array(N * N * 3), S = new Float32Array(N * N * 4), ix = new Uint32Array((N - 1) * (N - 1) * 6), t = [0, 1, 0], s = [0, 0, 0, 0];
    const hd = this.hd = new Float32Array(N * N * 4);
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
      const x = -HALF + i * this.cell, z = -HALF + j * this.cell; P[k * 3] = x; P[k * 3 + 1] = this.H[k]; P[k * 3 + 2] = z; this.normal(x, z, t); Nn.set(t, k * 3); this.splat(x, z, t[1], s); S.set(s, k * 4);
      hd[k * 4] = this.H[k]; hd[k * 4 + 1] = clamp((1 - s[0] * 1.15) * (1 - s[1] * 1.6) * (1 - s[3] * 2)) * (1 - this.o.desert * .93); hd[k * 4 + 2] = s[2];
    }
    let q = 0; for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; ix[q++] = a; ix[q++] = a + N; ix[q++] = a + 1; ix[q++] = a + 1; ix[q++] = a + N; ix[q++] = a + N + 1; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('aSp', new THREE.BufferAttribute(S, 4)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingSphere();
    const m = this.mat = this.material(), mesh = this.mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; this.group.add(mesh); this.res.push(g, m);
    // dış halka
    const L = this.oL, M = L.length, P2 = [], N2 = [], S2 = [], I2 = [];
    for (const z of L) for (const x of L) { P2.push(x, this.shaped(x, z), z); const e = 12, dx = this.shaped(x + e, z) - this.shaped(x - e, z), dz = this.shaped(x, z + e) - this.shaped(x, z - e), l = 1 / Math.hypot(dx, 2 * e, dz); N2.push(-dx * l, 2 * e * l, -dz * l); this.splat(x, z, 2 * e * l + .06, s); S2.push(...s); }
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { if (L[i] >= -HALF && L[i + 1] <= HALF && L[j] >= -HALF && L[j + 1] <= HALF) continue; const a = j * M + i; I2.push(a, a + M, a + 1, a + 1, a + M, a + M + 1); }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(N2, 3)); g2.setAttribute('aSp', new THREE.Float32BufferAttribute(S2, 4)); g2.setIndex(I2); const o = new THREE.Mesh(g2, m); o.frustumCulled = false; this.group.add(o); this.res.push(g2);
  }
  material() {
    const o = this.o, hi = Q.terra, m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    this.uSnow = { value: o.snow || 0 }; this.uWet = { value: o.wet || 0 };
    m.onBeforeCompile = sh => {
      fogU(sh); Object.assign(sh.uniforms, { uAl: { value: A.albedo }, uNo: { value: A.normal }, uN: { value: noiseTex() }, uSnow: this.uSnow, uWet: this.uWet, uDes: { value: o.desert || 0 } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSp; varying vec4 vSp; varying vec3 vW; varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSp=aSp; vW=position; vWn=normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray uAl,uNo; uniform sampler2D uN; uniform float uSnow,uWet,uDes; varying vec4 vSp; varying vec3 vW; varying vec3 vWn;
vec3 tNor; float tRou,tAO; vec3 gc; vec3 gn; vec2 dx1,dy1; float fk;
void lay(float w,float l,vec2 uv,float sc,inout vec4 ca,inout vec3 na,vec3 tn){ if(w<.012) return; vec2 a=uv*sc; vec3 c=textureGrad(uAl,vec3(a,l),dx1*sc,dy1*sc).rgb;
 ${hi ? `vec3 c2=textureGrad(uAl,vec3(a*.187+.37,l),dx1*sc*.187,dy1*sc*.187).rgb; vec3 n=textureGrad(uNo,vec3(a,l),dx1*sc,dy1*sc).rgb; vec3 n2=textureGrad(uNo,vec3(a*.187+.37,l),dx1*sc*.187,dy1*sc*.187).rgb;
 c=mix(c,c2,.28+fk*.55); n=mix(n,n2,fk*.7); float ww=w*(.35+n.z*1.3); na+=vec3((n.x*2.-1.),(n.y*2.-1.),n.z)*ww;` : 'float ww=w; na+=vec3(0.,0.,.6)*ww;'} ca+=vec4(c,1.)*ww; }`)
        .replace('#include <color_fragment>', `
 { vec2 uv=vW.xz; dx1=dFdx(uv); dy1=dFdy(uv); float dist=length(vFogW); fk=smoothstep(10.,85.,dist); vec3 N=normalize(vWn);
  vec4 m1=texture2D(uN,uv*.0041), m2=texture2D(uN,uv*.023); float mac=m1.r*.6+m2.g*.4;
  vec4 ca=vec4(0.); vec3 na=vec3(0.); float rock=clamp(vSp.y+smoothstep(.60,.80,m2.r)*smoothstep(.97,.90,N.y)*.8,0.,1.), dirt=clamp(vSp.x+smoothstep(.62,.8,m2.b)*.35,0.,1.)*(1.-rock), pav=vSp.w*(1.-rock), g=max(0.,1.-rock-dirt-pav); dirt*=1.-pav;
  float lush=smoothstep(.30,.70,vSp.z+(m2.g-.5)*.5);
  lay(g*lush,0.,uv,.4167,ca,na,N); lay(g*(1.-lush),1.,uv,.4167,ca,na,N); lay(dirt,2.,uv,.4167,ca,na,N); lay(pav,5.,uv,.4167,ca,na,N);
  if(rock>.012){ vec2 ru=abs(N.x)>abs(N.z)?vec2(vW.z,-vW.y):vec2(vW.x,-vW.y); if(N.y>.80) ru=uv; dx1=dFdx(uv)*1.2; dy1=dFdy(uv)*1.2; lay(rock,3.,ru,.20,ca,na,N); }
  gc=ca.rgb/max(ca.a,.001); na/=max(ca.a,.001);
  gc*=mix(vec3(.74,.80,.72),vec3(1.24,1.16,1.10),mac)*(1.+g*mix(.34,.46,fk));
  if(uDes>.01){ float rp=sin(dot(uv,vec2(5.2,2.1))+m2.r*14.+m1.g*22.); vec3 sd=vec3(.56,.385,.215)*(.86+.24*mac+.05*rp); float k=uDes*(1.-rock*.75)*(1.-pav)*(1.-dirt*.25); gc=mix(gc,sd,k); na.xy=mix(na.xy,vec2(.93,.37)*cos(dot(uv,vec2(5.2,2.1))+m2.r*14.+m1.g*22.)*.16*(1.-fk),k); }
  float alt=smoothstep(190.,330.,vW.y+(m1.g-.5)*160.)*smoothstep(.55,.80,N.y+(mac-.5)*.4); gc=mix(gc,vec3(.74,.78,.84),alt*.9*(1.-uDes));
  float sn=uSnow*smoothstep(.30,.62,N.y*.75+na.z*.18+(mac-.5)*.9+uSnow*.28-.22)*(1.-dirt*.55*(1.-smoothstep(.75,1.,uSnow))); vec3 sc=texture(uAl,vec3(uv*.21,4.)).rgb*(.90+.12*mac); gc=mix(gc,sc,sn);
  na.xy*=mix(1.05,.35,sn)*(1.-fk*.45); float gz=sqrt(max(1.-dot(na.xy*.72,na.xy*.72),.2)); vec3 nl=normalize(vec3(na.x*.72,gz,-na.y*.72)); vec3 Tn=normalize(vec3(N.y,-N.x,0.)),Bn=cross(Tn,N); tNor=normalize(Tn*nl.x+N*nl.y+cross(N,Tn)*-1.*nl.z*-1.);
  tNor=normalize(N+vec3(nl.x,0.,nl.z)); float pd=uWet*smoothstep(.56,.70,m2.g+dirt*.12-na.z*.12)*smoothstep(.985,.998,N.y); gc*=1.-uWet*.38; gc*=1.-pd*.45; tNor=normalize(mix(tNor,vec3(0.,1.,0.),pd));
  tRou=mix(mix(.97,.86,na.z),mix(.55,.06,pd),uWet); tRou=mix(tRou,.75,sn); tAO=mix(.45,1.,smoothstep(.05,.75,na.z+fk*.35)); diffuseColor.rgb=gc; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=tRou;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(tNor,0.)).xyz);')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=tAO; reflectedLight.indirectSpecular*=tAO*.55; reflectedLight.directDiffuse*=mix(.72,1.,tAO);');
    };
    return m;
  }
  buildGrass() {
    if (!Q.grass || this.o.desert > .75 || this.o.snow > .85) return;
    const N = this.N, ht = new THREE.DataTexture(this.hd, N, N, THREE.RGBAFormat, THREE.FloatType); ht.needsUpdate = true; this.res.push(ht);
    const G = [[Q.grass, Q.tier === 'dusuk' ? 34 : 46, .62, .40], [Math.round(Q.grass * .45), Q.tier === 'dusuk' ? 70 : 125, 1.5, .52]]; this.grassU = [];
    G.forEach(([n, size, w, h], gi) => {
      const g = new THREE.InstancedBufferGeometry(), p = [], u = [], ix = []; const K = gi ? 2 : 2;
      for (let q = 0; q < K; q++) { const a = q / K * Math.PI + .3, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, o = p.length / 3; p.push(-c, 0, -s, c, 0, s, c, h, s, -c, h, -s); u.push(0, 0, 1, 0, 1, 1, 0, 1); ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix);
      const r = mulberry(gi + 5), a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = r(); g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
      const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, side: THREE.DoubleSide }), U = { uC: { value: new THREE.Vector3() }, uS: { value: size }, uHt: { value: ht }, uPl: { value: new THREE.Vector3(0, -99, 0) } }; this.grassU.push(U);
      m.onBeforeCompile = sh => {
        fogU(sh); Object.assign(sh.uniforms, U, { uG: { value: A.cards.ot }, uD: { value: A.cards.kuruot }, uN: { value: noiseTex() }, uSnow: this.uSnow, uWet: this.uWet });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aI; uniform vec3 uC,uPl; uniform float uS,uTime; uniform vec2 uWind; uniform highp sampler2D uHt; uniform sampler2D uN; varying vec2 vUv2; varying float vLu,vH2,vMac;`)
          .replace('#include <begin_vertex>', `vec2 wp=uC.xz+mod(aI.xy*uS-uC.xz+uS*.5,vec2(uS))-uS*.5; float dc=length(wp-uC.xz);
  vec2 hq=clamp((wp+${HALF.toFixed(1)})/${this.cell.toFixed(5)},vec2(0.),vec2(${(N - 1.01).toFixed(2)})); ivec2 hi=ivec2(hq); vec2 hf=hq-vec2(hi); vec4 h0=texelFetch(uHt,hi,0),h1=texelFetch(uHt,hi+ivec2(1,0),0),h2=texelFetch(uHt,hi+ivec2(0,1),0),h3=texelFetch(uHt,hi+ivec2(1,1),0); vec4 hh=mix(mix(h0,h1,hf.x),mix(h2,h3,hf.x),hf.y);
  vec4 m1=texture2D(uN,wp*.0041),m2=texture2D(uN,wp*.023); vMac=m1.r*.6+m2.g*.4; float den=hh.y*mix(.35,1.,smoothstep(.36,.60,m2.b+hh.z*.15)); float sc=step(aI.z,den)*(.55+.85*aI.w)*(1.-smoothstep(uS*.36,uS*.49,dc))*${gi ? 'smoothstep(16.,30.,dc)' : '1.'}; if(max(abs(wp.x),abs(wp.y))>${HALF.toFixed(1)}) sc=0.;
  vLu=smoothstep(.34,.66,hh.z+(aI.w-.5)*.5); sc*=mix(1.,.82,vLu); float ca=cos(aI.w*40.),sa=sin(aI.w*40.); vec3 q=position*sc; q.xz=mat2(ca,sa,-sa,ca)*q.xz; float b=uv.y*uv.y; float wn=texture2D(uN,wp*.012-uWind*uTime*.045).r; q.xz+=uWind*(wn-.32)*b*.55*sc; q.y-=b*abs(wn-.4)*.10;
  vec2 pd=wp-uPl.xz; float pl=1.-smoothstep(.5,1.7,length(pd)); q.xz+=normalize(pd+.001)*pl*b*.45; q.y*=1.-pl*.55;
  vec3 transformed=vec3(wp.x+q.x,hh.x+q.y-.03,wp.y+q.z); vUv2=uv; vH2=uv.y;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uG,uD; uniform float uSnow,uWet; varying vec2 vUv2; varying float vLu,vH2,vMac;')
          .replace('#include <color_fragment>', `vec4 ga=texture2D(uG,vUv2),gb=texture2D(uD,vUv2); vec4 gt=vLu>.5?ga:gb; float dd=length(vFogW); if(gt.a<mix(.44,.16,smoothstep(6.,45.,dd))) discard;
  vec3 gcol=gt.rgb*mix(vec3(.74,.80,.72),vec3(1.24,1.16,1.10),vMac)*mix(.72,1.30,vH2); gcol=mix(gcol,vec3(.74,.78,.84),uSnow*smoothstep(.2,.9,vH2)*.8); diffuseColor=vec4(gcol*(1.-uWet*.3),1.);`)
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n { float bk=pow(max(dot(normalize(vFogW),uSunDir),0.),3.); reflectedLight.directDiffuse+=diffuseColor.rgb*uSunFog*bk*vH2*3.; }')
          .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.42,1.,vH2); reflectedLight.indirectSpecular*=.15; reflectedLight.directDiffuse*=mix(.6,1.,vH2);');
      };
      const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.receiveShadow = true; this.group.add(me); this.res.push(g, m);
    });
  }
  blocked(x, z, pad) { for (const f of this.o.flats || []) if (f.clear && Math.hypot(x - f.x, z - f.z) < f.r + pad) return true; for (const f of this.o.keepout || []) if (Math.abs(x - f.x) < f.w + pad && Math.abs(z - f.z) < f.d + pad) return true; return this.roadD(x, z) < 4.5; }
  buildTrees() {
    const o = this.o, r = mulberry(o.seed + 7), kinds = o.kinds || ['mese', 'cam', 'kavak'], near = this.trees = {}, D = o.forest * Q.trees; this.lodT = 0;
    const put = (k, x, z, s, h) => { (near[k] || (near[k] = [])).push({ x, z, y: h === undefined ? this.h(x, z) : h, s, a: r() * TAU }); };
    const n = Math.round(60 + D * 760); let c = 0;
    for (let i = 0; i < n * 7 && c < n; i++) {
      const x = (r() * 2 - 1) * (HALF - 6), z = (r() * 2 - 1) * (HALF - 6), rr = Math.hypot(x, z), cl = this.n2.fbm(x / 85 + 40, z / 85, 3); if (cl < lerp(.22, -.34, D) - smooth(90, 250, rr) * .28 + smooth(110, 30, rr) * .55) continue;
      if (this.blocked(x, z, 5)) continue; const k = kinds[Math.min(kinds.length - 1, Math.floor(clamp(.5 + this.n1.at(x / 60, z / 60) * .9 + (r() - .5) * .3) * kinds.length))]; const s = .72 + r() * .6; put(k, x, z, s); this.colliders.push({ x, z, r: .42 * s }); c++;
    }
    const far = Math.round((90 + 1500 * D) * (Q.tier === 'dusuk' ? .5 : 1)); c = 0;
    for (let i = 0; i < far * 6 && c < far; i++) { const a = r() * TAU, q = HALF * 1.02 + Math.pow(r(), 1.5) * 950, x = Math.cos(a) * q, z = Math.sin(a) * q; if (Math.max(Math.abs(x), Math.abs(z)) < HALF + 8 || this.n2.fbm(x / 210 + 40, z / 210, 3) < lerp(.15, -.38, D)) continue; const k = kinds[Math.floor(r() * kinds.length)]; const h = this.outH(x, z); put(k, x, z, .8 + r() * .7, h); c++; }
    // çalılar
    const nb = Math.round((130 + 210 * (1 - o.lush)) * Q.trees * (1 - o.snow * .6)); for (let i = 0; i < nb; i++) { const x = (r() * 2 - 1) * 290, z = (r() * 2 - 1) * 290; if (!this.blocked(x, z, 2)) put('cali', x, z, .55 + r() * .9); }
    this.lod = {}; const mx = new THREE.Matrix4(), am = archMaterial();
    for (const k in near) {
      const t = treeKit(this.r, k), l = near[k], e = { list: l }; t.mat.userData.snow.value = o.snow || 0; if (t.impMat) t.impMat.userData.snow.value = o.snow || 0;
      const mk = (g, m, dep, cast, cnt) => { const q = new THREE.InstancedMesh(g, m, cnt); q.frustumCulled = false; q.castShadow = cast; q.receiveShadow = true; if (dep) q.customDepthMaterial = dep; q.count = 0; this.group.add(q); return q; };
      const cap = k === 'cali' ? l.length : Math.min(l.length, 170); e.cap = cap; e.leaf = mk(t.leaf, t.mat, t.mat.userData.dep, true, cap); if (t.trunk) e.trunk = mk(t.trunk, am, null, true, cap); if (t.impGeo) e.imp = mk(t.impGeo, t.impMat, t.impMat.userData.dep, true, l.length);
      for (const q of l) q.m = mx.clone().compose(new THREE.Vector3(q.x, q.y - .08, q.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.a), new THREE.Vector3(q.s, q.s * (.9 + (q.a % 1) * .25), q.s));
      this.lod[k] = e;
    }
  }
  outH(x, z) { const L = this.oL, f = v => { let i = 0; while (i < L.length - 2 && L[i + 1] < v) i++; return i; }, i = f(x), j = f(z), u = (x - L[i]) / (L[i + 1] - L[i]), v = (z - L[j]) / (L[j + 1] - L[j]); return (this.shaped(L[i], L[j]) * (1 - u) + this.shaped(L[i + 1], L[j]) * u) * (1 - v) + (this.shaped(L[i], L[j + 1]) * (1 - u) + this.shaped(L[i + 1], L[j + 1]) * u) * v; }
  updateTrees(cx, cz) {
    const R = 62 * Math.sqrt(Q.lod), R2 = R * R;
    for (const k in this.lod) {
      const e = this.lod[k]; let a = 0, b = 0;
      for (const q of e.list) { const d = (q.x - cx) ** 2 + (q.z - cz) ** 2; if (k === 'cali') { if (d < 150 * 150) e.leaf.setMatrixAt(a++, q.m); } else if (d < R2 && a < e.cap) { e.leaf.setMatrixAt(a, q.m); e.trunk.setMatrixAt(a, q.m); a++; } else e.imp.setMatrixAt(b++, q.m); }
      e.leaf.count = a; e.leaf.instanceMatrix.needsUpdate = true; if (e.trunk) { e.trunk.count = a; e.trunk.instanceMatrix.needsUpdate = true; } if (e.imp) { e.imp.count = b; e.imp.instanceMatrix.needsUpdate = true; }
    }
  }
  buildRocks() {
    const o = this.o, r = mulberry(o.seed + 33), am = archMaterial(); am.userData.snow.value = o.snow || 0; am.userData.wet.value = o.wet || 0;
    const n = Math.round((46 + o.hill * 5) * Q.trees), m = new THREE.Matrix4(), e = new THREE.Euler();
    for (let v = 0; v < 3; v++) {
      const g = rockGeo(v * 7 + 2), im = new THREE.InstancedMesh(g, am, n); let c = 0;
      for (let i = 0; i < n * 3 && c < n; i++) { const x = (r() * 2 - 1) * 300, z = (r() * 2 - 1) * 300; if (this.blocked(x, z, 4)) continue; const s = .18 + Math.pow(r(), 4) * 2.4; if (s > .9) this.colliders.push({ x, z, r: s * .85, rock: s }); e.set(r() * .5, r() * TAU, r() * .5); im.setMatrixAt(c++, m.compose(new THREE.Vector3(x, this.h(x, z) + s * .12, z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(s, s * (.7 + r() * .5), s * (.8 + r() * .4)))); }
      im.count = c; im.castShadow = im.receiveShadow = true; im.frustumCulled = false; this.group.add(im); this.res.push(g);
    }
  }
  update(dt, cam, px, py, pz) {
    if (this.grassU) for (const u of this.grassU) { u.uC.value.copy(cam.position); u.uPl.value.set(px, py, pz); }
    this.lodT -= dt; if (this.lodT <= 0) { this.lodT = .5; this.updateTrees(cam.position.x, cam.position.z); }
  }
  dispose() { this.scene.remove(this.group); this.group.traverse(m => { if (m.isInstancedMesh) m.dispose(); }); for (const r of this.res) r.dispose(); }
}
