// ============================================================================
// POPFRONT — CORE CONTRACT (owner: sim core)
// Every module codes against these types. Simulation code (src/sim/**, src/data/**)
// must be deterministic: no Math.random, no Date, no DOM, no Three.js.
// Money, lives, HP and damage are integers. Positions are float64 but only
// produced by deterministic arithmetic (+,-,*,/,sqrt, precomputed tables).
// World units: maps are MAP_W x MAP_H units, origin top-left, +x right, +y down.
// The renderer maps sim (x, y) -> three.js (x, 0, y).
// ============================================================================

export const TICK_HZ = 60;
export const MAP_W = 1200;
export const MAP_H = 720;

export type DamageType = 'sharp' | 'explosive' | 'cold' | 'fire' | 'energy' | 'plasma' | 'magic' | 'normal';
export const DAMAGE_TYPES: DamageType[] = ['sharp', 'explosive', 'cold', 'fire', 'energy', 'plasma', 'magic', 'normal'];

export type BalloonType =
  | 'red' | 'blue' | 'green' | 'yellow' | 'pink'
  | 'black' | 'white' | 'purple' | 'lead' | 'zebra' | 'rainbow' | 'ceramic'
  | 'hauler' | 'bruiser' | 'colossus' | 'phantom' | 'leviathan'
  /** Boss Event mode only: Puffington, the Patchwork King (HP set per boss tier at spawn). */
  | 'boss';

export interface BalloonChild { type: BalloonType; count: number }

export interface BalloonDef {
  type: BalloonType;
  name: string;
  /** HP of this layer (before fortified doubling). */
  hp: number;
  /** Speed multiplier relative to Red (Red = 1.0). */
  speed: number;
  /** Red Balloon Equivalent (unfortified, no modifiers). */
  rbe: number;
  children: BalloonChild[];
  /** Damage types that cannot damage this layer. */
  immune: DamageType[];
  isBlimp: boolean;
  /** Fortified doubles HP of this layer (Lead, Ceramic, blimps). */
  fortifiable: boolean;
  /** Innately camo (Phantom). */
  innateCamo?: boolean;
  /** Immune to stun / slow / freeze effects (Leviathan). */
  immuneStatus?: boolean;
  /** Collision radius in world units. */
  radius: number;
  /** Primary colour (hex) used by renderer & confetti. */
  color: number;
  /** Colour-blind pattern id 0..7 (stripes, dots, ...). */
  pattern: number;
}

export interface BalloonMods { camo?: boolean; regrow?: boolean; fortified?: boolean }

// ---------------------------------------------------------------------------
// Defenders
// ---------------------------------------------------------------------------
export type DefenderCategory = 'primary' | 'military' | 'magic' | 'support';
export type Footprint = 'land' | 'water' | 'both';
export type TargetMode = 'first' | 'last' | 'close' | 'strong';
/** Special modes for planes / mortars / helicopters / cursor towers. */
export type SpecialTargetMode = 'circle' | 'figure8' | 'follow' | 'patrol' | 'lockSpot' | 'cursor';

/**
 * How the defender itself behaves (movement / placement special-cases).
 *  static   — normal tower.
 *  orbit    — Skyhawk: emitter flies a loop around the map centre / tower.
 *  heli     — Rotor Pilot: emitter moves toward cursor (follow) or patrols the track.
 *  spot     — Siege Mortar: fires at a chosen target spot (with scatter).
 *  cursor   — Rotary Gunner: aims at the cursor.
 */
export type DefenderMotion = 'static' | 'orbit' | 'heli' | 'spot' | 'cursor';

/**
 * Attack kinds:
 *  projectile — fires `count` projectiles at the target (spread in degrees).
 *  radial     — fires `count` projectiles evenly around itself (Spike Wheel); no target needed except "something in range".
 *  hitscan    — instantly damages the target (Sharpshooter), optional splash.
 *  aura       — every `rate` ticks affects balloons within range (Frost Totem freeze, damage pulses).
 *  trackSpike — places spike piles (pierce = spikes per pile) on track points within range.
 *  income     — no attack; produces `income` cash at end of each round (Fruit Orchard), see DefenderStats.income.
 *  buff       — no attack; buffs nearby defenders (see BuffSpec).
 */
export type AttackKind = 'projectile' | 'radial' | 'hitscan' | 'aura' | 'trackSpike' | 'income' | 'buff';

/** Projectile flight behaviour. */
export type FlightKind = 'straight' | 'boomerang' | 'homing' | 'lob' | 'static';

export interface SplashSpec { radius: number; damage: number; pierce: number; dmgType: DamageType }
export interface SlowSpec { /** speed multiplier while slowed, e.g. 0.5 */ factor: number; ticks: number; affectsBlimps?: boolean }
export interface DotSpec { damage: number; interval: number; ticks: number; dmgType: DamageType }
export interface BonusSpec { ceramic?: number; blimp?: number; lead?: number; fortified?: number; camo?: number; stunned?: number }

export interface AttackSpec {
  /** Stable id unique within the defender, e.g. 'main', 'fire', 'missile'. */
  id: string;
  kind: AttackKind;
  /** Damage per hit (integer). */
  damage: number;
  /** Number of balloons a projectile can hit before vanishing. */
  pierce: number;
  /** Ticks between attacks (60 = once per second). Integer >= 1 after modifiers (clamped). */
  rate: number;
  /** Range in world units (radius). Hitscan with range >= 9999 is "infinite". */
  range: number;
  dmgType: DamageType;
  /** Projectile speed in units per tick. */
  speed?: number;
  /** Projectiles per attack. */
  count?: number;
  /** Total spread angle in degrees for count > 1 (projectile kind). */
  spread?: number;
  /** Projectile lifetime in ticks. */
  lifetime?: number;
  /** Projectile collision radius. */
  size?: number;
  flight?: FlightKind;
  splash?: SplashSpec;
  slow?: SlowSpec;
  /** Freeze duration in ticks (stops movement; frozen non-blimp balloons are sharp-immune ... simplified: no). */
  freeze?: number;
  /** Stun duration in ticks (stops movement, affects blimps unless immuneStatus). */
  stun?: number;
  dot?: DotSpec;
  /** Bonus damage vs balloon classes (added to damage). */
  bonus?: BonusSpec;
  /** Attack can freeze / slow blimps. */
  affectsBlimps?: boolean;
  /** Projectile visual id (renderer key), e.g. 'dart', 'bomb', 'glaive', 'bolt', 'shuriken', 'spike', 'goo', 'bullet', 'missile', 'beam', 'potion', 'thorn', 'fireball', 'ice'. */
  visual: string;
  /** Requires line of sight to target (blocked by LOS obstacles). Default true for projectile/hitscan from static towers. */
  needsLOS?: boolean;
  /** Distance knocked back along the track (units) on hit, non-blimp only. */
  knockback?: number;
  /** Extra cash per pop from this attack (e.g. Corsair plunder). */
  cashPerPop?: number;
  /** If set, attack only fires when this many balloons are in range (radial ignores). */
  disabled?: boolean;
}

export interface BuffSpec {
  /** Radius around the buffer. */
  range: number;
  rangeMul?: number;       // multiply range of buffed towers
  rateMul?: number;        // multiply attack interval (0.85 = 15% faster)
  pierceAdd?: number;
  damageAdd?: number;
  camo?: boolean;          // grant camo detection
  leadPop?: boolean;       // grant ability to pop lead (dmgType sharp->normal for lead)
  incomeMul?: number;      // Fruit Orchard buff
  /** Only buffs defenders in these categories (empty/undefined = all). */
  categories?: DefenderCategory[];
}

export interface AbilityDef {
  id: string;
  name: string;
  desc: string;
  /** Cooldown in ticks. */
  cooldown: number;
  /** Duration in ticks for timed effects (0 = instant). */
  duration: number;
  /**
   * Effect kinds:
   *  rateBoost     — defender attacks `value` x faster for duration.
   *  globalDamage  — deal `value` damage (normal) to every balloon on screen (blimps take value*2).
   *  stunAll       — stun all non-boss balloons for duration.
   *  spawnSpikes   — place `value` spikes spread along the end of the track.
   *  cashDrop      — gain `value` cash.
   *  slowAll       — slow all balloons to 50% for duration.
   *  blimpStrike   — deal `value` damage to the strongest blimp (or strongest balloon).
   *  freezeAll     — freeze all non-white, non-blimp balloons for duration.
   *  burnAll       — DoT fire `value`/sec to all balloons for duration.
   */
  kind: 'rateBoost' | 'globalDamage' | 'stunAll' | 'spawnSpikes' | 'cashDrop' | 'slowAll' | 'blimpStrike' | 'freezeAll' | 'burnAll';
  value: number;
  /** Renderer/UI icon glyph id. */
  icon: string;
}

/** A modification applied by an upgrade. Applied in purchase order. */
export interface UpgradeEffect {
  /** Target attack id ('*' or undefined = all attacks with damage). */
  attack?: string;
  /** Add to numeric fields of AttackSpec (damage, pierce, range, count, speed, lifetime, size, spread, knockback, cashPerPop). */
  add?: Partial<Record<NumericAttackKey, number>>;
  /** Multiply numeric fields (applied after all adds of this effect). rate:0.8 = 20% faster. */
  mul?: Partial<Record<NumericAttackKey, number>>;
  /** Replace fields of the attack (dmgType, splash, slow, dot, flight, visual, bonus, freeze, stun, affectsBlimps...). */
  set?: Partial<AttackSpec>;
  /** Add a brand-new attack. */
  addAttack?: AttackSpec;
  /** Defender-level changes. */
  camo?: boolean;
  /** Add to the defender's base range (affects all attacks' range additively) */
  rangeAdd?: number;
  income?: number;          // cash produced per round (Fruit Orchard etc.)
  buff?: BuffSpec;          // set/replace the defender's aura buff
  ability?: AbilityDef;     // grant an active ability
  /** Bonus to the hit limit for track spikes / crates etc. Free-form numeric extras. */
  extra?: Record<string, number>;
}
export type NumericAttackKey = 'damage' | 'pierce' | 'rate' | 'range' | 'count' | 'speed' | 'lifetime' | 'size' | 'spread' | 'knockback' | 'cashPerPop' | 'freeze' | 'stun';

/** Visual hint consumed by the model builder: which accessory to add at this tier. */
export interface UpgradeVisual {
  /** Accessory id from the model accessory library (see src/render/models.ts ACCESSORIES). */
  part: string;
  /** Accent colour (hex). */
  color?: number;
}

export interface UpgradeDef {
  name: string;
  /** Base price (Steady difficulty). */
  cost: number;
  desc: string;
  /** Icon glyph id (see src/ui/icons.ts) */
  icon: string;
  effects: UpgradeEffect[];
  visual: UpgradeVisual;
}

export interface DefenderDef {
  id: string;
  name: string;
  category: DefenderCategory;
  /** Base price (Steady). */
  cost: number;
  footprint: Footprint;
  /** Placement / body radius in world units. */
  radius: number;
  /** Camo detection by default. */
  camo: boolean;
  motion: DefenderMotion;
  /** Shop hotkey (single key). */
  hotkey: string;
  desc: string;
  /** Short personality blurb for the collection screen. */
  flavor: string;
  attacks: AttackSpec[];
  /** Base cash per round (income towers). */
  income?: number;
  buff?: BuffSpec;
  /** Exactly 3 paths of exactly 5 upgrades. */
  paths: [UpgradeDef[], UpgradeDef[], UpgradeDef[]];
  /** Allowed targeting modes (first entry is default). */
  targetModes: (TargetMode | SpecialTargetMode)[];
  /** Model palette: [fur, outfit, accent]. */
  palette: [number, number, number];
}

/** Fully-resolved stats for a placed defender (base + upgrades + buffs). */
export interface DefenderStats {
  attacks: AttackSpec[];
  camo: boolean;
  income: number;
  buff?: BuffSpec;
  abilities: AbilityDef[];
  extra: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Heroes
// ---------------------------------------------------------------------------
export interface HeroLevelBonus {
  level: number;
  desc: string;
  effects: UpgradeEffect[];
}
export interface HeroDef {
  id: string;
  name: string;
  title: string;
  category: DefenderCategory;
  cost: number;
  /** Shell price to unlock (0 = free starter). */
  unlockShells: number;
  footprint: Footprint;
  radius: number;
  camo: boolean;
  attacks: AttackSpec[];
  /** Bonuses granted at fixed levels (2..20). */
  levels: HeroLevelBonus[];
  /** Two active abilities: [unlocked at level 3, unlocked at level 10]. */
  abilities: [AbilityDef, AbilityDef];
  /** Speech-bubble barks (text, no voice). */
  barks: { place: string[]; levelUp: string[]; blimp: string[]; lifeLost: string[]; idle: string[] };
  skins: { id: string; name: string; palette: [number, number, number]; shells: number }[];
  desc: string;
}

// ---------------------------------------------------------------------------
// Maps
// ---------------------------------------------------------------------------
export type MapDifficulty = 'beginner' | 'intermediate' | 'advanced' | 'expert';
export type Vec2 = [number, number];

export interface ObstacleDef {
  id: string;
  /** Visual kind: 'tree','rock','crate','house','tower','cactus','pine','snowman','pipe','tank','cloud','statue',... */
  kind: string;
  x: number; y: number;
  /** Footprint / LOS circle radius. */
  radius: number;
  /** Blocks line of sight. */
  blocksLOS: boolean;
  /** Cost to remove (0 = not removable). */
  removeCost: number;
}

export interface MapDef {
  id: string;
  name: string;
  difficulty: MapDifficulty;
  theme: 'park' | 'harbour' | 'canyon' | 'snow' | 'volcanic' | 'sky';
  /** One or more tracks. Each is a polyline of control points (smoothed by the sim with Catmull-Rom). First point should be off-map (entry), last off-map (exit). */
  tracks: Vec2[][];
  /** Track half-width for placement blocking (units). */
  trackWidth: number;
  /** Water polygons (placement for water defenders). */
  water: Vec2[][];
  /** Polygons where nothing can be placed (cliffs, lava, void). */
  blocked: Vec2[][];
  obstacles: ObstacleDef[];
  /** Purely decorative props (no gameplay), rendered by the map renderer. */
  props: { kind: string; x: number; y: number; scale?: number; rot?: number }[];
  /** Ambient decorations: 'birds','waves','smoke','snowfall','embers','clouds','leaves'. */
  ambient: string[];
  /** Ground palette [base, variant, path] */
  palette: [number, number, number];
  desc: string;
}

// ---------------------------------------------------------------------------
// Modes, rounds
// ---------------------------------------------------------------------------
export type Difficulty = 'breeze' | 'steady' | 'brutal' | 'nightmare';
export type SubMode =
  | 'standard' | 'purist' | 'reverse' | 'primaryOnly' | 'militaryOnly' | 'magicOnly'
  | 'doubleHealth' | 'halfCash' | 'endlessRush' | 'sandbox' | 'bossEvent';

export interface RoundGroup {
  type: BalloonType;
  count: number;
  /** Ticks between spawns in this group. */
  spacing: number;
  /** Tick offset from round start. */
  start: number;
  camo?: boolean; regrow?: boolean; fortified?: boolean;
  /** Track index for multi-track maps (-1 / undefined = alternate). */
  track?: number;
}
export interface RoundDef { round: number; groups: RoundGroup[] }

export interface GameConfig {
  mapId: string;
  difficulty: Difficulty;
  mode: SubMode;
  seed: number;
  heroId?: string | null;
  /** Meta bonuses (from skill tree) — must be part of the config for determinism. */
  bonuses?: MetaBonuses;
  /** Sandbox sell ratio override (0..1). */
  sellRatio?: number;
  /** Unlocked tiers per defender (index = max path tier allowed). Missing = 5. */
  tierLocks?: Record<string, number>;
  startRound?: number;
}

export interface MetaBonuses {
  startCash?: number;
  startLives?: number;
  /** Per-category multipliers / adds. */
  categoryCostMul?: Partial<Record<DefenderCategory, number>>;
  categoryRangeMul?: Partial<Record<DefenderCategory, number>>;
  categoryRateMul?: Partial<Record<DefenderCategory, number>>;
  categoryPierceAdd?: Partial<Record<DefenderCategory, number>>;
  incomeMul?: number;
  heroXpMul?: number;
  abilityCooldownMul?: number;
}

// ---------------------------------------------------------------------------
// Input log (determinism). Every player action that changes sim state is a Command.
// ---------------------------------------------------------------------------
export type Command =
  | { t: 'place'; def: string; x: number; y: number }
  | { t: 'placeHero'; x: number; y: number }
  | { t: 'upgrade'; id: number; path: 0 | 1 | 2 }
  | { t: 'sell'; id: number }
  | { t: 'target'; id: number; mode: TargetMode | SpecialTargetMode }
  | { t: 'spot'; id: number; x: number; y: number }
  | { t: 'cursor'; x: number; y: number }
  | { t: 'start' }
  | { t: 'auto'; on: boolean }
  | { t: 'ability'; id: number; ability: string }
  | { t: 'removeObstacle'; obstacle: string }
  | { t: 'power'; power: 'cashDrop' | 'rapidFire' | 'roadSpikes' | 'instantDefender'; x?: number; y?: number; def?: string }
  | { t: 'collect'; crate: number }
  | { t: 'spawn'; type: BalloonType; mods: BalloonMods; track?: number; count?: number } // sandbox only
  | { t: 'sandboxCash'; amount: number } // sandbox only
  | { t: 'continue' }; // revive after defeat (lives reset)

export interface LoggedCommand { tick: number; cmd: Command }
export interface InputLog { config: GameConfig; commands: LoggedCommand[]; endTick: number }

// ---------------------------------------------------------------------------
// Sim events (consumed by renderer / audio / UI each frame, then cleared)
// ---------------------------------------------------------------------------
export type SimEvent =
  | { e: 'pop'; x: number; y: number; type: BalloonType; dmgType: DamageType }
  | { e: 'blimpHit'; x: number; y: number; type: BalloonType }
  | { e: 'blimpPop'; x: number; y: number; type: BalloonType }
  | { e: 'leak'; type: BalloonType; lives: number }
  | { e: 'fire'; defender: number; attack: string; visual: string; x: number; y: number; angle: number; /** aura attacks: pulse radius */ r?: number }
  | { e: 'explode'; x: number; y: number; radius: number; dmgType: DamageType }
  | { e: 'place'; defender: number; def: string }
  | { e: 'upgrade'; defender: number; path: number; tier: number }
  | { e: 'sell'; defender: number; value: number }
  | { e: 'roundStart'; round: number }
  | { e: 'roundEnd'; round: number; bonus: number }
  | { e: 'defeat' }
  | { e: 'victory' }
  | { e: 'heroLevel'; level: number }
  | { e: 'bark'; text: string }
  | { e: 'ability'; defender: number; ability: string; kind: string }
  | { e: 'crate'; id: number; x: number; y: number; value: number }
  | { e: 'bossSpawn'; tier: number; hp: number; id: number }
  | { e: 'bossPhase'; phase: number; x: number; y: number }
  | { e: 'bossDefeated'; tier: number; bounty: number; x: number; y: number }
  | { e: 'error'; msg: string };
