// Balance sweep: every map x difficulty x strategy (parallel child processes) + singleTier2 sweep.
// Usage: npx tsx scripts/balance.ts [--maps a,b] [--difficulties breeze,steady] [--strategies balanced,economy] [--no-tier2] [--workers N] [--seed 1]
// Output: reports/balance/balance-report.md + balance-report.json
import { fork, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import type { BalloonType, Difficulty, SubMode } from '../src/sim/types';
import { DIFFICULTIES, popIncomeMilli, roundBonus } from '../src/sim/economy';
import { BALLOONS, rbeOf } from '../src/sim/balloons';
import { AUTHORED, roundRbe, roundDef } from '../src/sim/rounds';
import { runGame, type GameReport } from './headless-sim';
import { STRATEGY_NAMES, TIER2_COMBOS, strategiesFor } from './strategies';
import { DATA, MAP_IDS, DEFENDER_IDS } from './registry';

const SELF = fileURLToPath(import.meta.url);
const DIFFS: Difficulty[] = ['breeze', 'steady', 'brutal', 'nightmare'];
const JOB_WALL_MS = 240_000;

type Job =
  | { id: number; kind: 'game'; map: string; difficulty: Difficulty; strategy: string; seed: number; mode: SubMode }
  | { id: number; kind: 'tier2'; defId: string; combo: string; map: string; seed: number };

type Slim = Omit<GameReport, 'log' | 'summary'> & { summary?: undefined };
interface JobResult { id: number; ok: boolean; err?: string; report?: Slim; timeout?: boolean }

function runJob(j: Job): Slim {
  const r = j.kind === 'game'
    ? runGame({ map: j.map, difficulty: j.difficulty, mode: j.mode ?? 'standard', strategy: j.strategy, seed: j.seed, maxTicksPerRound: 60 * 60 * 10 })
    : runGame({ map: j.map, difficulty: 'steady', mode: 'sandbox', strategy: `singleTier2:${j.defId}:${j.combo}`, seed: j.seed, rounds: 80, stopOnLeak: true, heroId: null, maxTicksPerRound: 60 * 60 * 6 });
  const { log: _l, summary: _s, ...rest } = r;
  void _l; void _s;
  return rest;
}

// ---------------------------------------------------------------------------
// worker side
if (process.argv.includes('--worker')) {
  process.on('message', (j: Job) => {
    let res: JobResult;
    try { res = { id: j.id, ok: true, report: runJob(j) }; } catch (e) { res = { id: j.id, ok: false, err: String((e as Error)?.stack ?? e) }; }
    process.send!(res);
  });
} else {
  main().catch((e) => { console.error(e); process.exit(1); });
}

// ---------------------------------------------------------------------------
function arg(name: string): string | undefined {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : 'true') : undefined;
}

async function runPool(jobs: Job[], workers: number, onDone: (j: Job, r: JobResult, done: number) => void): Promise<Map<number, JobResult>> {
  const results = new Map<number, JobResult>();
  const queue = jobs.slice();
  let done = 0;
  await new Promise<void>((resolveAll) => {
    let active = 0;
    const spawn = () => {
      if (!queue.length) { if (active === 0) resolveAll(); return; }
      const child: ChildProcess = fork(SELF, ['--worker'], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      active++;
      let cur: Job | null = null; let timer: NodeJS.Timeout | null = null;
      const next = () => {
        cur = queue.shift() ?? null;
        if (!cur) { child.kill(); return; }
        timer = setTimeout(() => { // bounded runs: kill and respawn on wall-time overrun
          if (!cur) return;
          const j = cur; cur = null;
          const r: JobResult = { id: j.id, ok: false, timeout: true, err: `timeout after ${JOB_WALL_MS / 1000}s` };
          results.set(j.id, r); onDone(j, r, ++done);
          child.kill();
        }, JOB_WALL_MS);
        child.send(cur);
      };
      child.on('message', (r: JobResult) => {
        if (timer) clearTimeout(timer);
        if (cur) { results.set(r.id, r); onDone(cur, r, ++done); }
        next();
      });
      child.on('exit', () => {
        active--;
        if (timer) clearTimeout(timer);
        if (cur) { const j = cur; cur = null; const r: JobResult = { id: j.id, ok: false, err: 'worker exited' }; results.set(j.id, r); onDone(j, r, ++done); }
        if (queue.length) spawn(); else if (active === 0) resolveAll();
      });
      next();
    };
    for (let i = 0; i < Math.min(workers, jobs.length); i++) spawn();
  });
  return results;
}

// ---------------------------------------------------------------------------
const layerMemo = new Map<BalloonType, number>();
/** Number of layers (pops worth +1 cash each) in a balloon's full tree. */
function layers(t: BalloonType): number {
  const m = layerMemo.get(t); if (m !== undefined) return m;
  let n = 1; for (const c of BALLOONS[t].children) n += c.count * layers(c.type);
  layerMemo.set(t, n); return n;
}
function roundLayers(r: number): number { let n = 0; for (const g of roundDef(r).groups) n += g.count * layers(g.type); return n; }
/** Designed income for round r: bonus (100 + r) + pop cash for every layer in the round at that round's pop multiplier. */
export function expectedIncome(r: number, mapId?: string): number { return roundBonus(r, 'standard', mapId) + Math.floor((roundLayers(r) * popIncomeMilli(r, 'standard', mapId)) / 1000); }
function roundComp(r: number): string {
  return roundDef(r).groups.map((g) => `${g.count}${g.fortified ? 'F' : ''}${g.camo ? 'C' : ''}${g.regrow ? 'R' : ''} ${g.type}`).join(', ');
}
const median = (a: number[]) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const fmt = (n: number) => (Math.abs(n) >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n)));

async function main() {
  const t0 = performance.now();
  const maps = (arg('maps') ?? MAP_IDS.join(',')).split(',');
  const diffs = (arg('difficulties') ?? DIFFS.join(',')).split(',') as Difficulty[];
  const strats = (arg('strategies') ?? STRATEGY_NAMES.join(',')).split(',');
  const seed = Number(arg('seed') ?? 1);
  const mode = (arg('mode') ?? 'standard') as SubMode;
  const tier2 = arg('no-tier2') === undefined && mode === 'standard';
  const workers = Number(arg('workers') ?? Math.max(1, Math.min(cpus().length - 1, 15)));
  const jobs: Job[] = [];
  let id = 0;
  // tier2 jobs first-ish are short; interleave long games first for better packing
  for (const d of ['nightmare', 'brutal', 'steady', 'breeze'] as Difficulty[]) if (diffs.includes(d)) for (const m of maps) for (const s of strats) if (strategiesFor(d).includes(s)) jobs.push({ id: id++, kind: 'game', map: m, difficulty: d, strategy: s, seed, mode });
  if (tier2) for (const def of DEFENDER_IDS) for (const c of TIER2_COMBOS) jobs.push({ id: id++, kind: 'tier2', defId: def, combo: c.join('-'), map: 'picnic-park', seed });
  console.log(`balance: ${jobs.length} jobs on ${workers} workers`);
  const results = await runPool(jobs, workers, (j, r, done) => {
    const rep = r.report;
    const what = j.kind === 'game' ? `${j.strategy}@${j.map}/${j.difficulty}` : `tier2 ${j.defId} ${j.combo}`;
    const res = !r.ok ? `ERROR ${r.err?.split('\n')[0]}` : j.kind === 'game' ? `${rep!.won ? 'WON' : 'lost r' + rep!.defeatRound}${rep!.stuck ? ' STUCK' : ''} reached ${rep!.roundsReached}` : `first leak ${rep!.firstLeakRound ?? 'none'}`;
    console.log(`[${String(done).padStart(3)}/${jobs.length}] ${what}: ${res} (${((rep?.wallMs ?? 0) / 1000).toFixed(1)}s, ${fmt(rep?.ticksPerSec ?? 0)} t/s)`);
  });
  const wall = performance.now() - t0;
  const md = buildReport(jobs, results, { maps, diffs, strats, seed, wall, workers, tier2 });
  const dir = mode === 'standard' ? 'reports/balance' : `reports/balance-${mode}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/balance-report.md`, (mode === 'standard' ? '' : `> Mode: **${mode}**\n\n`) + md.text);
  writeFileSync(`${dir}/balance-report.json`, JSON.stringify(md.json, null, 1));
  console.log(md.summaryLines.join('\n'));
  console.log(`wrote ${dir}/balance-report.md (+ .json) in ${(wall / 1000).toFixed(1)} s`);
}

interface Ctx { maps: string[]; diffs: Difficulty[]; strats: string[]; seed: number; wall: number; workers: number; tier2: boolean }

function buildReport(jobs: Job[], results: Map<number, JobResult>, ctx: Ctx) {
  const L: string[] = [];
  const recs: string[] = [];
  const games = jobs.filter((j): j is Extract<Job, { kind: 'game' }> => j.kind === 'game').map((j) => ({ j, r: results.get(j.id) }));
  const rep = (m: string, d: Difficulty, s: string) => games.find((g) => g.j.map === m && g.j.difficulty === d && g.j.strategy === s)?.r?.report;
  const errors = [...results.values()].filter((r) => !r.ok);
  let totalTicks = 0, totalMs = 0;
  for (const r of results.values()) if (r.report) { totalTicks += r.report.ticks; totalMs += r.report.wallMs; }

  L.push('# Popfront balance report', '');
  L.push(`Generated by \`npx tsx scripts/balance.ts\` — seed ${ctx.seed}, ${jobs.length} runs on ${ctx.workers} workers, wall ${(ctx.wall / 1000).toFixed(1)} s, sim throughput ${fmt(totalTicks / Math.max(1, totalMs / 1000))} ticks/s per worker (${fmt(totalTicks)} ticks total).`, '');
  L.push('Strategies (scripts/strategies.ts) are scripted build orders that only issue real Commands; "survived round r" = still alive at the end of round r. Income = pop cash + end-of-round bonus (Fruit Orchard / ability cash excluded, as recorded by `world.stats.incomePerRound`).', '');

  // ---- criterion 1: every authored round beaten by >= 1 strategy per map x difficulty
  const crit1: { map: string; diff: Difficulty; firstUnbeaten: number | null }[] = [];
  const hardRounds: { diff: Difficulty; map: string; round: number; rbe: number; leakedMed: number; cashMed: number; played: number }[] = [];
  for (const d of ctx.diffs) for (const m of ctx.maps) {
    const last = DIFFICULTIES[d].lastRound;
    let firstUnbeaten: number | null = null;
    for (let r = 1; r <= Math.min(last, AUTHORED.length); r++) {
      const reps = ctx.strats.map((s) => rep(m, d, s)).filter((x): x is Slim => !!x);
      const surv = reps.filter((x) => x.roundsReached >= r).length;
      if (surv === 0) {
        firstUnbeaten = r;
        const played = reps.filter((x) => x.rounds.some((rr) => rr.round === r));
        const leaked = played.map((x) => x.rounds.find((rr) => rr.round === r)!.rbeLeaked);
        const cash = played.map((x) => x.rounds.find((rr) => rr.round === r - 1)?.cash ?? 0);
        hardRounds.push({ diff: d, map: m, round: r, rbe: roundRbe(roundDef(r)), leakedMed: median(leaked), cashMed: median(cash), played: played.length });
        break;
      }
    }
    crit1.push({ map: m, diff: d, firstUnbeaten });
  }
  const c1Pass = crit1.every((c) => c.firstUnbeaten === null);

  // ---- criterion 2: income bounds
  const ratios = new Map<number, number[]>();
  for (const g of games) {
    const r = g.r?.report; if (!r) continue;
    for (const rr of r.rounds) {
      if (rr.round < 1 || rr.round > AUTHORED.length || rr.leaks > 0 || rr.lives <= 0 || rr.income <= 0) continue;
      const e = expectedIncome(rr.round, r.map);
      (ratios.get(rr.round) ?? ratios.set(rr.round, []).get(rr.round)!).push(rr.income / e);
    }
  }
  const incomeFlags: { round: number; med: number; min: number; max: number; expected: number; n: number }[] = [];
  const incomeRows: string[] = [];
  for (let r = 1; r <= AUTHORED.length; r++) {
    const a = ratios.get(r); if (!a || !a.length) continue;
    const med = median(a), mn = Math.min(...a), mx = Math.max(...a);
    const row = { round: r, med, min: mn, max: mx, expected: expectedIncome(r), n: a.length };
    if (med < 0.5 || med > 2) incomeFlags.push(row);
    incomeRows.push(`| ${r} | ${row.expected} | ${med.toFixed(2)} | ${mn.toFixed(2)} | ${mx.toFixed(2)} | ${a.length} |${med < 0.5 || med > 2 ? ' **OUT** |' : ' |'}`);
  }
  const c2Pass = incomeFlags.length === 0;

  // ---- criterion 3: singleTier2
  const t2: { defId: string; combos: { combo: string; firstLeak: number | null; err?: string }[]; best: number | null; bestCombo: string }[] = [];
  if (ctx.tier2) for (const def of DEFENDER_IDS) {
    const combos = jobs.filter((j): j is Extract<Job, { kind: 'tier2' }> => j.kind === 'tier2' && j.defId === def).map((j) => {
      const r = results.get(j.id);
      if (!r?.ok || !r.report) return { combo: j.combo, firstLeak: -1, err: r?.err ?? 'missing' };
      return { combo: j.combo, firstLeak: r.report.firstLeakRound };
    });
    let best: number | null = 0, bestCombo = '';
    for (const c of combos) { const v = c.firstLeak === null ? Infinity : c.firstLeak; if (v > (best === null ? Infinity : best)) { best = c.firstLeak; bestCombo = c.combo; } }
    t2.push({ defId: def, combos, best, bestCombo });
  }
  const c3Fail = t2.filter((t) => t.best === null || (t.best !== -1 && t.best! > 80));
  const c3Pass = ctx.tier2 ? c3Fail.length === 0 : true;

  // ---- summary
  const summaryLines = [
    `Criterion 1 — every authored round beaten by >= 1 strategy on each map x difficulty: ${c1Pass ? 'PASS' : 'FAIL'} (${crit1.filter((c) => c.firstUnbeaten === null).length}/${crit1.length} map-difficulty pairs fully beaten)`,
    `Criterion 2 — round income within 0.5x..2x of design (100 + r + layers x pop multiplier): ${c2Pass ? 'PASS' : 'FAIL'} (${incomeFlags.length} rounds out of bounds)`,
    ctx.tier2 ? `Criterion 3 — no single <=tier-2 defender beats round 80 (unlimited cash, zero leaks): ${c3Pass ? 'PASS' : 'FAIL'}${c3Fail.length ? ' — ' + c3Fail.map((t) => t.defId).join(', ') : ''}` : 'Criterion 3 — skipped (--no-tier2)',
    `Runs with errors/timeouts: ${errors.length}`,
  ];
  L.push('## Summary', '');
  for (const s of summaryLines) L.push('- ' + s.replace(/: (PASS|FAIL)/, ': **$1**'));
  L.push('');

  // ---- results table
  L.push('## Results per map / difficulty / strategy', '');
  L.push('| map | difficulty | strategy | hero | reached | won | lives | first leak | total income | cash at end | ticks/s | wall s |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const m of ctx.maps) for (const d of ctx.diffs) for (const s of ctx.strats) {
    const g = games.find((x) => x.j.map === m && x.j.difficulty === d && x.j.strategy === s);
    const r = g?.r?.report;
    if (!g) continue; // strategy not run on this difficulty (Nightmare specialists)
    if (!r) { L.push(`| ${m} | ${d} | ${s} | | ERROR: ${(g?.r?.err ?? 'missing').split('\n')[0]} | | | | | | | |`); continue; }
    L.push(`| ${m} | ${d} | ${s} | ${r.heroId ?? '-'} | ${r.roundsReached}${r.stuck ? ' (stuck)' : ''} | ${r.won ? '**yes**' : 'no'} | ${r.lives}/${r.startLives} | ${r.firstLeakRound ?? '-'} | ${fmt(r.totalIncome)} | ${fmt(r.cashPerRound[r.cashPerRound.length - 1] ?? 0)} | ${fmt(r.ticksPerSec)} | ${(r.wallMs / 1000).toFixed(1)} |`);
  }
  L.push('');

  // ---- per round survivors
  L.push('## Survivors per round', '');
  L.push(`One character per round (1..last round): number of strategies alive (5 core builds; 7 on Nightmare incl. the two specialists) at the end of that round; \`.\` = none.`, '');
  for (const d of ctx.diffs) {
    L.push(`### ${DIFFICULTIES[d].name} (last round ${DIFFICULTIES[d].lastRound})`, '', '```');
    L.push('round            ' + Array.from({ length: DIFFICULTIES[d].lastRound }, (_, i) => ((i + 1) % 10 === 0 ? String(((i + 1) / 10) % 10) : ' ')).join(''));
    for (const m of ctx.maps) {
      let s = '';
      for (let r = 1; r <= DIFFICULTIES[d].lastRound; r++) {
        const n = ctx.strats.map((st) => rep(m, d, st)).filter((x) => x && x.roundsReached >= r).length;
        s += n ? String(n) : '.';
      }
      L.push(m.padEnd(17) + s);
    }
    L.push('```', '');
  }

  // ---- unbeaten rounds
  L.push('## Rounds no strategy survives', '');
  if (!hardRounds.length) L.push('None — every authored round was beaten by at least one strategy on every map and difficulty.', '');
  else {
    L.push('First round on each map/difficulty where all strategies are dead (later rounds were not reached). `leaked` = median RBE leaked in that round by the strategies that played it; `cash` = median cash in hand at the start of the round.', '');
    L.push('| difficulty | map | round | composition | round RBE | median leaked RBE | leaked % | median cash | strategies that played it |');
    L.push('|---|---|---|---|---|---|---|---|---|');
    for (const h of hardRounds) L.push(`| ${h.diff} | ${h.map} | ${h.round} | ${roundComp(h.round)} | ${fmt(h.rbe)} | ${fmt(h.leakedMed)} | ${h.rbe ? ((100 * h.leakedMed) / h.rbe).toFixed(0) : '-'}% | ${fmt(h.cashMed)} | ${h.played} |`);
    L.push('');
    // walls: rounds that kill many runs
    const deaths = new Map<number, string[]>();
    for (const g of games) { const r = g.r?.report; if (r?.defeatRound) (deaths.get(r.defeatRound) ?? deaths.set(r.defeatRound, []).get(r.defeatRound)!).push(`${g.j.strategy}@${g.j.map}/${g.j.difficulty}`); }
    const walls = [...deaths.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 12);
    L.push('### Killer rounds (where runs died)', '', '| round | deaths | RBE | composition | examples |', '|---|---|---|---|---|');
    for (const [r, list] of walls) L.push(`| ${r} | ${list.length} | ${fmt(roundRbe(roundDef(r)))} | ${roundComp(r)} | ${list.slice(0, 4).join(', ')}${list.length > 4 ? ', …' : ''} |`);
    L.push('');
    for (const [r, list] of walls.slice(0, 5)) {
      const leaked = games.map((g) => g.r?.report?.rounds.find((x) => x.round === r)).filter((x) => x && x.rbeLeaked > 0).map((x) => x!.rbeLeaked);
      recs.push(`Round ${r} (${roundComp(r)}; RBE ${fmt(roundRbe(roundDef(r)))}) ends ${list.length} runs; median leak there ${fmt(median(leaked))} RBE. Consider thinning it or smoothing the ramp before it.`);
    }
  }

  // ---- income
  L.push('## Income vs design bounds', '');
  L.push('Expected income for round r = 100 + r (bonus) + layers(r) × pop multiplier (1.0 ≤ r50, 0.5 ≤ r60, 0.25 ≤ r85, 0.15 ≤ r100), both scaled by the per-map MAP_ECONOMY incomeMul (src/sim/economy.ts), where layers(r) = number of balloon layers in the round (each popped layer pays once). Ratio = actual / expected, over clean (no-leak) rounds of all runs; bounds 0.5–2.0. Regrow layers can push the ratio above 1.', '');
  if (incomeFlags.length) {
    L.push('Out-of-bounds rounds: ' + incomeFlags.map((f) => `r${f.round} (median ${f.med.toFixed(2)})`).join(', '), '');
    for (const f of incomeFlags) recs.push(`Income round ${f.round}: median ratio ${f.med.toFixed(2)} of design (${f.expected}). ${f.med > 2 ? 'Likely regrow farming — cap regrow pop cash or lower the round\'s regrow count.' : 'Pop cash too low — check pop multipliers / round content.'}`);
  }
  L.push('<details><summary>Per-round income table</summary>', '', '| round | expected | median ratio | min | max | samples | |', '|---|---|---|---|---|---|---|', ...incomeRows, '', '</details>', '');

  // ---- tier 2
  if (ctx.tier2) {
    L.push('## Single tier-2 defender test (picnic-park, sandbox, unlimited cash, exactly one defender)', '');
    L.push('First round with any leak for each ≤2/≤2 crosspath (best spot by track coverage). Must be ≤ 80 for every defender.', '');
    L.push('| defender | ' + TIER2_COMBOS.map((c) => c.join('-')).join(' | ') + ' | best | verdict |', '|---|' + TIER2_COMBOS.map(() => '---|').join('') + '---|---|');
    for (const t of t2) {
      const cells = t.combos.map((c) => (c.err ? 'ERR' : c.firstLeak === null ? '**none**' : String(c.firstLeak)));
      const verdict = t.best === null || (t.best ?? 0) > 80 ? '**FAIL (beats r80)**' : 'ok';
      L.push(`| ${t.defId} | ${cells.join(' | ')} | ${t.bestCombo} → ${t.best ?? 'none'} | ${verdict} |`);
    }
    L.push('');
    const strongT2 = t2.filter((t) => t.best !== null && t.best >= 25).map((t) => `${t.defId} (${t.bestCombo} clean to r${(t.best ?? 1) - 1})`);
    if (strongT2.length) recs.push(`Strongest cheap setups (single ≤tier-2 defender clean through ≥ r24): ${strongT2.join(', ')} — fine for the r80 rule, but they dominate early game.`);
    const weakT2 = t2.filter((t) => t.best !== null && t.best <= 3 && !['fruitOrchard', 'outpost'].includes(t.defId)).map((t) => `${t.defId} (best ${t.bestCombo}: leaks r${t.best})`);
    if (weakT2.length) recs.push(`Very weak at ≤tier-2 on its own (leaks by round 3 even at 2/2): ${weakT2.join(', ')}.`);
  }

  // ---- defender efficiency
  const agg = new Map<string, { pops: number; spent: number; runs: number; hero: boolean }>();
  for (const g of games) {
    const r = g.r?.report; if (!r) continue;
    for (const d of r.defenders) {
      const a = agg.get(d.defId) ?? { pops: 0, spent: 0, runs: 0, hero: !DATA.defenders[d.defId] };
      a.pops += d.pops; a.spent += d.spent; a.runs++; agg.set(d.defId, a);
    }
  }
  const eff = [...agg.entries()].filter(([, a]) => !a.hero && a.spent > 0).map(([k, a]) => ({ k, ...a, ppk: (a.pops * 1000) / a.spent }));
  const medEff = median(eff.filter((e) => !['fruitOrchard', 'outpost'].includes(e.k)).map((e) => e.ppk));
  eff.sort((a, b) => b.ppk - a.ppk);
  L.push('## Defender efficiency in strategy runs', '');
  L.push(`Pops per $1000 spent (all strategy runs pooled; defenders still alive at the end of each run). Median ${medEff.toFixed(0)}. Support (orchard/outpost) produce no pops by design.`, '');
  L.push('| defender | placements | total spent | total pops | pops / $1000 | vs median |', '|---|---|---|---|---|---|');
  for (const e of eff) L.push(`| ${e.k} | ${e.runs} | ${fmt(e.spent)} | ${fmt(e.pops)} | ${e.ppk.toFixed(0)} | ${(e.ppk / medEff).toFixed(2)}× |`);
  const heroes = [...agg.entries()].filter(([, a]) => a.hero);
  if (heroes.length) {
    L.push('', '| hero | runs | total pops | share of all pops in those runs |', '|---|---|---|---|');
    for (const [k, a] of heroes) {
      let all = 0; for (const g of games) { const r = g.r?.report; if (r && r.defenders.some((d) => d.defId === k)) all += r.defenders.reduce((s, d) => s + d.pops, 0); }
      L.push(`| ${k} | ${a.runs} | ${fmt(a.pops)} | ${((100 * a.pops) / Math.max(1, all)).toFixed(0)}% |`);
      if (a.pops / Math.max(1, all) > 0.4) recs.push(`Hero ${k} accounts for ${((100 * a.pops) / all).toFixed(0)}% of all pops in runs that use it — far above its price; tone down its high-level bonuses.`);
    }
  }
  L.push('');
  for (const e of eff) {
    if (['fruitOrchard', 'outpost'].includes(e.k)) continue;
    if (e.ppk > medEff * 3) recs.push(`${e.k} over-performs: ${e.ppk.toFixed(0)} pops/$1000 (${(e.ppk / medEff).toFixed(1)}× median).`);
    if (e.ppk < medEff / 3) recs.push(`${e.k} under-performs: ${e.ppk.toFixed(0)} pops/$1000 (${(e.ppk / medEff).toFixed(2)}× median) — check its upgrade costs vs effect.`);
  }

  // ---- strategies
  const stratRows = ctx.strats.map((s) => {
    const rs = games.filter((g) => g.j.strategy === s).map((g) => g.r?.report).filter((x): x is Slim => !!x);
    return { s, wins: rs.filter((r) => r.won).length, n: rs.length, med: median(rs.map((r) => r.roundsReached)) };
  });
  L.push('## Strategy overview', '', '| strategy | wins | median round reached |', '|---|---|---|');
  for (const r of stratRows) L.push(`| ${r.s} | ${r.wins}/${r.n} | ${r.med} |`);
  L.push('');
  for (const d of ctx.diffs) {
    const played = ctx.maps.flatMap((m) => ctx.strats.map((s) => rep(m, d, s)).filter((x): x is Slim => !!x));
    const reach = played.map((x) => x.roundsReached);
    const wins = played.filter((x) => x.won).length;
    recs.push(`${DIFFICULTIES[d].name}: ${wins}/${reach.length} runs won; median round reached ${median(reach)}.`);
  }
  for (const h of hardRounds) recs.push(`${DIFFICULTIES[h.diff].name} / ${h.map}: nobody survives round ${h.round} (${roundComp(h.round)}; RBE ${fmt(h.rbe)}); median leak ${fmt(h.leakedMed)} RBE (${h.rbe ? ((100 * h.leakedMed) / h.rbe).toFixed(0) : '-'}% of the round) with median ${fmt(h.cashMed)} cash unspent.`);

  L.push('## Recommendations', '');
  for (const r of recs) L.push('- ' + r);
  L.push('');
  if (errors.length) { L.push('## Errors', ''); for (const e of errors) L.push('- job ' + e.id + ': ' + (e.err ?? '').split('\n').slice(0, 3).join(' / ')); L.push(''); }

  const json = {
    generated: { seed: ctx.seed, wallMs: ctx.wall, workers: ctx.workers },
    criteria: { allRoundsBeaten: c1Pass, incomeInBounds: c2Pass, noSingleTier2BeatsR80: c3Pass },
    firstUnbeaten: crit1, hardRounds, incomeFlags, tier2: t2, efficiency: eff, recommendations: recs,
    runs: games.map((g) => ({ map: g.j.map, difficulty: g.j.difficulty, strategy: g.j.strategy, ok: g.r?.ok ?? false, err: g.r?.err, report: g.r?.report })),
  };
  void rbeOf;
  return { text: L.join('\n'), json, summaryLines };
}
