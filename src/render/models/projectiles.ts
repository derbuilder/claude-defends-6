// Projectile geometries (world units, oriented along +X) and the pop sprite (owner: models agent).
import * as THREE from 'three';
import { MB, P, C, SHAPES, tint, shade } from './core';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;

type PB = (mb: MB) => void;

const PROJ: Record<string, PB> = {
  dart: (mb) => {
    mb.along(P.cyl(4), C.wood, [-5, 0, 0], [2.5, 0, 0], 0.45);
    mb.along(P.cone(4), C.steel, [2.5, 0, 0], [5, 0, 0], 0.9);
    mb.add(P.box(), C.red, [-4.2, 0, 0], [2.2, 2.2, 0.15]);
    mb.add(P.box(), C.red, [-4.2, 0, 0], [2.2, 0.15, 2.2]);
  },
  spike: (mb) => {
    // caltrop: four points in tetrahedral directions
    const d: [number, number, number][] = [[0, 1, 0], [0.94, -0.33, 0], [-0.47, -0.33, 0.82], [-0.47, -0.33, -0.82]];
    for (const v of d) mb.along(P.cone(4), C.steel, [0, 0, 0], [v[0] * 4, v[1] * 4, v[2] * 4], 1.0);
    mb.add(P.octa(), shade(C.steel, 0.7), [0, 0, 0], 1.1);
  },
  glaive: (mb) => {
    mb.add(SHAPES.crescent(), C.steel, [0, 0, 0], [6, 6, 0.6], [HALF, 0, 0]);
    mb.add(P.cyl(8), C.gold, [0, 0, 0], [1.4, 0.8, 1.4]);
  },
  bomb: (mb) => {
    mb.add(P.sphere(10, 7), 0x26242c, [0, 0, 0], 6);
    mb.add(P.cyl(6), C.darkMetal, [0, 5.8, 0], [1.8, 1.4, 1.8]);
    mb.along(P.cyl(4), C.rope, [0, 6.4, 0], [-1.2, 8.4, 0], 0.4);
    mb.add(P.octa(), C.flame, [-1.4, 8.8, 0], 1.0);
    mb.add(P.sphere(5, 4), 0x6a6a74, [2.6, 2.8, 3.2], 1.2);
  },
  ice: (mb) => {
    mb.add(P.octa(), C.ice, [0, 0, 0], [6, 1.8, 1.8]);
    mb.add(P.octa(), C.white, [1.5, 0, 0], [3, 0.9, 0.9], [0.785, 0, 0]);
  },
  goo: (mb) => {
    mb.add(P.sphere(8, 6), C.goo, [0, 0, 0], [4.5, 3.4, 3.4]);
    mb.add(P.sphere(6, 4), tint(C.goo, 0.3), [-4.2, 0.4, 0.8], 1.8);
    mb.add(P.sphere(5, 4), tint(C.goo, 0.6), [1.5, 1.6, 1.2], 0.9);
  },
  bullet: (mb) => {
    mb.along(P.cyl(6), 0xd8a23a, [-2.5, 0, 0], [1, 0, 0], 0.9);
    mb.along(P.cone(6), 0xb8863a, [1, 0, 0], [2.8, 0, 0], 0.9);
  },
  torpedo: (mb) => {
    mb.along(P.cyl(8), 0x4c535c, [-6, 0, 0], [4.5, 0, 0], 1.6);
    mb.add(P.sphere(8, 5), C.red, [4.6, 0, 0], [2.4, 1.6, 1.6]);
    for (let i = 0; i < 4; i++) mb.add(P.box(), C.darkMetal, [-5.6, 0, 0], [1.6, 4.4, 0.25], [i * HALF + 0.785, 0, 0]);
    mb.add(P.box(), C.gold, [-6.4, 0, 0], [0.3, 2.6, 0.5]);
  },
  cannonball: (mb) => {
    mb.add(P.sphere(10, 7), 0x2c2c32, [0, 0, 0], 5);
    mb.add(P.sphere(5, 4), 0x7a7a84, [1.8, 2.4, 1.6], 1.1);
  },
  missile: (mb) => {
    mb.along(P.cyl(8), C.white, [-6, 0, 0], [3.5, 0, 0], 1.3);
    mb.along(P.cone(8), C.red, [3.5, 0, 0], [7, 0, 0], 1.3);
    for (let i = 0; i < 4; i++) mb.add(P.box(), C.red, [-5, 0, 0], [2.4, 3.8, 0.2], [i * HALF, 0, 0]);
    mb.along(P.cone(6), C.fire, [-6, 0, 0], [-9.5, 0, 0], 0.9);
  },
  beam: (mb) => {
    mb.add(P.box(), 0xfff2a0, [0.5, 0, 0], [1, 1, 1]);
  },
  laser: (mb) => {
    mb.add(P.box(), 0xff3446, [0.5, 0, 0], [1, 1, 1]);
  },
  bolt: (mb) => {
    mb.add(SHAPES.bolt(), C.flame, [0, 0, 0], [5, 12, 1.2], [HALF, 0, HALF]);
    mb.add(SHAPES.bolt(), C.white, [0, 0.5, 0], [2.4, 7, 1.3], [HALF, 0, HALF]);
  },
  fireball: (mb) => {
    mb.add(P.sphere(8, 6), C.flame, [0, 0, 0], 4.2);
    mb.add(P.sphere(6, 4), 0xfff6c8, [1.2, 0.6, 0], 2.2);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      mb.along(P.cone(5), C.fire, [-1, Math.cos(a) * 1.6, Math.sin(a) * 1.6], [-8.5, Math.cos(a) * 2.4, Math.sin(a) * 2.4], 1.6);
    }
  },
  shuriken: (mb) => {
    mb.add(SHAPES.star4(), C.steel, [0, 0, 0], [5.5, 5.5, 0.6], [HALF, 0, 0.3]);
    mb.add(P.cyl(8), C.darkMetal, [0, 0, 0], [1.3, 0.9, 1.3]);
  },
  potion: (mb) => {
    mb.add(P.sphere(8, 6), 0xb04aff, [0, 0, 0], 3.6);
    mb.along(P.cyl(6), tint(C.glass, 0.3), [0, 3, 0], [0, 5.6, 0], 1.2);
    mb.along(P.cyl(6), C.wood, [0, 5.6, 0], [0, 6.8, 0], 1.3);
    mb.add(P.sphere(5, 4), 0xe8c8ff, [1.4, 1.6, 1.8], 0.9);
  },
  thorn: (mb) => {
    mb.along(P.cone(5), 0x6b8a2a, [-4, 0, 0], [0.5, 0.6, 0], 1.4);
    mb.along(P.cone(5), 0x8a6a2a, [0.5, 0.6, 0], [4, 1.8, 0], 0.7);
    mb.add(P.sphere(5, 4), 0x6b8a2a, [0.5, 0.6, 0], 0.7);
  },
  orb: (mb) => {
    mb.add(P.sphere(10, 7), 0xb07aff, [0, 0, 0], 3.6);
    mb.add(P.sphere(6, 4), 0xf0e0ff, [0.8, 1, 0.8], 1.6);
    mb.add(P.torus(0.12, 4, 14), tint(0xb07aff, 0.4), [0, 0, 0], [5, 5, 5], [HALF, 0.4, 0]);
  },
  plasma: (mb) => {
    mb.add(P.sphere(8, 6), 0x5ff0ff, [0, 0, 0], [6, 3.4, 3.4]);
    mb.add(P.sphere(8, 6), 0xe8ffff, [1, 0, 0], [3.4, 2.2, 2.2]);
  },
  leaf: (mb) => {
    mb.add(SHAPES.leaf(), C.leaf, [0, 0, 0], [8, 8, 0.4], [HALF, 0, 0]);
    mb.along(P.box(), C.darkLeaf, [-4.6, 0.25, 0], [3.4, 0.25, 0], 0.25, 0.25);
  },
  blade: (mb) => {
    mb.along(P.box(), C.steel, [-2, 0, 0], [4, 0, 0], 1.8, 0.35);
    mb.along(P.cone(4), C.steel, [4, 0, 0], [6, 0, 0], 0.9, 0.18);
    mb.along(P.box(), C.gold, [-2.2, 0, 0], [-1.8, 0, 0], 3.2, 0.6);
    mb.along(P.cyl(6), 0x5a2a2a, [-4.8, 0, 0], [-2.2, 0, 0], 0.55);
  },
  shell: (mb) => {
    mb.along(P.cyl(8), 0x5f7a3a, [-4.5, 0, 0], [2, 0, 0], 2);
    mb.along(P.cone(8), 0x4a5f2c, [2, 0, 0], [5, 0, 0], 2);
    mb.add(P.torus(0.3, 4, 10), C.gold, [-0.5, 0, 0], [2, 2, 1.2], [0, HALF, 0]);
    for (let i = 0; i < 4; i++) mb.add(P.box(), C.darkMetal, [-4.8, 0, 0], [1.2, 4.6, 0.2], [i * HALF, 0, 0]);
  },
  crate: (mb) => {
    mb.add(P.box(), 0xb07a40, [0, 0, 0], 8);
    mb.add(P.box(), 0x7a4e26, [0, 0, 0], [8.4, 1.4, 8.4]);
    mb.add(P.box(), 0x7a4e26, [0, 0, 0], [1.4, 8.4, 8.4]);
    mb.add(P.sphere(6, 4), C.gold, [0, 4.2, 0], 1.3);
  },
  rock: (mb) => {
    mb.add(P.dodeca(), 0x8a847c, [0, 0, 0], [5.4, 4.6, 5]);
    mb.add(P.icosa(), 0x6e6860, [1.6, 2.2, 1.2], 2.2);
  },
};

export function buildProjectileGeometry(visual: string): THREE.BufferGeometry {
  const mb = new MB();
  (PROJ[visual] ?? PROJ.dart)(mb);
  return mb.geometry();
}

export const PROJECTILE_BUILDERS = PROJ;

/** Original cartoon "pop" burst drawn on a canvas (browser only). */
export function buildPopSpriteTexture(): THREE.Texture {
  const S = 128;
  const canvas: HTMLCanvasElement | OffscreenCanvas =
    typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: S, height: S }) : new OffscreenCanvas(S, S);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const cx = S / 2, cy = S / 2;
  const star = (pts: number, r0: number, r1: number, rot: number) => {
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const a = rot + (i * Math.PI) / pts;
      const r = i % 2 === 0 ? r0 * (0.85 + 0.15 * Math.sin(i * 2.3)) : r1;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  ctx.clearRect(0, 0, S, S);
  ctx.lineJoin = 'round';
  // outer burst
  star(11, 60, 34, 0.2);
  ctx.fillStyle = '#ff9a1f';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#7a2e08';
  ctx.stroke();
  // inner burst
  star(9, 44, 26, -0.1);
  const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 44);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#fff6b0');
  g.addColorStop(1, '#ffd23a');
  ctx.fillStyle = g;
  ctx.fill();
  // sparkle dots
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.4;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
