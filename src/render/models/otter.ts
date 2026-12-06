// The otter rig (owner: models agent). Built in "r units" (body radius = 1), facing +X, standing on y = 0.
import * as THREE from 'three';
import { MB, P, C, V3, ellPt, shade, tint } from './core';

export type ArmPose = 'hold' | 'forward' | 'up' | 'down' | 'wide' | 'reach';

export interface OtterOpts {
  fur: number;
  belly?: number;
  /** Shirt/vest colour (omit for bare otter). */
  outfit?: number;
  /** Trim colour for the shirt hem. */
  trim?: number;
  slim?: number;
  armR?: ArmPose;
  armL?: ArmPose;
  /** Hide legs (e.g. inside a hatch). */
  noLegs?: boolean;
  noTail?: boolean;
  /** Bigger, chunkier otter (prism titan). */
  bulk?: number;
}

/** Anchor frames (absolute, in root space). Local +X = otter forward. */
export interface Rig {
  head: THREE.Matrix4;      // top of head
  face: THREE.Matrix4;      // head centre
  shoulders: THREE.Matrix4; // neck / shoulder line centre
  torso: THREE.Matrix4;     // body centre
  chest: THREE.Matrix4;     // front surface of chest
  back: THREE.Matrix4;      // back surface (upper)
  belt: THREE.Matrix4;      // waist centre
  handR: THREE.Matrix4;
  handL: THREE.Matrix4;
  tail: THREE.Matrix4;
  base: THREE.Matrix4;      // ground under the otter
}

const HEAD_C: V3 = [0.05, 1.58, 0];
const HEAD_A: V3 = [0.42, 0.38, 0.42];

function handPos(pose: ArmPose, side: 1 | -1): V3 {
  switch (pose) {
    case 'forward': return [0.62, 1.0, 0.3 * side];
    case 'up': return [0.32, 1.32, 0.5 * side];
    case 'down': return [0.08, 0.6, 0.52 * side];
    case 'wide': return [0.2, 1.0, 0.72 * side];
    case 'reach': return [0.66, 1.18, 0.2 * side];
    default: return [0.44, 0.86, 0.42 * side];
  }
}

export function buildOtter(mb: MB, o: OtterOpts): Rig {
  const fur = o.fur;
  const furD = shade(fur, 0.78);
  const belly = o.belly ?? C.cream;
  const sl = o.slim ?? 1;
  const bk = o.bulk ?? 1;
  const sph = P.sphere(10, 8);
  const sphM = P.sphere(8, 6);
  const sphS = P.sphere(6, 4);

  // legs / feet
  if (!o.noLegs) {
    for (const s of [1, -1]) {
      mb.add(P.sphere(7, 5), furD, [0.14, 0.12, 0.22 * s * bk], [0.21 * bk, 0.13, 0.15 * bk]);
    }
  }
  // body
  const bodyA: V3 = [0.46 * sl * bk, 0.6, 0.44 * sl * bk];
  mb.add(sph, fur, [0, 0.72, 0], bodyA);
  mb.add(sphM, belly, [0.2 * bk, 0.72, 0], [0.3 * sl * bk, 0.45, 0.33 * sl * bk]);
  if (o.outfit !== undefined) {
    mb.add(P.cyl(10, 0.405 * sl * bk, 0.475 * sl * bk), o.outfit, [0, 0.76, 0], [1, 0.58, 1]);
    if (o.trim !== undefined) mb.add(P.torus(0.22, 4, 12), o.trim, [0, 0.48, 0], [0.47 * sl * bk, 0.47 * sl * bk, 0.24], [Math.PI / 2, 0, 0]);
  }
  // head
  const hc = HEAD_C, ha: V3 = [HEAD_A[0] * bk, HEAD_A[1] * bk, HEAD_A[2] * bk];
  const hcy: V3 = [hc[0], 0.72 + 0.86 * (bk > 1 ? 1.04 : 1), hc[2]];
  mb.add(P.sphere(12, 9), fur, hcy, ha);
  // muzzle + nose
  mb.add(sphM, belly, ellPt(hcy, ha, 0, -0.22, -0.12), [0.17 * bk, 0.13 * bk, 0.22 * bk]);
  mb.add(sphS, C.nose, ellPt(hcy, ha, 0, -0.06, 0.07), [0.07, 0.05, 0.085]);
  // eyes (above-front so they read from the tilted camera)
  for (const s of [1, -1]) {
    const ep = ellPt(hcy, ha, 0.5 * s, 0.32, -0.05);
    mb.add(sphS, C.white, ep, 0.09 * bk);
    const pp = ellPt(hcy, ha, 0.5 * s, 0.35, 0.02);
    mb.add(sphS, C.pupil, pp, [0.05 * bk, 0.06 * bk, 0.05 * bk]);
    // ears
    mb.add(sphS, furD, ellPt(hcy, ha, 1.75 * s, 0.62, 0), [0.1 * bk, 0.085 * bk, 0.07 * bk]);
    // whiskers
    const wb = ellPt(hcy, ha, 0.38 * s, -0.25, -0.02);
    mb.along(P.box(), tint(belly, 0.3), wb, [wb[0] + 0.04, wb[1] + 0.03, wb[2] + 0.24 * s], 0.018, 0.012);
    mb.along(P.box(), tint(belly, 0.3), wb, [wb[0] - 0.02, wb[1] - 0.04, wb[2] + 0.22 * s], 0.018, 0.012);
  }
  // arms + hands
  const shoulderY = 1.12;
  const hR = handPos(o.armR ?? 'hold', 1);
  const hL = handPos(o.armL ?? 'hold', -1);
  for (const [h, s] of [[hR, 1], [hL, -1]] as [V3, number][]) {
    const sh: V3 = [0.06, shoulderY, 0.38 * s * sl * bk];
    const hp: V3 = [h[0], h[1], h[2] * bk];
    mb.along(P.cyl(6), fur, sh, hp, 0.1 * bk);
    mb.add(sphS, furD, hp, 0.11 * bk);
  }
  // tail (flat paddle)
  if (!o.noTail) mb.add(P.sphere(8, 5), furD, [-0.66, 0.11, 0], [0.46, 0.065, 0.2 * bk], [0, 0, 0.14]);

  const headTop = hcy[1] + ha[1];
  return {
    head: mb.frame([hcy[0], headTop, 0], undefined, bk),
    face: mb.frame(hcy, undefined, bk),
    shoulders: mb.frame([0.04, shoulderY + 0.04, 0], undefined, [bk, 1, bk]),
    torso: mb.frame([0, 0.78, 0], undefined, [sl * bk, 1, sl * bk]),
    chest: mb.frame([0.4 * sl * bk, 0.9, 0]),
    back: mb.frame([-0.4 * sl * bk, 0.92, 0]),
    belt: mb.frame([0, 0.52, 0], undefined, [sl * bk, 1, sl * bk]),
    handR: mb.frame([hR[0], hR[1], hR[2] * bk]),
    handL: mb.frame([hL[0], hL[1], hL[2] * bk]),
    tail: mb.frame([-0.98, 0.16, 0]),
    base: mb.frame(),
  };
}
