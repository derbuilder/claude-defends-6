// Map validation: run with `npx tsx scripts/map-check.ts`.
// Checks every MapDef in src/data/maps for track length, entry/exit placement, clearances,
// obstacle / water separation, track self-overlap and the placeable land fraction.
import { MAPS } from '../src/data/maps/index';
import { Track, pointInPoly } from '../src/sim/track';
import { MAP_W, MAP_H, type MapDef, type MapDifficulty } from '../src/sim/types';

const LEN_RANGE: Record<MapDifficulty, [number, number]> = {
  beginner: [2600, 3400],
  intermediate: [2100, 2700],
  advanced: [1700, 2200],
  expert: [1300, 1800],
};

const inMap = (x: number, y: number) => x >= 0 && x <= MAP_W && y >= 0 && y <= MAP_H;
const offBy = (x: number, y: number) => Math.max(-x, x - MAP_W, -y, y - MAP_H);

interface Report { errors: string[]; warnings: string[]; lines: string[] }

function checkMap(map: MapDef): Report {
  const r: Report = { errors: [], warnings: [], lines: [] };
  const err = (s: string) => r.errors.push(s);
  const tw = map.trackWidth;
  const tracks = map.tracks.map((pts) => new Track(pts));
  const minDist = (x: number, y: number) => { let b = Infinity; for (const t of tracks) b = Math.min(b, t.distanceTo(x, y)); return b; };

  // --- lengths, entry / exit
  const [lo, hi] = LEN_RANGE[map.difficulty];
  tracks.forEach((t, ti) => {
    const pts = map.tracks[ti];
    r.lines.push(`track ${ti}: length ${t.length.toFixed(0)} (range ${lo}-${hi}), ${pts.length} control pts`);
    if (t.length < lo || t.length > hi) err(`track ${ti} length ${t.length.toFixed(0)} outside ${lo}-${hi}`);
    const a = pts[0], b = pts[pts.length - 1];
    if (offBy(a[0], a[1]) < 40) err(`track ${ti} entry ${a} not >= 40 off-map`);
    if (offBy(b[0], b[1]) < 40) err(`track ${ti} exit ${b} not >= 40 off-map`);
    // contiguous in-map run
    let transitions = 0;
    for (let i = 1; i < t.count; i++) if (inMap(t.xs[i], t.ys[i]) !== inMap(t.xs[i - 1], t.ys[i - 1])) transitions++;
    if (transitions !== 2) err(`track ${ti} crosses the map boundary ${transitions} times (expected 2)`);
  });

  // --- clearance / self overlap
  const D = 2 * tw + 60;
  const ARC = (Math.PI / 2) * D + 12;
  const crossings: { x: number; y: number; ta: number; tb: number }[] = [];
  const near: { ta: number; i: number; tb: number; j: number; d: number }[] = [];
  for (let ta = 0; ta < tracks.length; ta++) {
    for (let tb = ta; tb < tracks.length; tb++) {
      const A = tracks[ta], B = tracks[tb];
      for (let i = 0; i < A.count; i += 2) {
        for (let j = ta === tb ? i + 2 : 0; j < B.count; j += 2) {
          if (ta === tb && (j - i) * 2 < ARC) continue;
          const dx = A.xs[i] - B.xs[j], dy = A.ys[i] - B.ys[j];
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d >= D) continue;
          if (d < 5) {
            if (!crossings.some((c) => Math.hypot(c.x - A.xs[i], c.y - A.ys[i]) < 40)) {
              crossings.push({ x: A.xs[i], y: A.ys[i], ta, tb });
              let ang = Math.abs(A.angles[i] - B.angles[j]) % Math.PI;
              if (ang > Math.PI / 2) ang = Math.PI - ang;
              const deg = (ang * 180) / Math.PI;
              r.lines.push(`crossing at (${A.xs[i].toFixed(0)}, ${A.ys[i].toFixed(0)}) angle ${deg.toFixed(0)} deg`);
              if (deg < 65) err(`crossing at (${A.xs[i].toFixed(0)}, ${A.ys[i].toFixed(0)}) not perpendicular (${deg.toFixed(0)} deg)`);
            }
          }
          near.push({ ta, i, tb, j, d });
        }
      }
    }
  }
  if (crossings.length > 2) err(`${crossings.length} crossings (max 2)`);
  let worst: (typeof near)[number] | null = null;
  for (const n of near) {
    const A = tracks[n.ta], B = tracks[n.tb];
    const okCross = crossings.some((c) => Math.hypot(c.x - A.xs[n.i], c.y - A.ys[n.i]) < D + 8 && Math.hypot(c.x - B.xs[n.j], c.y - B.ys[n.j]) < D + 8);
    if (okCross) continue;
    if (!inMap(A.xs[n.i], A.ys[n.i]) && !inMap(B.xs[n.j], B.ys[n.j])) continue;
    if (!worst || n.d < worst.d) worst = n;
  }
  if (worst) {
    const A = tracks[worst.ta];
    err(`parallel sections too close: ${worst.d.toFixed(0)} < ${D} near (${A.xs[worst.i].toFixed(0)}, ${A.ys[worst.i].toFixed(0)}) [track ${worst.ta}@${worst.i * 2} vs ${worst.tb}@${worst.j * 2}]`);
  }

  // --- obstacles
  if (map.obstacles.length < 4 || map.obstacles.length > 12) err(`${map.obstacles.length} obstacles (want 4-12)`);
  const ids = new Set<string>();
  for (const o of map.obstacles) {
    if (ids.has(o.id)) err(`duplicate obstacle id ${o.id}`);
    ids.add(o.id);
    const d = minDist(o.x, o.y) - o.radius;
    if (d < tw + 5) err(`obstacle ${o.id} edge ${d.toFixed(0)} from track (< ${tw + 5})`);
    if (o.removeCost !== 0 && (o.removeCost < 200 || o.removeCost > 1500)) err(`obstacle ${o.id} removeCost ${o.removeCost}`);
    if (!inMap(o.x, o.y)) err(`obstacle ${o.id} off-map`);
    for (const w of map.water) if (pointInPoly(o.x, o.y, w)) err(`obstacle ${o.id} in water`);
  }
  if (!map.obstacles.some((o) => o.removeCost > 0)) err('no removable obstacles');
  if (!map.obstacles.some((o) => o.blocksLOS)) err('no LOS-blocking obstacles');

  // --- water
  if (map.water.length === 0) err('no water');
  map.water.forEach((poly, wi) => {
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(len / 4));
      for (let s = 0; s <= n; s++) {
        const x = a[0] + ((b[0] - a[0]) * s) / n, y = a[1] + ((b[1] - a[1]) * s) / n;
        const d = minDist(x, y);
        if (d < tw + 5) { err(`water ${wi} edge (${x.toFixed(0)}, ${y.toFixed(0)}) ${d.toFixed(0)} from track`); return; }
      }
    }
  });

  // --- grid analysis
  let total = 0, placeable = 0, waterSpots = 0, waterCells = 0;
  for (let gy = 5; gy < MAP_H; gy += 10) {
    for (let gx = 5; gx < MAP_W; gx += 10) {
      total++;
      const inWater = map.water.some((w) => pointInPoly(gx, gy, w));
      const td = minDist(gx, gy);
      if (inWater) {
        waterCells++;
        if (td < tw + 5) err(`water point (${gx}, ${gy}) ${td.toFixed(0)} from track`);
        // radius-20 defender: all 8 points at r=20 also in water and away from track
        let ok = td >= tw + 12;
        for (let k = 0; k < 8 && ok; k++) {
          const px = gx + Math.cos((k * Math.PI) / 4) * 20, py = gy + Math.sin((k * Math.PI) / 4) * 20;
          if (!map.water.some((w) => pointInPoly(px, py, w))) ok = false;
        }
        if (ok) waterSpots++;
        continue;
      }
      if (td < tw + 12) continue;
      if (map.blocked.some((b) => pointInPoly(gx, gy, b))) continue;
      if (map.obstacles.some((o) => Math.hypot(o.x - gx, o.y - gy) < o.radius)) continue;
      placeable++;
    }
  }
  const frac = placeable / total;
  r.lines.push(`placeable land ${(frac * 100).toFixed(1)}%, water ${((waterCells / total) * 100).toFixed(1)}% (${waterSpots} radius-20 water spots), obstacles ${map.obstacles.length} (${map.obstacles.filter((o) => o.removeCost > 0).length} removable, ${map.obstacles.filter((o) => o.blocksLOS).length} LOS), props ${map.props.length}`);
  if (frac < 0.35) err(`placeable land ${(frac * 100).toFixed(1)}% < 35%`);
  if (waterSpots < 1) err('no water area large enough for a radius-20 defender');
  if (map.props.length < 20 || map.props.length > 80) err(`${map.props.length} props (want 20-80)`);
  for (const p of map.props) if (map.obstacles.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < o.radius * 0.6)) r.warnings.push(`prop ${p.kind} at (${p.x}, ${p.y}) inside obstacle`);
  for (const p of map.props) {
    const d = minDist(p.x, p.y);
    if (d < tw + 2 && p.kind !== 'bridge') r.warnings.push(`prop ${p.kind} at (${p.x}, ${p.y}) on the track (${d.toFixed(0)})`);
  }
  return r;
}

let failed = false;
const seen = new Set<string>();
for (const map of MAPS) {
  if (seen.has(map.id)) { console.log(`duplicate map id ${map.id}`); failed = true; }
  seen.add(map.id);
  const r = checkMap(map);
  console.log(`\n== ${map.name} [${map.id}] (${map.difficulty}, ${map.theme}) ==`);
  for (const l of r.lines) console.log('  ' + l);
  for (const w of r.warnings) console.log('  warn: ' + w);
  for (const e of r.errors) console.log('  ERROR: ' + e);
  if (r.errors.length) failed = true;
}
console.log(failed ? '\nmap-check FAILED' : '\nmap-check OK');
process.exit(failed ? 1 : 0);
