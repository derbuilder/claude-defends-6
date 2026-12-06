// Headless sim cost under stress: ~2000 balloons spread on the track, 40 upgraded defenders, ms per tick.
import { World } from '../src/sim/world';
import { DATA } from './registry';
const w = new World({ mapId: 'picnic-park', difficulty: 'steady', mode: 'sandbox', seed: 7 }, DATA);
const ids = (process.env.IDS || 'pinFlinger,spikeWheel,glaiveRanger,powderKeg,gooSprayer,arcanist,ronin,rotaryGunner,prismTitan,skyhawk').split(',');
let k = 0;
for (let x = 50; x < 1160 && k < 40; x += 34) for (let y = 50; y < 680 && k < 40; y += 34) {
  const id = ids[k % ids.length]; const d = DATA.defenders[id];
  if (!w.placementError(d.footprint, d.radius, x, y) && !w.defenders.some((q) => Math.hypot(q.x - x, q.y - y) < 40)) { w.issue({ t: 'place', def: id, x, y }); w.step(); k++; }
}
w.defenders.forEach((d, i) => { const p = i % 3, q = (i + 1) % 3; for (let t = 0; t < 5; t++) w.issue({ t: 'upgrade', id: d.id, path: p as 0 }); for (let t = 0; t < 2; t++) w.issue({ t: 'upgrade', id: d.id, path: q as 0 }); });
w.step();
const t = w.tracks[0];
let worst = 0, total = 0, n = 0, maxP = 0, sumP = 0;
for (let tick = 0; tick < 1800; tick++) {
  const need = 2000 - w.balloons.length;
  for (let i = 0; i < Math.min(need, 150); i++) w.spawnBalloon(i % 3 ? 'ceramic' : 'rainbow', { fortified: i % 2 === 0 }, 0, t.length * (0.05 + 0.9 * (((tick * 7919 + i * 104729) % 1000) / 1000)), -1, 'ceramic');
  const a = performance.now(); w.step(); const ms = performance.now() - a; w.drainEvents();
  if (tick > 120) { worst = Math.max(worst, ms); total += ms; n++; maxP = Math.max(maxP, w.projectiles.length); sumP += w.projectiles.length; }
}
console.log(`defenders ${w.defenders.length} tiers ${w.defenders.slice(0, 6).map((d) => d.tiers.join('')).join(',')}; balloons ${w.balloons.length}; projectiles max ${maxP} avg ${(sumP / n).toFixed(0)} now ${w.projectiles.length}; ms/tick avg ${(total / n).toFixed(3)} worst ${worst.toFixed(2)}`);
