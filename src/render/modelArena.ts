// Fixed-size GPU vertex arena for defender / hero / vehicle models (owner: lead).
// Every model variant (one per defender tier combination) is copied into a range of a few preallocated
// buffers instead of getting its own GPU buffers, so GPU memory stays flat for a whole game no matter how
// many upgrades are bought. Each model is a pooled BufferGeometry that shares the arena attributes and
// draws only its own range. Models no view uses are evicted (least recently used) when space runs out.
import * as THREE from 'three';
import type { BuiltModel } from './models';
import { outlineGeometry } from './renderer';

export interface ArenaModel { m: BuiltModel; outline: THREE.BufferGeometry; start: number; count: number; lastUsed: number; arena: boolean }

const CAPACITY = 400_000; // vertices (≈ 44 average models live at once); 4 float3 attributes → 19.2 MB, allocated once

export class ModelArena {
  readonly pos = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  readonly nrm = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  readonly col = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  readonly onrm = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private free: { start: number; count: number }[] = [{ start: 0, count: CAPACITY }];
  private geoPool: THREE.BufferGeometry[] = [];
  private outlinePool: THREE.BufferGeometry[] = [];
  private cache = new Map<string, ArenaModel>();
  private clock = 0;
  /** Stats for the debug overlay / play-test report. */
  evictions = 0; fallbacks = 0;

  constructor(private inUse: (geo: THREE.BufferGeometry) => boolean) {}

  get(key: string, build: () => BuiltModel): ArenaModel {
    const hit = this.cache.get(key);
    if (hit) { hit.lastUsed = ++this.clock; return hit; }
    const built = build();
    const src = built.geometry;
    const n = src.getAttribute('position').count;
    let start = this.alloc(n);
    while (start < 0 && this.evictOne()) start = this.alloc(n);
    let entry: ArenaModel;
    if (start < 0) {
      // arena full of models that are all on screen: fall back to standalone buffers (never expected in play)
      this.fallbacks++;
      entry = { m: built, outline: outlineGeometry(src), start: -1, count: n, lastUsed: ++this.clock, arena: false };
    } else {
      const ol = outlineGeometry(src);
      this.write(this.pos, start, src.getAttribute('position') as THREE.BufferAttribute);
      this.write(this.nrm, start, src.getAttribute('normal') as THREE.BufferAttribute);
      this.write(this.col, start, src.getAttribute('color') as THREE.BufferAttribute);
      this.write(this.onrm, start, ol.getAttribute('normal') as THREE.BufferAttribute);
      if (!src.boundingSphere) src.computeBoundingSphere();
      const sphere = src.boundingSphere!.clone();
      const g = this.geoPool.pop() ?? this.newGeo(false);
      const o = this.outlinePool.pop() ?? this.newGeo(true);
      g.setDrawRange(start, n); o.setDrawRange(start, n);
      g.boundingSphere = sphere; o.boundingSphere = sphere.clone(); o.boundingSphere.radius += 2;
      src.dispose(); ol.dispose(); // CPU-side temporaries; never uploaded
      entry = { m: { ...built, geometry: g }, outline: o, start, count: n, lastUsed: ++this.clock, arena: true };
    }
    this.cache.set(key, entry);
    return entry;
  }

  /** Vertices currently allocated (for diagnostics). */
  used(): number { let f = 0; for (const r of this.free) f += r.count; return CAPACITY - f; }

  private newGeo(outline: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', outline ? this.onrm : this.nrm);
    if (!outline) g.setAttribute('color', this.col);
    return g;
  }

  private write(dst: THREE.BufferAttribute, start: number, src: THREE.BufferAttribute) {
    const a = dst.array as Float32Array;
    const s = src.array as ArrayLike<number>;
    if (src.itemSize === 3 && s instanceof Float32Array) a.set(s.subarray(0, src.count * 3), start * 3);
    else for (let i = 0; i < src.count; i++) { a[(start + i) * 3] = src.getX(i); a[(start + i) * 3 + 1] = src.getY(i); a[(start + i) * 3 + 2] = src.getZ(i); }
    dst.addUpdateRange(start * 3, src.count * 3);
    dst.needsUpdate = true;
  }

  private alloc(n: number): number {
    for (let i = 0; i < this.free.length; i++) {
      const r = this.free[i];
      if (r.count >= n) { const s = r.start; r.start += n; r.count -= n; if (r.count === 0) this.free.splice(i, 1); return s; }
    }
    return -1;
  }

  private release(start: number, n: number) {
    const f = this.free;
    let i = 0; while (i < f.length && f[i].start < start) i++;
    f.splice(i, 0, { start, count: n });
    // merge with neighbours
    if (i + 1 < f.length && f[i].start + f[i].count === f[i + 1].start) { f[i].count += f[i + 1].count; f.splice(i + 1, 1); }
    if (i > 0 && f[i - 1].start + f[i - 1].count === f[i].start) { f[i - 1].count += f[i].count; f.splice(i, 1); }
  }

  /** Evict the least recently used model that no view displays. Returns false if nothing can be evicted. */
  private evictOne(): boolean {
    let bestKey: string | null = null; let best: ArenaModel | null = null;
    for (const [k, e] of this.cache) {
      if (!e.arena || this.inUse(e.m.geometry) || this.inUse(e.outline)) continue;
      if (!best || e.lastUsed < best.lastUsed) { best = e; bestKey = k; }
    }
    if (!best || bestKey === null) return false;
    this.cache.delete(bestKey);
    this.release(best.start, best.count);
    this.geoPool.push(best.m.geometry); this.outlinePool.push(best.outline);
    this.evictions++;
    return true;
  }
}
