// Bespoke hero models (owner: heroes agent). buildHeroModel() dispatches here first; heroes without an entry fall
// back to the generic caped-otter hero. Must NOT import from ./defenders (it imports this file) — use ./core, ./otter,
// ./accessories. A builder returns { geometry (non-indexed, attributes position/normal/color), height, muzzle }.
//
// Everything is drawn in "r units" (otter body radius = 1, +X = forward, +Y = up) and scaled by the hero radius.
// The renderer asks for levels 1 / 10 / 20: level 10 adds gear, level 20 adds gold + glow flourishes.
import type * as THREE from 'three';
import type { BuiltModel } from './defenders';
import { MB, P, C, V3, SHAPES, shade, tint, mix, prng } from './core';
import { buildOtter, type Rig, type OtterOpts } from './otter';
import { ACC, WEAPONS } from './accessories';

export type HeroModelBuilder = (radius: number, palette: [number, number, number], level: number) => BuiltModel;

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
interface K { mb: MB; fur: number; outfit: number; accent: number; glow: number; lv: number }

function start(radius: number, palette: [number, number, number], level: number): K {
  const mb = new MB();
  mb.push([0, 0, 0], undefined, radius);
  const lv = level >= 20 ? 20 : level >= 10 ? 10 : 1;
  return { mb, fur: palette[0], outfit: palette[1], accent: palette[2], glow: tint(palette[2], 0.45), lv };
}

function finish(mb: MB): BuiltModel {
  const geometry = mb.geometry();
  const bb = geometry.boundingBox!;
  const height = bb.max.y;
  const m = mb.marks.muzzle ?? [0, height * 0.6, 0];
  return { geometry, height, muzzle: [m[0], m[1], m[2]] };
}

/** Run `fn` inside an absolute frame (+ optional local offset). */
function at(mb: MB, frame: THREE.Matrix4, fn: () => void, p: V3 = [0, 0, 0], r?: V3, s: number | V3 = 1): void {
  mb.pushAbs(frame).push(p, r, s);
  fn();
  mb.pop().pop();
}

function otter(k: K, o: Partial<OtterOpts>): Rig {
  return buildOtter(k.mb, { fur: k.fur, outfit: k.outfit, trim: shade(k.outfit, 0.7), ...o });
}

/** Horizontal ring (axis Y). */
function ringH(mb: MB, c: number, y: number, R: number, thick = 0.05, segs = 20, tube = 0.2): void {
  mb.add(P.torus(tube, 4, segs), c, [0, y, 0], [R, R, thick / tube], [HALF, 0, 0]);
}

/** Shared hero plinth: emblem disc + glowing ring (gold at level 20), like the generic hero. */
function plinth(k: K, disc: number): void {
  const { mb } = k;
  mb.add(P.torus(0.06, 4, 28), k.glow, [0, 0.05, 0], [1.15, 1.15, 1.2], [HALF, 0, 0]);
  mb.add(P.cyl(18), k.lv >= 20 ? C.gold : disc, [0, 0, 0], [1.0, 0.08, 1.0]);
  if (k.lv >= 20) {
    mb.add(P.torus(0.12, 4, 28), C.goldDark, [0, 0.04, 0], [1.0, 1.0, 0.6], [HALF, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.26;
      mb.add(P.octa(), i % 2 ? k.glow : 0xffffff, [Math.cos(a) * 1.0, 0.07, Math.sin(a) * 1.0], 0.07);
    }
  }
}

/** Level-20 flourish: soft aura ring with floating motes + sparkles. */
function legendAura(k: K, c = k.glow): void {
  ACC.glow_aura.draw(k.mb, c, 0);
  ACC.sparkles.draw(k.mb, tint(c, 0.3), 0);
}

function log(mb: MB, a: V3, b: V3, r: number, bark = C.darkWood, cut = 0xd9b27a): void {
  mb.along(P.cyl(8), bark, a, b, r);
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const e = 0.012 / L;
  for (const [p, s] of [[a, -1], [b, 1]] as [V3, number][]) {
    const q: V3 = [p[0] + d[0] * e * s, p[1] + d[1] * e * s, p[2] + d[2] * e * s];
    mb.along(P.cyl(8), cut, p, q, r * 0.86);
  }
}

// ---------------------------------------------------------------------------
// Quill Marshwader — heron lookout (not an otter!)
// ---------------------------------------------------------------------------
function buildQuill(radius: number, palette: [number, number, number], level: number): BuiltModel {
  const k = start(radius, palette, level);
  const { mb, lv } = k;
  const plume = k.fur;
  const plumeD = shade(plume, 0.72);
  const neckC = tint(plume, 0.55);
  const legC = mix(k.accent, 0x5a4a32, 0.45);
  const beakC = k.accent;
  const crest = lv >= 20 ? C.gold : 0x23232b;

  plinth(k, shade(k.outfit, 0.75));
  // perch: a flat mossy stone with a reed clump behind
  mb.add(P.dodeca(), C.stone, [0.02, 0.08, 0], [0.62, 0.14, 0.52]);
  mb.add(P.sphere(8, 4), 0x6f9a48, [-0.1, 0.17, 0.12], [0.34, 0.05, 0.26]);
  const reeds: [number, number, number][] = [[-0.62, 0.55, 1.35], [-0.72, 0.38, 1.6], [-0.55, 0.72, 1.15], [-0.8, 0.6, 1.45]];
  for (const [x, z, h] of reeds) {
    mb.along(P.cyl(5, 0.6, 1), C.darkLeaf, [x, 0.05, z], [x - 0.05, h, z + 0.04], 0.025);
    mb.along(P.cyl(6), 0x6b4022, [x - 0.04, h - 0.32, z + 0.035], [x - 0.05, h - 0.06, z + 0.04], 0.05);
    mb.add(SHAPES.leaf(), C.leaf, [x + 0.08, h * 0.5, z - 0.05], [0.6, 0.6, 0.02], [0.3, 0.4, 1.2]);
  }

  // legs (backward-bending "knee" = ankle), toes forward
  for (const s of [1, -1]) {
    const foot: V3 = [0.06, 0.16, 0.15 * s], knee: V3 = [-0.06, 0.72, 0.13 * s], hip: V3 = [0.0, 1.22, 0.11 * s];
    mb.along(P.cyl(6), legC, foot, knee, 0.04);
    mb.add(P.sphere(6, 4), legC, knee, 0.055);
    mb.along(P.cyl(6), legC, knee, hip, 0.045);
    for (const a of [-0.5, 0, 0.5]) mb.along(P.cyl(4, 0.4, 1), legC, foot, [foot[0] + Math.cos(a) * 0.22, 0.13, foot[2] + Math.sin(a) * 0.2], 0.025);
    mb.along(P.cyl(4, 0.5, 1), legC, foot, [foot[0] - 0.14, 0.13, foot[2]], 0.022);
    if (lv >= 10) mb.add(P.torus(0.3, 4, 10), C.gold, [knee[0] + 0.01, knee[1] + 0.12, knee[2]], [0.055, 0.055, 0.055], [HALF, 0, 0]);
  }

  // body (tilted, tail down), folded wings, tail
  mb.push([-0.05, 1.42, 0], [0, 0, 0.32]);
  mb.add(P.sphere(12, 9), plume, [0, 0, 0], [0.56, 0.36, 0.36]);
  mb.add(P.sphere(10, 7), tint(plume, 0.3), [0.22, -0.08, 0], [0.32, 0.26, 0.3]);
  for (const s of [1, -1]) {
    mb.add(P.sphere(10, 6), plumeD, [-0.1, 0.06, 0.27 * s], [0.56, 0.24, 0.1], [0.12 * s, 0, -0.05]);
    // primary feathers sweeping back past the tail
    for (let i = 0; i < 3; i++) {
      const tipC = lv >= 20 ? (i === 1 ? C.gold : tint(C.gold, 0.35)) : shade(plume, 0.35);
      mb.add(P.sphere(6, 4), tipC, [-0.58 - i * 0.05, -0.06 - i * 0.05, (0.22 - i * 0.04) * s], [0.26, 0.05, 0.07], [0.1 * s, 0.1 * s, -0.15]);
    }
  }
  mb.add(P.sphere(8, 5), plumeD, [-0.6, -0.1, 0], [0.3, 0.07, 0.16], [0, 0, -0.2]);
  mb.pop();
  // shaggy chest plumes
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * 0.07;
    mb.along(P.cone(4), tint(plume, 0.6), [0.36, 1.58, z], [0.42 + (i % 2) * 0.04, 1.2 - (i % 2) * 0.06, z * 1.3], 0.045);
  }

  // S-curved neck
  const neck: V3[] = [[0.3, 1.58, 0], [0.44, 1.82, 0], [0.38, 2.06, 0], [0.42, 2.3, 0], [0.5, 2.48, 0]];
  for (let i = 0; i < neck.length - 1; i++) {
    mb.along(P.cyl(8), neckC, neck[i], neck[i + 1], 0.15 - i * 0.012);
    mb.add(P.sphere(8, 5), neckC, neck[i + 1], 0.148 - i * 0.012);
  }
  // dark neck streaks
  for (let i = 0; i < 4; i++) mb.add(P.sphere(5, 4), shade(plume, 0.5), [0.56 - (i % 2) * 0.03 - i * 0.012, 1.8 + i * 0.13, 0], [0.03, 0.05, 0.03]);

  // head
  const hc: V3 = [0.56, 2.56, 0];
  mb.add(P.sphere(10, 8), neckC, hc, [0.2, 0.16, 0.15]);
  mb.add(P.sphere(8, 6), C.white, [hc[0] + 0.07, hc[1] - 0.04, 0], [0.13, 0.1, 0.13]);
  // black (or gold) crest stripe + trailing plumes
  mb.add(P.sphere(8, 5), crest, [hc[0] - 0.03, hc[1] + 0.09, 0], [0.17, 0.07, 0.1]);
  const plumeLen = lv >= 20 ? 0.62 : 0.44;
  for (const [dz, dy] of (lv >= 20 ? [[0.03, 0.02], [-0.03, -0.02], [0, 0.08]] : [[0.02, 0.02], [-0.02, -0.04]]) as [number, number][]) {
    mb.along(P.cone(5), crest, [hc[0] - 0.1, hc[1] + 0.08, dz], [hc[0] - 0.1 - plumeLen, hc[1] + dy - 0.08, dz * 3], 0.035);
  }
  // eyes
  for (const s of [1, -1]) {
    mb.add(P.sphere(6, 4), 0xffd640, [hc[0] + 0.09, hc[1] + 0.03, 0.12 * s], 0.05);
    mb.add(P.sphere(6, 4), C.pupil, [hc[0] + 0.12, hc[1] + 0.035, 0.14 * s], 0.027);
  }
  // dagger beak
  const b0: V3 = [hc[0] + 0.15, hc[1] - 0.03, 0], b1: V3 = [hc[0] + 0.68, hc[1] - 0.1, 0];
  mb.along(P.cone(6), beakC, b0, b1, 0.075, 0.055);
  mb.along(P.box(), shade(beakC, 0.65), [b0[0] + 0.02, b0[1] - 0.012, 0], [b1[0] - 0.08, b1[1] - 0.003, 0], 0.008, 0.058);
  if (lv >= 20) mb.along(P.cone(6), C.gold, [b1[0] - 0.12, b1[1] + 0.015, 0], b1, 0.022, 0.018);
  mb.mark('muzzle', b1);

  // outfit: lookout's scarf with a trailing tail
  mb.add(P.torus(0.32, 5, 14), k.outfit, [0.33, 1.68, 0], [0.16, 0.16, 0.15], [HALF, 0, 0.5]);
  mb.along(P.box(), shade(k.outfit, 0.85), [0.22, 1.66, 0.1], [-0.18, 1.5, 0.22], 0.08, 0.025);
  mb.along(P.box(), k.outfit, [0.22, 1.66, 0.05], [-0.12, 1.42, 0.12], 0.08, 0.025);
  // satchel on a strap
  mb.along(P.box(), shade(k.outfit, 0.6), [0.32, 1.66, -0.14], [-0.15, 1.18, -0.34], 0.04, 0.02);
  mb.add(P.box(), 0x8a5a32, [-0.12, 1.14, -0.37], [0.22, 0.18, 0.08], [0, 0, 0.3]);
  mb.add(P.box(), 0x6a4022, [-0.1, 1.22, -0.37], [0.24, 0.06, 0.09], [0, 0, 0.3]);

  if (lv >= 10) {
    // reed-spear quiver across the back + brass spyglass
    mb.push([-0.32, 1.62, 0.16], [0.5, 0, 0.75]);
    mb.along(P.cyl(8), 0x7a4a2a, [0, -0.25, 0], [0, 0.32, 0], 0.08);
    mb.add(P.torus(0.25, 4, 8), C.gold, [0, 0.27, 0], [0.085, 0.085, 0.08], [HALF, 0, 0]);
    for (let i = 0; i < 3; i++) {
      mb.along(P.cyl(4), 0x9ab25a, [(i - 1) * 0.04, 0.2, 0], [(i - 1) * 0.06, 0.62, 0], 0.016);
      mb.along(P.cone(4), 0x6b8a2a, [(i - 1) * 0.06, 0.62, 0], [(i - 1) * 0.065, 0.74, 0], 0.03);
    }
    mb.pop();
    mb.along(P.cyl(8), C.goldDark, [-0.02, 1.1, -0.46], [0.24, 1.18, -0.44], 0.04);
    mb.along(P.cyl(8), C.gold, [0.24, 1.18, -0.44], [0.32, 1.2, -0.44], 0.05);
    mb.add(P.sphere(6, 4), C.glass, [0.33, 1.2, -0.44], 0.035);
    // little lookout badge on the scarf
    mb.add(SHAPES.star5(), C.gold, [0.47, 1.64, 0], [0.06, 0.06, 0.02], [0, HALF, 0]);
  }
  if (lv >= 20) {
    // spread golden fan of display plumes on the back + halo
    for (let i = 0; i < 5; i++) {
      const a = -0.7 + i * 0.35;
      mb.push([-0.32, 1.6, 0], [a, 0, 0.9]);
      mb.add(SHAPES.leaf(), i % 2 ? C.gold : tint(k.accent, 0.5), [0, 0.42, 0], [0.5, 0.5, 0.02], [0, HALF, HALF]);
      mb.pop();
    }
    mb.add(P.torus(0.1, 4, 18), C.gold, [hc[0] - 0.04, hc[1] + 0.3, 0], [0.2, 0.2, 0.2], [HALF, 0, 0]);
    legendAura(k);
  }
  return finish(mb);
}

// ---------------------------------------------------------------------------
// Gus Timberlock — beaver engineer
// ---------------------------------------------------------------------------
function nailSpitter(mb: MB, body: number, trim: number): void {
  // compact turret on a tripod: drum with nail barrels sticking out
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    mb.along(P.cyl(4), C.darkMetal, [0, 0.32, 0], [Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26], 0.03);
  }
  mb.add(P.cyl(10), body, [0, 0.42, 0], [0.22, 0.2, 0.22]);
  mb.add(P.hemi(10, 3), shade(body, 0.8), [0, 0.52, 0], [0.22, 0.12, 0.22]);
  ringH(mb, trim, 0.42, 0.225, 0.04, 14);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    mb.along(P.cone(4), C.steel, [Math.cos(a) * 0.2, 0.42, Math.sin(a) * 0.2], [Math.cos(a) * 0.36, 0.42, Math.sin(a) * 0.36], 0.035);
  }
  mb.add(P.sphere(6, 4), C.red, [0, 0.66, 0], 0.04);
}

function buildGus(radius: number, palette: [number, number, number], level: number): BuiltModel {
  const k = start(radius, palette, level);
  const { mb, lv } = k;
  plinth(k, 0x7a5a38);
  // wood-chip ground
  const rnd = prng(911);
  for (let i = 0; i < 10; i++) {
    const a = rnd() * TAU, R = 0.35 + rnd() * 0.5;
    mb.add(P.box(), i % 2 ? 0xd9b27a : 0xb88a52, [Math.cos(a) * R, 0.09, Math.sin(a) * R], [0.1, 0.02, 0.05], [0, rnd() * 3, 0]);
  }
  // logs stacked behind him (grows into a little dam at level 20)
  log(mb, [-0.55, 0.16, -0.75], [0.25, 0.16, -0.95], 0.11);
  log(mb, [-0.6, 0.16, -0.5], [-0.75, 0.16, 0.25], 0.11);
  log(mb, [-0.58, 0.36, -0.55], [-0.15, 0.36, -0.85], 0.1);
  if (lv >= 20) {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * 0.65 + i * 0.22;
      const R = 1.02;
      const p: V3 = [Math.cos(a) * R, 0.15 + (i % 2) * 0.12, Math.sin(a) * R];
      log(mb, [p[0], 0.1, p[2]], [p[0] * 0.97, 0.62 + (i % 2) * 0.12, p[2] * 0.97], 0.09);
    }
  }

  const rig = otter(k, { bulk: 1.12, slim: 1.06, noTail: true, armR: 'wide', armL: 'forward', belly: 0xc9a27a });
  // big flat paddle tail with cross-hatching
  const tailC = mix(shade(k.fur, 0.55), 0x3a3038, 0.35);
  mb.add(P.sphere(10, 5), tailC, [-0.92, 0.13, 0], [0.48, 0.08, 0.3], [0, 0, 0.1]);
  for (let i = -2; i <= 2; i++) {
    mb.add(P.box(), tint(tailC, 0.18), [-0.92 + i * 0.12, 0.2 + i * -0.012, 0], [0.012, 0.012, 0.42], [0, 0.5, 0.1]);
    mb.add(P.box(), tint(tailC, 0.18), [-0.92 + i * 0.12, 0.2 + i * -0.012, 0], [0.012, 0.012, 0.42], [0, -0.5, 0.1]);
  }
  // buck teeth
  at(mb, rig.face, () => {
    for (const s of [1, -1]) mb.add(P.box(), 0xfffaf0, [0.43, -0.2, 0.034 * s], [0.035, 0.1, 0.058]);
  });
  // overall bib + straps + buttons
  at(mb, rig.chest, () => {
    mb.add(P.box(), k.outfit, [-0.01, 0.06, 0], [0.06, 0.3, 0.4]);
    mb.add(P.box(), shade(k.outfit, 0.8), [0.025, 0.08, 0], [0.02, 0.1, 0.16]);
    for (const s of [1, -1]) {
      mb.add(P.cyl(8), C.gold, [0.03, 0.18, 0.15 * s], [0.035, 0.02, 0.035], [0, 0, HALF]);
      mb.along(P.box(), shade(k.outfit, 0.75), [0.0, 0.2, 0.15 * s], [-0.45, 0.32, 0.16 * s], 0.05, 0.08);
    }
  });
  // hard hat
  at(mb, rig.head, () => {
    mb.add(P.hemi(12, 4), k.accent, [-0.04, -0.12, 0], [0.38, 0.3, 0.39]);
    mb.add(P.cyl(14), shade(k.accent, 0.85), [0.0, -0.11, 0], [0.44, 0.03, 0.42]);
    mb.add(P.box(), tint(k.accent, 0.25), [-0.04, 0.16, 0], [0.42, 0.06, 0.08]);
    if (lv >= 10) {
      mb.along(P.cyl(10), C.darkMetal, [0.28, 0.0, 0], [0.38, 0.02, 0], 0.07);
      mb.along(P.cyl(10), 0xfff6c0, [0.38, 0.02, 0], [0.395, 0.022, 0], 0.058);
    }
    if (lv >= 20) {
      ringH(mb, C.gold, -0.06, 0.38, 0.05, 16);
      mb.add(SHAPES.star5(), C.gold, [0.22, 0.04, 0.24], [0.08, 0.08, 0.02], [0.4, -0.6, 0]);
    }
  });
  // pencil behind the ear
  at(mb, rig.face, () => {
    mb.along(P.cyl(6), 0xf2c94c, [-0.2, 0.25, 0.3], [0.12, 0.33, 0.38], 0.022);
    mb.along(P.cone(6), 0xe8c8a0, [0.12, 0.33, 0.38], [0.18, 0.345, 0.395], 0.022);
  });
  // hammer raised in the right hand
  at(mb, rig.handR, () => {
    delete mb.marks.wtip;
    WEAPONS.weapon_hammer(mb, lv >= 20 ? C.gold : C.steel);
    if (mb.marks.wtip) mb.marks.muzzle = mb.marks.wtip;
  }, [0, 0, 0], [0.35, 0, 0.1], 1.1);
  // blueprint roll in the left hand
  at(mb, rig.handL, () => {
    mb.along(P.cyl(10), 0x4a8ad8, [-0.05, -0.05, -0.24], [0.05, 0.08, 0.24], 0.07);
    mb.along(P.cyl(10), 0xe8f2ff, [0.05, 0.08, 0.24], [0.055, 0.087, 0.255], 0.06);
  });

  if (lv >= 10) {
    at(mb, rig.belt, () => ACC.belt_pouches.draw(mb, 0x8a5a32, 0));
    // the nail-spitter he built, beside him
    mb.push([0.42, 0.06, 0.78], [0, -0.6, 0], 0.95);
    nailSpitter(mb, shade(k.outfit, 0.9), k.accent);
    mb.pop();
    // tape measure on the belt
    at(mb, rig.belt, () => { mb.add(P.cyl(10), k.accent, [0.1, -0.02, -0.52], [0.09, 0.05, 0.09], [HALF, 0, 0]); });
  }
  if (lv >= 20) legendAura(k);
  return finish(mb);
}

// ---------------------------------------------------------------------------
// Hettie Sett — badger brawler
// ---------------------------------------------------------------------------
function buildHettie(radius: number, palette: [number, number, number], level: number): BuiltModel {
  const k = start(radius, palette, level);
  const { mb, lv } = k;
  const white = 0xf1ede4;
  plinth(k, 0x6a5038);
  // churned-up dirt and clods
  mb.add(P.sphere(12, 4), 0x7a5a3a, [0, 0.06, 0], [0.8, 0.07, 0.78]);
  const rnd = prng(4242);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * TAU, R = 0.55 + rnd() * 0.4;
    mb.add(P.dodeca(), i % 3 ? 0x6a4a2c : 0x8a6a44, [Math.cos(a) * R, 0.1, Math.sin(a) * R], 0.05 + rnd() * 0.06);
  }
  if (lv >= 20) {
    // ground cracks from her slams
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.3;
      mb.along(P.box(), 0x2a1a12, [Math.cos(a) * 0.55, 0.095, Math.sin(a) * 0.55], [Math.cos(a + 0.12) * 1.0, 0.095, Math.sin(a + 0.12) * 1.0], 0.03, 0.01);
      mb.add(P.dodeca(), 0x8a847c, [Math.cos(a + 0.2) * 0.95, 0.5 + (i % 3) * 0.25, Math.sin(a + 0.2) * 0.95], 0.06);
    }
  }

  const rig = otter(k, { bulk: 1.22, slim: 1.1, noTail: true, armR: 'wide', armL: 'forward', belly: 0xd8d2c4 });
  // badger face: white crown stripe + white cheeks, dark eye bands are the fur itself
  at(mb, rig.face, () => {
    mb.add(P.sphere(10, 7), white, [0.02, 0.02, 0], [0.432, 0.392, 0.11]);
    for (const s of [1, -1]) {
      mb.add(P.sphere(8, 6), white, [0.17, -0.13, 0.25 * s], [0.22, 0.16, 0.17]);
      mb.add(P.sphere(6, 4), white, [-0.04, 0.3, 0.33 * s], [0.07, 0.055, 0.05]); // ear rims
    }
    // headband with trailing ties
    mb.add(P.torus(0.16, 4, 16), k.outfit, [0, 0.14, 0], [0.39, 0.39, 0.39], [HALF, 0, -0.12]);
    mb.along(P.box(), k.outfit, [-0.42, 0.12, 0.05], [-0.68, -0.1, 0.16], 0.07, 0.02);
    mb.along(P.box(), shade(k.outfit, 0.8), [-0.42, 0.12, -0.05], [-0.66, -0.04, -0.2], 0.07, 0.02);
  });
  // stubby bushy tail
  mb.add(P.sphere(8, 6), shade(k.fur, 0.85), [-0.62, 0.38, 0], [0.2, 0.13, 0.16], [0, 0, 0.5]);
  mb.add(P.sphere(6, 4), tint(k.fur, 0.25), [-0.75, 0.46, 0], [0.09, 0.07, 0.09]);
  // singlet straps + gloves
  at(mb, rig.chest, () => {
    for (const s of [1, -1]) mb.along(P.box(), shade(k.outfit, 0.85), [0.02, 0.0, 0.2 * s], [-0.25, 0.32, 0.26 * s], 0.07, 0.04);
    mb.add(SHAPES.heart(), k.accent, [0.045, -0.05, 0], [0.18, 0.18, 0.03], [0, HALF, 0]);
  });
  for (const hand of [rig.handR, rig.handL]) at(mb, hand, () => ACC.gauntlets.draw(mb, 0x6a3a22, 0), [0, 0, 0], undefined, 0.85);
  // the trusty shovel, raised to slam (blade high)
  at(mb, rig.handR, () => {
    const metal = lv >= 20 ? C.gold : C.steel;
    const bot: V3 = [0.12, -0.38, 0], top: V3 = [-0.18, 0.78, 0];
    mb.along(P.cyl(6), lv >= 20 ? C.darkWood : C.wood, bot, top, 0.045);
    mb.add(P.torus(0.25, 4, 10), C.darkWood, [bot[0] + 0.03, bot[1] - 0.1, 0], [0.09, 0.09, 0.09]);
    mb.push([top[0] - 0.05, top[1] + 0.2, 0], [0, 0, 0.25]);
    mb.add(P.box(), metal, [0, 0, 0], [0.05, 0.4, 0.32]);
    mb.add(P.cone(4), metal, [0, 0.26, 0], [0.23, 0.14, 0.035], [0, HALF / 2, 0]);
    mb.add(P.box(), shade(metal, 0.75), [0, -0.2, 0], [0.07, 0.05, 0.3]);
    mb.mark('muzzle', [0, 0.25, 0]);
    // dents & a sticking plaster
    mb.add(P.box(), 0xf0c8a0, [0.03, 0.05, 0.06], [0.01, 0.06, 0.16], [0.6, 0, 0]);
    mb.pop();
  }, [0, 0, 0], [0.5, 0, 0]);

  if (lv >= 10) {
    // leather pauldron with studs, spiked wristbands, big belt buckle
    at(mb, rig.shoulders, () => {
      mb.add(P.hemi(8, 3), 0x7a4426, [0.0, -0.06, -0.42], [0.26, 0.2, 0.24], [-0.55, 0, 0]);
      for (let i = 0; i < 3; i++) mb.along(P.cone(4), C.steel, [-0.08 + i * 0.08, 0.06, -0.48], [-0.08 + i * 0.08, 0.18, -0.56], 0.04);
    });
    at(mb, rig.belt, () => {
      ringH(mb, 0x4a2a1a, 0.02, 0.47, 0.07, 18);
      mb.add(P.box(), C.goldDark, [0.48, 0.02, 0], [0.05, 0.14, 0.16]);
    });
  }
  if (lv >= 20) {
    // champion's belt
    at(mb, rig.belt, () => {
      ringH(mb, C.gold, 0.02, 0.48, 0.1, 20);
      mb.add(P.cyl(12), C.gold, [0.5, 0.02, 0], [0.17, 0.05, 0.17], [0, 0, HALF]);
      mb.add(P.cyl(12), C.red, [0.53, 0.02, 0], [0.11, 0.02, 0.11], [0, 0, HALF]);
      mb.add(SHAPES.star5(), 0xffffff, [0.545, 0.02, 0], [0.07, 0.07, 0.015], [0, HALF, 0]);
    });
    legendAura(k, tint(k.accent, 0.3));
  }
  return finish(mb);
}

// ---------------------------------------------------------------------------
// Ingrid Cloudmere — storm-chasing meteorologist otter
// ---------------------------------------------------------------------------
function anemometer(mb: MB, c: number): void {
  mb.along(P.cyl(5), C.darkMetal, [0, 0, 0], [0, 0.55, 0], 0.025);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    const t: V3 = [Math.cos(a) * 0.22, 0.58, Math.sin(a) * 0.22];
    mb.along(P.cyl(4), C.metal, [0, 0.58, 0], t, 0.015);
    mb.add(P.hemi(8, 3), c, t, [0.07, 0.07, 0.07], [0, -a, HALF]);
  }
  mb.add(P.sphere(6, 4), c, [0, 0.6, 0], 0.035);
}

function buildIngrid(radius: number, palette: [number, number, number], level: number): BuiltModel {
  const k = start(radius, palette, level);
  const { mb, lv } = k;
  plinth(k, 0x5a6a78);
  // puddle + tripod weather station beside her
  mb.add(P.cyl(16), 0x7ab0d8, [0.45, 0.085, 0.45], [0.38, 0.01, 0.28]);
  mb.push([-0.55, 0.06, 0.62]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    mb.along(P.cyl(4), C.darkMetal, [0, 0.7, 0], [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], 0.02);
  }
  mb.add(P.box(), 0xeeeeea, [0, 0.72, 0], [0.18, 0.12, 0.16]);
  mb.push([0, 0.78, 0]); anemometer(mb, k.accent); mb.pop();
  mb.pop();

  const rig = otter(k, { armR: 'forward', armL: 'hold', slim: 1.0 });
  // long raincoat skirt + collar + toggles
  mb.add(P.cyl(14, 0.48, 0.6, true), k.outfit, [0, 0.36, 0], [1, 0.42, 1]);
  mb.add(P.inv(P.cyl(14, 0.48, 0.6, true)), shade(k.outfit, 0.7), [0, 0.36, 0], [0.98, 0.42, 0.98]);
  ringH(mb, lv >= 20 ? C.gold : shade(k.outfit, 0.8), 0.16, 0.6, 0.05, 20);
  at(mb, rig.shoulders, () => mb.add(P.torus(0.32, 5, 14), shade(k.outfit, 0.9), [0, -0.02, 0], [0.36, 0.36, 0.38], [HALF, 0, 0]));
  at(mb, rig.chest, () => {
    for (let i = 0; i < 3; i++) mb.add(P.box(), 0x3a2a22, [0.05, 0.12 - i * 0.18, 0], [0.04, 0.03, 0.1]);
    if (lv >= 10) {
      // barometer dial
      mb.add(P.cyl(12), C.goldDark, [0.06, 0.08, -0.2], [0.11, 0.03, 0.11], [0, 0, HALF]);
      mb.add(P.cyl(12), 0xfaf6ea, [0.08, 0.08, -0.2], [0.09, 0.01, 0.09], [0, 0, HALF]);
      mb.add(P.box(), C.red, [0.09, 0.11, -0.19], [0.005, 0.07, 0.012], [0.6, 0, 0]);
    }
  });
  // sou'wester rain hat with goggles
  at(mb, rig.head, () => {
    mb.add(P.hemi(12, 4), k.outfit, [0, -0.16, 0], [0.44, 0.32, 0.44]);
    mb.push([-0.06, -0.15, 0], [0, 0, 0.16]);
    mb.add(P.cyl(16), shade(k.outfit, 0.88), [0, 0, 0], [0.62, 0.03, 0.56]);
    mb.pop();
    for (const s of [1, -1]) {
      mb.along(P.cyl(10, 1, 1, true), C.goldDark, [0.3, 0.0, 0.13 * s], [0.38, 0.03, 0.14 * s], 0.08);
      mb.along(P.cyl(10), C.glass, [0.32, 0.01, 0.13 * s], [0.375, 0.025, 0.14 * s], 0.068);
    }
    mb.add(P.torus(0.15, 4, 14), 0x5a3a22, [0, -0.02, 0], [0.42, 0.42, 0.2], [HALF, 0, 0]);
  });
  // instrument backpack with an aerial
  at(mb, rig.back, () => {
    mb.add(P.box(), 0x4a5560, [-0.16, 0.0, 0], [0.26, 0.42, 0.44]);
    mb.add(P.box(), k.accent, [-0.3, 0.06, 0], [0.02, 0.1, 0.3]);
    for (let i = 0; i < 3; i++) mb.add(P.sphere(5, 4), [C.red, 0x4fe04a, 0xffd23a][i], [-0.3, -0.1, -0.12 + i * 0.12], 0.025);
    mb.along(P.cyl(4), C.metal, [-0.2, 0.2, 0.15], [-0.32, 0.9, 0.2], 0.015);
    mb.add(P.sphere(5, 4), C.red, [-0.32, 0.92, 0.2], 0.035);
    if (lv >= 10) {
      // lightning rod + its own little storm cloud
      mb.along(P.cyl(5), C.goldDark, [-0.2, 0.2, -0.12], [-0.2, 1.05, -0.12], 0.025);
      mb.along(P.cone(5), C.gold, [-0.2, 1.05, -0.12], [-0.2, 1.2, -0.12], 0.03);
      mb.push([-0.2, 1.05, -0.12], undefined, 0.85);
      ACC.storm_cloud.draw(mb, lv >= 20 ? 0x8a8fb0 : 0x6a7280, 0);
      mb.pop();
    }
  });
  // bolt caster: tube with copper coils and a charged prong
  at(mb, rig.handR, () => {
    const metal = 0x5a6470;
    mb.along(P.cyl(10), metal, [-0.35, 0.08, 0], [0.45, 0.08, 0], 0.09);
    mb.add(P.box(), 0x3a2a22, [-0.1, -0.06, 0], [0.08, 0.2, 0.07]);
    for (let i = 0; i < 4; i++) mb.add(P.torus(0.3, 4, 12), lv >= 20 ? C.gold : 0xc2723a, [-0.2 + i * 0.16, 0.08, 0], [0.11, 0.11, 0.11], [0, HALF, 0]);
    mb.along(P.cyl(6), C.steel, [0.45, 0.08, 0], [0.62, 0.08, 0], 0.035);
    for (const s of [1, -1]) mb.along(P.cone(4), C.steel, [0.58, 0.08, 0.04 * s], [0.74, 0.08, 0.07 * s], 0.025);
    mb.add(P.icosa(), k.accent, [0.7, 0.08, 0], 0.07);
    mb.add(P.sphere(6, 4), tint(k.accent, 0.7), [0.7, 0.08, 0], 0.045);
    mb.mark('muzzle', [0.74, 0.08, 0]);
  }, [0, 0, 0], undefined, 1.1);
  // clipboard of scribbled readings
  at(mb, rig.handL, () => {
    mb.add(P.box(), 0x9a6233, [0.06, 0.12, -0.04], [0.04, 0.34, 0.26], [0.2, 0, -0.25]);
    mb.add(P.box(), 0xfaf6ea, [0.085, 0.11, -0.04], [0.02, 0.28, 0.22], [0.2, 0, -0.25]);
    mb.add(P.box(), C.metal, [0.08, 0.27, -0.01], [0.03, 0.04, 0.1], [0.2, 0, -0.25]);
  });
  if (lv >= 20) {
    // ring of crackling bolts
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.2;
      mb.add(SHAPES.bolt(), i % 2 ? k.accent : 0xfff3a0, [Math.cos(a) * 0.95, 0.9 + (i % 3) * 0.3, Math.sin(a) * 0.95], [0.3, 0.42, 0.04], [0, -a + HALF, 0.2]);
    }
    legendAura(k);
  }
  return finish(mb);
}

export const HERO_MODELS: Record<string, HeroModelBuilder> = {
  quill: buildQuill,
  gus: buildGus,
  hettie: buildHettie,
  ingrid: buildIngrid,
};
