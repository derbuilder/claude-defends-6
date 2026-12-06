// Balloon definitions & pure layer logic (owner: balloons). Deterministic, data only.
import type { BalloonDef, BalloonType, DamageType, BalloonMods } from './types';

/** Red balloon speed in world units per tick at 1x. */
export const BASE_SPEED = 1.4;

const D = (d: BalloonDef) => d;

export const BALLOONS: Record<BalloonType, BalloonDef> = {
  red: D({ type: 'red', name: 'Red', hp: 1, speed: 1.0, rbe: 1, children: [], immune: [], isBlimp: false, fortifiable: false, radius: 9, color: 0xe8342c, pattern: 0 }),
  blue: D({ type: 'blue', name: 'Blue', hp: 1, speed: 1.4, rbe: 2, children: [{ type: 'red', count: 1 }], immune: [], isBlimp: false, fortifiable: false, radius: 9.5, color: 0x2f7fe8, pattern: 1 }),
  green: D({ type: 'green', name: 'Green', hp: 1, speed: 1.8, rbe: 3, children: [{ type: 'blue', count: 1 }], immune: [], isBlimp: false, fortifiable: false, radius: 10, color: 0x3cbf3a, pattern: 2 }),
  yellow: D({ type: 'yellow', name: 'Yellow', hp: 1, speed: 3.2, rbe: 4, children: [{ type: 'green', count: 1 }], immune: [], isBlimp: false, fortifiable: false, radius: 10.5, color: 0xf6d11d, pattern: 3 }),
  pink: D({ type: 'pink', name: 'Pink', hp: 1, speed: 3.5, rbe: 5, children: [{ type: 'yellow', count: 1 }], immune: [], isBlimp: false, fortifiable: false, radius: 10.5, color: 0xff6fb2, pattern: 4 }),
  black: D({ type: 'black', name: 'Black', hp: 1, speed: 1.8, rbe: 11, children: [{ type: 'pink', count: 2 }], immune: ['explosive'], isBlimp: false, fortifiable: false, radius: 8, color: 0x202024, pattern: 5 }),
  white: D({ type: 'white', name: 'White', hp: 1, speed: 2.0, rbe: 11, children: [{ type: 'pink', count: 2 }], immune: ['cold'], isBlimp: false, fortifiable: false, radius: 8, color: 0xf4f4f0, pattern: 6 }),
  purple: D({ type: 'purple', name: 'Purple', hp: 1, speed: 3.0, rbe: 11, children: [{ type: 'pink', count: 2 }], immune: ['fire', 'energy', 'plasma'], isBlimp: false, fortifiable: false, radius: 10, color: 0x8e3fd8, pattern: 7 }),
  lead: D({ type: 'lead', name: 'Lead', hp: 1, speed: 1.0, rbe: 23, children: [{ type: 'black', count: 2 }], immune: ['sharp'], isBlimp: false, fortifiable: true, radius: 11, color: 0x8a919c, pattern: 0 }),
  zebra: D({ type: 'zebra', name: 'Zebra', hp: 1, speed: 1.8, rbe: 23, children: [{ type: 'black', count: 1 }, { type: 'white', count: 1 }], immune: ['explosive', 'cold'], isBlimp: false, fortifiable: false, radius: 11, color: 0xdedede, pattern: 1 }),
  rainbow: D({ type: 'rainbow', name: 'Rainbow', hp: 1, speed: 2.2, rbe: 47, children: [{ type: 'zebra', count: 2 }], immune: [], isBlimp: false, fortifiable: false, radius: 11.5, color: 0xff9a2e, pattern: 2 }),
  ceramic: D({ type: 'ceramic', name: 'Ceramic', hp: 10, speed: 2.5, rbe: 104, children: [{ type: 'rainbow', count: 2 }], immune: [], isBlimp: false, fortifiable: true, radius: 12.5, color: 0xb86b2e, pattern: 3 }),
  hauler: D({ type: 'hauler', name: 'Hauler', hp: 200, speed: 1.0, rbe: 616, children: [{ type: 'ceramic', count: 4 }], immune: [], isBlimp: true, fortifiable: true, radius: 30, color: 0x3d8fd9, pattern: 0 }),
  bruiser: D({ type: 'bruiser', name: 'Bruiser', hp: 700, speed: 0.25, rbe: 3164, children: [{ type: 'hauler', count: 4 }], immune: [], isBlimp: true, fortifiable: true, radius: 38, color: 0xd33a3a, pattern: 0 }),
  colossus: D({ type: 'colossus', name: 'Colossus', hp: 4000, speed: 0.18, rbe: 16656, children: [{ type: 'bruiser', count: 4 }], immune: [], isBlimp: true, fortifiable: true, radius: 46, color: 0x6dbf2f, pattern: 0 }),
  phantom: D({ type: 'phantom', name: 'Phantom', hp: 400, speed: 2.75, rbe: 1024, children: [{ type: 'ceramic', count: 6 }], immune: ['sharp', 'explosive'], isBlimp: true, fortifiable: true, innateCamo: true, radius: 26, color: 0x3a3f47, pattern: 0 }),
  leviathan: D({ type: 'leviathan', name: 'Leviathan', hp: 20000, speed: 0.18, rbe: 56384, children: [{ type: 'colossus', count: 2 }, { type: 'phantom', count: 3 }], immune: [], isBlimp: true, fortifiable: true, immuneStatus: true, radius: 56, color: 0x2a2440, pattern: 0 }),
  // Boss Event only. hp is per tier (see BOSS_TIERS in world.ts); never spawned by authored rounds; leaking it ends the game.
  boss: D({ type: 'boss', name: 'Puffington, the Patchwork King', hp: 4000, speed: 0.13, rbe: 4000, children: [], immune: [], isBlimp: true, fortifiable: false, immuneStatus: true, radius: 66, color: 0xd8a24a, pattern: 0 }),
};

export const BALLOON_TYPES = Object.keys(BALLOONS) as BalloonType[];
export const NON_BLIMP_TYPES = BALLOON_TYPES.filter((t) => !BALLOONS[t].isBlimp);
export const BLIMP_TYPES = BALLOON_TYPES.filter((t) => BALLOONS[t].isBlimp);

/** Phantom children are camo + regrow ceramics regardless of parent mods. */
export function childMods(parent: BalloonType, mods: BalloonMods): BalloonMods {
  if (parent === 'phantom') return { camo: true, regrow: true, fortified: mods.fortified };
  return { camo: mods.camo, regrow: mods.regrow, fortified: mods.fortified };
}

/** HP of one layer of `type` considering fortified (and optional HP multiplier for blimps/freeplay). */
export function layerHp(type: BalloonType, fortified: boolean, blimpHpMul = 1, ceramicHpMul = 1): number {
  const d = BALLOONS[type];
  let hp = d.hp;
  if (d.isBlimp) hp = Math.max(1, Math.round(hp * blimpHpMul));
  else if (type === 'ceramic') hp = Math.max(1, Math.round(hp * ceramicHpMul));
  if (fortified && d.fortifiable) hp *= 2;
  return hp;
}

/** Can damage of `dmg` hurt this balloon layer? */
export function isImmune(type: BalloonType, dmg: DamageType): boolean {
  if (dmg === 'normal') return false;
  return BALLOONS[type].immune.includes(dmg);
}

/** Recursive RBE including fortified (and any HP multipliers). */
export function rbeOf(type: BalloonType, fortified = false, blimpHpMul = 1, ceramicHpMul = 1): number {
  const d = BALLOONS[type];
  let total = layerHp(type, fortified, blimpHpMul, ceramicHpMul);
  for (const c of d.children) total += c.count * rbeOf(c.type, fortified, blimpHpMul, ceramicHpMul);
  return total;
}

/** Lives lost when a balloon of this type (unpopped, full) leaks. Equals its RBE (spec). */
export function leakLives(type: BalloonType, fortified: boolean, currentLayerHp: number): number {
  const d = BALLOONS[type];
  let total = currentLayerHp;
  for (const c of d.children) total += c.count * rbeOf(c.type, fortified);
  return total;
}

// --- Regrow chain -------------------------------------------------------------
const regrowCache = new Map<string, BalloonType | null>();
/** The type one step closer to `orig` that `cur` regrows into, or null if cur is already orig / unreachable. */
export function regrowStep(orig: BalloonType, cur: BalloonType): BalloonType | null {
  if (orig === cur) return null;
  const key = orig + '>' + cur;
  const hit = regrowCache.get(key);
  if (hit !== undefined) return hit;
  // DFS from orig to cur in the child tree; return node before cur.
  let result = null as BalloonType | null;
  const dfs = (node: BalloonType, parent: BalloonType | null): boolean => {
    if (node === cur) { result = parent; return true; }
    for (const c of BALLOONS[node].children) if (dfs(c.type, node)) return true;
    return false;
  };
  dfs(orig, null);
  if (result !== null && BALLOONS[result as BalloonType].isBlimp) result = null; // never regrow into blimps
  regrowCache.set(key, result);
  return result;
}

/** Tier rank for "strong" targeting & UI ordering. */
export const BALLOON_RANK: Record<BalloonType, number> = {
  red: 1, blue: 2, green: 3, yellow: 4, pink: 5, black: 6, white: 6, purple: 7, lead: 8, zebra: 8,
  rainbow: 9, ceramic: 10, hauler: 11, phantom: 12, bruiser: 13, colossus: 14, leviathan: 15, boss: 20,
};
