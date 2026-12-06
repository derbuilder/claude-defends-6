// Model-building core: cached unit primitives + a matrix-stack mesh builder that
// accumulates transformed, vertex-coloured, non-indexed triangles into one geometry.
// (owner: models agent)
import * as THREE from 'three';

export type V3 = [number, number, number];

/** A cached, non-indexed unit primitive (positions + normals). */
export interface Prim {
  pos: Float32Array;
  nor: Float32Array;
}

const primCache = new Map<string, Prim>();

function toPrim(g: THREE.BufferGeometry): Prim {
  let ng = g;
  if (g.index) ng = g.toNonIndexed();
  if (!ng.getAttribute('normal')) ng.computeVertexNormals();
  const pa = ng.getAttribute('position') as THREE.BufferAttribute;
  const na = ng.getAttribute('normal') as THREE.BufferAttribute;
  const pos = new Float32Array(pa.count * 3);
  const nor = new Float32Array(pa.count * 3);
  for (let i = 0; i < pa.count; i++) {
    pos[i * 3] = pa.getX(i); pos[i * 3 + 1] = pa.getY(i); pos[i * 3 + 2] = pa.getZ(i);
    nor[i * 3] = na.getX(i); nor[i * 3 + 1] = na.getY(i); nor[i * 3 + 2] = na.getZ(i);
  }
  // Drop degenerate triangles (zero area) defensively.
  const keepP: number[] = [];
  const keepN: number[] = [];
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t + 3] - pos[t], ay = pos[t + 4] - pos[t + 1], az = pos[t + 5] - pos[t + 2];
    const bx = pos[t + 6] - pos[t], by = pos[t + 7] - pos[t + 1], bz = pos[t + 8] - pos[t + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    if (cx * cx + cy * cy + cz * cz < 1e-12) continue;
    for (let k = 0; k < 9; k++) { keepP.push(pos[t + k]); keepN.push(nor[t + k]); }
  }
  if (ng !== g) ng.dispose();
  g.dispose();
  return { pos: new Float32Array(keepP), nor: new Float32Array(keepN) };
}

function cached(key: string, make: () => THREE.BufferGeometry): Prim {
  let p = primCache.get(key);
  if (!p) { p = toPrim(make()); primCache.set(key, p); }
  return p;
}

/** Unit primitives. All centred at origin; cylinders/cones along +Y with height 1. */
export const P = {
  sphere: (w = 10, h = 7) => cached(`s${w}_${h}`, () => new THREE.SphereGeometry(1, w, h)),
  /** Upper hemisphere (y ≥ 0), open at the bottom. */
  hemi: (w = 10, h = 4) => cached(`h${w}_${h}`, () => new THREE.SphereGeometry(1, w, h, 0, Math.PI * 2, 0, Math.PI / 2)),
  box: () => cached('box', () => new THREE.BoxGeometry(1, 1, 1)),
  cyl: (segs = 8, top = 1, bot = 1, open = false) =>
    cached(`c${segs}_${top}_${bot}_${open ? 1 : 0}`, () => new THREE.CylinderGeometry(top, bot, 1, segs, 1, open)),
  /** Partial open cylinder (for capes, shells). theta measured like THREE (x = sin θ, z = cos θ). */
  cylArc: (segs: number, top: number, bot: number, start: number, len: number) =>
    cached(`ca${segs}_${top}_${bot}_${start.toFixed(3)}_${len.toFixed(3)}`, () => new THREE.CylinderGeometry(top, bot, 1, segs, 1, true, start, len)),
  cone: (segs = 8) => cached(`k${segs}`, () => new THREE.ConeGeometry(1, 1, segs, 1)),
  /** Torus in the XY plane (ring axis = Z). */
  torus: (tube = 0.25, rs = 6, ts = 12, arc = Math.PI * 2) =>
    cached(`t${tube}_${rs}_${ts}_${arc.toFixed(3)}`, () => new THREE.TorusGeometry(1, tube, rs, ts, arc)),
  icosa: () => cached('ico', () => new THREE.IcosahedronGeometry(1, 0)),
  octa: () => cached('oct', () => new THREE.OctahedronGeometry(1, 0)),
  dodeca: () => cached('dod', () => new THREE.DodecahedronGeometry(1, 0)),
  tetra: () => cached('tet', () => new THREE.TetrahedronGeometry(1, 0)),
  /** Flat polygon (XY) extruded along Z from -0.5 to 0.5. Key must be unique per shape. */
  prism: (key: string, pts: [number, number][], curveSegs = 4) =>
    cached(`p_${key}`, () => {
      const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: curveSegs });
      g.translate(0, 0, -0.5);
      g.deleteAttribute('uv');
      return g;
    }),
  /** Arbitrary shape prism from a THREE.Shape factory. */
  shape: (key: string, mk: () => THREE.Shape, curveSegs = 6) =>
    cached(`sh_${key}`, () => {
      const g = new THREE.ExtrudeGeometry(mk(), { depth: 1, bevelEnabled: false, curveSegments: curveSegs });
      g.translate(0, 0, -0.5);
      g.deleteAttribute('uv');
      return g;
    }),
  custom: (key: string, mk: () => THREE.BufferGeometry) => cached(`x_${key}`, mk),
  /** Inside-out copy of a primitive (reversed winding, negated normals) — for the inner face of shells. */
  inv: (prim: Prim): Prim => {
    let r = invCache.get(prim);
    if (!r) {
      const pos = new Float32Array(prim.pos.length), nor = new Float32Array(prim.nor.length);
      for (let t = 0; t < prim.pos.length; t += 9) {
        for (let k = 0; k < 3; k++) {
          const src = t + [0, 6, 3][k], dst = t + k * 3;
          for (let j = 0; j < 3; j++) { pos[dst + j] = prim.pos[src + j]; nor[dst + j] = -prim.nor[src + j]; }
        }
      }
      r = { pos, nor };
      invCache.set(prim, r);
    }
    return r;
  },
};
const invCache = new WeakMap<Prim, Prim>();

// ---------------------------------------------------------------------------
// Colours (inputs are sRGB hex; stored as linear working-space floats)
// ---------------------------------------------------------------------------
const colCache = new Map<number, [number, number, number]>();
const _col = new THREE.Color();
export function lin(hex: number): [number, number, number] {
  let c = colCache.get(hex);
  if (!c) { _col.setHex(hex); c = [_col.r, _col.g, _col.b]; colCache.set(hex, c); }
  return c;
}
export function mix(a: number, b: number, t: number): number {
  t = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}
export const shade = (c: number, f: number) => mix(c, 0x000000, 1 - f);
export const tint = (c: number, t: number) => mix(c, 0xffffff, t);

// ---------------------------------------------------------------------------
// Mesh builder
// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n3 = new THREE.Matrix3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();

export function mat(p: V3 = [0, 0, 0], r?: V3, s: number | V3 = 1): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  _p.set(p[0], p[1], p[2]);
  if (r) _q.setFromEuler(_e.set(r[0], r[1], r[2], 'XYZ')); else _q.identity();
  if (typeof s === 'number') _s.set(s, s, s); else _s.set(s[0], s[1], s[2]);
  return m.compose(_p, _q, _s);
}

export class MB {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  marks: Record<string, V3> = {};

  get top(): THREE.Matrix4 { return this.stack[this.stack.length - 1]; }

  /** Push a child frame (translation, XYZ euler rotation, scale). */
  push(p: V3 = [0, 0, 0], r?: V3, s: number | V3 = 1): this {
    this.stack.push(this.top.clone().multiply(mat(p, r, s)));
    return this;
  }
  /** Push an absolute frame given relative to the current frame. */
  pushM(m: THREE.Matrix4): this { this.stack.push(this.top.clone().multiply(m)); return this; }
  /** Push a frame expressed in ROOT coordinates (ignores current stack). */
  pushAbs(m: THREE.Matrix4): this { this.stack.push(m.clone()); return this; }
  pop(): this { if (this.stack.length > 1) this.stack.pop(); return this; }
  /** Snapshot of the current frame (absolute), optionally offset. */
  frame(p: V3 = [0, 0, 0], r?: V3, s: number | V3 = 1): THREE.Matrix4 { return this.top.clone().multiply(mat(p, r, s)); }

  /** Transform a local point into root space. */
  point(p: V3): V3 {
    _p.set(p[0], p[1], p[2]).applyMatrix4(this.top);
    return [_p.x, _p.y, _p.z];
  }
  mark(name: string, p: V3 = [0, 0, 0]): void { this.marks[name] = this.point(p); }

  /** Add a primitive with local transform (pos, scale, XYZ rotation). */
  add(prim: Prim, color: number, p: V3 = [0, 0, 0], s: number | V3 = 1, r?: V3): this {
    return this.addM(prim, color, this.top.clone().multiply(mat(p, r, s)));
  }

  /** Add a primitive whose +Y axis spans from a to b (cylinders, cones, limbs). */
  along(prim: Prim, color: number, a: V3, b: V3, rad: number, radZ = rad): this {
    _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _dir.length();
    if (len < 1e-6) return this;
    _dir.multiplyScalar(1 / len);
    _q.setFromUnitVectors(_up, _dir);
    const m = new THREE.Matrix4().compose(
      _p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(rad, len, radZ));
    return this.addM(prim, color, this.top.clone().multiply(m));
  }

  addM(prim: Prim, color: number, m: THREE.Matrix4): this {
    const e = m.elements;
    _n3.getNormalMatrix(m);
    const n = _n3.elements;
    const flip = m.determinant() < 0;
    const [cr, cg, cb] = lin(color);
    const P = prim.pos, N = prim.nor;
    const pos = this.pos, nor = this.nor, col = this.col;
    const cnt = P.length / 3;
    for (let t = 0; t < cnt; t += 3) {
      for (let k = 0; k < 3; k++) {
        const vi = flip ? (k === 0 ? t : k === 1 ? t + 2 : t + 1) : t + k;
        const x = P[vi * 3], y = P[vi * 3 + 1], z = P[vi * 3 + 2];
        pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        const nx = N[vi * 3], ny = N[vi * 3 + 1], nz = N[vi * 3 + 2];
        let ox = n[0] * nx + n[3] * ny + n[6] * nz, oy = n[1] * nx + n[4] * ny + n[7] * nz, oz = n[2] * nx + n[5] * ny + n[8] * nz;
        const l = Math.hypot(ox, oy, oz) || 1;
        ox /= l; oy /= l; oz /= l;
        nor.push(ox, oy, oz);
        col.push(cr, cg, cb);
      }
    }
    return this;
  }

  get tris(): number { return this.pos.length / 9; }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Point on an axis-aligned ellipsoid surface (az around Y from +X toward +Z, el up from the XZ plane). */
export function ellPt(c: V3, ax: V3, az: number, el: number, grow = 0): V3 {
  const ce = Math.cos(el);
  return [c[0] + (ax[0] + grow) * ce * Math.cos(az), c[1] + (ax[1] + grow) * Math.sin(el), c[2] + (ax[2] + grow) * ce * Math.sin(az)];
}

/** Deterministic string hash (FNV-1a). */
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Small deterministic PRNG (mulberry32) for decorative scatter. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shared palette constants
export const C = {
  white: 0xf7f4ee, black: 0x1b1a20, cream: 0xf3e0bf, nose: 0x231a1a, pupil: 0x16141c,
  metal: 0x9aa3ad, darkMetal: 0x4c535c, steel: 0xc4ccd4, gold: 0xf2c230, goldDark: 0xc08d16,
  wood: 0x9a6233, darkWood: 0x6b4022, leaf: 0x4fae3c, darkLeaf: 0x2f7a2a, straw: 0xe2c57a,
  ice: 0x9fe3ff, iceDeep: 0x5fbfe8, goo: 0x7ee03a, fire: 0xff7a1a, flame: 0xffc93a, red: 0xe23b2e,
  glass: 0x9ad8f0, sand: 0xc9b07a, stone: 0x9a9690, rope: 0xc8a46a, skyBlue: 0x6fc3ff,
};

/** Path accent colours used to tint trims by path dominance. */
export const PATH_COLORS = [0xff6a3d, 0x3db8ff, 0xb26bff];

// ---------------------------------------------------------------------------
// Shared flat shapes (prisms in XY, extruded along Z)
// ---------------------------------------------------------------------------
export const SHAPES = {
  /** Leaf pointing +X, length 1 (x -0.5..0.5), width ~0.4. */
  leaf: () => P.shape('leaf', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.5, 0);
    s.quadraticCurveTo(-0.1, 0.32, 0.5, 0);
    s.quadraticCurveTo(-0.1, -0.32, -0.5, 0);
    return s;
  }, 4),
  /** Four-point star, radius 1. */
  star4: () => P.prism('star4', [[1, 0], [0.25, 0.25], [0, 1], [-0.25, 0.25], [-1, 0], [-0.25, -0.25], [0, -1], [0.25, -0.25]]),
  /** Five-point star, radius 1. */
  star5: () => {
    const pts: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 1 : 0.45;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return P.prism('star5', pts);
  },
  /** Lightning bolt, pointing -Y, height ~1. */
  bolt: () => P.prism('bolt', [[0.05, 0.5], [0.3, 0.5], [0.08, 0.08], [0.25, 0.08], [-0.2, -0.5], [-0.02, -0.04], [-0.2, -0.04]]),
  /** Heart, ~1 wide, centred. */
  heart: () => P.shape('heart', () => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.5);
    s.bezierCurveTo(-0.15, -0.3, -0.55, -0.1, -0.5, 0.18);
    s.bezierCurveTo(-0.45, 0.5, -0.05, 0.5, 0, 0.22);
    s.bezierCurveTo(0.05, 0.5, 0.45, 0.5, 0.5, 0.18);
    s.bezierCurveTo(0.55, -0.1, 0.15, -0.3, 0, -0.5);
    return s;
  }, 5),
  /** Crescent blade, opening toward -X, outer radius 1. */
  crescent: () => P.shape('crescent', () => {
    const s = new THREE.Shape();
    s.absarc(0, 0, 1, -Math.PI * 0.62, Math.PI * 0.62, false);
    s.absarc(-0.38, 0, 0.78, Math.PI * 0.55, -Math.PI * 0.55, true);
    return s;
  }, 7),
};
