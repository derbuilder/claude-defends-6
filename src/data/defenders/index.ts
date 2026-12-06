// Defender registry (owner: lead).
import type { DefenderDef } from '../../sim/types';
import { PRIMARY } from './primary';
import { MILITARY } from './military';
import { MAGIC } from './magic';
import { SUPPORT } from './support';
import { EXTRA } from './extra';

export const DEFENDERS: DefenderDef[] = [...PRIMARY, ...MILITARY, ...MAGIC, ...SUPPORT, ...EXTRA];
export const DEFENDER_MAP: Record<string, DefenderDef> = Object.fromEntries(DEFENDERS.map((d) => [d.id, d]));
