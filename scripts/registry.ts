// Shared data registry for headless tools (sim scripts, audits, balance, determinism).
import type { DataRegistry } from '../src/sim/world';
import { DEFENDERS } from '../src/data/defenders/index';
import { HEROES } from '../src/data/heroes';
import { MAPS } from '../src/data/maps/index';

export const DATA: DataRegistry = {
  defenders: Object.fromEntries(DEFENDERS.map((d) => [d.id, d])),
  heroes: Object.fromEntries(HEROES.map((h) => [h.id, h])),
  maps: Object.fromEntries(MAPS.map((m) => [m.id, m])),
};

export const MAP_IDS: string[] = MAPS.map((m) => m.id);
export const DEFENDER_IDS: string[] = DEFENDERS.map((d) => d.id);
export const HERO_IDS: string[] = HEROES.map((h) => h.id);
