// Boot + app shell (owner: lead).
import './ui/hud.css';
import * as THREE from 'three';
import { Renderer } from './render/renderer';
import { buildMapScene, type MapScene } from './render/mapScene';
import { drawMapThumbnail } from './render/mapThumb';
import { IconFactory } from './render/icons3d';
import { Game } from './game';
import { Menus } from './ui/menus';
import { createAudio } from './audio/audio';
import { loadSave, writeSave, type SaveData, type Settings, type PowerId } from './meta/save';
import { computeRewards, applyRewards, continueCost, tierLocks, heroSkinId, usePower, type GameResult } from './meta/progression';
import { checkAchievements, applyAchievements, achievement } from './meta/achievements';
import { bonusesFromSkills } from './meta/skilltree';
import { DEFENDERS, DEFENDER_MAP } from './data/defenders';
import { HEROES } from './data/heroes';
import { MAPS } from './data/maps';
import { World, type DataRegistry } from './sim/world';
import type { GameConfig, InputLog, Difficulty, SubMode } from './sim/types';
import { DIFFICULTIES, MODES as SIM_MODES } from './sim/economy';
import credits from '../CREDITS.md?raw';

const DATA: DataRegistry = { defenders: DEFENDER_MAP, heroes: Object.fromEntries(HEROES.map((h) => [h.id, h])), maps: Object.fromEntries(MAPS.map((m) => [m.id, m])) };

const params = new URLSearchParams(location.search);
let save: SaveData = loadSave();
const audio = createAudio();
const canvas = document.getElementById('game') as HTMLCanvasElement;
const boot = document.getElementById('boot')!;
const bootBar = boot.querySelector('i') as HTMLElement;
const setBoot = (f: number) => { bootBar.style.width = `${Math.round(f * 100)}%`; };

const renderer = new Renderer(canvas, (params.get('quality') as Settings['quality']) ?? save.settings.quality);
const icons = new IconFactory(renderer.gl);
const defIcons = new Map<string, string>();
const heroIcons = new Map<string, string>();
const thumbs = new Map<string, HTMLCanvasElement>();

let game: Game | null = null;
let backdrop: MapScene | null = null;
let backdropMap = 0;
let lastCfg: GameConfig | null = null;
let playStart = 0;


function commit(s: SaveData) { save = s; writeSave(save); }

function applySettings(s: Settings) {
  audio.setVolume('master', s.master); audio.setVolume('sfx', s.sfx); audio.setVolume('music', s.music);
  if (renderer.quality !== s.quality) { renderer.setQuality(s.quality); resize(); }
  if (game) game.balloons.setColorblind(s.colorblind);
}

function resize() {
  const r = canvas.getBoundingClientRect();
  renderer.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
}

function heroSkinIndex(heroId: string): number {
  const h = DATA.heroes[heroId]; if (!h) return 0;
  const id = heroSkinId(save, h);
  return Math.max(0, h.skins.findIndex((s) => s.id === id));
}

function setBackdrop(on: boolean) {
  if (on && !backdrop) {
    backdrop = buildMapScene(MAPS[backdropMap % MAPS.length], { quality: renderer.quality });
    renderer.world.add(backdrop.group);
  } else if (!on && backdrop) {
    renderer.world.remove(backdrop.group); backdrop.dispose(); backdrop = null;
  }
}

const menus = new Menus({
  root: document.body,
  maps: MAPS, defenders: DEFENDERS, heroes: HEROES,
  getSave: () => save,
  commit,
  sfx: (id) => audio.play(id),
  music: (t) => audio.music(t),
  applySettings,
  mapThumb: (id) => {
    let c = thumbs.get(id);
    if (!c) { c = document.createElement('canvas'); c.width = 360; c.height = 216; const m = MAPS.find((x) => x.id === id); if (m) drawMapThumbnail(m, c); thumbs.set(id, c); }
    return c;
  },
  defenderIcon: (id) => defIcons.get(id) ?? '',
  heroIcon: (heroId, skinId) => {
    const key = heroId + ':' + skinId;
    let u = heroIcons.get(key);
    if (!u) { const h = DATA.heroes[heroId]; const idx = h ? Math.max(0, h.skins.findIndex((s) => s.id === skinId)) : 0; u = h ? icons.hero(h, idx) : ''; heroIcons.set(key, u); }
    return u;
  },
  credits,
  onPlay: (cfg) => startGame(cfg.mapId, cfg.difficulty, cfg.mode, cfg.heroId, null),
  onResume: () => { const mg = save.midGame; if (mg) startGame(mg.log.config.mapId, mg.log.config.difficulty, mg.log.config.mode, mg.log.config.heroId ?? null, mg.log); },
});

/** Is this (map, difficulty, mode, hero) something the current build can actually start? */
function validGame(mapId: string, difficulty: string, mode: string, heroId: string | null | undefined): boolean {
  return !!DATA.maps[mapId] && difficulty in DIFFICULTIES && mode in SIM_MODES && (!heroId || !!DATA.heroes[heroId]);
}

/** Games already settled (rewards granted) — a game is settled exactly once, even after freeplay. */
const settledGames = new WeakMap<Game, ReturnType<typeof settleNow>>();

function startGame(mapId: string, difficulty: Difficulty, mode: SubMode, heroId: string | null, resume: InputLog | null, cfgOverride?: GameConfig) {
  const c0 = cfgOverride ?? resume?.config;
  if (!validGame(c0?.mapId ?? mapId, c0?.difficulty ?? difficulty, c0?.mode ?? mode, c0 ? c0.heroId : heroId)) {
    // unknown map/difficulty/mode (old or edited save, bad URL): never leave the player without UI
    if (resume) commit({ ...save, midGame: null });
    toMenu();
    menus.toast(resume ? 'That saved game can no longer be resumed and was removed.' : 'That game could not be started.');
    return;
  }
  try {
    startGameUnchecked(mapId, difficulty, mode, heroId, resume, cfgOverride);
  } catch (e) {
    console.warn('[popfront] could not start game', e);
    if (resume) commit({ ...save, midGame: null });
    toMenu();
    menus.toast(resume ? 'That saved game could not be resumed and was removed.' : 'That game could not be started.');
  }
}

function startGameUnchecked(mapId: string, difficulty: Difficulty, mode: SubMode, heroId: string | null, resume: InputLog | null, cfgOverride?: GameConfig) {
  stopGame();
  setBackdrop(false);
  document.body.classList.remove('menu-mode');
  menus.hide();
  const seedParam = params.get('seed');
  const cfg: GameConfig = cfgOverride ?? (resume ? resume.config : {
    mapId, difficulty, mode, heroId,
    seed: seedParam ? parseInt(seedParam, 10) : (Math.floor(performance.now() * 1000) ^ (Date.now() & 0xffffffff)) >>> 0,
    bonuses: bonusesFromSkills(save.skills),
    tierLocks: mode === 'sandbox' ? undefined : tierLocks(save, DEFENDERS),
  });
  lastCfg = cfg; playStart = performance.now();
  resize();
  const skin = cfg.heroId ? heroSkinIndex(cfg.heroId) : 0;
  const heroIcon = cfg.heroId && DATA.heroes[cfg.heroId] ? icons.hero(DATA.heroes[cfg.heroId], skin) : '';
  game = new Game({
    config: cfg, data: DATA, renderer, audio, settings: save.settings,
    icons: (id) => defIcons.get(id) ?? '', heroIcon, heroSkin: skin, resume,
    powers: { ...save.powers },
    consumePower: (p: PowerId) => { const s = usePower(save, p); if (!s) return false; commit(s); return true; },
    onEnd: (kind, g) => finishGame(kind, g),
    onPause: (g) => menus.showPause({
      onResume: () => g.resume(),
      onRestart: () => { if (lastCfg) startGame(lastCfg.mapId, lastCfg.difficulty, lastCfg.mode, lastCfg.heroId ?? null, null); },
      onSettings: () => menus.showSettings(),
      onMenu: () => { commit({ ...save, midGame: null }); toMenu(); },
      onSaveQuit: () => { autosave(g.world.exportLog(), g.world.round); toMenu(); },
    }),
    onAutosave: (log, round) => autosave(log, round),
  });
  resize();
}

/** Drop cursor commands that a later cursor command in the same tick overrides (identical replay, smaller save). */
function compactLog(log: InputLog): InputLog {
  const out: InputLog['commands'] = [];
  for (const c of log.commands) {
    const prev = out[out.length - 1];
    if (prev && prev.tick === c.tick && prev.cmd.t === 'cursor' && c.cmd.t === 'cursor') out[out.length - 1] = c;
    else out.push(c);
  }
  return { ...log, commands: out };
}

let autosaveWarned = false;
function autosave(log: InputLog, round: number) {
  if (log.config.mode === 'sandbox') return;
  const next = { ...save, midGame: { log: compactLog(log), savedAt: Date.now(), mapId: log.config.mapId, round } };
  save = next;
  if (writeSave(next)) return;
  // storage full: keep the profile (Shells, XP, unlocks) safe and tell the player once
  writeSave({ ...next, midGame: null });
  if (!autosaveWarned) { autosaveWarned = true; game?.hud.toast('Autosave failed: browser storage is full. Your profile is safe, but this game cannot be resumed later.', 4500); }
}

function resultOf(g: Game, won: boolean): GameResult {
  const w = g.world;
  const map = w.map;
  return {
    mapId: map.id, mapDifficulty: map.difficulty, difficulty: w.config.difficulty, mode: w.config.mode, won,
    roundReached: w.round, totalRounds: DIFFICULTIES[w.config.difficulty].lastRound, popsByDefender: { ...w.stats.popsByDef },
    totalPops: w.stats.pops, cashEarned: w.stats.cashEarned, livesLost: w.stats.livesLost, blimpsPopped: w.stats.blimpsPopped,
    defendersPlaced: w.stats.defendersPlaced, upgradesBought: w.stats.upgradesBought, tier5Bought: w.stats.tier5Bought,
    abilitiesUsed: w.stats.abilitiesUsed, bossesDefeated: w.stats.bossesDefeated, heroId: w.config.heroId ?? null, continuesUsed: w.stats.continuesUsed, playTimeSec: Math.round((performance.now() - playStart) / 1000),
  };
}

function settle(g: Game, won: boolean) {
  const done = settledGames.get(g);
  if (done) { commit({ ...save, midGame: null }); return done; }
  const r = settleNow(g, won);
  settledGames.set(g, r);
  return r;
}

function settleNow(g: Game, won: boolean) {
  const result = resultOf(g, won);
  const rewards = computeRewards(result, save);
  let s = applyRewards(save, result, rewards);
  const ids = checkAchievements(s, result);
  s = applyAchievements(s, ids);
  s.midGame = null;
  commit(s);
  return { rewards, ach: ids.map((id) => achievement(id)).filter(Boolean).map((a) => ({ name: a!.name, desc: a!.desc })) };
}

function finishGame(kind: 'victory' | 'defeat', g: Game) {
  if (kind === 'victory') {
    const { rewards, ach } = settle(g, true);
    menus.showVictory({ round: g.world.round, medal: rewards.medal, rewards, newAchievements: ach }, {
      onFreeplay: () => { g.ended = false; g.resume(); },
      onMenu: () => toMenu(),
    });
  } else {
    const cost = continueCost(g.world.round, g.world.stats.continuesUsed);
    const canContinue = g.world.config.mode !== 'purist';
    menus.showDefeat({ round: g.world.round, canContinue, continueCost: cost, shells: save.shells }, {
      onContinue: () => {
        if (save.shells < cost) return;
        commit({ ...save, shells: save.shells - cost });
        g.world.issue({ t: 'continue' }); // counted in world.stats.continuesUsed (survives Save & Quit → Resume)
        g.ended = false; g.resume();
      },
      onRestart: () => { settle(g, false); if (lastCfg) startGame(lastCfg.mapId, lastCfg.difficulty, lastCfg.mode, lastCfg.heroId ?? null, null); },
      onMenu: () => { settle(g, false); toMenu(); },
    });
  }
}

function stopGame() { if (game) { game.destroy(); game = null; } }
function toMenu() {
  stopGame();
  document.body.classList.add('menu-mode');
  backdropMap++;
  resize();
  setBackdrop(true);
  renderer.precompile();
  menus.showMain();
  audio.music('menu');
}

// --- main loop -------------------------------------------------------------
let cam0 = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  document.body.classList.toggle('menu-open', menus.visible);
  if (game) { game.frame(now); return; }
  if (backdrop) {
    cam0 += 0.016;
    backdrop.update(now / 1000, 0.016);
    renderer.render();
  }
}

async function bootApp() {
  document.body.classList.add('menu-mode');
  resize();
  new ResizeObserver(() => resize()).observe(canvas);
  window.addEventListener('resize', resize);
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  applySettings(save.settings);
  // prebuild icons for every defender + hero (all models built at load)
  const total = DEFENDERS.length + HEROES.length;
  let i = 0;
  for (const d of DEFENDERS) { defIcons.set(d.id, icons.defender(d)); setBoot(++i / total * 0.8); if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0)); }
  for (const h of HEROES) { heroIcons.set(h.id + ':' + h.skins[0].id, icons.hero(h, 0)); setBoot(++i / total * 0.8); }
  setBackdrop(true);
  renderer.precompile();
  setBoot(1);
  boot.remove();
  audio.music('menu');
  menus.showMain();
  requestAnimationFrame(loop);
  // Testing hooks
  (window as unknown as Record<string, unknown>).__popfront = {
    THREE, DATA, startGame, menus, get game() { return game; }, get save() { return save; }, renderer,
    playLog: (log: InputLog, speed = 60) => {
      const c = log.config;
      startGame(c.mapId, c.difficulty, c.mode, c.heroId ?? null, null, c);
      game!.script = { commands: log.commands, i: 0 };
      game!.speed = speed; game!.maxStepsPerFrame = speed;
      return game;
    },
    replayHash: async (log: InputLog) => { const w = new World(log.config, DATA); w.emitEvents = false; let k = 0; while (w.tick < log.endTick) { while (k < log.commands.length && log.commands[k].tick === w.tick) w.issue(log.commands[k++].cmd); w.step(); } return w.summary(); },
  };
  if (params.get('autostart')) {
    const [mapId, diff, mode] = params.get('autostart')!.split(',');
    startGame(mapId ?? MAPS[0].id, (diff as Difficulty) ?? 'steady', (mode as SubMode) ?? 'standard', params.get('hero'), null);
  }
}

window.addEventListener('error', (e) => console.error('[popfront] uncaught', e.message));
bootApp().catch((e) => { console.error(e); boot.textContent = 'Failed to start: ' + (e as Error).message; });
