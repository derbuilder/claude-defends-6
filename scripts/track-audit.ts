// Track audit: balloons stay on the track, move monotonically with bounded per-tick displacement,
// children spawn on the track behind their parent, and spawned streams never stack.
// Usage: npx tsx scripts/track-audit.ts [--maps a,b] [--no-rounds]   -> reports/track/track-audit.md, exit 1 on FAIL.
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import type { BalloonType, Vec2 } from '../src/sim/types';
import { World, type Balloon } from '../src/sim/world';
import { BALLOONS, BALLOON_TYPES, BASE_SPEED, NON_BLIMP_TYPES } from '../src/sim/balloons';
import { speedMul } from '../src/sim/economy';
import { smooth, distToSeg } from '../src/sim/track';
import { AUTHORED, expandRound } from '../src/sim/rounds';
import { DATA, MAP_IDS } from './registry';

const EPS = 1e-6;
const STACK_DIST = 0.5;
const STACK_TICKS = 30;
/** Worst observed values (reported so a PASS is visibly meaningful). */
const worst = { off: 0, stepRatio: 0, maxStackTicks: 0 };

function arg(name: string) { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] ?? 'true' : undefined; }

/** Independent centreline: dense Catmull-Rom polyline from the map's control points (not the sim's resampled arrays). */
class Centreline {
  readonly pts: Vec2[];
  private hint = 0;
  constructor(control: Vec2[]) { this.pts = smooth(control, 24); }
  /** Distance to the polyline, searched around the last hit segment (balloons move forward), with a full scan fallback. */
  dist(x: number, y: number): number {
    const p = this.pts; const n = p.length - 1;
    let best = Infinity, bi = this.hint;
    const lo = Math.max(0, this.hint - 30), hi = Math.min(n, this.hint + 60);
    for (let i = lo; i < hi; i++) { const d = distToSeg(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]); if (d < best) { best = d; bi = i; } }
    if (best > 1) for (let i = 0; i < n; i++) { const d = distToSeg(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]); if (d < best) { best = d; bi = i; } }
    this.hint = bi;
    return best;
  }
  reset() { this.hint = 0; }
}

interface Issue { map: string; test: string; msg: string }
interface MapResult { map: string; tracks: number; checks: number; ticks: number; issues: Issue[]; notes: string[]; ms: number }

function sandbox(mapId: string): World {
  const w = new World({ mapId, difficulty: 'steady', mode: 'sandbox', seed: 7 }, DATA);
  w.emitEvents = false;
  return w;
}

function speedOf(w: World, b: Balloon) { return BASE_SPEED * BALLOONS[b.type].speed * speedMul(w.round); }

interface Tracked { b: Balloon; id: number; x: number; y: number; dist: number; type: BalloonType; cl: Centreline }

/** Movement invariants for every tracked balloon after `k` ticks since the previous sample. */
function checkMove(w: World, t: Tracked, k: number, tol: number, out: (msg: string) => void): boolean {
  const b = t.b;
  if (!b.alive || b.id !== t.id) return false; // popped / leaked (object may be pooled)
  const sp = speedOf(w, b) * k;
  const dd = b.dist - t.dist;
  if (dd < -EPS) out(`${b.type} #${b.id} moved backwards along track by ${(-dd).toFixed(3)} at tick ${w.tick}`);
  if (dd > sp * 1.01 + 1e-3) out(`${b.type} #${b.id} skipped ${dd.toFixed(3)} units in ${k} tick(s) (max ${(sp * 1.01).toFixed(3)}) at tick ${w.tick}`);
  const disp = Math.hypot(b.x - t.x, b.y - t.y);
  if (disp > sp * 1.01 + 1e-3) out(`${b.type} #${b.id} displaced ${disp.toFixed(3)} in ${k} tick(s) (max ${(sp * 1.01).toFixed(3)}) at tick ${w.tick}`);
  const off = t.cl.dist(b.x, b.y);
  if (off > worst.off) worst.off = off;
  if (sp > 0 && dd / sp > worst.stepRatio) worst.stepRatio = dd / sp;
  if (off > tol) out(`${b.type} #${b.id} is ${off.toFixed(2)} units off the centreline (max ${tol.toFixed(2)}) at tick ${w.tick}, pos (${b.x.toFixed(1)}, ${b.y.toFixed(1)})`);
  t.x = b.x; t.y = b.y; t.dist = b.dist;
  return true;
}

function auditMap(mapId: string, doRounds: boolean): MapResult {
  const t0 = performance.now();
  const map = DATA.maps[mapId];
  const res: MapResult = { map: mapId, tracks: map.tracks.length, checks: 0, ticks: 0, issues: [], notes: [], ms: 0 };
  const tol = map.trackWidth * 0.25;
  const add = (test: string) => { let n = 0; return (msg: string) => { if (n++ < 5) res.issues.push({ map: mapId, test, msg }); else if (n === 6) res.issues.push({ map: mapId, test, msg: '… (further issues suppressed)' }); }; };

  // 1) every balloon type alone on every track, at 1x and 3x sampling
  for (let ti = 0; ti < map.tracks.length; ti++) {
    for (const type of BALLOON_TYPES) for (const k of [1, 3]) {
      const w = sandbox(mapId);
      const cl = new Centreline(map.tracks[ti]);
      w.issue({ t: 'spawn', type, mods: {}, track: ti });
      w.step(); res.ticks++;
      const b = w.balloons[0];
      const out = add(`${type} track ${ti} ${k}x`);
      if (!b) { out('balloon did not spawn'); continue; }
      if (b.track !== ti) out(`spawned on track ${b.track}, expected ${ti}`);
      const t: Tracked = { b, id: b.id, x: b.x, y: b.y, dist: b.dist, type, cl };
      const leaks0 = w.stats.leaks;
      let guard = 0;
      while (guard++ < 200_000) {
        for (let s = 0; s < k; s++) { w.step(); res.ticks++; }
        res.checks++;
        if (!checkMove(w, t, k, tol, out)) break;
      }
      if (w.stats.leaks !== leaks0 + 1) out(`did not exit the track (leaks ${w.stats.leaks - leaks0}) after ${guard} samples`);
    }
  }

  // 2) children spawn on the track behind the parent and keep the invariants
  for (let ti = 0; ti < map.tracks.length; ti++) {
    for (const type of BALLOON_TYPES.filter((x) => BALLOONS[x].children.length)) {
      const w = sandbox(mapId);
      const out = add(`children of ${type} track ${ti}`);
      w.issue({ t: 'spawn', type, mods: {}, track: ti });
      w.step(); res.ticks++;
      const p = w.balloons.find((b) => b.type === type);
      // advance the parent to ~40% of its track so children have room behind it
      while (p && p.alive && p.progress < 0.4) { w.step(); res.ticks++; }
      if (!p || !p.alive) { out('parent not found'); continue; }
      const pd = p.dist, before = new Set(w.balloons.map((b) => b.id));
      w.damage(p, p.hp, 'normal', null, -1, true);
      const kids = w.balloons.filter((b) => b.alive && !before.has(b.id));
      const want = BALLOONS[type].children.reduce((s, c) => s + c.count, 0);
      if (kids.length !== want) out(`expected ${want} children, got ${kids.length}`);
      const spacing = BALLOONS[type].isBlimp ? 10 : 3.5;
      const tracked: Tracked[] = [];
      for (const c of kids) {
        if (c.track !== p.track) out(`child on track ${c.track}, parent on ${p.track}`);
        if (c.dist > pd + EPS) out(`child ${c.type} spawned ahead of its parent (${c.dist.toFixed(2)} > ${pd.toFixed(2)})`);
        if (c.dist < pd - spacing * (want - 1) - EPS) out(`child ${c.type} spawned ${(pd - c.dist).toFixed(1)} behind its parent (max ${spacing * (want - 1)})`);
        const cl = new Centreline(map.tracks[ti]);
        const off = cl.dist(c.x, c.y);
        if (off > tol) out(`child ${c.type} spawned ${off.toFixed(2)} off the centreline`);
        tracked.push({ b: c, id: c.id, x: c.x, y: c.y, dist: c.dist, type: c.type, cl });
      }
      let live = tracked.slice(), guard = 0;
      while (live.length && guard++ < 200_000) { w.step(); res.ticks++; res.checks += live.length; live = live.filter((t) => checkMove(w, t, 1, tol, out)); }
    }
  }

  // 3) mixed stream: no >= 3 balloons within 0.5 units for > 30 consecutive ticks
  const stackOut = add('stacking (spawn stream)');
  for (let ti = 0; ti < map.tracks.length; ti++) {
    const w = sandbox(mapId);
    const types: BalloonType[] = [...NON_BLIMP_TYPES, 'hauler', ...NON_BLIMP_TYPES.slice().reverse(), 'phantom'];
    let spawned = 0;
    const counter = new Map<number, number>();
    for (let tick = 0; tick < 100_000; tick++) {
      if (spawned < 160 && tick % 6 === 0) { w.issue({ t: 'spawn', type: types[spawned % types.length], mods: { camo: spawned % 5 === 0, regrow: spawned % 7 === 0 }, track: ti }); spawned++; }
      w.step(); res.ticks++;
      checkStack(w, counter, stackOut);
      if (spawned >= 160 && w.balloons.length === 0) break;
    }
  }

  // 4) authored rounds through the real spawner (same-tick spawns, multi-track alternation)
  if (doRounds) {
    const out = add('stacking (authored rounds)');
    // static check: same-tick spawns on the same track
    const sameTick: string[] = [];
    for (const def of AUTHORED) {
      const e = expandRound(def, map.tracks.length);
      const seen = new Map<string, number>();
      for (const x of e) { const k = x.tick + ':' + x.track; seen.set(k, (seen.get(k) ?? 0) + 1); }
      const worst = Math.max(0, ...seen.values());
      if (worst >= 3) sameTick.push(`r${def.round}×${worst}`);
    }
    if (sameTick.length) res.notes.push(`rounds spawning ≥ 3 balloons on the same tick and track: ${sameTick.slice(0, 20).join(', ')}${sameTick.length > 20 ? ' …' : ''}`);
    const w = sandbox(mapId);
    const counter = new Map<number, number>();
    for (let r = 1; r <= AUTHORED.length; r++) {
      w.issue({ t: 'start' });
      w.step(); res.ticks++;
      let guard = 0;
      while (w.roundActive && guard++ < 200_000) { w.step(); res.ticks++; checkStack(w, counter, (m) => out(`round ${r}: ${m}`)); }
    }
  }
  res.ms = performance.now() - t0;
  return res;
}

/** Count consecutive ticks each balloon spends in a cluster of >= 3 balloons within STACK_DIST of each other. */
function checkStack(w: World, counter: Map<number, number>, out: (m: string) => void) {
  const byTrack: Balloon[][] = w.tracks.map(() => []);
  for (const b of w.balloons) if (b.alive) byTrack[b.track].push(b);
  const inCluster = new Set<number>();
  for (const list of byTrack) {
    list.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i + 2 < list.length; i++) {
      const a = list[i], c = list[i + 2];
      if (c.dist - a.dist > STACK_DIST) continue;
      const b = list[i + 1];
      if (Math.hypot(a.x - b.x, a.y - b.y) <= STACK_DIST && Math.hypot(a.x - c.x, a.y - c.y) <= STACK_DIST && Math.hypot(b.x - c.x, b.y - c.y) <= STACK_DIST) {
        inCluster.add(a.id); inCluster.add(b.id); inCluster.add(c.id);
      }
    }
  }
  for (const id of [...counter.keys()]) if (!inCluster.has(id)) counter.delete(id);
  for (const id of inCluster) {
    const n = (counter.get(id) ?? 0) + 1;
    counter.set(id, n);
    if (n > worst.maxStackTicks) worst.maxStackTicks = n;
    if (n === STACK_TICKS + 1) {
      const b = w.balloons.find((x) => x.id === id)!;
      const near = w.balloons.filter((x) => x.track === b.track && Math.abs(x.dist - b.dist) <= STACK_DIST).map((x) => x.type);
      out(`balloons stacked for > ${STACK_TICKS} ticks at dist ${b.dist.toFixed(1)} (track ${b.track}, tick ${w.tick}): ${near.join(', ')}`);
    }
  }
}

function main() {
  const maps = (arg('maps') ?? MAP_IDS.join(',')).split(',');
  const doRounds = arg('no-rounds') === undefined;
  const results: MapResult[] = [];
  for (const m of maps) {
    const r = auditMap(m, doRounds);
    results.push(r);
    console.log(`${m}: ${r.issues.length ? 'FAIL' : 'PASS'} — ${r.checks} samples, ${r.ticks} ticks, ${(r.ms / 1000).toFixed(1)} s${r.issues.length ? ' — ' + r.issues.length + ' issues' : ''}`);
    for (const i of r.issues.slice(0, 6)) console.log(`   [${i.test}] ${i.msg}`);
  }
  const fail = results.some((r) => r.issues.length);
  const L: string[] = ['# Track audit', '', `Generated by \`npx tsx scripts/track-audit.ts\`. Overall: **${fail ? 'FAIL' : 'PASS'}**`, ''];
  L.push('Checks (sandbox mode, no defenders): every balloon type on every track at 1x (sampled every tick) and 3x (sampled every 3rd tick):',
    '- position within trackWidth × 0.25 of an independent Catmull-Rom centreline built from the map control points;',
    '- per-sample progress along the track in [0, speed × ticks × 1.01] and euclidean displacement ≤ speed × ticks × 1.01 (no skips, no backwards jitter);',
    '- every balloon exits (leaks) at the end of the track;',
    '- children (popped via `world.damage`) spawn on the parent\'s track, at or behind the parent (≤ spacing × (n−1)), and then obey the same invariants;',
    `- a mixed stream (160 spawns, every 6 ticks, camo/regrow mix) and all ${AUTHORED.length} authored rounds through the real round spawner never keep ≥ 3 balloons within ${STACK_DIST} units of each other for > ${STACK_TICKS} consecutive ticks.`, '');
  L.push(`Worst observed: centreline offset ${worst.off.toFixed(3)} units (limit trackWidth × 0.25 ≈ 5.5–6), progress per tick ${worst.stepRatio.toFixed(4)} × speed (limit 1.01), longest ≥3-balloon cluster ${worst.maxStackTicks} ticks (limit ${STACK_TICKS}).`, '');
  L.push('| map | tracks | result | samples checked | ticks simulated | time s | issues |', '|---|---|---|---|---|---|---|');
  for (const r of results) L.push(`| ${r.map} | ${r.tracks} | ${r.issues.length ? '**FAIL**' : 'PASS'} | ${r.checks} | ${r.ticks} | ${(r.ms / 1000).toFixed(1)} | ${r.issues.length} |`);
  L.push('');
  for (const r of results) {
    if (!r.issues.length && !r.notes.length) continue;
    L.push(`## ${r.map}`, '');
    for (const n of r.notes) L.push(`- note: ${n}`);
    for (const i of r.issues) L.push(`- [${i.test}] ${i.msg}`);
    L.push('');
  }
  mkdirSync('reports/track', { recursive: true });
  writeFileSync('reports/track/track-audit.md', L.join('\n'));
  console.log(`worst: offset ${worst.off.toFixed(3)}, step ratio ${worst.stepRatio.toFixed(4)}, cluster ticks ${worst.maxStackTicks}`);
  console.log(`track audit: ${fail ? 'FAIL' : 'PASS'} — reports/track/track-audit.md`);
  process.exit(fail ? 1 : 0);
}

main();
