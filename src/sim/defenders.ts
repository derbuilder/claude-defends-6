// Defender rules (owner: defenders): stat resolution, crosspath, pricing, selling. Pure functions.
import type {
  AttackSpec, BuffSpec, DefenderDef, DefenderStats, UpgradeEffect, NumericAttackKey, MetaBonuses, Difficulty, HeroDef, AbilityDef,
} from './types';
import { priceFor } from './economy';

export type Tiers = [number, number, number];

/** Crosspath rule: at most two non-zero paths, and at most one path above tier 2. Each path 0..5. */
export function validTiers(t: Tiers): boolean {
  let nonZero = 0, above2 = 0;
  for (const v of t) {
    if (v < 0 || v > 5 || !Number.isInteger(v)) return false;
    if (v > 0) nonZero++;
    if (v > 2) above2++;
  }
  return nonZero <= 2 && above2 <= 1;
}

export type UpgradeBlock = 'ok' | 'maxed' | 'crosspath' | 'locked' | 'tier5Taken' | 'purist';

/** Can `tiers` advance on `path`? `tierLock` = max tier allowed by meta progression; `t5Taken` = another defender of this type already has tier 5 on that path. */
export function upgradeBlock(tiers: Tiers, path: number, tierLock: number, t5Taken: boolean): UpgradeBlock {
  const next = tiers[path] + 1;
  if (next > 5) return 'maxed';
  const nt: Tiers = [tiers[0], tiers[1], tiers[2]];
  nt[path] = next;
  if (!validTiers(nt)) return 'crosspath';
  if (next > tierLock) return 'locked';
  if (next === 5 && t5Taken) return 'tier5Taken';
  return 'ok';
}

export function upgradePrice(def: DefenderDef, path: number, tier: number, difficulty: Difficulty, bonuses?: MetaBonuses): number {
  return priceFor(def.paths[path][tier - 1].cost, difficulty, def.category, bonuses);
}
export function placePrice(def: { cost: number; category: DefenderDef['category'] }, difficulty: Difficulty, bonuses?: MetaBonuses): number {
  return priceFor(def.cost, difficulty, def.category, bonuses);
}
export function sellValue(spent: number, ratio: number): number { return Math.floor(spent * ratio); }

const NUM_KEYS: NumericAttackKey[] = ['damage', 'pierce', 'rate', 'range', 'count', 'speed', 'lifetime', 'size', 'spread', 'knockback', 'cashPerPop', 'freeze', 'stun'];

function cloneAttack(a: AttackSpec): AttackSpec {
  const c: AttackSpec = { ...a };
  if (a.splash) c.splash = { ...a.splash };
  if (a.slow) c.slow = { ...a.slow };
  if (a.dot) c.dot = { ...a.dot };
  if (a.bonus) c.bonus = { ...a.bonus };
  return c;
}

export interface StatContext { abilities: AbilityDef[]; camo: boolean; income: number; buff?: BuffSpec; extra: Record<string, number>; rangeAdd: number }

/** Apply one UpgradeEffect to a working attack list and defender context. */
export function applyEffect(attacks: AttackSpec[], ctx: StatContext, e: UpgradeEffect): void {
  const targets = attacks.filter((a) => (!e.attack || e.attack === '*') ? a.kind !== 'income' && a.kind !== 'buff' : a.id === e.attack);
  for (const a of targets) {
    const rec = a as unknown as Record<string, number | undefined>;
    if (e.add) for (const k of NUM_KEYS) { const v = e.add[k]; if (v !== undefined) rec[k] = (rec[k] ?? 0) + v; }
    if (e.mul) for (const k of NUM_KEYS) { const v = e.mul[k]; if (v !== undefined && rec[k] !== undefined) rec[k] = rec[k]! * v; }
    if (e.set) {
      const s = e.set as Record<string, unknown>;
      for (const k of Object.keys(s)) {
        const v = s[k];
        (a as unknown as Record<string, unknown>)[k] = v && typeof v === 'object' ? { ...(v as object) } : v;
      }
    }
  }
  if (e.addAttack) {
    const existing = attacks.findIndex((a) => a.id === e.addAttack!.id);
    if (existing >= 0) attacks[existing] = cloneAttack(e.addAttack); else attacks.push(cloneAttack(e.addAttack));
  }
  if (e.camo) ctx.camo = true;
  if (e.rangeAdd) ctx.rangeAdd += e.rangeAdd;
  if (e.income) ctx.income += e.income;
  if (e.buff) ctx.buff = ctx.buff ? { ...ctx.buff, ...e.buff, range: Math.max(ctx.buff.range, e.buff.range) } : { ...e.buff };
  if (e.ability && !ctx.abilities.some((x) => x.id === e.ability!.id)) ctx.abilities.push({ ...e.ability });
  if (e.extra) for (const k of Object.keys(e.extra)) ctx.extra[k] = (ctx.extra[k] ?? 0) + e.extra[k];
}

export interface BuffAccum { rangeMul: number; rateMul: number; pierceAdd: number; damageAdd: number; camo: boolean; leadPop: boolean; incomeMul: number }
export function emptyBuff(): BuffAccum { return { rangeMul: 1, rateMul: 1, pierceAdd: 0, damageAdd: 0, camo: false, leadPop: false, incomeMul: 1 }; }

/**
 * Resolve final stats.
 * history: purchased upgrades in order as [path, tier].
 */
export function resolveStats(
  base: { attacks: AttackSpec[]; camo: boolean; income?: number; buff?: BuffSpec; category: DefenderDef['category'] },
  effectsInOrder: UpgradeEffect[][],
  buff: BuffAccum,
  bonuses?: MetaBonuses,
): DefenderStats {
  const attacks = base.attacks.map(cloneAttack);
  const ctx: StatContext = { abilities: [], camo: base.camo, income: base.income ?? 0, buff: base.buff ? { ...base.buff } : undefined, extra: {}, rangeAdd: 0 };
  for (const effects of effectsInOrder) for (const e of effects) applyEffect(attacks, ctx, e);
  const cat = base.category;
  const rangeMul = buff.rangeMul * (bonuses?.categoryRangeMul?.[cat] ?? 1);
  const rateMul = buff.rateMul * (bonuses?.categoryRateMul?.[cat] ?? 1);
  const pierceAdd = buff.pierceAdd + (bonuses?.categoryPierceAdd?.[cat] ?? 0);
  for (const a of attacks) {
    if (a.kind === 'income' || a.kind === 'buff') continue;
    if (a.range < 9000) a.range = (a.range + ctx.rangeAdd) * rangeMul;
    a.rate = Math.max(1, Math.round(a.rate * rateMul));
    a.damage = Math.max(0, Math.round(a.damage + (a.damage > 0 ? buff.damageAdd : 0)));
    a.pierce = Math.max(1, Math.round(a.pierce + pierceAdd));
    if (a.count !== undefined) a.count = Math.max(1, Math.round(a.count));
    if (a.lifetime !== undefined) a.lifetime = Math.max(1, Math.round(a.lifetime));
    if (a.freeze !== undefined) a.freeze = Math.max(0, Math.round(a.freeze));
    if (a.stun !== undefined) a.stun = Math.max(0, Math.round(a.stun));
    if (buff.leadPop && a.dmgType === 'sharp') a.dmgType = 'normal';
    if (a.splash) { a.splash.damage = Math.max(0, Math.round(a.splash.damage + (a.splash.damage > 0 ? buff.damageAdd : 0))); a.splash.pierce = Math.max(1, Math.round(a.splash.pierce)); }
    if (a.dot) { a.dot.damage = Math.max(0, Math.round(a.dot.damage)); a.dot.interval = Math.max(1, Math.round(a.dot.interval)); a.dot.ticks = Math.max(1, Math.round(a.dot.ticks)); }
  }
  const income = Math.round(ctx.income * buff.incomeMul * (bonuses?.incomeMul ?? 1));
  const cd = bonuses?.abilityCooldownMul ?? 1;
  const abilities = ctx.abilities.map((a) => ({ ...a, cooldown: Math.max(60, Math.round(a.cooldown * cd)) }));
  if (ctx.buff && ctx.rangeAdd) ctx.buff.range += ctx.rangeAdd;
  return { attacks, camo: ctx.camo || buff.camo, income, buff: ctx.buff, abilities, extra: ctx.extra };
}

export function defenderEffects(def: DefenderDef, history: [number, number][]): UpgradeEffect[][] {
  // Apply in tier order (stable by purchase order) so a late low-tier crosspath never overwrites a higher tier's nested values.
  return history.map((h, i) => [h, i] as const).sort((x, y) => x[0][1] - y[0][1] || x[1] - y[1]).map(([[p, t]]) => def.paths[p][t - 1].effects);
}

// --- Heroes -----------------------------------------------------------------
export const HERO_MAX_LEVEL = 20;
/** Cumulative XP needed to reach level L (L=1 → 0). */
export function heroXpFor(level: number): number {
  if (level <= 1) return 0;
  return Math.floor(150 * Math.pow(level - 1, 1.9));
}
export function heroLevelFromXp(xp: number): number {
  let l = 1;
  while (l < HERO_MAX_LEVEL && xp >= heroXpFor(l + 1)) l++;
  return l;
}
export function heroEffects(hero: HeroDef, level: number): UpgradeEffect[][] {
  return hero.levels.filter((b) => b.level <= level).sort((a, b) => a.level - b.level).map((b) => b.effects);
}
