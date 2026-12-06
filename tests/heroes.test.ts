// Hero data integrity + sandbox smoke tests for every hero (esp. the newer roster additions).
import { describe, expect, it } from 'vitest';
import { HEROES } from '../src/data/heroes';
import { ICON_IDS, PROJECTILE_VISUALS } from '../src/data/ids';
import { DATA } from '../scripts/registry';
import { World, type Defender } from '../src/sim/world';
import { heroXpFor, HERO_MAX_LEVEL } from '../src/sim/defenders';
import type { AbilityDef, AttackSpec, BalloonType, HeroDef } from '../src/sim/types';

const ABILITY_KINDS: AbilityDef['kind'][] = ['rateBoost', 'globalDamage', 'stunAll', 'spawnSpikes', 'cashDrop', 'slowAll', 'blimpStrike', 'freezeAll', 'burnAll'];
const NEW_HEROES = ['quill', 'gus', 'hettie', 'ingrid'];
const ATTACK_KINDS: AttackSpec['kind'][] = ['projectile', 'radial', 'hitscan', 'aura', 'buff', 'income'];

function allAttacks(h: HeroDef): AttackSpec[] {
  const out = [...h.attacks];
  for (const l of h.levels) for (const e of l.effects) if (e.addAttack) out.push(e.addAttack);
  return out;
}

describe('hero roster data', () => {
  it('has 8 heroes with unique ids and names', () => {
    expect(HEROES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(HEROES.map((h) => h.id)).size).toBe(HEROES.length);
    expect(new Set(HEROES.map((h) => h.name)).size).toBe(HEROES.length);
    for (const id of NEW_HEROES) expect(HEROES.some((h) => h.id === id)).toBe(true);
  });

  for (const h of HEROES) {
    describe(h.id, () => {
      it('has 19 level bonuses for levels 2..20 in order, abilities unlocked at 3 and 10', () => {
        expect(h.levels.map((l) => l.level)).toEqual(Array.from({ length: 19 }, (_, i) => i + 2));
        for (const l of h.levels) expect(l.desc.length).toBeGreaterThan(3);
        expect(h.levels.find((l) => l.level === 3)!.desc).toContain(h.abilities[0].name);
        expect(h.levels.find((l) => l.level === 10)!.desc).toContain(h.abilities[1].name);
      });

      it('has exactly 2 valid abilities', () => {
        expect(h.abilities.length).toBe(2);
        expect(h.abilities[0].id).not.toBe(h.abilities[1].id);
        for (const a of h.abilities) {
          expect(ABILITY_KINDS).toContain(a.kind);
          expect(ICON_IDS as readonly string[]).toContain(a.icon);
          expect(a.cooldown).toBeGreaterThanOrEqual(600);
          expect(Number.isFinite(a.value) && Number.isFinite(a.duration)).toBe(true);
          if (['stunAll', 'slowAll', 'freezeAll', 'burnAll', 'rateBoost'].includes(a.kind)) expect(a.duration).toBeGreaterThan(0);
        }
      });

      it('has 2 skins (first free) with unique ids', () => {
        expect(h.skins.length).toBe(2);
        expect(h.skins[0].shells).toBe(0);
        expect(h.skins[1].shells).toBeGreaterThan(0);
        expect(new Set(h.skins.map((s) => s.id)).size).toBe(2);
        for (const s of h.skins) expect(s.palette.length).toBe(3);
      });

      it('uses only implemented attack kinds and projectile visuals; barks complete', () => {
        for (const a of allAttacks(h)) {
          expect(ATTACK_KINDS).toContain(a.kind);
          expect(PROJECTILE_VISUALS as readonly string[]).toContain(a.visual);
          expect(a.rate).toBeGreaterThan(0);
          expect(a.range).toBeGreaterThan(0);
        }
        for (const k of ['place', 'levelUp', 'blimp', 'lifeLost', 'idle'] as const) expect(h.barks[k].length).toBe(4);
        expect(h.cost).toBeGreaterThan(0);
        expect(h.unlockShells).toBeGreaterThanOrEqual(0);
      });
    });
  }
});

// ---------------------------------------------------------------------------
function sandbox(heroId: string): World {
  return new World({ mapId: 'picnic-park', difficulty: 'steady', mode: 'sandbox', seed: 4242, heroId }, DATA);
}

function nearTrackSpot(w: World, h: HeroDef): [number, number] {
  let best: [number, number] | null = null; let bestD = Infinity;
  for (let y = 20; y < 700; y += 6) for (let x = 20; x < 1180; x += 6) {
    if (w.placementError(h.footprint, h.radius, x, y)) continue;
    let d = Infinity; for (const t of w.tracks) d = Math.min(d, t.distanceTo(x, y));
    // prefer the inside of the first big bend (lots of track in reach)
    const score = d + Math.hypot(x - 230, y - 330) * 0.05;
    if (score < bestD) { bestD = score; best = [x, y]; }
  }
  if (!best) throw new Error('no spot');
  return best;
}

function heroOf(w: World): Defender { const d = w.defenders.find((x) => x.isHero); if (!d) throw new Error('hero not placed'); return d; }

function forceLevel(w: World, d: Defender, level: number) {
  // engine XP path (private) so stats refresh exactly as in a real game
  (w as unknown as { addHeroXp(d: Defender, n: number): void }).addHeroXp(d, heroXpFor(level) - d.xp);
}

function finiteWorld(w: World): boolean {
  for (const b of w.balloons) if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.dist) || !Number.isFinite(b.hp)) return false;
  for (const p of w.projectiles) if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  for (const d of w.defenders) if (!Number.isFinite(d.ex) || !Number.isFinite(d.ey) || !Number.isFinite(d.angle)) return false;
  return Number.isFinite(w.cash) && Number.isFinite(w.lives);
}

const WAVE: BalloonType[] = ['red', 'blue', 'green', 'yellow', 'pink', 'black', 'white', 'lead', 'zebra', 'rainbow', 'ceramic'];

describe('new heroes in a sandbox game', () => {
  for (const id of NEW_HEROES) {
    it(`${id}: places, levels to 20, pops balloons, abilities work, no NaN`, () => {
      const h = HEROES.find((x) => x.id === id)!;
      const w = sandbox(id);
      w.emitEvents = false;
      const [x, y] = nearTrackSpot(w, h);
      w.issue({ t: 'placeHero', x, y });
      w.step();
      const d = heroOf(w);
      expect(d.level).toBe(1);
      expect(d.stats.abilities.length).toBe(0);
      // ability before unlock does nothing
      w.issue({ t: 'ability', id: d.id, ability: h.abilities[0].id }); w.step();
      expect(w.stats.abilitiesUsed).toBe(0);

      // level 1 fight
      w.issue({ t: 'start' });
      for (let i = 0; i < 400; i++) { if (i % 20 === 0) w.issue({ t: 'spawn', type: WAVE[(i / 20) % 5], mods: {} }); w.step(); }
      expect(finiteWorld(w)).toBe(true);
      const popsL1 = d.pops;
      expect(popsL1).toBeGreaterThan(0);

      forceLevel(w, d, 10);
      expect(d.level).toBe(10);
      expect(d.stats.abilities.map((a) => a.id)).toEqual(h.abilities.map((a) => a.id));
      forceLevel(w, d, HERO_MAX_LEVEL);
      expect(d.level).toBe(20);
      for (const a of d.stats.attacks) {
        for (const k of ['damage', 'pierce', 'rate', 'range'] as const) expect(Number.isFinite(a[k])).toBe(true);
        expect(a.rate).toBeGreaterThanOrEqual(1);
      }

      // level 20 fight: mixed balloons, camo, fortified ceramics and blimps
      let used = 0;
      for (let i = 0; i < 2000; i++) {
        if (i % 12 === 0) w.issue({ t: 'spawn', type: WAVE[(i / 12) % WAVE.length], mods: { camo: i % 48 === 0, fortified: i % 60 === 0 } });
        if (i === 300 || i === 900) w.issue({ t: 'spawn', type: 'hauler', mods: {} });
        if (i === 600) w.issue({ t: 'spawn', type: 'bruiser', mods: {} });
        if (i === 700) { for (const ab of h.abilities) w.issue({ t: 'ability', id: d.id, ability: ab.id }); used = 2; }
        w.step();
        if (i % 100 === 0) expect(finiteWorld(w)).toBe(true);
      }
      expect(finiteWorld(w)).toBe(true);
      expect(w.stats.abilitiesUsed).toBe(used);
      for (const ab of h.abilities) expect(d.abilityCd[ab.id]).toBeGreaterThan(0);
      expect(d.pops).toBeGreaterThan(popsL1);
      // re-using immediately is refused (cooldown)
      w.issue({ t: 'ability', id: d.id, ability: h.abilities[0].id }); w.step();
      expect(w.stats.abilitiesUsed).toBe(used);
    });
  }

  it('quill (footprint both) can perch on the pond and on land; land-only heroes cannot use water', () => {
    const w = sandbox('quill');
    expect(w.placementError('both', 12, 728, 425)).toBeNull();
    expect(w.placementError('land', 14, 728, 425)).not.toBeNull();
    w.issue({ t: 'placeHero', x: 728, y: 425 }); w.step();
    expect(heroOf(w).x).toBe(728);
  });

  it('gus buffs nearby defenders (range, lead popping) once levelled', () => {
    const w = sandbox('gus');
    w.emitEvents = false;
    const h = HEROES.find((x) => x.id === 'gus')!;
    const [x, y] = nearTrackSpot(w, h);
    w.issue({ t: 'placeHero', x, y }); w.step();
    // a plain sharp defender right next to him
    const dart = Object.values(DATA.defenders).find((d) => d.footprint === 'land' && d.attacks[0]?.kind === 'projectile' && d.attacks[0].dmgType === 'sharp');
    expect(dart).toBeTruthy();
    let spot: [number, number] | null = null;
    for (let a = 0; a < 64 && !spot; a++) for (const r of [36, 50, 64, 80]) {
      const px = x + Math.cos(a / 10) * r, py = y + Math.sin(a / 10) * r;
      if (!w.placementError(dart!.footprint, dart!.radius, px, py)) { spot = [px, py]; break; }
    }
    expect(spot).not.toBeNull();
    w.issue({ t: 'place', def: dart!.id, x: spot![0], y: spot![1] }); w.step();
    const other = w.defenders.find((d) => !d.isHero)!;
    const baseRange = other.stats.attacks[0].range;
    forceLevel(w, heroOf(w), 7);
    expect(other.stats.attacks[0].range).toBeGreaterThan(baseRange);
    expect(other.stats.attacks[0].dmgType).toBe('normal');
  });
});

describe('hero models', () => {
  it('build at levels 1/10/20 for every skin: non-indexed, finite, sane size', async () => {
    const { buildHeroModel } = await import('../src/render/models/defenders');
    for (const h of HEROES) for (const skin of h.skins) for (const lv of [1, 10, 20]) {
      const m = buildHeroModel(h.id, h.radius, skin.palette, lv);
      const pos = m.geometry.getAttribute('position');
      expect(m.geometry.index).toBeNull();
      expect(pos.count).toBeLessThan(20000);
      expect(m.geometry.getAttribute('color').count).toBe(pos.count);
      expect(m.geometry.getAttribute('normal').count).toBe(pos.count);
      for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) throw new Error(`NaN in ${h.id} L${lv}`);
      expect(m.height).toBeGreaterThan(15);
      expect(m.height).toBeLessThan(60);
      expect(m.muzzle.every(Number.isFinite)).toBe(true);
      m.geometry.dispose();
    }
  });
});
