// Extra defenders (Pearl Diver, Tide Caller): data validity, water placement, income, attacks, crosspaths.
import { describe, it, expect } from 'vitest';
import { World } from '../src/sim/world';
import { EXTRA } from '../src/data/defenders/extra';
import { DEFENDERS } from '../src/data/defenders';
import { validTiers, resolveStats, defenderEffects, emptyBuff, type Tiers } from '../src/sim/defenders';
import { ICON_IDS, ACCESSORY_IDS, PROJECTILE_VISUALS } from '../src/data/ids';
import { EXTRA_PARTS } from '../src/data/defenders/extra';
import { MAP_W, MAP_H, type DefenderDef } from '../src/sim/types';
import { DATA } from '../scripts/registry';

const MAP = 'gull-harbour';
const byId = (id: string) => EXTRA.find((d) => d.id === id)!;

function world(mode: 'sandbox' | 'standard' = 'sandbox', seed = 5): World {
  const w = new World({ mapId: MAP, difficulty: 'steady', mode, seed }, DATA);
  w.emitEvents = false;
  return w;
}

/** First grid spot accepted for the footprint, preferring spots close to the track. */
function spot(w: World, def: DefenderDef, maxTrack = 9999, minTrack = 0): { x: number; y: number } {
  let best: { x: number; y: number; d: number } | null = null;
  for (let y = 20; y < MAP_H - 20; y += 8) for (let x = 20; x < MAP_W - 20; x += 8) {
    if (w.placementError(def.footprint, def.radius, x, y)) continue;
    let d = Infinity; for (const t of w.tracks) d = Math.min(d, t.distanceTo(x, y));
    if (d > maxTrack || d < minTrack) continue;
    if (!best || d < best.d) best = { x, y, d };
  }
  if (!best) throw new Error('no spot for ' + def.id);
  return best;
}

function playRound(w: World) {
  w.issue({ t: 'start' });
  w.step();
  for (let i = 0; i < 60 * 60 * 5 && w.roundActive; i++) {
    for (const c of w.crates) w.issue({ t: 'collect', crate: c.id });
    w.step();
  }
  for (const c of w.crates) w.issue({ t: 'collect', crate: c.id });
  w.step();
}

const ALL_TIERS: Tiers[] = [];
for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) for (let c = 0; c <= 5; c++) if (validTiers([a, b, c])) ALL_TIERS.push([a, b, c]);

describe('extra defenders: data', () => {
  it('registers both water defenders with unique ids and hotkeys', () => {
    expect(EXTRA.map((d) => d.id)).toEqual(['pearlDiver', 'tideCaller']);
    for (const d of EXTRA) {
      expect(d.footprint).toBe('water');
      expect(DEFENDERS.filter((o) => o.id === d.id)).toHaveLength(1);
      expect(DEFENDERS.filter((o) => o.hotkey === d.hotkey), d.hotkey).toHaveLength(1);
    }
    expect(byId('pearlDiver').hotkey).toBe('l');
    expect(byId('tideCaller').hotkey).toBe('o');
    expect(byId('pearlDiver').category).toBe('support');
    expect(byId('tideCaller').category).toBe('magic');
  });

  it('has 3 paths x 5 tiers with increasing prices, icons, parts and visuals that exist', () => {
    const parts = new Set<string>([...ACCESSORY_IDS, ...EXTRA_PARTS]);
    for (const d of EXTRA) {
      expect(d.paths).toHaveLength(3);
      const names = new Set<string>();
      for (const path of d.paths) {
        expect(path).toHaveLength(5);
        for (let t = 0; t < 5; t++) {
          const u = path[t];
          if (t > 0) expect(u.cost, `${d.id} ${u.name}`).toBeGreaterThan(path[t - 1].cost);
          expect(u.name.length).toBeGreaterThan(2);
          expect(u.desc.length).toBeGreaterThan(5);
          expect(ICON_IDS as readonly string[]).toContain(u.icon);
          expect(parts.has(u.visual.part), u.visual.part).toBe(true);
          names.add(u.name);
          for (const e of u.effects) {
            if (e.addAttack) expect(PROJECTILE_VISUALS as readonly string[]).toContain(e.addAttack.visual);
            if (e.ability) expect(ICON_IDS as readonly string[]).toContain(e.ability.icon);
          }
        }
      }
      expect(names.size, 'unique upgrade names').toBe(15);
      for (const a of d.attacks) expect(PROJECTILE_VISUALS as readonly string[]).toContain(a.visual);
    }
  });

  it('every valid crosspath resolves to finite stats', () => {
    for (const d of EXTRA) {
      for (const t of ALL_TIERS) {
        const hist: [number, number][] = [];
        for (let p = 0; p < 3; p++) for (let k = 1; k <= t[p]; k++) hist.push([p, k]);
        const st = resolveStats(d, defenderEffects(d, hist), emptyBuff());
        for (const a of st.attacks) {
          for (const k of ['damage', 'pierce', 'rate', 'range'] as const) expect(Number.isFinite(a[k]), `${d.id} ${t.join('-')} ${a.id}.${k}`).toBe(true);
          expect(a.rate).toBeGreaterThanOrEqual(1);
        }
        expect(Number.isFinite(st.income)).toBe(true);
      }
    }
    // spot checks
    const pd = byId('pearlDiver');
    const s520 = resolveStats(pd, defenderEffects(pd, [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 1], [1, 2]]), emptyBuff());
    expect(s520.income).toBe(65 + 25 + 35 + 230 + 650 + 1800 + 25 + 35);
    expect(s520.extra['autoCollect']).toBe(1);
    const s050 = resolveStats(pd, defenderEffects(pd, [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5]]), emptyBuff());
    expect(s050.extra['bank']).toBe(1);
    expect(s050.extra['bankCap']).toBe(40000);
    expect(s050.extra['bankInterestPct']).toBe(24);
    const tc = byId('tideCaller');
    const t205 = resolveStats(tc, defenderEffects(tc, [[2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [0, 1], [0, 2]]), emptyBuff());
    expect(t205.camo).toBe(true);
    expect(t205.attacks.find((a) => a.id === 'wave')!.dmgType).toBe('normal');
    expect(t205.attacks.find((a) => a.id === 'bolt')).toBeTruthy();
  });
});

describe('extra defenders: placement on gull-harbour', () => {
  it('water is accepted, land is refused', () => {
    const w = world();
    for (const d of EXTRA) {
      const s = spot(w, d);
      expect(w.placementError(d.footprint, d.radius, s.x, s.y)).toBeNull();
      // a spot that a land defender accepts must be refused
      const land = spot(w, DATA.defenders['pinFlinger'], 9999, 90);
      expect(w.placementError(d.footprint, d.radius, land.x, land.y)).toBe('Needs water');
      w.issue({ t: 'place', def: d.id, x: land.x, y: land.y });
      w.step();
      expect(w.defenders.some((x) => x.defId === d.id)).toBe(false);
      w.issue({ t: 'place', def: d.id, x: s.x, y: s.y });
      w.step();
      expect(w.defenders.some((x) => x.defId === d.id)).toBe(true);
    }
  });
});

describe('Pearl Diver economy', () => {
  it('generates its income every round in a standard game', () => {
    const w = world('standard', 11);
    w.lives = 1e6; // no defence: just watch the pearls come in
    const pd = DATA.defenders['pearlDiver'];
    const s = spot(w, pd);
    w.cash += 950;
    w.issue({ t: 'place', def: 'pearlDiver', x: s.x, y: s.y });
    w.step();
    expect(w.defenders).toHaveLength(1);
    const d = w.defenders[0];
    const ROUNDS = 6;
    for (let r = 0; r < ROUNDS; r++) playRound(w);
    expect(w.round).toBe(ROUNDS);
    expect(d.cashGen).toBe(65 * ROUNDS);
  });

  it('vault path banks income with interest and can be withdrawn', () => {
    const w = world('sandbox', 3);
    const s = spot(w, DATA.defenders['pearlDiver']);
    w.issue({ t: 'place', def: 'pearlDiver', x: s.x, y: s.y });
    w.step();
    const d = w.defenders[0];
    for (let i = 0; i < 3; i++) w.issue({ t: 'upgrade', id: d.id, path: 1 });
    w.step();
    expect(d.tiers[1]).toBe(3);
    playRound(w); playRound(w);
    const inc = d.stats.income;
    expect(d.bank).toBe(inc + inc + Math.floor((inc * 12) / 100));
    expect(w.crates.filter((c) => c.owner === d.id)).toHaveLength(0);
  });

  it('shell sling pops balloons and earns bonus cash per pop', () => {
    const w = world('standard', 4);
    w.cash = 100000;
    w.lives = 1e6;
    const pd = DATA.defenders['pearlDiver'];
    const s = spot(w, pd, 70);
    w.issue({ t: 'place', def: 'pearlDiver', x: s.x, y: s.y });
    w.step();
    const d = w.defenders[0];
    w.issue({ t: 'upgrade', id: d.id, path: 2 });
    w.step();
    for (let r = 0; r < 3; r++) playRound(w);
    expect(d.pops).toBeGreaterThan(0);
    // 3 rounds x 65, plus every sling pop pays the usual 1 cash and +1 bonus
    expect(d.cashGen).toBe(65 * 3 + 2 * d.pops); // normal pop cash + sling bonus
  });
});

describe('Tide Caller', () => {
  it('pops balloons at every key crosspath and never produces NaN', () => {
    for (const tiers of [[0, 0, 0], [5, 2, 0], [2, 5, 0], [0, 2, 5]] as Tiers[]) {
      const w = world('sandbox', 9);
      const tc = DATA.defenders['tideCaller'];
      const s = spot(w, tc, 60);
      w.issue({ t: 'place', def: 'tideCaller', x: s.x, y: s.y });
      w.step();
      const d = w.defenders[0];
      for (let p = 0; p < 3; p++) for (let k = 0; k < tiers[p]; k++) w.issue({ t: 'upgrade', id: d.id, path: p as 0 | 1 | 2 });
      w.step();
      expect(d.tiers).toEqual(tiers);
      for (let i = 0; i < 60 * 25; i++) {
        if (i % 20 === 0) w.issue({ t: 'spawn', type: i % 60 === 0 ? 'ceramic' : 'pink', mods: { camo: i % 120 === 0 } });
        if (i === 600) for (const ab of d.stats.abilities) w.issue({ t: 'ability', id: d.id, ability: ab.id });
        w.step();
        for (const b of w.balloons) expect(Number.isFinite(b.x + b.y + b.dist)).toBe(true);
      }
      expect(d.pops, tiers.join('-')).toBeGreaterThan(0);
      expect(Number.isFinite(w.cash)).toBe(true);
    }
  });

  it('knocks balloons (and, less, blimps) back along the track', () => {
    for (const [tiers, type] of [[[0, 0, 0], 'ceramic'], [[3, 0, 0], 'hauler']] as [Tiers, 'ceramic' | 'hauler'][]) {
      const w = world('sandbox', 2);
      const s = spot(w, DATA.defenders['tideCaller'], 60);
      w.issue({ t: 'place', def: 'tideCaller', x: s.x, y: s.y });
      w.step();
      const d = w.defenders[0];
      for (let p = 0; p < 3; p++) for (let k = 0; k < tiers[p]; k++) w.issue({ t: 'upgrade', id: d.id, path: p as 0 | 1 | 2 });
      const last = new Map<number, number>();
      let knocked = 0;
      for (let i = 0; i < 60 * 30; i++) {
        if (i % 90 === 0) w.issue({ t: 'spawn', type, mods: {} });
        w.step();
        for (const b of w.balloons) {
          const prev = last.get(b.id);
          if (prev !== undefined && b.dist < prev - 0.5) knocked++;
          last.set(b.id, b.dist);
        }
      }
      expect(knocked, `${type} ${tiers.join('-')}`).toBeGreaterThan(0);
    }
  });

  it('cannot pop Lead at base, but can with Breakers', () => {
    const tc = byId('tideCaller');
    const base = resolveStats(tc, [], emptyBuff());
    expect(base.attacks[0].dmgType).toBe('sharp');
    const br = resolveStats(tc, defenderEffects(tc, [[0, 1], [0, 2]]), emptyBuff());
    expect(br.attacks[0].dmgType).toBe('normal');
  });
});
