// Beylik damgaları ve sancaklar. Aynı çizimler arayüzde, haritada ve savaş alanında kullanılır.
import * as THREE from 'three';
import { FOGU, fogU } from './env.js';

// 100x100 kutuda çizgi damgalar (stroke)
export const DAMGA = [
  'M50 16V84M26 34Q50 58 74 34M30 84H70',                         // ok-yay
  'M66 22A32 32 0 1 0 66 78A25 25 0 1 1 66 22M74 50h.1',          // hilal
  'M20 70Q34 30 50 52Q66 30 80 70M50 52V84',                      // kanat
  'M50 14L82 50L50 86L18 50ZM50 36L64 50L50 64L36 50Z',           // baklava
  'M22 78V40L50 18L78 40V78M40 78V56H60V78',                      // burç
  'M50 86V44M50 44Q22 44 24 16Q46 18 50 44M50 44Q78 44 76 16Q54 18 50 44', // filiz
  'M18 62Q30 44 42 62T66 62T86 58M18 44Q30 26 42 44T66 44T86 40', // dalga
  'M50 50m-30 0a30 30 0 1 0 60 0a30 30 0 1 0-60 0M50 20V80M20 50H80', // güneş
  'M28 82L28 30Q28 16 42 16M72 82L72 30Q72 16 58 16M28 54H72',    // koçbaşı
  'M50 14L60 40L88 40L66 57L74 84L50 68L26 84L34 57L12 40L40 40Z', // yıldız
  'M20 80L50 20L80 80M34 56H66M50 20V80',                         // çadır
  'M24 24L76 76M76 24L24 76M50 14V30M50 70V86',                   // çapraz kılıç
  'M16 72L38 30L52 54L62 40L84 72Z',                              // dağ
  'M50 18C78 36 78 64 50 84C22 64 22 36 50 18M50 34V84',          // yaprak
];
export const damgaSVG = (i, col, bg, s = 40, extra = '') => `<svg class="damga" width="${s}" height="${s}" viewBox="0 0 100 100" aria-hidden="true" ${extra}>${bg ? `<path d="M8 6H92V62Q92 84 50 97Q8 84 8 62Z" fill="${bg}"/>` : ''}<path transform="translate(50 47) scale(.62) translate(-50 -50)" d="${DAMGA[i % DAMGA.length]}" fill="none" stroke="${col}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const hex3 = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
/** Birlik shader'ı sRGB tint bekler */
export const tintOf = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

const TX = new Map();
export function flagTexture(i, bg, fg) {
  const k = i + bg + fg; if (TX.has(k)) return TX.get(k);
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 160);
  for (let y = 0; y < 160; y += 2) { g.fillStyle = `rgba(0,0,0,${.03 + .05 * Math.random()})`; g.fillRect(0, y, 256, 1); }
  for (let x = 0; x < 256; x += 2) { g.fillStyle = `rgba(255,255,255,${.04 * Math.random()})`; g.fillRect(x, 0, 1, 160); }
  g.strokeStyle = fg; g.lineWidth = 7; g.globalAlpha = .85; g.strokeRect(9, 9, 260, 142); g.globalAlpha = 1;
  g.save(); g.translate(62, 26); g.scale(1.08, 1.08); g.lineWidth = 8.5; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(DAMGA[i % DAMGA.length])); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; TX.set(k, t); return t;
}
/** Dalgalanan sancak. w,h metre; kökü direğin tepesi, +x yönünde uçar */
export function flag(i, bg, fg, w = 2.4, h = 1.5, swallow = true) {
  const g = new THREE.PlaneGeometry(w, h, 14, 5); g.translate(w / 2, -h / 2, 0);
  const m = new THREE.MeshStandardMaterial({ map: flagTexture(i, bg, fg), side: THREE.DoubleSide, roughness: .85, metalness: 0 });
  m.onBeforeCompile = sh => {
    fogU(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vFo;')
      .replace('#include <begin_vertex>', `vec3 transformed=position; float k=uv.x; float fz=uTime*5.2-k*7.5+modelMatrix[3].x*.7; transformed.z+=(sin(fz)*.17+sin(fz*1.7+uv.y*2.)*.06)*k*${(h * .9).toFixed(2)}; transformed.y-=k*k*${(h * .20).toFixed(3)}+sin(fz*.7)*.05*k; transformed.x*=.94; vFo=cos(fz)*k;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFo;')
      .replace('#include <map_fragment>', `${swallow ? 'if(vMapUv.x>.80+abs(vMapUv.y-.5)*.4) discard;' : ''}
#include <map_fragment>\n diffuseColor.rgb*=1.+vFo*.22;`);
  };
  const me = new THREE.Mesh(g, m); me.castShadow = true; me.rotation.y = -Math.atan2(FOGU.uWind.value.y, FOGU.uWind.value.x); return me;
}
