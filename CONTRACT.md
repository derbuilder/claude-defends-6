# Popfront — Module Contract

One owner per file. Never edit a file you don't own; if you need a change in another module, note it in your report.
All shared types live in `src/sim/types.ts` (owner: sim core). Shared id vocabularies live in `src/data/ids.ts`.

## Hard rules
- `src/sim/**` and `src/data/**` are the **simulation**: deterministic, no `Math.random`, no `Date`, no DOM, no Three.js imports. Fixed 60 Hz tick. Money/HP/damage/lives are integers. Randomness only via `Rng` (`src/sim/rng.ts`).
- Rendering (`src/render/**`), UI (`src/ui/**`), audio (`src/audio/**`) read sim state and consume `SimEvent`s; they never mutate sim state except by issuing `Command`s through `Game.issue()`.
- World units: map is 1200 × 720, origin top-left, +x right, +y down. Three.js: sim (x, y) → (x, 0, y), y-up. Ground plane at y = 0.
- All game text in English. Everything original (names, art, audio).
- No `node_modules`, secrets or tokens in git.

## Files & owners
| Area | Files | Owner |
|---|---|---|
| Contract / core types | `src/sim/types.ts`, `src/data/ids.ts`, `CONTRACT.md` | sim core (lead) |
| Sim core | `src/sim/world.ts`, `src/sim/rng.ts`, `src/sim/track.ts`, `src/sim/spatial.ts`, `src/sim/hash.ts` | sim core |
| Balloons | `src/sim/balloons.ts` | balloons (lead) |
| Defenders engine | `src/sim/defenders.ts` (stat resolution, crosspath, targeting, attacks) | defenders (lead) |
| Projectiles | `src/sim/projectiles.ts` | projectiles (lead) |
| Heroes engine | `src/sim/heroes.ts` | heroes (lead) |
| Rounds | `src/sim/rounds.ts`, `src/data/rounds/*.json`, `scripts/gen-rounds.ts` | rounds (lead) |
| Economy | `src/sim/economy.ts` | economy (lead) |
| Defender data | `src/data/defenders/primary.ts`, `military.ts` | data agent A |
| Defender data | `src/data/defenders/magic.ts`, `support.ts`, `src/data/heroes.ts` | data agent B |
| Defender index | `src/data/defenders/index.ts` | lead |
| Maps data | `src/data/maps/*.ts` | maps agent |
| Map rendering | `src/render/mapScene.ts`, `src/render/mapThumb.ts` | maps agent |
| Models | `src/render/models.ts` (otters, heroes, balloons, blimps, projectiles, accessories) | models agent |
| Renderer core | `src/render/renderer.ts`, `src/render/balloonLayer.ts`, `src/render/projectileLayer.ts`, `src/render/effects.ts`, `src/render/defenderLayer.ts` | lead |
| Audio | `src/audio/audio.ts`, `src/audio/music.ts` | audio agent |
| Meta | `src/meta/save.ts`, `src/meta/progression.ts`, `src/meta/skilltree.ts`, `src/meta/achievements.ts` | meta/menus agent |
| Menus | `src/ui/menus.ts`, `src/ui/icons.ts`, `src/ui/styles.css` | meta/menus agent |
| In-game HUD | `src/ui/hud.ts`, `src/ui/upgradePanel.ts`, `src/ui/hud.css` | lead |
| Game glue | `src/main.ts`, `src/game.ts`, `index.html` | lead |
| Tools | `src/tools/profiler.ts`, `src/tools/gpuMem.ts`, `scripts/*` | lead |
| Tests | `tests/*.test.ts` | lead |

## Key interfaces
See `src/sim/types.ts` for: `BalloonDef`, `DefenderDef`, `AttackSpec`, `UpgradeDef`, `UpgradeEffect`, `HeroDef`, `MapDef`, `RoundDef`, `GameConfig`, `Command`, `SimEvent`, `InputLog`.

Upgrade semantics: a defender's stats = base `attacks` with every purchased upgrade's `effects` applied in purchase order. Per effect: `add` then `mul` on numeric fields of the targeted attack(s) (`attack` id, default = all attacks), then `set` merges fields, `addAttack` appends a new attack, `camo`/`rangeAdd`/`income`/`buff`/`ability`/`extra` modify the defender. `rate` is ticks between attacks (lower = faster). `rangeAdd` adds to every attack's range.

Crosspath: one path up to tier 5, a second path up to tier 2, the third stays 0. Only one tier-5 per path per (defender type, player) at a time.
