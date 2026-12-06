// Headless round simulator (no rendering, events off). Runs a scripted strategy as fast as the sim allows.
// CLI: npx tsx scripts/headless-sim.ts --map picnic-park --difficulty steady --mode standard --strategy balanced --seed 1 [--rounds 100] [--log out.json] [--quiet]
//      --strategy singleTier2:<defId>        (sandbox; tries 2-2-0, 2-0-2, 0-2-2 and reports the best)
//      --strategy singleTier2:<defId>:2-0-2  (one specific crosspath)
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { World } from '../src/sim/world';
import type { Difficulty, GameConfig, InputLog, SubMode } from '../src/sim/types';
import { DIFFICULTIES, mapEconomy, startCash } from '../src/sim/economy';
import { DATA } from './registry';
import { createStrategy, strategyHero, parseSingleTier2, TIER2_COMBOS } from './strategies';

export interface RunOptions {
  map: string;
  difficulty: Difficulty;
  mode: SubMode;
  strategy: string;
  seed: number;
  /** Last round to play (default: the difficulty's last round). */
  rounds?: number;
  /** Stop at the end of the first round that leaked anything (used by singleTier2). */
  stopOnLeak?: boolean;
  /** Tick budget per round before the run is aborted as "stuck" (default 60 s * 60 min = 216000). */
  maxTicksPerRound?: number;
  /** Override hero (null = none). */
  heroId?: string | null;
  /** Print a line per round. */
  verbose?: boolean;
  /** Return the input log in the report. */
  keepLog?: boolean;
}

export interface RoundRecord {
  round: number; cash: number; lives: number; rbeLeaked: number; leaks: number; income: number; ticks: number; ms: number;
}

export interface GameReport {
  map: string; difficulty: Difficulty; mode: SubMode; strategy: string; seed: number; heroId: string | null;
  /** Highest round completed (alive at its end). */
  roundsReached: number;
  /** Round in which the game was lost (null = not lost). */
  defeatRound: number | null;
  /** First round where anything leaked (null = never). */
  firstLeakRound: number | null;
  won: boolean;
  stuck: boolean;
  lives: number; startLives: number;
  cashPerRound: number[]; incomePerRound: number[]; leaksPerRound: number[]; rbeLeakedPerRound: number[];
  rounds: RoundRecord[];
  totalIncome: number;
  finalHash: string;
  summary: ReturnType<World['summary']>;
  popsByDef: Record<string, number>;
  spentByDef: Record<string, number>;
  defenders: { defId: string; tiers: string; pops: number; spent: number }[];
  ticks: number; wallMs: number; ticksPerSec: number;
  log?: InputLog;
}

export function makeWorld(cfg: GameConfig): World {
  const w = new World(cfg, DATA);
  w.emitEvents = false;
  return w;
}

export function runGame(opts: RunOptions): GameReport {
  const t0 = performance.now();
  const heroId = opts.heroId !== undefined ? opts.heroId : strategyHero(opts.strategy);
  const cfg: GameConfig = { mapId: opts.map, difficulty: opts.difficulty, mode: opts.mode, seed: opts.seed, heroId };
  const world = makeWorld(cfg);
  const strat = createStrategy(opts.strategy, world);
  const lastRound = Math.min(opts.rounds ?? DIFFICULTIES[opts.difficulty].lastRound, opts.mode === 'sandbox' ? 10_000 : DIFFICULTIES[opts.difficulty].lastRound);
  const maxTicksPerRound = opts.maxTicksPerRound ?? 216_000;
  let rbeMark = 0, leakMark = 0;
  // Per-map economy (MAP_ECONOMY in economy.ts). Until world.ts passes mapId to startCash/roundBonus/popIncomeMilli,
  // emulate it here: start-cash top-up now, and (incomeMul - 1) x round income added between rounds.
  // Auto-detected: if the world already started with the map's start cash, the engine applies it and nothing is emulated.
  const econ = mapEconomy(opts.map);
  const emulateEcon = opts.mode !== 'sandbox' && (econ.incomeMul !== 1 || econ.startCashBonus !== 0) && world.cash === startCash(opts.mode, undefined);
  if (emulateEcon) world.cash += opts.mode === 'halfCash' ? econ.startCashBonus >> 1 : econ.startCashBonus;

  const rounds: RoundRecord[] = [];
  let firstLeak: number | null = null, defeatRound: number | null = null, stuck = false;
  let roundStartTick = 0, roundT = performance.now();
  let recorded = 0;
  const record = (r: number) => {
    const now = performance.now();
    const roundRbe = world.stats.rbeLeaked - rbeMark, roundLeaks = world.stats.leaks - leakMark;
    if (emulateEcon && world.state !== 'defeat' && world.stats.incomePerRound[r] !== undefined) {
      const extra = Math.round(world.stats.incomePerRound[r] * (econ.incomeMul - 1));
      world.cash += extra; world.stats.incomePerRound[r] += extra;
    }
    rounds.push({ round: r, cash: world.cash, lives: world.lives, rbeLeaked: roundRbe, leaks: roundLeaks, income: world.stats.incomePerRound[r] ?? 0, ticks: world.tick - roundStartTick, ms: now - roundT });
    if (roundLeaks > 0 && firstLeak === null) firstLeak = r;
    if (opts.verbose) {
      const rr = rounds[rounds.length - 1];
      console.log(`round ${String(r).padStart(3)}  cash ${String(rr.cash).padStart(7)}  lives ${String(rr.lives).padStart(6)}  leakedRBE ${String(rr.rbeLeaked).padStart(6)}  income ${String(rr.income).padStart(5)}  ticks ${String(rr.ticks).padStart(6)}  ${rr.ms.toFixed(0).padStart(5)} ms  [${strat.progress()}]`);
    }
    recorded = r;
    rbeMark = world.stats.rbeLeaked; leakMark = world.stats.leaks;
  };

  for (;;) {
    if (world.state === 'defeat') { defeatRound = world.round; record(world.round); break; }
    if (!world.roundActive) {
      if (world.round > recorded) {
        record(world.round);
        if (opts.stopOnLeak && firstLeak !== null) break;
      }
      if (world.state === 'won' || world.round >= lastRound) break;
      for (let k = 0; k < 60; k++) { if (strat.act(world, true) === 0) break; world.step(); }
      world.issue({ t: 'start' });
      roundStartTick = world.tick; roundT = performance.now();
    }
    world.step();
    if (world.tick % strat.interval === 0) strat.act(world, false);
    if (world.tick - roundStartTick > maxTicksPerRound) { stuck = true; record(world.round); break; }
  }

  const wallMs = performance.now() - t0;
  const spentByDef: Record<string, number> = {};
  for (const d of world.defenders) spentByDef[d.defId] = (spentByDef[d.defId] ?? 0) + d.spent;
  const roundsReached = defeatRound !== null ? defeatRound - 1 : stuck ? world.round - 1 : world.round;
  const incomePerRound = rounds.map((r) => r.income);
  return {
    map: opts.map, difficulty: opts.difficulty, mode: opts.mode, strategy: opts.strategy, seed: opts.seed, heroId,
    roundsReached, defeatRound, firstLeakRound: firstLeak, won: world.won, stuck,
    lives: world.lives, startLives: world.startLivesValue,
    cashPerRound: rounds.map((r) => r.cash), incomePerRound, leaksPerRound: rounds.map((r) => r.leaks), rbeLeakedPerRound: rounds.map((r) => r.rbeLeaked),
    rounds,
    totalIncome: incomePerRound.reduce((a, b) => a + b, 0),
    finalHash: world.hash(), summary: world.summary(),
    popsByDef: { ...world.stats.popsByDef }, spentByDef,
    defenders: world.defenders.map((d) => ({ defId: d.defId, tiers: d.isHero ? `L${d.level}` : d.tiers.join('-'), pops: d.pops, spent: d.spent })),
    ticks: world.tick, wallMs, ticksPerSec: world.tick / Math.max(1e-6, wallMs / 1000),
    log: opts.keepLog ? world.exportLog() : undefined,
  };
}

export interface Tier2Result { defId: string; best: string; bestFirstLeak: number | null; combos: { combo: string; firstLeakRound: number | null; roundsClean: number; ticksPerSec: number }[] }

/** Unlimited-cash test: exactly one defender with a ≤2/≤2 crosspath; reports the first round with any leak (null = clean through `rounds`). */
export function runSingleTier2(defId: string, map = 'picnic-park', rounds = 80, seed = 1, combos = TIER2_COMBOS): Tier2Result {
  const out: Tier2Result = { defId, best: '', bestFirstLeak: 0, combos: [] };
  let bestScore = -1;
  for (const c of combos) {
    const combo = c.join('-');
    const rep = runGame({ map, difficulty: 'steady', mode: 'sandbox', strategy: `singleTier2:${defId}:${combo}`, seed, rounds, stopOnLeak: true, heroId: null, maxTicksPerRound: 60 * 60 * 6 });
    const fl = rep.firstLeakRound;
    const clean = fl === null ? rep.roundsReached : fl - 1;
    out.combos.push({ combo, firstLeakRound: fl, roundsClean: clean, ticksPerSec: rep.ticksPerSec });
    if (clean > bestScore) { bestScore = clean; out.best = combo; out.bestFirstLeak = fl; }
  }
  return out;
}

// ---------------------------------------------------------------------------
function parseArgs(argv: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true'; o[k] = v; }
  }
  return o;
}

function main() {
  const a = parseArgs(process.argv.slice(2));
  const map = a.map ?? 'picnic-park';
  const strategy = a.strategy ?? 'balanced';
  const seed = Number(a.seed ?? 1);
  const st2 = parseSingleTier2(strategy);
  if (st2 && !st2.combo) {
    const r = runSingleTier2(st2.defId, map, Number(a.rounds ?? 80), seed);
    for (const c of r.combos) console.log(`${st2.defId} ${c.combo}: first leak ${c.firstLeakRound ?? 'none'} (clean through ${c.roundsClean}) ${c.ticksPerSec.toFixed(0)} ticks/s`);
    console.log(`best ${r.best}: first leak round ${r.bestFirstLeak ?? 'none'}`);
    return;
  }
  const rep = runGame({
    map, difficulty: (a.difficulty ?? 'steady') as Difficulty, mode: (a.mode ?? (st2 ? 'sandbox' : 'standard')) as SubMode, strategy, seed,
    rounds: a.rounds ? Number(a.rounds) : undefined, verbose: a.quiet !== 'true', keepLog: !!a.log, stopOnLeak: !!st2,
    heroId: a.hero ? (a.hero === 'none' ? null : a.hero) : undefined,
  });
  console.log('---');
  console.log(`${rep.strategy} on ${rep.map} (${rep.difficulty}/${rep.mode}, seed ${rep.seed}, hero ${rep.heroId ?? 'none'})`);
  console.log(`result: ${rep.won ? 'VICTORY' : rep.defeatRound !== null ? `DEFEAT in round ${rep.defeatRound}` : rep.stuck ? 'STUCK (tick budget)' : 'stopped'}; rounds reached ${rep.roundsReached}; lives ${rep.lives}/${rep.startLives}; first leak ${rep.firstLeakRound ?? 'none'}`);
  console.log(`total income (pops + round bonus) ${rep.totalIncome}; cash ${rep.summary.cash}; pops ${rep.summary.pops}`);
  console.log(`defenders: ${rep.defenders.map((d) => `${d.defId}[${d.tiers}]`).join(' ')}`);
  console.log(`hash ${rep.finalHash}; ${rep.ticks} ticks in ${(rep.wallMs / 1000).toFixed(2)} s = ${rep.ticksPerSec.toFixed(0)} ticks/s (${(rep.ticksPerSec / 60).toFixed(0)}x real time)`);
  if (a.log && rep.log) {
    const p = resolve(a.log);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(rep.log));
    console.log(`input log saved to ${p} (${rep.log.commands.length} commands)`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
