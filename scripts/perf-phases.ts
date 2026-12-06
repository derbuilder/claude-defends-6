// Per-phase timing of the worst sim ticks under stress (dev tool).
import { World } from '../src/sim/world';
import { DATA } from './registry';
const P = World.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
const phases = ['tickSpawns', 'tickBalloons', 'rebuildGrid', 'tickDefenders', 'tickProjectiles', 'compact', 'tickCrates', 'tickRound'];
const cur: Record<string, number> = {};
for (const ph of phases) { const f = P[ph]; P[ph] = function (this: unknown, ...a: unknown[]) { const t = performance.now(); const r = f.apply(this, a); cur[ph] = (cur[ph] ?? 0) + performance.now() - t; return r; }; }
const w = new World({ mapId: 'picnic-park', difficulty: 'steady', mode: 'sandbox', seed: 7 }, DATA);
const ids = (process.env.IDS || 'skyhawk,spikeWheel,skyhawk,rotaryGunner').split(',');
let k = 0;
for (let x = 50; x < 1160 && k < 40; x += 34) for (let y = 50; y < 680 && k < 40; y += 34) {
  const id = ids[k % ids.length]; const d = DATA.defenders[id];
  if (!w.placementError(d.footprint, d.radius, x, y) && !w.defenders.some((q) => Math.hypot(q.x - x, q.y - y) < 40)) { w.issue({ t: 'place', def: id, x, y }); w.step(); k++; }
}
w.defenders.forEach((d, i) => { const p = i % 3, q = (i + 1) % 3; for (let t = 0; t < 5; t++) w.issue({ t: 'upgrade', id: d.id, path: p as 0 }); for (let t = 0; t < 2; t++) w.issue({ t: 'upgrade', id: d.id, path: q as 0 }); });
w.step();
const t = w.tracks[0]; const worst: { ms: number; ph: string; b: number; p: number }[] = [];
for (let tick = 0; tick < 1800; tick++) {
  const need = 2000 - w.balloons.length;
  for (let i = 0; i < Math.min(need, 150); i++) w.spawnBalloon(i % 3 ? 'ceramic' : 'rainbow', { fortified: i % 2 === 0 }, 0, t.length * (0.05 + 0.9 * (((tick * 7919 + i * 104729) % 1000) / 1000)), -1, 'ceramic');
  for (const ph of phases) cur[ph] = 0;
  const a = performance.now(); w.step(); const ms = performance.now() - a; w.drainEvents();
  if (tick > 120) worst.push({ ms, ph: phases.map((p) => `${p.replace('tick', '')}=${cur[p].toFixed(1)}`).join(' '), b: w.balloons.length, p: w.projectiles.length });
}
worst.sort((x, y) => y.ms - x.ms);
for (const x of worst.slice(0, 8)) console.log(x.ms.toFixed(2), 'b', x.b, 'p', x.p, x.ph);
const ms = worst.map((x) => x.ms).sort((a, b) => a - b);
console.log('p50', ms[ms.length >> 1].toFixed(2), 'p99', ms[Math.floor(ms.length * 0.99)].toFixed(2));
