import { describe, expect, it } from 'vitest';
import {
  defaultSave, importSaveText, loadSave, migrate, SAVE_CORRUPT_KEY, SAVE_KEY, SAVE_TMP_KEY, SAVE_VERSION, writeSave,
} from '../src/meta/save';
import { applyRewards, buyPower, computeRewards, continueCost, maxTierFor, POWER_PRICES, tierLocks, tierThresholds, type GameResult } from '../src/meta/progression';
import { bonusesFromSkills, buySkill, canBuySkill, SKILL_NODES } from '../src/meta/skilltree';
import { ACHIEVEMENTS, applyAchievements, checkAchievements } from '../src/meta/achievements';
import { ICON_IDS } from '../src/data/ids';
import { hasIcon, iconSvg, MISSING_ICONS } from '../src/ui/icons';
import type { DefenderDef } from '../src/sim/types';

class FakeStorage implements Storage {
  map = new Map<string, string>();
  quota = Infinity;
  failKey: string | null = null;
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) {
    if (k === this.failKey || v.length > this.quota) {
      const e = new Error('QuotaExceededError');
      e.name = 'QuotaExceededError';
      throw e;
    }
    this.map.set(k, String(v));
  }
}

function result(over: Partial<GameResult> = {}): GameResult {
  return {
    mapId: 'meadow', mapDifficulty: 'beginner', difficulty: 'steady', mode: 'standard', won: true,
    roundReached: 60, totalRounds: 60, popsByDefender: { dart: 20000, bomb: 5000 }, totalPops: 25000,
    cashEarned: 90000, livesLost: 3, blimpsPopped: 12, defendersPlaced: 20, upgradesBought: 40, tier5Bought: 1,
    abilitiesUsed: 4, heroId: null, continuesUsed: 0, playTimeSec: 1800, ...over,
  };
}

const fakeDef = (id: string, cost: number) => ({ id, cost } as unknown as DefenderDef);

describe('save', () => {
  it('migrate tolerates garbage and partial data', () => {
    for (const raw of [null, undefined, 42, 'x', [], [1, 2], { shells: 'abc' }, { stats: 5 }, { settings: { quality: 'ultra' } }]) {
      const s = migrate(raw);
      expect(s.version).toBe(SAVE_VERSION);
      expect(s.shells).toBe(0);
      expect(s.settings.quality).toBe('high');
      expect(s.stats.totalPops).toBe(0);
    }
    const s = migrate({
      shells: 123.9, xp: { dart: 500, bad: 'nope', neg: -5 }, heroesOwned: ['a', 3, 'a', 'b'], selectedHero: 7,
      powers: { cashDrop: 2, rapidFire: -1, bogus: 4 }, skills: ['pri1', null], medals: { m: ['steady:standard', 1] },
      bestRound: { m: { 'steady:standard': 40, x: 'y' } }, stats: { totalPops: 100, gamesWon: '3' },
      settings: { master: 5, sfx: -1, music: 0.3, colorblind: true }, midGame: { log: 'broken' }, extra: 'ignored',
    });
    expect(s.shells).toBe(123);
    expect(s.xp).toEqual({ dart: 500, neg: 0 });
    expect(s.heroesOwned).toEqual(['a', 'b']);
    expect(s.selectedHero).toBeNull();
    expect(s.powers).toEqual({ cashDrop: 2, rapidFire: 0, roadSpikes: 0, instantDefender: 0 });
    expect(s.skills).toEqual(['pri1']);
    expect(s.medals).toEqual({ m: ['steady:standard'] });
    expect(s.bestRound).toEqual({ m: { 'steady:standard': 40 } });
    expect(s.stats.totalPops).toBe(100);
    expect(s.stats.gamesWon).toBe(3);
    expect(s.settings.master).toBe(1);
    expect(s.settings.sfx).toBe(0);
    expect(s.settings.colorblind).toBe(true);
    expect(s.midGame).toBeNull();
  });

  it('migrate keeps a valid midGame', () => {
    const midGame = {
      log: { config: { mapId: 'meadow', difficulty: 'steady', mode: 'standard', seed: 1 }, commands: [{ tick: 5, cmd: { t: 'start' } }, 'junk'], endTick: 99 },
      savedAt: 1000, mapId: 'meadow', round: 7,
    };
    const s = migrate({ midGame });
    expect(s.midGame?.round).toBe(7);
    expect(s.midGame?.log.commands.length).toBe(1);
    expect(s.midGame?.log.endTick).toBe(99);
  });

  it('write/load roundtrip', () => {
    const st = new FakeStorage();
    const s = defaultSave();
    s.shells = 777; s.skills = ['pri1']; s.xp.dart = 42; s.settings.quality = 'low';
    expect(writeSave(s, st)).toBe(true);
    expect(st.getItem(SAVE_TMP_KEY)).toBeNull();
    expect(loadSave(st)).toEqual(s);
  });

  it('empty storage gives defaults', () => {
    expect(loadSave(new FakeStorage())).toEqual(defaultSave());
  });

  it('corrupted save is backed up and defaults returned', () => {
    const st = new FakeStorage();
    st.setItem(SAVE_KEY, '{"shells": 12, oops');
    const s = loadSave(st);
    expect(s).toEqual(defaultSave());
    expect(st.getItem(SAVE_CORRUPT_KEY)).toBe('{"shells": 12, oops');
  });

  it('corrupted main falls back to temp copy', () => {
    const st = new FakeStorage();
    st.setItem(SAVE_KEY, 'garbage');
    st.setItem(SAVE_TMP_KEY, JSON.stringify({ ...defaultSave(), shells: 55 }));
    expect(loadSave(st).shells).toBe(55);
  });

  it('writeSave returns false on quota errors and never throws', () => {
    const st = new FakeStorage();
    const s = defaultSave();
    s.shells = 10;
    expect(writeSave(s, st)).toBe(true);
    st.failKey = SAVE_KEY;
    const s2 = { ...s, shells: 20 };
    expect(writeSave(s2, st)).toBe(false);
    expect(loadSave(st).shells).toBe(10); // old save intact
    st.quota = 5;
    expect(writeSave(s2, st)).toBe(false);
    const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {}, clear() {}, key: () => null, length: 0 } as Storage;
    expect(writeSave(s2, throwing)).toBe(false);
    expect(loadSave(throwing)).toEqual(defaultSave());
  });

  it('importSaveText validates', () => {
    expect(importSaveText('not json')).toBeNull();
    expect(importSaveText('[1,2]')).toBeNull();
    expect(importSaveText('{"foo": 1}')).toBeNull();
    expect(importSaveText('{"version": "x"}')).toBeNull();
    const s = importSaveText(JSON.stringify({ ...defaultSave(), shells: 99 }));
    expect(s?.shells).toBe(99);
  });
});

describe('skill tree', () => {
  it('has 60 nodes, 15 per category, unique ids, valid prereqs', () => {
    expect(SKILL_NODES.length).toBe(60);
    const ids = new Set(SKILL_NODES.map((n) => n.id));
    expect(ids.size).toBe(60);
    for (const c of ['primary', 'military', 'magic', 'support']) expect(SKILL_NODES.filter((n) => n.category === c).length).toBe(15);
    for (const n of SKILL_NODES) for (const r of n.requires) {
      expect(ids.has(r)).toBe(true);
      expect(SKILL_NODES.find((x) => x.id === r)!.row).toBeLessThan(n.row);
    }
  });

  it('bonuses math', () => {
    const none = bonusesFromSkills([]);
    expect(none.startCash).toBe(0);
    expect(none.categoryCostMul?.primary).toBe(1);
    const b = bonusesFromSkills(['pri1', 'pri7', 'pri3', 'pri6', 'pri5', 'sup3', 'sup6', 'mil3', 'mag3', 'unknown']);
    expect(b.categoryCostMul?.primary).toBeCloseTo(0.97 * 0.97, 4);
    expect(b.categoryCostMul?.military).toBe(1);
    expect(b.startCash).toBe(70);
    expect(b.categoryPierceAdd?.primary).toBe(1);
    expect(b.startLives).toBe(3);
    expect(b.incomeMul).toBeCloseTo(1.03, 4);
    expect(b.abilityCooldownMul).toBeCloseTo(0.97, 4);
    expect(b.heroXpMul).toBeCloseTo(1.05, 4);
    // order independence
    expect(bonusesFromSkills(['pri7', 'pri1'])).toEqual(bonusesFromSkills(['pri1', 'pri7']));
  });

  it('buying respects prereqs and cost', () => {
    let s = defaultSave();
    expect(canBuySkill(s, 'pri1')).toBe(false); // no shells
    s.shells = 1000;
    expect(canBuySkill(s, 'pri4')).toBe(false); // prereq missing
    s = buySkill(s, 'pri1')!;
    expect(s.shells).toBe(970);
    expect(canBuySkill(s, 'pri4')).toBe(true);
    expect(buySkill(s, 'pri1')).toBeNull(); // already owned
  });
});

describe('progression', () => {
  it('tier unlocks', () => {
    const d = fakeDef('dart', 200);
    const t = tierThresholds(d);
    expect(t[0]).toBeLessThan(t[1]);
    expect(t[1]).toBeLessThan(t[2]);
    const s = defaultSave();
    expect(maxTierFor(s, d)).toBe(2);
    s.xp.dart = t[0];
    expect(maxTierFor(s, d)).toBe(3);
    s.xp.dart = t[2] + 1;
    expect(tierLocks(s, [d, fakeDef('bomb', 500)])).toEqual({ dart: 5, bomb: 2 });
  });

  it('reward computation sanity', () => {
    const s = defaultSave();
    const win = computeRewards(result(), s);
    expect(win.shells).toBeGreaterThan(0);
    expect(win.medal).toBe('steady:standard');
    expect(win.newBest).toBe(true);
    expect(win.xp.dart).toBeGreaterThan(win.xp.bomb);

    const loss = computeRewards(result({ won: false, roundReached: 30 }), s);
    expect(loss.shells).toBeLessThan(win.shells);
    expect(loss.medal).toBeNull();

    const harder = computeRewards(result({ difficulty: 'nightmare', mapDifficulty: 'expert', totalRounds: 100, roundReached: 100 }), s);
    expect(harder.shells).toBeGreaterThan(win.shells);

    const cont = computeRewards(result({ continuesUsed: 1 }), s);
    expect(cont.medal).toBeNull();
    expect(cont.shells).toBeLessThan(win.shells);

    const sandbox = computeRewards(result({ mode: 'sandbox' }), s);
    expect(sandbox).toEqual({ shells: 0, xp: {}, medal: null, newBest: false });

    const s2 = applyRewards(s, result(), win);
    expect(s).toEqual(defaultSave()); // input untouched
    expect(s2.shells).toBe(win.shells);
    expect(s2.medals.meadow).toEqual(['steady:standard']);
    expect(s2.bestRound.meadow['steady:standard']).toBe(60);
    expect(s2.stats.gamesWon).toBe(1);
    expect(s2.stats.totalPops).toBe(25000);
    expect(s2.xp.dart).toBe(win.xp.dart);
    // replaying the same medal gives less (no first-medal bonus) and no new best
    const again = computeRewards(result(), s2);
    expect(again.shells).toBeLessThan(win.shells);
    expect(again.newBest).toBe(false);
    expect(continueCost(40)).toBeGreaterThan(continueCost(10));
  });

  it('power shop', () => {
    const s = defaultSave();
    expect(buyPower(s, 'cashDrop')).toBeNull();
    s.shells = 100;
    const n = buyPower(s, 'cashDrop')!;
    expect(n.powers.cashDrop).toBe(1);
    expect(n.shells).toBe(100 - POWER_PRICES.cashDrop);
  });
});

describe('achievements', () => {
  it('exactly 30 with unique ids', () => {
    expect(ACHIEVEMENTS.length).toBe(30);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(30);
    for (const a of ACHIEVEMENTS) {
      expect(a.name.length).toBeGreaterThan(0);
      expect(a.shells).toBeGreaterThan(0);
    }
  });

  it('check & apply', () => {
    const r = result({ livesLost: 0 });
    let s = applyRewards(defaultSave(), r, computeRewards(r, defaultSave()));
    const ids = checkAchievements(s, r);
    expect(ids).toContain('first_pop');
    expect(ids).toContain('first_win');
    expect(ids).toContain('flawless');
    expect(ids).not.toContain('win_nightmare');
    const before = s.shells;
    s = applyAchievements(s, ids);
    expect(s.shells).toBeGreaterThan(before);
    expect(checkAchievements(s, r)).not.toContain('first_pop');
    expect(checkAchievements(defaultSave())).toEqual([]);
  });
});

describe('icons', () => {
  it('every ICON_ID has a glyph', () => {
    expect(MISSING_ICONS).toEqual([]);
    for (const id of ICON_IDS) {
      expect(hasIcon(id)).toBe(true);
      const svg = iconSvg(id, '#ff0000', 24);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain('#ff0000');
      expect(svg).not.toContain('NaN');
    }
  });
});
