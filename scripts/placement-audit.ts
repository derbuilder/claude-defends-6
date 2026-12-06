// Placement audit: sweeps every map on a 4-unit grid with World.placementError (land & water, radius 14),
// renders reports/placement/<map>.png and verifies invariants with independent geometry code.
// Usage: npx tsx scripts/placement-audit.ts [--maps a,b]   -> reports/placement/placement-audit.md, exit 1 on FAIL.
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { MAP_W, MAP_H, type Vec2 } from '../src/sim/types';
import { World } from '../src/sim/world';
import { smooth } from '../src/sim/track';
import { DATA, MAP_IDS } from './registry';
import { Raster, type RGB } from './png';

const STEP = 4;
const R = 14;
const COL: Record<string, RGB> = {
  land: [70, 170, 70], water: [60, 110, 220], track: [215, 50, 50], obstacle: [120, 20, 20], defender: [235, 150, 40],
  blocked: [95, 95, 95], outside: [60, 60, 60], shore: [70, 85, 120], other: [150, 0, 150],
  centre: [255, 255, 255], outline: [255, 200, 200], defOutline: [255, 235, 80], waterEdge: [140, 200, 255], blockedEdge: [170, 170, 170],
};

function arg(name: string) { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] ?? 'true' : undefined; }

// ---- independent geometry (deliberately not using src/sim/track helpers except the curve definition) ----
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
  const c2 = vx * vx + vy * vy;
  let t = c2 > 0 ? (wx * vx + wy * vy) / c2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const dx = ax + vx * t - px, dy = ay + vy * t - py;
  return Math.sqrt(dx * dx + dy * dy);
}
function polyDist(px: number, py: number, pts: Vec2[], closed: boolean) {
  let b = Infinity;
  const n = pts.length;
  for (let i = 0; i + 1 < n; i++) b = Math.min(b, segDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  if (closed && n > 2) b = Math.min(b, segDist(px, py, pts[n - 1][0], pts[n - 1][1], pts[0][0], pts[0][1]));
  return b;
}
function inside(px: number, py: number, poly: Vec2[]) {
  // winding number (different algorithm from the sim's even-odd ray cast)
  let wn = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const cross = (b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1]);
    if (a[1] <= py) { if (b[1] > py && cross > 0) wn++; }
    else if (b[1] <= py && cross < 0) wn--;
  }
  return wn !== 0;
}

interface MapAudit { map: string; counts: Record<string, number>; waterValid: number; violations: string[]; warnings: string[]; placed: string[]; ms: number }

function auditMap(mapId: string): MapAudit {
  const t0 = performance.now();
  const map = DATA.maps[mapId];
  const w = new World({ mapId, difficulty: 'steady', mode: 'sandbox', seed: 3 }, DATA);
  w.emitEvents = false;
  const res: MapAudit = { map: mapId, counts: {}, waterValid: 0, violations: [], warnings: [], placed: [], ms: 0 };
  const viol = (s: string) => { if (res.violations.length < 25) res.violations.push(s); else if (res.violations.length === 25) res.violations.push('… (more suppressed)'); };

  // place a few defenders first (spread over the map), plus one on water if possible
  const want: { def: string; fp: 'land' | 'water' }[] = [{ def: 'pinFlinger', fp: 'land' }, { def: 'powderKeg', fp: 'land' }, { def: 'fruitOrchard', fp: 'land' }, { def: 'corsair', fp: 'water' }];
  const regions: [number, number][] = [[300, 180], [900, 540], [600, 360], [600, 360]];
  want.forEach((p, i) => {
    const def = DATA.defenders[p.def]; if (!def) return;
    let best: [number, number] | null = null, bd = Infinity;
    for (let y = 20; y < MAP_H; y += 10) for (let x = 20; x < MAP_W; x += 10) {
      if (w.placementError(def.footprint, def.radius, x, y) !== null) continue;
      const d = Math.hypot(x - regions[i][0], y - regions[i][1]);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    if (best) { w.issue({ t: 'place', def: p.def, x: best[0], y: best[1] }); w.step(); }
  });
  for (const d of w.defenders) res.placed.push(`${d.defId}@(${d.x},${d.y}) r${d.radius}`);
  if (map.water.length && !w.defenders.some((d) => d.def?.footprint === 'water')) res.warnings.push('map has water polygons but no water defender could be placed');

  const centre = map.tracks.map((t) => smooth(t, 24));
  const img = new Raster(MAP_W, MAP_H, COL.outside);
  const reasonKey = (e: string): string => e.includes('track') ? 'track' : e.includes('Obstacle') ? 'obstacle' : e.includes('Overlaps') ? 'defender' : e.includes('Outside') ? 'outside' : e.includes('Blocked') ? 'blocked' : e.includes('Needs') ? 'shore' : 'other';

  for (let y = 0; y <= MAP_H; y += STEP) for (let x = 0; x <= MAP_W; x += STEP) {
    const eL = w.placementError('land', R, x, y);
    const eW = w.placementError('water', R, x, y);
    const key = eL === null ? 'land' : eW === null ? 'water' : reasonKey(eL);
    res.counts[key] = (res.counts[key] ?? 0) + 1;
    if (eW === null) res.waterValid++;
    img.fillRect(x - STEP / 2, y - STEP / 2, STEP, STEP, COL[key]);
    // ---- independent invariants
    const anyValid = eL === null || eW === null;
    if (!anyValid) continue;
    const where = `(${x}, ${y}) ${eL === null ? 'land' : 'water'}-valid`;
    let td = Infinity; for (const c of centre) td = Math.min(td, polyDist(x, y, c, false));
    if (td < map.trackWidth) viol(`${where} but only ${td.toFixed(1)} from the track centreline (< trackWidth ${map.trackWidth})`);
    if (x < R || y < R || x > MAP_W - R || y > MAP_H - R) viol(`${where} but the footprint leaves the map`);
    for (const o of map.obstacles) if (Math.hypot(o.x - x, o.y - y) < o.radius) viol(`${where} but inside obstacle ${o.id}`);
    for (const b of map.blocked) if (inside(x, y, b)) { viol(`${where} but inside a blocked polygon`); break; }
    for (const d of w.defenders) if (Math.hypot(d.x - x, d.y - y) < d.radius + R) viol(`${where} but overlaps placed ${d.defId} at (${d.x}, ${d.y})`);
    const inWater = map.water.some((p) => inside(x, y, p));
    if (eW === null && !inWater) viol(`(${x}, ${y}) water-valid but not inside any water polygon`);
    if (eL === null && inWater) viol(`(${x}, ${y}) land-valid but inside a water polygon`);
    if (eW === null && map.water.every((p) => !inside(x, y, p) || polyDist(x, y, p, true) < R * 0.5)) viol(`(${x}, ${y}) water-valid but hull overhangs the shore`);
  }
  // overlays
  for (const p of map.water) img.polyline(p as [number, number][], COL.waterEdge, 1, true);
  for (const p of map.blocked) img.polyline(p as [number, number][], COL.blockedEdge, 1, true);
  for (const c of centre) img.polyline(c as [number, number][], COL.centre, 2);
  for (const o of map.obstacles) img.circle(o.x, o.y, o.radius, COL.outline, 2);
  for (const d of w.defenders) img.circle(d.x, d.y, d.radius, COL.defOutline, 2);
  img.save(`reports/placement/${mapId}.png`);

  const total = Object.values(res.counts).reduce((a, b) => a + b, 0);
  const landPct = (100 * (res.counts.land ?? 0)) / total;
  if (landPct < 10) res.warnings.push(`only ${landPct.toFixed(1)}% of the map is valid land`);
  if (map.water.length && res.waterValid === 0) res.warnings.push('water polygons exist but no point is valid for water defenders');
  res.ms = performance.now() - t0;
  return res;
}

function main() {
  const maps = (arg('maps') ?? MAP_IDS.join(',')).split(',');
  const out: MapAudit[] = [];
  for (const m of maps) {
    const r = auditMap(m); out.push(r);
    const total = Object.values(r.counts).reduce((a, b) => a + b, 0);
    console.log(`${m}: ${r.violations.length ? 'FAIL' : 'PASS'} — land ${(100 * (r.counts.land ?? 0) / total).toFixed(1)}%, water ${(100 * r.waterValid / total).toFixed(1)}%, ${r.violations.length} violations, ${(r.ms / 1000).toFixed(1)} s`);
    for (const v of r.violations.slice(0, 5)) console.log('   ' + v);
    for (const v of r.warnings) console.log('   warning: ' + v);
  }
  const fail = out.some((r) => r.violations.length);
  const L = ['# Placement audit', '', `Generated by \`npx tsx scripts/placement-audit.ts\`. Overall: **${fail ? 'FAIL' : 'PASS'}**`, ''];
  L.push(`Each map is swept on a ${STEP}-unit grid (${Math.floor(MAP_W / STEP) + 1} × ${Math.floor(MAP_H / STEP) + 1} points) with \`World.placementError\` for a land and a water footprint of radius ${R}, after placing a few defenders (land + one water defender where possible).`,
    'Images: `reports/placement/<map>.png` — green = valid land, blue = valid water, red = too close to the track, dark red = obstacle, orange = overlaps a placed defender (yellow outline), grey = blocked terrain, dark grey = outside the map, slate = water/shore unusable for either footprint; white = track centreline, pink circles = obstacles.',
    '', 'Independent invariants (own winding-number point-in-polygon and segment distances): a valid point is never within trackWidth of the centreline, never leaves the map, never inside an obstacle radius or a blocked polygon, never overlaps a placed defender; water-valid points are inside water (and the hull does not overhang the shore), land-valid points are never in water.', '');
  L.push('| map | result | valid land | valid water | track | obstacle | defender | blocked | outside | shore | violations | warnings |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of out) {
    const c = r.counts;
    L.push(`| ${r.map} | ${r.violations.length ? '**FAIL**' : 'PASS'} | ${c.land ?? 0} | ${r.waterValid} | ${c.track ?? 0} | ${c.obstacle ?? 0} | ${c.defender ?? 0} | ${c.blocked ?? 0} | ${c.outside ?? 0} | ${c.shore ?? 0} | ${r.violations.length} | ${r.warnings.length} |`);
  }
  L.push('');
  for (const r of out) {
    L.push(`## ${r.map}`, '', `![${r.map}](${r.map}.png)`, '', `Placed first: ${r.placed.join(', ') || 'none'}`, '');
    for (const v of r.violations) L.push(`- VIOLATION: ${v}`);
    for (const v of r.warnings) L.push(`- warning: ${v}`);
    L.push('');
  }
  mkdirSync('reports/placement', { recursive: true });
  writeFileSync('reports/placement/placement-audit.md', L.join('\n'));
  console.log(`placement audit: ${fail ? 'FAIL' : 'PASS'} — reports/placement/placement-audit.md`);
  process.exit(fail ? 1 : 0);
}

main();
