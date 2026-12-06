// Instanced balloon rendering (owner: lead). All non-blimp balloons = 1 instanced draw (+ outline + shadow + regrow hearts).
import * as THREE from 'three';
import type { World, Balloon } from '../sim/world';
import { BALLOONS } from '../sim/balloons';
import type { BalloonType } from '../sim/types';
import { buildBalloonGeometry, buildBalloonDecalGeometry, buildBlimpModel } from './models';
import { outlineMaterialRelative, outlineGeometry, residentAnchor } from './renderer';

const CAP = 4096;
const KIND: Partial<Record<BalloonType, number>> = { zebra: 1, rainbow: 2, ceramic: 3, lead: 4, white: 5, black: 6 };
const BLIMP_POOL: Partial<Record<BalloonType, number>> = { hauler: 48, bruiser: 20, colossus: 12, phantom: 40, leviathan: 4, boss: 2 };

export class BalloonLayer {
  readonly group = new THREE.Group();
  private shields: THREE.Mesh[] = [];
  private shieldMat!: THREE.MeshBasicMaterial;
  private shieldsUsed = 0;
  private mesh: THREE.InstancedMesh;
  private outline: THREE.InstancedMesh;
  private shadow: THREE.InstancedMesh;
  private hearts: THREE.InstancedMesh;
  private info: THREE.InstancedBufferAttribute;
  private uCB = { value: 0 };
  private blimps = new Map<BalloonType, { meshes: THREE.Mesh[]; outlines: THREE.Mesh[]; geos: THREE.BufferGeometry[]; ogeos: THREE.BufferGeometry[]; used: number }>();
  private barBg: THREE.InstancedMesh;
  private barFg: THREE.InstancedMesh;
  private time = 0;
  private col = new THREE.Color();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private camera: THREE.Camera) {
    const geo = buildBalloonGeometry();
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    this.info.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aInfo', this.info);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.0 });
    const uCB = this.uCB;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uCB = uCB;
      sh.vertexShader = 'attribute vec4 aInfo;\nvarying vec4 vInfo;\nvarying vec3 vLocal;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vInfo = aInfo; vLocal = position;');
      sh.fragmentShader = 'uniform float uCB;\nvarying vec4 vInfo;\nvarying vec3 vLocal;\n' + BALLOON_FRAG_FUNCS + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + BALLOON_FRAG_MAIN);
    };
    mat.customProgramCacheKey = () => 'pf-balloon';
    this.mesh = new THREE.InstancedMesh(geo, mat, CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    const og = outlineGeometry(geo);
    this.outline = new THREE.InstancedMesh(og, outlineMaterialRelative(0.085, 'balloon'), CAP);
    this.outline.instanceMatrix = this.mesh.instanceMatrix;
    this.outline.frustumCulled = false; this.outline.count = 0;
    const sg = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    this.shadow = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), CAP);
    this.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.shadow.frustumCulled = false; this.shadow.count = 0; this.shadow.renderOrder = 1;
    const hg = buildBalloonDecalGeometry('regrow');
    this.hearts = new THREE.InstancedMesh(hg, new THREE.MeshBasicMaterial({ vertexColors: true }), 1024);
    this.hearts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.hearts.frustumCulled = false; this.hearts.count = 0;
    this.group.add(this.shadow, this.mesh, this.outline, this.hearts);

    // blimps
    for (const [type, n] of Object.entries(BLIMP_POOL) as [BalloonType, number][]) {
      const r = BALLOONS[type].radius;
      const geos: THREE.BufferGeometry[] = [], ogeos: THREE.BufferGeometry[] = [];
      for (let st = 0; st < 4; st++) { const m = buildBlimpModel(type as 'hauler', r, st as 0); geos.push(m.geometry); ogeos.push(outlineGeometry(m.geometry)); }
      const mat2 = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 });
      const omat = outlineMaterialRelative(1.2, 'blimp');
      const meshes: THREE.Mesh[] = [], outlines: THREE.Mesh[] = [];
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(geos[0], mat2); m.castShadow = true; m.visible = false; m.matrixAutoUpdate = true;
        const o = new THREE.Mesh(ogeos[0], omat); m.add(o);
        meshes.push(m); outlines.push(o); this.group.add(m);
      }
      this.blimps.set(type, { meshes, outlines, geos, ogeos, used: 0 });
      for (let st = 1; st < 4; st++) this.group.add(residentAnchor(geos[st], mat2), residentAnchor(ogeos[st], omat));
    }
    // boss shield bubbles (pooled)
    const shieldGeo = new THREE.SphereGeometry(1, 28, 18);
    const shieldMat = new THREE.MeshBasicMaterial({ color: 0x7af0ff, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 2; i++) { const sm = new THREE.Mesh(shieldGeo, shieldMat); sm.visible = false; this.shields.push(sm); this.group.add(sm); }
    this.shieldMat = shieldMat;
    const bar = new THREE.PlaneGeometry(1, 1);
    this.barBg = new THREE.InstancedMesh(bar, new THREE.MeshBasicMaterial({ color: 0x1b1420, depthTest: false, transparent: true, opacity: 0.85 }), 128);
    this.barFg = new THREE.InstancedMesh(bar, new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }), 128);
    this.barFg.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(128 * 3), 3);
    for (const b of [this.barBg, this.barFg]) { b.frustumCulled = false; b.count = 0; b.renderOrder = 20; b.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.barFg.renderOrder = 21;
    this.group.add(this.barBg, this.barFg);
  }

  setColorblind(on: boolean) { this.uCB.value = on ? 1 : 0; }

  update(world: World, alpha: number, dt: number) {
    this.time += dt;
    const arr = this.mesh.instanceMatrix.array as Float32Array;
    const sh = this.shadow.instanceMatrix.array as Float32Array;
    const he = this.hearts.instanceMatrix.array as Float32Array;
    const colors = this.mesh.instanceColor!.array as Float32Array;
    const info = this.info.array as Float32Array;
    let n = 0, nh = 0;
    for (const [, p] of this.blimps) p.used = 0;
    this.shieldsUsed = 0;
    let bars = 0;
    for (const b of world.balloons) {
      if (!b.alive) continue;
      const x = b.prevX + (b.x - b.prevX) * alpha;
      const z = b.prevY + (b.y - b.prevY) * alpha;
      if (b.isBlimp) { bars = this.placeBlimp(world, b, x, z, bars); continue; }
      if (n >= CAP) continue;
      const s = b.radius * 1.12;
      const bob = Math.sin(this.time * 3 + b.id * 0.7) * 1.2;
      const y = 16 + b.radius * 0.6 + bob;
      const o = n * 16;
      arr[o] = s; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0;
      arr[o + 4] = 0; arr[o + 5] = s * 1.08; arr[o + 6] = 0; arr[o + 7] = 0;
      arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = s; arr[o + 11] = 0;
      arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
      const ss = b.radius * 0.95;
      sh[o] = ss; sh[o + 1] = 0; sh[o + 2] = 0; sh[o + 3] = 0; sh[o + 4] = 0; sh[o + 5] = 1; sh[o + 6] = 0; sh[o + 7] = 0;
      sh[o + 8] = 0; sh[o + 9] = 0; sh[o + 10] = ss; sh[o + 11] = 0; sh[o + 12] = x; sh[o + 13] = 0.9; sh[o + 14] = z; sh[o + 15] = 1;
      this.col.setHex(BALLOONS[b.type].color);
      if (b.freezeTicks > 0) this.col.lerp(ICE, 0.55);
      colors[n * 3] = this.col.r; colors[n * 3 + 1] = this.col.g; colors[n * 3 + 2] = this.col.b;
      const flags = (b.camo ? 1 : 0) + (b.fortified ? 2 : 0) + (b.freezeTicks > 0 ? 4 : 0);
      info[n * 4] = KIND[b.type] ?? 0; info[n * 4 + 1] = BALLOONS[b.type].pattern; info[n * 4 + 2] = flags; info[n * 4 + 3] = b.type === 'ceramic' ? 1 - b.hp / b.maxHp : 0;
      if (b.regrow && nh < 1024) {
        const ho = nh * 16; const hs = 4.2;
        he[ho] = hs; he[ho + 1] = 0; he[ho + 2] = 0; he[ho + 3] = 0; he[ho + 4] = 0; he[ho + 5] = hs; he[ho + 6] = 0; he[ho + 7] = 0;
        he[ho + 8] = 0; he[ho + 9] = 0; he[ho + 10] = hs; he[ho + 11] = 0; he[ho + 12] = x; he[ho + 13] = y + s * 1.5 + 3; he[ho + 14] = z; he[ho + 15] = 1;
        nh++;
      }
      n++;
    }
    this.mesh.count = n; this.outline.count = n; this.shadow.count = n; this.hearts.count = nh;
    this.mesh.instanceMatrix.needsUpdate = true; this.shadow.instanceMatrix.needsUpdate = true; this.hearts.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true; this.info.needsUpdate = true;
    // hide unused blimp meshes
    for (const [, p] of this.blimps) for (let i = p.used; i < p.meshes.length; i++) p.meshes[i].visible = false;
    for (let i = this.shieldsUsed; i < this.shields.length; i++) this.shields[i].visible = false;
    this.shieldMat.opacity = 0.2 + 0.12 * Math.sin(this.time * 9);
    this.barBg.count = bars; this.barFg.count = bars;
    this.barBg.instanceMatrix.needsUpdate = true; this.barFg.instanceMatrix.needsUpdate = true; this.barFg.instanceColor!.needsUpdate = true;
  }

  private placeBlimp(world: World, b: Balloon, x: number, z: number, bars: number): number {
    const pool = this.blimps.get(b.type);
    if (!pool || pool.used >= pool.meshes.length) return bars;
    const m = pool.meshes[pool.used], o = pool.outlines[pool.used];
    pool.used++;
    const frac = b.hp / b.maxHp;
    const stage = frac > 0.75 ? 0 : frac > 0.5 ? 1 : frac > 0.25 ? 2 : 3;
    if (m.geometry !== pool.geos[stage]) { m.geometry = pool.geos[stage]; o.geometry = pool.ogeos[stage]; }
    m.visible = true;
    const t = world.tracks[b.track];
    const bob = Math.sin(this.time * 1.6 + b.id) * 2;
    m.position.set(x, 30 + b.radius * 0.5 + bob, z);
    if (b.shieldTicks > 0 && this.shieldsUsed < this.shields.length) {
      const sm = this.shields[this.shieldsUsed++];
      sm.visible = true; sm.position.copy(m.position); sm.scale.setScalar(b.radius * (1.45 + 0.04 * Math.sin(this.time * 6)));
    }
    // smooth heading
    const target = -t.angle(b.dist);
    let cur = m.rotation.y;
    let d = target - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    cur += d * 0.2; m.rotation.y = cur;
    m.rotation.z = Math.sin(this.time * 1.3 + b.id) * 0.04;
    // health bar (the boss has its own bar in the HUD top bar)
    if (bars < 128 && !b.bossTier) {
      const w = b.radius * 1.8;
      this.v.set(x, m.position.y + b.radius * 1.1 + 10, z);
      this.q.copy(this.camera.quaternion);
      this.s.set(w + 2, 5, 1);
      this.m4.compose(this.v, this.q, this.s); this.barBg.setMatrixAt(bars, this.m4);
      const fw = Math.max(0.01, w * frac);
      // shift fg left so it shrinks from the right: offset along camera right vector
      const right = this.v.clone().set(1, 0, 0).applyQuaternion(this.q);
      this.v.addScaledVector(right, -(w - fw) / 2);
      this.s.set(fw, 3, 1);
      this.m4.compose(this.v, this.q, this.s); this.barFg.setMatrixAt(bars, this.m4);
      this.col.setRGB(1 - frac * 0.7, 0.25 + frac * 0.65, 0.2);
      this.barFg.setColorAt(bars, this.col);
      bars++;
    }
    return bars;
  }

  /** Count of meshes for the GPU tracker */
  stats() { return { instances: this.mesh.count }; }
}

const ICE = new THREE.Color(0xbfeaff);

const BALLOON_FRAG_FUNCS = /* glsl */ `
vec3 pfHsv(vec3 c){ vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0); vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www); return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y); }
float pfHash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
float pfNoise(vec3 p){ vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
  float a = pfHash(i), b = pfHash(i+vec3(1,0,0)), c = pfHash(i+vec3(0,1,0)), d = pfHash(i+vec3(1,1,0));
  float e = pfHash(i+vec3(0,0,1)), g = pfHash(i+vec3(1,0,1)), h = pfHash(i+vec3(0,1,1)), k = pfHash(i+vec3(1,1,1));
  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z); }
`;
const BALLOON_FRAG_MAIN = /* glsl */ `
{
  vec3 lp = vLocal;
  float kind = vInfo.x; float pat = vInfo.y; float flags = vInfo.z; float dmg = vInfo.w;
  if (kind > 0.5 && kind < 1.5) { float s = step(0.5, fract((lp.y * 1.2 + lp.x * 0.5) * 2.2)); diffuseColor.rgb = mix(vec3(0.05), vec3(0.96), s); }
  else if (kind > 1.5 && kind < 2.5) { float hh = fract(lp.y * 0.45 + 0.5); diffuseColor.rgb = pfHsv(vec3(hh, 0.8, 1.0)); }
  else if (kind > 2.5 && kind < 3.5) { float nn = pfNoise(lp * 7.0); diffuseColor.rgb *= 0.8 + 0.35 * nn;
    if (dmg > 0.01) { float cr = pfNoise(lp * 11.0 + 3.0); float line = 1.0 - smoothstep(0.0, 0.04 + dmg * 0.05, abs(cr - 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.1, 0.05), line * min(1.0, dmg * 1.6)); } }
  else if (kind > 3.5 && kind < 4.5) { diffuseColor.rgb *= 0.75 + 0.45 * smoothstep(-0.2, 0.9, lp.y + lp.x * 0.4); }
  else if (kind > 5.5) { diffuseColor.rgb += vec3(0.05) * smoothstep(0.3, 1.0, lp.y); }
  float fl = flags;
  float frozen = step(4.0, fl); fl -= frozen * 4.0;
  float fort = step(2.0, fl); fl -= fort * 2.0;
  float camo = step(1.0, fl);
  if (camo > 0.5) { float nn = pfNoise(lp * 3.2 + 7.0); vec3 cam = nn < 0.33 ? vec3(0.28, 0.36, 0.16) : (nn < 0.6 ? vec3(0.45, 0.38, 0.22) : vec3(0.18, 0.24, 0.12)); diffuseColor.rgb = mix(diffuseColor.rgb, cam, 0.62); }
  if (fort > 0.5) { float band = max(1.0 - smoothstep(0.06, 0.1, abs(lp.y - 0.15)), 1.0 - smoothstep(0.06, 0.1, abs(lp.y + 0.45))); band = max(band, 1.0 - smoothstep(0.05, 0.09, abs(lp.x))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.68), band); }
  if (frozen > 0.5) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.95, 1.0), 0.35); }
  if (uCB > 0.5) {
    float m = 0.0;
    if (pat < 0.5) m = step(0.5, fract(lp.y * 3.0));
    else if (pat < 1.5) m = step(0.5, fract(lp.x * 3.0));
    else if (pat < 2.5) m = step(0.5, fract((lp.x + lp.y) * 2.5));
    else if (pat < 3.5) m = step(0.72, 1.0 - length(fract(lp.xy * 3.0) - 0.5) * 2.0);
    else if (pat < 4.5) m = mod(floor(lp.x * 3.0) + floor(lp.y * 3.0), 2.0);
    else if (pat < 5.5) m = step(0.5, fract(length(lp.xz) * 4.0));
    else if (pat < 6.5) m = step(0.8, max(1.0 - abs(fract(lp.x * 2.5) - 0.5) * 6.0, 1.0 - abs(fract(lp.y * 2.5) - 0.5) * 6.0));
    else m = step(0.5, fract(lp.y * 3.0 + sin(lp.x * 8.0) * 0.25));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.02), m * 0.75);
  }
}
`;
