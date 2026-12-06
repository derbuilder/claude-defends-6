// The deterministic simulation (owner: sim core). 60 Hz fixed tick, seeded RNG, integer economy.
import type {
  AbilityDef, AttackSpec, BalloonType, Command, DamageType, DefenderDef, DefenderStats, GameConfig, HeroDef,
  InputLog, LoggedCommand, MapDef, SimEvent, TargetMode, SpecialTargetMode, BalloonMods,
} from './types';
import { MAP_W, MAP_H } from './types';
import { BALLOONS, BASE_SPEED, BALLOON_RANK, childMods, isImmune, layerHp, leakLives, regrowStep } from './balloons';
import { Rng, dcos, dsin, datan2 } from './rng';
import { Track, pointInPoly, distToPolyEdge, distToSeg } from './track';
import { Grid } from './spatial';
import { expandRound, roundDef, type SpawnEntry } from './rounds';
import {
  DIFFICULTIES, DEFAULT_SELL_RATIO, SANDBOX_CASH, blimpHpMul, ceramicHpMul, popIncomeMilli, roundBonus, speedMul, startCash, startLives, MODES,
} from './economy';
import {
  type Tiers, type BuffAccum, emptyBuff, resolveStats, defenderEffects, upgradeBlock, upgradePrice, placePrice, sellValue,
  heroEffects, heroLevelFromXp, HERO_MAX_LEVEL,
} from './defenders';

// ---------------------------------------------------------------------------
export interface DataRegistry {
  defenders: Record<string, DefenderDef>;
  heroes: Record<string, HeroDef>;
  maps: Record<string, MapDef>;
}

interface Dot { dmg: number; interval: number; timer: number; ticks: number; type: DamageType; owner: Defender | null }

// ---------------------------------------------------------------------------
// Boss Event: Puffington, the Patchwork King
// ---------------------------------------------------------------------------
export const BOSS_EVERY = 20;
const BOSS_SHIELD_TICKS = 150;
/** While shielded the boss takes 1/BOSS_SHIELD_DIV damage. */
const BOSS_SHIELD_DIV = 5;
const BOSS_BOUNTY = 400;
const BOSS_BASE_HP = [450, 4000, 22000, 55000, 120000];
const BOSS_DIFF_MUL: Record<string, number> = { breeze: 0.7, steady: 1, brutal: 1.15, nightmare: 1.0 };
export function bossTierFor(round: number): number { return Math.max(1, Math.floor(round / BOSS_EVERY)); }
export function bossHp(tier: number, difficulty: string): number {
  const base = tier <= BOSS_BASE_HP.length ? BOSS_BASE_HP[tier - 1] : BOSS_BASE_HP[BOSS_BASE_HP.length - 1] * Math.pow(2.2, tier - BOSS_BASE_HP.length);
  return Math.round(base * (BOSS_DIFF_MUL[difficulty] ?? 1));
}
/** Escort wave shed at each phase (1..3) for a boss tier. */
export function bossEscort(tier: number, phase: number): { type: BalloonType; count: number; fortified?: boolean; camo?: boolean }[] {
  switch (Math.min(tier, 5)) {
    // escorts match what the regular rounds throw at that point of the game (r20 / r40 / r60 / r80 / r100)
    case 1: return [{ type: 'black', count: 1 + phase }, { type: 'white', count: phase }];
    case 2: return [{ type: 'zebra', count: 2 + phase }, ...(phase === 3 ? [{ type: 'rainbow' as BalloonType, count: 2 }] : [])];
    case 3: return [{ type: 'ceramic', count: 2 + phase }, ...(phase === 3 ? [{ type: 'hauler' as BalloonType, count: 1 }] : [])];
    case 4: return [{ type: 'ceramic', count: 3 + phase, fortified: true }, { type: 'hauler', count: phase }];
    default: return [{ type: 'hauler', count: 1 + phase }, { type: 'phantom', count: phase }, ...(phase === 3 ? [{ type: 'bruiser' as BalloonType, count: 1 }] : [])];
  }
}

export class Balloon {
  id = 0; type: BalloonType = 'red'; hp = 1; maxHp = 1; dist = 0; track = 0;
  camo = false; regrow = false; fortified = false; origType: BalloonType = 'red'; regrowTimer = 0;
  slowFactor = 1; slowTicks = 0; freezeTicks = 0; stunTicks = 0; dots: Dot[] | null = null;
  alive = false; spawnProj = -1; x = 0; y = 0; prevX = 0; prevY = 0; radius = 9; isBlimp = false; rank = 1;
  /** progress 0..1 along its track (for targeting & UI) */
  progress = 0;
  /** Boss Event: tier (1..), phases triggered (0..3), shield ticks left, damage accumulator while shielded. */
  bossTier = 0; bossPhase = 0; shieldTicks = 0; shieldAcc = 0;
}

export type Flight = 'straight' | 'boomerang' | 'homing' | 'lob' | 'static';
export class Projectile {
  id = 0; owner: Defender | null = null; attack!: AttackSpec; x = 0; y = 0; prevX = 0; prevY = 0; vx = 0; vy = 0;
  pierce = 1; damage = 1; dmgType: DamageType = 'sharp'; life = 60; maxLife = 60; hits: number[] = []; flight: Flight = 'straight';
  camo = false; angle = 0; turn = 0; speed = 0; target: Balloon | null = null; tx = 0; ty = 0; alive = false; visual = 'dart'; size = 5;
}

export class Defender {
  id = 0; defId = ''; def: DefenderDef | null = null; hero: HeroDef | null = null; isHero = false;
  x = 0; y = 0; radius = 12; tiers: Tiers = [0, 0, 0]; history: [number, number][] = [];
  stats!: DefenderStats; cooldowns: Record<string, number> = {}; targeting: TargetMode | SpecialTargetMode = 'first';
  pops = 0; cashGen = 0; spent = 0; angle = 0; ex = 0; ey = 0; evx = 0; evy = 0; spotX = 0; spotY = 0; motionT = 0; patrolDir = 1; patrolDist = 0;
  abilityCd: Record<string, number> = {}; rateBoostTicks = 0; rateBoostMul = 1; buff: BuffAccum = emptyBuff();
  xp = 0; level = 1; trackPoints: { track: number; dist: number }[] = []; placedTick = 0; piles: Projectile[] = [];
  skin = 0; bank = 0;
}

export interface Crate { id: number; x: number; y: number; value: number; ttl: number; owner: number }

export interface WorldStats {
  pops: number; cashEarned: number; livesLost: number; rbeLeaked: number; leaks: number; bossesDefeated: number; blimpsPopped: number; defendersPlaced: number;
  upgradesBought: number; tier5Bought: number; abilitiesUsed: number; continuesUsed: number; popsByDef: Record<string, number>;
  incomePerRound: number[];
}

export type WorldState = 'playing' | 'defeat' | 'won';

const LOS_SHRINK = 0.85;
const REGROW_TICKS = 180;
const MAX_PROJECTILES = 4000;
const MAX_PILES_PER_DEF = 40;
const CRATE_TTL = 900;

export class World {
  readonly config: GameConfig;
  readonly map: MapDef;
  readonly data: DataRegistry;
  readonly tracks: Track[];
  readonly rng: Rng;
  /** cosmetic stream (barks etc.) — kept separate so cosmetics never perturb gameplay RNG. */
  readonly fxRng: Rng;
  tick = 0;
  cash = 0; cashMilli = 0; lives = 0; round = 0;
  state: WorldState = 'playing';
  won = false;
  autoStart = false;
  roundActive = false; spawning = false;
  balloons: Balloon[] = []; projectiles: Projectile[] = []; defenders: Defender[] = []; crates: Crate[] = [];
  events: SimEvent[] = [];
  emitEvents = true;
  cursorX = MAP_W / 2; cursorY = MAP_H / 2;
  removedObstacles = new Set<string>();
  stats: WorldStats = { pops: 0, cashEarned: 0, livesLost: 0, rbeLeaked: 0, leaks: 0, bossesDefeated: 0, blimpsPopped: 0, defendersPlaced: 0, upgradesBought: 0, tier5Bought: 0, abilitiesUsed: 0, continuesUsed: 0, popsByDef: {}, incomePerRound: [] };
  log: LoggedCommand[] = [];
  heroPlaced = false;
  globalSlowTicks = 0; globalRapidTicks = 0;

  private pending: Command[] = [];
  private spawnQueue: { tick: number; e: SpawnEntry; round: number }[] = [];
  private spawnIdx = 0;
  private nextId = 1;
  private grid = new Grid<Balloon>();
  private balloonPool: Balloon[] = [];
  private projPool: Projectile[] = [];
  private t5: Record<string, number> = {};
  private losObstacles: { x: number; y: number; r: number; id: string }[] = [];
  private roundIncome = 0;
  private lastSpawnTick = -1; private lastSpawnTrack = -1; private sameTickCount = 0;
  readonly lastRound: number;
  readonly sellRatio: number;
  readonly startLivesValue: number;

  constructor(config: GameConfig, data: DataRegistry) {
    this.config = config;
    this.data = data;
    const map = data.maps[config.mapId];
    if (!map) throw new Error('unknown map ' + config.mapId);
    this.map = map;
    const reverse = config.mode === 'reverse';
    this.tracks = map.tracks.map((t) => new Track(reverse ? t.slice().reverse() : t));
    this.rng = new Rng(config.seed);
    this.fxRng = new Rng(config.seed ^ 0x5bd1e995);
    this.cash = startCash(config.mode, config.bonuses, config.mapId);
    this.startLivesValue = config.mode === 'sandbox' ? 999999 : startLives(config.difficulty, config.bonuses);
    this.lives = this.startLivesValue;
    this.lastRound = DIFFICULTIES[config.difficulty].lastRound;
    this.sellRatio = config.mode === 'sandbox' && config.sellRatio !== undefined ? config.sellRatio : DEFAULT_SELL_RATIO;
    this.autoStart = config.mode === 'endlessRush';
    if (config.startRound && config.startRound > 1) this.round = config.startRound - 1;
    this.rebuildLos();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------
  /** Queue a command; applied at the start of the next tick (and recorded in the log). */
  issue(cmd: Command) { this.pending.push(cmd); }

  /** Advance one fixed tick. */
  step() {
    if (this.pending.length) {
      const cmds = this.pending; this.pending = [];
      for (const c of cmds) { this.log.push({ tick: this.tick, cmd: c }); this.apply(c); }
    }
    if (this.state === 'defeat') { this.tick++; return; }
    if (this.config.mode === 'sandbox') this.cash = SANDBOX_CASH;
    this.tickSpawns();
    this.tickBalloons();
    this.rebuildGrid();
    this.tickDefenders();
    this.tickProjectiles();
    this.compact();
    this.tickCrates();
    this.tickRound();
    if (this.globalSlowTicks > 0) this.globalSlowTicks--;
    if (this.globalRapidTicks > 0) this.globalRapidTicks--;
    this.tick++;
  }

  drainEvents(): SimEvent[] { const e = this.events; this.events = []; return e; }

  exportLog(): InputLog { return { config: this.config, commands: this.log.slice(), endTick: this.tick }; }

  /** Deterministic state hash (FNV-1a over key state). */
  hash(): string {
    let h = 0x811c9dc5 >>> 0;
    const mix = (n: number) => { h ^= n & 0xffff; h = Math.imul(h, 0x01000193) >>> 0; h ^= (n >>> 16) & 0xffff; h = Math.imul(h, 0x01000193) >>> 0; };
    const f64 = new Float64Array(1); const u32 = new Uint32Array(f64.buffer);
    const mixf = (x: number) => { f64[0] = x; mix(u32[0]); mix(u32[1]); };
    mix(this.tick); mix(this.cash); mix(this.lives); mix(this.round); mix(this.stats.pops); mix(this.balloons.length); mix(this.projectiles.length);
    for (const b of this.balloons) { mixf(b.dist); mix(b.hp); mix(BALLOON_RANK[b.type]); }
    for (const d of this.defenders) { mix(d.pops); mix(d.cashGen); mix(d.tiers[0] * 100 + d.tiers[1] * 10 + d.tiers[2]); mixf(d.ex); mixf(d.ey); }
    for (const s of this.rng.state()) mix(s);
    return h.toString(16).padStart(8, '0');
  }

  summary() {
    return { tick: this.tick, round: this.round, cash: this.cash, lives: this.lives, pops: this.stats.pops, state: this.state, defenders: this.defenders.length, popsByDefender: this.defenders.map((d) => d.pops), hash: this.hash() };
  }

  // -------------------------------------------------------------------------
  // Placement & prices (also used by UI)
  // -------------------------------------------------------------------------
  defPrice(defId: string): number {
    const def = this.data.defenders[defId];
    return def ? placePrice(def, this.config.difficulty, this.config.bonuses) : 0;
  }
  heroPrice(): number {
    const h = this.config.heroId ? this.data.heroes[this.config.heroId] : null;
    return h ? placePrice({ cost: h.cost, category: h.category }, this.config.difficulty, this.config.bonuses) : 0;
  }
  upgradeCost(d: Defender, path: number): number {
    if (!d.def) return 0;
    const t = d.tiers[path] + 1;
    if (t > 5) return 0;
    return upgradePrice(d.def, path, t, this.config.difficulty, this.config.bonuses);
  }
  upgradeState(d: Defender, path: number) {
    if (!d.def) return 'maxed' as const;
    const lock = this.config.tierLocks?.[d.defId] ?? 5;
    const key = d.defId + ':' + path;
    const taken = this.t5[key] !== undefined && this.t5[key] !== d.id;
    return upgradeBlock(d.tiers, path, lock, taken);
  }
  sellPrice(d: Defender): number { return sellValue(d.spent, this.sellRatio); }

  /** Returns null if placement is valid, else a reason. */
  placementError(footprint: 'land' | 'water' | 'both', radius: number, x: number, y: number): string | null {
    if (x < radius || y < radius || x > MAP_W - radius || y > MAP_H - radius) return 'Outside the map';
    for (const t of this.tracks) if (t.distanceTo(x, y) < this.map.trackWidth + radius * 0.8) return 'Too close to the track';
    for (const p of this.map.blocked) if (pointInPoly(x, y, p)) return 'Blocked terrain';
    for (const o of this.map.obstacles) {
      if (this.removedObstacles.has(o.id)) continue;
      const dx = o.x - x, dy = o.y - y;
      if (dx * dx + dy * dy < (o.radius + radius * 0.8) ** 2) return 'Obstacle in the way';
    }
    for (const d of this.defenders) {
      const dx = d.x - x, dy = d.y - y;
      if (dx * dx + dy * dy < (d.radius + radius) ** 2) return 'Overlaps another defender';
    }
    let inWater = false, edge = Infinity;
    for (const w of this.map.water) { if (pointInPoly(x, y, w)) { inWater = true; edge = Math.min(edge, distToPolyEdge(x, y, w)); } }
    if (!inWater) for (const w of this.map.water) edge = Math.min(edge, distToPolyEdge(x, y, w));
    if (footprint === 'water' && (!inWater || edge < radius * 0.6)) return 'Needs water';
    if (footprint === 'land' && (inWater || edge < radius * 0.5)) return 'Needs land';
    for (const p of this.map.blocked) if (distToPolyEdge(x, y, p) < radius * 0.6) return 'Blocked terrain';
    return null;
  }

  canUseDefender(defId: string): boolean {
    const def = this.data.defenders[defId];
    if (!def) return false;
    const cat = MODES[this.config.mode].category;
    return !cat || def.category === cat;
  }

  defenderById(id: number): Defender | undefined { return this.defenders.find((d) => d.id === id); }

  // -------------------------------------------------------------------------
  // Commands
  // -------------------------------------------------------------------------
  private err(msg: string) { if (this.emitEvents) this.events.push({ e: 'error', msg }); }

  private apply(c: Command) {
    if (this.state === 'defeat' && c.t !== 'continue') return;
    switch (c.t) {
      case 'place': return this.cmdPlace(c.def, c.x, c.y, false);
      case 'placeHero': return this.cmdPlaceHero(c.x, c.y);
      case 'upgrade': return this.cmdUpgrade(c.id, c.path);
      case 'sell': return this.cmdSell(c.id);
      case 'target': { const d = this.defenderById(c.id); if (d && (d.def?.targetModes ?? ['first', 'last', 'close', 'strong']).includes(c.mode as never)) d.targeting = c.mode; else if (d?.isHero) d.targeting = c.mode; return; }
      case 'spot': { const d = this.defenderById(c.id); if (d) { d.spotX = clamp(c.x, 0, MAP_W); d.spotY = clamp(c.y, 0, MAP_H); } return; }
      case 'cursor': this.cursorX = clamp(c.x, -50, MAP_W + 50); this.cursorY = clamp(c.y, -50, MAP_H + 50); return;
      case 'start': return this.cmdStart();
      case 'auto': this.autoStart = c.on || this.config.mode === 'endlessRush'; return;
      case 'ability': return this.cmdAbility(c.id, c.ability);
      case 'removeObstacle': return this.cmdRemoveObstacle(c.obstacle);
      case 'power': return this.cmdPower(c);
      case 'collect': {
        if (c.crate < 0) { const d = this.defenderById(-c.crate); if (d && d.bank > 0) { const v = d.bank; d.bank = 0; this.addCash(v, d); } return; }
        const i = this.crates.findIndex((k) => k.id === c.crate); if (i >= 0) this.collectCrate(i); return; }
      case 'spawn': {
        if (this.config.mode !== 'sandbox') return;
        const n = Math.max(1, Math.min(200, Math.floor(c.count ?? 1)));
        const tr = Math.max(0, Math.min(this.tracks.length - 1, c.track ?? 0));
        for (let i = 0; i < n; i++) this.spawnQueue.push({ tick: this.tick + 1 + i * 10, e: { tick: 0, type: c.type, camo: !!c.mods.camo, regrow: !!c.mods.regrow, fortified: !!c.mods.fortified, track: tr }, round: Math.max(1, this.round) });
        this.spawnQueue.sort((x, y) => x.tick - y.tick);
        this.spawning = true;
        return;
      }
      case 'sandboxCash': return;
      case 'continue': return this.cmdContinue();
    }
  }

  private cmdPlace(defId: string, x: number, y: number, free: boolean): Defender | null {
    const def = this.data.defenders[defId];
    if (!def) { this.err('Unknown defender'); return null; }
    if (!this.canUseDefender(defId)) { this.err('Not allowed in this mode'); return null; }
    const price = free ? 0 : this.defPrice(defId);
    if (this.cash < price) { this.err('Not enough cash'); return null; }
    const e = this.placementError(def.footprint, def.radius, x, y);
    if (e) { this.err(e); return null; }
    this.cash -= price;
    const d = new Defender();
    d.id = this.nextId++; d.defId = defId; d.def = def; d.x = x; d.y = y; d.ex = x; d.ey = y; d.radius = def.radius;
    d.spent = price; d.targeting = def.targetModes[0] ?? 'first'; d.placedTick = this.tick;
    this.initMotion(d);
    this.defenders.push(d);
    this.stats.defendersPlaced++;
    this.refreshAllStats();
    this.computeTrackPoints(d);
    if (this.emitEvents) this.events.push({ e: 'place', defender: d.id, def: defId });
    return d;
  }

  private cmdPlaceHero(x: number, y: number) {
    const hero = this.config.heroId ? this.data.heroes[this.config.heroId] : null;
    if (!hero) { this.err('No hero selected'); return; }
    if (this.heroPlaced) { this.err('Hero already placed'); return; }
    const price = this.heroPrice();
    if (this.cash < price) { this.err('Not enough cash'); return; }
    const e = this.placementError(hero.footprint, hero.radius, x, y);
    if (e) { this.err(e); return; }
    this.cash -= price;
    const d = new Defender();
    d.id = this.nextId++; d.defId = hero.id; d.hero = hero; d.isHero = true; d.x = x; d.y = y; d.ex = x; d.ey = y; d.radius = hero.radius;
    d.spent = price; d.targeting = 'first'; d.placedTick = this.tick;
    this.defenders.push(d);
    this.heroPlaced = true;
    this.refreshAllStats();
    this.computeTrackPoints(d); // hero spike attacks need their track points too
    if (this.emitEvents) { this.events.push({ e: 'place', defender: d.id, def: hero.id }); this.bark(hero.barks.place); }
  }

  private cmdUpgrade(id: number, path: 0 | 1 | 2) {
    const d = this.defenderById(id);
    if (!d || !d.def) return;
    const st = this.upgradeState(d, path);
    if (st !== 'ok') { this.err(st === 'crosspath' ? 'Crosspath limit reached' : st === 'locked' ? 'Tier locked — earn more XP' : st === 'tier5Taken' ? 'Only one tier-5 of this path at a time' : 'Path maxed'); return; }
    const cost = this.upgradeCost(d, path);
    if (this.cash < cost) { this.err('Not enough cash'); return; }
    this.cash -= cost; d.spent += cost;
    d.tiers[path]++;
    d.history.push([path, d.tiers[path]]);
    if (d.tiers[path] === 5) { this.t5[d.defId + ':' + path] = d.id; this.stats.tier5Bought++; }
    this.stats.upgradesBought++;
    this.refreshAllStats();
    this.computeTrackPoints(d);
    if (this.emitEvents) this.events.push({ e: 'upgrade', defender: d.id, path, tier: d.tiers[path] });
  }

  private cmdSell(id: number) {
    if (this.config.mode === 'purist') { this.err('No selling in Purist Run'); return; }
    const i = this.defenders.findIndex((d) => d.id === id);
    if (i < 0) return;
    const d = this.defenders[i];
    const v = this.sellPrice(d);
    this.cash += v;
    for (const k of Object.keys(this.t5)) if (this.t5[k] === d.id) delete this.t5[k];
    for (const p of d.piles) p.alive = false;
    this.defenders.splice(i, 1);
    if (d.isHero) this.heroPlaced = false;
    for (const p of this.projectiles) if (p.owner === d) p.owner = null;
    this.refreshAllStats();
    if (this.emitEvents) this.events.push({ e: 'sell', defender: d.id, value: v });
  }

  private cmdStart() {
    if (this.state !== 'playing' && this.state !== 'won') return;
    if (this.roundActive) return;
    this.startRound();
  }

  private cmdContinue() {
    if (this.state !== 'defeat' || this.config.mode === 'purist') return;
    this.state = 'playing';
    this.lives = this.config.difficulty === 'nightmare' ? 1 : this.startLivesValue;
    for (const b of this.balloons) this.releaseBalloon(b);
    this.balloons.length = 0;
    for (const p of this.projectiles) if (p.flight !== 'static') p.alive = false;
    this.stats.continuesUsed++;
    // restart the current round
    this.spawnQueue.length = 0; this.spawnIdx = 0;
    this.roundActive = false; this.spawning = false;
    this.round = Math.max(0, this.round - 1);
    this.startRound();
  }

  private cmdAbility(id: number, abilityId: string) {
    const d = this.defenderById(id);
    if (!d) return;
    const ab = d.stats.abilities.find((a) => a.id === abilityId);
    if (!ab) return;
    if ((d.abilityCd[abilityId] ?? 0) > 0) { this.err('Ability recharging'); return; }
    d.abilityCd[abilityId] = ab.cooldown;
    this.stats.abilitiesUsed++;
    this.runAbility(d, ab);
    if (this.emitEvents) this.events.push({ e: 'ability', defender: d.id, ability: ab.id, kind: ab.kind });
  }

  private cmdRemoveObstacle(id: string) {
    const o = this.map.obstacles.find((x) => x.id === id);
    if (!o || o.removeCost <= 0 || this.removedObstacles.has(id)) return;
    const cost = this.config.mode === 'sandbox' ? 0 : o.removeCost;
    if (this.cash < cost) { this.err('Not enough cash'); return; }
    this.cash -= cost;
    this.removedObstacles.add(id);
    this.rebuildLos();
  }

  private cmdPower(c: Extract<Command, { t: 'power' }>) {
    if (this.config.mode === 'purist') { this.err('No powers in Purist Run'); return; }
    switch (c.power) {
      case 'cashDrop': this.addCash(this.halfCash(1000), null); break;
      case 'rapidFire': this.globalRapidTicks = 900; break;
      case 'roadSpikes': for (let t = 0; t < this.tracks.length; t++) this.spawnPile(null, t, this.tracks[t].length * 0.85, 40, 1, 'normal', 3600); break;
      case 'instantDefender': {
        const d = this.cmdPlace(c.def ?? 'pinFlinger', c.x ?? 0, c.y ?? 0, true);
        if (d && d.def) { for (const [p, n] of [[0, 2], [2, 2]] as const) for (let k = 0; k < n; k++) { d.tiers[p]++; d.history.push([p, d.tiers[p]]); } this.refreshAllStats(); }
        break;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Rounds
  // -------------------------------------------------------------------------
  private startRound() {
    this.round++;
    const def = roundDef(this.round);
    const entries = expandRound(def, this.tracks.length);
    const base = this.tick;
    const startAt = this.spawnQueue.length > this.spawnIdx ? Math.max(base, this.spawnQueue[this.spawnQueue.length - 1].tick + 30) : base;
    for (const e of entries) this.spawnQueue.push({ tick: startAt + e.tick, e, round: this.round });
    if (this.config.mode === 'bossEvent' && this.round % BOSS_EVERY === 0) {
      // the boss floats in shortly after the round's first wave, on track 0
      const be: SpawnEntry = { tick: 150, type: 'boss', camo: false, regrow: false, fortified: false, track: 0 };
      this.spawnQueue.push({ tick: startAt + 150, e: be, round: this.round });
      this.spawnQueue.sort((a, b) => a.tick - b.tick);
    }
    this.roundActive = true; this.spawning = true;
    this.roundIncome = 0;
    if (this.emitEvents) this.events.push({ e: 'roundStart', round: this.round });
  }

  private tickSpawns() {
    const q = this.spawnQueue;
    while (this.spawnIdx < q.length && q[this.spawnIdx].tick <= this.tick) {
      const { e, round } = q[this.spawnIdx++];
      const mods: BalloonMods = { camo: e.camo, regrow: e.regrow, fortified: e.fortified };
      let d = 0;
      if (this.lastSpawnTick === this.tick && this.lastSpawnTrack === e.track) { this.sameTickCount++; d = -6 * this.sameTickCount; }
      else { this.sameTickCount = 0; }
      this.lastSpawnTick = this.tick; this.lastSpawnTrack = e.track;
      const sb = this.spawnBalloon(e.type, mods, e.track, d, -1, e.type, round);
      if (sb.type === 'boss' && this.emitEvents) this.events.push({ e: 'bossSpawn', tier: sb.bossTier, hp: sb.maxHp, id: sb.id });
    }
    if (this.spawnIdx >= q.length && this.spawning) {
      this.spawning = false;
      q.length = 0; this.spawnIdx = 0;
    }
  }

  private tickRound() {
    if (!this.roundActive) return;
    const rush = this.config.mode === 'endlessRush';
    if (rush && !this.spawning) {
      if (this.round >= this.lastRound && !this.won) {
        if (this.balloons.length === 0) { this.endRound(); }
        return;
      }
      this.endRound();
      this.startRound();
      return;
    }
    if (!this.spawning && this.balloons.length === 0) {
      this.endRound();
      if (this.autoStart && this.state === 'playing' && !(this.won && this.round === this.lastRound)) this.startRound();
    }
  }

  private endRound() {
    this.roundActive = false;
    const r = this.round;
    const bonus = roundBonus(r, this.config.mode, this.config.mapId);
    this.addCash(bonus, null);
    // income towers → crates
    if (this.config.mode !== 'purist') {
      for (const d of this.defenders) {
        const inc = this.halfCash(d.stats.income);
        if (inc <= 0) continue;
        if (d.stats.extra['bank']) {
          const cap = d.stats.extra['bankCap'] ?? 10000;
          const pct = d.stats.extra['bankInterestPct'] ?? 0;
          d.bank = Math.min(cap, d.bank + inc + Math.floor((d.bank * pct) / 100));
          continue;
        }
        if (d.stats.extra['autoCollect']) { this.addCash(inc, d); continue; }
        const n = Math.max(1, Math.min(12, Math.round(d.stats.extra['crates'] ?? 4)));
        const per = Math.floor(inc / n); const rem = inc - per * n;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * 6.283185307179586 + this.rng.next() * 0.5;
          const rr = d.radius + 14 + this.rng.next() * 18;
          const crate: Crate = { id: this.nextId++, x: clamp(d.x + dcos(a) * rr, 10, MAP_W - 10), y: clamp(d.y + dsin(a) * rr, 10, MAP_H - 10), value: per + (k === 0 ? rem : 0), ttl: CRATE_TTL, owner: d.id };
          this.crates.push(crate);
          if (this.emitEvents) this.events.push({ e: 'crate', id: crate.id, x: crate.x, y: crate.y, value: crate.value });
        }
      }
    }
    // hero xp
    for (const d of this.defenders) if (d.isHero) this.addHeroXp(d, 40 + 8 * r);
    this.stats.incomePerRound[r] = this.roundIncome + bonus;
    if (this.emitEvents) this.events.push({ e: 'roundEnd', round: r, bonus });
    if (r === this.lastRound && !this.won && this.config.mode !== 'sandbox') {
      this.won = true; this.state = 'won';
      if (this.emitEvents) this.events.push({ e: 'victory' });
    }
  }

  // -------------------------------------------------------------------------
  // Balloons
  // -------------------------------------------------------------------------
  spawnBalloon(type: BalloonType, mods: BalloonMods, track: number, distOffset: number, projId: number, origType: BalloonType, round = this.round): Balloon {
    const b = this.balloonPool.pop() ?? new Balloon();
    const def = BALLOONS[type];
    const r = Math.max(1, round);
    let hpMul = blimpHpMul(r), cerMul = ceramicHpMul(r);
    if (this.config.mode === 'doubleHealth') { hpMul *= 2; cerMul *= 2; }
    b.id = this.nextId++; b.type = type; b.track = track % this.tracks.length;
    b.fortified = !!mods.fortified;
    b.hp = layerHp(type, b.fortified, hpMul, cerMul); b.maxHp = b.hp;
    b.camo = !!mods.camo || !!def.innateCamo; b.regrow = !!mods.regrow && !def.isBlimp; b.origType = origType;
    b.regrowTimer = REGROW_TICKS; b.slowFactor = 1; b.slowTicks = 0; b.freezeTicks = 0; b.stunTicks = 0; b.dots = null;
    b.alive = true; b.spawnProj = projId; b.radius = def.radius; b.isBlimp = def.isBlimp; b.rank = BALLOON_RANK[type];
    b.bossTier = 0; b.bossPhase = 0; b.shieldTicks = 0; b.shieldAcc = 0;
    if (type === 'boss') { b.bossTier = bossTierFor(r); b.hp = b.maxHp = bossHp(b.bossTier, this.config.difficulty); }
    const t = this.tracks[b.track];
    b.dist = distOffset; // may be negative for same-tick spawns: queued just behind the entry (Track clamps positions)
    b.x = t.x(b.dist); b.y = t.y(b.dist); b.prevX = b.x; b.prevY = b.y; b.progress = b.dist / t.length;
    this.balloons.push(b);
    return b;
  }

  private spawnChildAt(parent: Balloon, type: BalloonType, mods: BalloonMods, offset: number, projId: number): Balloon {
    const b = this.spawnBalloon(type, mods, parent.track, 0, projId, parent.regrow ? parent.origType : type, this.round);
    const t = this.tracks[b.track];
    b.dist = Math.max(0, parent.dist - offset);
    b.x = t.x(b.dist); b.y = t.y(b.dist); b.prevX = parent.x; b.prevY = parent.y; b.progress = b.dist / t.length;
    // children keep slow (not freeze/stun) for a natural feel
    if (parent.slowTicks > 0) { b.slowFactor = parent.slowFactor; b.slowTicks = parent.slowTicks; }
    return b;
  }

  /** Boss crosses a 25% HP gate: sheds an escort wave behind it and raises a shield. */
  private bossPhase(b: Balloon) {
    b.bossPhase++;
    b.shieldTicks = BOSS_SHIELD_TICKS; b.shieldAcc = 0;
    const esc = bossEscort(b.bossTier, b.bossPhase);
    // reinforcements enter from the start of the boss's track (they face the whole defence), 20 ticks apart
    let k = 0;
    for (const g of esc) for (let i = 0; i < g.count; i++) {
      const e: SpawnEntry = { tick: 0, type: g.type, camo: !!g.camo, regrow: false, fortified: !!g.fortified, track: b.track };
      this.spawnQueue.push({ tick: this.tick + 1 + 20 * k++, e, round: this.round });
    }
    this.spawnQueue.sort((x, y) => x.tick - y.tick);
    this.spawning = true;
    if (this.emitEvents) this.events.push({ e: 'bossPhase', phase: b.bossPhase, x: b.x, y: b.y });
  }

  /** Half Cash mode halves every income source (pops/round bonus/start cash are handled in economy.ts). */
  private halfCash(v: number): number { return this.config.mode === 'halfCash' ? Math.floor(v / 2) : v; }

  private releaseBalloon(b: Balloon) { b.alive = false; b.dots = null; this.balloonPool.push(b); }

  private tickBalloons() {
    const sm = speedMul(this.round);
    const gslow = this.globalSlowTicks > 0;
    const bs = this.balloons;
    for (let i = 0, n = bs.length; i < n; i++) {
      const b = bs[i];
      if (!b.alive) continue;
      b.prevX = b.x; b.prevY = b.y;
      const def = BALLOONS[b.type];
      // DoTs
      if (b.dots) {
        for (let k = b.dots.length - 1; k >= 0; k--) {
          const dt = b.dots[k];
          if (--dt.timer <= 0) { dt.timer = dt.interval; this.damage(b, dt.dmg, dt.type, dt.owner, -2, true); }
          if (--dt.ticks <= 0) b.dots?.splice(k, 1);
          if (!b.alive) break;
        }
        if (!b.alive) continue;
        if (b.dots && b.dots.length === 0) b.dots = null;
      }
      // regrow
      if (b.regrow && b.type !== b.origType) {
        if (--b.regrowTimer <= 0) {
          b.regrowTimer = REGROW_TICKS;
          const up = regrowStep(b.origType, b.type);
          if (up) {
            b.type = up; const nd = BALLOONS[up];
            b.hp = layerHp(up, b.fortified, blimpHpMul(this.round), ceramicHpMul(this.round) * (this.config.mode === 'doubleHealth' ? 2 : 1));
            b.maxHp = b.hp; b.radius = nd.radius; b.rank = BALLOON_RANK[up];
          }
        }
      }
      if (b.shieldTicks > 0) b.shieldTicks--;
      // movement
      let mv = BASE_SPEED * def.speed * sm;
      if (b.freezeTicks > 0) { b.freezeTicks--; mv = 0; }
      if (b.stunTicks > 0) { b.stunTicks--; mv = 0; }
      if (b.slowTicks > 0) { b.slowTicks--; mv *= b.slowFactor; if (b.slowTicks === 0) b.slowFactor = 1; }
      if (gslow && !def.immuneStatus) mv *= 0.5;
      b.dist += mv;
      const t = this.tracks[b.track];
      if (b.dist >= t.length) { this.leak(b); continue; }
      b.x = t.x(b.dist); b.y = t.y(b.dist); b.progress = b.dist / t.length;
    }
  }

  private leak(b: Balloon) {
    const lost = b.type === 'boss' ? Math.max(1, this.lives) : leakLives(b.type, b.fortified, b.hp);
    b.alive = false;
    this.stats.leaks++; this.stats.rbeLeaked += lost;
    if (this.config.mode === 'sandbox') { if (this.emitEvents) this.events.push({ e: 'leak', type: b.type, lives: 0 }); return; }
    this.lives -= lost; this.stats.livesLost += lost;
    if (this.emitEvents) {
      this.events.push({ e: 'leak', type: b.type, lives: lost });
      const hero = this.defenders.find((d) => d.isHero);
      if (hero?.hero && this.fxRng.next() < 0.35) this.bark(hero.hero.barks.lifeLost);
    }
    if (this.config.mode === 'purist' || this.lives <= 0) {
      this.lives = Math.max(0, this.lives);
      if (this.config.mode === 'purist') this.lives = 0;
      this.state = 'defeat';
      if (this.emitEvents) this.events.push({ e: 'defeat' });
    }
  }

  private rebuildGrid() {
    this.grid.clear();
    const bs = this.balloons;
    for (let i = 0; i < bs.length; i++) if (bs[i].alive) this.grid.insert(bs[i]);
  }

  /**
   * Apply damage to a balloon. Handles immunity, camo, layer pops, overflow to children, cash, pops, events.
   * projId: projectile id (children become immune to that projectile); -1 for non-projectile; -2 for DoT.
   */
  damage(b: Balloon, dmg: number, type: DamageType, owner: Defender | null, projId: number, camoOk: boolean): void {
    if (!b.alive || dmg <= 0) return;
    if (b.camo && !camoOk) return;
    if (isImmune(b.type, type)) return;
    if (b.bossTier) {
      if (b.shieldTicks > 0) { b.shieldAcc += dmg; dmg = Math.floor(b.shieldAcc / BOSS_SHIELD_DIV); b.shieldAcc -= dmg * BOSS_SHIELD_DIV; if (dmg <= 0) return; }
      // phase gates: damage never skips past the next 25% threshold — the boss sheds escorts and shields there
      if (b.bossPhase < 3) {
        const gate = Math.ceil(b.maxHp * (0.75 - 0.25 * b.bossPhase));
        if (b.hp - dmg <= gate) { const take = b.hp - gate; if (take > 0) { b.hp -= take; this.creditPops(owner, take, b); } this.bossPhase(b); return; }
      }
    }
    if (dmg < b.hp) {
      b.hp -= dmg;
      this.creditPops(owner, dmg, b);
      if (b.isBlimp && this.emitEvents && (this.tick & 3) === 0) this.events.push({ e: 'blimpHit', x: b.x, y: b.y, type: b.type });
      return;
    }
    const overflow = dmg - b.hp;
    this.popLayer(b, overflow, type, owner, projId, camoOk);
  }

  private popLayer(b: Balloon, overflow: number, type: DamageType, owner: Defender | null, projId: number, camoOk: boolean) {
    const def = BALLOONS[b.type];
    this.creditPops(owner, b.hp, b);
    b.alive = false;
    // +1 cash per layer
    this.addPopCash(owner);
    if (def.isBlimp) {
      this.stats.blimpsPopped++;
      if (b.bossTier) {
        const bounty = this.config.mode === 'purist' ? 0 : this.halfCash(BOSS_BOUNTY * b.bossTier);
        if (bounty) this.addCash(bounty, owner);
        this.stats.bossesDefeated++;
        if (this.emitEvents) this.events.push({ e: 'bossDefeated', tier: b.bossTier, bounty, x: b.x, y: b.y });
      }
      if (this.emitEvents) {
        this.events.push({ e: 'blimpPop', x: b.x, y: b.y, type: b.type });
        const hero = this.defenders.find((d) => d.isHero);
        if (hero?.hero && this.fxRng.next() < 0.25) this.bark(hero.hero.barks.blimp);
      }
    } else if (this.emitEvents) this.events.push({ e: 'pop', x: b.x, y: b.y, type: b.type, dmgType: type });
    const mods = childMods(b.type, b);
    let k = 0;
    const spacing = def.isBlimp ? 10 : 3.5;
    for (const c of def.children) {
      for (let i = 0; i < c.count; i++) {
        const child = this.spawnChildAt(b, c.type, mods, k * spacing, projId);
        if (b.type === 'phantom') { child.camo = true; child.regrow = true; child.origType = 'ceramic'; }
        k++;
        if (overflow > 0) this.damage(child, overflow, type, owner, projId, camoOk || !child.camo);
      }
    }
  }

  private creditPops(owner: Defender | null, n: number, _b: Balloon) {
    this.stats.pops += n;
    if (owner) {
      owner.pops += n;
      const key = owner.defId;
      this.stats.popsByDef[key] = (this.stats.popsByDef[key] ?? 0) + n;
      if (owner.isHero) this.addHeroXp(owner, n);
    }
  }

  private addPopCash(owner: Defender | null) {
    this.cashMilli += popIncomeMilli(this.round, this.config.mode, this.config.mapId);
    if (this.cashMilli >= 1000) {
      const whole = Math.floor(this.cashMilli / 1000);
      this.cashMilli -= whole * 1000;
      this.addCash(whole, owner);
      this.roundIncome += whole;
    }
  }

  addCash(n: number, owner: Defender | null) {
    if (n <= 0) return;
    this.cash += n;
    this.stats.cashEarned += n;
    if (owner) owner.cashGen += n;
  }

  private compact() {
    // stable compaction keeps deterministic order
    const bs = this.balloons;
    let w = 0;
    for (let i = 0; i < bs.length; i++) { const b = bs[i]; if (b.alive) bs[w++] = b; else { b.dots = null; this.balloonPool.push(b); } }
    bs.length = w;
    const ps = this.projectiles;
    w = 0;
    for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p.alive) ps[w++] = p; else { p.target = null; p.owner = null; this.projPool.push(p); } }
    ps.length = w;
  }

  // -------------------------------------------------------------------------
  // Defenders
  // -------------------------------------------------------------------------
  private initMotion(d: Defender) {
    const def = d.def!;
    if (def.motion === 'spot' || def.motion === 'heli') {
      // default spot: nearest point of the first track
      const t = this.tracks[0];
      const nd = t.nearestDist(d.x, d.y);
      d.spotX = t.x(nd); d.spotY = t.y(nd);
    }
    if (def.motion === 'orbit') { d.motionT = 0; d.ex = MAP_W / 2 + 280; d.ey = MAP_H / 2; }
  }

  private computeTrackPoints(d: Defender) {
    d.trackPoints = [];
    const spike = d.stats.attacks.find((a) => a.kind === 'trackSpike');
    if (!spike) return;
    const r = spike.range;
    for (let ti = 0; ti < this.tracks.length; ti++) {
      const t = this.tracks[ti];
      for (let dist = 0; dist < t.length; dist += 6) {
        const x = t.x(dist), y = t.y(dist);
        if (x < 0 || y < 0 || x > MAP_W || y > MAP_H) continue;
        const dx = x - d.x, dy = y - d.y;
        if (dx * dx + dy * dy <= r * r) d.trackPoints.push({ track: ti, dist });
      }
    }
  }

  /** Recompute stats for every defender (buff auras depend on neighbours). */
  refreshAllStats() {
    const raw = new Map<Defender, DefenderStats>();
    for (const d of this.defenders) raw.set(d, this.resolve(d, emptyBuff()));
    for (const d of this.defenders) {
      const acc = emptyBuff();
      const cat = d.def?.category ?? d.hero?.category ?? 'primary';
      for (const o of this.defenders) {
        if (o === d) continue;
        const bs = raw.get(o)!.buff;
        if (!bs) continue;
        if (bs.categories && bs.categories.length && !bs.categories.includes(cat)) continue;
        const dx = o.x - d.x, dy = o.y - d.y;
        if (dx * dx + dy * dy > bs.range * bs.range) continue;
        if (bs.rangeMul) acc.rangeMul = Math.max(acc.rangeMul, bs.rangeMul);
        if (bs.rateMul) acc.rateMul = Math.min(acc.rateMul, bs.rateMul);
        if (bs.pierceAdd) acc.pierceAdd = Math.max(acc.pierceAdd, bs.pierceAdd);
        if (bs.damageAdd) acc.damageAdd = Math.max(acc.damageAdd, bs.damageAdd);
        if (bs.camo) acc.camo = true;
        if (bs.leadPop) acc.leadPop = true;
        if (bs.incomeMul) acc.incomeMul = Math.max(acc.incomeMul, bs.incomeMul);
      }
      d.buff = acc;
      d.stats = this.resolve(d, acc);
      for (const a of d.stats.attacks) if (d.cooldowns[a.id] === undefined) d.cooldowns[a.id] = 0;
    }
  }

  private resolve(d: Defender, buff: BuffAccum): DefenderStats {
    if (d.isHero && d.hero) {
      const h = d.hero;
      const st = resolveStats({ attacks: h.attacks, camo: h.camo, category: h.category }, heroEffects(h, d.level), buff, this.config.bonuses);
      const abs: AbilityDef[] = [];
      if (d.level >= 3) abs.push({ ...h.abilities[0] });
      if (d.level >= 10) abs.push({ ...h.abilities[1] });
      const cd = this.config.bonuses?.abilityCooldownMul ?? 1;
      st.abilities = [...abs.map((a) => ({ ...a, cooldown: Math.max(60, Math.round(a.cooldown * cd)) })), ...st.abilities];
      return st;
    }
    const def = d.def!;
    return resolveStats(def, defenderEffects(def, d.history), buff, this.config.bonuses);
  }

  private addHeroXp(d: Defender, n: number) {
    if (!d.hero || d.level >= HERO_MAX_LEVEL) return;
    const mul = this.config.bonuses?.heroXpMul ?? 1;
    d.xp += Math.round(n * mul);
    const lv = heroLevelFromXp(d.xp);
    if (lv > d.level) {
      d.level = lv;
      this.refreshAllStats();
      this.computeTrackPoints(d); // levels can add or extend a hero spike attack
      if (this.emitEvents) { this.events.push({ e: 'heroLevel', level: lv }); this.bark(d.hero.barks.levelUp); }
    }
  }

  private bark(lines: string[]) {
    if (!lines.length || !this.emitEvents) return;
    this.events.push({ e: 'bark', text: lines[this.fxRng.int(lines.length)] });
  }

  private tickDefenders() {
    const rapid = this.globalRapidTicks > 0 ? 2 : 1;
    const anyBalloon = this.balloons.length > 0;
    for (const d of this.defenders) {
      for (const k in d.abilityCd) if (d.abilityCd[k] > 0) d.abilityCd[k]--;
      let boost = rapid;
      if (d.rateBoostTicks > 0) { d.rateBoostTicks--; boost *= d.rateBoostMul; }
      this.moveEmitter(d);
      for (const a of d.stats.attacks) {
        if (a.disabled || a.kind === 'income' || a.kind === 'buff') continue;
        let cd = d.cooldowns[a.id] ?? 0;
        if (cd > 0) { d.cooldowns[a.id] = cd - 1; continue; }
        if (!anyBalloon && a.kind !== 'trackSpike') continue;
        const fired = this.fire(d, a);
        if (fired) d.cooldowns[a.id] = Math.max(1, Math.round(a.rate / boost));
      }
    }
  }

  private moveEmitter(d: Defender) {
    const m = d.def?.motion ?? 'static';
    if (m === 'orbit') {
      const r = this.map.trackWidth; void r;
      const prevX = d.ex, prevY = d.ey;
      if (d.targeting === 'figure8') {
        d.motionT += 0.012 * (d.stats.extra['orbitSpeedMul'] ?? 1);
        d.ex = MAP_W / 2 + 360 * dcos(d.motionT); d.ey = MAP_H / 2 + 200 * dsin(2 * d.motionT);
      } else {
        d.motionT += 0.015 * (d.stats.extra['orbitSpeedMul'] ?? 1);
        d.ex = MAP_W / 2 + 300 * dcos(d.motionT); d.ey = MAP_H / 2 + 220 * dsin(d.motionT);
      }
      d.angle = datan2(d.ey - prevY, d.ex - prevX);
    } else if (m === 'heli') {
      let tx = d.spotX, ty = d.spotY;
      if (d.targeting === 'follow') { tx = this.cursorX; ty = this.cursorY; }
      else if (d.targeting === 'patrol') {
        const t = this.tracks[0];
        d.patrolDist += 2.2 * d.patrolDir;
        if (d.patrolDist > t.length * 0.9) d.patrolDir = -1;
        if (d.patrolDist < t.length * 0.1) d.patrolDir = 1;
        tx = t.x(d.patrolDist); ty = t.y(d.patrolDist);
      }
      tx = clamp(tx, 20, MAP_W - 20); ty = clamp(ty, 20, MAP_H - 20);
      const dx = tx - d.ex, dy = ty - d.ey;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // smooth acceleration toward target, max speed 4.2
      const want = Math.min(4.2, dist * 0.08);
      const ax = dist > 0.01 ? (dx / dist) * want - d.evx : -d.evx, ay = dist > 0.01 ? (dy / dist) * want - d.evy : -d.evy;
      d.evx += ax * 0.12; d.evy += ay * 0.12;
      d.ex += d.evx; d.ey += d.evy;
      if (d.evx * d.evx + d.evy * d.evy > 0.04) d.angle = datan2(d.evy, d.evx);
    }
  }

  /** Returns true if the attack fired. */
  private fire(d: Defender, a: AttackSpec): boolean {
    const motion = d.def?.motion ?? 'static';
    const camo = d.stats.camo;
    const ox = d.ex, oy = d.ey;
    switch (a.kind) {
      case 'projectile': {
        let tx: number, ty: number, target: Balloon | null = null;
        if (motion === 'spot') {
          tx = d.spotX + (this.rng.next() - 0.5) * 30; ty = d.spotY + (this.rng.next() - 0.5) * 30;
        } else if (motion === 'cursor' && d.targeting === 'cursor') {
          tx = this.cursorX; ty = this.cursorY;
        } else {
          const needsLOS = a.needsLOS ?? motion === 'static';
          target = this.findTarget(ox, oy, a.range, camo, (d.targeting as TargetMode) in TARGET_SCORERS ? (d.targeting as TargetMode) : 'first', needsLOS);
          if (!target) return false;
          tx = target.x; ty = target.y;
          // simple lead for fast balloons
          const sp = a.speed ?? 10;
          if (a.flight !== 'lob' && sp > 0) {
            const dx0 = tx - ox, dy0 = ty - oy; const tt = Math.sqrt(dx0 * dx0 + dy0 * dy0) / sp;
            const vx = target.x - target.prevX, vy = target.y - target.prevY;
            tx += vx * tt * 0.8; ty += vy * tt * 0.8;
          }
        }
        const base = datan2(ty - oy, tx - ox);
        if (motion !== 'orbit' && motion !== 'heli') d.angle = base;
        const n = a.count ?? 1;
        const spread = ((a.spread ?? (n > 1 ? 20 : 0)) * Math.PI) / 180;
        for (let i = 0; i < n; i++) {
          const ang = n === 1 ? base : base - spread / 2 + (spread * i) / (n - 1);
          this.spawnProjectile(d, a, ox, oy, ang, target, tx, ty);
        }
        if (this.emitEvents) this.events.push({ e: 'fire', defender: d.id, attack: a.id, visual: a.visual, x: ox, y: oy, angle: base });
        return true;
      }
      case 'radial': {
        if (!this.anyInRange(ox, oy, a.range, camo)) return false;
        const n = a.count ?? 8;
        const off = (d.history.length * 0.3926990816987241) % 6.283185307179586;
        for (let i = 0; i < n; i++) this.spawnProjectile(d, a, ox, oy, off + (6.283185307179586 * i) / n, null, 0, 0);
        if (this.emitEvents) this.events.push({ e: 'fire', defender: d.id, attack: a.id, visual: a.visual, x: ox, y: oy, angle: 0 });
        return true;
      }
      case 'hitscan': {
        const t = this.findTarget(ox, oy, a.range, camo, (d.targeting as TargetMode) in TARGET_SCORERS ? (d.targeting as TargetMode) : 'first', a.needsLOS ?? motion === 'static');
        if (!t) return false;
        d.angle = datan2(t.y - oy, t.x - ox);
        const tx = t.x, ty = t.y;
        let hits = 0;
        const pierce = Math.max(1, a.pierce);
        this.hitBalloon(t, a, d, -1, camo);
        hits++;
        if (pierce > 1) {
          // extra pierce: hit nearest balloons behind the target
          this.grid.query(tx, ty, 40, (b) => { if (hits >= pierce) return true; if (b === t || !b.alive) return; if (b.camo && !camo) return; const dx = b.x - tx, dy = b.y - ty; if (dx * dx + dy * dy < 1600) { this.hitBalloon(b, a, d, -1, camo); hits++; } });
        }
        if (a.splash) this.explode(tx, ty, a.splash.radius, a.splash.damage, a.splash.pierce, a.splash.dmgType, d, -1, camo, a);
        if (this.emitEvents) this.events.push({ e: 'fire', defender: d.id, attack: a.id, visual: a.visual, x: tx, y: ty, angle: d.angle });
        return true;
      }
      case 'aura': {
        let hits = 0;
        const r = a.range;
        const list = this.auraBuf; list.length = 0;
        this.grid.collect(ox, oy, r + 60, list);
        let n = 0;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (!b.alive || (b.camo && !camo)) continue;
          const dx = b.x - ox, dy = b.y - oy;
          if (dx * dx + dy * dy > (r + b.radius) * (r + b.radius)) continue;
          list[n++] = b;
        }
        list.length = n;
        if (!n) return false;
        for (let i = 0; i < n; i++) { if (hits >= a.pierce) break; this.hitBalloon(list[i], a, d, -1, camo); hits++; }
        list.length = 0;
        if (this.emitEvents) this.events.push({ e: 'fire', defender: d.id, attack: a.id, visual: a.visual, x: ox, y: oy, angle: 0, r: a.range });
        return true;
      }
      case 'trackSpike': {
        if (!this.roundActive || !d.trackPoints.length) return false;
        const p = d.trackPoints[this.rng.int(d.trackPoints.length)];
        this.spawnPile(d, p.track, p.dist, a.pierce, a.damage, a.dmgType, a.lifetime ?? 1800, a);
        if (this.emitEvents) this.events.push({ e: 'fire', defender: d.id, attack: a.id, visual: a.visual, x: ox, y: oy, angle: 0 });
        return true;
      }
      default: return false;
    }
  }

  private anyInRange(x: number, y: number, r: number, camo: boolean): boolean {
    if (r >= 9000) {
      for (const b of this.balloons) if (b.alive && !(b.camo && !camo) && b.x >= -10 && b.y >= -10 && b.x <= MAP_W + 10 && b.y <= MAP_H + 10) return true;
      return false;
    }
    let found = false;
    this.grid.query(x, y, r + 60, (b) => {
      if (!b.alive || (b.camo && !camo)) return;
      const dx = b.x - x, dy = b.y - y;
      if (dx * dx + dy * dy <= (r + b.radius) ** 2) { found = true; return true; }
    });
    return found;
  }

  findTarget(x: number, y: number, range: number, camo: boolean, mode: TargetMode, needsLOS: boolean): Balloon | null {
    let best: Balloon | null = null; let bestScore = -Infinity;
    const scorer = TARGET_SCORERS[mode];
    const noLos = !needsLOS || this.losObstacles.length === 0;
    if (range >= 9000) {
      const list = this.balloons;
      for (let i = 0, n = list.length; i < n; i++) {
        const b = list[i];
        if (!b.alive || (b.camo && !camo)) continue;
        if (b.x < -10 || b.y < -10 || b.x > MAP_W + 10 || b.y > MAP_H + 10) continue; // offscreen balloons can't be targeted
        const dx = b.x - x, dy = b.y - y;
        const s = scorer(b, dx * dx + dy * dy);
        if (s <= bestScore) continue;
        if (!noLos && this.losBlocked(x, y, b.x, b.y)) continue;
        best = b; bestScore = s;
      }
      return best;
    }
    // inline grid walk (same cell/insertion order as Grid.query → deterministic)
    const g = this.grid; g.bounds(x, y, range + 60);
    const heads = g.heads, next = g.next, items = g.items, W = Grid.W;
    for (let cy = g.by0; cy <= g.by1; cy++) {
      for (let cx = g.bx0; cx <= g.bx1; cx++) {
        for (let i = heads[cy * W + cx]; i !== -1; i = next[i]) {
          const b = items[i];
          if (!b.alive || (b.camo && !camo)) continue;
          const dx = b.x - x, dy = b.y - y; const d2 = dx * dx + dy * dy;
          const rr = range + b.radius;
          if (d2 > rr * rr) continue;
          if (b.x < -10 || b.y < -10 || b.x > MAP_W + 10 || b.y > MAP_H + 10) continue;
          const s = scorer(b, d2);
          if (s <= bestScore) continue;
          if (!noLos && this.losBlocked(x, y, b.x, b.y)) continue;
          best = b; bestScore = s;
        }
      }
    }
    return best;
  }

  private losBlocked(x0: number, y0: number, x1: number, y1: number): boolean {
    for (const o of this.losObstacles) if (distToSeg(o.x, o.y, x0, y0, x1, y1) < o.r) return true;
    return false;
  }

  private rebuildLos() {
    this.losObstacles = this.map.obstacles.filter((o) => o.blocksLOS && !this.removedObstacles.has(o.id)).map((o) => ({ x: o.x, y: o.y, r: o.radius * LOS_SHRINK, id: o.id }));
  }

  /** Effective damage of attack `a` against balloon `b` (includes bonuses). */
  private dmgVs(a: { damage: number; bonus?: AttackSpec['bonus'] }, b: Balloon): number {
    let dmg = a.damage;
    const bo = a.bonus;
    if (bo) {
      if (bo.ceramic && b.type === 'ceramic') dmg += bo.ceramic;
      if (bo.blimp && b.isBlimp) dmg += bo.blimp;
      if (bo.lead && b.type === 'lead') dmg += bo.lead;
      if (bo.fortified && b.fortified) dmg += bo.fortified;
      if (bo.camo && b.camo) dmg += bo.camo;
      if (bo.stunned && (b.stunTicks > 0 || b.freezeTicks > 0)) dmg += bo.stunned;
    }
    return dmg;
  }

  /** Apply an attack's on-hit effects to a balloon. */
  private hitBalloon(b: Balloon, a: AttackSpec, owner: Defender | null, projId: number, camo: boolean) {
    if (!b.alive) return;
    const def = BALLOONS[b.type];
    const immune = isImmune(b.type, a.dmgType);
    // status effects first (so frozen children are not created frozen — effects apply to the hit layer)
    if (!immune && !def.immuneStatus) {
      const blimpOk = !b.isBlimp || a.affectsBlimps;
      if (a.freeze && blimpOk && !isImmune(b.type, 'cold')) b.freezeTicks = Math.max(b.freezeTicks, a.freeze);
      if (a.stun && (!b.isBlimp || a.affectsBlimps)) b.stunTicks = Math.max(b.stunTicks, b.isBlimp ? Math.round(a.stun * 0.5) : a.stun);
      if (a.slow && (!b.isBlimp || a.slow.affectsBlimps || a.affectsBlimps)) {
        if (a.slow.factor < b.slowFactor || b.slowTicks <= 0) b.slowFactor = a.slow.factor;
        b.slowTicks = Math.max(b.slowTicks, a.slow.ticks);
      }
      if (a.dot && !isImmune(b.type, a.dot.dmgType)) {
        if (!b.dots) b.dots = [];
        const ex = b.dots.find((x) => x.owner === owner && x.type === a.dot!.dmgType);
        if (ex) ex.ticks = Math.max(ex.ticks, a.dot.ticks);
        else if (b.dots.length < 4) b.dots.push({ dmg: a.dot.damage, interval: a.dot.interval, timer: a.dot.interval, ticks: a.dot.ticks, type: a.dot.dmgType, owner });
      }
      if (a.knockback && !b.isBlimp) { b.dist = Math.max(0, b.dist - a.knockback); }
      else if (a.knockback && b.isBlimp && b.type !== 'leviathan' && b.type !== 'boss') { b.dist = Math.max(0, b.dist - a.knockback * 0.25); }
    }
    const dmg = this.dmgVs(a, b);
    const before = owner ? owner.pops : 0;
    if (dmg > 0) this.damage(b, dmg, a.dmgType, owner, projId, camo);
    if (a.cashPerPop && owner) {
      const popped = owner.pops - before;
      if (popped > 0 && this.config.mode !== 'purist') this.addCash(this.halfCash(Math.round(popped * a.cashPerPop)), owner);
    }
  }

  private explode(x: number, y: number, radius: number, dmg: number, pierce: number, type: DamageType, owner: Defender | null, projId: number, camo: boolean, src: AttackSpec) {
    let hits = 0;
    // explode can recurse (hitBalloon → pops → nothing explodes synchronously today), but use a fresh buffer when nested to be safe
    const nested = this.explodeDepth++ > 0;
    const near = nested ? [] as Balloon[] : this.explodeBuf; near.length = 0;
    this.grid.collect(x, y, radius + 60, near);
    let n = 0;
    for (let i = 0; i < near.length; i++) {
      const b = near[i];
      if (!b.alive || (b.camo && !camo)) continue;
      const dx = b.x - x, dy = b.y - y; const rr = radius + b.radius;
      if (dx * dx + dy * dy <= rr * rr) near[n++] = b;
    }
    near.length = n;
    let specs = this.splashSpecs.get(src);
    if (!specs) { specs = []; this.splashSpecs.set(src, specs); }
    let fake: AttackSpec | undefined;
    for (let i = 0; i < specs.length; i++) if (specs[i].damage === dmg && specs[i].dmgType === type) { fake = specs[i]; break; }
    if (!fake) { fake = { ...src, damage: dmg, dmgType: type, splash: undefined, bonus: undefined, knockback: undefined, cashPerPop: src.cashPerPop }; if (specs.length < 8) specs.push(fake); }
    for (let i = 0; i < n; i++) { if (hits >= pierce) break; this.hitBalloon(near[i], fake, owner, projId, camo); hits++; }
    near.length = 0;
    this.explodeDepth--;
    if (this.emitEvents) this.events.push({ e: 'explode', x, y, radius, dmgType: type });
  }

  // -------------------------------------------------------------------------
  // Projectiles
  // -------------------------------------------------------------------------
  private spawnProjectile(d: Defender | null, a: AttackSpec, x: number, y: number, ang: number, target: Balloon | null, tx: number, ty: number) {
    if (this.projectiles.length >= MAX_PROJECTILES) return;
    const p = this.projPool.pop() ?? new Projectile();
    p.id = this.nextId++; p.owner = d; p.attack = a; p.x = x; p.y = y; p.prevX = x; p.prevY = y;
    p.flight = (a.flight ?? 'straight') as Flight; p.speed = a.speed ?? 10;
    p.vx = dcos(ang) * p.speed; p.vy = dsin(ang) * p.speed; p.angle = ang;
    p.pierce = Math.max(1, a.pierce); p.damage = a.damage; p.dmgType = a.dmgType; p.hits.length = 0;
    p.camo = d ? d.stats.camo : true; p.target = target; p.tx = tx; p.ty = ty; p.alive = true; p.visual = a.visual; p.size = a.size ?? 6;
    p.life = a.lifetime ?? Math.ceil(a.range / p.speed) + 10; p.turn = 0;
    if (p.flight === 'boomerang') {
      const dT = Math.sqrt((tx - x) * (tx - x) + (ty - y) * (ty - y));
      const R = Math.max(30, Math.min(dT || a.range, a.range, 300) / 2); // loop passes through the target
      p.turn = p.speed / R; // radians per tick
      const start = ang - 1.5707963267948966;
      p.vx = dcos(start) * p.speed; p.vy = dsin(start) * p.speed; p.angle = start;
      p.life = Math.ceil((6.283185307179586 * R) / p.speed);
    } else if (p.flight === 'lob') {
      const dx = tx - x, dy = ty - y; const dist = Math.sqrt(dx * dx + dy * dy);
      p.life = Math.max(10, Math.ceil(dist / p.speed));
      p.vx = dx / p.life; p.vy = dy / p.life;
    }
    p.maxLife = p.life;
    this.projectiles.push(p);
  }

  spawnPile(owner: Defender | null, track: number, dist: number, pierce: number, damage: number, type: DamageType, life: number, a?: AttackSpec) {
    if (this.projectiles.length >= MAX_PROJECTILES) return;
    const t = this.tracks[track];
    const p = this.projPool.pop() ?? new Projectile();
    const jitter = (this.rng.next() - 0.5) * this.map.trackWidth * 0.8;
    const ang = t.angle(dist) + 1.5707963267948966;
    p.id = this.nextId++; p.owner = owner;
    p.attack = a ?? { id: 'spikes', kind: 'trackSpike', damage, pierce, rate: 60, range: 0, dmgType: type, visual: 'spike' };
    p.x = t.x(dist) + dcos(ang) * jitter; p.y = t.y(dist) + dsin(ang) * jitter; p.prevX = p.x; p.prevY = p.y;
    p.vx = 0; p.vy = 0; p.flight = 'static'; p.speed = 0; p.pierce = pierce; p.damage = damage; p.dmgType = type; p.hits.length = 0;
    p.camo = true; p.target = null; p.alive = true; p.visual = 'spike'; p.size = 12; p.life = life; p.maxLife = life; p.angle = 0;
    this.projectiles.push(p);
    if (owner) {
      owner.piles.push(p);
      if (owner.piles.length > MAX_PILES_PER_DEF) { const old = owner.piles.shift()!; old.alive = false; }
      owner.piles = owner.piles.filter((q) => q.alive && q.owner === owner);
    }
  }

  private tickProjectiles() {
    const ps = this.projectiles;
    for (let i = 0, n = ps.length; i < n; i++) {
      const p = ps[i];
      if (!p.alive) continue;
      p.prevX = p.x; p.prevY = p.y;
      switch (p.flight) {
        case 'homing': {
          if (p.target && !p.target.alive) p.target = null;
          if (!p.target && ((this.tick + p.id) & 3) === 0) {
            p.target = this.findTarget(p.x, p.y, 220, p.camo, 'first', false);
          }
          if (p.target) {
            const want = datan2(p.target.y - p.y, p.target.x - p.x);
            let da = want - p.angle;
            while (da > Math.PI) da -= 6.283185307179586; while (da < -Math.PI) da += 6.283185307179586;
            const maxTurn = 0.16;
            p.angle += da > maxTurn ? maxTurn : da < -maxTurn ? -maxTurn : da;
            p.vx = dcos(p.angle) * p.speed; p.vy = dsin(p.angle) * p.speed;
          }
          p.x += p.vx; p.y += p.vy; break;
        }
        case 'boomerang': {
          p.angle += p.turn;
          p.vx = dcos(p.angle) * p.speed; p.vy = dsin(p.angle) * p.speed;
          p.x += p.vx; p.y += p.vy; break;
        }
        case 'lob': {
          p.x += p.vx; p.y += p.vy;
          if (--p.life <= 0) {
            const a = p.attack;
            if (a.splash) this.explode(p.x, p.y, a.splash.radius, a.splash.damage, a.splash.pierce, a.splash.dmgType, p.owner, p.id, p.camo, a);
            else this.explode(p.x, p.y, 30, a.damage, a.pierce, a.dmgType, p.owner, p.id, p.camo, a);
            p.alive = false;
          }
          continue;
        }
        case 'static': break;
        default: p.x += p.vx; p.y += p.vy;
      }
      if (--p.life <= 0 || p.x < -120 || p.y < -120 || p.x > MAP_W + 120 || p.y > MAP_H + 120) { p.alive = false; continue; }
      this.collide(p);
    }
  }

  private nearBuf: Balloon[] = [];
  private targetBuf: Balloon[] = [];
  private auraBuf: Balloon[] = [];
  private explodeDepth = 0;
  private explodeBuf: Balloon[] = [];
  private splashSpecs = new WeakMap<AttackSpec, AttackSpec[]>();
  private collide(p: Projectile) {
    const a = p.attack;
    const px = p.x, py = p.y;
    const near = this.nearBuf; near.length = 0;
    this.grid.collect(px, py, p.size + 60, near);
    for (let i = 0; i < near.length; i++) {
      const b = near[i];
      if (!b.alive || b.spawnProj === p.id) continue;
      if (b.camo && !p.camo) continue;
      const dx = b.x - px, dy = b.y - py; const rr = p.size + b.radius;
      if (dx * dx + dy * dy > rr * rr) continue;
      if (p.hits.includes(b.id)) continue;
      p.hits.push(b.id);
      if (a.splash && p.flight === 'static') {
        this.hitBalloon(b, a, p.owner, p.id, p.camo);
        this.explode(px, py, a.splash.radius, a.splash.damage, a.splash.pierce, a.splash.dmgType, p.owner, p.id, p.camo, a);
        if (--p.pierce <= 0) { p.alive = false; break; }
        continue;
      }
      if (a.splash) {
        // bombs: direct hit then explode, consumed
        if (p.damage > 0) this.hitBalloon(b, a, p.owner, p.id, p.camo);
        this.explode(px, py, a.splash.radius, a.splash.damage, a.splash.pierce, a.splash.dmgType, p.owner, p.id, p.camo, a);
        p.alive = false;
        break;
      }
      this.hitBalloon(b, a, p.owner, p.id, p.camo);
      if (--p.pierce <= 0) { p.alive = false; break; }
    }
    near.length = 0;
  }

  // -------------------------------------------------------------------------
  // Abilities, crates
  // -------------------------------------------------------------------------
  private runAbility(d: Defender, ab: AbilityDef) {
    const owner = d;
    switch (ab.kind) {
      case 'rateBoost': d.rateBoostTicks = ab.duration; d.rateBoostMul = Math.max(1, ab.value); break;
      case 'globalDamage': {
        const list = this.balloons.slice();
        for (const b of list) if (b.alive && b.x > -10 && b.x < MAP_W + 10 && b.y > -10 && b.y < MAP_H + 10) this.damage(b, b.isBlimp ? ab.value * 2 : ab.value, 'normal', owner, -1, true);
        break;
      }
      case 'stunAll': for (const b of this.balloons) if (!BALLOONS[b.type].immuneStatus) b.stunTicks = Math.max(b.stunTicks, ab.duration); break;
      case 'freezeAll': for (const b of this.balloons) if (!b.isBlimp && !isImmune(b.type, 'cold')) b.freezeTicks = Math.max(b.freezeTicks, ab.duration); break;
      case 'slowAll': this.globalSlowTicks = Math.max(this.globalSlowTicks, ab.duration); break;
      case 'spawnSpikes': for (let t = 0; t < this.tracks.length; t++) this.spawnPile(null, t, this.tracks[t].length * 0.8, Math.max(1, ab.value), 2, 'normal', 2400); break;
      case 'cashDrop': if (this.config.mode !== 'purist') this.addCash(this.halfCash(ab.value), d); break;
      case 'blimpStrike': {
        let best: Balloon | null = null;
        for (const b of this.balloons) if (b.alive && (!best || b.rank > best.rank || (b.rank === best.rank && b.progress > best.progress))) best = b;
        if (best) this.damage(best, ab.value, 'normal', owner, -1, true);
        break;
      }
      case 'burnAll': {
        for (const b of this.balloons) {
          if (!b.alive || isImmune(b.type, 'fire')) continue;
          if (!b.dots) b.dots = [];
          if (b.dots.length < 4) b.dots.push({ dmg: Math.max(1, ab.value), interval: 60, timer: 60, ticks: ab.duration, type: 'fire', owner });
        }
        break;
      }
    }
  }

  private tickCrates() {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      if (--this.crates[i].ttl <= 0) this.collectCrate(i);
    }
  }
  private collectCrate(i: number) {
    const c = this.crates[i];
    this.crates.splice(i, 1);
    const owner = this.defenderById(c.owner) ?? null;
    this.addCash(c.value, owner);
  }
}

// ---------------------------------------------------------------------------
type Scorer = (b: Balloon, d2: number) => number;
const TARGET_SCORERS: Record<TargetMode, Scorer> = {
  first: (b) => b.progress,
  last: (b) => -b.progress,
  close: (_b, d2) => -d2,
  strong: (b) => b.rank * 10 + b.progress,
};

function clamp(v: number, lo: number, hi: number) { return v < lo ? lo : v > hi ? hi : v; }

