// Balloon geometry, balloon decals and blimp models (owner: models agent).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MB, P, C, V3, SHAPES, shade, tint, prng } from './core';
import type { BuiltModel } from './defenders';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;

// ---------------------------------------------------------------------------
// Balloon (unit radius, slightly egg-shaped: narrower toward the knot)
// ---------------------------------------------------------------------------
const B_N = 16, B_M = 10, B_H = 1.08;
function profile(phi: number): [number, number] {
  // phi: 0 = bottom (knot), PI = top
  const f = 0.8 + 0.2 * (1 - Math.cos(phi)) / 2;
  return [Math.sin(phi) * f / 0.93, -Math.cos(phi) * B_H];
}

function shellGeometry(scale: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  pos.push(0, -B_H * scale, 0);
  for (let i = 1; i < B_M; i++) {
    const [r, y] = profile((i / B_M) * Math.PI);
    for (let j = 0; j < B_N; j++) {
      const a = (j / B_N) * TAU;
      pos.push(Math.cos(a) * r * scale, y * scale, Math.sin(a) * r * scale);
    }
  }
  pos.push(0, B_H * scale, 0);
  const top = 1 + (B_M - 1) * B_N;
  const ring = (i: number, j: number) => 1 + (i - 1) * B_N + (j % B_N);
  for (let j = 0; j < B_N; j++) idx.push(0, ring(1, j), ring(1, j + 1));
  for (let i = 1; i < B_M - 1; i++) {
    for (let j = 0; j < B_N; j++) {
      const a = ring(i, j), b = ring(i, j + 1), c = ring(i + 1, j), d = ring(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
  }
  for (let j = 0; j < B_N; j++) idx.push(top, ring(B_M - 1, j + 1), ring(B_M - 1, j));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function white(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

export function buildBalloonGeometry(): THREE.BufferGeometry {
  const body = white(shellGeometry(1));
  const knot = new THREE.CylinderGeometry(0.07, 0.15, 0.16, 6, 1, false);
  knot.translate(0, -B_H - 0.04, 0);
  const str = new THREE.CylinderGeometry(0.025, 0.025, 0.34, 4, 1, true);
  str.translate(0, -B_H - 0.27, 0);
  const g = mergeGeometries([body, white(knot), white(str)], false)!;
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// ---------------------------------------------------------------------------
// Decals (same unit space as the balloon)
// ---------------------------------------------------------------------------
export function buildBalloonDecalGeometry(kind: 'camo' | 'regrow' | 'fortified'): THREE.BufferGeometry {
  if (kind === 'camo') {
    const shell = shellGeometry(1.07).toNonIndexed();
    const p = shell.getAttribute('position');
    const n = shell.getAttribute('normal');
    const cols = [0x55702c, 0x2f4a22, 0x6b4a2a, 0x7d8a3a];
    const outP: number[] = [], outN: number[] = [], outC: number[] = [];
    const _c = new THREE.Color();
    for (let t = 0; t < p.count; t += 3) {
      const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3;
      const cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
      const cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
      const v = Math.sin(3.1 * cx + 1.3) * Math.sin(2.6 * cy + 0.4) * Math.sin(3.4 * cz + 2.2) + 0.35 * Math.sin(5.3 * cy - 2.1 * cx);
      if (v < -0.08) continue;
      const band = Math.floor(Math.abs(Math.sin(1.7 * cx + 2.3 * cz + 1.1 * cy) * 4)) % 4;
      _c.setHex(cols[band]);
      for (let k = 0; k < 3; k++) {
        outP.push(p.getX(t + k), p.getY(t + k), p.getZ(t + k));
        outN.push(n.getX(t + k), n.getY(t + k), n.getZ(t + k));
        outC.push(_c.r, _c.g, _c.b);
      }
    }
    shell.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(outC, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
  const mb = new MB();
  if (kind === 'regrow') {
    // heart floating above the balloon, tilted to face an overhead camera on the +Z side
    mb.push([0, B_H + 0.55, 0.1], [-0.6, 0, 0]);
    mb.add(SHAPES.heart(), 0xff4f8a, [0, 0, 0], [0.62, 0.62, 0.16]);
    mb.add(P.sphere(6, 4), 0xffd0e0, [-0.14, 0.1, 0.07], [0.07, 0.05, 0.03]);
    mb.pop();
  } else {
    const grey = 0x8e959e, dark = 0x5f656e;
    for (const y of [0.42, -0.3]) {
      const phi = Math.acos(-y / B_H);
      const r = profile(phi)[0] + 0.07;
      mb.add(P.torus(0.12, 4, 20), grey, [0, y, 0], [r, r, 0.5], [HALF, 0, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        mb.add(P.sphere(5, 4), dark, [Math.cos(a) * (r + 0.02), y, Math.sin(a) * (r + 0.02)], 0.045);
      }
    }
    // vertical band (over the top)
    mb.add(P.torus(0.06, 4, 24), grey, [0, 0.03, 0], [1.08, B_H + 0.1, 1.2], [0, HALF, 0]);
    mb.add(P.cyl(8), dark, [0, B_H + 0.06, 0], [0.16, 0.08, 0.16]);
  }
  return mb.geometry();
}

// ---------------------------------------------------------------------------
// Blimps — built in units of `radius`, length ≈ 2.3 along +X, centred at the origin.
// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion();
const _qs = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _y = new THREE.Vector3(0, 1, 0);

/** Add a primitive oriented so its local +Y follows normal n at point p. */
function addOn(mb: MB, prim: ReturnType<typeof P.box>, col: number, p: V3, n: V3, s: V3, spin = 0): void {
  _q.setFromUnitVectors(_up, new THREE.Vector3(n[0], n[1], n[2]).normalize());
  _qs.setFromAxisAngle(_y, spin);
  _q.multiply(_qs);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), _q, new THREE.Vector3(s[0], s[1], s[2]));
  mb.addM(prim, col, mb.top.clone().multiply(m));
}

/** Point + normal on an ellipsoid hull at axial x (fraction -1..1 of ax[0]) and angle th around X (0 = top, +PI/2 = +Z side). */
function surf(c: V3, ax: V3, xf: number, th: number, grow = 0): { p: V3; n: V3 } {
  const x = xf * ax[0];
  const k = Math.sqrt(Math.max(0.02, 1 - xf * xf));
  const yy = Math.cos(th) * ax[1] * k, zz = Math.sin(th) * ax[2] * k;
  const n: V3 = [x / (ax[0] * ax[0]), yy / (ax[1] * ax[1]), zz / (ax[2] * ax[2])];
  const l = Math.hypot(n[0], n[1], n[2]);
  n[0] /= l; n[1] /= l; n[2] /= l;
  return { p: [c[0] + x + n[0] * grow, c[1] + yy + n[1] * grow, c[2] + zz + n[2] * grow], n };
}

/** Ring around the hull (in the YZ plane) at axial fraction xf. */
function hullBand(mb: MB, c: V3, ax: V3, xf: number, col: number, grow = 0.025, thick = 0.035): void {
  const k = Math.sqrt(Math.max(0.02, 1 - xf * xf));
  mb.add(P.torus(0.2, 4, 18), col, [c[0] + xf * ax[0], c[1], c[2]], [ax[2] * k + grow, ax[1] * k + grow, thick / 0.2], [0, HALF, 0]);
}

function fins(mb: MB, x: number, y: number, col: number, size: number, count = 4, phase = 0): void {
  const fin = P.prism('blimpfin', [[-0.3, 0], [0.25, 0], [-0.08, 0.42], [-0.32, 0.45]]);
  for (let i = 0; i < count; i++) {
    mb.push([x, y, 0], [phase + (i / count) * TAU, 0, 0], size);
    mb.add(fin, col, [0, 0.12, 0], [1, 1, 0.07]);
    mb.pop();
  }
}

function damage(mb: MB, c: V3, ax: V3, hull: number, stage: number, seed: number): void {
  if (stage <= 0) return;
  const rnd = prng(seed);
  const sph = P.sphere(7, 5);
  // dents (darker patches)
  for (let i = 0; i < 4 + stage; i++) {
    const s = surf(c, ax, -0.7 + rnd() * 1.4, (rnd() - 0.5) * 2.4, 0.012);
    addOn(mb, sph, shade(hull, 0.6), s.p, s.n, [0.18 + rnd() * 0.08, 0.04, 0.13 + rnd() * 0.06], rnd() * 3);
  }
  if (stage >= 2) {
    // burn marks
    for (let i = 0; i < 4; i++) {
      const s = surf(c, ax, -0.6 + rnd() * 1.2, (rnd() - 0.5) * 2.0, 0.02);
      addOn(mb, sph, 0x1d1a1a, s.p, s.n, [0.22 + rnd() * 0.08, 0.04, 0.17], rnd() * 3);
    }
    // smoke stacks with puffs
    for (let i = 0; i < 2; i++) {
      const s = surf(c, ax, -0.45 + i * 0.6, (i ? 0.5 : -0.4), -0.02);
      const top: V3 = [s.p[0] + s.n[0] * 0.2, s.p[1] + s.n[1] * 0.2, s.p[2] + s.n[2] * 0.2];
      mb.along(P.cyl(6, 0.8, 1), C.darkMetal, s.p, top, 0.06);
      for (let j = 0; j < 3; j++) mb.add(P.sphere(6, 4), j ? 0x6c6c70 : 0x4a4a50, [top[0] - j * 0.08, top[1] + 0.08 + j * 0.1, top[2]], 0.09 + j * 0.03);
    }
  }
  if (stage >= 3) {
    // torn panels peeling away
    for (let i = 0; i < 3; i++) {
      const s = surf(c, ax, -0.5 + i * 0.45, (i - 1) * 0.9, 0.06);
      addOn(mb, P.box(), shade(hull, 0.85), s.p, s.n, [0.26, 0.025, 0.18], 0.4 + i);
    }
    // exposed ribs over a dark hole
    const xf = 0.15, th = 0.35;
    const s = surf(c, ax, xf, th, 0.015);
    addOn(mb, P.sphere(8, 5), 0x120e14, s.p, s.n, [0.36, 0.05, 0.3]);
    for (let i = -1; i <= 1; i++) {
      const x = c[0] + (xf + i * 0.11) * ax[0];
      const kk = Math.sqrt(Math.max(0.05, 1 - (xf + i * 0.11) ** 2));
      const L = 0.9;
      const start = th + HALF - L / 2;
      mb.add(P.torus(0.12, 4, 6, L), C.metal, [x, c[1], c[2]], [ax[2] * kk + 0.06, ax[1] * kk + 0.06, 0.3], [0, HALF, start]);
    }
  }
}

export function buildBlimpModel(
  type: 'hauler' | 'bruiser' | 'colossus' | 'phantom' | 'leviathan' | 'boss', radius: number, damageStage: 0 | 1 | 2 | 3,
): BuiltModel {
  const mb = new MB();
  mb.push([0, 0, 0], undefined, radius);
  const O: V3 = [0, 0, 0];
  let ax: V3 = [1.15, 0.5, 0.5];
  let hull = 0x3d8fd9;
  let seed = 1;
  switch (type) {
    case 'hauler': {
      hull = 0x3d8fd9;
      ax = [1.12, 0.48, 0.48];
      mb.add(P.sphere(16, 10), hull, O, ax);
      mb.add(P.sphere(10, 6), tint(hull, 0.35), [0.88, 0, 0], [0.28, 0.33, 0.33]);
      for (const xf of [-0.5, 0, 0.5]) hullBand(mb, O, ax, xf, shade(hull, 0.65));
      // top stripe
      for (const xf of [-0.25, 0.25]) { const s = surf(O, ax, xf, 0, 0.0); addOn(mb, P.box(), C.white, s.p, s.n, [0.4, 0.06, 0.12]); }
      // cargo gondola with crates
      mb.add(P.box(), shade(hull, 0.55), [0.05, -0.52, 0], [0.8, 0.16, 0.3]);
      for (let i = 0; i < 3; i++) mb.add(P.box(), 0xc08a4a, [-0.22 + i * 0.27, -0.6, 0], [0.2, 0.16, 0.34]);
      fins(mb, -0.95, 0, shade(hull, 0.75), 0.75, 4, Math.PI / 4);
      for (const s of [1, -1]) {
        mb.along(P.cyl(6), C.darkMetal, [-0.95, 0, 0.3 * s], [-1.12, 0, 0.3 * s], 0.04);
        for (let i = 0; i < 2; i++) mb.add(P.box(), C.darkMetal, [-1.13, 0, 0.3 * s], [0.02, 0.3, 0.05], [i * HALF, 0, 0]);
      }
      seed = 11;
      break;
    }
    case 'bruiser': {
      hull = 0xd33a3a;
      ax = [1.05, 0.52, 0.55];
      mb.add(P.sphere(16, 10), hull, O, ax);
      const plate = shade(hull, 0.62);
      for (const xf of [-0.45, 0.0, 0.45]) {
        for (const th of [-1.25, 1.25, 0]) {
          const s = surf(O, ax, xf, th, 0.02);
          addOn(mb, P.box(), th === 0 ? shade(hull, 0.75) : plate, s.p, s.n, [0.36, 0.06, 0.32]);
          addOn(mb, P.sphere(5, 4), C.metal, [s.p[0] + 0.14, s.p[1] + s.n[1] * 0.04, s.p[2] + s.n[2] * 0.04], s.n, [0.03, 0.03, 0.03]);
        }
      }
      for (const xf of [-0.72, 0.72]) hullBand(mb, O, ax, xf, C.darkMetal, 0.03, 0.045);
      mb.along(P.cone(8), C.metal, [0.98, 0, 0], [1.22, 0, 0], 0.22);
      fins(mb, -0.88, 0, plate, 0.8, 4, 0);
      for (const s of [1, -1]) {
        mb.along(P.cyl(10), C.darkMetal, [-0.75, -0.1, 0.55 * s], [-0.25, -0.1, 0.55 * s], 0.12);
        mb.along(P.cone(6), C.fire, [-0.75, -0.1, 0.55 * s], [-0.95, -0.1, 0.55 * s], 0.08);
      }
      seed = 22;
      break;
    }
    case 'colossus': {
      hull = 0x5fae2a;
      ax = [1.12, 0.55, 0.6];
      mb.add(P.sphere(16, 10), hull, O, ax);
      const dark = shade(hull, 0.6);
      for (const s of [1, -1]) mb.add(P.box(), dark, [0, -0.05, 0.55 * s], [1.55, 0.3, 0.14]);
      mb.add(P.box(), dark, [0, 0.52, 0], [1.35, 0.12, 0.2]);
      for (const x of [-0.45, 0.1, 0.6]) {
        const y = 0.55 * Math.sqrt(1 - (x / 1.12) ** 2);
        mb.add(P.cyl(10), C.darkMetal, [x, y + 0.05, 0.22], [0.13, 0.12, 0.13]);
        mb.along(P.cyl(6), C.darkMetal, [x, y + 0.08, 0.22], [x + 0.32, y + 0.1, 0.22], 0.035);
        mb.add(P.cyl(10), C.darkMetal, [x, y + 0.05, -0.22], [0.13, 0.12, 0.13]);
        mb.along(P.cyl(6), C.darkMetal, [x, y + 0.08, -0.22], [x + 0.32, y + 0.1, -0.22], 0.035);
      }
      mb.add(P.box(), dark, [1.0, 0, 0], [0.18, 0.45, 0.5], [0, 0, 0.35]);
      for (const z of [-0.28, 0, 0.28]) {
        mb.along(P.cyl(10), C.darkMetal, [-0.95, 0, z], [-1.2, 0, z], 0.15);
        mb.add(P.cyl(10), C.fire, [-1.21, 0, z], [0.1, 0.02, 0.1], [0, 0, HALF]);
      }
      for (const s of [1, -1]) mb.add(P.box(), dark, [-0.85, 0, 0.7 * s], [0.35, 0.05, 0.4]);
      seed = 33;
      break;
    }
    case 'phantom': {
      hull = 0x3a3f47;
      ax = [1.12, 0.3, 0.62];
      mb.add(P.sphere(8, 4), hull, O, ax);
      const wing = P.prism('phwing', [[0.4, 0], [-0.9, 1.0], [-1.12, 0.92], [-0.92, 0], [-1.12, -0.92], [-0.9, -1.0]]);
      mb.add(wing, shade(hull, 0.8), [0, -0.02, 0], [1, 1, 0.08], [-HALF, 0, 0]);
      mb.add(P.octa(), shade(hull, 0.6), [0.25, 0.26, 0], [0.5, 0.14, 0.2]);
      const glow = 0x45e8ff;
      for (const s of [1, -1]) {
        mb.along(P.box(), glow, [0.38, 0.04, 0.04 * s], [-0.88, 0.04, 0.98 * s], 0.03, 0.03);
        mb.add(P.prism('phfin', [[-0.2, 0], [0.12, 0], [-0.1, 0.38], [-0.24, 0.38]]), shade(hull, 0.7), [-0.75, 0.15, 0.3 * s], [1, 1, 0.05], [-0.45 * s, 0, 0]);
        mb.along(P.cyl(8), C.darkMetal, [-0.75, 0.02, 0.22 * s], [-1.05, 0.02, 0.22 * s], 0.08);
        mb.add(P.cyl(8), glow, [-1.06, 0.02, 0.22 * s], [0.065, 0.02, 0.065], [0, 0, HALF]);
      }
      seed = 44;
      break;
    }
    case 'leviathan': {
      hull = 0x2a2440;
      const lite = 0x4a3a70;
      ax = [1.0, 0.55, 0.6];
      const c: V3 = [0.12, 0, 0];
      mb.add(P.sphere(16, 10), hull, c, ax);
      mb.add(P.sphere(12, 8), lite, [0.12, -0.16, 0], [0.92, 0.42, 0.52]);
      mb.along(P.cyl(12, 0.45, 1), hull, [-0.55, 0.02, 0], [-1.05, 0.06, 0], 0.4, 0.42);
      for (const s of [1, -1]) mb.add(P.sphere(8, 4), shade(hull, 0.85), [-1.12, 0.06, 0.3 * s], [0.2, 0.05, 0.38], [0, 0.5 * s, 0]);
      // armour plates along the back
      for (let i = 0; i < 5; i++) {
        const xf = -0.75 + i * 0.36;
        const sf = surf(c, ax, xf, 0, 0.02);
        addOn(mb, P.box(), 0x3d3460, sf.p, sf.n, [0.34, 0.07, 0.5 - Math.abs(xf) * 0.15]);
        addOn(mb, P.cone(4), 0x8a6ad8, [sf.p[0], sf.p[1] + 0.08, sf.p[2]], sf.n, [0.06, 0.2, 0.06]);
      }
      for (const s of [1, -1]) {
        mb.add(P.sphere(8, 4), lite, [0.35, -0.2, 0.62 * s], [0.32, 0.05, 0.22], [0.45 * s, 0.4 * s, 0]);
        const e = surf(c, ax, 0.72, 0.85 * s, 0.0);
        mb.add(P.sphere(8, 6), 0xff4fd8, e.p, 0.07);
        mb.add(P.sphere(6, 4), 0xffe0ff, [e.p[0] + 0.03, e.p[1] + 0.02, e.p[2]], 0.03);
        for (let i = 0; i < 3; i++) {
          const g = surf(c, ax, -0.2 + i * 0.25, 1.35 * s, 0.03);
          addOn(mb, P.octa(), 0xb06aff, g.p, g.n, [0.05, 0.08, 0.05]);
        }
      }
      mb.add(P.box(), 0x15111f, [1.0, -0.12, 0], [0.18, 0.04, 0.5]);
      for (const xf of [-0.35, 0.35]) hullBand(mb, c, ax, xf, 0x3d3460, 0.025, 0.04);
      damage(mb, c, ax, hull, damageStage, 55);
      seed = -1;
      break;
    }
    case 'boss': {
      // Puffington, the Patchwork King: a round, much-mended royal balloon with a face, crown, moustache,
      // a gondola throne below and twin pedal propellers. Faces +X (direction of travel).
      hull = 0xd8a24a;
      ax = [0.92, 0.82, 0.86];
      const c: V3 = [0, 0.1, 0];
      mb.add(P.sphere(20, 14), hull, c, ax);
      // patchwork: coloured patches with stitch dots all over the envelope
      const rnd = prng(77);
      const patchCols = [0xe0503c, 0x3d8fd9, 0x5fae2a, 0x9b59d0, 0xf6d11d, 0xff8fc8, 0x2ab8a8, 0xf2efe6];
      for (let i = 0; i < 22; i++) {
        const xf = -0.85 + rnd() * 1.5, th = (rnd() - 0.5) * 5.6;
        if (xf > 0.55 && Math.abs(th) < 0.9) continue; // keep the face clear
        const sp = surf(c, ax, xf, th, 0.01);
        const w = 0.16 + rnd() * 0.14, h = 0.12 + rnd() * 0.12, spin = rnd() * 3;
        addOn(mb, P.box(), patchCols[i % patchCols.length], sp.p, sp.n, [w, 0.025, h], spin);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * TAU + spin;
          addOn(mb, P.box(), 0x3a2a1a, [sp.p[0] + Math.cos(a) * w * 0.45, sp.p[1] + sp.n[1] * 0.02, sp.p[2] + Math.sin(a) * h * 0.45], sp.n, [0.05, 0.03, 0.012], a);
        }
      }
      // face on the upper front (+X, tilted up so the top-down camera sees it): big eyes, brows, monocle, nose, moustache
      for (const z of [1, -1]) {
        const e = surf(c, ax, 0.58, 0.36 * z, 0.0);
        addOn(mb, P.sphere(12, 8), 0xffffff, e.p, e.n, [0.15, 0.06, 0.13]);
        addOn(mb, P.sphere(10, 6), 0x1b1420, [e.p[0] + 0.05 + e.n[0] * 0.02, e.p[1] + e.n[1] * 0.03, e.p[2] + e.n[2] * 0.02], e.n, [0.07, 0.04, 0.065]);
        addOn(mb, P.sphere(6, 4), 0xffffff, [e.p[0] + 0.07 + e.n[0] * 0.04, e.p[1] + e.n[1] * 0.05, e.p[2] - 0.02 * z + e.n[2] * 0.04], e.n, [0.022, 0.02, 0.022]);
        const br = surf(c, ax, 0.42, 0.4 * z, 0.03);
        addOn(mb, P.box(), 0x5a3a1a, br.p, br.n, [0.07, 0.04, 0.2], 0.5 * z);
      }
      { const e = surf(c, ax, 0.6, 0.36, 0.05); addOn(mb, P.torus(0.12, 4, 16), C.gold, e.p, e.n, [0.18, 0.18, 0.3]); }
      { const n = surf(c, ax, 0.8, 0, 0.02); addOn(mb, P.sphere(10, 8), 0xe87a5a, n.p, n.n, [0.12, 0.1, 0.11]); }
      for (const z of [1, -1]) {
        for (let k = 0; k < 5; k++) {
          const m = surf(c, ax, 0.88 - k * 0.025, (0.12 + k * 0.11) * z, 0.02 + k * 0.012);
          addOn(mb, P.sphere(8, 6), 0x5a3a1a, m.p, m.n, [0.08 - k * 0.008, 0.05, 0.08 - k * 0.006]);
        }
      }
      // crown on top with gems
      const top: V3 = [c[0] + 0.05, c[1] + ax[1] - 0.04, c[2]];
      mb.add(P.cyl(16, 1, 1, true), C.gold, [top[0], top[1] + 0.12, top[2]], [0.34, 0.24, 0.34]);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU;
        mb.add(P.cone(6), C.gold, [top[0] + Math.cos(a) * 0.32, top[1] + 0.34, top[2] + Math.sin(a) * 0.32], [0.07, 0.16, 0.07]);
        mb.add(P.octa(), patchCols[k % 5], [top[0] + Math.cos(a) * 0.35, top[1] + 0.14, top[2] + Math.sin(a) * 0.35], 0.045);
      }
      mb.add(P.sphere(10, 8), 0xe0503c, [top[0], top[1] + 0.3, top[2]], 0.12);
      // ropes down to a gondola throne
      const gy = c[1] - ax[1] - 0.32;
      for (const [x, z] of [[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3]] as const) mb.along(P.cyl(4), 0x8a6a4a, [x * 1.4, c[1] - ax[1] * 0.75, z * 1.4], [x, gy + 0.1, z], 0.012);
      mb.add(P.box(), 0x7a4a2a, [0, gy, 0], [0.75, 0.16, 0.6]);
      mb.add(P.box(), 0x9a6a42, [0, gy + 0.1, 0], [0.8, 0.04, 0.66]);
      mb.add(P.box(), 0xb0283a, [-0.15, gy + 0.2, 0], [0.26, 0.26, 0.34]);   // velvet throne
      mb.add(P.box(), C.gold, [-0.28, gy + 0.38, 0], [0.05, 0.3, 0.36]);
      // pedal propellers on both sides
      for (const z of [1, -1]) {
        mb.along(P.cyl(8), C.darkMetal, [-0.2, c[1] - 0.15, ax[2] * 0.85 * z], [-0.2, c[1] - 0.15, (ax[2] + 0.28) * z], 0.04);
        mb.add(P.cyl(10), 0x8a6a4a, [-0.2, c[1] - 0.15, (ax[2] + 0.3) * z], [0.08, 0.04, 0.08], [HALF, 0, 0]);
        for (let k = 0; k < 3; k++) mb.add(P.box(), 0xf2efe6, [-0.2, c[1] - 0.15, (ax[2] + 0.31) * z], [0.05, 0.42, 0.02], [0, 0, (k / 3) * Math.PI]);
      }
      // royal pennant at the back
      mb.along(P.cyl(4), C.darkMetal, [-ax[0] + 0.05, c[1] + 0.1, 0], [-ax[0] - 0.35, c[1] + 0.25, 0], 0.015);
      mb.add(P.prism('bosspennant', [[0, 0], [-0.45, 0.08], [0, 0.18]]), 0x9b59d0, [-ax[0] - 0.33, c[1] + 0.1, 0], [1, 1, 0.03]);
      damage(mb, c, ax, hull, damageStage, 91);
      seed = -1;
      break;
    }
  }
  if (seed > 0) damage(mb, O, ax, hull, damageStage, seed);
  const geometry = mb.geometry();
  const bb = geometry.boundingBox!;
  return { geometry, height: bb.max.y, muzzle: [bb.max.x, 0, 0] };
}
