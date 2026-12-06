// 32 original achievements. Call checkAchievements AFTER applyRewards so stats include the last game.
import type { GameResult } from './progression';
import { cloneSave, type SaveData } from './save';
import { SKILL_NODES } from './skilltree';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  /** Shell reward. */
  shells: number;
  /** Icon glyph id (src/ui/icons.ts). */
  icon: string;
  check(save: SaveData, result?: GameResult): boolean;
}

const won = (r: GameResult | undefined): r is GameResult => !!r && r.won && r.mode !== 'sandbox';
const medalCount = (s: SaveData) => Object.values(s.medals).reduce((a, l) => a + l.length, 0);

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_pop', name: 'First Pop', desc: 'Pop your very first balloon.', shells: 10, icon: 'dart', check: (s) => s.stats.totalPops >= 1 },
  { id: 'pops_1k', name: 'Pop Star', desc: 'Pop 1,000 balloons.', shells: 20, icon: 'star', check: (s) => s.stats.totalPops >= 1000 },
  { id: 'pops_25k', name: 'Pop Machine', desc: 'Pop 25,000 balloons.', shells: 50, icon: 'gear', check: (s) => s.stats.totalPops >= 25000 },
  { id: 'pops_250k', name: 'Pop Legend', desc: 'Pop 250,000 balloons.', shells: 150, icon: 'crown', check: (s) => s.stats.totalPops >= 250000 },
  { id: 'first_win', name: 'Otterly Victorious', desc: 'Win your first game.', shells: 25, icon: 'flag', check: (s) => s.stats.gamesWon >= 1 },
  { id: 'wins_10', name: 'Seasoned Commander', desc: 'Win 10 games.', shells: 60, icon: 'shield', check: (s) => s.stats.gamesWon >= 10 },
  { id: 'wins_50', name: 'Victory Habit', desc: 'Win 50 games.', shells: 200, icon: 'crown', check: (s) => s.stats.gamesWon >= 50 },
  { id: 'blimps_10', name: 'Blimp Buster', desc: 'Pop 10 blimps.', shells: 30, icon: 'missile', check: (s) => s.stats.blimpsPopped >= 10 },
  { id: 'blimps_250', name: 'Sky Sweeper', desc: 'Pop 250 blimps.', shells: 120, icon: 'plane', check: (s) => s.stats.blimpsPopped >= 250 },
  { id: 'placed_500', name: 'Busy Builder', desc: 'Place 500 defenders.', shells: 50, icon: 'paw', check: (s) => s.stats.defendersPlaced >= 500 },
  { id: 'upgrades_1k', name: 'Upgrade Fanatic', desc: 'Buy 1,000 upgrades.', shells: 80, icon: 'gear', check: (s) => s.stats.upgradesBought >= 1000 },
  { id: 'tier5_first', name: 'Peak Performance', desc: 'Buy your first tier 5 upgrade.', shells: 40, icon: 'star', check: (s) => s.stats.tier5Bought >= 1 },
  { id: 'tier5_25', name: 'Apex Collector', desc: 'Buy 25 tier 5 upgrades.', shells: 150, icon: 'crown', check: (s) => s.stats.tier5Bought >= 25 },
  { id: 'cash_1m', name: 'Millionaire Otter', desc: 'Earn 1,000,000 in-game cash in total.', shells: 100, icon: 'moneybag', check: (s) => s.stats.cashEarned >= 1_000_000 },
  { id: 'abilities_100', name: 'Button Masher', desc: 'Activate 100 abilities.', shells: 50, icon: 'lightning', check: (s) => s.stats.abilitiesUsed >= 100 },
  { id: 'round_50', name: 'Halfway Hero', desc: 'Reach round 50 in any game.', shells: 40, icon: 'clock', check: (s) => s.stats.highestRound >= 50 },
  { id: 'round_100', name: 'Centurion', desc: 'Reach round 100 in any game.', shells: 150, icon: 'meteor', check: (s) => s.stats.highestRound >= 100 },
  { id: 'win_brutal', name: 'Brutally Good', desc: 'Win a game on Brutal.', shells: 80, icon: 'fist', check: (_s, r) => won(r) && (r.difficulty === 'brutal' || r.difficulty === 'nightmare') },
  { id: 'win_nightmare', name: 'Sweet Dreams', desc: 'Win a game on Nightmare.', shells: 200, icon: 'skull', check: (_s, r) => won(r) && r.difficulty === 'nightmare' },
  { id: 'win_purist', name: 'Pure Skill', desc: 'Win a Purist Run.', shells: 100, icon: 'shield', check: (_s, r) => won(r) && r.mode === 'purist' },
  { id: 'win_reverse', name: 'Backwards Thinking', desc: 'Win a Reverse Flow game.', shells: 60, icon: 'wave', check: (_s, r) => won(r) && r.mode === 'reverse' },
  { id: 'win_restricted', name: 'Specialist', desc: 'Win a Primary, Military or Magic Only game.', shells: 80, icon: 'ring', check: (_s, r) => won(r) && (r.mode === 'primaryOnly' || r.mode === 'militaryOnly' || r.mode === 'magicOnly') },
  { id: 'flawless', name: 'Not a Scratch', desc: 'Win a game without losing a single life.', shells: 100, icon: 'heart', check: (_s, r) => won(r) && r.livesLost === 0 },
  { id: 'win_expert', name: 'Expert Navigator', desc: 'Win on an Expert map.', shells: 120, icon: 'anchor', check: (_s, r) => won(r) && r.mapDifficulty === 'expert' },
  { id: 'medals_10', name: 'Medal Rack', desc: 'Earn 10 medals.', shells: 80, icon: 'star', check: (s) => medalCount(s) >= 10 },
  { id: 'hoarder', name: 'Shell Hoarder', desc: 'Hold 2,000 Shells at once.', shells: 50, icon: 'coin', check: (s) => s.shells >= 2000 },
  { id: 'skills_15', name: 'Eager Student', desc: 'Unlock 15 skill tree nodes.', shells: 60, icon: 'leaf', check: (s) => s.skills.length >= 15 },
  { id: 'skills_all', name: 'Grand Strategist', desc: 'Unlock every skill tree node.', shells: 300, icon: 'sun', check: (s) => SKILL_NODES.every((n) => s.skills.includes(n.id)) },
  { id: 'heroes_3', name: 'Hero Club', desc: 'Unlock 3 heroes with Shells.', shells: 60, icon: 'paw', check: (s) => s.heroesOwned.length >= 3 },
  { id: 'boss_first', name: 'Royal Pain', desc: 'Pop Puffington, the Patchwork King in the Boss Event.', shells: 60, icon: 'crown', check: (s) => (s.stats.bossesDefeated ?? 0) >= 1 },
  { id: 'boss_win', name: 'Long Live the Otters', desc: 'Win a Boss Event game.', shells: 150, icon: 'crown', check: (_s, r) => won(r) && r.mode === 'bossEvent' },
  { id: 'second_wind', name: 'Second Wind', desc: 'Win a game after using a continue.', shells: 40, icon: 'wind', check: (_s, r) => won(r) && r.continuesUsed > 0 },
];

const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
export function achievement(id: string): AchievementDef | undefined {
  return BY_ID.get(id);
}

/** Ids of achievements that are newly satisfied (not yet in save.achievements). */
export function checkAchievements(save: SaveData, result?: GameResult): string[] {
  const out: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (save.achievements.includes(a.id)) continue;
    let ok = false;
    try { ok = a.check(save, result); } catch { ok = false; }
    if (ok) out.push(a.id);
  }
  return out;
}

/** Marks ids unlocked and grants their Shell rewards. Returns a new save. */
export function applyAchievements(save: SaveData, ids: string[]): SaveData {
  const s = cloneSave(save);
  for (const id of ids) {
    const a = BY_ID.get(id);
    if (!a || s.achievements.includes(id)) continue;
    s.achievements.push(id);
    s.shells += a.shells;
  }
  return s;
}
