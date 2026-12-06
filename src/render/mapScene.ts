// Map scene builder: terrain, track, water / lava / void, props, obstacles and ambient life.
// Everything (geometry, materials, textures, shaders) is created up-front in buildMapScene();
// update() only touches uniforms and preallocated instance matrices.
//
// Coordinate mapping: sim (x, y) -> three (x, 0, y). Ground plane at y = 0.
// Height layers (no coplanar surfaces): ground 0, ice 0.12, water 0.2, track border 0.3,
// track 0.45, bridge deck 0.75. Carved lava surface sits at -2.2, chasm floor at -40.
import * as THREE from 'three';
import { MAP_W, MAP_H, type MapDef, type Vec2 } from '../sim/types';
import { Track } from '../sim/track';

export interface MapScene {
  group: THREE.Group;
  update(time: number, dt: number): void;
  removeObstacle(id: string): void;
  dispose(): void;
}

type Quality = 'low' | 'medium' | 'high';
type Theme = MapDef['theme'];
type Rng = () => number;

// ---------------------------------------------------------------------------------------------
// Extents & helpers
// ---------------------------------------------------------------------------------------------
const EXT = { x0: -380, z0: -340, x1: MAP_W + 380, z1: MAP_H + 340 };
const EXT_W = EXT.x1 - EXT.x0;
const EXT_H = EXT.z1 - EXT.z0;
const SDF_RES = 4; // world units per field texel

function mulberry32(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function makeNoise(seed: number): (x: number, y: number) => number {
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}
function fbm(n: (x: number, y: number) => number, x: number, y: number, oct = 4): number {
  let v = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { v += n(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
  return v / norm;
}
function css(c: number, k = 1, a = 1): string {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}
function mixHex(a: number, b: number, t: number): number {
  const r = ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t;
  const g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t;
  const bl = (a & 255) * (1 - t) + (b & 255) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}
function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: false });
  if (!ctx) throw new Error('2D canvas unavailable');
  return ctx;
}
function polyPath(ctx: CanvasRenderingContext2D, poly: Vec2[]): void {
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  ctx.closePath();
}
function withBlur(ctx: CanvasRenderingContext2D, px: number, fn: () => void): void {
  const supported = 'filter' in ctx;
  if (supported && px > 0) ctx.filter = `blur(${px.toFixed(1)}px)`;
  fn();
  if (supported) ctx.filter = 'none';
}

// ---------------------------------------------------------------------------------------------
// Theme styles
// ---------------------------------------------------------------------------------------------
type BlockedStyle = 'rock' | 'chasm' | 'lava' | 'void';
interface ThemeStyle {
  margin: number;
  shore: number;
  bed: number;
  wear: number;
  detail: 'grass' | 'paving' | 'sand' | 'snow' | 'ash' | 'meadow';
  track: 'dirt' | 'planks' | 'sandpath' | 'cobble' | 'grating' | 'cloudstone';
  edge: number;
  deep: number; shallow: number; foam: number;
  blocked: BlockedStyle;
  rock: number;
  leaf: number[];
  gate: number; gateTrim: number;
  rail: number;
  filler: { kind: string; w: number; s: [number, number] }[];
  waterFiller: { kind: string; w: number; s: [number, number] }[];
  tuft: string;
}
const STYLES: Record<Theme, ThemeStyle> = {
  park: {
    margin: 0x4f9a3c, shore: 0xe6d39a, bed: 0x5b8a6a, wear: 0xa89060, detail: 'grass', track: 'dirt', edge: 0x8a6a40,
    deep: 0x1f78b8, shallow: 0x58c6dc, foam: 0xf4fbff, blocked: 'rock', rock: 0x8d9298,
    leaf: [0x4caf50, 0x3d9a3f, 0x6cc04a, 0x5bb04a], gate: 0x9a6a3c, gateTrim: 0xf2c14e, rail: 0x8b5e34,
    filler: [{ kind: 'tree', w: 6, s: [0.9, 1.6] }, { kind: 'bush', w: 3, s: [0.9, 1.5] }, { kind: 'rock', w: 1, s: [0.8, 1.4] }, { kind: 'flowers', w: 1, s: [1, 1.4] }],
    waterFiller: [], tuft: 'tuft',
  },
  harbour: {
    margin: 0xb3a88c, shore: 0x7f7a72, bed: 0x2b6a86, wear: 0x8c7a5c, detail: 'paving', track: 'planks', edge: 0x5a3a22,
    deep: 0x1b5f9e, shallow: 0x3db2d2, foam: 0xf6fcff, blocked: 'rock', rock: 0x8d9298,
    leaf: [0x4caf50, 0x3d9a3f, 0x6cc04a], gate: 0x6b4a2e, gateTrim: 0xe8e0d0, rail: 0x6b4a2e,
    filler: [{ kind: 'house', w: 3, s: [0.9, 1.25] }, { kind: 'tree', w: 2, s: [0.9, 1.3] }, { kind: 'crate', w: 1, s: [1, 1.3] }, { kind: 'barrel', w: 1, s: [1, 1.2] }],
    waterFiller: [{ kind: 'boat', w: 3, s: [0.9, 1.5] }, { kind: 'buoy', w: 2, s: [1, 1.3] }], tuft: 'tuft',
  },
  canyon: {
    margin: 0xb8693c, shore: 0xb89060, bed: 0x6e6448, wear: 0xb07048, detail: 'sand', track: 'sandpath', edge: 0x9a5a34,
    deep: 0x1d8a9a, shallow: 0x62d0c0, foam: 0xf4fff8, blocked: 'chasm', rock: 0xa0583a,
    leaf: [0x6a9a3a, 0x7aa83f], gate: 0x7a4a2a, gateTrim: 0xe8d0a0, rail: 0x7a4a2a,
    filler: [{ kind: 'mesa', w: 3, s: [0.8, 1.7] }, { kind: 'rock', w: 3, s: [1.2, 2.6] }, { kind: 'cactus', w: 2, s: [0.9, 1.4] }, { kind: 'drybush', w: 2, s: [1, 1.4] }],
    waterFiller: [], tuft: 'pebble',
  },
  snow: {
    margin: 0xe2ebf5, shore: 0xc4d4e6, bed: 0x5c7894, wear: 0xb8c4d4, detail: 'snow', track: 'cobble', edge: 0x6c7488,
    deep: 0x24588a, shallow: 0x5aa0c8, foam: 0xffffff, blocked: 'rock', rock: 0x7f8796,
    leaf: [0x2f6b4f, 0x2a5e46], gate: 0x6b4a2e, gateTrim: 0xc0392b, rail: 0x6b4a2e,
    filler: [{ kind: 'pine', w: 7, s: [0.9, 1.7] }, { kind: 'rock', w: 1, s: [1, 1.8] }, { kind: 'drift', w: 2, s: [1, 2] }],
    waterFiller: [], tuft: 'drift',
  },
  volcanic: {
    margin: 0x3e3634, shore: 0x77726c, bed: 0x29404a, wear: 0x6a625c, detail: 'ash', track: 'grating', edge: 0x2a2a2e,
    deep: 0x1d6a7a, shallow: 0x4fb2b0, foam: 0xe8fffa, blocked: 'lava', rock: 0x3a3230,
    leaf: [0x5a5a40], gate: 0x30343a, gateTrim: 0xf2c230, rail: 0xd9a520,
    filler: [{ kind: 'rock', w: 5, s: [1.2, 3.2] }, { kind: 'tank', w: 1, s: [0.6, 0.9] }, { kind: 'pipe', w: 1, s: [1, 1.6] }, { kind: 'crate', w: 1, s: [1, 1.4] }],
    waterFiller: [], tuft: 'pebble',
  },
  sky: {
    margin: 0x86c975, shore: 0xe8dca0, bed: 0x4a8aa0, wear: 0xc8c0b0, detail: 'meadow', track: 'cloudstone', edge: 0xc9a74a,
    deep: 0x2f88d0, shallow: 0x7ad6f2, foam: 0xffffff, blocked: 'void', rock: 0x9d93a0,
    leaf: [0x7ccf6a, 0x9be07a, 0x62b85a], gate: 0xf2eee6, gateTrim: 0xe0b84a, rail: 0xe9e2d0,
    filler: [], waterFiller: [], tuft: 'tuft',
  },
};

// ---------------------------------------------------------------------------------------------
// Distance fields (rasterised polygons -> exact EDT)
// ---------------------------------------------------------------------------------------------
interface Field { w: number; h: number; d: Float32Array }
const FW = Math.ceil(EXT_W / SDF_RES), FH = Math.ceil(EXT_H / SDF_RES);

function rasterMask(draw: (ctx: CanvasRenderingContext2D) => void): Uint8Array {
  const c = makeCanvas(FW, FH);
  const ctx = ctx2d(c);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, FW, FH);
  ctx.setTransform(1 / SDF_RES, 0, 0, 1 / SDF_RES, -EXT.x0 / SDF_RES, -EXT.z0 / SDF_RES);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff';
  draw(ctx);
  const img = ctx.getImageData(0, 0, FW, FH).data;
  const m = new Uint8Array(FW * FH);
  for (let i = 0; i < m.length; i++) m[i] = img[i * 4] > 127 ? 1 : 0;
  return m;
}
const INF = 1e20;
function edt1d(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, n: number): void {
  let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const dq = q - v[k]; d[q] = dq * dq + f[v[k]]; }
}
/** Squared distance (in texels) to the nearest texel where mask === target. */
function edt(mask: Uint8Array, target: number): Float64Array {
  const w = FW, h = FH, n = Math.max(w, h);
  const g = new Float64Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = mask[i] === target ? 0 : INF;
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1d(f, d, v, z, h);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt1d(f, d, v, z, w);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
  return g;
}
function blur3(src: Float32Array): Float32Array {
  const w = FW, h = FH, out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx; if (xx < 0 || xx >= w) continue;
          s += src[yy * w + xx]; c++;
        }
      }
      out[y * w + x] = s / c;
    }
  }
  return out;
}
/** Signed distance in world units: negative inside the mask. */
function signedField(mask: Uint8Array): Field {
  let any = false, all = true;
  for (let i = 0; i < mask.length; i++) { if (mask[i]) any = true; else all = false; }
  const d = new Float32Array(mask.length);
  if (!any || all) { d.fill(all ? -999 : 999); return { w: FW, h: FH, d }; }
  const out = edt(mask, 1), inn = edt(mask, 0);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? -(Math.sqrt(inn[i]) - 0.5) * SDF_RES : (Math.sqrt(out[i]) - 0.5) * SDF_RES;
  return { w: FW, h: FH, d: blur3(d) };
}
function unsignedField(mask: Uint8Array): Field {
  const out = edt(mask, 1);
  const d = new Float32Array(mask.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(out[i]) * SDF_RES;
  return { w: FW, h: FH, d };
}
function sampleField(f: Field, x: number, z: number): number {
  const fx = (x - EXT.x0) / SDF_RES - 0.5, fz = (z - EXT.z0) / SDF_RES - 0.5;
  let ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  ix = Math.max(0, Math.min(f.w - 2, ix)); iz = Math.max(0, Math.min(f.h - 2, iz));
  const i = iz * f.w + ix;
  const a = f.d[i], b = f.d[i + 1], c = f.d[i + f.w], d = f.d[i + f.w + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

// ---------------------------------------------------------------------------------------------
// Geometry builder (merged, non-indexed, vertex-coloured, flat shaded low-poly)
// ---------------------------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _sc = new THREE.Vector3();
const _col = new THREE.Color(), _col2 = new THREE.Color();

class GB {
  pos: number[] = [];
  col: number[] = [];
  push(g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, alt?: number): void {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _sc.set(sx, sy, sz));
    const ng = g.index ? g.toNonIndexed() : g;
    ng.applyMatrix4(_m);
    const a = ng.getAttribute('position') as THREE.BufferAttribute;
    _col.setHex(color);
    if (alt !== undefined) _col2.setHex(alt);
    for (let i = 0; i < a.count; i++) {
      this.pos.push(a.getX(i), a.getY(i), a.getZ(i));
      const c = alt !== undefined && Math.floor(i / 6) % 2 === 1 ? _col2 : _col;
      this.col.push(c.r, c.g, c.b);
    }
    if (ng !== g) ng.dispose();
    g.dispose();
  }
  box(w: number, h: number, d: number, c: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): void {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); this.push(g, c, x, y, z, rx, ry, rz);
  }
  cyl(rt: number, rb: number, h: number, seg: number, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, alt?: number): void {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(0, h / 2, 0); this.push(g, c, x, y, z, rx, ry, rz, 1, 1, 1, alt);
  }
  /** Horizontal cylinder along local x, centred at (x, y, z), rotated by ry. */
  cylX(r: number, len: number, seg: number, c: number, x: number, y: number, z: number, ry = 0): void {
    const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); this.push(g, c, x, y, z, 0, ry, 0);
  }
  cone(r: number, h: number, seg: number, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, alt?: number): void {
    const g = new THREE.ConeGeometry(r, h, seg); g.translate(0, h / 2, 0); this.push(g, c, x, y, z, rx, ry, rz, 1, 1, 1, alt);
  }
  ball(r: number, c: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, detail = 1): void {
    this.push(new THREE.IcosahedronGeometry(r, detail), c, x, y, z, 0, 0, 0, sx, sy, sz);
  }
  rock(r: number, c: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0): void {
    this.push(new THREE.DodecahedronGeometry(r, 0), c, x, y, z, 0, ry, 0, sx, sy, sz);
  }
  /** Triangular prism along x: base width d (z), height h, length L; base at y. */
  prism(L: number, d: number, h: number, c: number, x: number, y: number, z: number, ry = 0): void {
    const hl = L / 2, hd = d / 2;
    const v = [
      -hl, 0, -hd, hl, 0, -hd, hl, h, 0, -hl, 0, -hd, hl, h, 0, -hl, h, 0,
      -hl, 0, hd, -hl, h, 0, hl, h, 0, -hl, 0, hd, hl, h, 0, hl, 0, hd,
      -hl, 0, -hd, -hl, h, 0, -hl, 0, hd,
      hl, 0, -hd, hl, 0, hd, hl, h, 0,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    this.push(g, c, x, y, z, 0, ry, 0);
  }
  /** Flat triangle (double sided via material) in the local xy plane. */
  tri(a: Vec2, b: Vec2, c2: Vec2, c: number, x: number, y: number, z: number, ry = 0): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], a[1], 0, b[0], b[1], 0, c2[0], c2[1], 0, a[0], a[1], 0, c2[0], c2[1], 0, b[0], b[1], 0], 3));
    this.push(g, c, x, y, z, 0, ry, 0);
  }
  torus(r: number, t: number, c: number, x: number, y: number, z: number, rx = 0, ry = 0, arc = Math.PI * 2): void {
    this.push(new THREE.TorusGeometry(r, t, 5, 12, arc), c, x, y, z, rx, ry, 0);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

function jitterGeometry(g: THREE.BufferGeometry, amt: number, seed: number): void {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const kx = Math.round(x * 10), ky = Math.round(y * 10), kz = Math.round(z * 10);
    p.setXYZ(i, x + (hash2(kx, ky + kz * 7, seed) - 0.5) * amt, y + (hash2(ky, kz + kx * 3, seed + 1) - 0.5) * amt * 0.5, z + (hash2(kz, kx + ky * 5, seed + 2) - 0.5) * amt);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
}

// ---------------------------------------------------------------------------------------------
// Prop / obstacle kinds
// ---------------------------------------------------------------------------------------------
interface KindDef { geo: THREE.BufferGeometry; r: number; smoke?: [number, number, number]; shadow: boolean; bob?: boolean }

function pick<T>(arr: T[], r: Rng): T { return arr[Math.floor(r() * arr.length) % arr.length]; }

function buildKind(kind: string, theme: Theme, st: ThemeStyle, rng: Rng): KindDef {
  const b = new GB();
  const snow = theme === 'snow';
  const wood = 0x8a5a34, darkWood = 0x5e3b22, stone = 0xb9b4aa, metal = 0x6d757e, white = 0xf7f7f2;
  let r = 10, smoke: [number, number, number] | undefined, shadow = true, bob = false;
  const leaf = st.leaf;
  switch (kind) {
    case 'tree': {
      b.cyl(2.2, 3, 16, 7, 0x7a4f2e, 0, 0, 0);
      b.ball(13, leaf[0], 0, 24, 0, 1, 0.9, 1);
      b.ball(9, leaf[1 % leaf.length], 7, 30, 3);
      b.ball(8.5, leaf[2 % leaf.length], -6, 31, -4);
      b.ball(7, leaf[0], 1, 37, -1);
      if (snow) b.ball(8, white, 0, 38, 0, 1, 0.45, 1);
      r = 16; break;
    }
    case 'pine': {
      const g = theme === 'snow' ? 0x2d6a50 : 0x2f7a46;
      b.cyl(2, 2.6, 8, 6, 0x6b4428, 0, 0, 0);
      b.cone(14, 18, 8, g, 0, 6, 0);
      b.cone(11, 16, 8, mixHex(g, 0x000000, 0.08), 0, 16, 0);
      b.cone(7.5, 14, 8, g, 0, 26, 0);
      if (snow) {
        b.cone(9.5, 6, 8, white, 0, 17.5, 0);
        b.cone(7, 6, 8, white, 0, 27.5, 0);
        b.cone(4.2, 6.5, 8, white, 0, 33.6, 0);
      }
      r = 13; break;
    }
    case 'bush': {
      const c = snow ? 0x3e6e58 : leaf[0];
      b.ball(7, c, 0, 5, 0, 1, 0.8, 1);
      b.ball(5, leaf[1 % leaf.length], 5, 4, 2);
      b.ball(5, mixHex(c, 0xffffff, 0.1), -4, 4, -3);
      if (snow) b.ball(5.5, white, 0, 9, 0, 1, 0.4, 1);
      r = 9; break;
    }
    case 'rock': case 'boulder': {
      const base = theme === 'canyon' ? 0xb0653f : theme === 'volcanic' ? 0x3b3330 : theme === 'snow' ? 0x8a93a2 : theme === 'sky' ? 0xb4aab6 : 0x9a9a98;
      const s = kind === 'boulder' ? 2.2 : 1;
      b.rock(8 * s, base, 0, 3 * s, 0, 1, 0.65, 0.9, rng());
      b.rock(4.5 * s, mixHex(base, 0x000000, 0.12), 7 * s, 1.5 * s, 3 * s, 1, 0.7, 1, rng());
      if (snow) b.ball(6 * s, white, -1 * s, 6.2 * s, 0, 1, 0.3, 0.85, 0);
      if (theme === 'volcanic') b.rock(3 * s, 0xff6a20, -5 * s, 0.6 * s, -4 * s, 1, 0.4, 1);
      r = kind === 'boulder' ? 20 : 9; break;
    }
    case 'flowers': {
      b.ball(6, 0x4f9a3c, 0, 0.3, 0, 1, 0.22, 1, 0);
      const cols = [0xff6b8a, 0xffd23f, 0xffffff, 0xb57bff, 0xff8f3f];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + rng(), rr = 2 + rng() * 3.2;
        b.cyl(0.25, 0.25, 2.5, 3, 0x3c8a30, Math.cos(a) * rr, 0, Math.sin(a) * rr);
        b.ball(1.3, pick(cols, rng), Math.cos(a) * rr, 2.8, Math.sin(a) * rr, 1, 0.7, 1, 0);
      }
      shadow = false; r = 8; break;
    }
    case 'blanket': {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b.box(6, 0.5, 5, (i + j) % 2 ? 0xe04848 : 0xfaf4ea, -9 + i * 6, 0, -7.5 + j * 5);
      b.ball(2, 0xe8b04a, 6, 0.8, 4, 1, 0.5, 1, 0);
      b.ball(1.6, 0xd03a3a, 8.5, 0.8, 2, 1, 1, 1, 0);
      shadow = false; r = 14; break;
    }
    case 'basket': {
      b.cyl(3.2, 2.6, 3.5, 8, 0xc8955a, 0, 0, 0);
      b.box(6.6, 0.4, 3.6, 0xe04848, 0, 3.5, 0);
      b.torus(2.6, 0.35, 0x8a5a34, 0, 3.6, 0, 0, 0, Math.PI);
      r = 4; break;
    }
    case 'umbrella': {
      b.cyl(0.4, 0.4, 17, 5, white, 0, 0, 0);
      b.cone(12, 4.5, 8, 0xf2c14e, 0, 13.5, 0, 0, 0, 0, 0xffffff);
      r = 12; break;
    }
    case 'bench': {
      for (const sx of [-7, 7]) for (const sz of [-1.8, 1.8]) b.box(0.9, 4, 0.9, 0x3a3f44, sx, 0, sz);
      b.box(18, 1.1, 5, wood, 0, 4, 0);
      b.box(18, 4, 0.8, wood, 0, 5.4, -2.6);
      if (snow) b.box(17.5, 0.6, 4.6, white, 0, 5.1, 0);
      r = 9; break;
    }
    case 'lamp': {
      b.cyl(0.8, 1.2, 2, 6, 0x2f3b35, 0, 0, 0);
      b.cyl(0.55, 0.7, 22, 6, 0x2f3b35, 0, 0, 0);
      b.cyl(2.2, 1.4, 3.4, 6, 0x2f3b35, 0, 22, 0);
      b.ball(1.9, 0xfff1a8, 0, 23.2, 0, 1, 1, 1, 0);
      b.cone(2.6, 1.8, 6, 0x2f3b35, 0, 25.2, 0);
      r = 3; break;
    }
    case 'fence': {
      for (const x of [-13, 0, 13]) b.box(1.3, 7, 1.3, wood, x, 0, 0);
      b.box(28, 1, 0.8, wood, 0, 2.5, 0);
      b.box(28, 1, 0.8, wood, 0, 5.2, 0);
      if (snow) b.box(28, 0.6, 1.2, white, 0, 6.2, 0);
      r = 14; break;
    }
    case 'lilypad': {
      b.cyl(5, 5, 0.3, 10, 0x4caf50, 0, 0.15, 0);
      b.ball(1.2, 0xff9ac0, 1, 0.8, 1, 1, 0.7, 1, 0);
      shadow = false; bob = true; r = 6; break;
    }
    case 'duck': {
      b.ball(3, 0xf6f2e8, 0, 1.2, 0, 1.35, 0.8, 0.95);
      b.ball(1.8, 0x2f7d4a, 3.2, 4, 0);
      b.box(2.2, 0.6, 1.1, 0xf29a2e, 5.2, 3.6, 0);
      b.ball(1.5, 0x8a6a4a, -2.8, 2.6, 0, 1, 0.6, 1, 0);
      bob = true; r = 4; break;
    }
    case 'reeds': {
      for (let i = 0; i < 7; i++) {
        const a = rng() * Math.PI * 2, rr = rng() * 3.5, h = 9 + rng() * 6;
        b.cone(0.6, h, 4, i % 2 ? 0x5a8a3a : 0x6e9a40, Math.cos(a) * rr, 0, Math.sin(a) * rr, (rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3);
        if (i % 2 === 0) b.cyl(0.8, 0.8, 2.6, 5, 0x6b4428, Math.cos(a) * rr, h * 0.62, Math.sin(a) * rr);
      }
      shadow = false; r = 5; break;
    }
    case 'house': {
      const walls = theme === 'snow' ? 0xb07a52 : theme === 'harbour' ? 0xf0e2c8 : 0xf2e6d0;
      const roof = theme === 'snow' ? 0xf4f8fc : theme === 'harbour' ? 0x3d6fa8 : 0xc8553d;
      b.box(40, 22, 30, walls, 0, 0, 0);
      b.box(40.5, 2, 30.5, mixHex(walls, 0x000000, 0.25), 0, 0, 0);
      b.prism(44, 34, 15, roof, 0, 22, 0);
      if (theme === 'snow') b.prism(44.4, 34.4, 2.2, 0x8a5a34, 0, 21, 0);
      b.box(5, 16, 5, 0x9a4a3a, 11, 26, -7);
      b.box(6, 11, 0.8, darkWood, -6, 0, 15.2);
      const win = theme === 'snow' ? 0xffd77a : 0x9fd3f0;
      for (const x of [6, 14]) b.box(5, 5, 0.8, win, x, 9, 15.2);
      for (const z of [-7, 7]) b.box(0.8, 5, 5, win, 20.2, 9, z);
      for (const z of [-7, 7]) b.box(0.8, 5, 5, win, -20.2, 9, z);
      smoke = [11, 44, -7]; r = 30; break;
    }
    case 'chapel': {
      const walls = 0xe8dccb, roof = theme === 'snow' ? 0xf4f8fc : 0x7a4a3a;
      b.box(46, 26, 32, walls, -6, 0, 0);
      b.prism(50, 36, 18, roof, -6, 26, 0);
      b.box(16, 46, 16, walls, 22, 0, 0);
      b.cone(12, 26, 4, roof === 0xf4f8fc ? 0x5a6a80 : roof, 22, 46, 0, 0, Math.PI / 4);
      b.box(1.2, 8, 1.2, 0xe0b84a, 22, 72, 0);
      b.box(5, 1.2, 1.2, 0xe0b84a, 22, 77, 0);
      b.box(8, 12, 0.8, darkWood, 30.4, 0, 0, Math.PI / 2);
      b.ball(3.5, 0xffd77a, 30.5, 34, 0, 0.3, 1, 1, 0);
      for (const x of [-20, -6, 8]) b.box(4, 8, 0.8, 0xffd77a, x, 10, 16.2);
      r = 38; break;
    }
    case 'boat': {
      const hull = pick([0xd04a3a, 0x2f6fb0, 0xf2c14e, 0x3a9a6a], rng);
      b.box(28, 5, 13, hull, -2, -2, 0);
      b.prism(13, 13, 8, hull, 13.5, -2, 0, 0); // bow wedge (as a ridge)
      b.box(29, 1, 13.6, white, -2, 2.6, 0);
      b.box(11, 7, 9, white, -6, 3, 0);
      b.box(12, 1, 10, 0x2f4f6f, -6, 10, 0);
      b.cyl(0.6, 0.6, 26, 5, darkWood, 4, 3, 0);
      b.tri([0, 0], [0, 20], [12, 0], 0xfaf6ee, 4.6, 6, 0);
      bob = true; r = 22; break;
    }
    case 'buoy': {
      b.cyl(2.6, 3, 4, 8, 0xe04040, 0, -1, 0);
      b.cyl(2, 2.6, 2.5, 8, white, 0, 3, 0);
      b.cone(1.6, 3.5, 6, 0xe04040, 0, 5.5, 0);
      b.ball(0.9, 0xfff1a8, 0, 9.2, 0, 1, 1, 1, 0);
      bob = true; r = 4; break;
    }
    case 'crate': {
      const c = theme === 'volcanic' ? 0x8a6a3a : 0xb07a44;
      b.box(10, 10, 10, c, 0, 0, 0);
      b.box(10.5, 1.4, 10.5, mixHex(c, 0x000000, 0.3), 0, 0.3, 0);
      b.box(10.5, 1.4, 10.5, mixHex(c, 0x000000, 0.3), 0, 8.3, 0);
      b.box(10.6, 9, 1.2, mixHex(c, 0x000000, 0.2), 0, 0.5, 0, 0, Math.PI / 4.6);
      r = 6; break;
    }
    case 'crates': {
      const c = 0xb07a44, d = 0x7a5230;
      const crate = (x: number, y: number, z: number, ry: number, s: number) => {
        b.box(12 * s, 12 * s, 12 * s, c, x, y, z, ry);
        b.box(12.4 * s, 1.6 * s, 12.4 * s, d, x, y + 0.4, z, ry);
        b.box(12.4 * s, 1.6 * s, 12.4 * s, d, x, y + 10 * s, z, ry);
      };
      crate(-6, 0, -4, 0.1, 1); crate(7, 0, -3, -0.2, 1); crate(0, 12, -3, 0.4, 0.95); crate(-2, 0, 9, 0.6, 0.8);
      b.box(14, 1.2, 8, 0xd8c090, 10, 0, 11, 0.3);
      r = 20; break;
    }
    case 'barrel': {
      const c = theme === 'volcanic' ? pick([0xc0392b, 0x2f6fb0, 0xd9a520], rng) : 0x8a5a35;
      b.cyl(4, 4, 10, 10, c, 0, 0, 0);
      b.cyl(4.25, 4.25, 1, 10, 0x3a3a3a, 0, 1.4, 0);
      b.cyl(4.25, 4.25, 1, 10, 0x3a3a3a, 0, 7.6, 0);
      b.cyl(3.6, 3.6, 0.3, 10, mixHex(c, 0x000000, 0.3), 0, 10, 0);
      r = 5; break;
    }
    case 'barrels': {
      const cols = theme === 'volcanic' ? [0xc0392b, 0x2f6fb0, 0xd9a520, 0x3a9a6a] : [0x8a5a35, 0x9a6a3f, 0x7a4a2a];
      const bar = (x: number, z: number, y = 0) => {
        const c = pick(cols, rng);
        b.cyl(5, 5, 12, 10, c, x, y, z);
        b.cyl(5.3, 5.3, 1.2, 10, 0x333333, x, y + 1.6, z);
        b.cyl(5.3, 5.3, 1.2, 10, 0x333333, x, y + 9.2, z);
      };
      bar(-6, -5); bar(5, -6); bar(-1, 5); bar(10, 6); bar(-1, -1, 12);
      b.cylX(5, 12, 10, pick(cols, rng), -12, 5, 10, 0.6);
      r = 18; break;
    }
    case 'container': {
      const c = pick([0xe07b39, 0x2f6fb0, 0xc0392b, 0x3a9a6a], rng);
      b.box(54, 22, 22, c, 0, 0, 0);
      for (let i = 0; i < 9; i++) {
        b.box(1.2, 21, 22.8, mixHex(c, 0x000000, 0.2), -24 + i * 6, 0.5, 0);
      }
      b.box(54.6, 1.2, 22.6, mixHex(c, 0xffffff, 0.15), 0, 21.4, 0);
      b.box(0.8, 20, 20, mixHex(c, 0x000000, 0.3), 27.2, 1, 0);
      r = 28; break;
    }
    case 'crane': {
      const y = 0xf2c230, dk = 0x3a3a3a;
      b.box(30, 4, 30, 0x8a8a8a, 0, 0, 0);
      for (const sx of [-10, 10]) for (const sz of [-10, 10]) b.box(3, 16, 3, y, sx, 4, sz);
      b.box(26, 3, 26, y, 0, 20, 0);
      b.box(7, 56, 7, y, 0, 23, 0);
      for (let i = 0; i < 6; i++) b.box(7.6, 1, 7.6, dk, 0, 28 + i * 9, 0);
      b.box(12, 10, 10, white, 4, 79, 0);
      b.box(74, 3.5, 4.5, y, 30, 86, 0);
      b.box(22, 3.5, 4.5, y, -16, 86, 0);
      b.box(9, 9, 8, 0x6d757e, -22, 80, 0);
      b.cyl(0.4, 0.4, 40, 4, dk, 58, 46, 0);
      b.box(5, 4, 3, 0xd04a3a, 58, 42, 0);
      r = 28; break;
    }
    case 'lighthouse': {
      b.cyl(17, 19, 8, 12, 0xa8a49a, 0, 0, 0);
      for (let i = 0; i < 5; i++) {
        const r0 = 12.5 - i * 0.9;
        b.cyl(r0 - 0.9, r0, 12, 12, i % 2 ? 0xd04a3a : white, 0, 8 + i * 12, 0);
      }
      b.cyl(11, 11, 2, 12, 0x3a3a3a, 0, 68, 0);
      b.cyl(6.5, 6.5, 9, 10, 0xfff1a8, 0, 70, 0);
      b.cone(8.5, 9, 10, 0xd04a3a, 0, 79, 0);
      b.ball(1.4, 0xe0b84a, 0, 88.5, 0, 1, 1, 1, 0);
      r = 24; break;
    }
    case 'shed': {
      b.box(56, 26, 46, 0xb05a3c, 0, 0, 0);
      b.prism(60, 50, 13, 0x6d757e, 0, 26, 0);
      b.box(20, 18, 0.8, 0x5a4a3a, 0, 0, 23.2);
      for (const x of [-18, 18]) b.box(7, 6, 0.8, 0x9fd3f0, x, 12, 23.2);
      b.box(4, 10, 4, 0x8a8a8a, 18, 30, -10);
      smoke = [18, 41, -10]; r = 32; break;
    }
    case 'bollard': {
      b.cyl(1.8, 2.2, 4, 8, 0x2f3438, 0, 0, 0);
      b.ball(2.2, 0x2f3438, 0, 4, 0, 1, 0.6, 1, 0);
      r = 3; break;
    }
    case 'rope': {
      b.torus(3, 0.8, 0xc8a46a, 0, 0.8, 0, Math.PI / 2);
      b.torus(1.8, 0.8, 0xc8a46a, 0, 2, 0, Math.PI / 2);
      shadow = false; r = 5; break;
    }
    case 'net': {
      b.box(20, 0.6, 14, 0x6b5a3a, 0, 0, 0);
      for (let i = 0; i < 4; i++) b.ball(1.3, 0xf28a2e, -8 + i * 5.3, 0.8, -6 + (i % 2) * 12, 1, 1, 1, 0);
      shadow = false; r = 12; break;
    }
    case 'gull': {
      b.ball(2, white, 0, 2.2, 0, 1.6, 0.9, 0.9);
      b.ball(1.3, white, 2.6, 3.6, 0);
      b.box(1.6, 0.5, 0.6, 0xf2c230, 4.2, 3.3, 0);
      b.box(4, 0.6, 1.2, 0x9aa3ad, -0.6, 2.8, 1.6, 0.2);
      b.box(4, 0.6, 1.2, 0x9aa3ad, -0.6, 2.8, -1.6, -0.2);
      for (const z of [-0.7, 0.7]) b.box(0.3, 1.2, 0.3, 0xf2a030, 0, 0, z);
      shadow = false; r = 4; break;
    }
    case 'mesa': {
      const tiers = [0xb5552f, 0xc8693a, 0xd98447, 0xe8a060];
      const g = new GB();
      g.cyl(44, 52, 20, 10, tiers[0], 0, 0, 0, 0, rng());
      g.cyl(41, 44, 4, 10, tiers[1], 0, 20, 0, 0, rng());
      g.cyl(36, 41, 18, 10, tiers[1], 0, 24, 0, 0, rng());
      g.cyl(33, 36, 4, 10, tiers[2], 0, 42, 0, 0, rng());
      g.cyl(30, 33, 12, 10, tiers[2], 0, 46, 0, 0, rng());
      g.cyl(28, 30, 3, 10, tiers[3], 0, 58, 0, 0, rng());
      const gg = g.build();
      jitterGeometry(gg, 7, Math.floor(rng() * 1000));
      const p = gg.getAttribute('position') as THREE.BufferAttribute, c = gg.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { b.pos.push(p.getX(i), p.getY(i), p.getZ(i)); b.col.push(c.getX(i), c.getY(i), c.getZ(i)); }
      gg.dispose();
      for (let i = 0; i < 4; i++) { const a = rng() * Math.PI * 2; b.rock(5 + rng() * 5, 0xa04a2a, Math.cos(a) * 52, 2, Math.sin(a) * 52, 1, 0.7, 1, rng()); }
      b.ball(10, 0x8a9a4a, 6, 61, 4, 1, 0.25, 1, 0);
      r = 50; break;
    }
    case 'cactus': {
      const g = 0x4f9a4a;
      b.cyl(3.2, 3.6, 24, 8, g, 0, 0, 0);
      b.ball(3.2, g, 0, 24, 0, 1, 0.8, 1);
      b.cylX(2.2, 7, 6, g, 6, 9, 0);
      b.cyl(2.2, 2.2, 9, 6, g, 9, 9, 0);
      b.ball(2.2, g, 9, 18, 0, 1, 0.8, 1);
      b.cylX(2, 5, 6, g, -5, 13, 0);
      b.cyl(2, 2, 6, 6, g, -7.5, 13, 0);
      b.ball(2, g, -7.5, 19, 0, 1, 0.8, 1);
      b.ball(1.3, 0xff7aa8, 0, 27, 0, 1, 1, 1, 0);
      r = 7; break;
    }
    case 'drybush': {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.cone(0.7, 8 + rng() * 4, 4, i % 2 ? 0x9a7a4a : 0x7a8a4a, Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
      }
      shadow = false; r = 7; break;
    }
    case 'palm': {
      let x = 0, y = 0, tilt = 0;
      for (let i = 0; i < 5; i++) { b.cyl(1.6, 2, 7.4, 6, i % 2 ? 0x8a6a40 : 0x9a7a4a, x, y, 0, 0, 0, -tilt); x += Math.sin(tilt) * 7; y += Math.cos(tilt) * 7; tilt += 0.07; }
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const g = new THREE.BoxGeometry(16, 0.6, 4); g.translate(8, 0, 0);
        b.push(g, i % 2 ? 0x3f9a3f : 0x56b04a, x, y + 1, 0, 0, a, -0.45);
      }
      for (let i = 0; i < 3; i++) b.ball(1.3, 0x6b4428, x + Math.cos(i * 2) * 1.6, y - 0.6, Math.sin(i * 2) * 1.6, 1, 1, 1, 0);
      r = 14; break;
    }
    case 'wagon': {
      b.box(24, 5, 12, wood, 0, 5, 0);
      for (const sx of [-8, 8]) for (const sz of [-7, 7]) b.push(new THREE.CylinderGeometry(4.5, 4.5, 1.2, 10), 0x5e3b22, sx, 4.5, sz, Math.PI / 2, 0, 0);
      const cv = new THREE.CylinderGeometry(6.5, 6.5, 20, 8, 1, true, -Math.PI / 2, Math.PI);
      cv.rotateZ(Math.PI / 2);
      b.push(cv, 0xf0e6d2, 0, 10, 0);
      r = 16; break;
    }
    case 'sign': {
      b.cyl(0.6, 0.6, 12, 5, wood, 0, 0, 0);
      b.box(11, 5, 0.9, 0xc8955a, 2.5, 8, 0);
      r = 5; break;
    }
    case 'bones': {
      for (let i = 0; i < 4; i++) b.cylX(0.7, 6 + rng() * 4, 5, 0xf4eee0, (rng() - 0.5) * 8, 0.7, (rng() - 0.5) * 8, rng() * 3);
      b.ball(2, 0xf4eee0, 2, 1.5, 2, 1.2, 0.9, 1);
      shadow = false; r = 8; break;
    }
    case 'skull': {
      const bone = 0xf2ead8;
      b.ball(12, bone, 0, 9, 0, 1.1, 0.85, 1.05);
      b.ball(7, bone, 0, 6, 11, 0.9, 0.8, 1.1);
      for (const sx of [-1, 1]) {
        b.ball(3, 0x3a2a24, sx * 5, 11, 9.5, 1, 1, 0.6, 0);
        const g = new THREE.ConeGeometry(2.6, 18, 6); g.translate(0, 9, 0);
        b.push(g, 0xe0d4b8, sx * 11, 13, 0, 0, 0, -sx * 1.25);
      }
      b.rock(6, 0xc87a4a, -12, 2, -8, 1, 0.6, 1);
      r = 18; break;
    }
    case 'tumbleweed': {
      b.ball(4.5, 0xb08a50, 0, 4.5, 0, 1, 1, 1, 1);
      shadow = false; r = 5; break;
    }
    case 'snowman': {
      b.ball(9, white, 0, 8, 0);
      b.ball(6.5, white, 0, 20, 0);
      b.ball(4.6, white, 0, 29.5, 0);
      b.cyl(5.2, 5.6, 1.6, 10, 0xc0392b, 0, 24.5, 0);
      b.box(2.4, 7, 1.2, 0xc0392b, 3, 18, 4.4, 0, 0, 0.2);
      const carrot = new THREE.ConeGeometry(0.9, 5, 6); carrot.rotateX(Math.PI / 2); carrot.translate(0, 0, 2.5);
      b.push(carrot, 0xf28a2e, 0, 29.5, 4.3);
      for (const sx of [-1.7, 1.7]) b.ball(0.7, 0x222222, sx, 31, 3.9, 1, 1, 1, 0);
      for (const y of [12, 17, 21.5]) b.ball(0.8, 0x222222, 0, y, 8.6 - Math.abs(y - 17) * 0.3, 1, 1, 1, 0);
      b.cyl(4, 4, 0.8, 10, 0x222222, 0, 33.4, 0);
      b.cyl(2.8, 2.8, 5, 10, 0x222222, 0, 34, 0);
      r = 10; break;
    }
    case 'well': {
      b.cyl(9, 9.5, 6, 12, stone, 0, 0, 0);
      b.cyl(7, 7, 0.4, 12, 0x2a3a4a, 0, 6, 0);
      for (const x of [-8, 8]) b.box(1.6, 16, 1.6, wood, x, 6, 0);
      b.prism(22, 16, 7, snow ? white : 0x8a4a3a, 0, 21, 0);
      b.cylX(0.8, 16, 5, darkWood, 0, 17, 0);
      b.cyl(1.6, 1.4, 3, 7, 0x6d757e, 0, 10, 0);
      r = 16; break;
    }
    case 'sled': {
      for (const z of [-4, 4]) b.box(17, 0.8, 1, 0x3a3a3a, 0, 0, z);
      b.box(13, 1, 9, 0xc0392b, -1, 2.4, 0);
      b.box(1, 3, 9, 0xc0392b, 6, 2.4, 0);
      r = 10; break;
    }
    case 'logs': {
      b.cylX(2.6, 18, 8, 0x7a4f2e, 0, 2.6, -2.8);
      b.cylX(2.6, 18, 8, 0x8a5a34, 0, 2.6, 2.8);
      b.cylX(2.6, 18, 8, 0x6b4428, 0, 7, 0);
      if (snow) b.box(17, 1, 5, white, 0, 9.4, 0);
      r = 12; break;
    }
    case 'lantern': {
      b.cyl(0.6, 0.8, 12, 5, 0x2f3438, 0, 0, 0);
      b.box(3.4, 4, 3.4, 0x2f3438, 0, 12, 0);
      b.ball(1.5, 0xffd27a, 0, 14, 0, 1, 1, 1, 0);
      b.cone(2.6, 2, 4, 0x2f3438, 0, 16, 0, 0, Math.PI / 4);
      r = 3; break;
    }
    case 'cart': {
      b.box(16, 6, 10, wood, 0, 4, 0);
      for (const z of [-6, 6]) b.push(new THREE.CylinderGeometry(4.5, 4.5, 1, 10), darkWood, 0, 4.5, z, Math.PI / 2, 0, 0);
      for (const z of [-3, 3]) b.box(10, 0.8, 0.8, darkWood, 12, 5, z);
      b.ball(4, theme === 'volcanic' ? 0x3a3230 : 0x8a9a4a, 0, 10, 0, 1.4, 0.6, 0.9);
      r = 14; break;
    }
    case 'tank': {
      const c = 0xb8bcc2;
      b.cyl(30, 30, 3, 16, 0x7a7a7a, 0, 0, 0);
      b.cyl(27, 27, 38, 16, c, 0, 3, 0);
      const dome = new THREE.SphereGeometry(27, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      b.push(dome, mixHex(c, 0xffffff, 0.1), 0, 41, 0, 0, 0, 0, 1, 0.45, 1);
      b.cyl(27.6, 27.6, 3, 16, 0xd9a520, 0, 14, 0);
      b.cyl(27.6, 27.6, 1.5, 16, 0x5a5f66, 0, 30, 0);
      b.box(4, 40, 2, 0x5a5f66, 0, 3, 27.5);
      b.cyl(1.5, 1.5, 8, 6, 0x5a5f66, 8, 50, 0);
      r = 30; break;
    }
    case 'smokestack': {
      b.box(40, 14, 40, 0x7a3a2e, 0, 0, 0);
      b.box(42, 2, 42, 0x4a4a4a, 0, 14, 0);
      b.cyl(10, 14, 72, 12, 0x9a4a38, 0, 16, 0);
      b.cyl(9.2, 10, 10, 12, white, 0, 88, 0);
      b.cyl(8.8, 9.2, 10, 12, 0xc0392b, 0, 98, 0);
      b.cyl(10, 10, 3, 12, 0x2a2a2a, 0, 108, 0);
      b.box(6, 10, 0.8, 0x3a3a3a, 0, 2, 20.2);
      smoke = [0, 114, 0]; r = 32; break;
    }
    case 'pipes': {
      const c = 0x8c949c, rust = 0xb06a3a;
      for (const [z, y, col] of [[-9, 6, c], [0, 6, rust], [9, 6, c]] as [number, number, number][]) b.cylX(3.6, 46, 10, col, 0, y, z);
      b.cyl(4, 4, 28, 10, c, 22, 0, -9);
      b.ball(4.4, c, 22, 6, -9, 1, 1, 1, 1);
      b.cyl(4, 4, 18, 10, rust, -20, 0, 0);
      b.torus(4, 0.8, 0xd04a3a, -20, 21, 0, Math.PI / 2);
      for (const x of [-12, 12]) b.box(3, 6, 26, 0x4a4f55, x, 0, 0);
      b.box(8, 6, 8, 0x4a4f55, 22, 22, -9);
      r = 24; break;
    }
    case 'pipe': {
      b.cylX(3, 60, 10, 0xb06a3a, 0, 6, 0);
      for (const x of [-28, 28]) b.torus(3.2, 0.6, 0x6a3a2a, x, 6, 0, 0, Math.PI / 2);
      for (const x of [-20, 0, 20]) b.box(2, 4, 6, 0x4a4f55, x, 0, 0);
      r = 30; break;
    }
    case 'boiler': {
      b.box(52, 4, 30, 0x4a4f55, 0, 0, 0);
      b.cylX(15, 46, 14, 0x5c6670, 0, 19, 0);
      for (const x of [-23, 23]) b.ball(15, 0x6a747e, x, 19, 0, 0.35, 1, 1);
      for (const x of [-12, 0, 12]) b.push(new THREE.CylinderGeometry(15.5, 15.5, 1.6, 14), 0xd9a520, x, 19, 0, 0, 0, Math.PI / 2);
      b.cyl(4, 4.6, 30, 10, 0x3a3f44, -14, 30, 0);
      b.ball(3, 0xff7a2a, 18, 12, 15, 1, 1, 0.4, 0);
      smoke = [-14, 63, 0]; r = 30; break;
    }
    case 'vent': {
      b.box(14, 1, 14, 0x2a2a2e, 0, 0, 0);
      for (let i = 0; i < 5; i++) b.box(12, 1.1, 1.3, 0xff7a2a, 0, 0.1, -5 + i * 2.5);
      shadow = false; r = 8; break;
    }
    case 'gear': {
      b.cyl(10, 10, 3, 16, 0x8a5a3a, 0, 0, 0);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; b.box(3.4, 3, 4, 0x8a5a3a, Math.cos(a) * 11, 0, Math.sin(a) * 11, -a); }
      b.cyl(3, 3, 3.6, 8, 0x4a4f55, 0, 0, 0);
      shadow = false; r = 12; break;
    }
    case 'ruin': {
      const m = 0xece6d8, m2 = 0xd8d0c0;
      b.box(46, 4, 34, m2, 0, 0, 0);
      b.cyl(4, 4.6, 34, 8, m, -15, 4, -9);
      b.cyl(4, 4.6, 24, 8, m, 15, 4, -9);
      b.cyl(4, 4.6, 12, 8, m, -15, 4, 9);
      b.box(40, 4, 8, m, 0, 38, -9);
      b.cylX(4, 22, 8, m2, 10, 8, 10, 0.5);
      for (let i = 0; i < 5; i++) b.ball(2.4, 0x5aa04a, -15 + (rng() - 0.5) * 5, 6 + rng() * 26, -9 + 4.2, 1, 1, 0.6, 0);
      b.box(40.5, 1.2, 8.4, 0xe0b84a, 0, 37, -9);
      r = 28; break;
    }
    case 'crystal': {
      const c1 = pick([0xb48cff, 0x7fe0ff, 0xff9ad8], rng);
      b.push(new THREE.OctahedronGeometry(6, 0), c1, 0, 15, 0, 0, rng(), 0, 1, 2.6, 1);
      b.push(new THREE.OctahedronGeometry(4, 0), mixHex(c1, 0xffffff, 0.3), 6, 8, 2, 0, 0.5, 0.5, 1, 2.2, 1);
      b.push(new THREE.OctahedronGeometry(3.5, 0), mixHex(c1, 0x000000, 0.1), -5, 6, -2, 0.3, 0.2, -0.5, 1, 2.2, 1);
      b.rock(5, 0xb4aab6, 0, 1, 0, 1.4, 0.5, 1.2);
      r = 10; break;
    }
    case 'windmill': {
      b.cyl(9, 14, 50, 8, 0xf0e6d2, 0, 0, 0);
      b.cone(12, 13, 8, 0xc8553d, 0, 50, 0);
      b.box(7, 12, 0.8, darkWood, 0, 0, 13.4);
      for (const y of [20, 34]) b.box(4, 5, 0.8, 0x9fd3f0, 0, y, 12.4 - (y - 20) * 0.08);
      r = 26; break;
    }
    case 'statue': {
      const c = theme === 'sky' ? 0xf2eee6 : 0xb8b4aa;
      b.box(20, 10, 20, mixHex(c, 0x000000, 0.12), 0, 0, 0);
      b.box(16, 3, 16, c, 0, 10, 0);
      b.cyl(4.5, 6, 16, 8, 0x8c9a7a, 0, 13, 0);
      b.ball(4.6, 0x8c9a7a, 0, 32, 0);
      b.cyl(1.4, 1.6, 12, 6, 0x8c9a7a, 4.5, 24, 0, 0, 0, -0.5);
      b.ball(2.2, 0xe0b84a, 10.5, 34.5, 0, 1, 1, 1, 0);
      r = 20; break;
    }
    case 'pillar': {
      b.box(11, 3, 11, 0xd8d0c0, 0, 0, 0);
      b.cyl(4, 4.6, 22, 8, 0xece6d8, 0, 3, 0);
      b.rock(4.2, 0xece6d8, 0, 25, 0, 1, 0.6, 1);
      r = 8; break;
    }
    case 'banner': {
      b.cyl(0.6, 0.7, 30, 5, 0xe0b84a, 0, 0, 0);
      b.ball(1.3, 0xe0b84a, 0, 30.5, 0, 1, 1, 1, 0);
      b.box(11, 9, 0.4, pick([0x5a7ad8, 0xd85a7a, 0x5ab88a], rng), 5.8, 19, 0);
      r = 4; break;
    }
    case 'cloud': {
      b.ball(16, 0xffffff, 0, 0, 0, 1.3, 0.7, 1);
      b.ball(12, 0xf4f6ff, 16, -2, 4, 1.2, 0.7, 1);
      b.ball(13, 0xf8f8ff, -17, -3, -2, 1.2, 0.65, 1);
      b.ball(10, 0xffffff, 4, 7, -6, 1.1, 0.8, 1);
      b.ball(9, 0xeef0fb, -6, -6, 10, 1.4, 0.5, 1);
      shadow = false; r = 40; break;
    }
    case 'tuft': {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        b.cone(0.55, 3.5 + (i % 2) * 1.5, 3, i % 2 ? leaf[0] : leaf[1 % leaf.length], Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      }
      shadow = false; r = 2; break;
    }
    case 'pebble': {
      const c = theme === 'volcanic' ? 0x2a2422 : 0x9a6a4a;
      b.rock(1.8, c, 0, 0.6, 0, 1, 0.6, 1);
      b.rock(1.1, mixHex(c, 0xffffff, 0.15), 2.4, 0.3, 1.2, 1, 0.6, 1);
      shadow = false; r = 2; break;
    }
    case 'drift': {
      b.ball(6, 0xfbfdff, 0, 0, 0, 1.4, 0.32, 1, 1);
      b.ball(3.5, 0xf2f7fd, 5, 0, 2, 1.2, 0.35, 1, 1);
      shadow = false; r = 6; break;
    }
    default: {
      // unknown kind: a friendly rock
      return buildKind('rock', theme, st, rng);
    }
  }
  return { geo: b.build(), r, smoke, shadow, bob };
}

/** Windmill blades (spun in update). Hub at origin, blades in the xy plane. */
function buildBlades(): THREE.BufferGeometry {
  const b = new GB();
  b.ball(2.2, 0x6b4428, 0, 0, 0, 1, 1, 1, 0);
  for (let i = 0; i < 4; i++) {
    const g = new THREE.BoxGeometry(4.5, 26, 0.6); g.translate(0, 15, 0);
    b.push(g, 0xf7f2e8, 0, 0, 0.8, 0, 0, (i / 4) * Math.PI * 2);
    const s = new THREE.BoxGeometry(0.8, 27, 1); s.translate(-2.4, 15, 0);
    b.push(s, 0x6b4428, 0, 0, 0.8, 0, 0, (i / 4) * Math.PI * 2);
  }
  return b.build();
}

// ---------------------------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------------------------
function detailTexture(kind: ThemeStyle['detail'], seed: number, size: number): HTMLCanvasElement {
  const c = makeCanvas(size, size), ctx = ctx2d(c);
  const rng = mulberry32(seed), n = makeNoise(seed);
  const img = ctx.createImageData(size, size);
  const per = size / 8; // noise period so it tiles: lattice of 8 cells
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // tileable fbm via wrapping lattice
      let v = 0, amp = 0.5, norm = 0;
      for (let o = 0; o < 4; o++) {
        const cells = 8 << o, f = cells / size;
        const fx = x * f, fy = y * f;
        const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
        const w = (i: number) => ((i % cells) + cells) % cells;
        const a = hash2(w(ix), w(iy), seed + o), b2 = hash2(w(ix + 1), w(iy), seed + o), c2 = hash2(w(ix), w(iy + 1), seed + o), d = hash2(w(ix + 1), w(iy + 1), seed + o);
        v += (a + (b2 - a) * ux + (c2 - a) * uy + (a - b2 - c2 + d) * ux * uy) * amp; norm += amp; amp *= 0.5;
      }
      v /= norm;
      const k = kind === 'snow' ? 0.35 : kind === 'paving' ? 0.4 : 0.7;
      const g = 128 + (v - 0.5) * 120 * k;
      const i = (y * size + x) * 4;
      img.data[i] = g; img.data[i + 1] = g; img.data[i + 2] = g; img.data[i + 3] = 255;
    }
  }
  void per; void n;
  ctx.putImageData(img, 0, 0);
  const s = size / 512;
  const drawWrapped = (fn: (ox: number, oy: number) => void) => { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) fn(ox, oy); };
  if (kind === 'grass' || kind === 'meadow') {
    for (let i = 0; i < 2600; i++) {
      const x = rng() * size, y = rng() * size, l = (3 + rng() * 6) * s, a = -Math.PI / 2 + (rng() - 0.5) * 0.9;
      const light = rng() < 0.5;
      ctx.strokeStyle = light ? `rgba(255,255,255,${0.10 + rng() * 0.12})` : `rgba(0,0,0,${0.08 + rng() * 0.12})`;
      ctx.lineWidth = (0.8 + rng() * 0.8) * s;
      drawWrapped((ox, oy) => { ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); ctx.stroke(); });
    }
    if (kind === 'meadow') {
      for (let i = 0; i < 90; i++) {
        const x = rng() * size, y = rng() * size;
        ctx.fillStyle = `rgba(255,255,255,${0.25 + rng() * 0.2})`;
        drawWrapped((ox, oy) => { ctx.beginPath(); ctx.arc(x + ox, y + oy, 1.6 * s, 0, Math.PI * 2); ctx.fill(); });
      }
    }
  } else if (kind === 'sand') {
    for (let i = 0; i < 26; i++) {
      const y0 = rng() * size, amp = 6 * s, f = (Math.PI * 2 * (1 + Math.floor(rng() * 3))) / size;
      ctx.strokeStyle = `rgba(0,0,0,${0.05 + rng() * 0.05})`; ctx.lineWidth = 2 * s;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 4) { const y = y0 + Math.sin(x * f + i) * amp; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
    for (let i = 0; i < 3000; i++) {
      const x = rng() * size, y = rng() * size;
      ctx.fillStyle = rng() < 0.5 ? `rgba(255,255,255,${0.12 + rng() * 0.15})` : `rgba(60,20,0,${0.1 + rng() * 0.15})`;
      ctx.fillRect(x, y, 1.4 * s, 1.4 * s);
    }
  } else if (kind === 'snow') {
    for (let i = 0; i < 900; i++) {
      const x = rng() * size, y = rng() * size;
      ctx.fillStyle = `rgba(255,255,255,${0.3 + rng() * 0.5})`;
      ctx.fillRect(x, y, 1.5 * s, 1.5 * s);
    }
    for (let i = 0; i < 40; i++) {
      const x = rng() * size, y = rng() * size, rr = (20 + rng() * 40) * s;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, 'rgba(90,120,170,0.10)'); g.addColorStop(1, 'rgba(90,120,170,0)');
      ctx.fillStyle = g;
      drawWrapped((ox, oy) => { ctx.save(); ctx.translate(ox, oy); ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2); ctx.restore(); });
    }
  } else if (kind === 'paving') {
    const rows = 16, h = size / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * h * 0.75;
      for (let cx = -h * 1.5; cx < size; cx += h * 1.5) {
        const x = cx + off, k = 0.88 + rng() * 0.24;
        ctx.fillStyle = `rgba(${k > 1 ? 255 : 0},${k > 1 ? 255 : 0},${k > 1 ? 255 : 0},${Math.abs(k - 1) * 0.9})`;
        drawWrapped((ox) => ctx.fillRect(x + ox + 1, r * h + 1, h * 1.5 - 2, h - 2));
      }
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(0, r * h, size, 1.6 * s);
      for (let cx = -h * 1.5; cx < size + h; cx += h * 1.5) drawWrapped((ox) => ctx.fillRect(cx + off + ox, r * h, 1.6 * s, h));
    }
  } else if (kind === 'ash') {
    for (let i = 0; i < 40; i++) {
      let x = rng() * size, y = rng() * size, a = rng() * Math.PI * 2;
      ctx.strokeStyle = `rgba(0,0,0,${0.2 + rng() * 0.2})`; ctx.lineWidth = (1 + rng()) * s;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 8; k++) { a += (rng() - 0.5) * 1.2; x += Math.cos(a) * 10 * s; y += Math.sin(a) * 10 * s; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)';
      ctx.fillRect(rng() * size, rng() * size, 1.5 * s, 1.5 * s);
    }
  }
  return c;
}

function trackTexture(style: ThemeStyle['track'], path: number, edge: number, seed: number, q: Quality): HTMLCanvasElement {
  const W = q === 'low' ? 64 : 128, H = W * 2;
  const s = W / 128;
  const c = makeCanvas(W, H), ctx = ctx2d(c);
  const rng = mulberry32(seed);
  const n = makeNoise(seed + 7);
  ctx.fillStyle = css(path); ctx.fillRect(0, 0, W, H);
  // mottling
  for (let i = 0; i < 260; i++) {
    const x = rng() * W, y = rng() * H, rr = (2 + rng() * 9) * s;
    ctx.fillStyle = rng() < 0.5 ? `rgba(255,255,255,${0.04 + rng() * 0.06})` : `rgba(0,0,0,${0.04 + rng() * 0.07})`;
    for (const oy of [-H, 0, H]) { ctx.beginPath(); ctx.arc(x, y + oy, rr, 0, Math.PI * 2); ctx.fill(); }
  }
  void n;
  const wrapY = (fn: (oy: number) => void) => { for (const oy of [-H, 0, H]) fn(oy); };
  if (style === 'dirt' || style === 'sandpath') {
    if (style === 'sandpath') {
      for (const u of [0.3, 0.7]) { ctx.fillStyle = 'rgba(80,30,10,0.13)'; ctx.fillRect(u * W - 7 * s, 0, 14 * s, H); }
    }
    for (let i = 0; i < 70; i++) {
      const x = (0.12 + rng() * 0.76) * W, y = rng() * H, rr = (1.2 + rng() * 2.6) * s;
      const tone = rng();
      wrapY((oy) => {
        ctx.fillStyle = `rgba(0,0,0,0.18)`; ctx.beginPath(); ctx.ellipse(x + 0.6 * s, y + oy + 0.8 * s, rr, rr * 0.75, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = tone < 0.5 ? css(mixHex(path, 0xffffff, 0.35)) : css(mixHex(path, 0x000000, 0.25));
        ctx.beginPath(); ctx.ellipse(x, y + oy, rr, rr * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      });
    }
  } else if (style === 'planks') {
    const ph = 14 * s;
    for (let y = 0; y < H; y += ph) {
      const k = 0.85 + rng() * 0.3;
      ctx.fillStyle = css(path, k); ctx.fillRect(0, y, W, ph - 1.6 * s);
      ctx.fillStyle = 'rgba(40,20,10,0.55)'; ctx.fillRect(0, y + ph - 1.6 * s, W, 1.6 * s);
      for (let g = 0; g < 3; g++) { ctx.fillStyle = 'rgba(60,30,10,0.12)'; ctx.fillRect(0, y + 2 * s + rng() * (ph - 5 * s), W, 0.8 * s); }
      ctx.fillStyle = 'rgba(30,30,30,0.6)';
      for (const u of [0.2, 0.8]) { ctx.fillRect(u * W - 1 * s, y + ph * 0.3, 2 * s, 2 * s); ctx.fillRect(u * W - 1 * s, y + ph * 0.6, 2 * s, 2 * s); }
    }
  } else if (style === 'cobble') {
    const cs = 13 * s;
    for (let y = 0; y < H; y += cs) {
      const off = (Math.round(y / cs) % 2) * cs * 0.5;
      for (let x = -cs; x < W + cs; x += cs) {
        const k = 0.8 + rng() * 0.35;
        ctx.fillStyle = 'rgba(30,35,50,0.5)';
        ctx.beginPath(); ctx.roundRect(x + off + 1 * s, y + 1.5 * s, cs - 1.5 * s, cs - 1.5 * s, 4 * s); ctx.fill();
        ctx.fillStyle = css(path, k);
        ctx.beginPath(); ctx.roundRect(x + off + 0.8 * s, y + 0.8 * s, cs - 2 * s, cs - 2.2 * s, 4 * s); ctx.fill();
      }
    }
    for (let i = 0; i < 600; i++) { ctx.fillStyle = `rgba(255,255,255,${0.3 + rng() * 0.5})`; ctx.fillRect(rng() * W, rng() * H, 1.5 * s, 1.5 * s); }
  } else if (style === 'grating') {
    ctx.fillStyle = css(path, 0.95); ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.2 * s;
    for (let y = -W; y < H + W; y += 8 * s) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + W * 0.5); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, y + W * 0.5); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    for (let y = 0; y < H; y += 64 * s) ctx.fillRect(0, y, W, 2 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let y = 6 * s; y < H; y += 32 * s) for (const u of [0.25, 0.75]) { ctx.beginPath(); ctx.arc(u * W, y, 1.6 * s, 0, Math.PI * 2); ctx.fill(); }
    // hazard stripes on both edges
    for (const x0 of [0, W - 12 * s]) {
      ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, 12 * s, H); ctx.clip();
      ctx.fillStyle = '#f2c230'; ctx.fillRect(x0, 0, 12 * s, H);
      ctx.fillStyle = '#26262a';
      for (let y = -24 * s; y < H + 24 * s; y += 16 * s) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + 12 * s, y - 12 * s); ctx.lineTo(x0 + 12 * s, y - 4 * s); ctx.lineTo(x0, y + 8 * s); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
  } else if (style === 'cloudstone') {
    const th = 32 * s;
    for (let y = 0; y < H; y += th) {
      for (let x = 0; x < W; x += W / 2) {
        const k = 0.94 + rng() * 0.1;
        ctx.fillStyle = css(path, k); ctx.fillRect(x + 1 * s, y + 1 * s, W / 2 - 2 * s, th - 2 * s);
        ctx.strokeStyle = 'rgba(150,130,190,0.25)'; ctx.lineWidth = 1 * s;
        ctx.beginPath(); let vx = x + rng() * W * 0.5, vy = y; ctx.moveTo(vx, vy);
        for (let k2 = 0; k2 < 5; k2++) { vx += (rng() - 0.5) * 14 * s; vy += th / 5; ctx.lineTo(vx, vy); }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(120,100,150,0.35)'; ctx.fillRect(0, y, W, 1.2 * s);
    }
    ctx.fillStyle = 'rgba(120,100,150,0.35)'; ctx.fillRect(W / 2 - 0.6 * s, 0, 1.2 * s, H);
  }
  // darker edges / borders
  const eg = ctx.createLinearGradient(0, 0, W, 0);
  const ew = style === 'grating' ? 0.12 : 0.16;
  eg.addColorStop(0, css(edge, 1, 0.95)); eg.addColorStop(ew * 0.45, css(edge, 1, 0.75)); eg.addColorStop(ew, css(edge, 1, 0));
  eg.addColorStop(1 - ew, css(edge, 1, 0)); eg.addColorStop(1 - ew * 0.45, css(edge, 1, 0.75)); eg.addColorStop(1, css(edge, 1, 0.95));
  if (style !== 'grating') { ctx.fillStyle = eg; ctx.fillRect(0, 0, W, H); }
  if (style === 'dirt') {
    // grass blades hanging over the edges
    for (let i = 0; i < 120; i++) {
      const left = rng() < 0.5, y = rng() * H, l = (3 + rng() * 7) * s;
      const x = left ? rng() * 5 * s : W - rng() * 5 * s;
      ctx.strokeStyle = rng() < 0.5 ? '#4f9a3c' : '#62ad48'; ctx.lineWidth = 1.4 * s;
      wrapY((oy) => { ctx.beginPath(); ctx.moveTo(left ? 0 : W, y + oy); ctx.lineTo(x + (left ? l : -l), y + oy + (rng() - 0.5) * 4 * s); ctx.stroke(); });
    }
  } else if (style === 'cobble') {
    for (let i = 0; i < 160; i++) {
      const left = rng() < 0.5, y = rng() * H, rr = (2 + rng() * 5) * s;
      ctx.fillStyle = `rgba(250,252,255,${0.7 + rng() * 0.3})`;
      wrapY((oy) => { ctx.beginPath(); ctx.arc(left ? rng() * 6 * s : W - rng() * 6 * s, y + oy, rr, 0, Math.PI * 2); ctx.fill(); });
    }
  } else if (style === 'cloudstone') {
    ctx.fillStyle = '#e0b84a'; ctx.fillRect(0, 0, 5 * s, H); ctx.fillRect(W - 5 * s, 0, 5 * s, H);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(1 * s, 0, 1.2 * s, H); ctx.fillRect(W - 4 * s, 0, 1.2 * s, H);
  } else if (style === 'planks') {
    ctx.fillStyle = css(edge); ctx.fillRect(0, 0, 8 * s, H); ctx.fillRect(W - 8 * s, 0, 8 * s, H);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(1 * s, 0, 2 * s, H); ctx.fillRect(W - 7 * s, 0, 2 * s, H);
  }
  return c;
}

function deckTexture(theme: Theme, seed: number): HTMLCanvasElement {
  const W = 128, H = 128, c = makeCanvas(W, H), ctx = ctx2d(c), rng = mulberry32(seed);
  if (theme === 'volcanic') {
    ctx.fillStyle = '#6f757c'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.5;
    for (let y = 0; y < H; y += 32) { ctx.strokeRect(1, y + 1, W - 2, 30); }
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    for (let y = 4; y < H; y += 32) for (const x of [6, W - 6]) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < 300; i++) { ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)'; ctx.fillRect(rng() * W, rng() * H, 3, 3); }
  } else {
    for (let y = 0; y < H; y += 16) {
      ctx.fillStyle = css(0x9a6a3e, 0.85 + rng() * 0.3); ctx.fillRect(0, y, W, 14);
      ctx.fillStyle = 'rgba(40,20,10,0.6)'; ctx.fillRect(0, y + 14, W, 2);
      ctx.fillStyle = 'rgba(30,30,30,0.6)'; for (const x of [10, W - 12]) ctx.fillRect(x, y + 6, 2, 2);
    }
  }
  return c;
}

// ---------------------------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------------------------
const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm3(vec2 p){ return vnoise(p) * 0.55 + vnoise(p * 2.07 + 7.1) * 0.3 + vnoise(p * 4.13 - 3.7) * 0.15; }
`;
const SURF_VERT = /* glsl */ `
varying vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const WATER_FRAG = /* glsl */ `
uniform sampler2D uSdf; uniform vec2 uMin; uniform vec2 uSize; uniform float uTime;
uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform vec3 uSun;
varying vec3 vW;
${NOISE_GLSL}
void main(){
  vec2 uv = (vW.xz - uMin) / uSize;
  float sd = (texture2D(uSdf, uv).r * 255.0 - 128.0) * 0.5;
  if (sd > 0.6) discard;
  float depth = clamp(-sd / 38.0, 0.0, 1.0);
  vec2 p = vW.xz; float t = uTime;
  vec2 g = vec2(0.0);
  g += vec2(0.06, 0.02) * cos(dot(p, vec2(0.06, 0.02)) + t * 1.6);
  g += vec2(-0.03, 0.05) * cos(dot(p, vec2(-0.03, 0.05)) - t * 1.25);
  g += vec2(0.09, -0.07) * 0.6 * cos(dot(p, vec2(0.09, -0.07)) + t * 2.3);
  float n1 = vnoise(p * 0.045 + vec2(t * 0.15, t * 0.1));
  float n2 = vnoise(p * 0.11 - vec2(t * 0.2, -t * 0.12));
  g += (vec2(n1, n2) - 0.5) * 0.3;
  vec3 N = normalize(vec3(-g.x * 1.3, 1.0, -g.y * 1.3));
  vec3 V = normalize(cameraPosition - vW);
  vec3 H = normalize(uSun + V);
  float spec = pow(max(dot(N, H), 0.0), 110.0);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 1.0, depth));
  col *= 0.9 + 0.22 * n1;
  float caust = smoothstep(0.55, 0.95, vnoise(p * 0.16 + t * 0.35) * vnoise(p * 0.21 - t * 0.28) * 2.2);
  col += caust * (1.0 - depth) * 0.14;
  col += vec3(1.0, 0.98, 0.92) * spec * 0.85 + fres * 0.12;
  float edge = -sd;
  float band = sin(edge * 0.55 - t * 2.1 + n1 * 6.0) * 0.5 + 0.5;
  float foam = smoothstep(10.0, 0.0, edge) * smoothstep(0.55, 0.92, band);
  foam = max(foam, smoothstep(3.0, 0.6, edge));
  foam *= 0.7 + 0.3 * n2;
  col = mix(col, uFoam, clamp(foam, 0.0, 1.0));
  float a = mix(0.62, 0.92, depth);
  a = max(a, clamp(foam, 0.0, 1.0) * 0.95);
  a *= smoothstep(0.6, -0.6, sd);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const LAVA_FRAG = /* glsl */ `
uniform sampler2D uSdf; uniform vec2 uMin; uniform vec2 uSize; uniform float uTime;
varying vec3 vW;
${NOISE_GLSL}
void main(){
  vec2 uv = (vW.xz - uMin) / uSize;
  float sd = (texture2D(uSdf, uv).g * 255.0 - 128.0) * 0.5;
  float d = -sd;
  vec2 p = vW.xz; float t = uTime;
  vec2 flow = p * 0.03 + vec2(t * 0.05, t * 0.07);
  float n = fbm3(flow + fbm3(p * 0.02 - t * 0.03) * 1.5);
  float n2 = vnoise(p * 0.09 - t * 0.12);
  float heat = clamp(n * 0.85 + n2 * 0.35 + smoothstep(0.0, 26.0, d) * 0.25 - 0.15, 0.0, 1.0);
  vec3 c1 = vec3(0.32, 0.03, 0.0), c2 = vec3(1.0, 0.30, 0.02), c3 = vec3(1.0, 0.86, 0.32);
  vec3 col = mix(c1, c2, smoothstep(0.15, 0.55, heat));
  col = mix(col, c3, smoothstep(0.68, 0.95, heat));
  float cells = vnoise(p * 0.07 + vec2(t * 0.04, 0.0));
  float crust = smoothstep(14.0, 3.0, d) * smoothstep(0.42, 0.58, cells);
  crust = max(crust, smoothstep(0.62, 0.7, vnoise(p * 0.05 + t * 0.02)) * 0.6);
  vec3 crustCol = vec3(0.09, 0.06, 0.05) + vec3(0.6, 0.12, 0.0) * smoothstep(0.5, 0.42, cells) * 0.5;
  col = mix(col, crustCol, crust * 0.85);
  col *= 1.0 + 0.18 * sin(t * 1.7 + p.x * 0.03 + p.y * 0.02);
  gl_FragColor = vec4(col * 1.25, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const CLOUDSEA_FRAG = /* glsl */ `
uniform float uTime;
varying vec3 vW;
${NOISE_GLSL}
void main(){
  vec2 p = vW.xz * 0.004 + vec2(uTime * 0.006, uTime * 0.002);
  float n = fbm3(p) * 0.65 + fbm3(p * 2.7 + 3.0) * 0.35;
  float c = smoothstep(0.35, 0.75, n);
  vec3 sky = vec3(0.55, 0.72, 0.96), pink = vec3(0.98, 0.84, 0.92), white = vec3(1.0);
  vec3 col = mix(sky, mix(pink, white, smoothstep(0.5, 0.9, n)), c);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const PARTICLE_VERT = /* glsl */ `
attribute vec3 aSeed; // phase, speed, size
uniform float uTime; uniform float uViewH; uniform float uSize; uniform float uHeight; uniform float uMode;
varying float vFade;
void main(){
  vec3 p = position;
  if (uMode < 0.5) {
    float y = mod(p.y - uTime * aSeed.y, uHeight);
    p.y = y + 2.0;
    p.x += sin(uTime * 0.8 + aSeed.x * 6.28) * 7.0;
    p.z += cos(uTime * 0.6 + aSeed.x * 8.1) * 5.0 + uTime * aSeed.y * 0.35;
    p.z = mod(p.z + 60.0, ${(MAP_H + 140).toFixed(1)}) - 60.0;
    vFade = smoothstep(0.0, 10.0, y) * (1.0 - smoothstep(uHeight - 20.0, uHeight, y));
  } else {
    float life = fract(uTime * aSeed.y + aSeed.x);
    p.y = -1.0 + life * uHeight;
    p.x += sin(life * 6.28 + aSeed.x * 10.0) * 6.0 * life;
    p.z += cos(life * 5.0 + aSeed.x * 7.0) * 4.0 * life;
    vFade = (1.0 - life) * smoothstep(0.0, 0.08, life);
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = max(1.0, uSize * aSeed.z * projectionMatrix[1][1] * uViewH * 0.5 / gl_Position.w);
}
`;
const PARTICLE_FRAG = /* glsl */ `
uniform vec3 uColor; uniform vec3 uColor2; uniform float uMode;
varying float vFade;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float r2 = dot(c, c) * 4.0;
  if (r2 > 1.0) discard;
  float a = (1.0 - r2) * vFade;
  vec3 col = mix(uColor2, uColor, uMode < 0.5 ? 1.0 : vFade);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}
`;

/** Injects world-space detail texturing and SDF-based discard into a built-in material. */
function patchSurface(mat: THREE.Material, key: string, u: { sdf: THREE.Texture; detail?: THREE.Texture; detailScale?: number; detailStrength?: number; discard?: string }): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSdf = { value: u.sdf };
    shader.uniforms.uMin = { value: new THREE.Vector2(EXT.x0, EXT.z0) };
    shader.uniforms.uSize = { value: new THREE.Vector2(EXT_W, EXT_H) };
    if (u.detail) {
      shader.uniforms.uDetail = { value: u.detail };
      shader.uniforms.uDetailScale = { value: u.detailScale ?? 128 };
      shader.uniforms.uDetailStrength = { value: u.detailStrength ?? 0.6 };
    }
    shader.vertexShader = 'varying vec3 vWp;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vec4 _wp = vec4(transformed, 1.0);\n #ifdef USE_INSTANCING\n _wp = instanceMatrix * _wp;\n #endif\n vWp = (modelMatrix * _wp).xyz;',
    );
    let head = 'varying vec3 vWp;\nuniform sampler2D uSdf; uniform vec2 uMin; uniform vec2 uSize;\n';
    if (u.detail) head += 'uniform sampler2D uDetail; uniform float uDetailScale; uniform float uDetailStrength;\n';
    shader.fragmentShader = head + shader.fragmentShader;
    if (u.discard) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>\n vec4 _sd4 = (texture2D(uSdf, (vWp.xz - uMin) / uSize) * 255.0 - 128.0) * 0.5;\n float sdW = _sd4.r; float sdB = _sd4.g; float dT = _sd4.b;\n if (${u.discard}) discard;`,
      );
    }
    if (u.detail) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n vec3 _dt = texture2D(uDetail, vWp.xz / uDetailScale).rgb * 2.0;\n vec3 _dt2 = texture2D(uDetail, vWp.xz / (uDetailScale * 3.7) + 0.37).rgb * 2.0;\n diffuseColor.rgb *= mix(vec3(1.0), _dt * mix(vec3(1.0), _dt2, 0.5), uDetailStrength);',
      );
    }
  };
  mat.customProgramCacheKey = () => key;
}

// ---------------------------------------------------------------------------------------------
// Main builder
// ---------------------------------------------------------------------------------------------
export function buildMapScene(map: MapDef, opts: { quality: Quality }): MapScene {
  const q = opts.quality;
  const qk = q === 'high' ? 1 : q === 'medium' ? 0.65 : 0.35;
  const st = STYLES[map.theme];
  const seed = hashStr(map.id);
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  group.name = `map:${map.id}`;
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };
  const aniso = q === 'high' ? 8 : q === 'medium' ? 4 : 1;
  const tw = map.trackWidth;
  const tracks = map.tracks.map((p) => new Track(p));
  const carve = st.blocked !== 'rock';

  // ---- visual water polygons (sim water + water under 'bridge' props on non-lava maps)
  const waterPolys: Vec2[][] = map.water.slice();
  const bridgeProps = map.props.filter((p) => p.kind === 'bridge');
  if (st.blocked !== 'lava') {
    for (const bp of bridgeProps) {
      const a = bp.rot ?? 0, ca = Math.cos(a), sa = Math.sin(a), al = 32 * (bp.scale ?? 1), ac = 62 * (bp.scale ?? 1);
      waterPolys.push([
        [bp.x - ca * al - -sa * ac, bp.y - sa * al - ca * ac], [bp.x + ca * al - -sa * ac, bp.y + sa * al - ca * ac],
        [bp.x + ca * al + -sa * ac, bp.y + sa * al + ca * ac], [bp.x - ca * al + -sa * ac, bp.y - sa * al + ca * ac],
      ]);
    }
  }
  const iceProps = map.props.filter((p) => p.kind === 'ice');
  const icePoly = (p: (typeof iceProps)[number]): Vec2[] => {
    const out: Vec2[] = [];
    const rx = p.scale ?? 100, ry = rx * 0.62, rot = p.rot ?? 0;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, rr = 1 + 0.06 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 7 + 2);
      const x = Math.cos(a) * rx * rr, y = Math.sin(a) * ry * rr;
      out.push([p.x + x * Math.cos(rot) - y * Math.sin(rot), p.y + x * Math.sin(rot) + y * Math.cos(rot)]);
    }
    return out;
  };

  // ---- distance fields
  const waterMask = rasterMask((ctx) => { for (const w of waterPolys) { ctx.beginPath(); polyPath(ctx, w); ctx.fill(); } });
  const blockedMask = rasterMask((ctx) => {
    if (st.blocked === 'void') {
      ctx.beginPath(); ctx.rect(EXT.x0 - 10, EXT.z0 - 10, EXT_W + 20, EXT_H + 20); ctx.rect(0, 0, MAP_W, MAP_H); ctx.fill('evenodd');
    }
    for (const b of map.blocked) { ctx.beginPath(); polyPath(ctx, b); ctx.fill(); }
  });
  const trackMask = rasterMask((ctx) => {
    ctx.lineWidth = SDF_RES * 1.2; ctx.lineJoin = 'round';
    for (const t of tracks) { ctx.beginPath(); for (let i = 0; i < t.count; i += 2) { if (i === 0) ctx.moveTo(t.xs[i], t.ys[i]); else ctx.lineTo(t.xs[i], t.ys[i]); } ctx.stroke(); }
  });
  const fWater = signedField(waterMask);
  const fBlocked = signedField(blockedMask);
  const fTrack = unsignedField(trackMask);
  const sdfData = new Uint8Array(FW * FH * 4);
  const enc = (v: number) => Math.max(0, Math.min(255, Math.round(128 + v * 2)));
  for (let i = 0; i < FW * FH; i++) {
    sdfData[i * 4] = enc(fWater.d[i]); sdfData[i * 4 + 1] = enc(fBlocked.d[i]); sdfData[i * 4 + 2] = enc(fTrack.d[i]); sdfData[i * 4 + 3] = 255;
  }
  const sdfTex = own(new THREE.DataTexture(sdfData, FW, FH, THREE.RGBAFormat));
  sdfTex.magFilter = THREE.LinearFilter; sdfTex.minFilter = THREE.LinearFilter;
  sdfTex.wrapS = sdfTex.wrapT = THREE.ClampToEdgeWrapping;
  sdfTex.needsUpdate = true;
  const trackDist = (x: number, z: number) => sampleField(fTrack, x, z);
  const waterSd = (x: number, z: number) => sampleField(fWater, x, z);
  const blockedSd = (x: number, z: number) => sampleField(fBlocked, x, z);

  // ---- ground macro texture
  const gScale = q === 'high' ? 1 : q === 'medium' ? 0.75 : 0.5;
  const gCanvas = makeCanvas(EXT_W * gScale, EXT_H * gScale);
  {
    const ctx = ctx2d(gCanvas);
    ctx.setTransform(gScale, 0, 0, gScale, -EXT.x0 * gScale, -EXT.z0 * gScale);
    const base = map.palette[0], vari = map.palette[1];
    ctx.fillStyle = css(base); ctx.fillRect(EXT.x0, EXT.z0, EXT_W, EXT_H);
    const blot = (n: number, col: number, aMin: number, aMax: number, rMin: number, rMax: number) => {
      for (let i = 0; i < n; i++) {
        const x = EXT.x0 + rng() * EXT_W, y = EXT.z0 + rng() * EXT_H, rr = rMin + rng() * (rMax - rMin);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
        g.addColorStop(0, css(col, 1, aMin + rng() * (aMax - aMin))); g.addColorStop(1, css(col, 1, 0));
        ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
    };
    blot(160, vari, 0.35, 0.7, 30, 130);
    blot(70, mixHex(base, 0xffffff, 0.18), 0.2, 0.4, 40, 120);
    blot(50, mixHex(vari, 0x000000, 0.15), 0.15, 0.3, 20, 70);
    const theme = map.theme;
    if (theme === 'park') {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, MAP_W, MAP_H); ctx.clip();
      for (let i = -20; i < 40; i++) {
        if (i % 2) continue;
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.beginPath(); ctx.moveTo(i * 60, 0); ctx.lineTo(i * 60 + 60, 0); ctx.lineTo(i * 60 + 60 - 400, MAP_H); ctx.lineTo(i * 60 - 400, MAP_H); ctx.fill();
      }
      ctx.restore();
    }
    if (theme === 'park' || theme === 'sky') {
      const cols = ['#ffffff', '#ffe066', '#ff9ac0', '#c9a6ff'];
      for (let i = 0; i < 900 * qk; i++) { ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.55 + rng() * 0.4; ctx.beginPath(); ctx.arc(EXT.x0 + rng() * EXT_W, EXT.z0 + rng() * EXT_H, 1 + rng() * 0.9, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    if (theme === 'harbour') {
      blot(40, 0x6fae55, 0.5, 0.8, 20, 60);
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      for (let i = 0; i < 30; i++) ctx.fillRect(EXT.x0 + rng() * EXT_W, EXT.z0 + rng() * EXT_H, 30 + rng() * 60, 20 + rng() * 40);
    }
    if (theme === 'canyon' || theme === 'volcanic') {
      for (let i = 0; i < 160 * qk + 40; i++) {
        let x = EXT.x0 + rng() * EXT_W, y = EXT.z0 + rng() * EXT_H, a = rng() * Math.PI * 2;
        ctx.strokeStyle = theme === 'canyon' ? 'rgba(90,40,10,0.25)' : 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.8 + rng() * 1.2;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) { a += (rng() - 0.5) * 1.3; x += Math.cos(a) * (6 + rng() * 10); y += Math.sin(a) * (6 + rng() * 10); ctx.lineTo(x, y); }
        ctx.stroke();
      }
      if (theme === 'canyon') {
        for (let i = 0; i < 12; i++) {
          const y0 = EXT.z0 + rng() * EXT_H;
          ctx.strokeStyle = rng() < 0.5 ? 'rgba(255,220,180,0.10)' : 'rgba(120,50,20,0.10)'; ctx.lineWidth = 10 + rng() * 30;
          ctx.beginPath();
          for (let x = EXT.x0; x <= EXT.x1; x += 40) { const y = y0 + Math.sin(x * 0.004 + i) * 40; if (x === EXT.x0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
          ctx.stroke();
        }
      }
    }
    if (theme === 'snow') {
      blot(60, 0xc6d6ea, 0.3, 0.5, 30, 90);
      for (let i = 0; i < 1200 * qk; i++) { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(EXT.x0 + rng() * EXT_W, EXT.z0 + rng() * EXT_H, 1.2, 1.2); }
    }
    // margin tint outside the playable rect
    withBlur(ctx, 26 * gScale, () => {
      ctx.fillStyle = css(st.margin, 1, theme === 'sky' ? 0 : 0.55);
      ctx.beginPath(); ctx.rect(EXT.x0 - 50, EXT.z0 - 50, EXT_W + 100, EXT_H + 100); ctx.rect(-6, -6, MAP_W + 12, MAP_H + 12); ctx.fill('evenodd');
    });
    // ice sheets: snow bank ring
    for (const ip of iceProps) {
      const poly = icePoly(ip);
      withBlur(ctx, 5 * gScale, () => { ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 14; ctx.beginPath(); polyPath(ctx, poly); ctx.stroke(); });
    }
    // water: shore ring and bed
    for (const w of waterPolys) {
      withBlur(ctx, 5 * gScale, () => { ctx.strokeStyle = css(st.shore, 1, 0.95); ctx.lineWidth = 22; ctx.lineJoin = 'round'; ctx.beginPath(); polyPath(ctx, w); ctx.stroke(); });
    }
    for (const w of waterPolys) {
      ctx.fillStyle = css(st.bed); ctx.beginPath(); polyPath(ctx, w); ctx.fill();
      withBlur(ctx, 4 * gScale, () => { ctx.strokeStyle = css(st.shore, 1, 0.85); ctx.lineWidth = 12; ctx.beginPath(); polyPath(ctx, w); ctx.stroke(); });
    }
    // blocked surrounds
    for (const bpoly of map.blocked) {
      if (st.blocked === 'lava') {
        withBlur(ctx, 7 * gScale, () => { ctx.strokeStyle = 'rgba(30,22,20,0.9)'; ctx.lineWidth = 34; ctx.lineJoin = 'round'; ctx.beginPath(); polyPath(ctx, bpoly); ctx.stroke(); });
        withBlur(ctx, 9 * gScale, () => { ctx.strokeStyle = 'rgba(255,110,30,0.35)'; ctx.lineWidth = 12; ctx.beginPath(); polyPath(ctx, bpoly); ctx.stroke(); });
      } else if (st.blocked === 'chasm') {
        withBlur(ctx, 6 * gScale, () => { ctx.strokeStyle = 'rgba(70,30,15,0.5)'; ctx.lineWidth = 22; ctx.lineJoin = 'round'; ctx.beginPath(); polyPath(ctx, bpoly); ctx.stroke(); });
      } else if (st.blocked === 'rock') {
        withBlur(ctx, 8 * gScale, () => { ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 18; ctx.lineJoin = 'round'; ctx.beginPath(); polyPath(ctx, bpoly); ctx.stroke(); });
      } else {
        withBlur(ctx, 3 * gScale, () => { ctx.strokeStyle = 'rgba(80,60,30,0.35)'; ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.beginPath(); polyPath(ctx, bpoly); ctx.stroke(); });
      }
    }
    // track wear
    for (const t of tracks) {
      const path = () => { ctx.beginPath(); for (let i = 0; i < t.count; i += 3) { if (i === 0) ctx.moveTo(t.xs[i], t.ys[i]); else ctx.lineTo(t.xs[i], t.ys[i]); } };
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      withBlur(ctx, 8 * gScale, () => { ctx.strokeStyle = css(st.wear, 1, 0.45); ctx.lineWidth = tw * 2 + 22; path(); ctx.stroke(); });
      withBlur(ctx, 3 * gScale, () => { ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = tw * 2 + 7; path(); ctx.stroke(); });
    }
    // contact shadows under obstacles
    for (const o of map.obstacles) {
      const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.radius * 1.45);
      g.addColorStop(0, 'rgba(0,0,0,0.32)'); g.addColorStop(0.7, 'rgba(0,0,0,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(o.x - o.radius * 1.5, o.y - o.radius * 1.5, o.radius * 3, o.radius * 3);
    }
  }
  const gTex = own(new THREE.CanvasTexture(gCanvas));
  gTex.colorSpace = THREE.SRGBColorSpace; gTex.anisotropy = aniso;
  gTex.wrapS = gTex.wrapT = THREE.ClampToEdgeWrapping;
  gTex.generateMipmaps = true; gTex.minFilter = THREE.LinearMipmapLinearFilter;
  const detSize = q === 'low' ? 256 : 512;
  const dTex = own(new THREE.CanvasTexture(detailTexture(st.detail, seed + 11, detSize)));
  dTex.wrapS = dTex.wrapT = THREE.RepeatWrapping; dTex.anisotropy = aniso; dTex.colorSpace = THREE.NoColorSpace;

  // ---- ground
  const groundMat = own(new THREE.MeshStandardMaterial({ map: gTex, roughness: map.theme === 'snow' ? 0.75 : 0.95, metalness: 0 }));
  patchSurface(groundMat, `ground-${carve ? 'carve' : 'flat'}`, {
    sdf: sdfTex, detail: dTex, detailScale: st.detail === 'paving' ? 96 : 128, detailStrength: st.detail === 'snow' ? 0.5 : 0.75,
    discard: carve ? 'sdB < 0.0' : undefined,
  });
  const groundGeo = own(new THREE.PlaneGeometry(EXT_W, EXT_H, 1, 1));
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(EXT.x0 + EXT_W / 2, 0, EXT.z0 + EXT_H / 2);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true; ground.name = 'ground';
  group.add(ground);

  // shared vertex-colour material for props/obstacles/walls
  const propMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0 }));
  const dblMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }));

  // ---- mask quads (run-length rows over the field), shader discards precisely
  const maskQuads = (f: Field, below: number, y: number): THREE.BufferGeometry => {
    const pos: number[] = [];
    for (let j = 0; j < f.h; j++) {
      let run = -1;
      for (let i = 0; i <= f.w; i++) {
        const inside = i < f.w && f.d[j * f.w + i] < below;
        if (inside && run < 0) run = i;
        if (!inside && run >= 0) {
          const x0 = EXT.x0 + run * SDF_RES, x1 = EXT.x0 + i * SDF_RES, z0 = EXT.z0 + j * SDF_RES, z1 = z0 + SDF_RES;
          pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
          run = -1;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const n = new Float32Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.computeBoundingSphere();
    return g;
  };

  // ---- contour walls (marching squares on a field)
  const contourWalls = (f: Field, bands: { y0: number; y1: number; d0: number; d1: number; c0: number; c1: number }[], dir: number): THREE.BufferGeometry => {
    const pos: number[] = [], col: number[] = [];
    const gx = (x: number, z: number) => sampleField(f, x + 2, z) - sampleField(f, x - 2, z);
    const gz = (x: number, z: number) => sampleField(f, x, z + 2) - sampleField(f, x, z - 2);
    const cA = new THREE.Color(), cB = new THREE.Color();
    const off = (x: number, z: number, d: number, out: number[]) => {
      const a = gx(x, z), b = gz(x, z), l = Math.hypot(a, b) || 1;
      const j = d * (0.75 + 0.5 * hash2(Math.round(x), Math.round(z), seed));
      out[0] = x + (a / l) * j * dir; out[1] = z + (b / l) * j * dir;
    };
    const P0 = [0, 0], P1 = [0, 0], Q0 = [0, 0], Q1 = [0, 0];
    const seg = (ax: number, az: number, bx: number, bz: number) => {
      for (const bd of bands) {
        off(ax, az, bd.d0, P0); off(bx, bz, bd.d0, P1); off(ax, az, bd.d1, Q0); off(bx, bz, bd.d1, Q1);
        cA.setHex(bd.c0); cB.setHex(bd.c1);
        const n0 = 0.9 + 0.2 * hash2(Math.round(ax), Math.round(az), seed + 3);
        pos.push(P0[0], bd.y0, P0[1], P1[0], bd.y0, P1[1], Q1[0], bd.y1, Q1[1], P0[0], bd.y0, P0[1], Q1[0], bd.y1, Q1[1], Q0[0], bd.y1, Q0[1]);
        for (const c of [cA, cA, cB, cA, cB, cB]) col.push(c.r * n0, c.g * n0, c.b * n0);
      }
    };
    const v = (i: number, j: number) => f.d[j * f.w + i];
    const px = (i: number) => EXT.x0 + (i + 0.5) * SDF_RES, pz = (j: number) => EXT.z0 + (j + 0.5) * SDF_RES;
    const E: number[][] = [[0, 0], [0, 0], [0, 0], [0, 0]];
    for (let j = 0; j < f.h - 1; j++) {
      for (let i = 0; i < f.w - 1; i++) {
        const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
        const idx = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
        if (idx === 0 || idx === 15) continue;
        const lerp = (va: number, vb: number) => va / (va - vb);
        E[0][0] = px(i) + lerp(a, b) * SDF_RES; E[0][1] = pz(j);
        E[1][0] = px(i + 1); E[1][1] = pz(j) + lerp(b, c) * SDF_RES;
        E[2][0] = px(i) + lerp(d, c) * SDF_RES; E[2][1] = pz(j + 1);
        E[3][0] = px(i); E[3][1] = pz(j) + lerp(a, d) * SDF_RES;
        const S = (e0: number, e1: number) => seg(E[e0][0], E[e0][1], E[e1][0], E[e1][1]);
        switch (idx) {
          case 1: case 14: S(3, 0); break;
          case 2: case 13: S(0, 1); break;
          case 3: case 12: S(3, 1); break;
          case 4: case 11: S(1, 2); break;
          case 5: S(3, 0); S(1, 2); break;
          case 6: case 9: S(0, 2); break;
          case 7: case 8: S(2, 3); break;
          case 10: S(0, 1); S(2, 3); break;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };

  // ---- blocked areas
  const uMin = new THREE.Vector2(EXT.x0, EXT.z0), uSize = new THREE.Vector2(EXT_W, EXT_H);
  const timeUniforms: { value: number }[] = [];
  if (map.blocked.length || st.blocked === 'void') {
    if (st.blocked === 'void') {
      const walls = own(contourWalls(fBlocked, [
        { y0: 0.05, y1: -12, d0: 0, d1: 3, c0: 0x7a5a3a, c1: 0x9a8a7e },
        { y0: -12, y1: -42, d0: 3, d1: 20, c0: 0x9a8a7e, c1: 0x8a7c8e },
        { y0: -42, y1: -95, d0: 20, d1: 62, c0: 0x8a7c8e, c1: 0x5e5470 },
      ], 1));
      const wm = new THREE.Mesh(walls, dblMat); wm.receiveShadow = true; group.add(wm);
      // cloud sea far below
      const csU = { value: 0 }; timeUniforms.push(csU);
      const csMat = own(new THREE.ShaderMaterial({ vertexShader: SURF_VERT, fragmentShader: CLOUDSEA_FRAG, uniforms: { uTime: csU } }));
      const csGeo = own(new THREE.PlaneGeometry(9000, 9000, 1, 1)); csGeo.rotateX(-Math.PI / 2);
      const cs = new THREE.Mesh(csGeo, csMat); cs.position.set(MAP_W / 2, -260, MAP_H / 2); cs.renderOrder = -10;
      group.add(cs);
    } else if (st.blocked === 'chasm') {
      const walls = own(contourWalls(fBlocked, [
        { y0: 0.05, y1: -16, d0: 0, d1: 4, c0: 0xb5603a, c1: 0x8a4428 },
        { y0: -16, y1: -40, d0: 4, d1: 11, c0: 0x8a4428, c1: 0x2a1610 },
      ], -1));
      const wm = new THREE.Mesh(walls, dblMat); wm.receiveShadow = true; group.add(wm);
      const floorMat = own(new THREE.MeshStandardMaterial({ color: 0x241410, roughness: 1 }));
      const fl = new THREE.Mesh(own(maskQuads(fBlocked, 2, -40)), floorMat); group.add(fl);
    } else if (st.blocked === 'lava') {
      const walls = own(contourWalls(fBlocked, [{ y0: 0.05, y1: -3.6, d0: 0, d1: 2.5, c0: 0x2e2826, c1: 0x5a2a18 }], -1));
      const wm = new THREE.Mesh(walls, dblMat); wm.receiveShadow = true; group.add(wm);
      const lvU = { value: 0 }; timeUniforms.push(lvU);
      const lavaMat = own(new THREE.ShaderMaterial({ vertexShader: SURF_VERT, fragmentShader: LAVA_FRAG, uniforms: { uSdf: { value: sdfTex }, uMin: { value: uMin }, uSize: { value: uSize }, uTime: lvU } }));
      const lava = new THREE.Mesh(own(maskQuads(fBlocked, 3, -2.2)), lavaMat); lava.name = 'lava'; group.add(lava);
    } else {
      // raised rock plateau
      const capCol = map.theme === 'snow' ? 0xf4f8fc : map.theme === 'canyon' ? 0xd98447 : 0x7fae5a;
      const capMat = own(new THREE.MeshStandardMaterial({ color: capCol, roughness: 0.9, flatShading: true }));
      const sideMat = own(new THREE.MeshStandardMaterial({ color: st.rock, roughness: 0.95, flatShading: true }));
      for (const bpoly of map.blocked) {
        const shape = new THREE.Shape(bpoly.map((p) => new THREE.Vector2(p[0], p[1])));
        const h = 16 + rng() * 6;
        const geo = own(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 1, curveSegments: 4 }));
        geo.rotateX(Math.PI / 2); geo.translate(0, h, 0);
        jitterGeometry(geo, 2.5, seed + 5);
        const m = new THREE.Mesh(geo, [capMat, sideMat]); m.castShadow = true; m.receiveShadow = true; group.add(m);
      }
    }
  }

  // ---- ice sheets
  if (iceProps.length) {
    const iceMat = own(new THREE.MeshStandardMaterial({ color: 0xd6ecf8, roughness: 0.25, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const iceDet = own(new THREE.CanvasTexture(detailTexture('ash', seed + 31, 256)));
    iceDet.wrapS = iceDet.wrapT = THREE.RepeatWrapping;
    patchSurface(iceMat, 'ice', { sdf: sdfTex, detail: iceDet, detailScale: 160, detailStrength: 0.25, discard: 'sdW < 0.5' });
    for (const ip of iceProps) {
      const shape = new THREE.Shape(icePoly(ip).map((p) => new THREE.Vector2(p[0], p[1])));
      const geo = own(new THREE.ShapeGeometry(shape, 4)); geo.rotateX(Math.PI / 2);
      // ShapeGeometry rotated +90 deg about X faces down; flip winding by scaling
      geo.scale(1, -1, 1); geo.translate(0, 0.12, 0);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, iceMat); m.receiveShadow = true; group.add(m);
    }
  }

  // ---- water
  const waterU = { value: 0 }; timeUniforms.push(waterU);
  const sunDir = new THREE.Vector3(0.45, 0.8, 0.35).normalize();
  const waterMat = own(new THREE.ShaderMaterial({
    vertexShader: SURF_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
    uniforms: {
      uSdf: { value: sdfTex }, uMin: { value: uMin }, uSize: { value: uSize }, uTime: waterU,
      uDeep: { value: new THREE.Color(st.deep) }, uShallow: { value: new THREE.Color(st.shallow) }, uFoam: { value: new THREE.Color(st.foam) }, uSun: { value: sunDir },
    },
  }));
  if (waterPolys.length) {
    const water = new THREE.Mesh(own(maskQuads(fWater, SDF_RES * 1.5, 0.2)), waterMat);
    water.name = 'water'; water.renderOrder = 2; group.add(water);
  }

  // ---- track ribbons
  const tTex = own(new THREE.CanvasTexture(trackTexture(st.track, map.palette[2], st.edge, seed + 21, q)));
  tTex.colorSpace = THREE.SRGBColorSpace; tTex.wrapS = THREE.ClampToEdgeWrapping; tTex.wrapT = THREE.RepeatWrapping; tTex.anisotropy = aniso;
  const trackMat = own(new THREE.MeshStandardMaterial({ map: tTex, roughness: 0.9, metalness: st.track === 'grating' ? 0.3 : 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  const borderMat = own(new THREE.MeshStandardMaterial({ color: mixHex(st.edge, 0x000000, 0.35), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  const TILE = tw * 2 * 2; // texture is 1:2 (across:along)
  const ribbon = (t: Track, lift: Float32Array, half: number, y: number, from = 0, to = t.count - 1, skipRaised = false, tile = TILE): THREE.BufferGeometry => {
    const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
    const step = 2;
    let vi = 0, prevOk = false;
    for (let i = from; i <= to; i = i === to ? to + 1 : Math.min(to, i + step)) {
      const a = t.angles[i], nx = -Math.sin(a), nz = Math.cos(a);
      const x = t.xs[i], z = t.ys[i], yy = y + lift[i];
      const ok = !(skipRaised && lift[i] > 0.01);
      pos.push(x + nx * half, yy, z + nz * half, x - nx * half, yy, z - nz * half);
      const v = (i * 2) / tile;
      uv.push(0, v, 1, v);
      nrm.push(0, 1, 0, 0, 1, 0);
      if (vi > 0 && ok && prevOk) idx.push(vi - 2, vi, vi - 1, vi - 1, vi, vi + 1);
      prevOk = ok; vi += 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  };
  // crossing detection: later branch is lifted 0.35 so the two never share a plane
  const lifts = tracks.map((t, ti) => {
    const lift = new Float32Array(t.count);
    const raised: number[] = [];
    for (let i = 0; i < t.count; i += 2) {
      const lim = tw * 2 + 6;
      let hit = false;
      for (let tj = 0; tj <= ti && !hit; tj++) {
        const o = tracks[tj];
        const end = tj === ti ? i - Math.ceil((tw * 6) / 2) : o.count;
        for (let j = 0; j < end; j += 2) {
          const dx = o.xs[j] - t.xs[i], dz = o.ys[j] - t.ys[i];
          if (dx * dx + dz * dz < lim * lim) { hit = true; break; }
        }
      }
      if (hit) raised.push(i);
    }
    if (raised.length) {
      for (let i = 0; i < t.count; i++) {
        let best = Infinity;
        for (const r of raised) best = Math.min(best, Math.abs(r - i) * 2);
        lift[i] = best < 12 ? 0.35 : best < 40 ? 0.35 * (1 - (best - 12) / 28) : 0;
      }
    }
    return lift;
  });
  tracks.forEach((t, ti) => {
    const main = new THREE.Mesh(own(ribbon(t, lifts[ti], tw, 0.45)), trackMat);
    main.receiveShadow = true; main.name = `track${ti}`; main.renderOrder = 1;
    const border = new THREE.Mesh(own(ribbon(t, lifts[ti], tw + 3.5, 0.3, 0, t.count - 1, true)), borderMat);
    border.receiveShadow = true;
    group.add(border, main);
  });

  // ---- bridges (track over water / lava / chasm / void): side walls, rails, posts, deck
  {
    const wallPos: number[] = [], wallCol: number[] = [];
    const posts: [number, number, number][] = [];
    const deckRuns: { t: Track; ti: number; a: number; b: number }[] = [];
    const cRail = new THREE.Color(st.rail), cWall = new THREE.Color(map.theme === 'sky' ? 0xd9d2e6 : map.theme === 'volcanic' ? 0x4a4f55 : 0x6b4a2e);
    const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, h: number, c: THREE.Color) => {
      wallPos.push(ax, ay, az, bx, by, bz, bx, by + h, bz, ax, ay, az, bx, by + h, bz, ax, ay + h, az);
      for (let k = 0; k < 6; k++) wallCol.push(c.r, c.g, c.b);
    };
    tracks.forEach((t, ti) => {
      const over = (i: number) => waterSd(t.xs[i], t.ys[i]) < 2 || (carve && blockedSd(t.xs[i], t.ys[i]) < 2);
      let i = 0;
      while (i < t.count) {
        if (!over(i)) { i++; continue; }
        let a = i; while (i < t.count && over(i)) i++;
        let b = i - 1;
        a = Math.max(0, a - 5); b = Math.min(t.count - 1, b + 5);
        if (b - a < 4) continue;
        deckRuns.push({ t, ti, a, b });
        const depth = st.blocked === 'void' ? 9 : st.blocked === 'chasm' ? 8 : 4;
        const railH = map.theme === 'sky' ? 3.2 : 4.5;
        for (let k = a; k < b; k += 2) {
          const k2 = Math.min(b, k + 2);
          for (const side of [-1, 1]) {
            const hw = (st.blocked === 'void' ? tw : tw + 4) * side;
            const n1x = -Math.sin(t.angles[k]) * hw, n1z = Math.cos(t.angles[k]) * hw;
            const n2x = -Math.sin(t.angles[k2]) * hw, n2z = Math.cos(t.angles[k2]) * hw;
            quad(t.xs[k] + n1x, -depth, t.ys[k] + n1z, t.xs[k2] + n2x, -depth, t.ys[k2] + n2z, depth + 0.7, cWall);
            const rh = railH - 1.2;
            quad(t.xs[k] + n1x * 1.03, rh, t.ys[k] + n1z * 1.03, t.xs[k2] + n2x * 1.03, rh, t.ys[k2] + n2z * 1.03, 1.2, cRail);
          }
        }
        for (let k = a; k <= b; k += 6) {
          for (const side of [-1, 1]) {
            const hw = (st.blocked === 'void' ? tw : tw + 4) * side * 1.03;
            posts.push([t.xs[k] - Math.sin(t.angles[k]) * hw, t.ys[k] + Math.cos(t.angles[k]) * hw, railH]);
          }
        }
      }
    });
    if (wallPos.length) {
      const g = own(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3));
      g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, dblMat); m.castShadow = true; m.receiveShadow = true; group.add(m);
      const pb = new GB();
      pb.box(2, 1, 2, st.rail, 0, 0, 0);
      pb.ball(1.3, map.theme === 'sky' ? 0xe0b84a : st.rail, 0, 1.2, 0, 1, 1, 1, 0);
      const pg = own(pb.build());
      const pm = new THREE.InstancedMesh(pg, propMat, posts.length);
      posts.forEach((p, k) => { _m.compose(_p.set(p[0], 0, p[1]), _q.identity(), _sc.set(1, p[2], 1)); pm.setMatrixAt(k, _m); });
      pm.castShadow = true; pm.computeBoundingSphere(); group.add(pm);
    }
    if (deckRuns.length && map.theme !== 'sky') {
      const dTexB = own(new THREE.CanvasTexture(deckTexture(map.theme, seed + 41)));
      dTexB.colorSpace = THREE.SRGBColorSpace; dTexB.wrapT = THREE.RepeatWrapping; dTexB.anisotropy = aniso;
      const deckMat = own(new THREE.MeshStandardMaterial({ map: dTexB, roughness: 0.85, metalness: map.theme === 'volcanic' ? 0.4 : 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
      for (const r of deckRuns) {
        const m = new THREE.Mesh(own(ribbon(r.t, lifts[r.ti], tw + 4, 0.75, r.a, r.b, false, (tw + 4) * 2)), deckMat);
        m.receiveShadow = true; m.renderOrder = 1; group.add(m);
      }
    }
  }

  // ---- entry / exit gates
  {
    const gates = new GB();
    tracks.forEach((t) => {
      const inside = (i: number) => t.xs[i] >= 0 && t.xs[i] <= MAP_W && t.ys[i] >= 0 && t.ys[i] <= MAP_H;
      let first = 0; while (first < t.count - 1 && !inside(first)) first++;
      let last = t.count - 1; while (last > 0 && !inside(last)) last--;
      const place = (i: number, entry: boolean) => {
        const x = t.xs[i], z = t.ys[i], a = t.angles[i];
        const ry = -a;
        const w = tw + 7;
        const rot = (lx: number, lz: number): [number, number] => [x + lx * Math.cos(a) - lz * Math.sin(a), z + lx * Math.sin(a) + lz * Math.cos(a)];
        for (const side of [-1, 1]) {
          const [px, pz] = rot(0, side * w);
          gates.box(4.5, 30, 4.5, st.gate, px, 0, pz, ry);
          gates.box(6, 2, 6, st.gateTrim, px, 30, pz, ry);
          gates.ball(2, st.gateTrim, px, 33.5, pz, 1, 1, 1, 0);
          gates.box(6.5, 3, 6.5, mixHex(st.gate, 0x000000, 0.25), px, 0, pz, ry);
        }
        const [bx, bz] = rot(0, 0);
        gates.box(5, 3.5, w * 2 + 10, st.gate, bx, 26, bz, ry);
        gates.box(1.2, 8, w * 1.4, entry ? 0x3cc46b : 0xe0503c, bx, 17.5, bz, ry);
        gates.box(1.4, 1.2, w * 1.42, st.gateTrim, bx, 17, bz, ry);
      };
      place(Math.min(t.count - 1, first + 7), true);
      place(Math.max(0, last - 7), false);
    });
    const gm = new THREE.Mesh(own(gates.build()), propMat); gm.castShadow = true; gm.receiveShadow = true; gm.name = 'gates';
    group.add(gm);
  }

  // ---- props (instanced per kind) incl. themed margin filler and small ground clutter
  const kinds = new Map<string, KindDef>();
  const getKind = (k: string) => { let d = kinds.get(k); if (!d) { d = buildKind(k, map.theme, st, mulberry32(seed ^ hashStr(k))); kinds.set(k, d); own(d.geo); } return d; };
  interface Inst { x: number; z: number; rot: number; s: number; y: number; tint: number }
  const inst = new Map<string, Inst[]>();
  const addInst = (k: string, v: Inst) => { let a = inst.get(k); if (!a) { a = []; inst.set(k, a); } a.push(v); };
  for (const p of map.props) {
    if (p.kind === 'ice' || p.kind === 'bridge') continue;
    const k = p.kind === 'flowers' || p.kind === 'tree' || p.kind === 'house' ? p.kind : p.kind;
    addInst(k, { x: p.x, z: p.y, rot: p.rot ?? rng() * Math.PI * 2, s: p.scale ?? 1, y: 0, tint: 0.9 + rng() * 0.2 });
  }
  const inMapRect = (x: number, z: number, pad: number) => x > -pad && x < MAP_W + pad && z > -pad && z < MAP_H + pad;
  // margin filler
  if (st.filler.length) {
    const tot = st.filler.reduce((s, f) => s + f.w, 0);
    const want = Math.round((map.theme === 'canyon' ? 90 : 170) * qk + 20);
    let placed = 0;
    for (let tries = 0; tries < want * 30 && placed < want; tries++) {
      const x = EXT.x0 + 30 + rng() * (EXT_W - 60), z = EXT.z0 + 30 + rng() * (EXT_H - 60);
      if (inMapRect(x, z, 14)) continue;
      // denser close to the map, sparser far away
      const dEdge = Math.max(-x, x - MAP_W, -z, z - MAP_H);
      if (rng() < dEdge / 520) continue;
      if (waterSd(x, z) < 18 || trackDist(x, z) < tw + 26 || (carve && blockedSd(x, z) < 20)) continue;
      let r = rng() * tot, f = st.filler[0];
      for (const ff of st.filler) { r -= ff.w; if (r <= 0) { f = ff; break; } }
      const s = f.s[0] + rng() * (f.s[1] - f.s[0]);
      const kd = getKind(f.kind);
      if (trackDist(x, z) < tw + 10 + kd.r * s) continue;
      addInst(f.kind, { x, z, rot: rng() * Math.PI * 2, s, y: 0, tint: 0.85 + rng() * 0.25 });
      placed++;
    }
  }
  if (st.waterFiller.length) {
    const want = Math.round(18 * qk + 4);
    let placed = 0;
    for (let tries = 0; tries < want * 40 && placed < want; tries++) {
      const x = EXT.x0 + rng() * EXT_W, z = EXT.z0 + rng() * EXT_H;
      if (inMapRect(x, z, 10) || waterSd(x, z) > -30) continue;
      const f = st.waterFiller[Math.floor(rng() * st.waterFiller.length)];
      addInst(f.kind, { x, z, rot: rng() * Math.PI * 2, s: f.s[0] + rng() * (f.s[1] - f.s[0]), y: 0, tint: 0.9 + rng() * 0.2 });
      placed++;
    }
  }
  // tiny clutter on open land inside the map (purely cosmetic)
  if (q !== 'low') {
    const want = Math.round((q === 'high' ? 260 : 130));
    let placed = 0;
    for (let tries = 0; tries < want * 10 && placed < want; tries++) {
      const x = rng() * MAP_W, z = rng() * MAP_H;
      if (trackDist(x, z) < tw + 6 || waterSd(x, z) < 4 || blockedSd(x, z) < 4) continue;
      if (map.obstacles.some((o) => Math.hypot(o.x - x, o.y - z) < o.radius + 4)) continue;
      addInst(st.tuft, { x, z, rot: rng() * Math.PI * 2, s: 0.7 + rng() * 0.7, y: 0, tint: 0.85 + rng() * 0.3 });
      placed++;
    }
  }
  interface Bobber { mesh: THREE.InstancedMesh; list: Inst[]; phase: Float32Array }
  const bobbers: Bobber[] = [];
  const smokeSources: { x: number; y: number; z: number; obstacle?: string }[] = [];
  for (const [k, list] of inst) {
    const kd = getKind(k);
    const mesh = new THREE.InstancedMesh(kd.geo, propMat, list.length);
    list.forEach((v, i) => {
      _m.compose(_p.set(v.x, v.y, v.z), _q.setFromAxisAngle(_up, -v.rot), _sc.setScalar(v.s));
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, _col.setScalar(v.tint));
      if (kd.smoke && inMapRect(v.x, v.z, 300)) {
        const c = Math.cos(-v.rot), s2 = Math.sin(-v.rot);
        const [sx, sy, sz] = kd.smoke;
        smokeSources.push({ x: v.x + (sx * c + sz * s2) * v.s, y: sy * v.s, z: v.z + (-sx * s2 + sz * c) * v.s });
      }
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = kd.shadow; mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = `props:${k}`;
    group.add(mesh);
    if (kd.bob) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const phase = new Float32Array(list.length); for (let i = 0; i < phase.length; i++) phase[i] = rng() * Math.PI * 2;
      bobbers.push({ mesh, list, phase });
    }
  }

  // ---- obstacles (one Object3D each, keyed by id)
  interface ObsState { obj: THREE.Object3D; base: number; removing: boolean; t: number }
  const obstacles = new Map<string, ObsState>();
  const spinners: THREE.Object3D[] = [];
  let bladeGeo: THREE.BufferGeometry | null = null;
  for (const o of map.obstacles) {
    const kd = buildKind(o.kind, map.theme, st, mulberry32(hashStr(o.id) ^ seed));
    own(kd.geo);
    const s = o.radius / kd.r;
    const root = new THREE.Group();
    root.name = `obstacle:${o.id}`;
    root.position.set(o.x, 0, o.y);
    root.rotation.y = hash2(hashStr(o.id), 3, seed) * Math.PI * 2;
    root.scale.setScalar(s);
    const mesh = new THREE.Mesh(kd.geo, propMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    root.add(mesh);
    if (o.kind === 'windmill') {
      if (!bladeGeo) bladeGeo = own(buildBlades());
      const bl = new THREE.Mesh(bladeGeo, propMat);
      bl.position.set(0, 44, 14); bl.castShadow = true;
      root.add(bl); spinners.push(bl);
    }
    if (kd.smoke) {
      const c = Math.cos(root.rotation.y), sn = Math.sin(root.rotation.y);
      const [sx, sy, sz] = kd.smoke;
      smokeSources.push({ x: o.x + (sx * c + sz * sn) * s, y: sy * s, z: o.y + (-sx * sn + sz * c) * s, obstacle: o.id });
    }
    group.add(root);
    obstacles.set(o.id, { obj: root, base: s, removing: false, t: 0 });
  }

  // ---- ambient: birds
  const amb = new Set(map.ambient);
  interface Bird { cx: number; cz: number; r: number; h: number; w: number; ph: number }
  let birdBody: THREE.InstancedMesh | null = null, birdL: THREE.InstancedMesh | null = null, birdR: THREE.InstancedMesh | null = null;
  const birds: Bird[] = [];
  if (amb.has('birds')) {
    const n = q === 'high' ? 8 : q === 'medium' ? 5 : 3;
    const bc = map.theme === 'harbour' || map.theme === 'sky' || map.theme === 'snow' ? 0xf7f7f2 : 0x3a3f4a;
    const body = new GB(); body.ball(1.8, bc, 0, 0, 0, 2, 0.8, 0.9); body.ball(1.2, bc, 3.2, 0.6, 0); body.box(1.6, 0.4, 0.6, 0xf2a030, 4.6, 0.3, 0);
    const wing = (side: number) => { const g = new GB(); g.tri([-1.8, 0], [2.2, 0], [0, 8], bc, 0, 0, 0); const geo = g.build(); geo.rotateX(side * Math.PI / 2); return geo; };
    const bodyGeo = own(body.build()), lg = own(wing(1)), rg = own(wing(-1));
    birdBody = new THREE.InstancedMesh(bodyGeo, propMat, n);
    birdL = new THREE.InstancedMesh(lg, dblMat, n); birdR = new THREE.InstancedMesh(rg, dblMat, n);
    for (const m of [birdBody, birdL, birdR]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true; group.add(m); }
    for (let i = 0; i < n; i++) birds.push({ cx: 150 + rng() * (MAP_W - 300), cz: 120 + rng() * (MAP_H - 240), r: 60 + rng() * 160, h: 70 + rng() * 50, w: (0.25 + rng() * 0.25) * (rng() < 0.5 ? -1 : 1), ph: rng() * Math.PI * 2 });
  }

  // ---- ambient: leaves
  interface Leaf { x: number; z: number; y: number; vy: number; ph: number; spin: number }
  let leafMesh: THREE.InstancedMesh | null = null;
  const leaves: Leaf[] = [];
  if (amb.has('leaves')) {
    const n = q === 'high' ? 40 : q === 'medium' ? 24 : 10;
    const lg = new GB(); lg.tri([-1.6, 0], [1.6, 0], [0, 2.6], 0xffffff, 0, 0, 0); lg.tri([-1.6, 0], [0, -2.6], [1.6, 0], 0xffffff, 0, 0, 0);
    leafMesh = new THREE.InstancedMesh(own(lg.build()), dblMat, n);
    leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); leafMesh.frustumCulled = false;
    const lc = [0xe8a23a, 0xd9662e, 0xf2c94c, 0x9ac24a];
    for (let i = 0; i < n; i++) {
      leaves.push({ x: rng() * MAP_W, z: rng() * MAP_H, y: rng() * 70, vy: 5 + rng() * 6, ph: rng() * 10, spin: 1 + rng() * 2 });
      leafMesh.setColorAt(i, _col.setHex(lc[i % lc.length]));
    }
    if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
    group.add(leafMesh);
  }

  // ---- ambient: smoke puffs (pooled)
  interface Puff { src: number; off: number }
  let smokeMesh: THREE.InstancedMesh | null = null;
  const puffs: Puff[] = [];
  const srcAlive: boolean[] = [];
  if (amb.has('smoke') && smokeSources.length) {
    const per = q === 'high' ? 7 : q === 'medium' ? 5 : 3;
    const maxSrc = Math.min(smokeSources.length, q === 'low' ? 4 : 10);
    smokeSources.length = maxSrc;
    const n = maxSrc * per;
    const smokeMat = own(new THREE.MeshStandardMaterial({ color: map.theme === 'volcanic' ? 0x8a8580 : 0xeeeeee, transparent: true, opacity: 0.72, flatShading: true, roughness: 1, depthWrite: false }));
    smokeMesh = new THREE.InstancedMesh(own(new THREE.IcosahedronGeometry(1, 1)), smokeMat, n);
    smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); smokeMesh.frustumCulled = false; smokeMesh.renderOrder = 3;
    for (let s = 0; s < maxSrc; s++) { srcAlive.push(true); for (let k = 0; k < per; k++) puffs.push({ src: s, off: k / per }); }
    for (let i = 0; i < n; i++) smokeMesh.setColorAt(i, _col.setScalar(0.85 + rng() * 0.15));
    if (smokeMesh.instanceColor) smokeMesh.instanceColor.needsUpdate = true;
    group.add(smokeMesh);
  }

  // ---- ambient: particles (snowfall / embers)
  const particleUniforms: Record<string, THREE.IUniform>[] = [];
  const _vs = new THREE.Vector2();
  const makeParticles = (positions: number[], seeds: number[], mode: number, color: number, color2: number, size: number, height: number, additive: boolean) => {
    const g = own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 3));
    const uniforms: Record<string, THREE.IUniform> = {
      uTime: { value: 0 }, uViewH: { value: 800 }, uSize: { value: size }, uHeight: { value: height }, uMode: { value: mode },
      uColor: { value: new THREE.Color(color) }, uColor2: { value: new THREE.Color(color2) },
    };
    const mat = own(new THREE.ShaderMaterial({ vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG, uniforms, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false; pts.renderOrder = 4;
    pts.onBeforeRender = (renderer) => { renderer.getDrawingBufferSize(_vs); uniforms.uViewH.value = _vs.y; };
    particleUniforms.push(uniforms);
    group.add(pts);
  };
  if (amb.has('snowfall')) {
    const n = q === 'high' ? 1400 : q === 'medium' ? 800 : 300;
    const pos: number[] = [], sd: number[] = [];
    for (let i = 0; i < n; i++) { pos.push(-120 + rng() * (MAP_W + 240), rng() * 160, -60 + rng() * (MAP_H + 140)); sd.push(rng(), 9 + rng() * 10, 0.7 + rng() * 0.8); }
    makeParticles(pos, sd, 0, 0xffffff, 0xffffff, 2.6, 160, false);
  }
  if (amb.has('embers') && map.blocked.length) {
    const n = q === 'high' ? 420 : q === 'medium' ? 240 : 100;
    const pos: number[] = [], sd: number[] = [];
    for (let tries = 0; tries < n * 80 && pos.length < n * 3; tries++) {
      const x = rng() * MAP_W, z = rng() * MAP_H;
      if (blockedSd(x, z) > -3) continue;
      pos.push(x, 0, z); sd.push(rng(), 0.12 + rng() * 0.25, 0.6 + rng() * 0.9);
    }
    if (pos.length) makeParticles(pos, sd, 1, 0xffd27a, 0xff4a10, 2.2, 70, true);
  }

  // ---- ambient: clouds drifting around the sky isles
  interface Cloud { x: number; y: number; z: number; v: number; s: number }
  let cloudMesh: THREE.InstancedMesh | null = null;
  const clouds: Cloud[] = [];
  if (amb.has('clouds')) {
    const n = q === 'high' ? 18 : q === 'medium' ? 12 : 7;
    const cmat = own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, transparent: true, opacity: 0.92 }));
    cloudMesh = new THREE.InstancedMesh(getKind('cloud').geo, cmat, n);
    cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cloudMesh.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0;
      for (let tries = 0; tries < 60; tries++) { x = EXT.x0 + rng() * EXT_W; z = EXT.z0 + rng() * EXT_H; if (blockedSd(x, z) < -20) break; }
      clouds.push({ x, z, y: -30 - rng() * 90, v: 3 + rng() * 6, s: 0.7 + rng() * 1.1 });
    }
    group.add(cloudMesh);
  }

  // ---------------------------------------------------------------------------------------------
  // update (no allocations)
  // ---------------------------------------------------------------------------------------------
  const _up2 = new THREE.Vector3(0, 1, 0);
  const _eu = new THREE.Euler(0, 0, 0, 'YXZ');
  const update = (time: number, dt: number) => {
    for (let i = 0; i < timeUniforms.length; i++) timeUniforms[i].value = time;
    for (let i = 0; i < particleUniforms.length; i++) particleUniforms[i].uTime.value = time;
    // bobbing boats / buoys / ducks
    for (let b = 0; b < bobbers.length; b++) {
      const bb = bobbers[b];
      for (let i = 0; i < bb.list.length; i++) {
        const v = bb.list[i], ph = bb.phase[i];
        _eu.set(Math.sin(time * 1.3 + ph) * 0.05, -v.rot + Math.sin(time * 0.3 + ph) * 0.06, Math.sin(time * 1.1 + ph * 1.7) * 0.06);
        _q.setFromEuler(_eu);
        _m.compose(_p.set(v.x, v.y + Math.sin(time * 1.6 + ph) * 0.6, v.z), _q, _sc.setScalar(v.s));
        bb.mesh.setMatrixAt(i, _m);
      }
      bb.mesh.instanceMatrix.needsUpdate = true;
    }
    // birds
    if (birdBody && birdL && birdR) {
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const a = b.ph + time * b.w;
        const x = b.cx + Math.cos(a) * b.r, z = b.cz + Math.sin(a) * b.r * 0.7;
        const dx = -Math.sin(a) * b.w, dz = Math.cos(a) * b.w * 0.7;
        const head = Math.atan2(-dz, dx);
        const y = b.h + Math.sin(time * 0.9 + b.ph) * 4;
        const flap = Math.sin(time * 9 + b.ph * 3) * 0.7;
        _p.set(x, y, z); _sc.setScalar(1.6);
        _eu.set(0, head, 0); _q.setFromEuler(_eu); _m.compose(_p, _q, _sc); birdBody.setMatrixAt(i, _m);
        _eu.set(flap, head, 0); _q.setFromEuler(_eu); _m.compose(_p, _q, _sc); birdL.setMatrixAt(i, _m);
        _eu.set(-flap, head, 0); _q.setFromEuler(_eu); _m.compose(_p, _q, _sc); birdR.setMatrixAt(i, _m);
      }
      birdBody.instanceMatrix.needsUpdate = true; birdL.instanceMatrix.needsUpdate = true; birdR.instanceMatrix.needsUpdate = true;
    }
    // leaves
    if (leafMesh) {
      for (let i = 0; i < leaves.length; i++) {
        const l = leaves[i];
        l.y -= l.vy * dt;
        l.x += Math.sin(time * 0.7 + l.ph) * 8 * dt + 6 * dt;
        if (l.y < 0.3) { l.y = 0.3; }
        if (l.y <= 0.3) { l.ph += dt; if (l.ph > 1e4) l.ph = 0; }
        if (l.y <= 0.3 && Math.sin(time * 0.37 + i) > 0.995) { l.y = 50 + (i * 37 % 40); l.x = (i * 131 + time * 13) % MAP_W; l.z = (i * 211 + time * 7) % MAP_H; }
        if (l.x > MAP_W + 50) l.x = -50;
        const fl = l.y > 0.31 ? 1 : 0;
        _eu.set(Math.sin(time * l.spin + l.ph) * 1.2 * fl + (1 - fl) * -Math.PI / 2, time * l.spin * 0.5 * fl + l.ph, Math.cos(time * l.spin * 1.3 + l.ph) * 0.8 * fl);
        _q.setFromEuler(_eu);
        _m.compose(_p.set(l.x, l.y, l.z), _q, _sc.setScalar(1.3));
        leafMesh.setMatrixAt(i, _m);
      }
      leafMesh.instanceMatrix.needsUpdate = true;
    }
    // smoke
    if (smokeMesh) {
      const big = map.theme === 'volcanic' ? 1.7 : 1;
      for (let i = 0; i < puffs.length; i++) {
        const pf = puffs[i], src = smokeSources[pf.src];
        const life = (time * 0.22 + pf.off) % 1;
        const alive = srcAlive[pf.src];
        const s = alive ? (2.2 + life * 7) * big * Math.sin(Math.min(1, life * 1.15) * Math.PI) : 0;
        _p.set(src.x + life * 22 + Math.sin(time + i) * 2, src.y + life * 46 * big, src.z - life * 8);
        _m.compose(_p, _q.identity(), _sc.setScalar(Math.max(0.0001, s)));
        smokeMesh.setMatrixAt(i, _m);
      }
      smokeMesh.instanceMatrix.needsUpdate = true;
    }
    // clouds
    if (cloudMesh) {
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.x += c.v * dt;
        if (c.x > EXT.x1 + 100) c.x = EXT.x0 - 100;
        _m.compose(_p.set(c.x, c.y + Math.sin(time * 0.3 + i) * 2, c.z), _q.setFromAxisAngle(_up2, i * 0.7), _sc.setScalar(c.s));
        cloudMesh.setMatrixAt(i, _m);
      }
      cloudMesh.instanceMatrix.needsUpdate = true;
    }
    // windmills
    for (let i = 0; i < spinners.length; i++) spinners[i].rotation.z = time * 0.9;
    // obstacle removal animation
    for (const st2 of obstacles.values()) {
      if (!st2.removing || !st2.obj.visible) continue;
      st2.t += dt;
      const t = st2.t;
      const k = t < 0.1 ? 1 + t * 1.5 : Math.max(0, 1.15 * (1 - (t - 0.1) / 0.35));
      st2.obj.scale.setScalar(st2.base * k);
      st2.obj.position.y = t < 0.1 ? t * 20 : Math.max(0, 2 - (t - 0.1) * 8);
      if (k <= 0) st2.obj.visible = false;
    }
  };
  update(0, 0);

  return {
    group,
    update,
    removeObstacle(id: string) {
      const o = obstacles.get(id);
      if (!o || o.removing) return;
      o.removing = true; o.t = 0;
      for (let i = 0; i < smokeSources.length; i++) if (smokeSources[i].obstacle === id) srcAlive[i] = false;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = (m as { material?: THREE.Material | THREE.Material[] }).material;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else if (mat) mat.dispose();
        if ((obj as THREE.InstancedMesh).isInstancedMesh) (obj as THREE.InstancedMesh).dispose();
      });
      for (const d of disposables) d.dispose();
      disposables.length = 0;
    },
  };
}
const _up = new THREE.Vector3(0, 1, 0);
