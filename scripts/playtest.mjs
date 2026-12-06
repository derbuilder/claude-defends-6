// Headless play-test harness: isolated, muted headless Chrome that clicks the real UI.
// Usage: node scripts/playtest.mjs [--url http://localhost:5173] [--only ui,perf,replay] [--quick]
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync, readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const OUT = 'reports/playtest';
mkdirSync(OUT, { recursive: true });
const only = (arg('only', 'ui,perf,replay')).split(',');
const quick = args.includes('--quick');
const CHROME = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));

let server = null;
let url = arg('url', null);
if (!url) {
  // build + serve the production bundle (the build under test)
  await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-playtest', '--emptyOutDir', '--logLevel', 'warn']);
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-playtest', '--port', '5175', '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
  url = 'http://localhost:5175/';
  // wait until the preview server answers (slow machines / busy CPU)
  for (let i = 0; i < 100; i++) { try { const r = await fetch(url); if (r.ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 200)); }
}
function run(cmd, a) { return new Promise((res, rej) => { const p = spawn(cmd, a, { stdio: 'inherit' }); p.on('exit', (c) => (c ? rej(new Error(cmd + ' failed')) : res())); }); }

const profile = mkdtempSync(join(tmpdir(), 'popfront-chrome-'));
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, userDataDir: profile,
  args: ['--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=user-gesture-required'],
  defaultViewport: null,
});

const report = { url, chrome: await browser.version(), started: new Date().toISOString(), ui: [], perf: null, replay: null, consoleErrors: [], pass: {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newPage(w, h, query = '?mute=1') {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(`[${w}x${h}] ${m.text()}`); });
  page.on('pageerror', (e) => report.consoleErrors.push(`[${w}x${h}] pageerror ${e.message}`));
  await page.goto(url + query, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.getElementById('boot') && window.__popfront, { timeout: 60000 });
  return page;
}
async function clickHandle(page, h) {
  const box = await h.boundingBox();
  if (!box) throw new Error('element not visible');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await sleep(120);
}
async function clickText(page, selector, text) {
  const hs = await page.$$(selector);
  for (const h of hs) { const t = await h.evaluate((e) => e.textContent ?? ''); if (t.includes(text)) { await clickHandle(page, h); return; } }
  throw new Error(`no ${selector} with text ${text}`);
}
async function clickSel(page, sel) { const h = await page.waitForSelector(sel, { visible: true, timeout: 10000 }); await clickHandle(page, h); }

/** Click every UI piece needed to start a game on the first map through the real menus. */
async function startViaMenus(page) {
  await clickText(page, 'button', 'Play');
  await clickSel(page, '.pf-map-card');
  await clickText(page, '.pf-diff-card', 'Steady');
  await clickSel(page, '.pf-mode-card');
  const pick = await page.$('.pf-pick-card[data-id]:not([data-id=""])');
  if (pick) { await clickHandle(page, pick); } else { const none = await page.$('.pf-pick-card'); if (none) await clickHandle(page, none); }
  const start = await page.$$('.pf-btn');
  for (const b of start) { const t = await b.evaluate((e) => e.textContent ?? ''); if (/start|play|go/i.test(t)) { const vis = await b.boundingBox(); if (vis) { await clickHandle(page, b); break; } } }
  await page.waitForFunction(() => window.__popfront.game, { timeout: 15000 });
}

async function uiTest(w, h) {
  const page = await newPage(w, h);
  const res = { res: `${w}x${h}`, steps: [], blocked: 0, blockedSamples: [], ok: true };
  const step = (name, ok, info = '') => { res.steps.push({ name, ok, info }); if (!ok) res.ok = false; };
  try {
    await page.screenshot({ path: `${OUT}/menu-${w}x${h}.png` });
    await startViaMenus(page);
    step('menus → game', true);
    await sleep(800);
    // place a Pin Flinger by clicking its shop card then the map at a valid spot
    await clickSel(page, '[data-testid="card-pinFlinger"]');
    const spot = await page.evaluate(() => {
      const g = window.__popfront.game; const w = g.world; const t = w.tracks[0]; const r = window.__popfront.renderer;
      let best = null;
      for (let x = 60; x < 1140; x += 15) for (let y = 60; y < 660; y += 15) {
        if (w.placementError('land', 16, x, y)) continue;
        let c = 0; for (let i = 0; i < t.count; i += 8) { const dx = t.xs[i] - x, dy = t.ys[i] - y; if (dx * dx + dy * dy < 120 * 120) c++; }
        if (!best || c > best.c) best = { c, x, y };
      }
      const s = r.worldToScreen(best.x, best.y, 0); const rect = r.gl.domElement.getBoundingClientRect();
      return { x: rect.left + s.x, y: rect.top + s.y, wx: best.x, wy: best.y };
    });
    await page.mouse.move(spot.x, spot.y); await sleep(100);
    await page.mouse.click(spot.x, spot.y); await sleep(250);
    const placed = await page.evaluate(() => window.__popfront.game.world.defenders.length);
    step('place defender via shop + map click', placed === 1, `defenders=${placed}`);
    // invalid placement on the track must be refused
    await clickSel(page, '[data-testid="card-pinFlinger"]');
    const trackPt = await page.evaluate(() => { const g = window.__popfront.game; const t = g.world.tracks[0]; const d = t.length * 0.5; const r = window.__popfront.renderer; const s = r.worldToScreen(t.x(d), t.y(d), 0); const rect = r.gl.domElement.getBoundingClientRect(); return { x: rect.left + s.x, y: rect.top + s.y }; });
    await page.mouse.click(trackPt.x, trackPt.y); await sleep(200);
    await page.keyboard.press('Escape'); await sleep(100);
    const placed2 = await page.evaluate(() => window.__popfront.game.world.defenders.length);
    step('track placement refused', placed2 === 1, `defenders=${placed2}`);
    // select + upgrade via panel
    await page.mouse.click(spot.x, spot.y); await sleep(200);
    await clickSel(page, '[data-testid="up-0"]'); await sleep(200);
    const tiers = await page.evaluate(() => window.__popfront.game.world.defenders[0].tiers.join('-'));
    step('upgrade via panel', tiers === '1-0-0', tiers);
    await page.keyboard.press('Tab'); await sleep(100);
    const tgt = await page.evaluate(() => window.__popfront.game.world.defenders[0].targeting);
    step('targeting hotkey', tgt === 'last', tgt);
    await page.keyboard.press('Escape'); await sleep(100);
    // start round + fast forward
    await clickSel(page, '[data-testid="start"]'); await sleep(300);
    await clickSel(page, '[data-testid="speed"]');
    const sp = await page.evaluate(() => window.__popfront.game.speed);
    step('start round + 3x', sp === 3, `speed=${sp}`);
    await page.waitForFunction(() => { const w = window.__popfront.game.world; return w.round >= 1 && !w.roundActive; }, { timeout: 60000 }).catch(() => null);
    const after = await page.evaluate(() => { const w = window.__popfront.game.world; return { round: w.round, lives: w.lives, pops: w.stats.pops, cash: w.cash }; });
    step('round 1 completes', after.round === 1 && after.pops > 0, JSON.stringify(after));
    await page.screenshot({ path: `${OUT}/game-${w}x${h}.png` });
    // layout: every point of the play area must be the canvas (UI may not cover it)
    const lay = await page.evaluate(() => {
      const c = document.getElementById('game'); const r = c.getBoundingClientRect(); const bad = [];
      let n = 0;
      for (let x = r.left + 4; x < r.right - 2; x += (r.width - 8) / 40) for (let y = r.top + 4; y < r.bottom - 2; y += (r.height - 8) / 24) {
        n++; const e = document.elementFromPoint(x, y); if (e !== c) bad.push([Math.round(x), Math.round(y), e ? (e.className || e.tagName) : 'null']);
      }
      const side = document.querySelector('.hud-side').getBoundingClientRect(); const top = document.querySelector('.hud-top').getBoundingClientRect();
      const fits = side.right <= innerWidth + 1 && side.bottom <= innerHeight + 1 && top.right <= innerWidth + 1;
      const offscreen = [...document.querySelectorAll('.hud-top button, .hud-side button')].filter((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && (q.right > innerWidth + 1 || q.left < -1 || q.top < -1); }).length;
      return { n, bad: bad.length, sample: bad.slice(0, 5), fits, offscreen, canvas: [r.width, r.height] };
    });
    res.blocked = lay.bad; res.blockedSamples = lay.sample;
    step('play area fully clickable (no UI over canvas)', lay.bad === 0 && lay.fits && lay.offscreen === 0, JSON.stringify(lay));
    // pause / resume, menu state, tab hidden
    await page.keyboard.press('Escape'); await sleep(250);
    const paused = await page.evaluate(() => ({ p: window.__popfront.game.paused, m: window.__popfront.menus.visible }));
    step('Esc pauses with menu', paused.p && paused.m, JSON.stringify(paused));
    await page.keyboard.press('Escape'); await sleep(250);
    const resumed = await page.evaluate(() => ({ p: window.__popfront.game.paused, m: window.__popfront.menus.visible }));
    step('Esc resumes', !resumed.p && !resumed.m, JSON.stringify(resumed));
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    await sleep(200);
    const hid = await page.evaluate(() => window.__popfront.game.paused);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.keyboard.press('Escape'); await sleep(250);
    const t0 = await page.evaluate(() => window.__popfront.game.world.tick);
    await clickSel(page, '[data-testid="start"]'); await sleep(800);
    const t1 = await page.evaluate(() => window.__popfront.game.world.tick);
    step('tab hidden pauses, game resumes afterwards (no freeze)', hid && t1 > t0, `hidden→paused=${hid} ticks ${t0}→${t1}`);
    // save integrity: mid-game autosave exists & parses
    const sv = await page.evaluate(() => { try { const s = JSON.parse(localStorage.getItem('popfront.save')); return { ok: !!s && s.version >= 1, mid: !!s.midGame }; } catch (e) { return { ok: false, err: String(e) }; } });
    step('save valid + mid-game autosave present', sv.ok && sv.mid, JSON.stringify(sv));
    // save & quit → resume from menu restores state
    const before = await page.evaluate(() => window.__popfront.game.world.round);
    await page.keyboard.press('Escape'); await sleep(250);
    await clickText(page, 'button', 'Save').catch(async () => { await clickText(page, 'button', 'Quit'); });
    await sleep(500);
    await clickText(page, 'button', 'Resume');
    await page.waitForFunction(() => window.__popfront.game, { timeout: 30000 });
    const restored = await page.evaluate(() => ({ round: window.__popfront.game.world.round, defenders: window.__popfront.game.world.defenders.length }));
    step('save & quit → resume', restored.round >= before - 1 && restored.defenders >= 1, JSON.stringify(restored));
    // NaN scan
    const nan = await page.evaluate(() => { const w = window.__popfront.game.world; return w.balloons.some((b) => !Number.isFinite(b.x + b.y)) || w.projectiles.some((p) => !Number.isFinite(p.x + p.y)) || !Number.isFinite(w.cash); });
    step('no NaN', !nan);
  } catch (e) { step('exception', false, String(e && e.stack || e)); await page.screenshot({ path: `${OUT}/fail-${w}x${h}.png` }).catch(() => {}); }
  await page.close();
  return res;
}

async function perfTest() {
  const W = 1920, H = 1080;
  const page = await newPage(W, H, '?mute=1&autostart=picnic-park,steady,sandbox&seed=7');
  await page.waitForFunction(() => window.__popfront.game, { timeout: 30000 });
  await sleep(600);
  const setup = await page.evaluate(() => {
    const g = window.__popfront.game; const w = g.world;
    // 40 defenders spread over the map (mixed types, mid upgrades)
    const ids = ['skyhawk', 'spikeWheel', 'rotaryGunner', 'pinFlinger', 'skyhawk', 'spikeWheel', 'glaiveRanger', 'powderKeg', 'arcanist', 'ronin', 'prismTitan', 'gooSprayer', 'rotorPilot', 'siegeMortar'];
    let k = 0;
    for (let x = 50; x < 1160 && k < 40; x += 34) for (let y = 50; y < 680 && k < 40; y += 34) {
      const id = ids[k % ids.length]; const d = w.data.defenders[id];
      if (!w.placementError(d.footprint, d.radius, x, y) && !w.defenders.some((q) => Math.hypot(q.x - x, q.y - y) < 40)) { w.issue({ t: 'place', def: id, x, y }); w.step(); k++; }
    }
    // heavy upgrades (sandbox cash): tier-5 on one path, tier-2 on another → many more projectiles
    w.defenders.forEach((d, i) => { const p = i % 3, q = (i + 1) % 3; for (let t = 0; t < 5; t++) w.issue({ t: 'upgrade', id: d.id, path: p }); for (let t = 0; t < 2; t++) w.issue({ t: 'upgrade', id: d.id, path: q }); });
    w.step();
    g.speed = 3;
    return { defenders: w.defenders.length, tiers: w.defenders.map((d) => d.tiers.join('')).join(' ') };
  });
  // keep ~2000 balloons alive by spawning ceramics/fortified leads continuously (sandbox)
  await page.evaluate(() => {
    const g = window.__popfront.game; const w = g.world;
    window.__spawnTimer = setInterval(() => {
      const need = 2000 - w.balloons.length;
      const t = w.tracks[0];
      for (let i = 0; i < Math.min(need, 150); i++) { const d = t.length * (0.05 + 0.9 * ((w.tick * 7919 + i * 104729) % 1000) / 1000); w.spawnBalloon(i % 3 ? 'ceramic' : 'rainbow', { fortified: i % 2 === 0 }, 0, d, -1, 'ceramic'); }
      // top projectiles up to ≥520 with road-spike piles (the same entity the Road Spikes power / Caltrop Forge create)
      const lack = 680 - w.projectiles.length;
      for (let i = 0; i < Math.min(lack, 200); i++) w.spawnPile(null, 0, t.length * (0.02 + 0.96 * ((w.tick * 31 + i * 7717) % 997) / 997), 2, 1, 'sharp', 900);
    }, 50);
  });
  await sleep(9000);
  await page.evaluate(() => window.__popfront.game.profiler.reset());
  const samples = [];
  const tick0 = await page.evaluate(() => window.__popfront.game.world.tick); const wall0 = Date.now();
  for (let i = 0; i < 12; i++) { await sleep(1000); samples.push(await page.evaluate(() => { const w = window.__popfront.game.world; return { b: w.balloons.length, p: w.projectiles.length, d: w.defenders.length }; })); }
  const tick1 = await page.evaluate(() => window.__popfront.game.world.tick); const effectiveSpeed = (tick1 - tick0) / ((Date.now() - wall0) / 1000) / 60;
  const prof = await page.evaluate(() => window.__popfront.game.profiler.report());
  await page.screenshot({ path: `${OUT}/stress-${W}x${H}.png` });
  await page.evaluate(() => clearInterval(window.__spawnTimer));
  await page.close();
  const minB = Math.min(...samples.map((s) => s.b)), minP = Math.min(...samples.map((s) => s.p)), avgP = samples.reduce((a, s) => a + s.p, 0) / samples.length;
  return { setup, samples, minBalloons: minB, minProjectiles: minP, avgProjectiles: avgP, maxBalloons: Math.max(...samples.map((s) => s.b)), effectiveSpeed, profiler: prof };
}

async function replayTest() {
  const logPath = 'reports/determinism/log-picnic-brutal.json';
  const expPath = 'reports/determinism/expected.json';
  if (!existsSync(logPath)) return { skipped: 'no determinism log (run npx tsx scripts/determinism.ts first)' };
  const log = JSON.parse(readFileSync(logPath, 'utf8'));
  const expRaw = existsSync(expPath) ? JSON.parse(readFileSync(expPath, 'utf8')) : null; const expected = expRaw ? (expRaw.summary ?? expRaw) : null;
  const page = await newPage(1280, 720);
  // 1) pure sim in the browser engine
  const pure = await page.evaluate(async (l) => await window.__popfront.replayHash(l), log);
  // 2) rendered replay at high speed, sampling GPU memory every round
  await page.evaluate((l) => { window.__popfront.playLog(l, 90); }, log);
  const t0 = Date.now();
  await page.waitForFunction((end) => { const g = window.__popfront.game; return g && (g.world.tick >= end || g.ended); }, { timeout: 15 * 60 * 1000, polling: 500 }, log.endTick);
  const rendered = await page.evaluate(() => { const g = window.__popfront.game; return { summary: g.world.summary(), gpu: g.gpu.samples, drift: g.gpu.drift(), prof: g.profiler.report() }; });
  await page.screenshot({ path: `${OUT}/replay-end.png` });
  await page.close();
  const strip = (s) => s && ({ cash: s.cash, lives: s.lives, pops: s.pops, round: s.round, tick: s.tick, state: s.state, hash: s.hash });
  return {
    endTick: log.endTick, expected: strip(expected), browserPure: strip(pure), browserRendered: strip(rendered.summary), seconds: (Date.now() - t0) / 1000,
    identical: !!expected && JSON.stringify(strip(expected)) === JSON.stringify(strip(pure)) && JSON.stringify(strip(pure)) === JSON.stringify(strip(rendered.summary)),
    gpuSamples: rendered.gpu.length, gpuFirst: rendered.gpu[0], gpuLast: rendered.gpu[rendered.gpu.length - 1], gpuDrift: rendered.drift, renderedProfiler: rendered.prof,
  };
}

try {
  if (only.includes('ui')) for (const [w, h] of quick ? [[1280, 720]] : [[1280, 720], [1920, 1080], [2560, 1440]]) { const r = await uiTest(w, h); report.ui.push(r); console.log(`UI ${r.res}: ${r.ok ? 'PASS' : 'FAIL'}`); for (const s of r.steps) console.log(`  ${s.ok ? '✓' : '✗'} ${s.name} ${s.ok ? '' : s.info}`); }
  if (only.includes('perf')) { report.perf = await perfTest(); const p = report.perf.profiler; console.log(`PERF: speed ${report.perf.effectiveSpeed.toFixed(2)}x balloons ${report.perf.minBalloons}-${report.perf.maxBalloons} projectiles min ${report.perf.minProjectiles} avg ${report.perf.avgProjectiles.toFixed(0)} defenders ${report.perf.setup.defenders}; frame avg ${p.avgFrame.toFixed(2)} ms, max ${p.maxFrame.toFixed(1)} ms, p99 ${p.p99} ms, spikes>25ms ${p.spikes}`); }
  if (only.includes('replay')) { report.replay = await replayTest(); console.log('REPLAY:', JSON.stringify({ identical: report.replay.identical, expected: report.replay.expected, browser: report.replay.browserPure, rendered: report.replay.browserRendered, gpuDrift: report.replay.gpuDrift })); }
} finally {
  await browser.close();
  if (server) server.kill();
}
report.pass = {
  ui: report.ui.length ? report.ui.every((r) => r.ok) : null,
  consoleErrors: report.consoleErrors.length === 0,
  perf: report.perf ? report.perf.profiler.maxFrame <= 25 && report.perf.minBalloons >= 1800 && report.perf.minProjectiles >= 500 && report.perf.setup.defenders >= 40 && report.perf.effectiveSpeed >= 2.7 : null,
  determinism: report.replay ? !!report.replay.identical : null,
  gpuFlat: report.replay && report.replay.gpuDrift !== undefined ? report.replay.gpuDrift <= 0.05 : null,
};
writeFileSync(`${OUT}/playtest-report.json`, JSON.stringify(report, null, 2));
const md = [`# Play-test report`, ``, `- URL: ${url}`, `- Browser: ${report.chrome} (headless, muted, isolated profile)`, `- Date: ${report.started}`, ``, `## Summary`, ...Object.entries(report.pass).map(([k, v]) => `- **${k}**: ${v === null ? 'not run' : v ? 'PASS' : 'FAIL'}`), ``, `## UI flows`,
  ...report.ui.flatMap((r) => [`### ${r.res} — ${r.ok ? 'PASS' : 'FAIL'}`, ...r.steps.map((s) => `- ${s.ok ? '✅' : '❌'} ${s.name}${s.info ? ` — \`${String(s.info).slice(0, 200)}\`` : ''}`), `![game](game-${r.res}.png)`, '']),
  `## Console errors`, report.consoleErrors.length ? report.consoleErrors.map((e) => `- ${e}`).join('\n') : 'None.', ``,
  `## Performance stress (1920×1080, 3× speed)`, report.perf ? `- Defenders: ${report.perf.setup.defenders}; balloons on screen (min over 12 s): ${report.perf.minBalloons}; projectiles avg/min: ${report.perf.avgProjectiles.toFixed(0)}/${report.perf.minProjectiles}\n- Frame CPU time avg ${report.perf.profiler.avgFrame.toFixed(2)} ms (sim ${report.perf.profiler.avgSim.toFixed(2)} ms, render ${report.perf.profiler.avgRender.toFixed(2)} ms), max ${report.perf.profiler.maxFrame.toFixed(1)} ms, p99 ${report.perf.profiler.p99} ms, frames over 25 ms: ${report.perf.profiler.spikes}\n\n![stress](stress-1920x1080.png)` : 'not run', ``,
  `## Determinism + GPU memory (rendered replay of a recorded game)`, report.replay ? '```json\n' + JSON.stringify({ identical: report.replay.identical, expected: report.replay.expected, browserPure: report.replay.browserPure, browserRendered: report.replay.browserRendered, gpuDrift: report.replay.gpuDrift, gpuFirst: report.replay.gpuFirst, gpuLast: report.replay.gpuLast }, null, 2) + '\n```' : 'not run',
].join('\n');
writeFileSync(`${OUT}/playtest-report.md`, md);
console.log('PASS summary', JSON.stringify(report.pass));
process.exit(Object.values(report.pass).some((v) => v === false) ? 1 : 0);
