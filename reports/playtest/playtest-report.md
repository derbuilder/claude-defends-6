# Play-test report

- URL: http://localhost:5175/
- Browser: Chrome/158.0.8127.108 (headless, muted, isolated profile)
- Date: 2026-12-06T12:46:27.558Z

## Summary
- **ui**: not run
- **consoleErrors**: PASS
- **perf**: PASS
- **determinism**: not run
- **gpuFlat**: not run

## UI flows
## Console errors
None.

## Performance stress (1920×1080, 3× speed)
- Defenders: 40; balloons on screen (min over 12 s): 1837; projectiles avg/min: 593/508
- Frame CPU time avg 10.52 ms (sim 3.61 ms, render 6.05 ms), max 24.8 ms, p99 20 ms, frames over 25 ms: 0

![stress](stress-1920x1080.png)

## Determinism + GPU memory (rendered replay of a recorded game)
not run