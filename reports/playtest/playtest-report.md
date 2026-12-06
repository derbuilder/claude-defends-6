# Play-test report

- URL: http://localhost:5173/
- Browser: Chrome/158.0.8127.108 (headless, muted, isolated profile)
- Date: 2026-12-06T14:01:14.678Z

## Summary
- **ui**: PASS
- **consoleErrors**: PASS
- **perf**: PASS
- **determinism**: PASS
- **gpuFlat**: PASS

## UI flows
### 1280x720 — PASS
- ✅ menus → game
- ✅ place defender via shop + map click — `defenders=1`
- ✅ track placement refused — `defenders=1`
- ✅ upgrade via panel — `1-0-0`
- ✅ targeting hotkey — `last`
- ✅ start round + 3x — `speed=3`
- ✅ round 1 completes — `{"round":1,"lives":146,"pops":16,"cash":427}`
- ✅ play area fully clickable (no UI over canvas) — `{"n":1025,"bad":0,"sample":[],"fits":true,"offscreen":0,"canvas":[1011.1875,672]}`
- ✅ Esc pauses with menu — `{"p":true,"m":true}`
- ✅ Esc resumes — `{"p":false,"m":false}`
- ✅ tab hidden pauses, game resumes afterwards (no freeze) — `hidden→paused=true ticks 3129→3302`
- ✅ save valid + mid-game autosave present — `{"ok":true,"mid":true}`
- ✅ save & quit → resume — `{"round":2,"defenders":1}`
- ✅ no NaN
![game](game-1280x720.png)

### 1920x1080 — PASS
- ✅ menus → game
- ✅ place defender via shop + map click — `defenders=1`
- ✅ track placement refused — `defenders=1`
- ✅ upgrade via panel — `1-0-0`
- ✅ targeting hotkey — `last`
- ✅ start round + 3x — `speed=3`
- ✅ round 1 completes — `{"round":1,"lives":146,"pops":16,"cash":427}`
- ✅ play area fully clickable (no UI over canvas) — `{"n":1025,"bad":0,"sample":[],"fits":true,"offscreen":0,"canvas":[1516.796875,1013.03125]}`
- ✅ Esc pauses with menu — `{"p":true,"m":true}`
- ✅ Esc resumes — `{"p":false,"m":false}`
- ✅ tab hidden pauses, game resumes afterwards (no freeze) — `hidden→paused=true ticks 3208→3383`
- ✅ save valid + mid-game autosave present — `{"ok":true,"mid":true}`
- ✅ save & quit → resume — `{"round":2,"defenders":1}`
- ✅ no NaN
![game](game-1920x1080.png)

### 2560x1440 — PASS
- ✅ menus → game
- ✅ place defender via shop + map click — `defenders=1`
- ✅ track placement refused — `defenders=1`
- ✅ upgrade via panel — `1-0-0`
- ✅ targeting hotkey — `last`
- ✅ start round + 3x — `speed=3`
- ✅ round 1 completes — `{"round":1,"lives":146,"pops":16,"cash":427}`
- ✅ play area fully clickable (no UI over canvas) — `{"n":1025,"bad":0,"sample":[],"fits":true,"offscreen":0,"canvas":[2140,1364]}`
- ✅ Esc pauses with menu — `{"p":true,"m":true}`
- ✅ Esc resumes — `{"p":false,"m":false}`
- ✅ tab hidden pauses, game resumes afterwards (no freeze) — `hidden→paused=true ticks 3320→3495`
- ✅ save valid + mid-game autosave present — `{"ok":true,"mid":true}`
- ✅ save & quit → resume — `{"round":2,"defenders":1}`
- ✅ no NaN
![game](game-2560x1440.png)

## Console errors
None.

## Performance stress (1920×1080, 3× speed)
- Defenders: 40; balloons on screen (min over 12 s): 1896; projectiles avg/min: 584/500
- Frame CPU time avg 10.53 ms (sim 3.72 ms, render 6.76 ms), max 22.5 ms, p99 19 ms, frames over 25 ms: 0

![stress](stress-1920x1080.png)

## Determinism + GPU memory (rendered replay of a recorded game)
```json
{
  "identical": true,
  "expected": {
    "cash": 15381,
    "lives": 100,
    "pops": 3006757,
    "round": 100,
    "tick": 308514,
    "state": "won",
    "hash": "2d7a9e6a"
  },
  "browserPure": {
    "cash": 15381,
    "lives": 100,
    "pops": 3006757,
    "round": 100,
    "tick": 308514,
    "state": "won",
    "hash": "2d7a9e6a"
  },
  "browserRendered": {
    "cash": 15381,
    "lives": 100,
    "pops": 3006757,
    "round": 100,
    "tick": 308514,
    "state": "won",
    "hash": "2d7a9e6a"
  },
  "gpuDrift": 0.00011470303702592156,
  "gpuFirst": {
    "label": "round 1",
    "geometries": 102,
    "textures": 9,
    "programs": 29,
    "bytes": 42963117,
    "calls": 97,
    "triangles": 151482
  },
  "gpuLast": {
    "label": "round 100",
    "geometries": 247,
    "textures": 9,
    "programs": 29,
    "bytes": 42968045,
    "calls": 160,
    "triangles": 395776
  }
}
```