// Economy rules (owner: economy). Integer cash; fractional pop income kept in thousandths.
import type { Difficulty, SubMode, DefenderCategory, MetaBonuses } from './types';

export interface DifficultyInfo { name: string; lives: number; priceMul: number; lastRound: number; desc: string }
export const DIFFICULTIES: Record<Difficulty, DifficultyInfo> = {
  breeze: { name: 'Breeze', lives: 200, priceMul: 0.85, lastRound: 80, desc: 'Relaxed pace, cheaper defenders.' },
  steady: { name: 'Steady', lives: 150, priceMul: 1.0, lastRound: 80, desc: 'The standard challenge.' },
  brutal: { name: 'Brutal', lives: 100, priceMul: 1.08, lastRound: 100, desc: 'Tougher rounds, pricier upgrades.' },
  nightmare: { name: 'Nightmare', lives: 1, priceMul: 1.2, lastRound: 100, desc: 'One life. No mistakes.' },
};

export interface ModeInfo { name: string; desc: string; category?: DefenderCategory }
export const MODES: Record<SubMode, ModeInfo> = {
  standard: { name: 'Standard', desc: 'The classic game.' },
  purist: { name: 'Purist Run', desc: 'No selling, no continues, no powers, income from pops only, and not a single life may be lost.' },
  reverse: { name: 'Reverse Flow', desc: 'Balloons enter from the exit and travel the track backwards.' },
  primaryOnly: { name: 'Primary Only', desc: 'Only Primary defenders can be placed.', category: 'primary' },
  militaryOnly: { name: 'Military Only', desc: 'Only Military defenders can be placed.', category: 'military' },
  magicOnly: { name: 'Magic Only', desc: 'Only Magic defenders can be placed.', category: 'magic' },
  doubleHealth: { name: 'Double Health', desc: 'Ceramics and blimps have double health.' },
  halfCash: { name: 'Half Cash', desc: 'All cash earned is halved.' },
  endlessRush: { name: 'Endless Rush', desc: 'Rounds start automatically, one right after the other.' },
  sandbox: { name: 'Sandbox', desc: 'Unlimited cash, spawn any balloon, experiment freely.' },
};

export const START_CASH = 650;
export const DEFAULT_SELL_RATIO = 0.7;
export const SANDBOX_CASH = 99_999_999;

/** Round a price to the nearest 5 (minimum 5). */
export function roundPrice(v: number): number { return Math.max(5, Math.round(v / 5) * 5); }

export function priceFor(base: number, difficulty: Difficulty, category: DefenderCategory | null, bonuses?: MetaBonuses): number {
  let mul = DIFFICULTIES[difficulty].priceMul;
  if (category && bonuses?.categoryCostMul?.[category]) mul *= bonuses.categoryCostMul[category]!;
  return roundPrice(base * mul);
}

/** Per-pop income multiplier in thousandths (integer) for a given round. */
export function popIncomeMilli(round: number, mode: SubMode): number {
  let m = 1000;
  if (round > 100) m = 50;
  else if (round > 85) m = 100;
  else if (round > 60) m = 200;
  else if (round > 50) m = 500;
  if (mode === 'halfCash') m = m >> 1;
  return m;
}

export function roundBonus(round: number, mode: SubMode): number {
  if (mode === 'purist') return 0;
  const b = 100 + round;
  return mode === 'halfCash' ? b >> 1 : b;
}

export function startLives(difficulty: Difficulty, bonuses?: MetaBonuses): number {
  return DIFFICULTIES[difficulty].lives + (difficulty === 'nightmare' ? 0 : bonuses?.startLives ?? 0);
}
export function startCash(mode: SubMode, bonuses?: MetaBonuses): number {
  if (mode === 'sandbox') return SANDBOX_CASH;
  const c = START_CASH + (bonuses?.startCash ?? 0);
  return mode === 'halfCash' ? c >> 1 : c;
}

/** Freeplay / late-game scaling (applies past the authored last round, and blimp ramp from 81). */
export function blimpHpMul(round: number): number {
  if (round <= 80) return 1;
  if (round <= 100) return 1 + (round - 80) * 0.02;
  if (round <= 150) return 1.4 + (round - 100) * 0.05;
  return 3.9 + (round - 150) * 0.15;
}
export function ceramicHpMul(round: number): number {
  if (round <= 80) return 1;
  if (round <= 100) return 1;
  return 1 + (round - 100) * 0.04;
}
export function speedMul(round: number): number {
  if (round <= 80) return 1;
  if (round <= 100) return 1.0 + (round > 90 ? 0.05 : 0);
  if (round <= 150) return 1.25;
  if (round <= 200) return 1.5;
  return 1.75;
}
