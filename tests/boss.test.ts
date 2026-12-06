// Boss Event: Puffington, the Patchwork King.
import { describe, it, expect } from 'vitest';
import { bossHp, bossTierFor, bossEscort, BOSS_EVERY } from '../src/sim/world';
import { BALLOONS } from '../src/sim/balloons';
import { testWorld } from './fixtures';

function bossWorld(mode: 'bossEvent' | 'sandbox' = 'bossEvent') {
  const w = testWorld({ mode });
  const b = w.spawnBalloon('boss', {}, 0, 50, -1, 'boss', 20);
  return { w, b };
}

describe('boss event', () => {
  it('tiers and HP scale with the round and difficulty', () => {
    expect(bossTierFor(20)).toBe(1); expect(bossTierFor(40)).toBe(2); expect(bossTierFor(100)).toBe(5); expect(bossTierFor(120)).toBe(6);
    for (let t = 1; t < 8; t++) expect(bossHp(t + 1, 'steady')).toBeGreaterThan(bossHp(t, 'steady'));
    expect(bossHp(2, 'breeze')).toBeLessThan(bossHp(2, 'steady'));
    expect(BOSS_EVERY).toBe(20);
    expect(BALLOONS.boss.immuneStatus).toBe(true);
  });

  it('spawns with tier HP, cannot be stunned, and is not knocked back', () => {
    const { w, b } = bossWorld();
    expect(b.bossTier).toBe(1);
    expect(b.hp).toBe(bossHp(1, 'steady'));
    expect(b.maxHp).toBe(b.hp);
    w.issue({ t: 'start' });
    for (let i = 0; i < 30; i++) w.step();
    expect(Number.isFinite(b.dist)).toBe(true);
    expect(b.dist).toBeGreaterThan(50);
  });

  it('crossing each 25% gate raises a shield and calls escorts from the entrance; damage never skips a gate', () => {
    const { w, b } = bossWorld();
    const max = b.maxHp;
    w.damage(b, max, 'normal', null, -1, true); // a huge hit stops at the 75% gate
    expect(b.alive).toBe(true);
    expect(b.hp).toBe(Math.ceil(max * 0.75));
    expect(b.bossPhase).toBe(1);
    expect(b.shieldTicks).toBeGreaterThan(0);
    // shielded: damage is divided
    const before = b.hp;
    w.damage(b, 50, 'normal', null, -1, true);
    expect(before - b.hp).toBe(10);
    // escorts arrive over the next ticks at the start of the track
    const escorts = bossEscort(1, 1).reduce((a, g) => a + g.count, 0);
    w.step(); w.step();
    const first = w.balloons.filter((x) => x.alive && x !== b);
    expect(first.length).toBe(1);
    expect(first[0].dist).toBeLessThan(10); // entered at the start of the track
    for (let i = 0; i < 25 * escorts; i++) w.step();
    expect(w.balloons.filter((x) => x.alive && x !== b).length).toBe(escorts);
  });

  it('popping the boss pays a bounty and counts the win; three phases first', () => {
    const { w, b } = bossWorld();
    const cash0 = w.cash;
    for (let k = 0; k < 20 && b.alive; k++) { b.shieldTicks = 0; w.damage(b, b.maxHp, 'normal', null, -1, true); }
    expect(b.alive).toBe(false);
    expect(b.bossPhase).toBe(3);
    expect(w.stats.bossesDefeated).toBe(1);
    expect(w.cash).toBeGreaterThan(cash0 + 300);
  });

  it('a boss reaching the exit ends the game (not in sandbox)', () => {
    const { w, b } = bossWorld();
    b.dist = w.tracks[0].length - 0.05;
    w.issue({ t: 'start' });
    for (let i = 0; i < 5; i++) w.step();
    expect(w.lives).toBe(0);
    expect(w.state).toBe('defeat');
    const s = bossWorld('sandbox');
    s.b.dist = s.w.tracks[0].length - 0.05;
    for (let i = 0; i < 5; i++) s.w.step();
    expect(s.w.state).not.toBe('defeat');
  });

  it('standard mode never spawns a boss', () => {
    const w = testWorld();
    w.issue({ t: 'auto', on: true } as never);
    let seen = false;
    for (let i = 0; i < 20000 && w.state === 'playing'; i++) { if (i % 600 === 0) w.issue({ t: 'start' }); w.step(); if (w.balloons.some((x) => x.bossTier)) seen = true; }
    expect(seen).toBe(false);
  });
});
