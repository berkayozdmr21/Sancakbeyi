// Gökyüzü, güneş, sis, hava durumu ve görüntü sonrası işleme.
import * as THREE from 'three';
import { SunLight } from '../vendor/SunLight.js';
import { Q, clamp, lerp, mulberry, smooth } from './core.js';

// ---- Güneşe duyarlı sis (tüm malzemelere işler)
export const FOGU = { uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunFog: { value: new THREE.Color(0, 0, 0) }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2(.8, .3) } };
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogW = mvPosition.xyz * mat3(viewMatrix);\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vFogW; uniform float fogDensity; uniform vec3 uSunDir; uniform vec3 uSunFog;\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 { float fd=length(vFogW); vec3 fdir=vFogW/max(fd,.001); float ft=1.-exp(-pow(fogDensity*fd,1.35)); float sa=max(dot(fdir,uSunDir),0.);
   gl_FragColor.rgb=mix(gl_FragColor.rgb, fogColor+uSunFog*(pow(sa,6.)*.7+pow(sa,40.)*.6), ft); }
#endif`;
THREE.ShaderChunk.opaque_fragment += '\n if(!(gl_FragColor.r+gl_FragColor.g+gl_FragColor.b<1.e5)) gl_FragColor.rgb=vec3(0.); gl_FragColor.rgb=clamp(gl_FragColor.rgb,vec3(0.),vec3(9.));';
export function fogU(sh) { sh.uniforms.uSunDir = FOGU.uSunDir; sh.uniforms.uSunFog = FOGU.uSunFog; sh.uniforms.uTime = FOGU.uTime; sh.uniforms.uWind = FOGU.uWind; }

function tileNoise(S, seed) {
  const d = new Uint8Array(S * S * 4), r = mulberry(seed), ch = [[3, 6], [5, 6], [8, 5], [16, 4]];
  ch.forEach(([base, oct], c) => {
    const f = new Float32Array(S * S); let a = 1, tot = 0;
    for (let o = 0; o < oct; o++) {
      const n = base << o; if (n > S / 2) break;
      const g = new Float32Array(n * n * 2); for (let i = 0; i < n * n; i++) { const t = r() * 6.2832; g[i * 2] = Math.cos(t); g[i * 2 + 1] = Math.sin(t); }
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S * n, v = y / S * n, X = u | 0, Y = v | 0, fx = u - X, fy = v - Y, X1 = (X + 1) % n, Y1 = (Y + 1) % n, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        const G = (i, j, dx, dy) => { const k = (j * n + i) * 2; return g[k] * dx + g[k + 1] * dy; };
        f[y * S + x] += a * ((G(X, Y, fx, fy) * (1 - sx) + G(X1, Y, fx - 1, fy) * sx) * (1 - sy) + (G(X, Y1, fx, fy - 1) * (1 - sx) + G(X1, Y1, fx - 1, fy - 1) * sx) * sy);
      }
      tot += a; a *= .52;
    }
    for (let i = 0; i < S * S; i++) d[i * 4 + c] = clamp(f[i] / tot * 1.7 + .5) * 255;
  });
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
let NT = null;
export const noiseTex = () => NT || (NT = tileNoise(256, 7));

const SKYF = /* glsl */`
varying vec3 vD; uniform vec3 uZen,uHor,uSunC,uSunH,uGround,uSunDir; uniform float uCov,uDisc,uTime,uNight,uDark; uniform sampler2D uN;
float cl(vec2 p){ float a=texture2D(uN,p*.055+uTime*.00035).r, b=texture2D(uN,p*.21+uTime*.0009).g, c=texture2D(uN,p*.83).b; return a*.62+b*.28+c*.10; }
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.), mu=max(dot(d,uSunDir),0.);
 float h=pow(1.-y,4.2); vec3 c=mix(uZen,uHor,h); c=mix(c,uSunH,pow(mu,3.)*pow(1.-y,3.)*.75);
 c+=uSunC*(pow(mu,10.)*.045+pow(mu,90.)*.12)*(1.-uCov*.7);
 if(uNight>.01){ vec3 q=floor(d*170.); float s=fract(sin(dot(q,vec3(12.98,78.23,37.71)))*43758.5); c+=vec3(.8,.9,1.)*step(.9972,s)*uNight*.5*smoothstep(.02,.3,d.y); }
 float disc=smoothstep(.99985,.99994,dot(d,uSunDir))*uDisc;
 if(d.y>.0){ vec2 p=d.xz/(d.y+.10)*2.2; float n=cl(p); float th=mix(.70,.20,uCov); float a=smoothstep(th,th+.24,n)*smoothstep(.0,.13,d.y);
  float n2=cl(p+uSunDir.xz*.30); float lit=clamp(.55+(n-n2)*3.2,0.,1.); float dens=smoothstep(th,th+.5,n);
  vec3 dk=mix(uHor,uZen,.35)*.62+uSunC*.035, lt=uHor*.55+uSunC*.26; vec3 cc=mix(dk,lt,lit*(1.-dens*.62)); cc=mix(cc,cc*.52,uDark*dens); cc+=uSunC*pow(mu,18.)*(1.-dens)*.40;
  c=mix(c,cc,a*.93); disc*=1.-a;
  float ci=smoothstep(.50,.9,texture2D(uN,vec2(p.x*.10+p.y*.03,p.y*.022)+.3).a)*.30*(1.-uCov)*smoothstep(.05,.4,d.y); c=mix(c,uHor*.7+uSunC*.16,ci*(1.-a)); }
 c+=uSunC*disc*22.;
 c=mix(c,uGround,smoothstep(.0,-.06,d.y));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

//            yükselti, zenit, ufuk, güneş rengi, şiddet
const PAL = [
  [-14, [.0030, .0060, .017], [.010, .018, .038], [.42, .55, .88], .85],
  [-5, [.012, .022, .060], [.10, .075, .10], [.45, .40, .55], .35],
  [0, [.045, .075, .17], [.52, .27, .17], [1, .42, .16], 1.1],
  [6, [.085, .16, .34], [.78, .52, .34], [1, .60, .30], 3.0],
  [18, [.085, .21, .48], [.62, .64, .62], [1, .82, .60], 4.0],
  [55, [.060, .185, .50], [.46, .63, .82], [1, .945, .86], 4.6],
];
export class Env {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene;
    this.u = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSunH: { value: new THREE.Color() }, uGround: { value: new THREE.Color(.2, .17, .12) }, uSunDir: FOGU.uSunDir, uCov: { value: .4 }, uDisc: { value: 1 }, uTime: FOGU.uTime, uNight: { value: 0 }, uDark: { value: 0 }, uN: { value: noiseTex() } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: SKYF });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(500, 3), m); this.dome.frustumCulled = false; this.dome.renderOrder = -1000;
    scene.add(this.dome);
    this.sky2 = new THREE.Scene(); this.sky2.add(new THREE.Mesh(this.dome.geometry, m));
    this.sun = new SunLight(0xffffff, 3); this.sun.castShadow = true; scene.add(this.sun);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x554433, .0); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xffffff, .001);
    this.pm = new THREE.PMREMGenerator(renderer);
    this.exposure = 1; this.wet = 0;
    this.shadowCfg(Q.shadow, Q.shadowR * 2.1);
  }
  shadowCfg(size, far) { const s = this.sun.shadow; if (s.map) { s.map.dispose(); s.map = null; } s.mapSize.set(size, size); s.camera.near = .5; s.camera.far = far; s.bias = -.0004; s.normalBias = .035; s.radius = Q.tier === 'dusuk' ? 1 : 1.6; }
  /** hour 0-24, w: acik|bulutlu|kapali|yagmur|kar|sis */
  set({ hour = 10, weather = 'acik', fog = .00052, lat = .62, ground = [.22, .18, .12], az = .6, bake = true }) {
    const a = (hour - 12) / 12 * Math.PI; let el = Math.asin(clamp(Math.cos(a) * lat + .18, -1, 1)); const night = el < -.06;
    const elD = el * 57.3, dirEl = night ? .75 : Math.max(el, .035), azA = night ? .9 : a * .95 + az;
    const sd = FOGU.uSunDir.value.set(Math.sin(azA) * Math.cos(dirEl), Math.sin(dirEl), Math.cos(azA) * Math.cos(dirEl)).normalize();
    let i = 0; while (i < PAL.length - 2 && elD > PAL[i + 1][0]) i++;
    const A = PAL[i], B = PAL[i + 1], t = clamp((elD - A[0]) / (B[0] - A[0])), mx = k => A[k].map((v, q) => lerp(v, B[k][q], t));
    let zen = mx(1), hor = mx(2), sc = mx(3), si = lerp(A[4], B[4], t);
    const W = { acik: [.34, 0, 1], bulutlu: [.62, .25, .82], kapali: [.95, .85, .22], yagmur: [1, 1, .12], kar: [1, .8, .22], sis: [.8, .75, .28] }[weather] || [.4, 0, 1];
    const lum = (hor[0] + hor[1] + hor[2]) / 3 * .85, gy = [.93, .98, 1.04], dk = weather === 'yagmur' ? .55 : .8;
    zen = zen.map((v, q) => lerp(v, lum * gy[q] * dk, W[1] * .85)); hor = hor.map((v, q) => lerp(v, lum * gy[q] * (dk + .15), W[1] * .85)); si *= night ? Math.max(W[2], .55) : W[2];
    const u = this.u; u.uZen.value.setRGB(...zen); u.uHor.value.setRGB(...hor); u.uSunC.value.setRGB(...sc).multiplyScalar(si); u.uSunH.value.setRGB(hor[0] * .6 + sc[0] * si * .16, hor[1] * .6 + sc[1] * si * .16, hor[2] * .6 + sc[2] * si * .16);
    u.uCov.value = W[0]; u.uDark.value = W[1]; u.uNight.value = clamp((-elD - 2) / 8) * (1 - W[1]); u.uGround.value.setRGB(...ground.map((v, q) => v * (hor[q] * .8 + sc[q] * si * .12)));
    this.sun.color.setRGB(...sc); this.sun.intensity = si; this.sun.position.copy(sd);
    this.fogD = fog * (weather === 'sis' ? 6 : weather === 'yagmur' ? 2.4 : weather === 'kar' ? 2.8 : weather === 'kapali' ? 1.5 : 1);
    this.scene.fog.density = this.fogD; this.scene.fog.color.setRGB(...hor.map((v, q) => v * .80 + zen[q] * .16)); FOGU.uSunFog.value.setRGB(...sc).multiplyScalar(si * .11 * (1 - W[1]));
    this.night = clamp((-elD - 1) / 8); this.dusk = smooth(16, 2, elD) * (1 - this.night);
    this.exposure = lerp(1.04, 4.6, this.night) * lerp(1, 1.22, W[1]);
    this.scene.environmentIntensity = lerp(1.12, 2.1, this.night) * lerp(1, 1.12, W[1]);
    this.wet = weather === 'yagmur' ? 1 : 0; this.weather = weather; this.lum = (hor[0] + hor[1] + hor[2] + zen[0] + zen[1] + zen[2]) / 6;
    if (bake) this.bake();
  }
  bake() { this.lumB = this.lum; this.u.uDisc.value = 0; const o = this.rt; this.rt = this.pm.fromScene(this.sky2, 0, .1, 2000); this.scene.environment = this.rt.texture; o?.dispose(); this.u.uDisc.value = 1; }
  update(dt) { FOGU.uTime.value += dt; }
  dispose() { this.rt?.dispose(); this.pm.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); this.sun.dispose(); }
}

// ================================================================ SON İŞLEME
const FSV = 'varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
export class Post {
  constructor(renderer) {
    this.r = renderer; this.scale = 1; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.quad);
    const mk = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FSV, fragmentShader: f, depthTest: false, depthWrite: false, toneMapped: false });
    this.down = mk({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0 } }, `varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float k;
      vec3 s(vec2 o){ return clamp(texture2D(t,v+o*px).rgb,vec3(0.),vec3(24.)); }
      void main(){ vec3 c=s(vec2(0.))*.25+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625;
      if(k>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.2,l); } gl_FragColor=vec4(c,1.); }`);
    this.up = mk({ t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, w: { value: .8 } }, `varying vec2 v; uniform sampler2D t,b; uniform vec2 px; uniform float w;
      void main(){ vec3 c=texture2D(t,v).rgb*.25; for(int i=0;i<4;i++){ float a=float(i)*1.5708+.785; c+=texture2D(t,v+vec2(cos(a),sin(a))*px*1.4).rgb*.1875; } gl_FragColor=vec4(texture2D(b,v).rgb+c*w,1.); }`);
    this.fin = mk({ t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, ex: { value: 1 }, bl: { value: .055 }, tm: { value: 0 }, hurt: { value: 0 }, warm: { value: 0 }, sat: { value: 1 }, slow: { value: 0 } }, `varying vec2 v; uniform sampler2D t,b; uniform vec2 px; uniform float ex,bl,tm,hurt,warm,sat,slow;
      vec3 aces(vec3 x){ const mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); const mat3 o=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x=a*x; x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(o*x,0.,1.); }
      void main(){ vec3 c=texture2D(t,v).rgb; vec3 n=(texture2D(t,v+vec2(px.x,0.)).rgb+texture2D(t,v-vec2(px.x,0.)).rgb+texture2D(t,v+vec2(0.,px.y)).rgb+texture2D(t,v-vec2(0.,px.y)).rgb)*.25;
       vec3 d=c-n; c+=clamp(d*.40,-c*.11,c*.13+.01); c=max(c,0.); c+=texture2D(b,v).rgb*bl;
       c*=ex*1.42; c=aces(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,sat*(1.06-hurt*.55));
       c=mix(c,c*vec3(1.035,1.0,.95),.5+warm*.5); c=c+(vec3(.012,.018,.030))*(1.-l)*(1.-l);
       vec2 q=v-.5; float vg=dot(q,q); c*=1.-vg*(.62+slow*.5); c=mix(c,vec3(.32,.01,.0),hurt*smoothstep(.10,.55,vg));
       c=mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c));
       float g=fract(sin(dot(gl_FragCoord.xy+tm,vec2(12.9898,78.233)))*43758.5453); c+=(g-.5)*.016; gl_FragColor=vec4(c,1.); }`);
  }
  size(w, h) {
    this.W = w; this.H = h; this.free(); if (!Q.post) return;
    const o = { type: THREE.HalfFloatType, depthBuffer: true, samples: Q.msaa };
    this.rt = new THREE.WebGLRenderTarget(w, h, o); this.m = []; let a = w, b = h;
    for (let i = 0; i < 5; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.m.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
    this.n = this.m.map(x => new THREE.WebGLRenderTarget(x.width, x.height, { type: THREE.HalfFloatType, depthBuffer: false }));
  }
  free() { this.rt?.dispose(); this.m?.forEach(x => x.dispose()); this.n?.forEach(x => x.dispose()); this.rt = null; }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.sc, this.cam); }
  render(scene, cam, exposure) {
    const r = this.r;
    if (!Q.post || !this.rt) { r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = exposure * .86; r.setRenderTarget(null); r.render(scene, cam); return; }
    r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(this.rt); r.render(scene, cam);
    let src = this.rt.texture, w = this.W, h = this.H;
    this.m.forEach((x, i) => { this.down.uniforms.t.value = src; this.down.uniforms.px.value.set(1 / w, 1 / h); this.down.uniforms.k.value = i ? 0 : 1; this.pass(this.down, x); src = x.texture; w = x.width; h = x.height; });
    for (let i = this.m.length - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = i === this.m.length - 2 ? this.m[i + 1].texture : this.n[i + 1].texture; u.b.value = this.m[i].texture; u.px.value.set(1 / this.m[i + 1].width, 1 / this.m[i + 1].height); this.pass(this.up, this.n[i]); }
    const f = this.fin.uniforms; f.t.value = this.rt.texture; f.b.value = this.n[0].texture; f.px.value.set(1 / this.W, 1 / this.H); f.ex.value = exposure; f.tm.value = (f.tm.value + 1.37) % 100;
    this.pass(this.fin, null);
  }
}
