// Defender base designs, upgrade part attachment, tier flair, vehicles and heroes (owner: models agent).
import * as THREE from 'three';
import { MB, P, C, V3, SHAPES, PATH_COLORS, shade, tint, mix, hashStr, prng } from './core';
import { buildOtter, Rig, OtterOpts } from './otter';
import { ACC, WEAPONS, resolveColor } from './accessories';
import { HERO_MODELS } from './heroModels';

export interface BuiltModel { geometry: THREE.BufferGeometry; height: number; muzzle: [number, number, number] }

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;

export interface Ctx {
  mb: MB;
  fur: number;
  outfit: number;
  accent: number;
  trim: number;
  /** Weapon scale (grows with tier). */
  ws: number;
  tiers: [number, number, number];
  tmax: number;
  dom: number;
  hatY: number;
  hatN: number;
}

/** What a base design returns. */
interface Layout {
  rig: Rig;
  /** Frame of the main hand weapon (for scope parts). */
  weapon?: THREE.Matrix4;
  /** Structure mount points (absolute frames, Y up). */
  mounts: THREE.Matrix4[];
  /** Left hand can hold an extra weapon part. */
  freeL: boolean;
  /** Hand frames that should get gauntlets. */
  hands?: THREE.Matrix4[];
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function otterAt(k: Ctx, p: V3, ry: number, s: number, o: Partial<OtterOpts> = {}): Rig {
  k.mb.push(p, [0, ry, 0], s);
  const rig = buildOtter(k.mb, { fur: k.fur, outfit: k.outfit, trim: k.trim, ...o });
  k.mb.pop();
  return rig;
}

/** Put a hat on the rig's head, stacking on any previous hats. */
function hat(k: Ctx, rig: Rig, draw: (mb: MB) => number | void): void {
  const s = Math.pow(0.85, k.hatN);
  k.mb.pushAbs(rig.head).push([-0.03 * k.hatN, k.hatY, 0], [0, 0, k.hatN > 0 ? 0.12 : 0], s);
  const h = draw(k.mb);
  k.mb.pop().pop();
  k.hatY += (typeof h === 'number' ? h : 0.15) * s * 0.9 + (k.hatN === 0 ? 0 : 0.02);
  k.hatN++;
}

function at(k: Ctx, frame: THREE.Matrix4, fn: () => void, p: V3 = [0, 0, 0], r?: V3, s: number | V3 = 1): void {
  k.mb.pushAbs(frame).push(p, r, s);
  fn();
  k.mb.pop().pop();
}

/** Hold a weapon in a hand; returns the weapon frame, marks 'muzzle'. */
function hold(k: Ctx, hand: THREE.Matrix4, id: string, color: number, scale = 1, r?: V3, mark = true): THREE.Matrix4 {
  k.mb.pushAbs(hand).push([0, 0, 0], r, scale * k.ws);
  const f = k.mb.frame();
  delete k.mb.marks.wtip;
  WEAPONS[id](k.mb, color);
  if (mark && k.mb.marks.wtip) k.mb.marks.muzzle = k.mb.marks.wtip;
  k.mb.pop().pop();
  return f;
}

function rootF(k: Ctx, p: V3, r?: V3, s: number | V3 = 1): THREE.Matrix4 {
  return k.mb.frame(p, r, s);
}

function sandbags(k: Ctx, R: number, a0: number, a1: number, n: number, rows = 1): void {
  for (let row = 0; row < rows; row++) {
    const cnt = n - row;
    for (let i = 0; i < cnt; i++) {
      const t = cnt === 1 ? 0.5 : i / (cnt - 1);
      const a = a0 + (a1 - a0) * t;
      k.mb.add(P.sphere(7, 5), row % 2 ? 0xbfa772 : C.sand, [Math.cos(a) * R, 0.1 + row * 0.16, Math.sin(a) * R], [0.17, 0.1, 0.24], [0, -a, 0]);
    }
  }
}

function defaultMounts(k: Ctx, rig: Rig): THREE.Matrix4[] {
  return [
    rig.back.clone().multiply(new THREE.Matrix4().makeTranslation(-0.12, 0.3, 0)),
    rootF(k, [-0.25, 0, -0.82]),
    rootF(k, [-0.8, 0, 0.55]),
    rootF(k, [0.55, 0, 0.8]),
  ];
}

// ---------------------------------------------------------------------------
// The 21 defender designs (r units: body radius = 1)
// ---------------------------------------------------------------------------
type Design = (k: Ctx) => Layout;

// --- sea helpers (Pearl Diver / Tide Caller) ---
const PEARL_C = 0xf6f0fb;

/** Foam ring + a few foam blobs at the waterline around a water defender. */
function seaFoam(k: Ctx, R: number, seed: number): void {
  const mb = k.mb;
  mb.add(P.torus(0.2, 3, 14), C.white, [0, 0.03, 0], [R, R, 0.3], [HALF, 0, 0]);
  const rnd = prng(seed);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + rnd() * 0.5;
    const r = R + (rnd() - 0.4) * 0.12;
    mb.add(P.icosa(), i % 2 ? C.white : tint(C.skyBlue, 0.6), [Math.cos(a) * r, 0.04, Math.sin(a) * r], [0.12 + rnd() * 0.08, 0.04, 0.09]);
  }
}

/** A little crab companion (faces +X). */
function crab(k: Ctx, p: V3, ry: number, s: number, col: number): void {
  const mb = k.mb;
  mb.push(p, [0, ry, 0], s);
  mb.add(P.sphere(8, 5), col, [0, 0.1, 0], [0.2, 0.09, 0.24]);
  for (const z of [1, -1]) {
    mb.along(P.cyl(3), col, [0.12, 0.14, 0.07 * z], [0.15, 0.26, 0.07 * z], 0.018);
    mb.add(P.icosa(), C.white, [0.15, 0.27, 0.07 * z], 0.035);
    mb.add(P.octa(), C.pupil, [0.18, 0.27, 0.07 * z], 0.02);
    // claw
    mb.along(P.cyl(3), col, [0.12, 0.08, 0.17 * z], [0.28, 0.1, 0.24 * z], 0.03);
    mb.add(P.icosa(), shade(col, 0.9), [0.32, 0.11, 0.25 * z], [0.08, 0.05, 0.06]);
    mb.add(P.cone(4), shade(col, 0.8), [0.4, 0.11, 0.25 * z], [0.03, 0.08, 0.03], [0, 0, -HALF]);
    // legs
    for (let i = 0; i < 2; i++) mb.along(P.cyl(3), shade(col, 0.85), [-0.04 + i * 0.1, 0.08, 0.2 * z], [-0.08 + i * 0.1, 0.0, 0.32 * z], 0.018);
  }
  mb.pop();
}

/** A pile of pearls (count grows with n) centred at p. */
function pearlPile(k: Ctx, p: V3, n: number, seed: number, special = -1): void {
  const rnd = prng(seed);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, r = rnd() * 0.13 * Math.min(1, 0.4 + i * 0.08);
    const y = p[1] + Math.floor(i / 5) * 0.06 + rnd() * 0.02;
    const col = special >= 0 && i % 4 === 3 ? special : i % 5 === 2 ? 0xffd6e6 : PEARL_C;
    k.mb.add(P.icosa(), col, [p[0] + Math.cos(a) * r, y, p[2] + Math.sin(a) * r], 0.055);
  }
}

const DESIGNS: Record<string, Design> = {
  pinFlinger(k) {
    const rig = otterAt(k, [0, 0, 0], 0, 1, { armR: 'reach' });
    hat(k, rig, (mb) => ACC.hat_cap.draw(mb, k.accent, 0));
    // dart pouch on the left hip
    at(k, rig.belt, () => {
      const mb = k.mb;
      mb.add(P.torus(0.2, 4, 14), shade(C.wood, 0.8), [0, 0, 0], [0.48, 0.48, 0.25], [HALF, 0, 0]);
      mb.add(P.box(), C.darkWood, [-0.05, -0.02, -0.5], [0.24, 0.26, 0.14]);
      for (let i = 0; i < 3; i++) {
        mb.along(P.cyl(4), C.wood, [-0.12 + i * 0.07, 0.08, -0.5], [-0.12 + i * 0.07, 0.25, -0.52], 0.02);
        mb.add(P.box(), k.trim, [-0.12 + i * 0.07, 0.26, -0.52], [0.05, 0.07, 0.01]);
      }
    });
    const w = hold(k, rig.handR, 'weapon_dart', k.trim, 1.15, [0, 0, 0.25]);
    return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: true };
  },

  spikeWheel(k) {
    const mb = k.mb;
    mb.add(P.cyl(12), k.outfit, [0, 0.22, 0], [0.92, 0.3, 0.92]);
    mb.add(P.torus(0.2, 4, 20), C.darkMetal, [0, 0.37, 0], [0.92, 0.92, 0.3], [HALF, 0, 0]);
    mb.add(P.torus(0.2, 4, 20), C.darkMetal, [0, 0.08, 0], [0.92, 0.92, 0.3], [HALF, 0, 0]);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      mb.along(P.cone(5), C.steel, [Math.cos(a) * 0.88, 0.22, Math.sin(a) * 0.88], [Math.cos(a) * 1.32, 0.22, Math.sin(a) * 1.32], 0.09);
    }
    mb.add(P.hemi(10, 3), k.accent, [0, 0.37, 0], [0.55, 0.16, 0.55]);
    // seat + handlebars + exhaust
    mb.add(P.cyl(8), C.black, [-0.12, 0.56, 0], [0.24, 0.08, 0.24]);
    mb.along(P.cyl(5), C.darkMetal, [0.3, 0.5, 0], [0.42, 0.92, 0], 0.035);
    mb.along(P.cyl(5), C.darkMetal, [0.42, 0.92, -0.32], [0.42, 0.92, 0.32], 0.03);
    for (const s of [1, -1]) mb.along(P.cyl(5), C.black, [0.42, 0.92, 0.22 * s], [0.42, 0.92, 0.34 * s], 0.045);
    mb.along(P.cyl(6), C.metal, [-0.55, 0.4, 0.3], [-0.75, 0.75, 0.38], 0.06);
    mb.add(P.torus(0.3, 4, 8), C.darkMetal, [-0.75, 0.76, 0.38], [0.065, 0.065, 0.065], [HALF, 0, 0]);
    const rig = otterAt(k, [-0.12, 0.42, 0], 0, 0.62, { armR: 'reach', armL: 'reach', noTail: false });
    hat(k, rig, (m) => ACC.hat_helmet.draw(m, k.trim, 0));
    mb.mark('muzzle', [0, 0.45, 0]);
    const mounts = [rootF(k, [0.55, 0.37, -0.5]), rootF(k, [-0.55, 0.37, 0.45]), rootF(k, [0.5, 0.37, 0.5]), rootF(k, [-0.5, 0.37, -0.5])];
    return { rig, mounts, freeL: false };
  },

  glaiveRanger(k) {
    const rig = otterAt(k, [0, 0, 0], 0, 1, { armR: 'forward' });
    at(k, rig.shoulders, () => ACC.cape.draw(k.mb, shade(k.outfit, 0.8), 0));
    hat(k, rig, (mb) => ACC.hat_hood.draw(mb, k.outfit, 0));
    // spare glaive on the back
    at(k, rig.back, () => k.mb.add(SHAPES.crescent(), C.steel, [0, 0, 0], [0.38, 0.38, 0.04], [0, HALF, 0.4]), [-0.12, 0.05, 0]);
    const w = hold(k, rig.handR, 'weapon_glaive', tint(C.steel, 0.2), 1.25);
    return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: true };
  },

  powderKeg(k) {
    const mb = k.mb;
    // carriage + wheels
    mb.add(P.box(), C.wood, [0.25, 0.2, 0], [0.75, 0.16, 0.5]);
    for (const x of [0.05, 0.55]) for (const s of [1, -1]) {
      mb.along(P.cyl(10), C.darkWood, [x, 0.22, 0.27 * s], [x, 0.22, 0.37 * s], 0.22);
      mb.along(P.cyl(6), C.darkMetal, [x, 0.22, 0.37 * s], [x, 0.22, 0.41 * s], 0.07);
    }
    // keg-barrel cannon (tilted up a little)
    mb.push([0.3, 0.52, 0], [0, 0, 0.12], k.ws);
    mb.add(P.sphere(10, 7), k.outfit, [0, 0, 0], [0.5, 0.3, 0.3]);
    for (const x of [-0.3, 0, 0.3]) mb.add(P.torus(0.2, 4, 12), C.darkMetal, [x, 0, 0], [0.3 - Math.abs(x) * 0.25, 0.3 - Math.abs(x) * 0.25, 0.25], [0, HALF, 0]);
    mb.along(P.cyl(10, 1, 0.85), C.darkMetal, [0.42, 0, 0], [0.66, 0, 0], 0.22);
    mb.along(P.cyl(10), C.black, [0.64, 0, 0], [0.67, 0, 0], 0.16);
    mb.along(P.cone(5), C.rope, [-0.5, 0.05, 0], [-0.62, 0.18, 0], 0.035);
    mb.add(P.octa(), C.flame, [-0.63, 0.2, 0], 0.06);
    mb.mark('muzzle', [0.68, 0, 0]);
    mb.pop();
    // bomb pile
    for (const [x, y, z] of [[-0.55, 0.12, 0.62], [-0.32, 0.12, 0.7], [-0.44, 0.3, 0.66]] as V3[]) {
      mb.add(P.sphere(8, 6), C.black, [x, y, z], 0.13);
      mb.add(P.cyl(5), C.rope, [x, y + 0.14, z], [0.025, 0.06, 0.025]);
    }
    const rig = otterAt(k, [-0.55, 0, -0.32], 0.25, 0.8, { armR: 'forward' });
    hat(k, rig, (m) => ACC.hat_bandana.draw(m, k.trim, 0));
    // lit match
    at(k, rig.handR, () => {
      mb.along(P.cyl(4), C.wood, [0, -0.05, 0], [0.12, 0.25, 0], 0.025);
      mb.add(P.cone(5), C.fire, [0.13, 0.32, 0], [0.05, 0.12, 0.05]);
    });
    const mounts = [rootF(k, [0.0, 0.28, 0.3]), rootF(k, [0.65, 0.28, -0.3]), rootF(k, [-0.75, 0, 0.1]), rootF(k, [0.3, 0, 0.75])];
    return { rig, mounts, freeL: true };
  },

  frostTotem(k) {
    const mb = k.mb;
    const tx = 0.3, tz = 0.25;
    mb.add(P.cyl(6), C.iceDeep, [tx, 0.12, tz], [0.36, 0.24, 0.36]);
    mb.add(P.cyl(6, 0.85, 1), tint(C.ice, 0.2), [tx, 0.5, tz], [0.3, 0.55, 0.3]);
    // carved face
    for (const s of [1, -1]) mb.add(P.box(), C.iceDeep, [tx + 0.25, 0.6, tz + 0.1 * s], [0.06, 0.08, 0.08]);
    mb.add(P.box(), C.iceDeep, [tx + 0.24, 0.42, tz], [0.06, 0.05, 0.2]);
    for (const s of [1, -1]) mb.add(P.octa(), C.ice, [tx, 0.78, tz + 0.32 * s], [0.08, 0.16, 0.18], [0.5 * s, 0, 0]);
    mb.add(P.cyl(6), C.white, [tx, 0.82, tz], [0.3, 0.1, 0.3]);
    mb.push([tx, 1.2, tz], undefined, k.ws);
    mb.add(P.octa(), C.ice, [0, 0, 0], [0.24, 0.4, 0.24]);
    mb.add(P.octa(), C.white, [0, 0, 0], [0.12, 0.48, 0.12], [0, 0.785, 0]);
    mb.mark('muzzle', [0, 0.1, 0]);
    mb.pop();
    // frosty ground patch
    mb.add(P.cyl(10), tint(C.ice, 0.55), [tx, -0.02, tz], [0.6, 0.08, 0.6]);
    const rig = otterAt(k, [-0.32, 0, -0.38], 0.35, 0.85, { armR: 'up', fur: k.fur });
    at(k, rig.shoulders, () => ACC.scarf.draw(mb, C.white, 0));
    hat(k, rig, (m) => {
      ACC.hat_bandana.draw(m, k.trim, 0);
      for (const s of [1, -1]) m.add(SHAPES.leaf(), s > 0 ? C.white : C.skyBlue, [-0.32, 0.12, 0.14 * s], [0.4, 0.4, 0.03], [s * 0.3, 0, 1.7]);
      return 0.1;
    });
    const mounts = [rootF(k, [tx, 0.87, tz]), rootF(k, [-0.75, 0, 0.45]), rootF(k, [0.6, 0, -0.6])];
    return { rig, mounts, freeL: true };
  },

  gooSprayer(k) {
    const mb = k.mb;
    const rig = otterAt(k, [0, 0, 0], 0, 1, { armR: 'forward', armL: 'forward' });
    hat(k, rig, (m) => ACC.hat_beanie.draw(m, k.trim, 0));
    at(k, rig.face, () => ACC.goggles.draw(mb, 0x3a3a40, 0));
    // goo tank
    let hoseStart: V3 = [0, 0, 0];
    at(k, rig.back, () => {
      mb.add(P.cyl(10), tint(C.goo, 0.1), [-0.26, 0.05, 0], [0.27, 0.72, 0.27]);
      for (const y of [-0.31, 0.41]) mb.add(P.cyl(10), C.metal, [-0.26, y, 0], [0.29, 0.06, 0.29]);
      mb.add(P.torus(0.2, 4, 12), C.darkMetal, [-0.26, 0.05, 0], [0.29, 0.29, 0.25], [HALF, 0, 0]);
      mb.add(P.sphere(6, 4), C.white, [-0.1, 0.25, 0.22], 0.07);
      hoseStart = mb.point([-0.26, -0.33, 0.2]);
    });
    // hose to the nozzle
    const w = hold(k, rig.handR, 'weapon_cannon', C.goo, 0.75, [0, -0.15, 0], false);
    k.mb.pushAbs(rig.handR).push([0, 0, 0], [0, -0.15, 0], 0.75 * k.ws);
    k.mb.mark('muzzle', [0.6, 0.12, 0]);
    k.mb.add(P.sphere(6, 4), C.goo, [0.62, 0.12, 0], 0.09);
    const hoseEnd = k.mb.point([-0.3, 0.12, 0]);
    k.mb.pop().pop();
    // hose drawn in root space (points are absolute)
    const a = hoseStart, b = hoseEnd;
    const m: V3 = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.02 * Math.abs(a[1]), (a[2] + b[2]) / 2 + 0.05 * Math.abs(a[1])];
    const pre = k.mb.top.clone().invert();
    const loc = (p: V3): V3 => { const v = new THREE.Vector3(...p).applyMatrix4(pre); return [v.x, v.y, v.z]; };
    const r = 0.045;
    k.mb.along(P.cyl(5), 0x2f5a2a, loc(a), loc(m), r);
    k.mb.along(P.cyl(5), 0x2f5a2a, loc(m), loc(b), r);
    k.mb.add(P.sphere(5, 4), 0x2f5a2a, loc(m), r);
    return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: false };
  },

  sharpshooter(k) {
    const mb = k.mb;
    sandbags(k, 0.85, -0.8, 0.8, 5, 2);
    const rig = otterAt(k, [-0.15, 0, 0], 0, 1, { armR: 'forward', armL: 'reach' });
    hat(k, rig, (m) => {
      m.add(P.hemi(10, 4), k.outfit, [0, -0.13, 0], [0.4, 0.26, 0.4]);
      m.add(P.cyl(12), shade(k.outfit, 0.8), [0, -0.12, 0], [0.62, 0.035, 0.62]);
      const rnd = prng(11);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU;
        const R = 0.2 + rnd() * 0.35;
        m.add(P.sphere(5, 4), i % 2 ? C.leaf : C.darkLeaf, [Math.cos(a) * R, 0.0 + rnd() * 0.12, Math.sin(a) * R], [0.12, 0.08, 0.12]);
      }
      for (let i = 0; i < 4; i++) m.add(SHAPES.leaf(), C.leaf, [Math.cos(i * 1.6) * 0.3, 0.15, Math.sin(i * 1.6) * 0.3], [0.3, 0.3, 0.02], [1.1, i * 1.6, 0.5]);
      return 0.15;
    });
    const w = hold(k, rig.handR, 'weapon_rifle', k.trim, 1.15, [0, 0, 0]);
    return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: false };
  },

  deepDiver(k) {
    const mb = k.mb;
    mb.add(P.sphere(14, 8), k.outfit, [0, 0.05, 0], [1.25, 0.38, 0.5]);
    mb.add(P.torus(0.15, 4, 16), k.trim, [0.0, 0.05, 0], [0.505, 0.505, 0.3], [0, HALF, 0]);
    mb.add(P.sphere(10, 6), shade(k.outfit, 0.75), [1.0, 0.07, 0], [0.32, 0.24, 0.3]);
    // tower
    mb.add(P.cyl(10), k.outfit, [-0.1, 0.5, 0], [0.32, 0.5, 0.24]);
    mb.add(P.torus(0.25, 4, 12), C.darkMetal, [-0.1, 0.75, 0], [0.3, 0.22, 0.3], [HALF, 0, 0]);
    for (const s of [1, -1]) mb.add(P.box(), shade(k.outfit, 0.7), [-0.05, 0.55, 0.32 * s], [0.25, 0.04, 0.2]);
    // portholes
    for (const x of [0.5, 0.2, -0.5]) for (const s of [1, -1]) mb.add(P.sphere(6, 4), C.flame, [x, 0.12, (0.47 - Math.abs(x) * 0.12) * s], 0.06);
    // tail: fins + propeller
    mb.add(P.box(), shade(k.outfit, 0.7), [-1.08, 0.05, 0], [0.3, 0.55, 0.04]);
    mb.add(P.box(), shade(k.outfit, 0.7), [-1.08, 0.05, 0], [0.3, 0.04, 0.6]);
    mb.add(P.sphere(6, 4), C.darkMetal, [-1.28, 0.05, 0], [0.06, 0.06, 0.06]);
    for (let i = 0; i < 3; i++) mb.add(P.box(), C.gold, [-1.3, 0.05, 0], [0.03, 0.34, 0.08], [i * 2.094, 0, 0]);
    mb.mark('muzzle', [1.28, 0.05, 0]);
    // otter in the hatch
    const rig = otterAt(k, [-0.12, 0.36, 0], 0, 0.55, { armR: 'wide', armL: 'wide', noLegs: true, noTail: true, outfit: k.outfit });
    hat(k, rig, (m) => ACC.hat_beanie.draw(m, k.trim, 0));
    const mounts = [rootF(k, [0.5, 0.38, 0]), rootF(k, [-0.6, 0.32, 0]), rootF(k, [-0.12, 0.78, 0.18]), rootF(k, [0.15, 0.4, 0.3])];
    return { rig, mounts, freeL: false };
  },

  corsair(k) {
    const mb = k.mb;
    const hull: [number, number][] = [[1.3, 0], [0.75, 0.44], [-0.85, 0.48], [-1.05, 0.34], [-1.05, -0.34], [-0.85, -0.48], [0.75, -0.44]];
    const H = P.prism('hull', hull);
    mb.add(H, C.darkWood, [0, 0.08, 0], [1, 1, 0.44], [-HALF, 0, 0]);
    mb.add(H, k.trim, [0, 0.34, 0], [1.03, 1.03, 0.1], [-HALF, 0, 0]);
    mb.add(H, C.wood, [0, 0.38, 0], [0.92, 0.92, 0.1], [-HALF, 0, 0]);
    // cannons
    for (const s of [1, -1]) {
      mb.along(P.cyl(8), C.black, [0.15, 0.5, 0.3 * s], [0.15, 0.5, 0.58 * s], 0.07);
      mb.add(P.box(), C.darkWood, [0.15, 0.46, 0.3 * s], [0.16, 0.08, 0.14]);
    }
    mb.push([0.85, 0.5, 0], undefined, k.ws);
    mb.along(P.cyl(8), C.black, [-0.15, 0, 0], [0.32, 0.02, 0], 0.08);
    mb.add(P.box(), C.darkWood, [-0.08, -0.05, 0], [0.2, 0.08, 0.16]);
    mb.mark('muzzle', [0.32, 0.02, 0]);
    mb.pop();
    // mast + sail
    at(k, rootF(k, [0.15, 0.43, 0]), () => ACC.sail.draw(mb, tint(k.outfit, 0.75), 0));
    // stern flag
    mb.along(P.cyl(4), C.darkWood, [-0.98, 0.43, 0], [-0.98, 1.1, 0], 0.025);
    mb.add(P.box(), C.black, [-1.15, 1.0, 0], [0.32, 0.2, 0.02], [0, 0.3, 0]);
    mb.add(P.sphere(6, 4), C.white, [-1.13, 1.0, 0.04], [0.05, 0.05, 0.03]);
    const rig = otterAt(k, [-0.58, 0.43, 0], 0, 0.6, { armR: 'forward' });
    hat(k, rig, (m) => ACC.hat_tricorn.draw(m, 0x2a2530, 0));
    hold(k, rig.handR, 'weapon_katana', k.trim, 0.6, [0, 0, 0.3], false);
    const mounts = [rootF(k, [0.6, 0.43, 0.22]), rootF(k, [-0.25, 0.43, -0.28]), rootF(k, [-0.25, 0.43, 0.28]), rootF(k, [0.6, 0.43, -0.22])];
    return { rig, mounts, freeL: true };
  },

  skyhawk(k) {
    const mb = k.mb;
    mb.add(P.box(), 0x4a4d52, [0, 0.03, 0], [2.1, 0.1, 0.72]);
    for (let i = 0; i < 4; i++) mb.add(P.box(), C.white, [-0.75 + i * 0.5, 0.09, 0], [0.25, 0.03, 0.06]);
    for (const s of [1, -1]) mb.add(P.box(), k.trim, [0, 0.09, 0.3 * s], [1.95, 0.03, 0.04]);
    // windsock
    mb.along(P.cyl(5), C.metal, [-0.8, 0, 0.62], [-0.8, 0.95, 0.62], 0.025);
    mb.along(P.cyl(8, 0.7, 1, true), C.fire, [-0.8, 0.9, 0.62], [-0.55, 0.86, 0.72], 0.11);
    mb.along(P.cyl(8, 0.55, 0.77, true), C.white, [-0.55, 0.86, 0.72], [-0.38, 0.83, 0.79], 0.1);
    // control hut
    mb.add(P.box(), k.outfit, [0.55, 0.2, -0.65], [0.42, 0.4, 0.34]);
    mb.add(P.cyl(4), k.trim, [0.55, 0.47, -0.65], [0.36, 0.16, 0.3], [0, 0.785, 0]);
    mb.add(P.box(), C.glass, [0.77, 0.25, -0.65], [0.02, 0.12, 0.22]);
    // crew otter with signal paddles
    const rig = otterAt(k, [0.35, 0, 0.66], -0.5, 0.52, { armR: 'up', armL: 'up' });
    at(k, rig.face, () => ACC.headset.draw(mb, 0x333840, 0));
    for (const h of [rig.handR, rig.handL]) at(k, h, () => { mb.along(P.cyl(4), C.fire, [0, 0, 0], [0.05, 0.4, 0], 0.05); });
    mb.mark('muzzle', [0, 0.5, 0]);
    const mounts = [rootF(k, [0.55, 0.55, -0.65]), rootF(k, [-0.65, 0.08, -0.5]), rootF(k, [0.95, 0.08, 0.45]), rootF(k, [-0.3, 0.08, 0.6])];
    return { rig, mounts, freeL: false };
  },

  rotorPilot(k) {
    const mb = k.mb;
    mb.add(P.cyl(8), 0x55595f, [0, 0.04, 0], [1.08, 0.12, 1.08], [0, Math.PI / 8, 0]);
    mb.add(P.torus(0.12, 4, 20), C.white, [0, 0.11, 0], [0.7, 0.7, 0.3], [HALF, 0, 0]);
    const plus: [number, number][] = [[0.08, 0.32], [0.08, 0.08], [0.32, 0.08], [0.32, -0.08], [0.08, -0.08], [0.08, -0.32], [-0.08, -0.32], [-0.08, -0.08], [-0.32, -0.08], [-0.32, 0.08], [-0.08, 0.08], [-0.08, 0.32]];
    mb.add(P.prism('plus', plus), k.trim, [0, 0.11, 0], [1, 1, 0.04], [-HALF, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      mb.add(P.sphere(6, 4), C.flame, [Math.cos(a) * 0.92, 0.13, Math.sin(a) * 0.92], 0.06);
    }
    // fuel drums
    for (const [x, z] of [[-0.8, 0.85], [-0.55, 0.98]]) {
      mb.add(P.cyl(8), C.red, [x, 0.2, z], [0.14, 0.4, 0.14]);
      mb.add(P.torus(0.2, 4, 8), C.darkMetal, [x, 0.2, z], [0.145, 0.145, 0.2], [HALF, 0, 0]);
    }
    const rig = otterAt(k, [0.62, 0.1, 0.62], -0.8, 0.5, { armR: 'wide', armL: 'up' });
    hat(k, rig, (m) => ACC.hat_cap.draw(m, k.outfit, 0));
    at(k, rig.face, () => ACC.headset.draw(mb, 0x333840, 0));
    mb.mark('muzzle', [0, 0.5, 0]);
    const mounts = [rootF(k, [-0.8, 0.0, -0.75]), rootF(k, [0.85, 0, -0.75]), rootF(k, [-0.95, 0, 0.2]), rootF(k, [0.2, 0.0, 1.05])];
    return { rig, mounts, freeL: false };
  },

  siegeMortar(k) {
    const mb = k.mb;
    sandbags(k, 0.95, Math.PI * 0.35, Math.PI * 1.65, 7, 1);
    mb.add(P.cyl(8), C.darkMetal, [0.2, 0.05, 0], [0.42, 0.1, 0.42]);
    mb.push([0.2, 0.1, 0], [0, 0, -0.5], k.ws);
    mb.along(P.cyl(10, 0.9, 1), shade(k.outfit, 0.9), [0, 0, 0], [0, 0.85, 0], 0.22);
    mb.add(P.torus(0.25, 4, 12), C.darkMetal, [0, 0.85, 0], [0.22, 0.22, 0.25], [HALF, 0, 0]);
    mb.add(P.torus(0.25, 4, 12), k.trim, [0, 0.45, 0], [0.225, 0.225, 0.2], [HALF, 0, 0]);
    mb.mark('muzzle', [0, 0.9, 0]);
    mb.pop();
    for (const s of [1, -1]) mb.along(P.cyl(4), C.darkMetal, [0.5, 0.45, 0.02 * s], [0.62, 0.02, 0.28 * s], 0.03);
    const rig = otterAt(k, [-0.42, 0, -0.32], 0.3, 0.8, { armR: 'forward', armL: 'forward' });
    hat(k, rig, (m) => ACC.hat_helmet.draw(m, shade(k.outfit, 0.9), 0));
    at(k, rig.handR, () => {
      mb.along(P.cyl(8), 0x5f7a3a, [-0.02, 0, -0.3], [0.1, 0.05, -0.3], 0.1);
      mb.along(P.cone(8), 0x5f7a3a, [0.1, 0.05, -0.3], [0.25, 0.08, -0.3], 0.1);
    });
    const mounts = [rootF(k, [-0.65, 0, 0.55]), rootF(k, [0.65, 0, -0.65]), rootF(k, [0.7, 0, 0.6]), rootF(k, [-0.8, 0, 0])];
    return { rig, mounts, freeL: false };
  },

  rotaryGunner(k) {
    const mb = k.mb;
    mb.add(P.cyl(10), C.darkMetal, [0.2, 0.2, 0], [0.36, 0.4, 0.36]);
    mb.add(P.cyl(10), k.outfit, [0.2, 0.45, 0], [0.3, 0.12, 0.3]);
    const f = rootF(k, [0.28, 0.66, 0]);
    const w = hold(k, f, 'weapon_minigun', k.outfit, 1.35);
    mb.add(P.box(), k.trim, [0.55, 0.78, 0], [0.06, 0.42, 0.7], [0, 0, -0.15]);
    mb.add(P.box(), C.darkMetal, [0.58, 0.88, 0], [0.065, 0.06, 0.25], [0, 0, -0.15]);
    // ammo box + belt
    mb.add(P.box(), 0x5f7a3a, [0.15, 0.28, 0.55], [0.3, 0.24, 0.24]);
    mb.along(P.box(), C.gold, [0.18, 0.4, 0.5], [0.3, 0.64, 0.12], 0.06, 0.03);
    const rig = otterAt(k, [-0.4, 0, 0], 0, 0.85, { armR: 'forward', armL: 'forward' });
    at(k, rig.face, () => ACC.headset.draw(mb, 0x333840, 0));
    hat(k, rig, (m) => ACC.hat_cap.draw(m, k.outfit, 0));
    const mounts = [rootF(k, [0.2, 0.52, -0.3]), rootF(k, [-0.7, 0, 0.55]), rootF(k, [-0.5, 0, -0.7]), rootF(k, [0.65, 0, 0.6])];
    return { rig, weapon: w, mounts, freeL: false };
  },

  arcanist(k) {
    const mb = k.mb;
    const rig = otterAt(k, [0, 0, 0], 0, 1, { armR: 'up', armL: 'forward' });
    at(k, rig.base, () => ACC.robe_trim.draw(mb, k.outfit, 0));
    hat(k, rig, (m) => ACC.hat_wizard.draw(m, k.outfit, 0));
    const w = hold(k, rig.handR, 'weapon_staff', k.trim, 1.1);
    // floating spellbook
    at(k, rig.handL, () => {
      mb.add(P.box(), 0x7a2a3a, [0.12, 0.12, 0], [0.24, 0.05, 0.3], [0, 0, 0.3]);
      mb.add(P.box(), C.white, [0.13, 0.15, 0], [0.22, 0.03, 0.27], [0, 0, 0.3]);
    });
    return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: false };
  },

  prismTitan(k) {
    const mb = k.mb;
    const crystal = tint(k.accent, 0.2);
    const rig = otterAt(k, [0, 0, 0], 0, 1, { bulk: 1.25, armR: 'wide', armL: 'wide' });
    at(k, rig.torso, () => {
      mb.add(P.cyl(8, 0.86, 1), shade(k.outfit, 0.9), [0, 0.08, 0], [0.62, 0.5, 0.6]);
      mb.add(P.icosa(), tint(k.trim, 0.45), [0.6, 0.12, 0], 0.15);
      mb.add(P.torus(0.25, 4, 10), C.gold, [0.6, 0.12, 0], [0.17, 0.17, 0.2], [0, HALF, 0]);
      mb.mark('muzzle', [0.72, 0.12, 0]);
    });
    at(k, rig.shoulders, () => {
      for (const s of [1, -1]) {
        mb.add(P.octa(), crystal, [0, 0.02, 0.5 * s], [0.2, 0.28, 0.2], [0.4 * s, 0, 0]);
        mb.add(P.octa(), tint(crystal, 0.3), [-0.12, 0.1, 0.44 * s], [0.1, 0.22, 0.1], [0.6 * s, 0, 0.3]);
      }
    });
    for (const h of [rig.handR, rig.handL]) at(k, h, () => mb.add(P.octa(), crystal, [0.05, 0.12, 0], [0.11, 0.2, 0.11]));
    hat(k, rig, (m) => {
      for (let i = -1; i <= 1; i++) m.add(P.octa(), crystal, [-0.02, 0.06 + (i === 0 ? 0.08 : 0), 0.16 * i], [0.08, 0.2 + (i === 0 ? 0.08 : 0), 0.08], [i * 0.35, 0, 0]);
      return 0.25;
    });
    return { rig, mounts: defaultMounts(k, rig), freeL: false, hands: [rig.handR, rig.handL] };
  },

  ronin(k) {
    const mb = k.mb;
    const rig = otterAt(k, [0, 0, 0], 0, 1, { slim: 0.85, armR: 'reach' });
    hat(k, rig, (m) => {
      m.add(P.cone(12), C.straw, [0, 0.0, 0], [0.78, 0.3, 0.78]);
      m.add(P.cyl(12), shade(C.straw, 0.75), [0, -0.12, 0], [0.4, 0.06, 0.4]);
      m.add(P.cone(12), shade(C.straw, 0.9), [0, 0.17, 0], [0.12, 0.08, 0.12]);
      return 0.16;
    });
    at(k, rig.belt, () => {
      mb.add(P.torus(0.25, 4, 14), k.trim, [0, 0.02, 0], [0.43, 0.43, 0.3], [HALF, 0, 0]);
      mb.add(P.sphere(6, 4), k.trim, [0.2, 0.02, 0.38], [0.07, 0.07, 0.07]);
      mb.along(P.box(), 0x2a1a14, [0.25, 0.0, -0.48], [-0.6, -0.1, -0.5], 0.06, 0.04);
    });
    const w = hold(k, rig.handR, 'weapon_katana', 0x3a2a4a, 1.15, [0, 0.3, 0.5]);
    return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: true };
  },

  alchemist(k) {
    const mb = k.mb;
    const rig = otterAt(k, [-0.15, 0, 0.25], 0, 0.95, { armR: 'forward' });
    at(k, rig.face, () => ACC.goggles.draw(mb, 0x6a3a1a, 0));
    at(k, rig.torso, () => mb.add(P.box(), C.white, [0.48, -0.12, 0], [0.06, 0.6, 0.48]));
    at(k, rig.belt, () => {
      mb.add(P.torus(0.2, 4, 14), C.darkWood, [0, 0, 0], [0.49, 0.49, 0.28], [HALF, 0, 0]);
      const cols = [0xff4fa0, C.goo, 0x4fb0ff, 0xffa020];
      for (let i = 0; i < 4; i++) {
        const a = 1.0 + i * 1.1;
        mb.add(P.sphere(6, 4), cols[i], [Math.cos(a) * 0.53, -0.04, Math.sin(a) * 0.53], 0.08);
        mb.add(P.cyl(5), C.glass, [Math.cos(a) * 0.53, 0.06, Math.sin(a) * 0.53], [0.03, 0.08, 0.03]);
      }
    });
    hat(k, rig, (m) => { m.add(P.sphere(8, 5), k.outfit, [-0.05, -0.08, 0], [0.38, 0.16, 0.38]); return 0.06; });
    // cauldron
    const cx = 0.45, cz = -0.55;
    mb.add(P.sphere(10, 7), 0x2c2a30, [cx, 0.32, cz], [0.38, 0.3, 0.38]);
    mb.add(P.torus(0.2, 4, 14), 0x45434a, [cx, 0.53, cz], [0.33, 0.33, 0.3], [HALF, 0, 0]);
    mb.add(P.cyl(12), C.goo, [cx, 0.52, cz], [0.31, 0.04, 0.31]);
    for (const [x, y, z, r] of [[0.08, 0.6, 0.05, 0.07], [-0.1, 0.58, -0.08, 0.05], [0.0, 0.66, -0.12, 0.04]]) mb.add(P.sphere(6, 4), tint(C.goo, 0.4), [cx + x, y, cz + z], r);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      mb.add(P.cone(5), C.fire, [cx + Math.cos(a) * 0.2, 0.1, cz + Math.sin(a) * 0.2], [0.07, 0.2, 0.07]);
    }
    const w = hold(k, rig.handR, 'weapon_flask', k.trim, 1.2);
    return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: true };
  },

  groveKeeper(k) {
    const mb = k.mb;
    const rig = otterAt(k, [0, 0, 0], 0, 1, { armR: 'up', outfit: shade(k.outfit, 0.9) });
    at(k, rig.shoulders, () => {
      ACC.cape.draw(mb, C.darkLeaf, 0);
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.55 + (i / 6) * 0.9);
        mb.add(SHAPES.leaf(), i % 2 ? C.leaf : 0x6cc24a, [Math.sin(a) * 0.42, -0.02, Math.cos(a) * 0.42], [0.36, 0.36, 0.03], [HALF, a + HALF, 0]);
      }
    });
    hat(k, rig, (m) => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        m.add(SHAPES.leaf(), i % 2 ? C.leaf : 0x9ad050, [Math.cos(a) * 0.28, -0.08, Math.sin(a) * 0.28], [0.3, 0.3, 0.03], [0, -a, 0.9]);
      }
      m.add(P.sphere(6, 4), 0xff7aa8, [0.3, -0.05, 0.12], 0.06);
      return 0.12;
    });
    // gnarled staff with sprout
    k.mb.pushAbs(rig.handR).push([0, 0, 0], undefined, 1.1 * k.ws);
    mb.along(P.cyl(5, 0.8, 1), C.darkWood, [0, -0.75, 0], [0.05, 0.2, 0], 0.05);
    mb.along(P.cyl(5, 0.7, 0.8), C.darkWood, [0.05, 0.2, 0], [-0.02, 0.85, 0], 0.045);
    for (let i = 0; i < 4; i++) mb.add(SHAPES.leaf(), i % 2 ? C.leaf : 0x9ad050, [Math.cos(i * 1.57) * 0.12, 0.92, Math.sin(i * 1.57) * 0.12], [0.3, 0.3, 0.03], [0.6, -i * 1.57, 0.7]);
    mb.add(P.sphere(8, 6), tint(k.trim, 0.3), [-0.02, 0.95, 0], 0.09);
    mb.mark('muzzle', [-0.02, 0.95, 0]);
    k.mb.pop().pop();
    // owl companion on the left shoulder
    at(k, rig.shoulders, () => {
      const o: V3 = [-0.02, 0.17, -0.38];
      mb.add(P.sphere(8, 6), 0x9a7a52, o, [0.13, 0.17, 0.13]);
      mb.add(P.sphere(6, 4), 0xe8d8b0, [o[0] + 0.08, o[1] + 0.02, o[2]], [0.07, 0.1, 0.1]);
      for (const s of [1, -1]) {
        mb.add(P.sphere(6, 4), C.flame, [o[0] + 0.1, o[1] + 0.07, o[2] + 0.05 * s], 0.04);
        mb.add(P.cone(4), 0x7a5a3a, [o[0] - 0.02, o[1] + 0.2, o[2] + 0.07 * s], [0.03, 0.08, 0.03]);
      }
    });
    // frog at the feet
    mb.add(P.sphere(7, 5), 0x58b84a, [0.6, 0.08, 0.55], [0.13, 0.08, 0.11]);
    for (const s of [1, -1]) mb.add(P.sphere(5, 4), C.white, [0.66, 0.15, 0.55 + 0.05 * s], 0.035);
    return { rig, mounts: defaultMounts(k, rig), freeL: true };
  },

  fruitOrchard(k) {
    const mb = k.mb;
    const tx = 0.3, tz = -0.35;
    mb.along(P.cyl(6, 0.7, 1), C.darkWood, [tx, 0, tz], [tx, 0.95, tz], 0.12);
    mb.along(P.cyl(5, 0.5, 1), C.darkWood, [tx, 0.6, tz], [tx + 0.25, 0.95, tz + 0.12], 0.06);
    const blobs: [number, number, number, number][] = [[0, 1.25, 0, 0.46], [0.28, 1.1, 0.15, 0.34], [-0.25, 1.12, -0.12, 0.34], [0.05, 1.12, -0.32, 0.32]];
    for (const [x, y, z, r] of blobs) mb.add(P.sphere(8, 6), C.leaf, [tx + x, y, tz + z], r);
    const rnd = prng(5);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU, el = 0.2 + rnd() * 0.6;
      const [x, y, z, r] = blobs[i % 4];
      mb.add(P.sphere(6, 4), i % 3 ? 0xff5a3a : 0xffa62a, [tx + x + Math.cos(a) * Math.cos(el) * r, y + Math.sin(el) * r, tz + z + Math.sin(a) * Math.cos(el) * r], 0.08);
    }
    mb.mark('muzzle', [tx, 1.3, tz]);
    const rig = otterAt(k, [-0.3, 0, 0.35], 0.3, 0.8, { armR: 'forward', armL: 'forward' });
    hat(k, rig, (m) => {
      m.add(P.hemi(10, 3), C.straw, [0, -0.13, 0], [0.38, 0.24, 0.38]);
      m.add(P.cyl(12), shade(C.straw, 0.9), [0, -0.12, 0], [0.68, 0.035, 0.68]);
      m.add(P.torus(0.2, 4, 12), k.trim, [0, -0.08, 0], [0.37, 0.37, 0.25], [HALF, 0, 0]);
      return 0.14;
    });
    // basket in front of the farmer
    at(k, rig.handR, () => {
      mb.add(P.cyl(8, 1, 0.8), 0xb8863e, [0.12, -0.05, -0.38], [0.26, 0.22, 0.26]);
      mb.add(P.torus(0.15, 4, 8), shade(0xb8863e, 0.8), [0.12, 0.06, -0.38], [0.26, 0.26, 0.2], [HALF, 0, 0]);
      for (let i = 0; i < 4; i++) mb.add(P.sphere(6, 4), i % 2 ? 0xff5a3a : 0xffa62a, [0.12 + Math.cos(i * 1.6) * 0.1, 0.09, -0.38 + Math.sin(i * 1.6) * 0.1], 0.08);
    });
    const mounts = [rootF(k, [-0.75, 0, -0.5]), rootF(k, [0.75, 0, 0.45]), rootF(k, [-0.85, 0, 0.6]), rootF(k, [0.8, 0, -0.75])];
    return { rig, mounts, freeL: false };
  },

  caltropForge(k) {
    const mb = k.mb;
    // forge
    const fx = -0.4, fz = -0.42;
    mb.add(P.box(), 0x8a4a3a, [fx, 0.27, fz], [0.62, 0.54, 0.56]);
    mb.add(P.box(), shade(0x8a4a3a, 0.75), [fx, 0.55, fz], [0.66, 0.06, 0.6]);
    mb.add(P.box(), C.fire, [fx + 0.05, 0.6, fz], [0.4, 0.06, 0.36]);
    for (let i = 0; i < 3; i++) mb.add(P.cone(5), C.flame, [fx + 0.05 + (i - 1) * 0.12, 0.72, fz + (i % 2) * 0.08], [0.06, 0.2, 0.06]);
    mb.add(P.box(), C.fire, [fx + 0.32, 0.25, fz], [0.02, 0.18, 0.28]);
    mb.add(P.cyl(8), shade(0x8a4a3a, 0.8), [fx - 0.2, 0.9, fz - 0.15], [0.12, 0.7, 0.12]);
    mb.add(P.cyl(8), C.darkMetal, [fx - 0.2, 1.27, fz - 0.15], [0.15, 0.06, 0.15]);
    // anvil
    const ax = 0.42, az = 0.05;
    mb.add(P.box(), C.darkMetal, [ax, 0.12, az], [0.3, 0.24, 0.24]);
    mb.add(P.box(), shade(C.darkMetal, 0.85), [ax, 0.28, az], [0.18, 0.1, 0.14]);
    mb.add(P.box(), C.metal, [ax, 0.4, az], [0.46, 0.14, 0.24]);
    mb.along(P.cone(6), C.metal, [ax + 0.23, 0.42, az], [ax + 0.5, 0.42, az], 0.08, 0.06);
    for (let i = 0; i < 3; i++) mb.add(P.tetra(), C.steel, [ax - 0.1 + i * 0.1, 0.52, az + (i % 2) * 0.05], 0.06, [i, i * 2, 0]);
    mb.mark('muzzle', [ax, 0.5, az]);
    const rig = otterAt(k, [-0.12, 0, 0.42], -0.2, 0.82, { armR: 'up', armL: 'forward' });
    at(k, rig.torso, () => mb.add(P.box(), 0x6a4a32, [0.47, -0.12, 0], [0.06, 0.6, 0.46]));
    hat(k, rig, (m) => ACC.hat_bandana.draw(m, k.trim, 0));
    hold(k, rig.handR, 'weapon_hammer', C.darkMetal, 0.9, undefined, false);
    const mounts = [rootF(k, [fx, 0.58, fz + 0.2]), rootF(k, [0.75, 0, -0.6]), rootF(k, [-0.85, 0, 0.45]), rootF(k, [0.6, 0, 0.7])];
    return { rig, mounts, freeL: false };
  },

  outpost(k) {
    const mb = k.mb;
    const ph = 0.9;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      mb.along(P.cyl(5), C.darkWood, [0.5 * sx, 0, 0.5 * sz], [0.4 * sx, ph, 0.4 * sz], 0.05);
    }
    for (const s of [1, -1]) {
      mb.along(P.box(), C.wood, [0.47 * s, 0.1, -0.47], [0.43 * s, 0.75, 0.43], 0.03, 0.03);
      mb.along(P.box(), C.wood, [-0.47, 0.1, 0.47 * s], [0.43, 0.75, 0.43 * s], 0.03, 0.03);
    }
    mb.add(P.box(), C.wood, [0, ph, 0], [0.98, 0.08, 0.98]);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) mb.along(P.cyl(4), C.darkWood, [0.45 * sx, ph, 0.45 * sz], [0.45 * sx, ph + 0.3, 0.45 * sz], 0.03);
    for (const s of [1, -1]) {
      mb.add(P.box(), C.darkWood, [0.45 * s, ph + 0.26, 0], [0.04, 0.04, 0.92]);
      mb.add(P.box(), C.darkWood, [0, ph + 0.26, 0.45 * s], [0.86, 0.04, 0.04]);
    }
    // flag
    mb.along(P.cyl(4), C.metal, [-0.42, ph, -0.42], [-0.42, ph + 1.05, -0.42], 0.025);
    mb.add(P.box(), k.trim, [-0.62, ph + 0.92, -0.42], [0.38, 0.24, 0.02], [0, 0.25, 0]);
    // small tent
    mb.add(P.cone(4), k.outfit, [-0.72, 0.25, 0.72], [0.38, 0.5, 0.38], [0, Math.PI / 4, 0]);
    mb.add(P.cone(4), shade(k.outfit, 0.5), [-0.7, 0.18, 0.74], [0.18, 0.3, 0.18], [0, Math.PI / 4, 0]);
    // scout
    const rig = otterAt(k, [0.05, ph + 0.04, 0.05], 0, 0.6, { armR: 'reach', armL: 'reach' });
    hat(k, rig, (m) => ACC.hat_beanie.draw(m, k.trim, 0));
    at(k, rig.face, () => {
      for (const s of [1, -1]) mb.along(P.cyl(8), C.black, [0.36, 0.16, 0.1 * s], [0.6, 0.18, 0.1 * s], 0.075);
      mb.add(P.box(), C.darkMetal, [0.47, 0.17, 0], [0.12, 0.05, 0.1]);
    });
    {
      const e = rig.face.elements;
      const inv = k.mb.top.clone().invert();
      const v = new THREE.Vector3(e[12], e[13], e[14]).applyMatrix4(inv);
      mb.mark('muzzle', [v.x, v.y, v.z]);
    }
    const mounts = [rootF(k, [0.4, ph + 0.04, -0.4]), rootF(k, [0.75, 0, 0.6]), rootF(k, [0.75, 0, -0.65]), rootF(k, [-0.3, ph + 0.04, 0.42])];
    return { rig, mounts, freeL: false };
  },

  pearlDiver(k) {
    const mb = k.mb;
    const [t0, t1, t2] = k.tiers;
    const deck = 0.27;
    seaFoam(k, 1.12, 21);
    // log raft
    for (let i = -2; i <= 2; i++) {
      const z = i * 0.33, L = 0.98 - Math.abs(i) * 0.1;
      const col = i % 2 ? C.wood : shade(C.wood, 0.88);
      mb.along(P.cyl(7), col, [-L, 0.1, z], [L, 0.1, z], 0.17);
    }
    for (const x of [-0.6, 0.6]) mb.add(P.box(), C.rope, [x, deck, 0], [0.07, 0.03, 1.45]);
    // life ring on the back corner
    mb.add(P.torus(0.32, 3, 10), C.red, [-0.62, deck + 0.04, -0.5], [0.2, 0.2, 0.22], [HALF, 0, 0]);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; mb.add(P.box(), C.white, [-0.62 + Math.cos(a) * 0.2, deck + 0.05, -0.5 + Math.sin(a) * 0.2], [0.07, 0.07, 0.1], [0, -a, 0]); }
    // wicker pearl basket: the haul grows with path-1 tiers
    const bx = 0.5, bz = 0.42;
    mb.add(P.cyl(8, 1, 0.8), 0xb8863e, [bx, deck + 0.1, bz], [0.24, 0.2, 0.24]);
    mb.add(P.torus(0.15, 3, 10), shade(0xb8863e, 0.8), [bx, deck + 0.2, bz], [0.24, 0.24, 0.2], [HALF, 0, 0]);
    pearlPile(k, [bx, deck + 0.22, bz], 4 + t0 * 3, 3, t0 >= 4 ? 0x2a2438 : -1);
    // big open clam with a prize pearl at the bow
    mb.push([0.66, deck, -0.3], [0, 0.5, 0], 1.25);
    mb.add(P.hemi(8, 3), shade(0xf0d8e0, 0.8), [0, 0.07, 0], [0.24, 0.07, 0.21], [Math.PI, 0, 0]);
    mb.push([-0.2, 0.07, 0], [0, 0, 0.9]);
    mb.add(P.hemi(8, 3), 0xf0d8e0, [0.2, 0, 0], [0.24, 0.08, 0.21]);
    mb.pop();
    mb.add(P.sphere(8, 6), t0 >= 3 ? 0xffd0e8 : PEARL_C, [0.03, 0.13, 0], 0.09 + 0.012 * t0);
    mb.pop();
    // crab companion
    crab(k, [-0.55, deck, 0.42], 0.6, 0.85, 0xe8643a);
    // vault path: coin stacks on the raft
    for (let i = 0; i < Math.min(4, t1); i++) {
      const p: V3 = [-0.05 + i * 0.13, deck, -0.5];
      for (let j = 0; j <= i; j++) mb.add(P.cyl(6), j % 2 ? C.goldDark : C.gold, [p[0], p[1] + 0.025 + j * 0.045, p[2]], [0.07, 0.022, 0.07]);
    }
    // tier >= 3: a striped beach parasol for the successful diver
    if (k.tmax >= 3) {
      const px = -0.78, pz = -0.05;
      mb.along(P.cyl(5), C.white, [px, deck, pz], [px + 0.08, deck + 1.35, pz], 0.025);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        mb.push([px + 0.08, deck + 1.32, pz], [0, -a, 0]);
        mb.add(P.cylArc(2, 0.02, 1, 0, Math.PI / 4), i % 2 ? C.white : k.outfit, [0, -0.12, 0], [0.62, 0.24, 0.62], [0, 0, 0]);
        mb.pop();
      }
      mb.add(P.sphere(6, 4), k.accent, [px + 0.08, deck + 1.36, pz], 0.05);
    }
    // the diver
    const rig = otterAt(k, [0.0, deck, -0.02], 0, 0.78, { armR: 'up', armL: 'forward' });
    hat(k, rig, (m) => {
      m.add(P.hemi(8, 3), k.accent, [0, -0.14, 0], [0.41, 0.24, 0.41]);
      m.add(P.torus(0.22, 3, 10), shade(k.accent, 0.8), [0, -0.14, 0], [0.41, 0.41, 0.35], [HALF, 0, 0]);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; m.add(P.octa(), C.white, [Math.cos(a) * 0.25, 0.0, Math.sin(a) * 0.25], [0.06, 0.03, 0.06]); }
      return 0.08;
    });
    at(k, rig.handR, () => {
      mb.add(P.sphere(8, 6), t2 >= 5 ? 0xfff2c0 : PEARL_C, [0.04, 0.15, 0], 0.13 + 0.01 * k.tmax);
      mb.add(P.octa(), C.white, [0.09, 0.22, 0.04], 0.04);
      mb.mark('muzzle', [0.04, 0.15, 0]);
    });
    const mounts = [rootF(k, [-0.8, deck, 0.25]), rootF(k, [0.15, 0, -1.08]), rootF(k, [0.2, 0, 1.08]), rootF(k, [1.12, 0, 0.3])];
    return { rig, mounts, freeL: true };
  },

  tideCaller(k) {
    const mb = k.mb;
    const [t0, t1, t2] = k.tiers;
    seaFoam(k, 1.08, 44);
    // sea stack: craggy rock with a mossy top, barnacles and a starfish
    const stone = 0x7d8a86;
    mb.add(P.dodeca(), stone, [0, 0.2, 0], [0.92, 0.42, 0.82]);
    mb.add(P.icosa(), shade(stone, 0.85), [0.55, 0.12, 0.45], [0.42, 0.3, 0.36], [0.3, 0.5, 0]);
    mb.add(P.icosa(), tint(stone, 0.1), [-0.55, 0.1, -0.45], [0.46, 0.28, 0.4], [0.2, 1.1, 0.1]);
    mb.add(P.icosa(), shade(stone, 0.9), [-0.45, 0.08, 0.6], [0.3, 0.2, 0.28]);
    mb.add(P.cyl(8), 0x5a8a4a, [0, 0.55, 0], [0.62, 0.06, 0.55]);
    const rnd = prng(9);
    for (let i = 0; i < 5; i++) {
      const a = rnd() * TAU;
      mb.add(P.cone(4), 0xe8e0d0, [Math.cos(a) * 0.82, 0.18 + rnd() * 0.12, Math.sin(a) * 0.74], [0.05, 0.07, 0.05]);
    }
    mb.add(SHAPES.star5(), 0xff8a3a, [0.78, 0.3, -0.3], [0.14, 0.14, 0.04], [0, 0.4, 0.5]);
    // tide pool shells on the rock top grow with the whirlpool path
    for (let i = 0; i < t1; i++) {
      const a = 2.0 + i * 0.7;
      mb.add(P.hemi(6, 2), i % 2 ? 0xffd0b0 : 0xf0e8d8, [Math.cos(a) * 0.48, 0.57, Math.sin(a) * 0.42], [0.08, 0.04, 0.08]);
    }
    // the shaman
    const rig = otterAt(k, [-0.08, 0.57, 0], 0, 0.82, { armR: 'up', armL: 'forward', outfit: k.outfit });
    // kelp skirt
    at(k, rig.belt, () => {
      for (let i = 0; i < 8; i++) {
        const th = (i / 8) * TAU;
        mb.add(SHAPES.leaf(), i % 2 ? 0x3a8a5a : 0x2f6a4a, [Math.cos(th) * 0.5, -0.32, Math.sin(th) * 0.5], [0.55, 0.27, 0.03], [0, HALF - th, -HALF + 0.15]);
      }
      mb.add(P.torus(0.2, 3, 10), 0x6a4a2a, [0, 0, 0], [0.5, 0.5, 0.3], [HALF, 0, 0]);
    });
    // shell headband with a feather-like fin
    hat(k, rig, (m) => {
      m.add(P.torus(0.2, 3, 10), 0x6a4a2a, [0, -0.2, 0], [0.42, 0.42, 0.3], [HALF, 0, 0]);
      for (const z of [-0.18, 0, 0.18]) {
        m.add(P.hemi(6, 2), z === 0 ? 0xffc0a0 : 0xf0e8d8, [0.36, -0.12 + (z === 0 ? 0.05 : 0), z], [0.09, 0.04, 0.09], [0, 0, -HALF + 0.3]);
      }
      m.add(SHAPES.leaf(), k.accent, [-0.25, 0.08, 0.2], [0.45, 0.18, 0.03], [0.3, 0.4, 1.2]);
      return 0.04;
    });
    // driftwood staff with a swirling water orb (charged with lightning on the storm path)
    k.mb.pushAbs(rig.handR).push([0, 0, 0], undefined, 1.1 * k.ws);
    mb.along(P.cyl(5, 0.8, 1), 0xa08a6a, [0, -0.8, 0], [0.04, 0.2, 0], 0.05);
    mb.along(P.cyl(5, 0.6, 0.8), 0xa08a6a, [0.04, 0.2, 0], [-0.02, 0.82, 0], 0.045);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; mb.along(P.cyl(4, 0.4, 1), 0x8a7458, [-0.02, 0.78, 0], [Math.cos(a) * 0.13, 1.02, Math.sin(a) * 0.13], 0.025); }
    const orbR = 0.13 + 0.02 * t0;
    const orbC = t2 >= 3 ? 0x9ff0ff : 0x4fd0f0;
    mb.add(P.sphere(8, 6), orbC, [-0.02, 1.0, 0], orbR);
    mb.add(P.icosa(), C.white, [0.03, 1.05, 0.04], orbR * 0.35);
    mb.add(P.torus(0.12, 3, 14), tint(orbC, 0.5), [-0.02, 1.0, 0], [orbR * 1.5, orbR * 1.5, orbR * 1.5], [HALF + 0.5, 0, 0.3]);
    if (t2 >= 3) for (let i = 0; i < 3; i++) mb.add(SHAPES.bolt(), C.flame, [-0.02 + Math.cos(i * 2.1) * 0.2, 1.0, Math.sin(i * 2.1) * 0.2], [0.14, 0.22, 0.03], [0, -i * 2.1, 0.3]);
    if (t0 >= 2) for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; mb.add(P.icosa(), C.white, [-0.02 + Math.cos(a) * orbR * 1.25, 0.94 + (i % 2) * 0.1, Math.sin(a) * orbR * 1.25], 0.035); }
    mb.mark('muzzle', [-0.02, 1.0, 0]);
    k.mb.pop().pop();
    const mounts = [rootF(k, [0.55, 0.38, 0.45]), rootF(k, [-0.6, 0.34, -0.45]), rootF(k, [0.75, 0, -0.75]), rootF(k, [-0.8, 0, 0.7])];
    return { rig, mounts, freeL: true };
  },
};

const GENERIC: Design = (k) => {
  const rig = otterAt(k, [0, 0, 0], 0, 1, { armR: 'forward' });
  hat(k, rig, (m) => ACC.hat_beanie.draw(m, k.trim, 0));
  const w = hold(k, rig.handR, 'weapon_dart', k.trim, 1.1);
  return { rig, weapon: w, mounts: defaultMounts(k, rig), freeL: true };
};

// ---------------------------------------------------------------------------
// Part attachment + tier flair
// ---------------------------------------------------------------------------
function attachParts(k: Ctx, L: Layout, parts: { part: string; color?: number; path: number; tier: number }[]): Set<string> {
  const counts: Record<string, number> = {};
  const present = new Set<string>();
  let mountI = 0;
  let weaponI = 0;
  const pal = { outfit: k.outfit, accent: k.accent, trim: k.trim };
  const rig = L.rig;
  // base/aura parts attach to the model root (ground centre)
  const rootFrame = k.mb.frame();
  for (const p of parts) {
    const def = ACC[p.part];
    if (!def) continue;
    const n = counts[p.part] ?? 0;
    counts[p.part] = n + 1;
    present.add(p.part);
    const color = p.color ?? resolveColor(def.def, pal);
    const draw = () => def.draw(k.mb, color, n);
    switch (def.slot) {
      case 'hat':
        hat(k, rig, (mb) => def.draw(mb, color, n));
        break;
      case 'face': at(k, rig.face, draw, [n * 0.03, n * 0.06, 0], undefined, 1 + n * 0.08); break;
      case 'shoulders': at(k, rig.shoulders, draw, [0, n * 0.04, 0], undefined, 1 + n * 0.06); break;
      case 'torso': at(k, rig.torso, draw, [0, 0, 0], undefined, 1 + n * 0.05); break;
      case 'chest': at(k, rig.chest, draw, [0, 0, n * 0.2]); break;
      case 'back': at(k, rig.back, draw, [-n * 0.18, n * 0.1, 0]); break;
      case 'belt': at(k, rig.belt, draw, [0, n * 0.1, 0], undefined, 1 + n * 0.05); break;
      case 'tail': at(k, rig.tail, draw, [n * 0.2, 0, 0]); break;
      case 'hands': for (const h of L.hands ?? [rig.handR, rig.handL]) at(k, h, draw, undefined, undefined, 1 + n * 0.15); break;
      case 'base': at(k, rootFrame, draw); break;
      case 'aura': at(k, rootFrame, draw); break;
      case 'above': at(k, rig.head, draw, [0, k.hatY + n * 0.35, 0]); break;
      case 'scope': {
        const f = L.weapon ?? rig.handR;
        at(k, f, draw, [0, n * 0.12, 0]);
        break;
      }
      case 'weapon': {
        // first extra weapon → free left hand; then holstered on the back; then on structure mounts
        let f: THREE.Matrix4;
        let r: V3 | undefined;
        if (weaponI === 0 && L.freeL) { f = rig.handL; r = [0, 0.15, 0]; }
        else if (weaponI <= 1) { f = rig.back; r = [0.3, 0, HALF + 0.35]; }
        else { f = L.mounts[mountI++ % L.mounts.length]; r = [0, 0, 0.3]; }
        weaponI++;
        at(k, f, () => { delete k.mb.marks.wtip; WEAPONS[p.part] ? WEAPONS[p.part](k.mb, color) : draw(); delete k.mb.marks.wtip; },
          weaponI === 2 ? [-0.15, 0.1, 0.15] : [0, 0, 0], r, k.ws * (weaponI >= 2 ? 0.8 : 1));
        break;
      }
      case 'mount': {
        const f = L.mounts[mountI++ % L.mounts.length];
        at(k, f, draw, [0, Math.floor((mountI - 1) / L.mounts.length) * 0.3, 0]);
        break;
      }
    }
  }
  return present;
}

function tierFlair(k: Ctx, L: Layout, present: Set<string>): void {
  const mb = k.mb;
  const rootFrame = mb.frame();
  const [t0, t1, t2] = k.tiers;
  const total = t0 + t1 + t2;
  if (total === 0) return;
  // every purchased tier: rank pips on a slim ground ring segment (always visible from above)
  let pip = 0;
  for (let p = 0; p < 3; p++) {
    for (let t = 0; t < k.tiers[p]; t++) {
      const a = Math.PI * 0.62 + pip * 0.17;
      mb.add(P.octa(), PATH_COLORS[p], [Math.cos(a) * 1.08, 0.06, Math.sin(a) * 1.08], [0.06, 0.06, 0.06]);
      pip++;
    }
  }
  // tier ≥ 3: glowing wrist band on the weapon hand
  if (k.tmax >= 3) {
    at(k, L.rig.handR, () => {
      mb.add(P.torus(0.3, 4, 10), k.trim, [-0.08, 0, 0], [0.13, 0.13, 0.13], [0, HALF, 0]);
      mb.add(P.octa(), tint(k.trim, 0.5), [-0.08, 0.13, 0], 0.06);
    });
  }
  // tier ≥ 4: star badge on the chest
  if (k.tmax >= 4) at(k, L.rig.chest, () => mb.add(SHAPES.star5(), tint(k.trim, 0.2), [0.05, 0.08, 0.14], [0.09, 0.09, 0.03], [0, HALF, 0]));
  // tier 5: dramatic flair per path
  for (let p = 0; p < 3; p++) {
    if (k.tiers[p] < 5) continue;
    const pc = PATH_COLORS[p];
    at(k, rootFrame, () => {
      mb.add(P.torus(0.05, 4, 28), tint(pc, 0.35), [0, 0.05, 0], [1.3, 1.3, 1.2], [HALF, 0, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.3;
        mb.add(P.octa(), tint(pc, 0.55), [Math.cos(a) * 1.3, 0.35, Math.sin(a) * 1.3], [0.06, 0.22, 0.06]);
      }
    });
    if (p === 0) {
      if (!present.has('base_gold')) at(k, rootFrame, () => ACC.base_gold.draw(mb, C.gold, 0));
      else hat(k, L.rig, (m) => ACC.hat_crown.draw(m, C.gold, 0));
    } else if (p === 1) {
      if (!present.has('wings')) at(k, L.rig.back, () => ACC.wings.draw(mb, tint(pc, 0.7), 0));
      else at(k, rootFrame, () => ACC.glow_aura.draw(mb, pc, 1));
    } else {
      if (!present.has('orbit_orbs')) at(k, rootFrame, () => ACC.orbit_orbs.draw(mb, tint(pc, 0.3), 0), [0, 0.4, 0]);
      else at(k, rootFrame, () => ACC.sparkles.draw(mb, tint(pc, 0.5), 1));
    }
  }
}

function makeCtx(mb: MB, palette: [number, number, number], tiers: [number, number, number]): Ctx {
  const t = [tiers[0] | 0, tiers[1] | 0, tiers[2] | 0] as [number, number, number];
  const tmax = Math.max(t[0], t[1], t[2]);
  let dom = 0;
  for (let i = 1; i < 3; i++) if (t[i] > t[dom]) dom = i;
  const trim = tmax > 0 ? mix(palette[2], PATH_COLORS[dom], Math.min(0.75, 0.2 + 0.11 * tmax)) : palette[2];
  return {
    mb, fur: palette[0], outfit: palette[1], accent: palette[2], trim,
    ws: 1 + 0.12 * Math.max(0, tmax - 2), tiers: t, tmax, dom, hatY: 0, hatN: 0,
  };
}

function finish(mb: MB): BuiltModel {
  const geometry = mb.geometry();
  const bb = geometry.boundingBox!;
  const height = bb.max.y;
  const m = mb.marks.muzzle ?? [0, height * 0.6, 0];
  return { geometry, height, muzzle: [m[0], m[1], m[2]] };
}

export function buildDefenderModel(
  defId: string, radius: number, palette: [number, number, number], tiers: [number, number, number],
  parts: { part: string; color?: number; path: number; tier: number }[],
): BuiltModel {
  const mb = new MB();
  mb.push([0, 0, 0], undefined, radius);
  const k = makeCtx(mb, palette, tiers);
  const design = DESIGNS[defId] ?? GENERIC;
  const L = design(k);
  const present = attachParts(k, L, parts ?? []);
  tierFlair(k, L, present);
  return finish(mb);
}

// ---------------------------------------------------------------------------
// Vehicles (world units; origin under the body at y = 0; nose = +X)
// ---------------------------------------------------------------------------
function pilotHead(mb: MB, fur: number, p: V3, s: number): void {
  mb.add(P.sphere(10, 7), fur, p, [0.42 * s, 0.38 * s, 0.42 * s]);
  mb.add(P.sphere(6, 4), C.cream, [p[0] + 0.32 * s, p[1] - 0.08 * s, p[2]], [0.17 * s, 0.13 * s, 0.2 * s]);
  mb.add(P.sphere(6, 4), C.nose, [p[0] + 0.48 * s, p[1] - 0.02 * s, p[2]], 0.07 * s);
  for (const z of [1, -1]) {
    mb.add(P.sphere(6, 4), shade(fur, 0.8), [p[0] - 0.05 * s, p[1] + 0.3 * s, p[2] + 0.3 * s * z], 0.1 * s);
    mb.along(P.cyl(8), C.gold, [p[0] + 0.28 * s, p[1] + 0.2 * s, p[2] + 0.14 * s * z], [p[0] + 0.4 * s, p[1] + 0.22 * s, p[2] + 0.15 * s * z], 0.1 * s);
  }
  mb.add(P.torus(0.15, 4, 12), 0x7a4a2a, [p[0], p[1] + 0.18 * s, p[2]], [0.41 * s, 0.41 * s, 0.4 * s], [HALF, 0, 0]);
}

export function buildVehicleModel(kind: 'skyhawk' | 'rotor', palette: [number, number, number], tiers: [number, number, number]): BuiltModel {
  const mb = new MB();
  const t = [tiers[0] | 0, tiers[1] | 0, tiers[2] | 0];
  const tmax = Math.max(t[0], t[1], t[2]);
  let dom = 0;
  for (let i = 1; i < 3; i++) if (t[i] > t[dom]) dom = i;
  const trim = tmax > 0 ? mix(palette[2], PATH_COLORS[dom], Math.min(0.75, 0.2 + 0.11 * tmax)) : palette[2];
  const body = palette[1];
  const gold = t.some((x) => x >= 5);
  mb.push([0, 0, 0], undefined, (kind === 'skyhawk' ? 18 : 16) * (1 + 0.04 * tmax));
  if (kind === 'skyhawk') {
    const y = 0.32;
    mb.add(P.sphere(14, 8), body, [0, y, 0], [1.12, 0.25, 0.25]);
    mb.add(P.cone(10), trim, [1.15, y, 0], [0.12, 0.16, 0.12], [0, 0, -HALF]);
    for (let i = 0; i < 3; i++) mb.add(P.box(), C.darkMetal, [1.2, y, 0], [0.03, 0.62, 0.07], [i * 2.094, 0, 0]);
    mb.add(P.cyl(16), tint(C.metal, 0.5), [1.21, y, 0], [0.32, 0.005 + 0.01, 0.32], [0, 0, HALF]);
    // wings
    mb.add(P.box(), body, [0.15, y - 0.04, 0], [0.48, 0.06, 2.3]);
    for (const s of [1, -1]) {
      mb.add(P.box(), trim, [0.15, y - 0.04, 1.08 * s], [0.5, 0.07, 0.16]);
      mb.add(P.cyl(12), C.white, [0.15, y + 0.0, 0.7 * s], [0.17, 0.02, 0.17]);
      mb.add(P.cyl(12), trim, [0.15, y + 0.013, 0.7 * s], [0.09, 0.02, 0.09]);
    }
    // tail
    mb.add(P.box(), body, [-0.98, y + 0.02, 0], [0.26, 0.04, 0.85]);
    mb.add(P.prism('fin', [[-0.2, 0], [0.18, 0], [-0.05, 0.4], [-0.2, 0.42]]), trim, [-0.95, y + 0.05, 0], [1, 1, 0.04]);
    // cockpit + pilot
    mb.add(P.hemi(10, 4), C.glass, [0.32, y + 0.16, 0], [0.3, 0.17, 0.2]);
    pilotHead(mb, palette[0], [0.05, y + 0.3, 0], 0.32);
    // path upgrades
    if (t[0] >= 3) for (const s of [1, -1]) for (let g = 0; g < (t[0] >= 5 ? 2 : 1); g++) mb.along(P.cyl(6), C.darkMetal, [0.1, y - 0.1, (0.45 + g * 0.3) * s], [0.75, y - 0.1, (0.45 + g * 0.3) * s], 0.035);
    if (t[1] >= 3) for (const s of [1, -1]) {
      mb.along(P.cyl(10), body, [-0.1, y - 0.06, 0.5 * s], [0.55, y - 0.06, 0.5 * s], 0.11);
      mb.add(P.cone(8), trim, [0.6, y - 0.06, 0.5 * s], [0.08, 0.12, 0.08], [0, 0, -HALF]);
      if (t[1] >= 5) mb.along(P.cone(6), C.fire, [-0.1, y - 0.06, 0.5 * s], [-0.45, y - 0.06, 0.5 * s], 0.08);
    }
    if (t[2] >= 3) for (const s of [1, -1]) for (let g = 0; g < (t[2] >= 5 ? 3 : 2); g++) {
      const z = (0.85 - g * 0.18) * s;
      mb.along(P.cyl(6), C.white, [-0.05, y - 0.13, z], [0.4, y - 0.13, z], 0.04);
      mb.along(P.cone(6), C.red, [0.4, y - 0.13, z], [0.5, y - 0.13, z], 0.04);
    }
    if (t[0] >= 1 || t[1] >= 1 || t[2] >= 1) mb.add(P.box(), trim, [0.0, y + 0.05, 0], [1.6, 0.04, 0.27]);
    if (gold) {
      mb.add(P.torus(0.2, 4, 12), C.gold, [0.95, y, 0], [0.24, 0.24, 0.3], [0, HALF, 0]);
      for (const s of [1, -1]) mb.add(SHAPES.star5(), C.gold, [-0.3, y - 0.0, 0.7 * s], [0.12, 0.12, 0.03], [-HALF, 0, 0]);
    }
    mb.mark('muzzle', [1.25, y, 0]);
  } else {
    const y = 0.55;
    mb.add(P.sphere(14, 8), body, [0, y, 0], [0.75, 0.45, 0.45]);
    mb.add(P.sphere(10, 7), C.glass, [0.45, y + 0.05, 0], [0.38, 0.32, 0.34]);
    pilotHead(mb, palette[0], [0.3, y + 0.38, 0], 0.32);
    mb.along(P.cyl(8, 0.6, 1), body, [-0.55, y + 0.05, 0], [-1.65, y + 0.18, 0], 0.13);
    mb.add(P.prism('hfin', [[-0.15, 0], [0.12, 0], [-0.05, 0.38], [-0.2, 0.4]]), trim, [-1.6, y + 0.18, 0], [1, 1, 0.05]);
    for (let i = 0; i < 2; i++) mb.add(P.box(), C.darkMetal, [-1.62, y + 0.35, 0.09], [0.04, 0.48, 0.03], [0, 0, i * HALF]);
    mb.add(P.box(), trim, [-1.3, y + 0.15, 0], [0.12, 0.04, 0.55]);
    // skids
    for (const s of [1, -1]) {
      mb.along(P.cyl(6), C.darkMetal, [-0.55, 0.04, 0.38 * s], [0.6, 0.04, 0.38 * s], 0.035);
      mb.along(P.cone(6), C.darkMetal, [0.6, 0.04, 0.38 * s], [0.68, 0.1, 0.38 * s], 0.035);
      for (const x of [-0.3, 0.3]) mb.along(P.cyl(4), C.darkMetal, [x, 0.04, 0.38 * s], [x, y - 0.25, 0.25 * s], 0.025);
    }
    // rotor
    const rotors: V3[] = t[1] >= 3 ? [[0.35, y + 0.62, 0], [-0.9, y + 0.72, 0]] : [[0, y + 0.62, 0]];
    for (const rp of rotors) {
      mb.along(P.cyl(8), C.darkMetal, [rp[0], y + 0.3, rp[2]], [rp[0], rp[1] + 0.03, rp[2]], 0.06);
      const nb = t[1] >= 5 ? 5 : 4;
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * TAU + 0.4;
        mb.push([rp[0], rp[1] + 0.06, rp[2]], [0, a, 0]);
        mb.add(P.box(), i === 0 ? trim : 0x2f3338, [0.8, 0, 0], [1.6, 0.025, 0.12]);
        mb.pop();
      }
      mb.add(P.sphere(6, 4), trim, [rp[0], rp[1] + 0.1, rp[2]], 0.08);
    }
    if (t[0] >= 3) for (const s of [1, -1]) mb.along(P.cyl(6), C.darkMetal, [0.2, y - 0.25, 0.42 * s], [0.85, y - 0.25, 0.42 * s], t[0] >= 5 ? 0.06 : 0.04);
    if (t[2] >= 3) for (const s of [1, -1]) {
      mb.along(P.box(), C.darkMetal, [0, y - 0.1, 0.35 * s], [0, y - 0.1, 0.62 * s], 0.05, 0.05);
      mb.add(P.box(), 0x5f7a3a, [0.05, y - 0.18, 0.65 * s], [0.42, 0.18, 0.18]);
      for (const dz of [-0.05, 0.05]) mb.along(P.cone(5), C.red, [0.26, y - 0.18, 0.65 * s + dz], [0.36, y - 0.18, 0.65 * s + dz], 0.04);
      if (t[2] >= 5) mb.add(P.box(), 0x5f7a3a, [0.05, y - 0.18, 0.85 * s], [0.42, 0.18, 0.18]);
    }
    if (tmax >= 1) mb.add(P.torus(0.15, 4, 14), trim, [0, y, 0], [0.455, 0.455, 0.3], [0, HALF, 0]);
    if (gold) mb.add(P.torus(0.2, 4, 12), C.gold, [-0.55, y + 0.05, 0], [0.2, 0.2, 0.3], [0, HALF, 0]);
    mb.mark('muzzle', [0.8, y - 0.2, 0]);
  }
  return finish(mb);
}

// ---------------------------------------------------------------------------
// Heroes: derived from a hash of the id + palette. Always: cape, special headgear, glow ring.
// ---------------------------------------------------------------------------
const HERO_HATS = ['hat_crown', 'hat_wizard', 'hat_tricorn', 'hat_helmet', 'hood_horns', 'circlet', 'plume'];
const HERO_WEAPONS = ['weapon_katana', 'weapon_staff', 'weapon_bow', 'weapon_hammer', 'weapon_glaive', 'weapon_cannon', 'weapon_big'];

export function buildHeroModel(heroId: string, radius: number, palette: [number, number, number], level: number): BuiltModel {
  const custom = HERO_MODELS[heroId];
  if (custom) return custom(radius, palette, level);
  const mb = new MB();
  mb.push([0, 0, 0], undefined, radius);
  const h = hashStr(heroId);
  const rnd = prng(h ^ (palette[1] * 2654435761));
  const lv = Math.max(1, level | 0);
  const k = makeCtx(mb, palette, [0, 0, 0]);
  k.trim = palette[2];
  k.ws = 1 + Math.min(0.3, lv * 0.015);
  const glow = tint(palette[2], 0.45);
  // base ring + emblem disc
  mb.add(P.torus(0.06, 4, 28), glow, [0, 0.05, 0], [1.15, 1.15, 1.2], [HALF, 0, 0]);
  mb.add(P.cyl(16), lv >= 20 ? C.gold : shade(palette[1], 0.75), [0, 0.0, 0], [1.0, 0.08, 1.0]);
  const rig = otterAt(k, [0, 0.04, 0], 0, 1.08, { armR: (['forward', 'up', 'reach'] as const)[h % 3], armL: 'hold', slim: 0.92 + rnd() * 0.12 });
  // cape (always)
  at(k, rig.shoulders, () => ACC.cape.draw(mb, palette[2], 0));
  // special headgear
  const hatKind = HERO_HATS[(h >>> 3) % HERO_HATS.length];
  hat(k, rig, (m) => {
    switch (hatKind) {
      case 'hood_horns':
        ACC.hat_hood.draw(m, palette[1], 0);
        m.pushM(new THREE.Matrix4().makeTranslation(0, -0.38, 0));
        ACC.horns.draw(m, 0xf0e6cc, 0);
        m.pop();
        return 0.3;
      case 'circlet':
        m.add(P.torus(0.15, 4, 14), C.gold, [0, -0.12, 0], [0.4, 0.4, 0.3], [HALF, -0.15, 0]);
        m.add(P.octa(), glow, [0.4, -0.06, 0], [0.06, 0.1, 0.06]);
        for (const s of [1, -1]) m.add(SHAPES.leaf(), C.gold, [-0.05, 0.02, 0.36 * s], [0.3, 0.3, 0.02], [s * 0.6, 0, 0.8]);
        return 0.1;
      case 'plume':
        ACC.hat_helmet.draw(m, C.steel, 0);
        for (let i = 0; i < 4; i++) m.add(P.sphere(6, 4), i % 2 ? palette[2] : tint(palette[2], 0.3), [0.12 - i * 0.12, 0.25 + Math.sin(i) * 0.08, 0], [0.09, 0.14, 0.06], [0, 0, 0.4]);
        return 0.35;
      default:
        return ACC[hatKind].draw(m, hatKind === 'hat_crown' ? C.gold : palette[1], 0);
    }
  });
  // weapon
  const wid = HERO_WEAPONS[(h >>> 7) % HERO_WEAPONS.length];
  const wcol = wid === 'weapon_staff' ? glow : wid === 'weapon_cannon' ? palette[2] : C.steel;
  hold(k, rig.handR, wid, wcol, 1.15);
  // chest emblem (always)
  at(k, rig.chest, () => mb.add(SHAPES.star5(), C.gold, [0.06, 0.02, 0], [0.11, 0.11, 0.03], [0, HALF, 0]));
  // body flavour from hash
  const extra = (h >>> 11) % 3;
  if (extra === 0) at(k, rig.belt, () => ACC.belt_pouches.draw(mb, 0x6a3a22, 0));
  else if (extra === 1) at(k, rig.shoulders, () => ACC.scarf.draw(mb, tint(palette[1], 0.2), 0));
  else at(k, rig.torso, () => ACC.armor_chest.draw(mb, C.steel, 0));
  // level flair
  if (lv >= 10) {
    at(k, rig.shoulders, () => ACC.shoulder_pads.draw(mb, C.gold, lv >= 20 ? 1 : 0));
    at(k, mb.frame(), () => ACC.glow_aura.draw(mb, glow, 1));
  }
  if (lv >= 20) {
    at(k, rig.back, () => ACC.wings.draw(mb, tint(palette[2], 0.65), 0));
    at(k, rig.head, () => mb.add(P.torus(0.12, 4, 18), C.gold, [0, 0, 0], [0.32, 0.32, 0.3], [HALF, 0, 0]), [0, k.hatY + 0.3, 0]);
    at(k, mb.frame(), () => ACC.sparkles.draw(mb, glow, 0));
  }
  return finish(mb);
}
