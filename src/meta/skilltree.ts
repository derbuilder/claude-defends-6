// Shell-bought permanent upgrades ("Skill Tree"). 4 categories x 15 nodes, laid out in 5 rows x 3 columns.
import type { DefenderCategory, MetaBonuses } from '../sim/types';
import { cloneSave, type SaveData } from './save';

export interface SkillNode {
  id: string;
  category: DefenderCategory;
  name: string;
  desc: string;
  cost: number;
  requires: string[];
  /** Merge semantics: *Mul fields multiply, startCash/startLives/categoryPierceAdd add. */
  effect: Partial<MetaBonuses>;
  /** Layout: row 0..4 (top to bottom), col 0..2. */
  row: number;
  col: number;
  icon: string;
}

export const SKILL_CATEGORIES: DefenderCategory[] = ['primary', 'military', 'magic', 'support'];
export const SKILL_CATEGORY_NAMES: Record<DefenderCategory, string> = {
  primary: 'Primary', military: 'Military', magic: 'Magic', support: 'Support',
};

const ROW_COST = [30, 60, 110, 180, 300];

type Spec = [name: string, desc: string, effect: Partial<MetaBonuses>, requires: number[], icon: string];

function cat<T>(c: DefenderCategory, v: T): Partial<Record<DefenderCategory, T>> {
  return { [c]: v } as Partial<Record<DefenderCategory, T>>;
}

function build(c: DefenderCategory, prefix: string, specs: Spec[]): SkillNode[] {
  return specs.map(([name, desc, effect, req, icon], i) => {
    const row = Math.floor(i / 3);
    return {
      id: `${prefix}${i + 1}`, category: c, name, desc, cost: ROW_COST[row],
      requires: req.map((r) => `${prefix}${r}`), effect, row, col: i % 3, icon,
    };
  });
}

const P: DefenderCategory = 'primary';
const M: DefenderCategory = 'military';
const G: DefenderCategory = 'magic';
const S: DefenderCategory = 'support';

export const SKILL_NODES: SkillNode[] = [
  ...build(P, 'pri', [
    ['Bulk Darts', 'Primary defenders cost 3% less.', { categoryCostMul: cat(P, 0.97) }, [], 'coin'],
    ['Sharp Sight', 'Primary defenders gain 3% range.', { categoryRangeMul: cat(P, 1.03) }, [], 'range'],
    ['Piggy Bank', 'Start every game with 30 extra cash.', { startCash: 30 }, [], 'moneybag'],
    ['Lighter Loads', 'Primary defenders attack 3% faster.', { categoryRateMul: cat(P, 0.97) }, [1], 'clock'],
    ['Extra Points', 'Primary attacks pierce +1 balloon.', { categoryPierceAdd: cat(P, 1) }, [1, 2], 'pierce'],
    ['Allowance', 'Start every game with 40 extra cash.', { startCash: 40 }, [3], 'coin'],
    ['Wholesale', 'Primary defenders cost a further 3% less.', { categoryCostMul: cat(P, 0.97) }, [4], 'coin'],
    ['Long Throw', 'Primary defenders gain 4% range.', { categoryRangeMul: cat(P, 1.04) }, [5], 'range'],
    ['Head Start', 'Start every game with 50 extra cash.', { startCash: 50 }, [6], 'moneybag'],
    ['Rhythm Training', 'Primary defenders attack 4% faster.', { categoryRateMul: cat(P, 0.96) }, [7, 8], 'clock'],
    ['Splinter Tips', 'Primary attacks pierce +1 balloon.', { categoryPierceAdd: cat(P, 1) }, [8], 'dart'],
    ['Nest Egg', 'Start every game with 75 extra cash.', { startCash: 75 }, [9], 'moneybag'],
    ['Primary Mastery', 'Primary defenders attack 5% faster and gain 3% range.', { categoryRateMul: cat(P, 0.95), categoryRangeMul: cat(P, 1.03) }, [10, 11], 'star'],
    ['Factory Direct', 'Primary defenders cost 5% less.', { categoryCostMul: cat(P, 0.95) }, [10], 'crate'],
    ['Treasure Chest', 'Start every game with 100 extra cash.', { startCash: 100 }, [12], 'crown'],
  ]),
  ...build(M, 'mil', [
    ['Surplus Contracts', 'Military defenders cost 3% less.', { categoryCostMul: cat(M, 0.97) }, [], 'coin'],
    ['Spotter Training', 'Military defenders gain 3% range.', { categoryRangeMul: cat(M, 1.03) }, [], 'binoculars'],
    ['Drill Sergeant', 'Ability cooldowns are 3% shorter.', { abilityCooldownMul: 0.97 }, [], 'flag'],
    ['Oiled Gears', 'Military defenders attack 3% faster.', { categoryRateMul: cat(M, 0.97) }, [1], 'gear'],
    ['Hardened Rounds', 'Military attacks pierce +1 balloon.', { categoryPierceAdd: cat(M, 1) }, [1, 2], 'pierce'],
    ['Field Radios', 'Ability cooldowns are 3% shorter.', { abilityCooldownMul: 0.97 }, [3], 'clock'],
    ['Bulk Ordnance', 'Military defenders cost a further 3% less.', { categoryCostMul: cat(M, 0.97) }, [4], 'barrel'],
    ['Tall Masts', 'Military defenders gain 4% range.', { categoryRangeMul: cat(M, 1.04) }, [5], 'range'],
    ['Rapid Response', 'Ability cooldowns are 4% shorter.', { abilityCooldownMul: 0.96 }, [6], 'lightning'],
    ['Auto-Loaders', 'Military defenders attack 4% faster.', { categoryRateMul: cat(M, 0.96) }, [7, 8], 'gear'],
    ['Shrapnel Jackets', 'Military attacks pierce +1 balloon.', { categoryPierceAdd: cat(M, 1) }, [8], 'cluster'],
    ['Command Center', 'Ability cooldowns are 5% shorter.', { abilityCooldownMul: 0.95 }, [9], 'flag'],
    ['Military Mastery', 'Military defenders attack 5% faster and gain 3% range.', { categoryRateMul: cat(M, 0.95), categoryRangeMul: cat(M, 1.03) }, [10, 11], 'star'],
    ['Quartermaster', 'Military defenders cost 5% less.', { categoryCostMul: cat(M, 0.95) }, [10], 'crate'],
    ['Tactical Genius', 'Ability cooldowns are 5% shorter.', { abilityCooldownMul: 0.95 }, [12], 'crown'],
  ]),
  ...build(G, 'mag', [
    ['Apprentice Discount', 'Magic defenders cost 3% less.', { categoryCostMul: cat(G, 0.97) }, [], 'coin'],
    ['Far Sight', 'Magic defenders gain 3% range.', { categoryRangeMul: cat(G, 1.03) }, [], 'eye'],
    ["Mentor's Notes", 'Heroes earn 5% more XP.', { heroXpMul: 1.05 }, [], 'star'],
    ['Quick Incantation', 'Magic defenders attack 3% faster.', { categoryRateMul: cat(G, 0.97) }, [1], 'clock'],
    ['Piercing Hex', 'Magic attacks pierce +1 balloon.', { categoryPierceAdd: cat(G, 1) }, [1, 2], 'pierce'],
    ['Study Hall', 'Heroes earn 5% more XP.', { heroXpMul: 1.05 }, [3], 'flask'],
    ['Guild Membership', 'Magic defenders cost a further 3% less.', { categoryCostMul: cat(G, 0.97) }, [4], 'ring'],
    ['Crystal Lens', 'Magic defenders gain 4% range.', { categoryRangeMul: cat(G, 1.04) }, [5], 'orb'],
    ['Private Tutor', 'Heroes earn 8% more XP.', { heroXpMul: 1.08 }, [6], 'potion'],
    ['Arcane Focus', 'Magic defenders attack 4% faster.', { categoryRateMul: cat(G, 0.96) }, [7, 8], 'bolt'],
    ['Spell Weaving', 'Magic attacks pierce +1 balloon.', { categoryPierceAdd: cat(G, 1) }, [8], 'storm'],
    ['Leyline Tap', 'Ability cooldowns are 3% shorter.', { abilityCooldownMul: 0.97 }, [9], 'lightning'],
    ['Magic Mastery', 'Magic defenders attack 5% faster and gain 3% range.', { categoryRateMul: cat(G, 0.95), categoryRangeMul: cat(G, 1.03) }, [10, 11], 'star'],
    ['Enchanted Coupons', 'Magic defenders cost 5% less.', { categoryCostMul: cat(G, 0.95) }, [10], 'coin'],
    ['Legendary Tales', 'Heroes earn 10% more XP.', { heroXpMul: 1.1 }, [12], 'crown'],
  ]),
  ...build(S, 'sup', [
    ['Co-op Pricing', 'Support defenders cost 3% less.', { categoryCostMul: cat(S, 0.97) }, [], 'coin'],
    ['Wide Reach', 'Support defenders gain 3% range.', { categoryRangeMul: cat(S, 1.03) }, [], 'range'],
    ['Sturdy Walls', 'Start every game with 3 extra lives.', { startLives: 3 }, [], 'shield'],
    ['Efficient Shifts', 'Support defenders attack 3% faster.', { categoryRateMul: cat(S, 0.97) }, [1], 'clock'],
    ['Sharpening Kit', 'Support attacks pierce +1 balloon.', { categoryPierceAdd: cat(S, 1) }, [1, 2], 'spike'],
    ['Savings Account', 'All defender income is 3% higher.', { incomeMul: 1.03 }, [3], 'coin'],
    ['Bulk Seeds', 'Support defenders cost a further 3% less.', { categoryCostMul: cat(S, 0.97) }, [4], 'fruit'],
    ['Signal Towers', 'Support defenders gain 4% range.', { categoryRangeMul: cat(S, 1.04) }, [5], 'range'],
    ['Patch Kits', 'Start every game with 5 extra lives.', { startLives: 5 }, [6], 'heart'],
    ['Overtime', 'Support defenders attack 4% faster.', { categoryRateMul: cat(S, 0.96) }, [7, 8], 'gear'],
    ['Compound Interest', 'All defender income is 4% higher.', { incomeMul: 1.04 }, [8], 'moneybag'],
    ['Thick Hide', 'Start every game with 5 extra lives.', { startLives: 5 }, [9], 'shield'],
    ['Support Mastery', 'Support defenders attack 5% faster and gain 3% range.', { categoryRateMul: cat(S, 0.95), categoryRangeMul: cat(S, 1.03) }, [10, 11], 'star'],
    ['Investment Portfolio', 'All defender income is 5% higher.', { incomeMul: 1.05 }, [11], 'moneybag'],
    ['Fortress', 'Start every game with 10 extra lives.', { startLives: 10 }, [12], 'crown'],
  ]),
];

const NODE_BY_ID = new Map(SKILL_NODES.map((n) => [n.id, n]));
export function skillNode(id: string): SkillNode | undefined {
  return NODE_BY_ID.get(id);
}

function round4(x: number): number {
  return Math.round(x * 10000) / 10000;
}

/** Neutral bonuses (every field present). */
export function neutralBonuses(): Required<MetaBonuses> {
  const per = (v: number) => ({ primary: v, military: v, magic: v, support: v });
  return {
    startCash: 0, startLives: 0,
    categoryCostMul: per(1), categoryRangeMul: per(1), categoryRateMul: per(1), categoryPierceAdd: per(0),
    incomeMul: 1, heroXpMul: 1, abilityCooldownMul: 1,
  };
}

/**
 * Combines owned skills into MetaBonuses. Iterates in tree-definition order (not purchase order)
 * so the result is deterministic. Unknown ids are ignored.
 */
export function bonusesFromSkills(skills: string[]): MetaBonuses {
  const b = neutralBonuses();
  const owned = new Set(skills);
  for (const n of SKILL_NODES) {
    if (!owned.has(n.id)) continue;
    const e = n.effect;
    if (e.startCash) b.startCash += e.startCash;
    if (e.startLives) b.startLives += e.startLives;
    if (e.incomeMul) b.incomeMul *= e.incomeMul;
    if (e.heroXpMul) b.heroXpMul *= e.heroXpMul;
    if (e.abilityCooldownMul) b.abilityCooldownMul *= e.abilityCooldownMul;
    for (const c of SKILL_CATEGORIES) {
      if (e.categoryCostMul?.[c]) b.categoryCostMul[c] = b.categoryCostMul[c]! * e.categoryCostMul[c]!;
      if (e.categoryRangeMul?.[c]) b.categoryRangeMul[c] = b.categoryRangeMul[c]! * e.categoryRangeMul[c]!;
      if (e.categoryRateMul?.[c]) b.categoryRateMul[c] = b.categoryRateMul[c]! * e.categoryRateMul[c]!;
      if (e.categoryPierceAdd?.[c]) b.categoryPierceAdd[c] = b.categoryPierceAdd[c]! + e.categoryPierceAdd[c]!;
    }
  }
  b.incomeMul = round4(b.incomeMul);
  b.heroXpMul = round4(b.heroXpMul);
  b.abilityCooldownMul = round4(b.abilityCooldownMul);
  for (const c of SKILL_CATEGORIES) {
    b.categoryCostMul[c] = round4(b.categoryCostMul[c]!);
    b.categoryRangeMul[c] = round4(b.categoryRangeMul[c]!);
    b.categoryRateMul[c] = round4(b.categoryRateMul[c]!);
  }
  return b;
}

export type SkillState = 'owned' | 'available' | 'unaffordable' | 'locked';

export function skillState(save: SaveData, id: string): SkillState {
  const n = NODE_BY_ID.get(id);
  if (!n) return 'locked';
  if (save.skills.includes(id)) return 'owned';
  if (!n.requires.every((r) => save.skills.includes(r))) return 'locked';
  return save.shells >= n.cost ? 'available' : 'unaffordable';
}

export function canBuySkill(save: SaveData, id: string): boolean {
  return skillState(save, id) === 'available';
}

/** Returns the updated save, or null if the node can't be bought. */
export function buySkill(save: SaveData, id: string): SaveData | null {
  if (!canBuySkill(save, id)) return null;
  const n = NODE_BY_ID.get(id)!;
  const s = cloneSave(save);
  s.shells -= n.cost;
  s.skills.push(id);
  return s;
}

/** Total Shell cost of the whole tree. */
export const SKILL_TREE_TOTAL_COST = SKILL_NODES.reduce((a, n) => a + n.cost, 0);
