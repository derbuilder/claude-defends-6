import { describe, it, expect } from 'vitest';
import { testWorld } from './fixtures';

describe('sandbox spawn command', () => {
  it('spawns the requested count, spaced out, with modifiers; ignored outside sandbox', () => {
    const w = testWorld({ mode: 'sandbox' });
    w.issue({ t: 'spawn', type: 'ceramic', mods: { camo: true, fortified: true }, count: 5 });
    for (let i = 0; i < 70; i++) w.step();
    const bs = w.balloons.filter((b) => b.alive);
    expect(bs.length).toBe(5);
    expect(bs.every((b) => b.camo && b.fortified && b.type === 'ceramic')).toBe(true);
    const ds = bs.map((b) => b.dist).sort((a, b) => a - b);
    expect(ds[ds.length - 1] - ds[0]).toBeGreaterThan(10);
    const s = testWorld();
    s.issue({ t: 'spawn', type: 'red', mods: {}, count: 3 });
    for (let i = 0; i < 40; i++) s.step();
    expect(s.balloons.length).toBe(0);
  });
});
