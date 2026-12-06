import { describe, it, expect } from 'vitest';
import { BALLOONS, BALLOON_TYPES, rbeOf, isImmune, layerHp } from '../src/sim/balloons';
import { DAMAGE_TYPES, type BalloonType, type DamageType } from '../src/sim/types';
import { validTiers, upgradeBlock, type Tiers } from '../src/sim/defenders';
import { roundPrice } from '../src/sim/economy';
import { testWorld } from './fixtures';

const SPEC_RBE: Partial<Record<BalloonType, number>> = { red: 1, blue: 2, green: 3, yellow: 4, pink: 5, black: 11, white: 11, purple: 11, lead: 23, zebra: 23, rainbow: 47, ceramic: 104 };
const SPEC_CHILDREN: Record<BalloonType, string> = {
  red: '', blue: 'red', green: 'blue', yellow: 'green', pink: 'yellow', black: 'pink,pink', white: 'pink,pink', purple: 'pink,pink',
  lead: 'black,black', zebra: 'black,white', rainbow: 'zebra,zebra', ceramic: 'rainbow,rainbow',
  hauler: 'ceramic,ceramic,ceramic,ceramic', bruiser: 'hauler,hauler,hauler,hauler', colossus: 'bruiser,bruiser,bruiser,bruiser',
  phantom: 'ceramic,ceramic,ceramic,ceramic,ceramic,ceramic', leviathan: 'colossus,colossus,phantom,phantom,phantom', boss: '',
};
const SPEC_IMMUNE: Record<BalloonType, DamageType[]> = {
  red: [], blue: [], green: [], yellow: [], pink: [], black: ['explosive'], white: ['cold'], purple: ['fire', 'energy', 'plasma'],
  lead: ['sharp'], zebra: ['explosive', 'cold'], rainbow: [], ceramic: [], hauler: [], bruiser: [], colossus: [], phantom: ['sharp', 'explosive'], leviathan: [], boss: [],
};

describe('balloons', () => {
  it('RBE values match the design', () => {
    for (const [t, v] of Object.entries(SPEC_RBE)) expect(rbeOf(t as BalloonType), t).toBe(v);
    for (const t of BALLOON_TYPES) expect(BALLOONS[t].rbe, t).toBe(rbeOf(t));
  });
  it('speeds follow the spec for the basic tiers', () => {
    expect(BALLOONS.red.speed).toBe(1.0); expect(BALLOONS.blue.speed).toBe(1.4); expect(BALLOONS.green.speed).toBe(1.8);
    expect(BALLOONS.yellow.speed).toBe(3.2); expect(BALLOONS.pink.speed).toBe(3.5);
  });
  it('every balloon spawns the right children at the same track position', () => {
    for (const t of BALLOON_TYPES) {
      if (t === 'boss') continue; // the boss has phases instead of children (tests/boss.test.ts)
      const w = testWorld({ mode: 'sandbox' });
      const b = w.spawnBalloon(t, {}, 0, 0, -1, t);
      b.dist = 400; b.x = 400 - 60; // dist only matters for position
      w.damage(b, b.hp, 'normal', null, -1, true);
      const kids = w.balloons.filter((x) => x.alive).map((x) => x.type).sort().join(',');
      expect(kids, t).toBe(SPEC_CHILDREN[t].split(',').filter(Boolean).sort().join(','));
      for (const k of w.balloons.filter((x) => x.alive)) {
        expect(Math.abs(k.dist - b.dist), 'children spawn near parent').toBeLessThanOrEqual(60);
        expect(k.track).toBe(b.track);
      }
    }
  });
  it('damage beyond one layer carries over to the children', () => {
    const w = testWorld({ mode: 'sandbox' });
    const b = w.spawnBalloon('black', {}, 0, 0, -1, 'black'); // black(1) -> 2 pink
    w.damage(b, 3, 'normal', null, -1, true); // 1 pops black, 2 overflow into each pink -> green
    expect(w.balloons.filter((x) => x.alive).map((x) => x.type)).toEqual(['green', 'green']);
  });
  it('immunities block exactly the specified damage types', () => {
    for (const t of BALLOON_TYPES) for (const dt of DAMAGE_TYPES) {
      const expected = SPEC_IMMUNE[t].includes(dt);
      expect(isImmune(t, dt), `${t} vs ${dt}`).toBe(expected);
      const w = testWorld({ mode: 'sandbox' });
      const b = w.spawnBalloon(t, {}, 0, 0, -1, t);
      const hp0 = b.hp;
      w.damage(b, 1, dt, null, -1, true);
      const changed = !b.alive || b.hp !== hp0;
      expect(changed, `${t} damaged by ${dt}`).toBe(!expected);
    }
  });
  it('camo balloons are only hit by detecting defenders', () => {
    const w = testWorld({ mode: 'sandbox' });
    const b = w.spawnBalloon('red', { camo: true }, 0, 0, -1, 'red');
    w.damage(b, 1, 'normal', null, -1, false);
    expect(b.alive).toBe(true);
    w.damage(b, 1, 'normal', null, -1, true);
    expect(b.alive).toBe(false);
    // targeting
    const w2 = testWorld({ mode: 'sandbox' });
    const c = w2.spawnBalloon('red', { camo: true }, 0, 400, -1, 'red');
    c.dist = 400; c.x = 340; c.y = 360;
    w2.step();
    expect(w2.findTarget(340, 300, 150, false, 'first', false)).toBeNull();
    expect(w2.findTarget(340, 300, 150, true, 'first', false)).not.toBeNull();
  });
  it('children inherit camo / regrow / fortified', () => {
    const w = testWorld({ mode: 'sandbox' });
    const b = w.spawnBalloon('ceramic', { camo: true, regrow: true, fortified: true }, 0, 0, -1, 'ceramic');
    w.damage(b, b.hp, 'normal', null, -1, true);
    for (const k of w.balloons.filter((x) => x.alive)) { expect(k.camo).toBe(true); expect(k.regrow).toBe(true); expect(k.fortified).toBe(true); expect(k.type).toBe('rainbow'); }
  });
  it('regrow regains layers but stops at the original tier', () => {
    const w = testWorld({ mode: 'sandbox' });
    const b = w.spawnBalloon('yellow', { regrow: true }, 0, 0, -1, 'yellow');
    w.damage(b, 3, 'normal', null, -1, true); // yellow -> red
    const r = w.balloons.find((x) => x.alive)!;
    expect(r.type).toBe('red');
    let maxRank = 0;
    for (let i = 0; i < 3000; i++) { r.stunTicks = 10; w.step(); maxRank = Math.max(maxRank, BALLOONS[r.type] ? ['red', 'blue', 'green', 'yellow', 'pink'].indexOf(r.type) : 0); }
    expect(r.type).toBe('yellow');
    expect(maxRank).toBe(3);
    // non-regrow never regrows
    const w2 = testWorld({ mode: 'sandbox' });
    const c = w2.spawnBalloon('yellow', {}, 0, 0, -1, 'yellow');
    w2.damage(c, 3, 'normal', null, -1, true);
    const c2 = w2.balloons.find((x) => x.alive)!;
    for (let i = 0; i < 1000; i++) { c2.stunTicks = 10; w2.step(); }
    expect(c2.type).toBe('red');
    // regrow from a zebra child (white branch) climbs back to zebra, never rainbow
    const w3 = testWorld({ mode: 'sandbox' });
    const z = w3.spawnBalloon('zebra', { regrow: true }, 0, 0, -1, 'zebra');
    w3.damage(z, 1, 'normal', null, -1, true);
    const white = w3.balloons.find((x) => x.alive && x.type === 'white')!;
    for (let i = 0; i < 2000; i++) { for (const q of w3.balloons) q.stunTicks = 10; w3.step(); }
    expect(white.type).toBe('zebra');
  });
  it('fortified doubles HP of Lead, Ceramic and blimps only', () => {
    for (const t of BALLOON_TYPES) {
      const d = BALLOONS[t];
      const doubled = ['lead', 'ceramic', 'hauler', 'bruiser', 'colossus', 'phantom', 'leviathan'].includes(t);
      expect(layerHp(t, true), t).toBe(doubled ? d.hp * 2 : d.hp);
      expect(d.fortifiable, t).toBe(doubled);
    }
    expect(layerHp('lead', true)).toBe(2); expect(layerHp('ceramic', true)).toBe(20); expect(layerHp('hauler', true)).toBe(400);
  });
  it('leaking costs lives equal to the remaining RBE', () => {
    const w = testWorld();
    w.spawnBalloon('pink', {}, 0, 0, -1, 'pink');
    const l0 = w.lives;
    for (let i = 0; i < 2000 && w.balloons.length; i++) w.step();
    expect(l0 - w.lives).toBe(5);
  });
});

describe('defenders', () => {
  it('crosspath rules can never be broken (exhaustive)', () => {
    let okCount = 0;
    const seen = new Set<string>();
    const walk = (t: Tiers) => {
      const key = t.join('');
      if (seen.has(key)) return; seen.add(key);
      expect(validTiers(t), key).toBe(true);
      for (let p = 0; p < 3; p++) {
        if (upgradeBlock(t, p, 5, false) === 'ok') {
          okCount++;
          const n: Tiers = [t[0], t[1], t[2]]; n[p]++;
          walk(n);
        }
      }
    };
    walk([0, 0, 0]);
    // all valid combos reachable: enumerate expected count
    let valid = 0;
    for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) for (let c = 0; c <= 5; c++) if (validTiers([a, b, c])) valid++;
    expect(seen.size).toBe(valid);
    expect(validTiers([5, 2, 0])).toBe(true); expect(validTiers([2, 0, 5])).toBe(true);
    expect(validTiers([5, 3, 0])).toBe(false); expect(validTiers([1, 1, 1])).toBe(false); expect(validTiers([3, 3, 0])).toBe(false);
    expect(okCount).toBeGreaterThan(0);
  });
  it('crosspath + tier-5 uniqueness enforced through commands', () => {
    const w = testWorld({ mode: 'sandbox' });
    w.issue({ t: 'place', def: 'testDart', x: 300, y: 300 });
    w.issue({ t: 'place', def: 'testDart', x: 500, y: 300 });
    w.step();
    const [a, b] = w.defenders;
    for (const id of [a.id, b.id]) for (let i = 0; i < 7; i++) { w.issue({ t: 'upgrade', id, path: 0 }); w.issue({ t: 'upgrade', id, path: 1 }); w.issue({ t: 'upgrade', id, path: 2 }); }
    w.step();
    for (const d of w.defenders) expect(validTiers(d.tiers)).toBe(true);
    expect(a.tiers[0]).toBe(5);
    expect(b.tiers[0]).toBeLessThan(5); // only one tier-5 per path
  });
  it('selling returns 70% of everything spent', () => {
    const w = testWorld();
    const c0 = w.cash;
    w.issue({ t: 'place', def: 'testDart', x: 300, y: 300 });
    w.step();
    const d = w.defenders[0];
    w.issue({ t: 'upgrade', id: d.id, path: 0 });
    w.issue({ t: 'upgrade', id: d.id, path: 2 });
    w.step();
    const spent = c0 - w.cash;
    expect(spent).toBe(200 + 100 + 100);
    expect(d.spent).toBe(spent);
    w.issue({ t: 'sell', id: d.id });
    w.step();
    expect(w.cash).toBe(c0 - spent + Math.floor(spent * 0.7));
  });
  it('sandbox sell ratio is configurable', () => {
    const w = testWorld({ mode: 'sandbox', sellRatio: 1 });
    expect(w.sellRatio).toBe(1);
  });
  it('difficulty prices round to the nearest 5', () => {
    expect(roundPrice(200 * 0.85)).toBe(170);
    expect(roundPrice(200 * 1.08)).toBe(215);
    expect(roundPrice(325 * 1.2)).toBe(390);
    const w = testWorld({ difficulty: 'brutal' });
    expect(w.defPrice('testDart') % 5).toBe(0);
  });
  it('placement rejects track, overlap, outside map, wrong terrain and obstacles', () => {
    const w = testWorld();
    expect(w.placementError('land', 12, 300, 360)).toMatch(/track/);
    expect(w.placementError('land', 12, 5, 100)).toMatch(/Outside/);
    expect(w.placementError('land', 12, 600, 200)).toMatch(/Obstacle/);
    expect(w.placementError('land', 12, 250, 630)).toMatch(/land/);
    expect(w.placementError('water', 12, 250, 630)).toBeNull();
    expect(w.placementError('water', 12, 300, 200)).toMatch(/water/);
    expect(w.placementError('land', 12, 300, 200)).toBeNull();
    w.issue({ t: 'place', def: 'testDart', x: 300, y: 200 }); w.step();
    expect(w.placementError('land', 12, 310, 205)).toMatch(/Overlaps/);
  });
  it('sharp darts cannot pop lead; normal damage can', () => {
    const w = testWorld({ mode: 'sandbox' });
    const lead = w.spawnBalloon('lead', {}, 0, 0, -1, 'lead');
    w.damage(lead, 5, 'sharp', null, -1, true);
    expect(lead.alive).toBe(true);
    w.damage(lead, 1, 'normal', null, -1, true);
    expect(lead.alive).toBe(false);
  });
});

describe('determinism', () => {
  it('same seed + same inputs = identical state', () => {
    const run = () => {
      const w = testWorld({ seed: 99 });
      w.issue({ t: 'place', def: 'testDart', x: 300, y: 300 });
      w.issue({ t: 'place', def: 'testDart', x: 700, y: 420 });
      for (let r = 0; r < 12; r++) {
        w.issue({ t: 'start' });
        for (let i = 0; i < 3000 && (w.roundActive || i === 0); i++) w.step();
      }
      return w.summary();
    };
    expect(run()).toEqual(run());
  });
});
