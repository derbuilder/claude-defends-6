// Bespoke hero models (owner: heroes agent). buildHeroModel() dispatches here first; heroes without an entry fall
// back to the generic caped-otter hero. Must NOT import from ./defenders (it imports this file) — use ./core, ./otter,
// ./accessories. A builder returns { geometry (non-indexed, attributes position/normal/color), height, muzzle }.
import type { BuiltModel } from './defenders';

export type HeroModelBuilder = (radius: number, palette: [number, number, number], level: number) => BuiltModel;
export const HERO_MODELS: Record<string, HeroModelBuilder> = {};
