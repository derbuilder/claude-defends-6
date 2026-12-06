// Showcase screenshots: every map mid-battle (sandbox), plus menus and colour-blind mode. Isolated, muted headless Chrome.
// Usage: node scripts/showcase.mjs [--url http://localhost:5173]
import puppeteer from 'puppeteer-core';
import { mkdirSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const OUT = 'reports/showcase';
mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
let url = args.includes('--url') ? args[args.indexOf('--url') + 1] : null;
let server = null;
function run(cmd, a) { return new Promise((res, rej) => { const p = spawn(cmd, a, { stdio: 'inherit' }); p.on('exit', (c) => (c ? rej(new Error(cmd + ' failed')) : res())); }); }
if (!url) {
  await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-playtest', '--emptyOutDir', '--logLevel', 'warn']);
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-playtest', '--port', '5176', '--strictPort', '--bypass-lock'], { stdio: 'ignore' });
  url = 'http://localhost:5176/';
  // wait until the preview server answers (slow machines / busy CPU)
  for (let i = 0; i < 100; i++) { try { const r = await fetch(url); if (r.ok) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 200)); }
}
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'popfront-show-')),
  args: ['--mute-audio', '--no-first-run', '--disable-extensions', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=user-gesture-required'],
  defaultViewport: null,
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
async function open(q, w = 1920, h = 1080) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url + q, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.getElementById('boot') && window.__popfront, { timeout: 60000 });
  return page;
}

const MAPS = ['picnic-park', 'gull-harbour', 'dustbowl-canyon', 'frostvale', 'cinderworks', 'skyreach'];
const LINEUPS = [
  ['pinFlinger', 'glaiveRanger', 'powderKeg', 'arcanist', 'rotaryGunner', 'frostTotem', 'prismTitan', 'ronin', 'gooSprayer', 'sharpshooter', 'fruitOrchard', 'alchemist'],
  ['corsair', 'deepDiver', 'spikeWheel', 'skyhawk', 'groveKeeper', 'pinFlinger', 'siegeMortar', 'outpost', 'arcanist', 'caltropForge', 'corsair', 'powderKeg'],
];
try {
  // menu
  { const p = await open('?mute=1'); await sleep(1500); await p.screenshot({ path: `${OUT}/00-main-menu.png` }); await p.close(); }
  for (let mi = 0; mi < MAPS.length; mi++) {
    const map = MAPS[mi];
    const page = await open(`?mute=1&autostart=${map},steady,sandbox&seed=${mi + 3}&hero=${['tamsin', 'hollis', 'seraphine', 'barnaby'][mi % 4]}`);
    await page.waitForFunction(() => window.__popfront.game, { timeout: 30000 });
    await sleep(500);
    const sel = await page.evaluate((lineup) => {
      const g = window.__popfront.game; const w = g.world; const D = w.data.defenders;
      const spots = [];
      for (let y = 40; y < 690; y += 26) for (let x = 40; x < 1170; x += 26) {
        let near = Infinity; for (const t of w.tracks) near = Math.min(near, t.distanceTo(x, y));
        if (near < 40 || near > 120) continue;
        if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 95)) continue;
        spots.push({ x, y });
      }
      // deterministic spread: take every k-th spot
      const k = Math.max(1, Math.floor(spots.length / lineup.length));
      let placed = 0;
      for (let i = 0; i < spots.length && placed < lineup.length; i += 1) {
        if (i % k) continue;
        const id = lineup[placed]; const d = D[id]; const s = spots[i];
        if (w.placementError(d.footprint, d.radius, s.x, s.y)) { if (d.footprint === 'water') placed++; continue; }
        w.issue({ t: 'place', def: id, x: s.x, y: s.y }); w.step(); placed++;
      }
      // hero
      const hs = spots.find((s) => !w.placementError('land', 18, s.x, s.y));
      if (hs) { w.issue({ t: 'placeHero', x: hs.x, y: hs.y }); w.step(); }
      w.defenders.forEach((d, i) => {
        if (d.isHero) return;
        const a = i % 3, b = (i + 1) % 3, ta = 2 + (i % 4), tb = Math.min(2, i % 3);
        for (let t = 0; t < ta; t++) w.issue({ t: 'upgrade', id: d.id, path: a });
        for (let t = 0; t < tb; t++) w.issue({ t: 'upgrade', id: d.id, path: b });
      });
      w.step();
      // a crowd of balloons + blimps along the track
      const types = ['red', 'blue', 'green', 'yellow', 'pink', 'black', 'white', 'purple', 'lead', 'zebra', 'rainbow', 'ceramic'];
      for (let ti = 0; ti < w.tracks.length; ti++) {
        const t = w.tracks[ti];
        for (let i = 0; i < 140; i++) w.spawnBalloon(types[i % types.length], { camo: i % 11 === 0, regrow: i % 7 === 0, fortified: i % 9 === 0 }, ti, t.length * (0.05 + 0.85 * i / 140), -1, 'red');
        w.spawnBalloon('hauler', {}, ti, t.length * 0.42, -1, 'red');
        w.spawnBalloon('bruiser', {}, ti, t.length * 0.25, -1, 'red');
        if (ti === 0) w.spawnBalloon('colossus', {}, ti, t.length * 0.12, -1, 'red');
      }
      g.speed = 1;
      const pick = w.defenders.find((d) => !d.isHero && d.tiers.some((x) => x >= 3));
      if (pick) g.select(pick.id);
      return pick ? pick.defId : null;
    }, LINEUPS[mi % 2]);
    await sleep(1800);
    await page.screenshot({ path: `${OUT}/${String(mi + 1).padStart(2, '0')}-${map}.png` });
    if (mi === 0) {
      await page.evaluate(() => { const g = window.__popfront.game; g.balloons.setColorblind(true); g.select(null); });
      await sleep(600);
      await page.screenshot({ path: `${OUT}/07-colourblind-${map}.png` });
    }
    console.log('shot', map, 'selected', sel);
    await page.close();
  }
} finally {
  await browser.close();
  if (server) server.kill();
}
console.log(errors.length ? 'console errors:\n' + errors.join('\n') : 'no console errors');
