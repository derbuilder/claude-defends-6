// Smoke test: every defender x many crosspaths fights rounds on the test strip; checks for exceptions/NaN.
import { World } from '../src/sim/world';
import { DEFENDERS, DEFENDER_MAP } from '../src/data/defenders';
import { HEROES } from '../src/data/heroes';
import { TEST_MAP } from '../tests/fixtures';
import { validTiers } from '../src/sim/defenders';
const data = { defenders: DEFENDER_MAP, heroes: Object.fromEntries(HEROES.map((h) => [h.id, h])), maps: { test: TEST_MAP } };
const combos: [number, number, number][] = [];
for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5; b++) for (let c = 0; c <= 5; c++) if (validTiers([a, b, c]) && (a === 5 || b === 5 || c === 5 || a + b + c <= 4)) combos.push([a, b, c]);
let bad = 0;
const results: string[] = [];
for (const def of DEFENDERS) {
  let best = 0, bestC = '';
  for (const t of [[0,0,0],[2,2,0],[5,2,0],[2,5,0],[0,2,5],[2,0,5],[0,5,2],[5,0,2]] as [number,number,number][]) {
    const w = new World({ mapId: 'test', difficulty: 'steady', mode: 'sandbox', seed: 7, startRound: 30 }, data);
    w.emitEvents = false;
    const x = 600, y = def.footprint === 'water' ? 630 : 300;
    const wx = def.footprint === 'water' ? 250 : x;
    w.issue({ t: 'place', def: def.id, x: wx, y });
    w.step();
    const d = w.defenders[0];
    if (!d) { console.log('PLACE FAIL', def.id, w.placementError(def.footprint, def.radius, wx, y)); bad++; break; }
    const order: number[] = [];
    const maxP = t.indexOf(Math.max(...t));
    for (let k = 0; k < t[maxP]; k++) order.push(maxP);
    for (let p = 0; p < 3; p++) if (p !== maxP) for (let k = 0; k < t[p]; k++) order.push(p);
    for (const p of order) w.issue({ t: 'upgrade', id: d.id, path: p as 0 | 1 | 2 });
    w.step();
    try {
      for (let r = 0; r < 3; r++) { w.issue({ t: 'start' }); for (let i = 0; i < 6000 && (w.roundActive || i < 2); i++) w.step(); }
      for (let i = 0; i < 400; i++) { for (const ab of d.stats.abilities) w.issue({ t: 'ability', id: d.id, ability: ab.id }); w.issue({ t: 'spawn', type: 'ceramic', mods: { camo: i % 2 === 0 } }); w.step(); }
    } catch (e) { console.log('EXC', def.id, t.join('-'), (e as Error).stack?.split('\n').slice(0, 4).join(' | ')); bad++; }
    const nan = w.balloons.some((b) => !Number.isFinite(b.x + b.y + b.dist)) || w.projectiles.some((p) => !Number.isFinite(p.x + p.y)) || !Number.isFinite(w.cash);
    if (nan) { console.log('NaN', def.id, t.join('-')); bad++; }
    if (d.pops > best) { best = d.pops; bestC = d.tiers.join('-'); }
    for (const a of d.stats.attacks) if (!Number.isFinite(a.rate) || !Number.isFinite(a.range) || !Number.isFinite(a.damage)) { console.log('BADSTAT', def.id, a.id); bad++; }
  }
  results.push(`${def.id.padEnd(14)} best pops ${String(best).padStart(7)} at ${bestC}`);
}
console.log(results.join('\n'));
console.log(bad ? `FAIL ${bad}` : 'OK');
