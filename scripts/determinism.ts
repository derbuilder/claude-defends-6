// Determinism check: the same game run twice, and the recorded InputLog replayed into a fresh World, must end identically.
// Usage: npx tsx scripts/determinism.ts [--map picnic-park] [--difficulty brutal] [--strategy magicCore] [--seed 1] [--rounds 100]
// Writes reports/determinism/log-picnic-brutal.json (InputLog) and reports/determinism/expected.json (final summary).
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import type { Difficulty, InputLog } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { runGame, makeWorld, type GameReport } from './headless-sim';

export type Summary = ReturnType<World['summary']>;

/**
 * Replay an InputLog into a fresh World: before the step of tick T, issue every command logged at tick T
 * (commands are applied at the start of the next step, exactly as recorded), then step until endTick.
 */
export function replayLog(log: InputLog): World {
  const w = makeWorld(log.config);
  let i = 0;
  const cmds = log.commands;
  while (w.tick < log.endTick) {
    while (i < cmds.length && cmds[i].tick === w.tick) w.issue(cmds[i++].cmd);
    if (i < cmds.length && cmds[i].tick < w.tick) throw new Error(`log out of order at command ${i} (tick ${cmds[i].tick} < ${w.tick})`);
    w.step();
  }
  return w;
}

export function compareSummaries(a: Summary, b: Summary): string[] {
  const diffs: string[] = [];
  for (const k of ['tick', 'round', 'cash', 'lives', 'pops', 'state', 'defenders', 'hash'] as const) if (a[k] !== b[k]) diffs.push(`${k}: ${a[k]} != ${b[k]}`);
  if (JSON.stringify(a.popsByDefender) !== JSON.stringify(b.popsByDefender)) diffs.push('popsByDefender differ');
  return diffs;
}

export interface DeterminismResult { ok: boolean; runA: GameReport; runB: GameReport; replay: Summary; diffs: string[]; replayMs: number }

export function checkDeterminism(opts: { map: string; difficulty: Difficulty; strategy: string; seed: number; rounds?: number }): DeterminismResult {
  const base = { ...opts, mode: 'standard' as const, keepLog: true };
  const runA = runGame(base);
  const runB = runGame(base);
  const t0 = performance.now();
  const replay = replayLog(runA.log!).summary();
  const replayMs = performance.now() - t0;
  const diffs = [
    ...compareSummaries(runA.summary, runB.summary).map((d) => 'run A vs run B: ' + d),
    ...compareSummaries(runA.summary, replay).map((d) => 'run A vs replay: ' + d),
  ];
  if (JSON.stringify(runA.log!.commands) !== JSON.stringify(runB.log!.commands)) diffs.push('run A and run B issued different command logs');
  return { ok: diffs.length === 0, runA, runB, replay, diffs, replayMs };
}

function arg(name: string) { const i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : undefined; }

function main() {
  const map = arg('map') ?? 'picnic-park';
  const difficulty = (arg('difficulty') ?? 'brutal') as Difficulty;
  const strategy = arg('strategy') ?? 'magicCore'; // wins all 100 Brutal rounds → full-length replay
  const seed = Number(arg('seed') ?? 1);
  const rounds = arg('rounds') ? Number(arg('rounds')) : 100;
  const r = checkDeterminism({ map, difficulty, strategy, seed, rounds });
  const s = r.runA.summary;
  console.log(`game: ${strategy} on ${map}/${difficulty} seed ${seed}: ${r.runA.won ? 'won' : r.runA.defeatRound ? 'defeat in round ' + r.runA.defeatRound : 'stopped'} at tick ${s.tick} (round ${s.round})`);
  console.log(`run A : cash ${s.cash} lives ${s.lives} pops ${s.pops} hash ${s.hash} (${(r.runA.wallMs / 1000).toFixed(2)} s)`);
  console.log(`run B : cash ${r.runB.summary.cash} lives ${r.runB.summary.lives} pops ${r.runB.summary.pops} hash ${r.runB.summary.hash}`);
  console.log(`replay: cash ${r.replay.cash} lives ${r.replay.lives} pops ${r.replay.pops} hash ${r.replay.hash} (${r.runA.log!.commands.length} commands, ${(r.replayMs / 1000).toFixed(2)} s)`);
  const dir = 'reports/determinism';
  mkdirSync(dir, { recursive: true });
  const short = map.split('-')[0];
  const logPath = `${dir}/log-${short}-${difficulty}.json`;
  writeFileSync(logPath, JSON.stringify(r.runA.log));
  writeFileSync(`${dir}/expected.json`, JSON.stringify({
    description: 'Final World.summary() after replaying the InputLog: create new World(log.config, DATA), then for each tick T < endTick issue every command logged at tick T before calling step(). Compare tick/round/cash/lives/pops/hash.',
    log: logPath.replace(/^reports\/determinism\//, ''),
    config: r.runA.log!.config, endTick: r.runA.log!.endTick, commands: r.runA.log!.commands.length,
    summary: r.runA.summary,
  }, null, 2));
  console.log(`saved ${logPath} and ${dir}/expected.json`);
  if (!r.ok) { console.log('DETERMINISM FAIL:\n  ' + r.diffs.join('\n  ')); process.exit(1); }
  console.log('DETERMINISM PASS');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
