// GPU memory tracker (owner: lead). Estimates bytes of all geometry attributes and textures uploaded by the renderer.
import * as THREE from 'three';

export interface GpuSample { label: string; geometries: number; textures: number; programs: number; bytes: number; calls: number; triangles: number }

export class GpuMemTracker {
  samples: GpuSample[] = [];
  constructor(private gl: THREE.WebGLRenderer, private scene: THREE.Scene) {}

  measure(label: string): GpuSample {
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenAttr = new Set<unknown>();
    const seenTex = new Set<THREE.Texture>();
    let bytes = 0;
    const addAttr = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined | null) => {
      if (!a) return;
      const arr = (a as THREE.BufferAttribute).array ?? (a as THREE.InterleavedBufferAttribute).data?.array;
      if (!arr || seenAttr.has(arr)) return;
      seenAttr.add(arr); bytes += (arr as ArrayLike<number> & { byteLength: number }).byteLength;
    };
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !seenGeo.has(m.geometry)) {
        seenGeo.add(m.geometry);
        for (const k of Object.keys(m.geometry.attributes)) addAttr(m.geometry.attributes[k] as THREE.BufferAttribute);
        addAttr(m.geometry.index);
      }
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) { addAttr(im.instanceMatrix); addAttr(im.instanceColor); }
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) for (const v of Object.values(mat as unknown as Record<string, unknown>)) if (v instanceof THREE.Texture && !seenTex.has(v)) seenTex.add(v);
      const sm = (m.material as THREE.ShaderMaterial | undefined)?.uniforms;
      if (sm) for (const u of Object.values(sm)) if (u?.value instanceof THREE.Texture && !seenTex.has(u.value)) seenTex.add(u.value);
    });
    for (const t of seenTex) {
      const img = t.image as { width?: number; height?: number } | undefined;
      const w = img?.width ?? 0, h = img?.height ?? 0;
      bytes += Math.round(w * h * 4 * (t.generateMipmaps ? 1.33 : 1));
    }
    const info = this.gl.info;
    const s: GpuSample = { label, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0, bytes, calls: info.render.calls, triangles: info.render.triangles };
    this.samples.push(s);
    if (this.samples.length > 400) this.samples.shift();
    return s;
  }

  /** Max relative deviation of bytes from the first sample. */
  drift(): number {
    if (this.samples.length < 2) return 0;
    const base = this.samples[0].bytes;
    let worst = 0;
    for (const s of this.samples) worst = Math.max(worst, Math.abs(s.bytes - base) / base);
    return worst;
  }
}
