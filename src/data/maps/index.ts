import type { MapDef } from '../../sim/types';
import { picnicPark } from './picnicPark';
import { gullHarbour } from './gullHarbour';
import { dustbowlCanyon } from './dustbowlCanyon';
import { frostvale } from './frostvale';
import { cinderworks } from './cinderworks';
import { skyreach } from './skyreach';

/** All maps, ordered by difficulty. */
export const MAPS: MapDef[] = [picnicPark, gullHarbour, dustbowlCanyon, frostvale, cinderworks, skyreach];

export function getMap(id: string): MapDef {
  const m = MAPS.find((mm) => mm.id === id);
  if (!m) throw new Error(`Unknown map id: ${id}`);
  return m;
}
