// Versioned, crash-tolerant save data stored in localStorage.
import type { InputLog } from '../sim/types';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'popfront.save';
export const SAVE_TMP_KEY = 'popfront.save.tmp';
export const SAVE_CORRUPT_KEY = 'popfront.save.corrupt';

export type PowerId = 'cashDrop' | 'rapidFire' | 'roadSpikes' | 'instantDefender';
export const POWER_IDS: PowerId[] = ['cashDrop', 'rapidFire', 'roadSpikes', 'instantDefender'];

export interface Settings {
  master: number; sfx: number; music: number;
  quality: 'low' | 'medium' | 'high';
  colorblind: boolean; autoStart: boolean; showFps: boolean; fastForwardDefault: boolean;
}

export interface Stats {
  totalPops: number; gamesPlayed: number; gamesWon: number; highestRound: number; blimpsPopped: number;
  defendersPlaced: number; upgradesBought: number; tier5Bought: number; cashEarned: number; abilitiesUsed: number;
  livesLost: number; playTimeSec: number; continuesUsed: number; bossesDefeated: number;
}

export interface MidGame { log: InputLog; savedAt: number; mapId: string; round: number }

export interface SaveData {
  version: number;
  shells: number;
  xp: Record<string, number>;
  heroesOwned: string[];
  skinsOwned: string[];
  selectedHero: string | null;
  heroSkin: Record<string, string>;
  powers: Record<PowerId, number>;
  skills: string[];
  /** mapId -> list of `${difficulty}:${mode}` */
  medals: Record<string, string[]>;
  /** mapId -> `${difficulty}:${mode}` -> best round */
  bestRound: Record<string, Record<string, number>>;
  achievements: string[];
  stats: Stats;
  settings: Settings;
  midGame: MidGame | null;
}

export const STAT_KEYS: (keyof Stats)[] = [
  'totalPops', 'gamesPlayed', 'gamesWon', 'highestRound', 'blimpsPopped', 'defendersPlaced', 'upgradesBought',
  'tier5Bought', 'cashEarned', 'abilitiesUsed', 'livesLost', 'playTimeSec', 'continuesUsed', 'bossesDefeated',
];

export function defaultSettings(): Settings {
  return { master: 0.8, sfx: 0.8, music: 0.6, quality: 'high', colorblind: false, autoStart: false, showFps: false, fastForwardDefault: false };
}

export function defaultStats(): Stats {
  const s = {} as Stats;
  for (const k of STAT_KEYS) s[k] = 0;
  return s;
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    shells: 0,
    xp: {},
    heroesOwned: [],
    skinsOwned: [],
    selectedHero: null,
    heroSkin: {},
    powers: { cashDrop: 0, rapidFire: 0, roadSpikes: 0, instantDefender: 0 },
    skills: [],
    medals: {},
    bestRound: {},
    achievements: [],
    stats: defaultStats(),
    settings: defaultSettings(),
    midGame: null,
  };
}

/** Deep copy (save data is plain JSON). */
export function cloneSave(s: SaveData): SaveData {
  return JSON.parse(JSON.stringify(s)) as SaveData;
}

// ---------------------------------------------------------------------------
// Tolerant field readers
// ---------------------------------------------------------------------------
function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function num(v: unknown, def: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof v === 'string' && v.trim() !== '') v = Number(v);
  if (typeof v !== 'number' || !Number.isFinite(v)) return def;
  return Math.min(max, Math.max(min, v));
}
function int(v: unknown, def: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return Math.floor(num(v, def, min, max));
}
function bool(v: unknown, def: boolean): boolean {
  return typeof v === 'boolean' ? v : def;
}
function strArr(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) if (typeof x === 'string' && !out.includes(x)) out.push(x);
  return out;
}
function numRec(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    const n = num(x, NaN);
    if (Number.isFinite(n)) out[k] = Math.floor(n);
  }
  return out;
}
function strRec(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) if (typeof x === 'string') out[k] = x;
  return out;
}

function migrateSettings(v: unknown): Settings {
  const d = defaultSettings();
  if (!isObj(v)) return d;
  const q = v.quality;
  return {
    master: num(v.master, d.master, 0, 1),
    sfx: num(v.sfx, d.sfx, 0, 1),
    music: num(v.music, d.music, 0, 1),
    quality: q === 'low' || q === 'medium' || q === 'high' ? q : d.quality,
    colorblind: bool(v.colorblind, d.colorblind),
    autoStart: bool(v.autoStart, d.autoStart),
    showFps: bool(v.showFps, d.showFps),
    fastForwardDefault: bool(v.fastForwardDefault, d.fastForwardDefault),
  };
}

function migrateStats(v: unknown): Stats {
  const s = defaultStats();
  if (!isObj(v)) return s;
  for (const k of STAT_KEYS) s[k] = Math.floor(num(v[k], 0));
  return s;
}

function migrateMidGame(v: unknown): MidGame | null {
  if (!isObj(v)) return null;
  const log = v.log;
  if (!isObj(log) || !isObj(log.config) || !Array.isArray(log.commands)) return null;
  const cfg = log.config;
  if (typeof cfg.mapId !== 'string' || typeof cfg.difficulty !== 'string' || typeof cfg.mode !== 'string') return null;
  const commands = log.commands.filter((c) => isObj(c) && typeof c.tick === 'number' && isObj(c.cmd));
  return {
    log: { config: cfg as unknown as InputLog['config'], commands: commands as unknown as InputLog['commands'], endTick: int(log.endTick, 0) },
    savedAt: num(v.savedAt, 0),
    mapId: typeof v.mapId === 'string' ? v.mapId : cfg.mapId,
    round: int(v.round, 0),
  };
}

/** Converts anything (old versions, partial objects, garbage) into a valid SaveData. Never throws. */
export function migrate(raw: unknown): SaveData {
  const s = defaultSave();
  try {
    if (!isObj(raw)) return s;
    // Future version-specific transforms go here (switch on raw.version).
    s.shells = int(raw.shells, 0);
    s.xp = numRec(raw.xp);
    for (const k of Object.keys(s.xp)) if (s.xp[k] < 0) s.xp[k] = 0;
    s.heroesOwned = strArr(raw.heroesOwned);
    s.skinsOwned = strArr(raw.skinsOwned);
    s.selectedHero = typeof raw.selectedHero === 'string' ? raw.selectedHero : null;
    s.heroSkin = strRec(raw.heroSkin);
    if (isObj(raw.powers)) for (const p of POWER_IDS) s.powers[p] = int(raw.powers[p], 0, 0, 999);
    s.skills = strArr(raw.skills);
    if (isObj(raw.medals)) for (const [k, v] of Object.entries(raw.medals)) {
      const arr = strArr(v);
      if (arr.length) s.medals[k] = arr;
    }
    if (isObj(raw.bestRound)) for (const [k, v] of Object.entries(raw.bestRound)) {
      const rec = numRec(v);
      if (Object.keys(rec).length) s.bestRound[k] = rec;
    }
    s.achievements = strArr(raw.achievements);
    s.stats = migrateStats(raw.stats);
    s.settings = migrateSettings(raw.settings);
    s.midGame = migrateMidGame(raw.midGame);
  } catch {
    return defaultSave();
  }
  s.version = SAVE_VERSION;
  return s;
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' && localStorage ? localStorage : null;
  } catch {
    return null;
  }
}

function tryParse(text: string | null): { ok: true; value: unknown } | { ok: false } {
  if (text == null) return { ok: false };
  try {
    const value = JSON.parse(text) as unknown;
    return isObj(value) ? { ok: true, value } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Loads the save. Corrupted JSON is backed up under 'popfront.save.corrupt' and defaults are returned. */
export function loadSave(storage: Storage | null = defaultStorage()): SaveData {
  if (!storage) return defaultSave();
  let main: string | null = null;
  let tmp: string | null = null;
  try {
    main = storage.getItem(SAVE_KEY);
    tmp = storage.getItem(SAVE_TMP_KEY);
  } catch {
    return defaultSave();
  }
  const pm = tryParse(main);
  if (pm.ok) return migrate(pm.value);
  if (main != null) {
    try { storage.setItem(SAVE_CORRUPT_KEY, main); } catch { /* ignore */ }
  }
  // A crash between writing the temp copy and the main key leaves a valid temp copy.
  const pt = tryParse(tmp);
  if (pt.ok) return migrate(pt.value);
  return defaultSave();
}

/** Writes the save atomically-ish (temp key first). Returns false on failure (quota etc.); never throws. */
export function writeSave(s: SaveData, storage: Storage | null = defaultStorage()): boolean {
  if (!storage) return false;
  let text: string;
  try {
    text = JSON.stringify({ ...s, version: SAVE_VERSION });
  } catch {
    return false;
  }
  try {
    storage.setItem(SAVE_TMP_KEY, text);
    storage.setItem(SAVE_KEY, text);
  } catch {
    // Quota: two copies of a large save do not fit. Free the temp slot and write the main key directly
    // (non-atomic, but far better than silently keeping stale data).
    try { storage.removeItem(SAVE_TMP_KEY); } catch { /* ignore */ }
    try { storage.setItem(SAVE_KEY, text); return true; } catch { return false; }
  }
  try { storage.removeItem(SAVE_TMP_KEY); } catch { /* ignore */ }
  return true;
}

/** Triggers a browser download of the save as popfront-save.json. */
export function exportSaveFile(s: SaveData): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([JSON.stringify({ ...s, version: SAVE_VERSION }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'popfront-save.json';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Parses, validates and migrates an imported save file. Returns null if it isn't a Popfront save. */
export function importSaveText(text: string): SaveData | null {
  const p = tryParse(typeof text === 'string' ? text.replace(/^﻿/, '') : null);
  if (!p.ok) return null;
  const v = p.value as Record<string, unknown>;
  const known = ['version', 'shells', 'xp', 'stats', 'settings', 'skills', 'medals'];
  if (!known.some((k) => k in v)) return null;
  if ('version' in v && typeof v.version !== 'number') return null;
  return migrate(v);
}
