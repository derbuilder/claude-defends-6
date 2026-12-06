// Accessory library (owner: models agent). Each accessory draws in its anchor's local frame
// (otter "r units": body radius 1, head radius ~0.42, +X forward, +Y up, +Z = otter's right).
import * as THREE from 'three';
import { MB, P, C, V3, SHAPES, shade, tint, mix, prng } from './core';

export type Slot =
  | 'hat' | 'face' | 'shoulders' | 'torso' | 'chest' | 'back' | 'belt' | 'hands' | 'weapon' | 'scope'
  | 'tail' | 'base' | 'aura' | 'above' | 'mount';

export interface AccDef {
  slot: Slot;
  /** Default colour when the upgrade does not give one: hex or a palette role. */
  def: number | 'outfit' | 'accent' | 'trim';
  /** Draw at the anchor; `n` = how many of this id were already attached. Hats return their height. */
  draw: (mb: MB, c: number, n: number) => number | void;
}

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const sphS = () => P.sphere(6, 4);
const sphM = () => P.sphere(8, 6);

function ringH(mb: MB, c: number, y: number, R: number, thick = 0.05, segs = 16, tube = 0.2): void {
  // horizontal ring (axis Y) of radius R, tube radius ≈ thick
  mb.add(P.torus(tube, 4, segs), c, [0, y, 0], [R, R, thick / tube], [HALF, 0, 0]);
}

// ---------------------------------------------------------------------------
// Weapons (hand frame). Each marks 'wtip' (muzzle).
// ---------------------------------------------------------------------------
function dart(mb: MB, c: number): void {
  mb.along(P.cyl(5), C.wood, [-0.22, 0.02, 0], [0.36, 0.02, 0], 0.028);
  mb.along(P.cone(5), C.steel, [0.36, 0.02, 0], [0.58, 0.02, 0], 0.055);
  mb.add(P.box(), c, [-0.17, 0.02, 0], [0.15, 0.13, 0.012]);
  mb.add(P.box(), c, [-0.17, 0.02, 0], [0.15, 0.012, 0.13]);
  mb.mark('wtip', [0.58, 0.02, 0]);
}

export const WEAPONS: Record<string, (mb: MB, c: number) => void> = {
  weapon_dart: dart,
  weapon_triple: (mb, c) => {
    for (const a of [-0.28, 0, 0.28]) { mb.push([0, a === 0 ? 0.04 : 0, 0], [0, a, 0]); dart(mb, c); mb.pop(); }
    mb.mark('wtip', [0.6, 0.04, 0]);
  },
  weapon_launcher: (mb, c) => {
    const y = 0.34, z = -0.1;
    mb.along(P.cyl(10), c, [-0.62, y, z], [0.46, y, z], 0.12);
    mb.along(P.cyl(10, 1, 0.7), shade(c, 0.6), [-0.75, y, z], [-0.62, y, z], 0.15);
    mb.add(P.torus(0.25, 4, 12), C.darkMetal, [0.46, y, z], [0.13, 0.13, 0.15], [0, HALF, 0]);
    mb.add(P.box(), C.darkMetal, [0.02, y + 0.16, z], [0.14, 0.08, 0.06]);
    mb.along(P.box(), C.darkMetal, [0.0, y - 0.1, z], [0.0, 0, 0], 0.06, 0.05);
    mb.mark('wtip', [0.5, y, z]);
  },
  weapon_big: (mb, c) => {
    mb.along(P.cyl(6), C.wood, [-0.55, -0.02, 0], [0.75, 0.12, 0], 0.045);
    mb.add(P.torus(0.3, 4, 8), C.gold, [0.72, 0.115, 0], [0.07, 0.07, 0.07], [0, HALF, 0]);
    mb.along(P.cone(4), c, [0.74, 0.12, 0], [1.1, 0.16, 0], 0.13, 0.04);
    mb.mark('wtip', [1.1, 0.16, 0]);
  },
  weapon_glaive: (mb, c) => {
    mb.along(P.cyl(6), C.darkWood, [-0.15, 0, 0], [0.22, 0.03, 0], 0.035);
    mb.add(SHAPES.crescent(), c, [0.48, 0.05, 0], [0.3, 0.3, 0.035], [HALF, 0, 0]);
    mb.add(P.sphere(6, 4), C.gold, [0.22, 0.03, 0], 0.06);
    mb.mark('wtip', [0.78, 0.05, 0]);
  },
  weapon_staff: (mb, c) => {
    mb.along(P.cyl(6, 0.8, 1), C.darkWood, [0, -0.72, 0], [0, 0.86, 0], 0.045);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      mb.along(P.cone(4), C.goldDark, [0, 0.82, 0], [Math.cos(a) * 0.14, 1.08, Math.sin(a) * 0.14], 0.035);
    }
    mb.add(P.icosa(), c, [0, 1.0, 0], 0.13);
    mb.add(sphS(), tint(c, 0.6), [0, 1.0, 0], 0.075);
    mb.mark('wtip', [0, 1.0, 0]);
  },
  weapon_katana: (mb, c) => {
    mb.along(P.cyl(6), c, [-0.26, 0, 0], [0, 0, 0], 0.035);
    mb.along(P.cyl(8), C.gold, [0, 0, 0], [0.03, 0.003, 0], 0.085);
    mb.along(P.box(), C.steel, [0.03, 0.004, 0], [0.88, 0.1, 0], 0.07, 0.018);
    mb.along(P.cone(4), C.steel, [0.88, 0.1, 0], [0.98, 0.125, 0], 0.035, 0.012);
    mb.mark('wtip', [0.98, 0.12, 0]);
  },
  weapon_rifle: (mb, c) => {
    mb.add(P.box(), C.wood, [-0.3, 0.0, 0], [0.28, 0.13, 0.07]);
    mb.add(P.box(), C.darkMetal, [0.02, 0.06, 0], [0.4, 0.1, 0.08]);
    mb.add(P.box(), c, [0.06, 0.12, 0], [0.12, 0.03, 0.085]);
    mb.along(P.cyl(6), C.darkMetal, [0.2, 0.08, 0], [1.22, 0.08, 0], 0.03);
    mb.along(P.cyl(6), C.black, [1.18, 0.08, 0], [1.3, 0.08, 0], 0.045);
    mb.mark('wtip', [1.3, 0.08, 0]);
  },
  weapon_scope: (mb, c) => {
    mb.along(P.cyl(8), C.black, [-0.05, 0.22, 0], [0.38, 0.22, 0], 0.055);
    mb.along(P.cyl(8), c, [0.36, 0.22, 0], [0.42, 0.22, 0], 0.075);
    mb.along(P.cyl(8), c, [-0.1, 0.22, 0], [-0.05, 0.22, 0], 0.07);
    mb.add(P.box(), C.darkMetal, [0.16, 0.15, 0], [0.06, 0.08, 0.04]);
  },
  weapon_minigun: (mb, c) => {
    mb.along(P.cyl(10), c, [-0.2, 0.06, 0], [0.25, 0.06, 0], 0.15);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      mb.along(P.cyl(5), C.darkMetal, [0.25, 0.06 + Math.cos(a) * 0.075, Math.sin(a) * 0.075], [0.88, 0.06 + Math.cos(a) * 0.075, Math.sin(a) * 0.075], 0.026);
    }
    mb.add(P.torus(0.25, 4, 12), C.darkMetal, [0.82, 0.06, 0], [0.11, 0.11, 0.1], [0, HALF, 0]);
    mb.add(P.box(), shade(c, 0.6), [-0.05, -0.12, 0], [0.12, 0.2, 0.07]);
    mb.mark('wtip', [0.9, 0.06, 0]);
  },
  weapon_cannon: (mb, c) => {
    mb.along(P.cyl(10, 0.85, 1), C.darkMetal, [-0.28, 0.12, 0], [0.52, 0.12, 0], 0.16);
    mb.add(P.torus(0.3, 4, 12), C.darkMetal, [0.5, 0.12, 0], [0.16, 0.16, 0.16], [0, HALF, 0]);
    mb.add(P.torus(0.25, 4, 12), c, [0.05, 0.12, 0], [0.17, 0.17, 0.12], [0, HALF, 0]);
    mb.add(sphM(), C.darkMetal, [-0.3, 0.12, 0], 0.13);
    mb.mark('wtip', [0.55, 0.12, 0]);
  },
  weapon_flask: (mb, c) => {
    mb.add(sphM(), c, [0.06, 0.1, 0], 0.14);
    mb.along(P.cyl(6), tint(C.glass, 0.3), [0.06, 0.2, 0], [0.06, 0.34, 0], 0.05);
    mb.along(P.cyl(6), C.wood, [0.06, 0.34, 0], [0.06, 0.4, 0], 0.055);
    mb.add(sphS(), tint(c, 0.6), [0.14, 0.18, 0.04], 0.035);
    mb.mark('wtip', [0.06, 0.4, 0]);
  },
  weapon_bow: (mb, c) => {
    mb.add(P.torus(0.07, 4, 10, Math.PI), c, [-0.05, 0.12, 0], [0.55, 0.55, 0.6], [0, 0, -HALF]);
    mb.along(P.box(), C.white, [-0.05, 0.67, 0], [-0.05, -0.43, 0], 0.012, 0.012);
    mb.along(P.cyl(5), C.wood, [-0.1, 0.12, 0], [0.55, 0.12, 0], 0.02);
    mb.along(P.cone(4), C.steel, [0.55, 0.12, 0], [0.65, 0.12, 0], 0.04);
    mb.mark('wtip', [0.65, 0.12, 0]);
  },
  weapon_hammer: (mb, c) => {
    mb.push([0, 0, 0], [0, 0, -0.45]);
    mb.along(P.cyl(6), C.wood, [0, -0.3, 0], [0, 0.6, 0], 0.045);
    mb.add(P.box(), c, [0, 0.64, 0], [0.24, 0.2, 0.42], [HALF, 0, 0]);
    mb.add(P.box(), shade(c, 0.7), [0, 0.64, 0.23], [0.22, 0.18, 0.05]);
    mb.add(P.box(), shade(c, 0.7), [0, 0.64, -0.23], [0.22, 0.18, 0.05]);
    mb.mark('wtip', [0, 0.64, 0]);
    mb.pop();
  },
};

// ---------------------------------------------------------------------------
// Full accessory table
// ---------------------------------------------------------------------------
const W = (fn: (mb: MB, c: number) => void): AccDef['draw'] => (mb, c) => fn(mb, c);

export const ACC: Record<string, AccDef> = {
  // ---- head (origin = top of head) ----
  hat_cap: { slot: 'hat', def: 'outfit', draw: (mb, c) => {
    mb.add(P.hemi(10, 4), c, [0, -0.13, 0], [0.4, 0.27, 0.4]);
    mb.add(P.cyl(10), shade(c, 0.75), [0.3, -0.12, 0], [0.25, 0.035, 0.27]);
    mb.add(sphS(), tint(c, 0.4), [0, 0.15, 0], 0.05);
    return 0.17;
  } },
  hat_helmet: { slot: 'hat', def: 0x5f7a3a, draw: (mb, c) => {
    mb.add(P.hemi(10, 4), c, [0, -0.2, 0], [0.47, 0.37, 0.47]);
    ringH(mb, shade(c, 0.7), -0.19, 0.47, 0.05, 14);
    mb.add(P.box(), shade(c, 0.8), [0, 0.15, 0], [0.55, 0.06, 0.07]);
    return 0.2;
  } },
  hat_wizard: { slot: 'hat', def: 'outfit', draw: (mb, c) => {
    mb.add(P.cyl(12), c, [0, -0.06, 0], [0.62, 0.04, 0.62]);
    mb.add(P.cyl(10, 0.55, 1), c, [0, 0.19, 0], [0.36, 0.5, 0.36]);
    ringH(mb, C.gold, 0.0, 0.36, 0.05, 12);
    mb.push([-0.02, 0.43, 0], [0, 0, 0.4]);
    mb.add(P.cone(10), c, [0, 0.22, 0], [0.2, 0.44, 0.2]);
    mb.pop();
    mb.add(SHAPES.star5(), C.gold, [0.33, 0.18, 0], [0.09, 0.09, 0.03], [0, HALF, 0.15]);
    return 0.7;
  } },
  hat_crown: { slot: 'hat', def: C.gold, draw: (mb, c) => {
    mb.add(P.cyl(10), c, [0, 0.02, 0], [0.3, 0.18, 0.3]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      mb.add(P.cone(5), c, [Math.cos(a) * 0.27, 0.2, Math.sin(a) * 0.27], [0.065, 0.18, 0.065]);
      mb.add(sphS(), C.red, [Math.cos(a) * 0.27, 0.31, Math.sin(a) * 0.27], 0.035);
    }
    mb.add(P.octa(), 0x3fa9ff, [0.31, 0.03, 0], [0.04, 0.06, 0.05]);
    return 0.3;
  } },
  hat_bandana: { slot: 'hat', def: 'accent', draw: (mb, c) => {
    mb.add(P.hemi(10, 4), c, [0, -0.17, 0], [0.39, 0.21, 0.39]);
    mb.add(P.torus(0.2, 4, 14), shade(c, 0.85), [0, -0.17, 0], [0.4, 0.4, 0.25], [HALF, 0, 0]);
    mb.along(P.cone(5), c, [-0.62, -0.32, 0.1], [-0.38, -0.17, 0], 0.07, 0.03);
    mb.along(P.cone(5), c, [-0.6, -0.4, -0.1], [-0.38, -0.17, 0], 0.07, 0.03);
    return 0.05;
  } },
  hat_tricorn: { slot: 'hat', def: 0x2a2530, draw: (mb, c) => {
    mb.add(P.cyl(3), c, [0, -0.08, 0], [0.6, 0.12, 0.6], [0, HALF, 0]);
    mb.add(P.cyl(3), C.gold, [0, -0.11, 0], [0.64, 0.05, 0.64], [0, HALF, 0]);
    mb.add(P.hemi(10, 4), c, [0, -0.04, 0], [0.34, 0.22, 0.34]);
    mb.along(P.box(), C.white, [-0.05, 0.05, 0.25], [-0.35, 0.3, 0.32], 0.05, 0.01);
    return 0.17;
  } },
  hat_beanie: { slot: 'hat', def: 'accent', draw: (mb, c) => {
    mb.add(P.hemi(10, 4), c, [0, -0.2, 0], [0.43, 0.38, 0.43]);
    mb.add(P.torus(0.22, 4, 14), shade(c, 0.8), [0, -0.18, 0], [0.43, 0.43, 0.4], [HALF, 0, 0]);
    mb.add(sphM(), tint(c, 0.5), [0, 0.2, 0], 0.1);
    return 0.28;
  } },
  hat_hood: { slot: 'hat', def: 'outfit', draw: (mb, c) => {
    mb.add(P.hemi(10, 5), c, [-0.05, -0.36, 0], [0.5, 0.56, 0.51], [0, 0, HALF]);
    mb.add(P.inv(P.hemi(10, 5)), shade(c, 0.55), [-0.05, -0.36, 0], [0.48, 0.54, 0.49], [0, 0, HALF]);
    mb.along(P.cone(6), c, [-0.42, -0.1, 0], [-0.75, 0.12, 0], 0.15);
    return 0.12;
  } },
  goggles: { slot: 'face', def: 0x7a4a2a, draw: (mb, c) => {
    ringH(mb, c, 0.16, 0.415, 0.035, 14);
    for (const s of [1, -1]) {
      const p: V3 = [0.3, 0.2, 0.14 * s];
      mb.along(P.cyl(10, 1, 1, true), C.gold, p, [p[0] + 0.1, p[1] + 0.02, p[2] + 0.02 * s], 0.1);
      mb.along(P.cyl(10), C.glass, [p[0] + 0.02, p[1], p[2]], [p[0] + 0.07, p[1] + 0.012, p[2] + 0.012 * s], 0.085);
    }
  } },
  visor: { slot: 'face', def: 0x3fd0ff, draw: (mb, c) => {
    mb.add(P.torus(0.15, 4, 10, Math.PI * 0.8), c, [0, 0.1, 0], [0.45, 0.45, 0.55], [HALF, 0, -Math.PI * 0.4]);
  } },
  headset: { slot: 'face', def: 0x333840, draw: (mb, c) => {
    mb.add(P.torus(0.1, 4, 10, Math.PI), c, [0, 0.0, 0], [0.47, 0.47, 0.5], [0, HALF, 0]);
    for (const s of [1, -1]) mb.along(P.cyl(10), shade(c, 0.8), [0, -0.02, 0.38 * s], [0, -0.02, 0.5 * s], 0.13);
    mb.along(P.cyl(4), c, [0, -0.08, 0.46], [0.36, -0.26, 0.28], 0.02);
    mb.add(sphS(), C.black, [0.37, -0.27, 0.27], 0.045);
  } },
  horns: { slot: 'face', def: 0xf0e6cc, draw: (mb, c) => {
    for (const s of [1, -1]) {
      const a: V3 = [-0.02, 0.28, 0.25 * s], b: V3 = [-0.06, 0.48, 0.42 * s], t: V3 = [0.06, 0.66, 0.5 * s];
      mb.along(P.cyl(6, 0.7, 1), c, a, b, 0.08);
      mb.along(P.cone(6), shade(c, 0.85), b, t, 0.056);
    }
  } },

  // ---- body ----
  scarf: { slot: 'shoulders', def: 'accent', draw: (mb, c) => {
    mb.add(P.torus(0.3, 5, 14), c, [0, -0.02, 0], [0.34, 0.34, 0.36], [HALF, 0, 0]);
    mb.along(P.box(), shade(c, 0.85), [-0.28, -0.02, 0.14], [-0.44, -0.4, 0.22], 0.1, 0.04);
    mb.along(P.box(), c, [-0.28, -0.02, 0.05], [-0.48, -0.32, 0.06], 0.1, 0.04);
  } },
  cape: { slot: 'shoulders', def: 'accent', draw: (mb, c) => {
    const arc = P.cylArc(10, 0.37, 0.68, Math.PI * 1.05, Math.PI * 0.9);
    mb.add(arc, c, [0, -0.5, 0], [1, 1.0, 1]);
    mb.add(P.inv(arc), shade(c, 0.6), [0, -0.5, 0], [0.97, 1.0, 0.97]);
    mb.add(P.torus(0.25, 4, 14), shade(c, 0.85), [0, 0, 0], [0.37, 0.37, 0.3], [HALF, 0, 0]);
    mb.add(sphS(), C.gold, [0.33, -0.02, 0.12], 0.05);
  } },
  backpack: { slot: 'back', def: 0x8a5a32, draw: (mb, c) => {
    mb.add(P.box(), c, [-0.14, 0, 0], [0.28, 0.46, 0.5]);
    mb.add(P.box(), shade(c, 0.75), [-0.15, 0.22, 0], [0.32, 0.09, 0.54]);
    mb.add(P.box(), shade(c, 0.85), [-0.3, -0.08, 0], [0.06, 0.2, 0.32]);
    for (const s of [1, -1]) mb.along(P.box(), shade(c, 0.6), [-0.02, 0.22, 0.19 * s], [0.55, 0.16, 0.19 * s], 0.05, 0.06);
  } },
  shoulder_pads: { slot: 'shoulders', def: 'trim', draw: (mb, c, n) => {
    for (const s of [1, -1]) {
      mb.add(P.hemi(8, 3), c, [0.02, -0.08, 0.36 * s], [0.21, 0.16, 0.19], [0.55 * s, 0, 0]);
      if (n > 0) mb.along(P.cone(5), C.steel, [0.02, 0.0, 0.42 * s], [0.02, 0.22, 0.52 * s], 0.06);
    }
  } },
  armor_chest: { slot: 'torso', def: 0x9aa3ad, draw: (mb, c) => {
    mb.add(P.cyl(10, 0.86, 1), c, [0, 0.1, 0], [0.505, 0.48, 0.5]);
    mb.add(P.box(), shade(c, 0.8), [0.5, 0.12, 0], [0.06, 0.32, 0.34]);
    mb.add(P.octa(), C.gold, [0.54, 0.14, 0], [0.04, 0.08, 0.07]);
  } },
  belt_pouches: { slot: 'belt', def: 0x7a4a2a, draw: (mb, c) => {
    ringH(mb, shade(c, 0.7), 0, 0.48, 0.06, 14);
    for (const a of [0.7, 1.6, -1.3, -2.4]) {
      mb.add(P.box(), c, [Math.cos(a) * 0.52, -0.03, Math.sin(a) * 0.52], [0.12, 0.16, 0.17], [0, -a, 0]);
    }
    mb.add(P.box(), C.gold, [0.5, 0, 0], [0.05, 0.1, 0.12]);
  } },
  gauntlets: { slot: 'hands', def: 0x9aa3ad, draw: (mb, c) => {
    mb.along(P.cyl(8, 1, 0.8), c, [-0.22, 0.05, 0], [0.0, 0, 0], 0.145);
    mb.add(P.box(), shade(c, 0.75), [0.04, 0.06, 0], [0.12, 0.06, 0.18]);
  } },
  medal: { slot: 'chest', def: 0x3f6fd8, draw: (mb, c) => {
    mb.add(P.box(), c, [0.04, 0.06, -0.15], [0.03, 0.16, 0.1]);
    mb.along(P.cyl(10), C.gold, [0.04, -0.06, -0.15], [0.08, -0.06, -0.15], 0.085);
    mb.add(SHAPES.star5(), C.goldDark, [0.085, -0.06, -0.15], [0.05, 0.05, 0.02], [0, HALF, 0]);
  } },
  robe_trim: { slot: 'base', def: 'outfit', draw: (mb, c) => {
    mb.add(P.cyl(12, 0.8, 1), c, [0, 0.33, 0], [0.57, 0.62, 0.57]);
    mb.add(P.torus(0.2, 4, 16), C.gold, [0, 0.05, 0], [0.58, 0.58, 0.3], [HALF, 0, 0]);
  } },
  tail_ribbon: { slot: 'tail', def: 0xff5fa0, draw: (mb, c) => {
    for (const s of [1, -1]) mb.along(P.cone(6), c, [0, 0.12, 0.2 * s], [0, 0.08, 0], 0.08, 0.05);
    mb.add(sphS(), shade(c, 0.8), [0, 0.08, 0], 0.05);
    for (const s of [1, -1]) mb.along(P.box(), c, [0, 0.06, 0.02 * s], [-0.15, 0.02, 0.12 * s], 0.05, 0.01);
  } },
  wings: { slot: 'back', def: 0xf8f4ff, draw: (mb, c) => {
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) {
        mb.push([-0.08, 0.18, 0.12 * s], [s * (0.55 + 0.3 * i), 0, 0.35]);
        const L = 0.46 - i * 0.06;
        mb.add(sphM(), i % 2 ? shade(c, 0.88) : c, [0, L, 0], [0.11, L, 0.05]);
        mb.pop();
      }
    }
  } },

  // ---- hand / weapon ----
  weapon_dart: { slot: 'weapon', def: 'accent', draw: W(WEAPONS.weapon_dart) },
  weapon_triple: { slot: 'weapon', def: 'accent', draw: W(WEAPONS.weapon_triple) },
  weapon_launcher: { slot: 'weapon', def: 0x5f7a3a, draw: W(WEAPONS.weapon_launcher) },
  weapon_big: { slot: 'weapon', def: 0xc4ccd4, draw: W(WEAPONS.weapon_big) },
  weapon_glaive: { slot: 'weapon', def: 0xc4ccd4, draw: W(WEAPONS.weapon_glaive) },
  weapon_staff: { slot: 'weapon', def: 0x8a5cff, draw: W(WEAPONS.weapon_staff) },
  weapon_katana: { slot: 'weapon', def: 0x8a1f2a, draw: W(WEAPONS.weapon_katana) },
  weapon_rifle: { slot: 'weapon', def: 'accent', draw: W(WEAPONS.weapon_rifle) },
  weapon_scope: { slot: 'scope', def: 0x3fd0ff, draw: W(WEAPONS.weapon_scope) },
  weapon_minigun: { slot: 'weapon', def: 0x4c535c, draw: W(WEAPONS.weapon_minigun) },
  weapon_cannon: { slot: 'weapon', def: 'accent', draw: W(WEAPONS.weapon_cannon) },
  weapon_flask: { slot: 'weapon', def: 0x7ee03a, draw: W(WEAPONS.weapon_flask) },
  weapon_bow: { slot: 'weapon', def: 0x8a5a32, draw: W(WEAPONS.weapon_bow) },
  weapon_hammer: { slot: 'weapon', def: 0x9aa3ad, draw: W(WEAPONS.weapon_hammer) },

  // ---- auras (origin = ground centre) ----
  glow_aura: { slot: 'aura', def: 'trim', draw: (mb, c, n) => {
    const R = 1.12 + n * 0.12;
    ringH(mb, c, 0.04, R, 0.055, 24);
    ringH(mb, tint(c, 0.5), 0.03, R - 0.2, 0.03, 20);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + n * 0.3;
      mb.add(P.octa(), tint(c, 0.4), [Math.cos(a) * R, 0.22, Math.sin(a) * R], [0.045, 0.16, 0.045]);
    }
  } },
  ring_aura: { slot: 'aura', def: 'trim', draw: (mb, c, n) => {
    mb.add(P.torus(0.06, 4, 24), c, [0, 1.0 + n * 0.15, 0], [0.88, 0.88, 0.8], [HALF + 0.3, 0, 0.2]);
    mb.add(P.torus(0.06, 4, 24), tint(c, 0.4), [0, 0.95 + n * 0.15, 0], [0.95, 0.95, 0.8], [HALF - 0.3, 0, -0.2]);
  } },
  sparkles: { slot: 'aura', def: 0xfff2a0, draw: (mb, c, n) => {
    const rnd = prng(77 + n);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + rnd() * 0.5;
      const R = 0.75 + rnd() * 0.4;
      mb.add(SHAPES.star4(), i % 2 ? c : C.white, [Math.cos(a) * R, 0.5 + rnd() * 1.6, Math.sin(a) * R], [0.08, 0.08, 0.03], [rnd() * 3, rnd() * 3, 0]);
    }
  } },
  flame_aura: { slot: 'aura', def: 0xff7a1a, draw: (mb, c) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const h = i % 2 ? 0.42 : 0.3;
      const p: V3 = [Math.cos(a) * 0.98, h / 2, Math.sin(a) * 0.98];
      mb.add(P.cone(6), c, p, [0.14, h, 0.14]);
      mb.add(P.cone(5), C.flame, [p[0] * 1.04, h * 0.32, p[2] * 1.04], [0.075, h * 0.6, 0.075]);
    }
  } },
  frost_aura: { slot: 'aura', def: 0x9fe3ff, draw: (mb, c) => {
    ringH(mb, C.white, 0.03, 1.02, 0.07, 20);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      mb.push([Math.cos(a) * 1.02, 0.12, Math.sin(a) * 1.02], [0, -a, -0.35]);
      mb.add(P.octa(), i % 2 ? c : C.iceDeep, [0, 0.14, 0], [0.07, 0.22 + (i % 3) * 0.05, 0.07]);
      mb.pop();
    }
  } },
  leaf_aura: { slot: 'aura', def: 0x4fae3c, draw: (mb, c) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      mb.add(SHAPES.leaf(), i % 2 ? c : shade(c, 0.75), [Math.cos(a) * 0.95, 0.55 + (i % 3) * 0.25, Math.sin(a) * 0.95], [0.32, 0.32, 0.03], [0.9, -a + HALF, 0.3]);
    }
  } },
  storm_cloud: { slot: 'above', def: 0x6a7280, draw: (mb, c) => {
    const pts: [number, number, number, number][] = [[0, 0.5, 0, 0.26], [0.22, 0.45, 0.12, 0.2], [-0.24, 0.45, -0.05, 0.21], [0.05, 0.62, -0.15, 0.18], [-0.05, 0.42, 0.24, 0.17]];
    for (const [x, y, z, r] of pts) mb.add(sphM(), c, [x, y, z], [r, r * 0.8, r]);
    mb.add(SHAPES.bolt(), C.flame, [0.12, 0.22, 0.05], [0.25, 0.4, 0.05], [0, -0.6, 0]);
  } },
  orbit_orbs: { slot: 'aura', def: 'trim', draw: (mb, c) => {
    mb.add(P.torus(0.06, 4, 24), tint(c, 0.4), [0, 1.0, 0], [0.95, 0.95, 0.5], [HALF + 0.25, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      mb.add(P.sphere(8, 6), c, [Math.cos(a) * 0.95, 1.0 - Math.sin(a) * 0.95 * Math.sin(0.25), Math.sin(a) * 0.95 * Math.cos(0.25)], 0.13);
    }
  } },
  gem: { slot: 'above', def: 0x3fe0ff, draw: (mb, c) => {
    mb.add(P.octa(), c, [0, 0.5, 0], [0.14, 0.24, 0.14]);
    mb.add(P.octa(), tint(c, 0.6), [0, 0.5, 0], [0.07, 0.3, 0.07], [0, 0.785, 0]);
  } },

  // ---- structure / vehicle add-ons (origin = mount point, Y up) ----
  banner: { slot: 'mount', def: 'trim', draw: (mb, c) => {
    mb.along(P.cyl(5), C.darkWood, [0, 0, 0], [0, 1.15, 0], 0.03);
    mb.add(sphS(), C.gold, [0, 1.18, 0], 0.05);
    mb.add(P.box(), c, [-0.2, 0.95, 0.02], [0.38, 0.32, 0.03], [0, 0.35, 0]);
    mb.add(P.box(), shade(c, 0.8), [-0.36, 0.78, 0.08], [0.06, 0.1, 0.03], [0, 0.35, 0]);
  } },
  antenna: { slot: 'mount', def: 0xe23b2e, draw: (mb, c) => {
    mb.along(P.cyl(6), C.darkMetal, [0, 0, 0], [0, 0.12, 0], 0.08);
    mb.along(P.cyl(4), C.metal, [0, 0.12, 0], [0, 1.0, 0], 0.02);
    for (const y of [0.45, 0.7]) mb.along(P.box(), C.metal, [0, y, -0.14], [0, y, 0.14], 0.015, 0.015);
    mb.add(sphS(), c, [0, 1.02, 0], 0.055);
  } },
  radar: { slot: 'mount', def: 0xd8dde3, draw: (mb, c) => {
    mb.along(P.cyl(6), C.darkMetal, [0, 0, 0], [0, 0.45, 0], 0.05);
    mb.push([0.02, 0.52, 0], [0, 0, -0.95]);
    mb.add(P.hemi(10, 3), shade(c, 0.85), [0, 0, 0], [0.3, 0.12, 0.3], [Math.PI, 0, 0]);
    mb.add(P.inv(P.hemi(10, 3)), c, [0, 0.0, 0], [0.28, 0.1, 0.28], [Math.PI, 0, 0]);
    mb.along(P.cyl(4), C.darkMetal, [0, -0.02, 0], [0, 0.2, 0], 0.015);
    mb.add(sphS(), C.red, [0, 0.22, 0], 0.03);
    mb.pop();
  } },
  drone: { slot: 'mount', def: 'trim', draw: (mb, c, n) => {
    mb.push([0.1 * n, 0.95 + n * 0.25, -0.2 * n]);
    mb.add(P.box(), c, [0, 0, 0], [0.24, 0.08, 0.24], [0, 0.785, 0]);
    mb.add(sphS(), C.black, [0.06, -0.06, 0], 0.05);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const t: V3 = [Math.cos(a) * 0.26, 0.02, Math.sin(a) * 0.26];
      mb.along(P.box(), C.darkMetal, [0, 0, 0], t, 0.03, 0.03);
      mb.add(P.cyl(8), tint(C.metal, 0.3), [t[0], 0.06, t[2]], [0.11, 0.012, 0.11]);
    }
    mb.pop();
  } },
  tank_barrel: { slot: 'mount', def: 'outfit', draw: (mb, c) => {
    mb.add(P.box(), c, [0, 0.14, 0], [0.24, 0.2, 0.28]);
    mb.along(P.cyl(8), C.darkMetal, [0.1, 0.16, 0], [0.9, 0.16, 0], 0.06);
    mb.add(P.box(), C.darkMetal, [0.9, 0.16, 0], [0.1, 0.1, 0.13]);
  } },
  pipes: { slot: 'mount', def: 0xc2723a, draw: (mb, c) => {
    for (const [z, h] of [[-0.1, 0.55], [0.1, 0.4]] as [number, number][]) {
      mb.along(P.cyl(6), c, [0, 0, z], [0, h, z], 0.06);
      mb.add(P.torus(0.35, 4, 4, HALF), c, [-0.17, h, z], [0.17, 0.17, 0.17]);
      mb.along(P.cyl(6), c, [-0.17, h + 0.17, z], [-0.45, h + 0.17, z], 0.06);
      mb.add(P.torus(0.35, 4, 8), shade(c, 0.7), [0, h * 0.5, z], [0.07, 0.07, 0.07], [HALF, 0, 0]);
    }
  } },
  base_platform: { slot: 'base', def: 0x9a9690, draw: (mb, c) => {
    mb.add(P.cyl(12), c, [0, 0.045, 0], [1.15, 0.15, 1.15]);
    mb.add(P.torus(0.06, 4, 24), shade(c, 0.8), [0, 0.1, 0], [1.15, 1.15, 1.0], [HALF, 0, 0]);
  } },
  base_gold: { slot: 'base', def: 0xf2c230, draw: (mb, c) => {
    mb.add(P.cyl(14), c, [0, -0.01, 0], [1.27, 0.16, 1.27]);
    mb.add(P.torus(0.06, 4, 24), shade(c, 0.85), [0, 0.07, 0], [1.27, 1.27, 1.0], [HALF, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      mb.add(P.octa(), i % 2 ? 0xe2304a : 0x3f8fff, [Math.cos(a) * 1.2, 0.09, Math.sin(a) * 1.2], 0.07);
    }
  } },
  spikes_ring: { slot: 'base', def: 0x8a5a32, draw: (mb, c) => {
    ringH(mb, c, 0.06, 0.95, 0.06, 20);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      mb.along(P.cone(5), C.steel, [Math.cos(a) * 0.9, 0.06, Math.sin(a) * 0.9], [Math.cos(a) * 1.25, 0.32, Math.sin(a) * 1.25], 0.07);
    }
  } },
  crates: { slot: 'base', def: 0xa8743e, draw: (mb, c, n) => {
    mb.push([-0.55 - n * 0.3, 0, -0.78 + n * 0.5], [0, 0.3 * n, 0]);
    mb.add(P.box(), c, [0, 0.17, 0], [0.36, 0.34, 0.36]);
    mb.add(P.box(), shade(c, 0.7), [0, 0.17, 0], [0.38, 0.06, 0.38]);
    mb.add(P.box(), tint(c, 0.1), [0.08, 0.46, 0.04], [0.26, 0.24, 0.26], [0, 0.5, 0]);
    mb.add(P.box(), c, [-0.36, 0.13, 0.12], [0.26, 0.26, 0.26], [0, -0.3, 0]);
    mb.pop();
  } },
  extra_engine: { slot: 'mount', def: 'outfit', draw: (mb, c) => {
    mb.add(P.box(), C.darkMetal, [0, 0.12, 0], [0.12, 0.24, 0.08]);
    mb.along(P.cyl(10), c, [-0.35, 0.3, 0], [0.25, 0.3, 0], 0.15);
    mb.add(P.torus(0.25, 4, 12), C.darkMetal, [0.25, 0.3, 0], [0.15, 0.15, 0.15], [0, HALF, 0]);
    mb.along(P.cyl(10, 0.7, 1), C.darkMetal, [-0.35, 0.3, 0], [-0.47, 0.3, 0], 0.13);
    mb.along(P.cone(6), C.fire, [-0.47, 0.3, 0], [-0.75, 0.3, 0], 0.09);
  } },
  armor_plates: { slot: 'mount', def: 0x7d8790, draw: (mb, c) => {
    for (const z of [-0.3, 0, 0.3]) {
      mb.add(P.box(), z === 0 ? c : shade(c, 0.85), [0.28, 0.28, z], [0.06, 0.5, 0.3], [0, z * 0.9, -0.25]);
      mb.add(sphS(), C.steel, [0.33, 0.45, z], 0.03);
    }
  } },
  turret: { slot: 'mount', def: 'outfit', draw: (mb, c) => {
    mb.add(P.cyl(10), shade(c, 0.7), [0, 0.06, 0], [0.28, 0.12, 0.28]);
    mb.add(P.hemi(10, 3), c, [0, 0.12, 0], [0.25, 0.2, 0.25]);
    for (const z of [-0.07, 0.07]) mb.along(P.cyl(6), C.darkMetal, [0.15, 0.2, z], [0.62, 0.2, z], 0.035);
  } },
  sail: { slot: 'mount', def: 0xf4efe2, draw: (mb, c) => {
    mb.along(P.cyl(6), C.darkWood, [0, 0, 0], [0, 1.35, 0], 0.04);
    mb.along(P.cyl(4), C.darkWood, [0.02, 1.15, -0.45], [0.02, 1.15, 0.45], 0.025);
    const arc = P.cylArc(8, 1, 1, Math.PI * 0.35, Math.PI * 0.3);
    mb.add(arc, c, [-0.9, 0.78, 0], [1.0, 0.7, 1.0]);
    mb.add(P.inv(arc), shade(c, 0.85), [-0.92, 0.78, 0], [1.0, 0.7, 1.0]);
    mb.add(P.box(), C.red, [-0.1, 1.38, 0], [0.2, 0.08, 0.02]);
  } },
  periscope: { slot: 'mount', def: 0x4c535c, draw: (mb, c) => {
    mb.along(P.cyl(6), c, [0, 0, 0], [0, 0.85, 0], 0.05);
    mb.add(P.box(), c, [0.06, 0.88, 0], [0.2, 0.1, 0.1]);
    mb.along(P.cyl(8), C.glass, [0.16, 0.88, 0], [0.18, 0.88, 0], 0.045);
  } },
  missile_pods: { slot: 'mount', def: 0x5f7a3a, draw: (mb, c) => {
    mb.add(P.box(), C.darkMetal, [0, 0.1, 0], [0.08, 0.2, 0.08]);
    mb.add(P.box(), c, [0, 0.3, 0], [0.42, 0.24, 0.36]);
    for (const y of [-0.06, 0.06]) for (const z of [-0.09, 0.09]) {
      mb.along(P.cone(5), C.red, [0.21, 0.3 + y, z], [0.33, 0.3 + y, z], 0.045);
    }
  } },
};
ACC.quiver = { slot: 'back', def: 0x7a4a2a, draw: (mb, c) => {
  mb.along(P.cyl(8), c, [-0.1, -0.35, 0.18], [-0.2, 0.38, -0.12], 0.12);
  mb.add(P.torus(0.25, 4, 8), C.gold, [-0.15, 0.0, 0.03], [0.125, 0.125, 0.1], [HALF, 0, 0.4]);
  for (let i = 0; i < 3; i++) {
    const o: V3 = [-0.2 + i * 0.02, 0.4 + i * 0.03, -0.12 + (i - 1) * 0.06];
    mb.along(P.cyl(4), C.wood, [o[0], o[1] - 0.1, o[2]], [o[0] - 0.02, o[1] + 0.12, o[2] - 0.03], 0.015);
    mb.add(P.box(), i === 1 ? C.red : C.white, [o[0] - 0.02, o[1] + 0.1, o[2] - 0.03], [0.07, 0.1, 0.012]);
  }
} };

// ---- sea parts for the water defenders (Pearl Diver, Tide Caller; owner: defenders agent) ----
const PEARL_W = 0xf6f0fb;
function clamShell(mb: MB, c: number, p: V3, ry: number, s: number, pearl: number): void {
  mb.push(p, [0, ry, 0], s);
  mb.add(P.hemi(8, 3), shade(c, 0.8), [0, 0.07, 0], [0.24, 0.07, 0.21], [Math.PI, 0, 0]);
  mb.push([-0.2, 0.07, 0], [0, 0, 0.85]);
  mb.add(P.hemi(8, 3), c, [0.2, 0, 0], [0.24, 0.08, 0.21]);
  mb.pop();
  mb.add(sphS(), pearl, [0.03, 0.11, 0], 0.075);
  mb.add(P.octa(), C.white, [0.05, 0.15, 0.03], 0.025);
  mb.pop();
}
ACC.snorkel = { slot: 'face', def: 0x3fb8e0, draw: (mb, c) => {
  mb.add(P.torus(0.2, 3, 12), shade(c, 0.6), [0, 0.2, 0], [0.415, 0.415, 0.17], [HALF, 0, 0]);
  mb.add(P.sphere(8, 4), c, [0.33, 0.2, 0], [0.1, 0.14, 0.27]);
  mb.add(P.sphere(8, 4), C.glass, [0.37, 0.2, 0], [0.08, 0.12, 0.24]);
  mb.add(P.octa(), C.white, [0.43, 0.25, 0.1], 0.03);
  mb.along(P.cyl(5), c, [0.08, -0.12, 0.43], [0.04, 0.62, 0.43], 0.04);
  mb.along(P.cyl(5), c, [0.08, -0.12, 0.43], [0.34, -0.2, 0.18], 0.035);
  mb.add(P.icosa(), C.fire, [0.04, 0.64, 0.43], 0.055);
} };
ACC.pearl_strand = { slot: 'shoulders', def: 0x2a2438, draw: (mb, c) => {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const dip = Math.max(0, Math.cos(a)) * 0.07;
    mb.add(P.octa(), PEARL_W, [Math.cos(a) * 0.38, -0.02 - dip, Math.sin(a) * 0.38], 0.05);
  }
  mb.add(P.sphere(8, 6), c, [0.43, -0.17, 0], 0.09);
  mb.add(P.octa(), tint(c, 0.6), [0.49, -0.13, 0.03], 0.03);
} };
ACC.clam_bed = { slot: 'base', def: 0xf0d8e0, draw: (mb, c, n) => {
  for (let i = 0; i < 3; i++) {
    const a = Math.PI * 0.75 + i * 0.55 + n * 1.6;
    clamShell(mb, c, [Math.cos(a) * 1.12, 0.02, Math.sin(a) * 1.12], -a + Math.PI, 1.05 - i * 0.12, i === 1 ? 0xffd0e0 : PEARL_W);
  }
} };
ACC.pearl_chest = { slot: 'mount', def: 0xf2c230, draw: (mb, c) => {
  mb.add(P.box(), C.darkWood, [0, 0.14, 0], [0.42, 0.26, 0.3]);
  for (const x of [-0.15, 0.15]) mb.add(P.box(), c, [x, 0.14, 0], [0.05, 0.27, 0.31]);
  mb.add(P.box(), c, [0.21, 0.16, 0], [0.02, 0.08, 0.07]);
  mb.push([-0.21, 0.27, 0], [0, 0, 0.75]);
  mb.add(P.cylArc(8, 1, 1, 0, Math.PI), C.wood, [0.21, 0, 0], [0.15, 0.42, 0.15], [HALF, 0, HALF]);
  mb.pop();
  const rnd = prng(31);
  for (let i = 0; i < 9; i++) mb.add(P.icosa(), i % 3 ? PEARL_W : 0xffc8dc, [-0.13 + rnd() * 0.26, 0.29 + rnd() * 0.06, -0.1 + rnd() * 0.2], 0.05);
  mb.add(P.cyl(8), c, [0.1, 0.3, 0.08], [0.06, 0.015, 0.06]);
} };
ACC.coral_crown = { slot: 'hat', def: 0xff8aa8, draw: (mb, c) => {
  mb.add(P.cyl(10), shade(c, 0.75), [0, -0.04, 0], [0.31, 0.09, 0.31]);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const h = 0.22 + (i % 2) * 0.1;
    const b: V3 = [Math.cos(a) * 0.27, -0.01, Math.sin(a) * 0.27];
    const t: V3 = [Math.cos(a) * 0.36, h, Math.sin(a) * 0.36];
    mb.along(P.cyl(4, 0.55, 1), c, b, t, 0.04);
    mb.along(P.cyl(3, 0.5, 1), c, [(b[0] + t[0]) / 2, h * 0.5, (b[2] + t[2]) / 2], [t[0] * 1.15, h * 0.75, t[2] * 1.15], 0.025);
    mb.add(P.octa(), tint(c, 0.4), t, 0.045);
  }
  mb.add(P.sphere(8, 6), PEARL_W, [0.33, 0.05, 0], 0.08);
  return 0.32;
} };
ACC.coral_ring = { slot: 'base', def: 0xff7a6a, draw: (mb, c) => {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.25;
    const R = 1.12;
    const col = i % 3 === 0 ? c : i % 3 === 1 ? 0xffb03a : 0xb070e0;
    const o: V3 = [Math.cos(a) * R, 0, Math.sin(a) * R];
    for (let j = 0; j < 3; j++) {
      const da = (j - 1) * 0.5;
      const t: V3 = [o[0] + Math.cos(a + da) * 0.15, 0.22 + j * 0.07, o[2] + Math.sin(a + da) * 0.15];
      mb.along(P.cyl(3, 0.5, 1), col, o, t, 0.05);
      mb.add(P.octa(), tint(col, 0.35), t, 0.05);
    }
  }
} };
ACC.shell_sling = { slot: 'weapon', def: 0xc08a5a, draw: (mb, c) => {
  mb.along(P.cyl(5), C.darkWood, [0, -0.16, 0], [0, 0.12, 0], 0.035);
  for (const s of [1, -1]) {
    mb.along(P.cyl(5), C.darkWood, [0, 0.12, 0], [0.03, 0.33, 0.1 * s], 0.03);
    mb.along(P.box(), 0xd0503a, [0.03, 0.33, 0.1 * s], [-0.13, 0.29, 0.02 * s], 0.014, 0.014);
  }
  mb.add(P.hemi(8, 3), c, [-0.14, 0.29, 0], [0.08, 0.035, 0.08], [0, 0, HALF]);
  mb.mark('wtip', [0.03, 0.33, 0]);
} };
ACC.buoy_lamp = { slot: 'mount', def: 0xe23b2e, draw: (mb, c) => {
  mb.add(P.cyl(8, 0.75, 1), C.white, [0, 0.22, 0], [0.19, 0.44, 0.19]);
  mb.add(P.cyl(8, 0.88, 1), c, [0, 0.1, 0], [0.198, 0.2, 0.198]);
  mb.add(P.cyl(8), c, [0, 0.36, 0], [0.16, 0.09, 0.16]);
  mb.add(P.torus(0.3, 3, 10), shade(c, 0.8), [0, 0.03, 0], [0.22, 0.22, 0.2], [HALF, 0, 0]);
  mb.add(P.cyl(6), C.darkMetal, [0, 0.46, 0], [0.1, 0.04, 0.1]);
  mb.add(P.cyl(6), C.flame, [0, 0.55, 0], [0.07, 0.14, 0.07]);
  mb.add(P.cone(6), C.darkMetal, [0, 0.67, 0], [0.11, 0.1, 0.11]);
} };
ACC.kelp_cloak = { slot: 'shoulders', def: 0x3a8a5a, draw: (mb, c) => {
  mb.add(P.torus(0.28, 3, 10), shade(c, 0.8), [0, -0.01, 0], [0.37, 0.37, 0.32], [HALF, 0, 0]);
  for (let i = 0; i < 7; i++) {
    const th = Math.PI * (0.55 + (i / 6) * 0.9);
    const L = 0.75 + (i % 3) * 0.12;
    mb.add(SHAPES.leaf(), i % 2 ? c : shade(c, 0.78), [Math.cos(th) * 0.43, -0.05 - L * 0.5, Math.sin(th) * 0.43], [L, 0.34, 0.03], [0, HALF - th, -HALF]);
  }
  mb.add(P.hemi(6, 2), 0xf0d0b0, [0.36, -0.03, 0.12], [0.07, 0.03, 0.07], [0, 0, -HALF]);
} };
ACC.conch = { slot: 'weapon', def: 0xf0d8c0, draw: (mb, c) => {
  mb.along(P.cone(8), c, [0.42, 0.12, 0], [-0.12, 0.14, 0], 0.16);
  for (let i = 0; i < 3; i++) mb.add(P.torus(0.25, 3, 8), shade(c, 0.85), [0.02 + i * 0.12, 0.13, 0], [0.06 + i * 0.035, 0.06 + i * 0.035, 0.06], [0, HALF, 0]);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; mb.along(P.cone(4), tint(c, 0.2), [0.2, 0.12 + Math.cos(a) * 0.09, Math.sin(a) * 0.09], [0.2, 0.12 + Math.cos(a) * 0.17, Math.sin(a) * 0.17], 0.025); }
  mb.add(sphS(), 0xff9a8a, [0.43, 0.12, 0], [0.03, 0.15, 0.15]);
  mb.mark('wtip', [0.45, 0.12, 0]);
} };
ACC.trident = { slot: 'weapon', def: 0xffd23a, draw: (mb, c) => {
  mb.along(P.cyl(6), shade(c, 0.7), [0, -0.75, 0], [0, 0.8, 0], 0.035);
  mb.add(P.torus(0.3, 3, 8), c, [0, 0.8, 0], [0.09, 0.09, 0.09], [HALF, 0, 0]);
  mb.along(P.box(), c, [0, 0.82, -0.17], [0, 0.82, 0.17], 0.04, 0.04);
  for (const z of [-0.17, 0, 0.17]) {
    mb.along(P.cyl(5), c, [0, 0.82, z], [0, 1.08 + (z === 0 ? 0.08 : 0), z], 0.028);
    mb.along(P.cone(5), tint(c, 0.4), [0, 1.08 + (z === 0 ? 0.08 : 0), z], [0, 1.22 + (z === 0 ? 0.08 : 0), z], 0.045);
  }
  mb.mark('wtip', [0, 1.2, 0]);
} };
ACC.whirl_aura = { slot: 'aura', def: 0x3a9ad0, draw: (mb, c, n) => {
  for (let i = 0; i < 3; i++) {
    const R = 1.08 + n * 0.16 - i * 0.17;
    mb.add(P.torus(0.2, 3, 12, Math.PI * 1.25), i % 2 ? tint(c, 0.4) : c, [0, 0.03 + i * 0.012 + n * 0.02, 0], [R, R, 0.3], [HALF, 0, i * 2.2 + n * 1.1]);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + n * 0.4;
    const R = 1.0 + n * 0.16 + (i % 2) * 0.12;
    mb.add(P.icosa(), C.white, [Math.cos(a) * R, 0.05, Math.sin(a) * R], [0.09, 0.035, 0.09]);
  }
} };
ACC.wave_crest = { slot: 'aura', def: 0x5fd0f0, draw: (mb, c, n) => {
  const R = 1.1 + n * 0.15;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.6 + n * 0.78;
    mb.push([Math.cos(a) * R, 0, Math.sin(a) * R], [0, -a, 0]);
    mb.add(P.torus(0.35, 3, 8, Math.PI * 1.25), c, [0.02, 0.2 + n * 0.05, 0], [0.18, 0.2, 0.6], [0, 0, -0.3]);
    mb.add(P.icosa(), C.white, [0.19, 0.32 + n * 0.05, 0], [0.07, 0.06, 0.18]);
    mb.pop();
  }
} };
ACC.gull = { slot: 'mount', def: 0xf7f4ee, draw: (mb, c) => {
  mb.along(P.cyl(6), C.darkWood, [0, 0, 0], [0, 0.42, 0], 0.07);
  const y = 0.44;
  mb.add(P.sphere(8, 5), c, [0, y + 0.13, 0], [0.2, 0.12, 0.11]);
  for (const s of [1, -1]) mb.add(P.sphere(6, 4), 0x9aa3ad, [-0.04, y + 0.16, 0.09 * s], [0.18, 0.05, 0.05], [0, 0.15 * s, 0]);
  mb.along(P.cone(4), 0x6a7078, [-0.16, y + 0.14, 0], [-0.32, y + 0.17, 0], 0.06, 0.03);
  mb.add(sphS(), c, [0.16, y + 0.27, 0], 0.09);
  mb.along(P.cone(4), C.flame, [0.23, y + 0.27, 0], [0.35, y + 0.25, 0], 0.03);
  for (const s of [1, -1]) {
    mb.add(P.octa(), C.black, [0.21, y + 0.31, 0.05 * s], 0.02);
    mb.along(P.cyl(3), C.fire, [0.02, y, 0.04 * s], [0.02, y + 0.06, 0.04 * s], 0.012);
  }
} };

export function resolveColor(def: AccDef['def'], pal: { outfit: number; accent: number; trim: number }): number {
  if (typeof def === 'number') return def;
  return pal[def];
}

/** Standalone accessory geometries (origin = the accessory's anchor; see Slot). */
export const ACCESSORY_BUILDERS: Record<string, (color: number, radius: number) => THREE.BufferGeometry> = {};
for (const id of Object.keys(ACC)) {
  ACCESSORY_BUILDERS[id] = (color: number, radius: number) => {
    const mb = new MB();
    mb.push([0, 0, 0], undefined, radius);
    const a = ACC[id];
    if (a.slot === 'hands') {
      for (const s of [1, -1]) { mb.push([0, 0, 0.42 * s]); a.draw(mb, color, 0); mb.pop(); }
    } else a.draw(mb, color, 0);
    return mb.geometry();
  };
}

export { mix };
