// Scripted, deterministic play strategies for the headless simulator.
// Strategies only act through real Commands (place / placeHero / upgrade / target / spot / ability / collect).
// They read World state but never mutate it directly. No Math.random — all choices are pure functions of state.
import { World, type Defender } from '../src/sim/world';
import type { AttackSpec, Footprint, SpecialTargetMode, TargetMode, DefenderDef, HeroDef } from '../src/sim/types';
import { MAP_W, MAP_H } from '../src/sim/types';
import { upgradeBlock, upgradePrice, type Tiers } from '../src/sim/defenders';
import { distToSeg } from '../src/sim/track';

// ---------------------------------------------------------------------------
// Placement candidates: grid points sorted by track coverage.
// ---------------------------------------------------------------------------
const GRID = 10;
const SAMPLE_STEP = 8;
const INF_COVER_RANGE = 260;

interface Cand { x: number; y: number; score: number }
interface MapGeo { samples: { x: number; y: number; track: number; dist: number }[]; los: { x: number; y: number; r: number }[]; staticValid: Map<string, { x: number; y: number }[]> }
const geoCache = new Map<string, MapGeo>();
const candCache = new Map<string, Cand[]>();

function geo(world: World): MapGeo {
  const key = world.map.id + '|' + (world.config.mode === 'reverse' ? 'r' : 'f');
  let g = geoCache.get(key);
  if (g) return g;
  const samples: MapGeo['samples'] = [];
  world.tracks.forEach((t, ti) => {
    for (let d = 0; d < t.length; d += SAMPLE_STEP) {
      const x = t.x(d), y = t.y(d);
      if (x < 0 || y < 0 || x > MAP_W || y > MAP_H) continue;
      samples.push({ x, y, track: ti, dist: d });
    }
  });
  const los = world.map.obstacles.filter((o) => o.blocksLOS).map((o) => ({ x: o.x, y: o.y, r: o.radius * 0.85 }));
  g = { samples, los, staticValid: new Map() };
  geoCache.set(key, g);
  return g;
}

/** Grid points valid on an empty map for this footprint/radius (cached per map). */
function staticValid(world: World, fp: Footprint, radius: number) {
  const g = geo(world);
  const key = fp + '|' + radius;
  let v = g.staticValid.get(key);
  if (v) return v;
  const empty = new World({ mapId: world.map.id, difficulty: 'steady', mode: 'sandbox', seed: 0 }, world.data);
  v = [];
  for (let y = GRID; y < MAP_H; y += GRID) for (let x = GRID; x < MAP_W; x += GRID) if (empty.placementError(fp, radius, x, y) === null) v.push({ x, y });
  g.staticValid.set(key, v);
  return v;
}

function losBlocked(los: MapGeo['los'], x0: number, y0: number, x1: number, y1: number) {
  for (const o of los) if (distToSeg(o.x, o.y, x0, y0, x1, y1) < o.r) return true;
  return false;
}

/** Candidates sorted by track coverage (number of in-map track samples within range, LOS-aware). */
export function coverageCandidates(world: World, fp: Footprint, radius: number, range: number, needsLOS: boolean): Cand[] {
  const r = range >= 9000 ? INF_COVER_RANGE : Math.round(range / 5) * 5;
  const key = `${world.map.id}|${world.config.mode === 'reverse' ? 'r' : 'f'}|${fp}|${radius}|${r}|${needsLOS ? 1 : 0}`;
  let c = candCache.get(key);
  if (c) return c;
  const g = geo(world);
  const r2 = r * r;
  c = [];
  for (const p of staticValid(world, fp, radius)) {
    let s = 0;
    for (const q of g.samples) {
      const dx = q.x - p.x, dy = q.y - p.y;
      if (dx * dx + dy * dy > r2) continue;
      if (needsLOS && g.los.length && losBlocked(g.los, p.x, p.y, q.x, q.y)) continue;
      s++;
    }
    c.push({ x: p.x, y: p.y, score: s });
  }
  c.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
  candCache.set(key, c);
  return c;
}

export type SpotMode = 'cover' | 'low' | 'buff';

export interface PlaceSpec { fp: Footprint; radius: number; range: number; needsLOS: boolean; buffRange: number }

function attackRange(attacks: AttackSpec[]): { range: number; los: boolean } {
  let range = 0, los = false;
  for (const a of attacks) {
    if (a.kind === 'income' || a.kind === 'buff') continue;
    if (a.range > range) range = a.range;
    if (a.kind === 'projectile' || a.kind === 'hitscan') los = los || (a.needsLOS ?? true);
  }
  return { range: range || 120, los };
}

export function defPlaceSpec(def: DefenderDef): PlaceSpec {
  const { range, los } = attackRange(def.attacks);
  const motionNoLos = def.motion !== 'static';
  return { fp: def.footprint, radius: def.radius, range, needsLOS: los && !motionNoLos, buffRange: def.buff?.range ?? 140 };
}
export function heroPlaceSpec(h: HeroDef): PlaceSpec {
  const { range, los } = attackRange(h.attacks);
  return { fp: h.footprint, radius: h.radius, range, needsLOS: los, buffRange: 0 };
}

/** Find a valid spot right now. */
export function findSpot(world: World, spec: PlaceSpec, mode: SpotMode): { x: number; y: number } | null {
  if (mode === 'buff') {
    // maximise value of own attacking defenders within buff range
    const list = coverageCandidates(world, spec.fp, spec.radius, 120, false);
    let best: Cand | null = null, bestS = -1;
    const br2 = (spec.buffRange * 0.9) ** 2;
    for (const p of list) {
      let s = 0;
      for (const d of world.defenders) {
        if (d.def && (d.def.category === 'support')) continue;
        const dx = d.x - p.x, dy = d.y - p.y;
        if (dx * dx + dy * dy <= br2) s += d.spent + 100;
      }
      s = s * 4 + p.score; // tie-break by coverage
      if (s > bestS && world.placementError(spec.fp, spec.radius, p.x, p.y) === null) { best = p; bestS = s; }
    }
    return best;
  }
  const list = coverageCandidates(world, spec.fp, spec.radius, spec.range, spec.needsLOS);
  if (mode === 'low') {
    for (let i = list.length - 1; i >= 0; i--) { const p = list[i]; if (world.placementError(spec.fp, spec.radius, p.x, p.y) === null) return p; }
    return null;
  }
  for (const p of list) if (world.placementError(spec.fp, spec.radius, p.x, p.y) === null) return p;
  return null;
}

/** A busy point on the track (most track samples within 60 units), within the first 75% of track 0. */
export function busyTrackPoint(world: World): { x: number; y: number } {
  const g = geo(world);
  const t0 = world.tracks[0];
  let best = { x: MAP_W / 2, y: MAP_H / 2 }, bs = -1;
  for (const p of g.samples) {
    if (p.track !== 0 || p.dist > t0.length * 0.75) continue;
    let s = 0;
    for (const q of g.samples) { const dx = q.x - p.x, dy = q.y - p.y; if (dx * dx + dy * dy < 3600) s++; }
    if (s > bs) { bs = s; best = { x: p.x, y: p.y }; }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Build-order plans
// ---------------------------------------------------------------------------
export type Step =
  | { k: 'place'; def: string; tag: string; spot?: SpotMode; alt?: string; target?: TargetMode | SpecialTargetMode }
  | { k: 'up'; tag: string; path: 0 | 1 | 2; to: number }
  | { k: 'hero'; spot?: SpotMode }
  | { k: 'wait'; round: number };

const P = (def: string, tag: string, o: { spot?: SpotMode; alt?: string; target?: TargetMode | SpecialTargetMode } = {}): Step => ({ k: 'place', def, tag, ...o });
const U = (tag: string, path: 0 | 1 | 2, to: number): Step => ({ k: 'up', tag, path, to });
const H = (spot: SpotMode = 'cover'): Step => ({ k: 'hero', spot });
const W = (round: number): Step => ({ k: 'wait', round });

export interface PlanDef { name: string; heroId: string | null; plan: Step[]; loop: Step[]; desc: string }

const PLANS: Record<string, PlanDef> = {
  primaryRush: {
    name: 'primaryRush', heroId: 'tamsin',
    desc: 'Pin Flinger / Spike Wheel / Powder Keg / Frost Totem heavy; camo via Hawkeye Goggles + Outpost; lead via Powder Keg & Boulder Heave; blimps via Skysunder keg & Avalanche Arm.',
    plan: [
      P('pinFlinger', 'a'), U('a', 2, 1), H(), U('a', 0, 2), U('a', 2, 2),
      P('spikeWheel', 'w'), U('w', 0, 2),
      P('pinFlinger', 'b'), U('b', 2, 2), U('b', 0, 2),
      P('powderKeg', 'k'), U('k', 0, 2), U('k', 1, 1),
      U('a', 0, 3), U('w', 2, 2), U('b', 0, 3),
      P('frostTotem', 'f'), U('f', 0, 2), U('f', 2, 3),
      U('k', 0, 3), U('w', 0, 3),
      P('outpost', 'op', { spot: 'buff' }), U('op', 0, 2),
      U('a', 0, 4),
      P('powderKeg', 'k2'), U('k2', 1, 2), U('k2', 2, 3),
      U('k', 0, 4), U('w', 0, 4), U('b', 0, 4),
      P('pinFlinger', 'c'), U('c', 2, 2), U('c', 1, 4),
      U('k2', 2, 4), U('f', 2, 4),
      U('a', 0, 5), U('k2', 2, 5),
      P('spikeWheel', 'w2'), U('w2', 0, 2), U('w2', 2, 4),
      U('f', 2, 5), U('c', 1, 5), U('w', 0, 5), U('k', 0, 5),
    ],
    loop: [P('powderKeg', 'kx'), U('kx', 1, 2), U('kx', 2, 4), P('pinFlinger', 'px'), U('px', 2, 2), U('px', 0, 4)],
  },
  militaryLine: {
    name: 'militaryLine', heroId: 'hollis',
    desc: 'Sharpshooters, Corsair/Deep Diver on water, Siege Mortar, Rotary Gunner (target first), Skyhawk; camo via Night Lenses / Spyglass / Flare Shells / Spotter Radar.',
    plan: [
      P('sharpshooter', 's1'), U('s1', 1, 1), U('s1', 0, 1),
      P('sharpshooter', 's0'), U('s0', 0, 1),
      P('rotaryGunner', 'rg', { target: 'first' }), U('rg', 0, 1), U('rg', 0, 2),
      H(),
      P('corsair', 'c1', { alt: 'deepDiver' }), U('c1', 0, 2), U('s1', 1, 2),
      U('s1', 0, 2), U('rg', 2, 2),
      P('siegeMortar', 'm1', { spot: 'low' }), U('m1', 0, 2), U('m1', 2, 1),
      U('c1', 2, 2), U('rg', 2, 3),
      U('s1', 0, 3), U('s0', 0, 2), U('s0', 1, 2),
      P('skyhawk', 'h1', { spot: 'low' }), U('h1', 0, 2), U('h1', 2, 3),
      U('rg', 2, 4), U('m1', 0, 4), U('s1', 0, 4),
      P('sharpshooter', 's2'), U('s2', 1, 2), U('s2', 0, 2), U('s2', 1, 4),
      U('c1', 0, 4), U('h1', 2, 4),
      U('s2', 1, 5), U('s1', 0, 5), U('rg', 2, 5), U('h1', 2, 5), U('m1', 0, 5), U('c1', 0, 5),
    ],
    loop: [P('sharpshooter', 'sx'), U('sx', 0, 2), U('sx', 1, 4), P('rotaryGunner', 'rx', { target: 'first' }), U('rx', 0, 2), U('rx', 2, 4)],
  },
  magicCore: {
    name: 'magicCore', heroId: 'seraphine',
    desc: 'Arcanists, Ronin (innate camo), Prism Titan (magic via Chromatic Tuning), Alchemist buffing; blimps via Seal Master / Arc Conduit.',
    plan: [
      P('arcanist', 'a1'), U('a1', 0, 1), P('ronin', 'r1'), H(), U('r1', 0, 2), U('a1', 0, 2), U('a1', 2, 2),
      U('r1', 2, 2),
      P('alchemist', 'al', { spot: 'buff' }), U('al', 0, 2),
      P('arcanist', 'a2'), U('a2', 0, 2), U('a2', 2, 2),
      U('r1', 0, 3), U('a1', 0, 3), U('al', 1, 2),
      P('ronin', 'r2'), U('r2', 2, 2), U('r2', 1, 3),
      U('a2', 0, 3), U('al', 0, 3),
      P('prismTitan', 'pt'), U('pt', 0, 2), U('pt', 0, 3), U('pt', 1, 2),
      U('r2', 1, 4), U('r1', 0, 4), U('a1', 0, 4),
      P('ronin', 'r3'), U('r3', 2, 2), U('r3', 0, 4),
      U('pt', 0, 4), U('r2', 1, 5), U('a1', 0, 5), U('r1', 0, 5),
      P('alchemist', 'al2', { spot: 'buff' }), U('al2', 1, 2), U('al2', 0, 4),
      U('pt', 0, 5),
    ],
    loop: [P('ronin', 'rx'), U('rx', 2, 2), U('rx', 1, 4), P('arcanist', 'ax'), U('ax', 2, 2), U('ax', 0, 4)],
  },
  economy: {
    name: 'economy', heroId: 'barnaby',
    desc: 'Minimal early defence, early Fruit Orchards (to 3-0-2 / 4-0-2), then strong tier-5s (Thunderclap Rifle, Grand Unsealing, Cataclysm Keg).',
    plan: [
      P('pinFlinger', 'd1'), U('d1', 2, 2), H(),
      P('fruitOrchard', 'o1', { spot: 'low' }), U('d1', 0, 2),
      P('fruitOrchard', 'o2', { spot: 'low' }),
      P('ronin', 'r1'), U('r1', 0, 2), U('o1', 0, 2), U('o2', 0, 2),
      P('powderKeg', 'k1'), U('k1', 0, 2), U('r1', 2, 2),
      P('fruitOrchard', 'o3', { spot: 'low' }), U('o3', 0, 2), U('o1', 2, 2), U('o2', 2, 2), U('o3', 2, 2),
      U('k1', 2, 2), U('r1', 0, 3),
      U('o1', 0, 3), U('o2', 0, 3), U('o3', 0, 3),
      P('sharpshooter', 's1'), U('s1', 0, 2), U('s1', 1, 2), U('s1', 0, 3),
      P('ronin', 'r2'), U('r2', 2, 2), U('r2', 1, 4),
      U('k1', 0, 4), U('r1', 0, 4), U('s1', 0, 4),
      U('o1', 0, 4),
      U('s1', 0, 5), U('r2', 1, 5), U('k1', 0, 5), U('r1', 0, 5),
      P('caltropForge', 'cf'), U('cf', 1, 2), U('cf', 0, 4),
    ],
    loop: [P('sharpshooter', 'sx'), U('sx', 1, 2), U('sx', 0, 4), P('ronin', 'rx'), U('rx', 2, 2), U('rx', 1, 4)],
  },
  balanced: {
    name: 'balanced', heroId: 'tamsin',
    desc: 'Mix of primary/military/magic, Outpost for camo + range, Caltrop Forge late; blimps via Blimp Breaker / Hull Breaker / Seal Master.',
    plan: [
      H(), P('pinFlinger', 'p1'), U('p1', 2, 2), U('p1', 0, 2),
      P('glaiveRanger', 'g1'), U('g1', 1, 2),
      P('powderKeg', 'k1'), U('k1', 0, 2),
      P('outpost', 'op', { spot: 'buff' }), U('op', 0, 2),
      U('g1', 2, 3), P('sharpshooter', 's1'), U('s1', 0, 2), U('s1', 1, 2),
      U('k1', 2, 2), U('p1', 0, 3),
      P('ronin', 'r1'), U('r1', 2, 2), U('r1', 1, 3),
      U('g1', 1, 4), U('s1', 0, 3), U('k1', 2, 3), U('p1', 0, 4),
      U('r1', 1, 4), U('s1', 0, 4), U('k1', 2, 4),
      P('caltropForge', 'cf'), U('cf', 1, 2), U('cf', 0, 3),
      U('op', 0, 3), U('cf', 0, 4),
      U('g1', 1, 5), U('s1', 0, 5), U('r1', 1, 5), U('k1', 2, 5), U('p1', 0, 5),
    ],
    loop: [P('sharpshooter', 'sx'), U('sx', 1, 2), U('sx', 0, 4), P('powderKeg', 'kx'), U('kx', 0, 2), U('kx', 2, 4)],
  },
};

export const STRATEGY_NAMES = Object.keys(PLANS);
export function planDef(name: string): PlanDef | undefined { return PLANS[name]; }

// ---------------------------------------------------------------------------
// singleTier2:<defId>[:a-b-c]
// ---------------------------------------------------------------------------
export const TIER2_COMBOS: Tiers[] = [[2, 2, 0], [2, 0, 2], [0, 2, 2]];
export function parseSingleTier2(name: string): { defId: string; combo: Tiers | null } | null {
  if (!name.startsWith('singleTier2:')) return null;
  const parts = name.split(':');
  const defId = parts[1];
  let combo: Tiers | null = null;
  if (parts[2]) { const t = parts[2].split('-').map(Number); combo = [t[0] | 0, t[1] | 0, t[2] | 0]; }
  return { defId, combo };
}
function tier2Plan(defId: string, combo: Tiers): PlanDef {
  const plan: Step[] = [P(defId, 't', { target: 'first' })];
  for (let p = 0 as 0 | 1 | 2; p < 3; p = (p + 1) as 0 | 1 | 2) if (combo[p] > 0) plan.push(U('t', p, combo[p]));
  return { name: `singleTier2:${defId}:${combo.join('-')}`, heroId: null, plan, loop: [], desc: 'single defender test' };
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------
export interface Strategy {
  name: string;
  heroId: string | null;
  /** Ticks between act() calls while a round is running. */
  interval: number;
  /** Issue commands; returns how many were issued. `idle` = between rounds. */
  act(world: World, idle: boolean): number;
  /** Debug: build-order progress. */
  progress(): string;
}

export function strategyHero(name: string): string | null {
  if (parseSingleTier2(name)) return null;
  const p = PLANS[name];
  if (!p) throw new Error(`unknown strategy '${name}' (known: ${STRATEGY_NAMES.join(', ')}, singleTier2:<defId>[:a-b-c])`);
  return p.heroId;
}

export function createStrategy(name: string, world: World): Strategy {
  const st2 = parseSingleTier2(name);
  const pd = st2 ? tier2Plan(st2.defId, st2.combo ?? [2, 2, 0]) : PLANS[name];
  if (!pd) throw new Error(`unknown strategy '${name}'`);
  return new PlanRunner(pd, world);
}

class PlanRunner implements Strategy {
  readonly name: string; readonly heroId: string | null; readonly interval = 12;
  private steps: Step[];
  private idx = 0;
  private loopN = 0;
  private tags = new Map<string, number>();     // tag -> defender id
  /** tags that could not be placed (kept for debugging) */
  readonly missing = new Set<string>();
  private pending: { tag: string; def: string; x: number; y: number; target?: TargetMode | SpecialTargetMode; tries: number } | null = null;
  private heroPending: { x: number; y: number; tries: number } | null = null;

  constructor(private pd: PlanDef, world: World) {
    this.name = pd.name; this.heroId = pd.heroId;
    this.steps = pd.plan.slice();
    void world;
  }

  progress() { return `${this.idx}/${this.steps.length} loop${this.loopN}`; }

  private def(world: World, tag: string): Defender | undefined {
    const id = this.tags.get(tag);
    return id === undefined ? undefined : world.defenderById(id);
  }

  act(world: World, idle: boolean): number {
    let issued = 0;
    const issue = (c: Parameters<World['issue']>[0]) => { world.issue(c); issued++; };
    // 1. resolve pending placement
    if (this.pending) {
      const p = this.pending;
      const d = world.defenders.find((q) => q.defId === p.def && q.x === p.x && q.y === p.y && !q.isHero);
      if (d) {
        this.tags.set(p.tag, d.id); this.pending = null;
        if (p.target) issue({ t: 'target', id: d.id, mode: p.target });
        if (d.def?.motion === 'heli') { issue({ t: 'target', id: d.id, mode: 'lockSpot' }); }
        if (d.def?.motion === 'spot' || d.def?.motion === 'heli') { const b = busyTrackPoint(world); issue({ t: 'spot', id: d.id, x: b.x, y: b.y }); }
      } else if (++p.tries > 3) { this.pending = null; } // failed (e.g. cash) — the step will be retried
      else return issued;
    }
    if (this.heroPending) {
      if (world.heroPlaced) this.heroPending = null;
      else if (++this.heroPending.tries > 3) this.heroPending = null;
      else return issued;
    }
    // 2. collect crates & banks (free actions)
    for (const c of world.crates) issue({ t: 'collect', crate: c.id });
    for (const d of world.defenders) if (d.bank > 0) issue({ t: 'collect', crate: -d.id });
    // 3. abilities
    if (!idle && world.balloons.length) {
      let blimp = false, far = false;
      for (const b of world.balloons) { if (b.isBlimp) blimp = true; if (b.progress > 0.55) far = true; }
      const busy = blimp || far || world.balloons.length >= 40;
      for (const d of world.defenders) {
        for (const ab of d.stats.abilities) {
          if ((d.abilityCd[ab.id] ?? 0) > 0) continue;
          const use = ab.kind === 'cashDrop' || (ab.kind === 'blimpStrike' ? blimp : busy);
          if (use) issue({ t: 'ability', id: d.id, ability: ab.id });
        }
      }
    } else if (idle) {
      for (const d of world.defenders) for (const ab of d.stats.abilities) if (ab.kind === 'cashDrop' && (d.abilityCd[ab.id] ?? 0) <= 0) issue({ t: 'ability', id: d.id, ability: ab.id });
    }
    // 4. build order
    const sandbox = world.config.mode === 'sandbox';
    let cash = world.cash;
    const localTiers = new Map<number, Tiers>();
    let guard = 0;
    while (guard++ < 40) {
      if (this.idx >= this.steps.length) {
        if (!this.pd.loop.length) break;
        const n = ++this.loopN;
        for (const s of this.pd.loop) this.steps.push('tag' in s ? { ...s, tag: s.tag + n } as Step : s);
      }
      const s = this.steps[this.idx];
      if (s.k === 'wait') { if (world.round >= s.round) { this.idx++; continue; } break; }
      if (s.k === 'hero') {
        const h = world.config.heroId ? world.data.heroes[world.config.heroId] : null;
        if (!h || world.heroPlaced) { this.idx++; continue; }
        const price = world.heroPrice();
        if (cash < price && !sandbox) break;
        const spot = findSpot(world, heroPlaceSpec(h), s.spot ?? 'cover');
        if (!spot) { this.idx++; continue; }
        issue({ t: 'placeHero', x: spot.x, y: spot.y });
        this.heroPending = { x: spot.x, y: spot.y, tries: 0 };
        this.idx++;
        return issued;
      }
      if (s.k === 'place') {
        let defId = s.def;
        if (!world.canUseDefender(defId) && s.alt) defId = s.alt;
        const def = world.data.defenders[defId];
        if (!def || !world.canUseDefender(defId)) { this.missing.add(s.tag); this.idx++; continue; }
        const price = world.defPrice(defId);
        if (cash < price && !sandbox) break;
        let spot = findSpot(world, defPlaceSpec(def), s.spot ?? 'cover');
        if (!spot && s.alt && world.data.defenders[s.alt]) {
          const altDef = world.data.defenders[s.alt];
          if (cash >= world.defPrice(s.alt) || sandbox) { const sp2 = findSpot(world, defPlaceSpec(altDef), s.spot ?? 'cover'); if (sp2) { spot = sp2; defId = s.alt; } }
        }
        if (!spot && def.footprint === 'water') {
          // no water on this map: fall back to a Sharpshooter so the plan keeps its shape
          const fb = 'sharpshooter';
          const sp3 = findSpot(world, defPlaceSpec(world.data.defenders[fb]), 'cover');
          if (sp3 && (cash >= world.defPrice(fb) || sandbox)) { spot = sp3; defId = fb; }
        }
        if (!spot) { this.missing.add(s.tag); this.idx++; continue; }
        issue({ t: 'place', def: defId, x: spot.x, y: spot.y });
        this.pending = { tag: s.tag, def: defId, x: spot.x, y: spot.y, target: s.target && world.data.defenders[defId].targetModes.includes(s.target) ? s.target : undefined, tries: 0 };
        this.idx++;
        return issued;
      }
      // upgrade
      const d = this.def(world, s.tag);
      if (!d || !d.def) { this.idx++; continue; }
      const tiers = localTiers.get(d.id) ?? ([d.tiers[0], d.tiers[1], d.tiers[2]] as Tiers);
      if (tiers[s.path] >= s.to) { this.idx++; continue; }
      const lock = world.config.tierLocks?.[d.defId] ?? 5;
      const taken = world.defenders.some((o) => o !== d && o.defId === d.defId && o.tiers[s.path] === 5);
      const blk = upgradeBlock(tiers, s.path, lock, taken);
      if (blk !== 'ok') { this.idx++; continue; }
      const cost = upgradePrice(d.def, s.path, tiers[s.path] + 1, world.config.difficulty, world.config.bonuses);
      if (cash < cost && !sandbox) break;
      issue({ t: 'upgrade', id: d.id, path: s.path });
      cash -= cost;
      tiers[s.path]++;
      localTiers.set(d.id, tiers);
    }
    return issued;
  }
}
