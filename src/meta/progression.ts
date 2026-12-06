// Meta progression: defender XP & tier unlocks, end-of-game rewards, shops.
import type { DefenderDef, Difficulty, HeroDef, MapDifficulty, SubMode } from '../sim/types';
import { cloneSave, type PowerId, type SaveData } from './save';

// ---------------------------------------------------------------------------
// Display info for difficulties & modes (menus). Gameplay numbers live in the sim;
// keep these in sync with src/sim/economy.ts.
// ---------------------------------------------------------------------------
export const DIFFICULTIES: Difficulty[] = ['breeze', 'steady', 'brutal', 'nightmare'];
export const MODES: SubMode[] = [
  'standard', 'bossEvent', 'purist', 'reverse', 'primaryOnly', 'militaryOnly', 'magicOnly', 'doubleHealth', 'halfCash', 'endlessRush', 'sandbox',
];

export const DIFFICULTY_INFO: Record<Difficulty, { name: string; lives: number; priceMul: number; rounds: number; desc: string; color: string }> = {
  breeze: { name: 'Breeze', lives: 200, priceMul: 0.85, rounds: 80, desc: 'A gentle warm-up. Cheap defenders and plenty of lives.', color: '#3cc8b4' },
  steady: { name: 'Steady', lives: 150, priceMul: 1.0, rounds: 80, desc: 'The classic challenge. Balanced prices, tougher late rounds.', color: '#4a90e2' },
  brutal: { name: 'Brutal', lives: 100, priceMul: 1.08, rounds: 100, desc: 'Pricier gear, fewer lives and blimps galore.', color: '#ff8a3d' },
  nightmare: { name: 'Nightmare', lives: 1, priceMul: 1.2, rounds: 100, desc: 'One life. One mistake. Only for the bravest otters.', color: '#9b59d0' },
};

export const MODE_INFO: Record<SubMode, { name: string; desc: string; icon: string }> = {
  standard: { name: 'Standard', desc: 'Play the full round set with every defender and hero available.', icon: 'flag' },
  purist: { name: 'Purist Run', desc: 'No selling, no continues, no powers, income from pops only, and not a single life may be lost.', icon: 'shield' },
  reverse: { name: 'Reverse Flow', desc: 'Balloons travel the track backwards. Old strategies need rethinking.', icon: 'wave' },
  primaryOnly: { name: 'Primary Only', desc: 'Only Primary defenders may be placed.', icon: 'dart' },
  militaryOnly: { name: 'Military Only', desc: 'Only Military defenders may be placed.', icon: 'cannon' },
  magicOnly: { name: 'Magic Only', desc: 'Only Magic defenders may be placed.', icon: 'orb' },
  doubleHealth: { name: 'Double Health', desc: 'Ceramics and every blimp have twice the health.', icon: 'heart' },
  halfCash: { name: 'Half Cash', desc: 'All income is halved. Spend wisely.', icon: 'coin' },
  endlessRush: { name: 'Endless Rush', desc: 'Rounds start automatically, each one right as the previous finishes spawning.', icon: 'lightning' },
  sandbox: { name: 'Sandbox', desc: 'Unlimited cash and lives, spawn any balloon. No rewards earned.', icon: 'crate' },
  bossEvent: { name: 'Boss Event', desc: 'Every 20 rounds Puffington, the Patchwork King floats in: escorts, shields and a lot of patches. Let him reach the exit and it is over.', icon: 'crown' },
};

export const MAP_DIFFICULTY_INFO: Record<MapDifficulty, { name: string; mul: number; color: string }> = {
  beginner: { name: 'Beginner', mul: 1, color: '#46c46e' },
  intermediate: { name: 'Intermediate', mul: 1.25, color: '#f5b82e' },
  advanced: { name: 'Advanced', mul: 1.5, color: '#ff7a45' },
  expert: { name: 'Expert', mul: 1.85, color: '#d94a6a' },
};

const DIFF_SHELL_MUL: Record<Difficulty, number> = { breeze: 1, steady: 1.3, brutal: 1.6, nightmare: 2.2 };
const MODE_SHELL_MUL: Record<SubMode, number> = {
  standard: 1, purist: 1.5, reverse: 1.15, primaryOnly: 1.3, militaryOnly: 1.3, magicOnly: 1.3,
  doubleHealth: 1.4, halfCash: 1.5, endlessRush: 1.35, sandbox: 0, bossEvent: 1.5,
};
const DIFF_XP_MUL: Record<Difficulty, number> = { breeze: 1, steady: 1.15, brutal: 1.35, nightmare: 1.6 };

export function medalKey(difficulty: Difficulty | string, mode: SubMode | string): string {
  return `${difficulty}:${mode}`;
}
export function parseMedalKey(key: string): { difficulty: Difficulty; mode: SubMode } | null {
  const [d, m] = key.split(':');
  if (!(DIFFICULTIES as string[]).includes(d) || !(MODES as string[]).includes(m)) return null;
  return { difficulty: d as Difficulty, mode: m as SubMode };
}

// ---------------------------------------------------------------------------
// Defender XP tiers
// ---------------------------------------------------------------------------
/** Base XP needed to unlock tier 3, 4, 5 (tiers 1–2 are always available). */
export const TIER_XP_BASE: [number, number, number] = [600, 2500, 8000];

/** XP thresholds for tiers 3/4/5 of a defender. Pricier defenders need slightly more XP. */
export function tierThresholds(def: Pick<DefenderDef, 'cost'>): [number, number, number] {
  const f = 0.85 + Math.min(0.5, Math.max(0, def.cost) / 2000);
  const r = (x: number) => Math.round((x * f) / 50) * 50;
  return [r(TIER_XP_BASE[0]), r(TIER_XP_BASE[1]), r(TIER_XP_BASE[2])];
}

/** Highest unlocked upgrade tier (2..5) for a defender. */
export function maxTierFor(save: SaveData, def: DefenderDef): number {
  const xp = save.xp[def.id] ?? 0;
  const t = tierThresholds(def);
  let tier = 2;
  for (const need of t) if (xp >= need) tier++;
  return tier;
}

/** Progress towards the next tier: { tier, xp, next (null when maxed), prev }. */
export function xpProgress(save: SaveData, def: DefenderDef): { tier: number; xp: number; prev: number; next: number | null } {
  const xp = save.xp[def.id] ?? 0;
  const t = tierThresholds(def);
  const tier = maxTierFor(save, def);
  const idx = tier - 2; // 0..3
  return { tier, xp, prev: idx === 0 ? 0 : t[idx - 1], next: idx >= 3 ? null : t[idx] };
}

/** For GameConfig.tierLocks: max allowed tier per defender id. */
export function tierLocks(save: SaveData, defenders: DefenderDef[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of defenders) out[d.id] = maxTierFor(save, d);
  return out;
}

// ---------------------------------------------------------------------------
// Rewards
// ---------------------------------------------------------------------------
export interface GameResult {
  mapId: string; mapDifficulty: string; difficulty: Difficulty; mode: SubMode; won: boolean;
  roundReached: number; totalRounds: number; popsByDefender: Record<string, number>; totalPops: number;
  cashEarned: number; livesLost: number; blimpsPopped: number; defendersPlaced: number; upgradesBought: number;
  tier5Bought: number; abilitiesUsed: number; heroId: string | null; continuesUsed: number; playTimeSec: number;
  /** Boss Event: Patchwork Kings popped this game (optional for older callers). */
  bossesDefeated?: number;
}

export interface Rewards { shells: number; xp: Record<string, number>; medal: string | null; newBest: boolean }

function mapMul(mapDifficulty: string): number {
  return (MAP_DIFFICULTY_INFO as Record<string, { mul: number }>)[mapDifficulty]?.mul ?? 1;
}
function safeNum(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function computeRewards(result: GameResult, save: SaveData): Rewards {
  const key = medalKey(result.difficulty, result.mode);
  const prevBest = save.bestRound[result.mapId]?.[key] ?? 0;
  const round = Math.floor(safeNum(result.roundReached));
  const newBest = result.mode !== 'sandbox' && round > prevBest;
  if (result.mode === 'sandbox') return { shells: 0, xp: {}, medal: null, newBest: false };

  const total = Math.max(1, Math.floor(safeNum(result.totalRounds)) || DIFFICULTY_INFO[result.difficulty]?.rounds || 60);
  const mainRounds = Math.min(round, total);
  const freeplayRounds = Math.min(100, Math.max(0, round - total));
  const mul = mapMul(result.mapDifficulty) * (DIFF_SHELL_MUL[result.difficulty] ?? 1) * (MODE_SHELL_MUL[result.mode] ?? 1);
  let shells = (mainRounds * 2 + freeplayRounds) * mul;
  if (result.won) {
    shells += 60 * mul;
    const firstMedal = !(save.medals[result.mapId] ?? []).includes(key);
    if (firstMedal && result.continuesUsed === 0) shells += 40 * mul;
  }
  if (result.continuesUsed > 0) shells *= 0.5;
  shells = Math.max(0, Math.round(shells));

  const xp: Record<string, number> = {};
  const xpMul = (DIFF_XP_MUL[result.difficulty] ?? 1) * (result.won ? 1.25 : 1);
  for (const [id, popsRaw] of Object.entries(result.popsByDefender ?? {})) {
    const pops = safeNum(popsRaw);
    if (pops <= 0) continue;
    const gained = Math.round((Math.sqrt(pops) * 6 + mainRounds * 6) * xpMul);
    if (gained > 0) xp[id] = gained;
  }

  const medal = result.won && result.continuesUsed === 0 ? key : null;
  return { shells, xp, medal, newBest };
}

/** Returns a new SaveData with stats, XP, medals, best rounds and shells updated. */
export function applyRewards(save: SaveData, result: GameResult, rewards: Rewards): SaveData {
  const s = cloneSave(save);
  const st = s.stats;
  st.playTimeSec += Math.floor(safeNum(result.playTimeSec));
  if (result.mode !== 'sandbox') {
    st.gamesPlayed += 1;
    if (result.won) st.gamesWon += 1;
    st.totalPops += Math.floor(safeNum(result.totalPops));
    st.highestRound = Math.max(st.highestRound, Math.floor(safeNum(result.roundReached)));
    st.blimpsPopped += Math.floor(safeNum(result.blimpsPopped));
    st.bossesDefeated = Math.floor(safeNum(st.bossesDefeated)) + Math.floor(safeNum(result.bossesDefeated ?? 0));
    st.defendersPlaced += Math.floor(safeNum(result.defendersPlaced));
    st.upgradesBought += Math.floor(safeNum(result.upgradesBought));
    st.tier5Bought += Math.floor(safeNum(result.tier5Bought));
    st.cashEarned += Math.floor(safeNum(result.cashEarned));
    st.abilitiesUsed += Math.floor(safeNum(result.abilitiesUsed));
    st.livesLost += Math.floor(safeNum(result.livesLost));
    st.continuesUsed += Math.floor(safeNum(result.continuesUsed));
  }
  for (const [id, x] of Object.entries(rewards.xp)) s.xp[id] = (s.xp[id] ?? 0) + Math.max(0, Math.floor(x));
  if (rewards.medal) {
    const list = s.medals[result.mapId] ?? (s.medals[result.mapId] = []);
    if (!list.includes(rewards.medal)) list.push(rewards.medal);
  }
  if (result.mode !== 'sandbox') {
    const key = medalKey(result.difficulty, result.mode);
    const rec = s.bestRound[result.mapId] ?? (s.bestRound[result.mapId] = {});
    rec[key] = Math.max(rec[key] ?? 0, Math.floor(safeNum(result.roundReached)));
  }
  s.shells += Math.max(0, Math.floor(rewards.shells));
  return s;
}

/** Suggested Shell cost to continue after defeat (grows with round and with each continue). */
export function continueCost(round: number, continuesUsed = 0): number {
  return Math.round((25 + Math.max(0, round) * 1.5) * (1 + continuesUsed * 0.5) / 5) * 5;
}

// ---------------------------------------------------------------------------
// Powers shop
// ---------------------------------------------------------------------------
export const POWER_PRICES: Record<PowerId, number> = { cashDrop: 40, rapidFire: 35, roadSpikes: 25, instantDefender: 60 };
export const POWER_INFO: Record<PowerId, { name: string; desc: string; icon: string }> = {
  cashDrop: { name: 'Cash Drop', desc: 'Instantly adds 1,000 cash.', icon: 'moneybag' },
  rapidFire: { name: 'Rapid Fire', desc: 'All defenders attack twice as fast for 15 seconds.', icon: 'clock' },
  roadSpikes: { name: 'Road Spikes', desc: 'Drops a big pile of spikes (40 pops) near the exit of every track.', icon: 'spike' },
  instantDefender: { name: 'Instant Defender', desc: 'Drop a free Pin Flinger with upgrades 2-0-2 anywhere you could place one.', icon: 'star' },
};

export function buyPower(save: SaveData, id: PowerId): SaveData | null {
  const price = POWER_PRICES[id];
  if (price == null || save.shells < price || (save.powers[id] ?? 0) >= 999) return null;
  const s = cloneSave(save);
  s.shells -= price;
  s.powers[id] = (s.powers[id] ?? 0) + 1;
  return s;
}

/** Consumes one power charge (call when used in-game). */
export function usePower(save: SaveData, id: PowerId): SaveData | null {
  if ((save.powers[id] ?? 0) <= 0) return null;
  const s = cloneSave(save);
  s.powers[id] -= 1;
  return s;
}

// ---------------------------------------------------------------------------
// Heroes & skins
// ---------------------------------------------------------------------------
export function isHeroOwned(save: SaveData, hero: HeroDef): boolean {
  return hero.unlockShells <= 0 || save.heroesOwned.includes(hero.id);
}

export function buyHero(save: SaveData, hero: HeroDef): SaveData | null {
  if (isHeroOwned(save, hero) || save.shells < hero.unlockShells) return null;
  const s = cloneSave(save);
  s.shells -= hero.unlockShells;
  s.heroesOwned.push(hero.id);
  if (!s.selectedHero) s.selectedHero = hero.id;
  return s;
}

export function skinKey(heroId: string, skinId: string): string {
  return `${heroId}:${skinId}`;
}

export function isSkinOwned(save: SaveData, hero: HeroDef, skinId: string): boolean {
  const skin = hero.skins.find((k) => k.id === skinId);
  if (!skin) return false;
  return skin.shells <= 0 || save.skinsOwned.includes(skinKey(hero.id, skinId));
}

export function buySkin(save: SaveData, hero: HeroDef, skinId: string): SaveData | null {
  const skin = hero.skins.find((k) => k.id === skinId);
  if (!skin || isSkinOwned(save, hero, skinId) || save.shells < skin.shells) return null;
  const s = cloneSave(save);
  s.shells -= skin.shells;
  s.skinsOwned.push(skinKey(hero.id, skinId));
  s.heroSkin[hero.id] = skinId;
  return s;
}

/** Currently equipped skin id for a hero (falls back to the first/free skin, or 'default'). */
export function heroSkinId(save: SaveData, hero: HeroDef): string {
  const chosen = save.heroSkin[hero.id];
  if (chosen && isSkinOwned(save, hero, chosen)) return chosen;
  return hero.skins.find((k) => k.shells <= 0)?.id ?? hero.skins[0]?.id ?? 'default';
}

export function equipSkin(save: SaveData, hero: HeroDef, skinId: string): SaveData | null {
  if (!isSkinOwned(save, hero, skinId)) return null;
  const s = cloneSave(save);
  s.heroSkin[hero.id] = skinId;
  return s;
}

export function selectHero(save: SaveData, heroId: string | null): SaveData {
  const s = cloneSave(save);
  s.selectedHero = heroId;
  return s;
}
