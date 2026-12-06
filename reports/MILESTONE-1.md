# Popfront — Milestone 1 report

- **Repo:** https://github.com/derbuilder/claude-defends-6
- **Play (GitHub Pages):** https://derbuilder.github.io/claude-defends-6/
- **Frozen verified build:** `npm run freeze && npm run frozen` → http://localhost:5173. The live Pages bundle (`index-L3BjNgKc.js`) has the same hash as the frozen build.
- **Commit:** `f62daba` on `main`

All checks below ran on a production build in an isolated, muted headless Chrome (Chrome 158, its own temporary profile, `--mute-audio`) or in Node. None used a real browser.

## Acceptance criteria

| Criterion | Result | Evidence |
|---|---|---|
| 60 fps / no frame > 25 ms at 3× with 2,000 balloons, 500 projectiles, 40 defenders | **PASS** — 2.97× effective speed, 1,896–2,203 balloons, 500–680 projectiles, 40 upgraded defenders, frames avg 10.5 ms, p99 19 ms, **max 22.5 ms, 0 frames > 25 ms** | `reports/playtest/playtest-report.md` |
| GPU memory flat ±5 % from round 1 to 100 | **PASS** — 42.963 MB at round 1, 42.968 MB at round 100 (**0.01 % drift**), over a rendered 100-round Brutal game | same |
| Determinism (100-round game, identical final state in Node and in the browser) | **PASS** — Node run A = run B = Node replay = browser pure-sim replay = browser rendered replay: tick 308,514, round 100, cash 15,381, lives 100, 3,006,757 pops, hash `2d7a9e6a` | `reports/determinism/`, playtest report |
| Correctness unit tests | **PASS** — 37 tests (children, RBE, immunities, camo, regrow, fortified, crosspath, sell, meta/save, determinism) | `npm test` |
| Track audit at 1× and 3× | **PASS** on all 6 maps — worst centre-line offset 0.29 units, progress exactly 1.000× speed, no stacking | `reports/track/track-audit.md` |
| Placement sweep with audit images | **PASS** on all 6 maps — 0 violations | `reports/placement/*.png` |
| Balance: every round beatable by ≥ 1 strategy on each map × difficulty | **PASS — 24 / 24 pairs.** Breeze, Steady and Brutal are covered by the 5 core builds. Nightmare (1 life) is covered by the core builds plus 2 Nightmare-only specialist builds (Fortress, Rotary). | `reports/balance/balance-report.md` |
| Balance: no single tier-2 defender beats round 80 | **PASS** — the best single tier-2 defender (Caltrop Forge 2-2-0) first leaks in round 27 | same |
| Balance: income within bounds | **PASS** — 0 rounds outside 0.5×–2× of design | same |
| Stability: no NaN, no console errors, no softlocks, no UI state that freezes or loses the save | **PASS** — 14 UI flows at each resolution: pause/resume, hidden tab, save & quit → resume, autosave, NaN scan | playtest report |
| No UI over the play area at 1280×720, 1920×1080, 2560×1440 | **PASS** — 1,025 sampled play-area points per resolution are all clickable canvas | playtest report |

### Nightmare coverage
Every Nightmare map is beaten with 1 life, all 100 rounds:
- **Magic Core** (core build): Gull Harbour, Frostvale, Cinderworks.
- **Fortress** (Nightmare specialist): Picnic Park, Dustbowl Canyon, Frostvale. It opens with Glaive Rangers, a Pin Flinger, a Spike Wheel and a Rotary Gunner, then takes a Powder Keg for lead before round 28, then follows the Magic Core build. From round 15 it places new defenders toward the exit, because the core builds left the last 10% of the track almost undefended and single leftover Yellow layers escaped there.
- **Rotary** (Nightmare specialist): Skyreach, Frostvale, Cinderworks. It is Magic Core plus an early Rotary Gunner.

The specialists only issue real player commands, and they run only on Nightmare, so the other difficulties' results are unchanged.

### Known gaps
- **Strategy diversity:** the magic build (with the hero Seraphine) wins 21 of the 24 pairs. The other four builds win 0–3 pairs each. Nerfs to Prism Titan and Seraphine narrowed the gap but didn't close it.
- **Perf under heavy machine load:** while a 3D game was running on the same PC at ~75 % CPU, one stress run had 3 frames of 25–26.4 ms. On the normal machine every run since the fix has 0 frames over 25 ms.

## Performance before → after

| | Before | After |
|---|---|---|
| Worst frame (stress, 3×) | 100.7 ms (only ~30 projectiles on screen) | 22.5 ms (500–680 projectiles) |
| Frames > 25 ms | 4 | 0 |
| Worst sim tick (2,000 balloons) | 22–43 ms | ~6 ms (p99) |
| GPU memory drift r1 → r100 | 32 % | 0.01 % |

Fixes:
- Targeting, splash damage and auras walk the spatial grid inline, with no closures or per-call arrays.
- Homing projectiles that lose their target re-search on staggered ticks instead of every tick.
- Each frame's simulation work has a time budget, so the game slows slightly instead of stuttering.
- Every defender model variant lives in one preallocated 19.2 MB vertex arena: each model is a draw range in it, with pooled geometries and least-recently-used eviction.
- Blimp damage-stage meshes are kept on the GPU from the start.
- Each game's render layers are disposed when it ends.

## Content counts

| | Count |
|---|---|
| Defenders | 21 (4 categories), 3 paths × 5 tiers each → **315 named upgrades** |
| Heroes | 4, with 2 skins each and levels 1–20 |
| Balloon types | 17 (12 balloons + 5 blimps) plus 3 modifiers |
| Authored rounds | 100, then freeplay |
| Maps | 6 (Skyreach has two tracks) |
| Difficulties / sub-modes | 4 / 9 |
| Skill-tree nodes | 60 (15 per category) |
| Achievements | 30 |
| Icons / SFX / music tracks | 55 / 47 / 4 — all procedural |
| Projectile visuals | 24 |
| Downloaded third-party assets | 0 — every model, texture, icon, sound and track is generated by the project's own code (see CREDITS.md) |

## Lines of code by system (TypeScript / CSS / scripts)

| System | LOC |
|---|---|
| Simulation (`src/sim`) | 2,264 |
| Game data (`src/data`, without rounds JSON) | 2,629 |
| Rendering (`src/render`) | 5,490 + arena |
| UI (`src/ui`) | 2,435 |
| Meta (`src/meta`) | 828 |
| Audio (`src/audio`) | 2,027 |
| Game controller (`game.ts`, `main.ts`) | 677 |
| Tools (`src/tools`) | 87 |
| Scripts (headless sim, balance, audits, play-test) | 2,341 |
| Tests | 553 |
| **Total** | **≈ 19,300** |

Bundle: 1.23 MB JS (342 kB gzipped) + 38 kB CSS.

## Where the evidence is
- Showcase screenshots: `reports/showcase/` (main menu, all 6 maps mid-battle, colour-blind mode)
- Placement audit images: `reports/placement/<map>.png`
- Balance report: `reports/balance/balance-report.md`
- Play-test report: `reports/playtest/playtest-report.md`
- Track audit: `reports/track/track-audit.md`
- Determinism log and expected result: `reports/determinism/`
