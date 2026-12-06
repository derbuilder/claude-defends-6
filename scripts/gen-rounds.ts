// Generates src/data/rounds/rounds.json — authored rounds 1..100.
// Notation per group: "<count> <type> <spacing> [c=camo] [r=regrow] [f=fortified] [@start | +gap]"
//   @N  = start at tick N from round start; +N = start N ticks after previous group's last spawn (default +20); "&" = parallel with previous group.
import { writeFileSync, mkdirSync } from 'node:fs';
import type { RoundDef, RoundGroup, BalloonType } from '../src/sim/types';

const R: string[][] = [
  /* 1 */ ['20 red 34'],
  /* 2 */ ['35 red 24'],
  /* 3 */ ['25 red 22', '5 blue 30'],
  /* 4 */ ['30 red 18', '& 15 blue 30 @200'],
  /* 5 */ ['5 red 30', '25 blue 22'],
  /* 6 */ ['15 red 20', '15 blue 20', '4 green 40'],
  /* 7 */ ['20 red 18', '& 20 blue 22 @120', '6 green 30'],
  /* 8 */ ['10 red 16', '20 blue 18', '14 green 22'],
  /* 9 */ ['30 green 20'],
  /* 10 */ ['100 blue 7'],
  /* 11 */ ['10 red 14', '10 blue 14', '12 green 18', '3 yellow 40'],
  /* 12 */ ['15 blue 14', '10 green 16', '5 yellow 30'],
  /* 13 */ ['50 blue 12', '& 23 green 20 @150'],
  /* 14 */ ['50 red 8', '15 blue 14', '10 green 16', '9 yellow 22'],
  /* 15 */ ['20 red 10', '15 green 14', '12 yellow 18', '5 pink 30'],
  /* 16 */ ['20 green 14', '8 yellow 20', '10 green 16 r'],
  /* 17 */ ['12 yellow 24 r'],
  /* 18 */ ['80 green 9'],
  /* 19 */ ['10 green 14', '4 yellow 20', '5 yellow 22 r', '7 pink 26'],
  /* 20 */ ['6 black 40'],
  /* 21 */ ['40 yellow 12', '14 pink 18'],
  /* 22 */ ['16 white 28'],
  /* 23 */ ['7 black 30', '& 7 white 30 @15'],
  /* 24 */ ['1 green 1 c', '20 blue 12'],
  /* 25 */ ['25 yellow 14 r', '10 purple 30'],
  /* 26 */ ['23 pink 14', '4 zebra 50'],
  /* 27 */ ['100 red 5', '60 blue 6', '45 green 7', '45 yellow 8'],
  /* 28 */ ['6 lead 60'],
  /* 29 */ ['65 yellow 8', '12 pink 16 r'],
  /* 30 */ ['9 lead 50'],
  /* 31 */ ['8 zebra 40', '4 black 30 r', '4 white 30 r'],
  /* 32 */ ['25 black 14', '18 white 16', '4 purple 30'],
  /* 33 */ ['20 yellow 14 c', '15 pink 12'],
  /* 34 */ ['160 yellow 5', '6 zebra 40'],
  /* 35 */ ['35 pink 10', '30 black 12', '25 white 12', '5 rainbow 40'],
  /* 36 */ ['140 pink 6'],
  /* 37 */ ['25 black 10', '20 white 12', '10 white 16 c', '7 zebra 30', '15 lead 30'],
  /* 38 */ ['42 pink 9', '17 white 14', '14 lead 26', '10 zebra 24', '2 ceramic 60'],
  /* 39 */ ['10 black 14', '10 white 14', '20 zebra 18', '20 rainbow 20'],
  /* 40 */ ['10 rainbow 26', '1 hauler 1 +120'],
  /* 41 */ ['60 black 8', '60 zebra 10'],
  /* 42 */ ['6 rainbow 30', '4 rainbow 30 r', '6 ceramic 50'],
  /* 43 */ ['10 rainbow 22', '7 ceramic 40'],
  /* 44 */ ['50 zebra 12'],
  /* 45 */ ['40 pink 8', '25 pink 10 c', '15 lead 24 r', '10 ceramic 36'],
  /* 46 */ ['16 purple 16 c r', '1 hauler 1 +60'],
  /* 47 */ ['70 pink 6 c', '12 ceramic 30'],
  /* 48 */ ['120 pink 5', '30 rainbow 14 r'],
  /* 49 */ ['200 green 3', '20 zebra 14', '18 rainbow 16', '10 ceramic 30 r'],
  /* 50 */ ['20 ceramic 22', '8 lead 30 f', '2 hauler 200'],
  /* 51 */ ['25 rainbow 14', '10 ceramic 26 c'],
  /* 52 */ ['25 rainbow 14 r', '2 hauler 240'],
  /* 53 */ ['80 pink 5 c', '3 hauler 200'],
  /* 54 */ ['35 ceramic 18', '2 hauler 200'],
  /* 55 */ ['45 ceramic 14', '10 lead 20 f'],
  /* 56 */ ['40 rainbow 10', '4 hauler 160'],
  /* 57 */ ['40 rainbow 10 r', '4 hauler 150'],
  /* 58 */ ['20 ceramic 22 c r', '5 hauler 150'],
  /* 59 */ ['50 lead 10 f', '20 ceramic 20'],
  /* 60 */ ['1 bruiser 1', '& 10 ceramic 30 @200'],
  /* 61 */ ['150 zebra 5', '5 hauler 120'],
  /* 62 */ ['10 hauler 90'],
  /* 63 */ ['75 lead 6', '120 ceramic 8'],
  /* 64 */ ['9 hauler 80'],
  /* 65 */ ['1 hauler 1', '2 bruiser 300'],
  /* 66 */ ['2 hauler 120 f', '2 bruiser 300'],
  /* 67 */ ['15 hauler 70'],
  /* 68 */ ['4 bruiser 240'],
  /* 69 */ ['100 ceramic 8 c r'],
  /* 70 */ ['200 rainbow 4', '4 hauler 100'],
  /* 71 */ ['30 ceramic 12 c r', '10 hauler 80'],
  /* 72 */ ['15 hauler 70 f'],
  /* 73 */ ['25 ceramic 14 c f', '3 bruiser 240'],
  /* 74 */ ['20 hauler 50', '6 bruiser 200'],
  /* 75 */ ['3 phantom 90', '6 bruiser 200'],
  /* 76 */ ['60 ceramic 10 c r f'],
  /* 77 */ ['4 bruiser 200', '20 hauler 50'],
  /* 78 */ ['200 ceramic 5 f', '10 hauler 70'],
  /* 79 */ ['30 hauler 40', '1 colossus 1'],
  /* 80 */ ['6 phantom 70', '4 bruiser 160', '1 colossus 1 +120'],
  /* 81 */ ['12 bruiser 120'],
  /* 82 */ ['50 hauler 30 f', '10 bruiser 110'],
  /* 83 */ ['3 colossus 300'],
  /* 84 */ ['20 phantom 40', '10 bruiser 100 f'],
  /* 85 */ ['4 colossus 260'],
  /* 86 */ ['200 ceramic 5 c r f'],
  /* 87 */ ['8 phantom 50 f', '6 bruiser 120', '3 colossus 240'],
  /* 88 */ ['6 colossus 220'],
  /* 89 */ ['30 bruiser 60'],
  /* 90 */ ['30 phantom 30'],
  /* 91 */ ['8 colossus 180'],
  /* 92 */ ['10 colossus 160', '& 40 phantom 30 @300'],
  /* 93 */ ['30 bruiser 50 f'],
  /* 94 */ ['12 colossus 150 f'],
  /* 95 */ ['1 leviathan 1', '& 20 phantom 40 @400'],
  /* 96 */ ['15 colossus 120 f'],
  /* 97 */ ['60 phantom 20 f', '10 colossus 150'],
  /* 98 */ ['1 leviathan 1', '10 colossus 140 +200'],
  /* 99 */ ['2 leviathan 400', '20 bruiser 60 f'],
  /* 100 */ ['3 leviathan 360 f'],
];

export function parseRound(round: number, lines: string[]): RoundDef {
  const groups: RoundGroup[] = [];
  let cursor = 0; // tick after last spawn of previous group
  let prevStart = 0;
  for (const raw of lines) {
    const toks = raw.trim().split(/\s+/);
    let parallel = false;
    if (toks[0] === '&') { parallel = true; toks.shift(); }
    const count = parseInt(toks[0], 10);
    const type = toks[1] as BalloonType;
    const spacing = parseInt(toks[2], 10);
    let start = groups.length === 0 ? 0 : cursor + 20;
    const g: RoundGroup = { type, count, spacing, start };
    for (const t of toks.slice(3)) {
      if (t === 'c') g.camo = true;
      else if (t === 'r') g.regrow = true;
      else if (t === 'f') g.fortified = true;
      else if (t === 'c' || t === 'cr') { g.camo = true; g.regrow = true; }
      else if (t.startsWith('@')) start = parseInt(t.slice(1), 10);
      else if (t.startsWith('+')) start = cursor + parseInt(t.slice(1), 10);
      else throw new Error(`round ${round}: bad token ${t}`);
    }
    if (parallel && !toks.some((t) => t.startsWith('@'))) start = prevStart;
    g.start = start;
    groups.push(g);
    prevStart = start;
    cursor = Math.max(cursor, start + (count - 1) * spacing);
  }
  return { round, groups };
}

const rounds = R.map((lines, i) => parseRound(i + 1, lines));
if (rounds.length !== 100) throw new Error('expected 100 rounds, got ' + rounds.length);
mkdirSync('src/data/rounds', { recursive: true });
writeFileSync('src/data/rounds/rounds.json', JSON.stringify(rounds, null, 0).replace(/\},\{"round"/g, '},\n{"round"'));
console.log('wrote', rounds.length, 'rounds');
