# Popfront

**Popfront** is an original 3D top-down balloon-popping tower-defense game for the browser, starring a crew of cartoon otters (and a few animal companions). Waves of layered balloons and armoured blimps roll down the track; place and upgrade defenders to pop every layer before they reach the exit.

**Play it:** https://derbuilder.github.io/claude-defends-6/

Built with TypeScript, Three.js and Vite. The simulation is fully deterministic (fixed 60 Hz tick, seeded RNG, integer money/HP) and completely separate from rendering, so whole games can be replayed from an input log and simulated headlessly at thousands of times real speed.

## Content
- **23 defenders** in 4 categories (Primary, Military, Magic, Support), each with **3 upgrade paths × 5 tiers** (345 upgrades), including two water specialists: the Pearl Diver (income) and the Tide Caller (waves, whirlpools, storms), crosspath rules (e.g. 5-2-0) and one tier-5 per path at a time. Every tier changes the model.
- **8 heroes** (levels 1–20, two active abilities, 2 skins each, speech-bubble barks), including animal companions: a heron, a beaver and a badger.
- **17 balloon types**: Red, Blue, Green, Yellow, Pink, Black, White, Purple, Lead, Zebra, Rainbow, Ceramic and the blimps Hauler, Bruiser, Colossus, Phantom and Leviathan. Camo, Regrow and Fortified modifiers stack on any balloon.
- **6 maps**: Picnic Park, Gull Harbour, Dustbowl Canyon, Frostvale Village, Cinderworks and Skyreach Isles (two tracks).
- **100 authored rounds** (80 on Breeze/Steady), then endless freeplay with ramping blimp HP and speed.
- **Difficulties:** Breeze, Steady, Brutal and Nightmare. **Modes:** Purist Run, Reverse Flow, Primary/Military/Magic Only, Double Health, Half Cash, Endless Rush, Sandbox and **Boss Event** (Puffington, the Patchwork King floats in every 20 rounds: phase shields, escort reinforcements, and a lost game if he reaches the exit).
- **Meta progression:** defender XP unlocks tiers 3–5, Shells currency, heroes and skins, one-time powers, a 60-node skill tree, 32 achievements, medals, statistics, save export/import, and mid-game save/resume.

## Controls
| Action | Input |
|---|---|
| Buy and place a defender | Click its card or press its hotkey (Q W E R T Y · Z X C V B N M · A S D F G · H J K), then click the map. Hold Shift to place several |
| Place the hero | Hero tab, or **U** |
| Select a defender | Click it |
| Upgrade paths 1 / 2 / 3 | **,** **.** **/** |
| Cycle targeting (First / Last / Close / Strong, plus special modes) | **Tab** (Shift+Tab to go back) |
| Sell | **Delete** / **Backspace** |
| Start the round, or toggle 1× / 3× while a round runs | **Space** |
| Cancel, deselect or pause | **Esc** / right-click |
| Debug overlay (FPS, RBE on screen, hashes) | **F3** or **`** |
| Collect fruit crates, clear obstacles | Click them |

URL flags: `?mute=1` disables audio, `?debug=1` shows the debug overlay, `?quality=low|medium|high`, `?seed=123`, `?autostart=picnic-park,steady,standard` jumps straight into a game.

## Run locally
```bash
npm install
npm run dev        # dev server on http://localhost:5174
```

## Build
```bash
npm run build          # type-check + production build into dist/
npm run build:pages    # build with the GitHub Pages base path (/claude-defends-6/)
npm run freeze && npm run frozen   # frozen verified build served on http://localhost:5173
```
GitHub Actions builds and deploys to GitHub Pages on every push to `main` (`.github/workflows/pages.yml`).

## Tests and tools
```bash
npm test                     # unit tests (balloon children, RBE, immunities, camo, regrow, fortified, crosspath, selling, meta, determinism)
npm run sim -- --map picnic-park --difficulty steady --strategy balanced   # headless round simulator (no rendering)
npm run balance              # every map × difficulty × 5 strategies → reports/balance/
npm run audit:track          # balloons stay on the track at 1× and 3× → reports/track/
npm run audit:placement      # placement sweep + audit images → reports/placement/
npm run playtest             # headless Chrome play-test (clicks the real UI, perf, layout) → reports/playtest/
node scripts/showcase.mjs    # showcase screenshots of every map → reports/showcase/
```

## Project layout
- `src/sim` — the deterministic simulation: world, balloons, defenders, rounds, economy and track.
- `src/data` — defenders, heroes, maps and rounds (JSON).
- `src/render` — Three.js renderer, instanced layers, map scenes, procedural models.
- `src/ui` — HUD, upgrade panel, menus and icons.
- `src/audio` — procedural Web Audio SFX and music.
- `src/meta` — save, progression, skill tree and achievements.
- `scripts` — headless simulator, balance, audits, determinism and play-test harness.
- `CONTRACT.md` — module contract and file ownership.

See `CREDITS.md` for credits. All characters, names, art, audio and UI are original.
