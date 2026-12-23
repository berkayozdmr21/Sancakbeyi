// Yüzlerce iskeletli birliği birkaç çizim çağrısında çizen katman.
// Kemik matrisleri tek bir float dokuda; her örnek kendi satırını okur.
import * as THREE from 'three';
import { A } from './assets.js';
import { Q } from './core.js';
import { ROW_FLOATS, BONES_PER_ROW, IDENT, RIG, writeBones, writeItem } from './rig.js';

const VPARS = /* glsl */`
attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aBi; attribute vec4 aBw;
attribute float aRow; attribute vec3 aT1; attribute vec3 aT2; attribute vec3 aFx;
uniform highp sampler2D uBones;
varying vec4 vCol; varying vec4 vMat; varying vec3 vBind; varying vec3 vBN; varying vec3 vT; varying vec3 vFx;
mat4 boneAt(float b){ int x=int(b+.5)*3, y=int(aRow+.5); vec4 a=texelFetch(uBones,ivec2(x,y),0),c=texelFetch(uBones,ivec2(x+1,y),0),d=texelFetch(uBones,ivec2(x+2,y),0);
  return mat4(a.x,c.x,d.x,0.,a.y,c.y,d.y,0.,a.z,c.z,d.z,0.,a.w,c.w,d.w,1.); }
mat4 skinM(){ vec3 w=aBw.xyz*step(.004,aBw.xyz); w/=max(w.x+w.y+w.z,.001); mat4 m=boneAt(aBi.x)*w.x; if(w.y>0.)m+=boneAt(aBi.y)*w.y; if(w.z>0.)m+=boneAt(aBi.z)*w.z; return m; }`;

function patchV(sh, bones, dep) {
  sh.uniforms.uBones = bones;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VPARS)
    .replace(dep ? '~' : '#include <beginnormal_vertex>', 'mat4 sk=skinM(); vec3 objectNormal=normalize(mat3(sk)*normal.xyz);')
    .replace('#include <begin_vertex>', `${dep ? 'mat4 sk=skinM();' : ''} vec3 transformed=(sk*vec4(position,1.)).xyz; vBind=position; vBN=normal.xyz; vCol=aCol; vMat=aMat; vFx=aFx;
      float mk=floor(aMat.w*4.+.5); vT=mk<.5?vec3(1.):(mk<1.5?aT1:aT2);`);
}

export class UnitGfx {
  constructor(scene, rows, { shadows = true } = {}) {
    this.rows = rows; this.scene = scene;
    this.data = new Float32Array(BONES_PER_ROW * 3 * 4 * rows);
    this.tex = new THREE.DataTexture(this.data, BONES_PER_ROW * 3, rows, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    const bones = { value: this.tex };
    this.wet = { value: 0 }; this.snow = { value: 0 };
    const mat = this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
    mat.onBeforeCompile = sh => {
      patchV(sh, bones);
      sh.uniforms.uDet = { value: A.detail }; sh.uniforms.uWet = this.wet; sh.uniforms.uSnow = this.snow;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray uDet; uniform float uWet,uSnow;
varying vec4 vCol; varying vec4 vMat; varying vec3 vBind; varying vec3 vBN; varying vec3 vT; varying vec3 vFx;
float dRough,dMetal,dAO; vec2 dN; vec3 dA; vec3 dB;
float hs(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hs(i),hs(i+vec3(1,0,0)),f.x),mix(hs(i+vec3(0,1,0)),hs(i+vec3(1,1,0)),f.x),f.y),mix(mix(hs(i+vec3(0,0,1)),hs(i+vec3(1,0,1)),f.x),mix(hs(i+vec3(0,1,1)),hs(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
        .replace('#include <color_fragment>', `
  int dl=int(vMat.z*16.+.5); vec3 an=abs(vBN); vec2 duv; float sc=dl==2?13.:dl==3?5.2:dl==1?9.:dl==8?4.:7.;
  if(an.z>an.x*.95) duv=vBind.xy; else duv=vBind.zy; if(an.y>max(an.x,an.z)*1.25) duv=vBind.xz;
  vec4 dt=texture(uDet,vec3(duv*sc,float(dl))); dN=(dt.xy-.5)*2.;
  float cav=dl==0?1.:mix(.52,1.08,dt.z); if(dl==8||dl==6) cav=mix(.90,1.05,dt.z);
  vec3 bc=vCol.rgb*vT; bc=bc*bc*(bc*.305306011+.682171111)+bc*.012522878;
  dRough=vMat.x; dMetal=vMat.y; dAO=vCol.a;
  float nz=ns(vBind*7.)*.6+ns(vBind*19.)*.4; bc*=.86+.28*nz; bc*=cav; dRough=clamp(dRough*mix(1.12,.90,dt.z)+(nz-.5)*.16,.24,1.);
  float dust=vFx.y*smoothstep(1.35,.0,vBind.y)*smoothstep(.25,.75,nz+.25); bc=mix(bc,vec3(.30,.235,.16),dust*.75); dRough=mix(dRough,.95,dust); dMetal*=1.-dust*.8;
  float bl=vFx.x*smoothstep(.70-vFx.x*.42,.78-vFx.x*.30,ns(vBind*9.+vFx.z*7.)*.7+ns(vBind*31.)*.3); bc=mix(bc,vec3(.115,.007,.005),bl*.92); dRough=mix(dRough,.28,bl*.8); dMetal*=1.-bl*.7;
  dRough=mix(dRough,dRough*.45,uWet); bc*=1.-uWet*.28;
  diffuseColor.rgb=bc;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=dRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=dMetal;')
        .replace('#include <normal_fragment_maps>', `
  { vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(duv),s1=dFdy(duv); vec3 N=normal; vec3 q1p=cross(q1,N),q0p=cross(N,q0);
    vec3 T=q1p*s0.x+q0p*s1.x,B=q1p*s0.y+q0p*s1.y; float im=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); normal=normalize(N+(T*dN.x+B*dN.y)*im*(gl_FrontFacing?1.:-1.)); }
  if(uSnow>0.){ float up=dot(normalize((vec4(normal,0.)*viewMatrix).xyz),vec3(0.,1.,0.)); float s=uSnow*smoothstep(.55,.85,up+nz*.25-.1); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),s); metalnessFactor*=1.-s; roughnessFactor=mix(roughnessFactor,.8,s); }`)
        .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse*=dAO; reflectedLight.indirectSpecular*=dAO*dAO*cav; reflectedLight.directDiffuse*=mix(.62,1.,dAO); reflectedLight.directSpecular*=mix(.3,1.,dAO*cav); { float sm=max(reflectedLight.directSpecular.r,max(reflectedLight.directSpecular.g,reflectedLight.directSpecular.b)); reflectedLight.directSpecular*=1./(1.+max(sm-1.2,0.)*.55); }
  { float fz=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.); if(dl==1||dl==8||dl==5) reflectedLight.indirectDiffuse*=1.+fz*1.1; }`);
    };
    const dep = this.dep = new THREE.MeshDepthMaterial();
    dep.onBeforeCompile = sh => patchV(sh, bones, true);
    this.draws = {}; this.shadows = shadows;
  }
  draw(name, lod) {
    const k = name + lod; let d = this.draws[k];
    if (d) return d;
    const src = A.meshes[name]; if (!src) throw new Error('Model yok: ' + name);
    const g0 = src[Math.min(lod, src.length - 1)], g = new THREE.InstancedBufferGeometry();
    g.index = g0.index; for (const a in g0.attributes) g.setAttribute(a, g0.attributes[a]);
    const n = this.rows, mk = (s, c) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(n * c), c); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(s, b); return b; };
    d = { row: mk('aRow', 1), t1: mk('aT1', 3), t2: mk('aT2', 3), fx: mk('aFx', 3), n: 0 };
    const m = d.mesh = new THREE.Mesh(g, this.mat); m.customDepthMaterial = this.dep; m.frustumCulled = false; m.castShadow = this.shadows && lod < 3; m.receiveShadow = true; m.matrixAutoUpdate = false;
    this.scene.add(m); this.draws[k] = d;
    return d;
  }
  begin() { for (const k in this.draws) this.draws[k].n = 0; }
  add(name, lod, row, t1, t2, fx) {
    const d = this.draw(name, lod), i = d.n++;
    d.row.array[i] = row;
    d.t1.array.set(t1, i * 3); d.t2.array.set(t2, i * 3); d.fx.array.set(fx, i * 3);
  }
  end() {
    for (const k in this.draws) {
      const d = this.draws[k], g = d.mesh.geometry; g.instanceCount = d.n; d.mesh.visible = d.n > 0;
      if (d.n) for (const a of [d.row, d.t1, d.t2, d.fx]) { a.clearUpdateRanges(); a.addUpdateRange(0, d.n * a.itemSize); a.needsUpdate = true; }
    }
    this.tex.needsUpdate = true;
  }
  pose(row, P, m, s = 1) {
    const o = row * ROW_FLOATS; writeBones(P.rig, P, m, s, this.data, o);
    if (P.kind === 'human') { writeItem(m, s, this.data, o + 15 * 12, P.w, 0); writeItem(m, s, this.data, o + 16 * 12, P.w, 9); writeItem(m, s, this.data, o + 17 * 12, P.w, 18); }
  }
  ragdoll(row, P, keepItems = true) { writeBones(P.rig, P, IDENT, 1, this.data, row * ROW_FLOATS); void keepItems; }
  item(row, slot, arr12) { this.data.set(arr12, row * ROW_FLOATS + (15 + slot) * 12); }
  getItem(row, slot, out) { const o = row * ROW_FLOATS + (15 + slot) * 12; for (let i = 0; i < 12; i++) out[i] = this.data[o + i]; return out; }
  dispose() { for (const k in this.draws) { this.scene.remove(this.draws[k].mesh); this.draws[k].mesh.geometry.dispose(); } this.draws = {}; this.tex.dispose(); this.mat.dispose(); this.dep.dispose(); }
}
export const lodFor = d => { const k = Q.lod || 1; return d < 13 * k ? 0 : d < 42 * k ? 1 : 2; };
export { RIG };
