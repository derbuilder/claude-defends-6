// Instanced projectiles (owner: lead): one InstancedMesh per projectile visual, fixed capacity, no per-frame allocation.
import * as THREE from 'three';
import type { World } from '../sim/world';
import { PROJECTILE_VISUALS } from '../data/ids';
import { buildProjectileGeometry } from './models';

const CAP = 1200;
const SPIN: Record<string, number> = { glaive: 18, shuriken: 22, blade: 16, bomb: 4, potion: 8, cannonball: 3, rock: 5, crate: 0 };

export class ProjectileLayer {
  readonly group = new THREE.Group();
  private meshes = new Map<string, THREE.InstancedMesh>();
  private counts = new Map<string, number>();
  private time = 0;

  constructor() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, emissive: 0x222222 });
    for (const v of PROJECTILE_VISUALS) {
      const g = buildProjectileGeometry(v);
      const m = new THREE.InstancedMesh(g, mat, v === 'spike' ? 2400 : CAP);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; m.count = 0; m.castShadow = false;
      this.meshes.set(v, m); this.counts.set(v, 0);
      this.group.add(m);
    }
  }

  update(world: World, alpha: number, dt: number) {
    this.time += dt;
    for (const k of this.counts.keys()) this.counts.set(k, 0);
    const t = this.time;
    for (const p of world.projectiles) {
      if (!p.alive) continue;
      const m = this.meshes.get(p.visual) ?? this.meshes.get('dart')!;
      const key = this.meshes.has(p.visual) ? p.visual : 'dart';
      const n = this.counts.get(key)!;
      if (n >= m.instanceMatrix.count) continue;
      const x = p.prevX + (p.x - p.prevX) * alpha;
      const z = p.prevY + (p.y - p.prevY) * alpha;
      let y = 18;
      if (p.flight === 'lob') { const f = 1 - (p.life - alpha) / p.maxLife; y = 12 + 140 * 4 * f * (1 - f); }
      else if (p.flight === 'static') { y = 1.5; }
      const spin = SPIN[p.visual] ?? 0;
      const ang = spin ? t * spin + p.id : -p.angle;
      const c = Math.cos(ang), s = Math.sin(ang);
      const sc = p.flight === 'static' ? 1 : 1;
      const arr = m.instanceMatrix.array as Float32Array;
      const o = n * 16;
      // rotation about Y
      arr[o] = c * sc; arr[o + 1] = 0; arr[o + 2] = -s * sc; arr[o + 3] = 0;
      arr[o + 4] = 0; arr[o + 5] = sc; arr[o + 6] = 0; arr[o + 7] = 0;
      arr[o + 8] = s * sc; arr[o + 9] = 0; arr[o + 10] = c * sc; arr[o + 11] = 0;
      arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
      this.counts.set(key, n + 1);
    }
    for (const [k, m] of this.meshes) { m.count = this.counts.get(k)!; m.instanceMatrix.needsUpdate = true; }
  }
}
