// Pooled visual effects (owner: lead): pop bursts, confetti, explosions, tracers, rings. Fixed capacity, additive fades.
import * as THREE from 'three';
import type { SimEvent, BalloonType } from '../sim/types';
import { BALLOONS } from '../sim/balloons';
import { buildPopSpriteTexture } from './models';

interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; r: number; g: number; b: number; rot: number; vr: number }

class Pool {
  readonly mesh: THREE.InstancedMesh;
  readonly items: Particle[] = [];
  private head = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    for (let i = 0; i < cap; i++) this.items.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, r: 1, g: 1, b: 1, rot: 0, vr: 0 });
  }
  /** ring-buffer allocation: oldest particle is recycled when full */
  spawn(): Particle { const p = this.items[this.head]; this.head = (this.head + 1) % this.cap; return p; }
}

export class Effects {
  readonly group = new THREE.Group();
  private pops: Pool; private confetti: Pool; private flashes: Pool; private rings: Pool; private tracers: Pool;
  private camQuat: THREE.Quaternion;
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  popBudget = 0;
  reducedMotion = false;

  constructor(camera: THREE.Camera) {
    this.camQuat = camera.quaternion;
    const quad = new THREE.PlaneGeometry(1, 1);
    const popTex = buildPopSpriteTexture();
    this.pops = new Pool(quad, new THREE.MeshBasicMaterial({ map: popTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 256);
    this.confetti = new Pool(new THREE.PlaneGeometry(1, 0.6), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 2400);
    this.flashes = new Pool(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 96);
    this.rings = new Pool(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 96);
    this.tracers = new Pool(new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 160);
    for (const p of [this.pops, this.confetti, this.flashes, this.rings, this.tracers]) this.group.add(p.mesh);
    this.pops.mesh.renderOrder = 10; this.confetti.mesh.renderOrder = 5;
  }

  /** Consume sim events (positions in sim coords). */
  handle(ev: SimEvent, defenderPos: (id: number) => { x: number; y: number; h: number } | null) {
    switch (ev.e) {
      case 'pop': {
        if (this.popBudget <= 0) return;
        this.popBudget--;
        this.popAt(ev.x, ev.y, ev.type, 1);
        break;
      }
      case 'blimpPop': this.popAt(ev.x, ev.y, ev.type, 3); this.flash(ev.x, 30, ev.y, BALLOONS[ev.type].radius * 1.6, 0xffe2a0); this.ring(ev.x, ev.y, BALLOONS[ev.type].radius * 3, 0xfff0c0); break;
      case 'blimpHit': { const p = this.confetti.spawn(); this.initConfetti(p, ev.x, 34, ev.y, 0xd0d4da); p.size = 2.5; break; }
      case 'explode': {
        const col = ev.dmgType === 'cold' ? 0x9fdcff : ev.dmgType === 'fire' ? 0xff7a2a : ev.dmgType === 'plasma' || ev.dmgType === 'energy' ? 0xc28cff : ev.dmgType === 'magic' ? 0xb07dff : 0xffb347;
        this.flash(ev.x, 10, ev.y, ev.radius * 0.7, col);
        this.ring(ev.x, ev.y, ev.radius, col);
        break;
      }
      case 'fire': {
        if (ev.visual === 'beam' || ev.visual === 'laser' || ev.visual === 'bullet') {
          const from = defenderPos(ev.defender);
          if (from && (ev.visual !== 'bullet' || ev.attack.length > 0)) {
            const dx = ev.x - from.x, dz = ev.y - from.y;
            if (dx * dx + dz * dz > 25) this.tracer(from.x, from.h, from.y, ev.x, 16, ev.y, ev.visual === 'laser' ? 0xff4fd8 : ev.visual === 'beam' ? 0x9ff0ff : 0xfff2a0);
          }
        }
        if (ev.r !== undefined) {
          // aura pulse at the attack's real radius, tinted by its visual
          const v = ev.visual;
          const col = v === 'ice' ? 0xbfeaff : v === 'fireball' || v === 'flame' ? 0xffa04a : v === 'bolt' || v === 'beam' ? 0x9ff0ff : v === 'orb' || v === 'arcane' ? 0xd8a6ff : v === 'leaf' || v === 'thorn' ? 0x9ff3a0 : 0xfff0c8;
          this.ring(ev.x, ev.y, Math.min(ev.r, 400), col);
        } else if (ev.visual === 'ice') this.ring(ev.x, ev.y, 110, 0xbfeaff);
        break;
      }
      case 'ability': { const from = defenderPos(ev.defender); if (from) { this.ring(from.x, from.y, 160, 0xfff4a0); this.flash(from.x, 20, from.y, 40, 0xfff4a0); } break; }
      default: break;
    }
  }

  private popAt(x: number, z: number, type: BalloonType, scale: number) {
    const p = this.pops.spawn();
    p.x = x; p.y = 22; p.z = z; p.life = p.max = 0.2; p.size = BALLOONS[type].radius * 2.6 * scale; p.r = 1; p.g = 1; p.b = 1;
    const n = this.reducedMotion ? 2 : scale > 1 ? 18 : 5;
    const color = BALLOONS[type].color;
    for (let i = 0; i < n; i++) this.initConfetti(this.confetti.spawn(), x, 22, z, type === 'rainbow' ? RAINBOW[i % RAINBOW.length] : type === 'zebra' ? (i % 2 ? 0x111111 : 0xffffff) : color);
  }

  private initConfetti(p: Particle, x: number, y: number, z: number, color: number) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 90;
    p.x = x; p.y = y; p.z = z; p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 60 + Math.random() * 90;
    p.life = p.max = 0.55 + Math.random() * 0.35; p.size = 3 + Math.random() * 2.5;
    p.r = ((color >> 16) & 255) / 255; p.g = ((color >> 8) & 255) / 255; p.b = (color & 255) / 255;
    p.rot = Math.random() * 6; p.vr = (Math.random() - 0.5) * 20;
  }

  private flash(x: number, y: number, z: number, size: number, color: number) {
    const p = this.flashes.spawn();
    p.x = x; p.y = y; p.z = z; p.life = p.max = 0.28; p.size = size;
    p.r = ((color >> 16) & 255) / 255; p.g = ((color >> 8) & 255) / 255; p.b = (color & 255) / 255;
  }
  ring(x: number, z: number, size: number, color: number) {
    const p = this.rings.spawn();
    p.x = x; p.y = 2.5; p.z = z; p.life = p.max = 0.4; p.size = size;
    p.r = ((color >> 16) & 255) / 255; p.g = ((color >> 8) & 255) / 255; p.b = (color & 255) / 255;
  }
  private tracer(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number) {
    const p = this.tracers.spawn();
    p.x = x0; p.y = y0; p.z = z0; p.vx = x1 - x0; p.vy = y1 - y0; p.vz = z1 - z0; p.life = p.max = 0.12; p.size = 2.2;
    p.r = ((color >> 16) & 255) / 255; p.g = ((color >> 8) & 255) / 255; p.b = (color & 255) / 255;
  }

  update(dt: number) {
    this.popBudget = 40; // pops per frame that get a visual burst (confetti caps the rest)
    this.updatePool(this.pops, dt, (p, f) => { this.s.set(p.size * (0.7 + 0.5 * (1 - f)), p.size * (0.7 + 0.5 * (1 - f)), 1); this.v.set(p.x, p.y, p.z); this.m4.compose(this.v, this.camQuat, this.s); return f; });
    this.updatePool(this.confetti, dt, (p, f) => {
      p.vy -= 260 * dt; p.x += p.vx * dt; p.y = Math.max(1, p.y + p.vy * dt); p.z += p.vz * dt; p.vx *= 0.97; p.vz *= 0.97; p.rot += p.vr * dt;
      this.v.set(p.x, p.y, p.z); this.e.set(p.rot, p.rot * 0.7, p.rot * 0.3); this.q.setFromEuler(this.e); const sz = p.size * Math.min(1, f * 3); this.s.set(sz, sz, sz); this.m4.compose(this.v, this.q, this.s); return 1;
    });
    this.updatePool(this.flashes, dt, (p, f) => { const sz = p.size * (0.5 + 0.7 * (1 - f)); this.v.set(p.x, p.y, p.z); this.s.set(sz, sz * 0.6, sz); this.m4.compose(this.v, IDQ, this.s); return f * f; });
    this.updatePool(this.rings, dt, (p, f) => { const sz = p.size * (0.3 + 0.7 * (1 - f)); this.v.set(p.x, p.y, p.z); this.s.set(sz, 1, sz); this.m4.compose(this.v, IDQ, this.s); return f; });
    this.updatePool(this.tracers, dt, (p, f) => {
      const len = Math.hypot(p.vx, p.vy, p.vz) || 1;
      this.v.set(p.vx / len, p.vy / len, p.vz / len); this.q.setFromUnitVectors(XAXIS, this.v);
      this.s.set(len, p.size * f, p.size * f); this.v.set(p.x, p.y, p.z); this.m4.compose(this.v, this.q, this.s); return f;
    });
  }

  private updatePool(pool: Pool, dt: number, fn: (p: Particle, f: number) => number) {
    let n = 0;
    const col = pool.mesh.instanceColor!.array as Float32Array;
    for (const p of pool.items) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      const f = p.life / p.max;
      const fade = fn(p, f);
      pool.mesh.setMatrixAt(n, this.m4);
      col[n * 3] = p.r * fade; col[n * 3 + 1] = p.g * fade; col[n * 3 + 2] = p.b * fade;
      n++;
    }
    pool.mesh.count = n;
    pool.mesh.instanceMatrix.needsUpdate = true; pool.mesh.instanceColor!.needsUpdate = true;
  }

  activeCount(): number { return this.pops.mesh.count + this.confetti.mesh.count + this.flashes.mesh.count + this.rings.mesh.count + this.tracers.mesh.count; }
}

const IDQ = new THREE.Quaternion();
const XAXIS = new THREE.Vector3(1, 0, 0);
const RAINBOW = [0xff3b3b, 0xff9a2e, 0xffe14d, 0x46d160, 0x3f8cff, 0x9b5cff];
