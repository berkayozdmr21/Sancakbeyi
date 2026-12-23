// Model, doku dizisi ve yaprak kartlarının yüklenmesi.
import * as THREE from 'three';
import { Q } from './core.js';
import { initRigs } from './rig.js';

export const A = { meshes: {}, albedo: null, normal: null, cards: {}, detail: null, map: {} };
export const LAYERS = ['cim', 'bozkir', 'toprak', 'kaya', 'kar', 'cakil', 'duvar', 'kiremit', 'ahsap', 'siva'];
export const LY = Object.fromEntries(LAYERS.map((n, i) => [n, i]));

const b64 = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer); };

function decode(m) {
  const g = new THREE.BufferGeometry(), p = b64(m.p, Uint16Array), pos = new Float32Array(m.n * 3), nr = b64(m.nr, Int8Array), nrm = new Int8Array(m.n * 4);
  for (let i = 0; i < m.n; i++) for (let k = 0; k < 3; k++) { pos[i * 3 + k] = m.lo[k] + p[i * 4 + k] / 65535 * m.ext[k]; nrm[i * 4 + k] = nr[i * 4 + k]; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
  g.setAttribute('aCol', new THREE.BufferAttribute(b64(m.c, Uint8Array), 4, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(b64(m.m, Uint8Array), 4, true));
  g.setAttribute('aBi', new THREE.BufferAttribute(b64(m.bi, Uint8Array), 4, false));
  g.setAttribute('aBw', new THREE.BufferAttribute(b64(m.bw, Uint8Array), 4, true));
  g.setIndex(new THREE.BufferAttribute(b64(m.i, Uint16Array), 1));
  return g;
}

function img(url) {
  return new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('Yüklenemedi: ' + url)); i.src = url; });
}
export async function tex(url, srgb = true) {
  const t = new THREE.Texture(await img(url));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
export async function pixels(url) {
  const i = await img(url), c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
  const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); x.drawImage(i, 0, 0);
  return { w: i.width, h: i.height, d: x.getImageData(0, 0, i.width, i.height).data };
}

async function arrayTex(suffix, srgb, size, onStep) {
  const n = LAYERS.length, data = new Uint8Array(size * size * 4 * n), c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true });
  await Promise.all(LAYERS.map(async (nm, i) => {
    const im = await img(`assets/tex/${nm}_${suffix}.jpg`);
    x.drawImage(im, 0, 0, size, size);
    data.set(x.getImageData(0, 0, size, size).data, i * size * size * 4);
    onStep();
  }));
  const t = new THREE.DataArrayTexture(data, size, size, n);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Q.tier === 'dusuk' ? 2 : 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// Zırh, zincir, kumaş, deri... ayrıntı katmanları: rg = eğim, b = yükseklik/örtme
function detailTex() {
  const S = 128, L = 10, d = new Uint8Array(S * S * 4 * L), h = new Float32Array(S * S);
  const T = Math.PI * 2, fr = x => x - Math.floor(x);
  const hash = (a, b) => fr(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
  const vn = (x, y, p) => { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, s = t => t * t * (3 - 2 * t), H = (a, b) => hash(((a % p) + p) % p, ((b % p) + p) % p); return (H(X, Y) * (1 - s(u)) + H(X + 1, Y) * s(u)) * (1 - s(v)) + (H(X, Y + 1) * (1 - s(u)) + H(X + 1, Y + 1) * s(u)) * s(v); };
  const F = [
    () => .7,
    (u, v) => .55 + .25 * Math.abs(Math.sin(u * T * 16)) * (Math.sin(v * T * 16) > 0 ? 1 : .5) + .2 * Math.abs(Math.sin(v * T * 16)) + .15 * vn(u * 8, v * 8, 8) - .1,
    (u, v) => { let m = 0; const n = 8; for (let k = 0; k < 2; k++) { const x = fr(u * n + k * .5) - .5, y = fr(v * n + k * .5) - .5, r = Math.hypot(x, y); m = Math.max(m, 1 - Math.abs(r - .36) / .15); } return Math.max(0, m); },
    (u, v) => { const n = 5, m = 4, row = Math.floor(v * m), x = fr(u * n + (row & 1) * .5), y = fr(v * m); const ex = Math.min(x, 1 - x) / .10, ey = Math.min(y / .08, (1 - y) / .16); let b = Math.min(1, ex) * Math.min(1, ey); b *= .75 + .25 * Math.sin(x * Math.PI) + .12 * y; const r = Math.hypot(x - .5, (y - .80) * 1.25); if (r < .07) b = 1; else if (r < .10) b *= .6; return b; },
    (u, v) => .5 + .35 * vn(u * 16, v * 16, 16) + .25 * vn(u * 32, v * 32, 32) - .12 * (vn(u * 6, v * 6, 6) > .7 ? 1 : 0),
    (u, v) => .35 + .45 * vn(u * 48, v * 4, 48) + .25 * vn(u * 24, v * 3, 24),
    (u, v) => .6 + .2 * vn(u * 40, v * 40, 40) + .15 * vn(u * 20, v * 20, 20),
    (u, v) => .5 + .3 * vn(u * 24, v * 3, 24) + .2 * Math.sin((u * 10 + vn(u * 4, v * 2, 4)) * T),
    (u, v) => .45 + .30 * vn(u * 64, v * 12, 64) + .22 * vn(u * 32, v * 8, 32),
    (u, v) => .6 + .14 * vn(u * 6, v * 64, 64) + .2 * vn(u * 9, v * 9, 9) - .25 * (vn(u * 20 + 3, v * 20, 20) > .86 ? 1 : 0),
  ];
  const amp = [0, .5, 1.3, 2.0, .7, .9, .25, .7, .5, .28];
  F.forEach((f, l) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = f(x / S, y / S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const gx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * amp[l], gy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * amp[l], o = (l * S * S + y * S + x) * 4;
      d[o] = Math.max(0, Math.min(255, 128 - gx * 127)); d[o + 1] = Math.max(0, Math.min(255, 128 - gy * 127)); d[o + 2] = Math.max(0, Math.min(255, h[y * S + x] * 255)); d[o + 3] = 255;
    }
  });
  const t = new THREE.DataArrayTexture(d, S, S, L);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export async function loadAll(progress) {
  let n = 0; const tot = LAYERS.length * 2 + 5 + 4;
  const step = () => progress(++n / tot);
  const models = fetch('assets/models.json').then(r => { if (!r.ok) throw new Error('Modeller yüklenemedi'); return r.json(); }).then(d => {
    initRigs(d.rig);
    for (const [k, l] of Object.entries(d.meshes)) A.meshes[k] = l.map(decode);
    for (const g of A.meshes.ok_el) g.translate(0, 0, -.165);
    step();
  });
  const cards = ['yaprak', 'cam', 'ot', 'kuruot', 'cali'].map(async k => { const t = await tex(`assets/tex/${k}.webp`); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; A.cards[k] = t; step(); });
  A.detail = detailTex();
  const mp = async () => {
    const [c, nn, h, m, j] = await Promise.all([tex('assets/map/renk.jpg'), tex('assets/map/normal.jpg', false), pixels('assets/map/yukselti.png'), pixels('assets/map/maske.png'), fetch('assets/map/harita.json').then(r => r.json())]);
    c.anisotropy = nn.anisotropy = 8; Object.assign(A.map, { color: c, normal: nn, h, m, info: j }); step(); step(); step();
  };
  await Promise.all([models, ...cards, mp(), arrayTex('a', true, Q.tex, step).then(t => A.albedo = t), arrayTex('n', false, Q.tex, step).then(t => A.normal = t)]);
}
