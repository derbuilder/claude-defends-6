// Round composition (owner: rounds). Authored rounds come from JSON; freeplay is generated deterministically.
import type { RoundDef, RoundGroup, BalloonType } from './types';
import authored from '../data/rounds/rounds.json';
import { rbeOf } from './balloons';

export const AUTHORED: RoundDef[] = authored as RoundDef[];

export interface SpawnEntry { tick: number; type: BalloonType; camo: boolean; regrow: boolean; fortified: boolean; track: number }

/** Deterministic freeplay round (beyond authored data). */
export function freeplayRound(round: number): RoundDef {
  const k = round - 100;
  const groups: RoundGroup[] = [];
  groups.push({ type: 'ceramic', count: 40 + k * 4, spacing: 6, start: 0, fortified: true, camo: k % 2 === 0, regrow: true });
  groups.push({ type: 'bruiser', count: 6 + (k >> 1), spacing: 70, start: 120, fortified: k % 3 === 0 });
  groups.push({ type: 'colossus', count: 2 + Math.floor(k / 3), spacing: 160, start: 300, fortified: k > 10 });
  groups.push({ type: 'phantom', count: 10 + k, spacing: 30, start: 200, fortified: k > 5 });
  if (k % 5 === 0) groups.push({ type: 'leviathan', count: 1 + Math.floor(k / 20), spacing: 300, start: 600, fortified: k > 25 });
  return { round, groups };
}

export function roundDef(round: number): RoundDef {
  if (round >= 1 && round <= AUTHORED.length) return AUTHORED[round - 1];
  return freeplayRound(round);
}

/** Expand a round into a spawn list sorted by tick (stable). Multi-track maps alternate by spawn index unless group.track set. */
export function expandRound(def: RoundDef, trackCount: number): SpawnEntry[] {
  const out: SpawnEntry[] = [];
  let alt = 0;
  for (const g of def.groups) {
    for (let i = 0; i < g.count; i++) {
      const track = g.track !== undefined && g.track >= 0 ? g.track % trackCount : (alt++ % trackCount);
      out.push({ tick: g.start + i * g.spacing, type: g.type, camo: !!g.camo, regrow: !!g.regrow, fortified: !!g.fortified, track });
    }
  }
  // stable sort by tick
  return out.map((e, i) => [e, i] as const).sort((a, b) => a[0].tick - b[0].tick || a[1] - b[1]).map((x) => x[0]);
}

export function roundRbe(def: RoundDef): number {
  let t = 0;
  for (const g of def.groups) t += g.count * rbeOf(g.type, !!g.fortified);
  return t;
}
