import { describe, it, expect } from 'vitest';
import { checkDeterminism, replayLog } from '../scripts/determinism';
import { runGame } from '../scripts/headless-sim';

describe('determinism', () => {
  it('same game twice + InputLog replay give identical summaries (30 rounds, balanced, picnic-park, brutal)', () => {
    const r = checkDeterminism({ map: 'picnic-park', difficulty: 'brutal', strategy: 'balanced', seed: 1, rounds: 30 });
    expect(r.diffs).toEqual([]);
    expect(r.runA.summary.tick).toBeGreaterThan(0);
    expect(r.runA.log!.commands.length).toBeGreaterThan(10);
    expect(r.replay.hash).toBe(r.runA.summary.hash);
  }, 120_000);

  it('a different seed or a dropped command changes the outcome hash', () => {
    const a = runGame({ map: 'picnic-park', difficulty: 'steady', mode: 'standard', strategy: 'militaryLine', seed: 1, rounds: 12, keepLog: true });
    const log = a.log!;
    const firstPlace = log.commands.findIndex((c) => c.cmd.t === 'place');
    const tampered = { ...log, commands: log.commands.filter((_, i) => i !== firstPlace) };
    expect(replayLog(tampered).hash()).not.toBe(a.summary.hash);
  }, 120_000);
});
