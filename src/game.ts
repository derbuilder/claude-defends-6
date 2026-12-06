// In-game controller (owner: lead): fixed-step loop, input, placement, selection, event fan-out, autosave.
import * as THREE from 'three';
import { World, type DataRegistry } from './sim/world';
import type { GameConfig, InputLog, SimEvent, TargetMode, SpecialTargetMode, DefenderDef, HeroDef } from './sim/types';
import { MAP_W, MAP_H } from './sim/types';
import { Renderer } from './render/renderer';
import { buildMapScene, type MapScene } from './render/mapScene';
import { BalloonLayer } from './render/balloonLayer';
import { ProjectileLayer } from './render/projectileLayer';
import { Effects } from './render/effects';
import { DefenderLayer, rangeOf } from './render/defenderLayer';
import { Hud } from './ui/hud';
import type { AudioEngine } from './audio/audio';
import type { SfxId } from './data/ids';
import type { PowerId, Settings } from './meta/save';
import { Profiler } from './tools/profiler';
import { GpuMemTracker } from './tools/gpuMem';

export interface GameOpts {
  config: GameConfig;
  data: DataRegistry;
  renderer: Renderer;
  audio: AudioEngine;
  settings: Settings;
  icons: (defId: string) => string;
  heroIcon: string;
  heroSkin: number;
  resume?: InputLog | null;
  powers: Record<PowerId, number>;
  consumePower(p: PowerId): boolean;
  onEnd(kind: 'victory' | 'defeat', game: Game): void;
  onPause(game: Game): void;
  onAutosave(log: InputLog, round: number): void;
}

const FIRE_SFX: Record<string, SfxId> = {
  pinFlinger: 'fire_dart', spikeWheel: 'fire_spike', glaiveRanger: 'fire_glaive', powderKeg: 'fire_bomb', frostTotem: 'fire_ice', gooSprayer: 'fire_goo',
  sharpshooter: 'fire_rifle', deepDiver: 'fire_torpedo', corsair: 'fire_cannon', skyhawk: 'fire_plane', rotorPilot: 'fire_heli', siegeMortar: 'fire_mortar',
  rotaryGunner: 'fire_minigun', arcanist: 'fire_magic', prismTitan: 'fire_laser', ronin: 'fire_shuriken', alchemist: 'fire_potion', groveKeeper: 'fire_thorn',
  fruitOrchard: 'fire_fruit', caltropForge: 'fire_forge', outpost: 'fire_horn',
};

export class Game {
  readonly world: World;
  readonly mapScene: MapScene;
  readonly balloons: BalloonLayer;
  readonly projectiles: ProjectileLayer;
  readonly effects: Effects;
  readonly defenders: DefenderLayer;
  readonly hud: Hud;
  readonly profiler = new Profiler();
  readonly gpu: GpuMemTracker;
  speed = 1;
  paused = false;
  ended = false;
  selected: number | null = null;
  private acc = 0;
  private placing: { def: DefenderDef | null; hero: HeroDef | null } | null = null;
  private spotMode = false;
  private mouse = { px: -1, py: -1, x: -9999, y: -9999, inside: false };
  private lastCursor = { x: 0, y: 0, tick: -99 };
  private pendingRemove: string | null = null; private pendingRemoveAt = 0;
  private disposers: (() => void)[] = [];
  private canvas: HTMLCanvasElement;
  private lastFrame = 0;
  private time = 0;
  private musicTrack: 'calm' | 'intense' | 'boss' = 'calm';
  private gpuSampledRound = -1;
  /** Scripted input log (play-test replays): commands are issued right before the tick they were recorded on. */
  script: { commands: InputLog['commands']; i: number } | null = null;
  maxStepsPerFrame = 0;

  constructor(readonly opts: GameOpts) {
    const { renderer, data } = opts;
    this.canvas = renderer.gl.domElement;
    this.world = new World(opts.config, data);
    if (opts.resume) this.replay(opts.resume);
    // scene
    this.mapScene = buildMapScene(this.world.map, { quality: renderer.quality });
    renderer.world.add(this.mapScene.group);
    for (const id of this.world.removedObstacles) this.mapScene.removeObstacle(id);
    this.balloons = new BalloonLayer(renderer.camera);
    this.balloons.setColorblind(opts.settings.colorblind);
    this.projectiles = new ProjectileLayer();
    this.effects = new Effects(renderer.camera);
    this.defenders = new DefenderLayer();
    this.defenders.heroSkin = opts.heroSkin;
    renderer.dynamic.add(this.defenders.group, this.balloons.group, this.projectiles.group, this.effects.group);
    this.gpu = new GpuMemTracker(renderer.gl, renderer.scene);
    const hero = opts.config.heroId ? data.heroes[opts.config.heroId] ?? null : null;
    this.hud = new Hud(document.body, this.world, Object.values(data.defenders), hero, opts.icons, opts.heroIcon, {
      startRound: () => this.startOrSpeed(),
      toggleSpeed: () => { this.speed = this.speed > 1 ? 1 : 3; this.opts.audio.play('click'); },
      toggleAuto: () => { this.world.issue({ t: 'auto', on: !this.world.autoStart }); this.opts.audio.play('click'); },
      pause: () => this.requestPause(),
      beginPlace: (id) => this.beginPlace(id),
      beginPlaceHero: () => this.beginPlaceHero(),
      select: (id) => this.select(id),
      upgrade: (p) => this.upgrade(p),
      sell: () => this.sell(),
      cycleTarget: (d) => this.cycleTarget(d),
      setSpotMode: () => { this.spotMode = true; this.hud.toast('Click the map to set the target spot'); },
      ability: (id, ab) => { this.world.issue({ t: 'ability', id, ability: ab }); },
      withdrawBank: () => { if (this.selected !== null) this.world.issue({ t: 'collect', crate: -this.selected }); this.opts.audio.play('cash'); },
      usePower: (p) => this.usePower(p),
    });
    this.hud.powerCounts = { ...opts.powers };
    this.hud.debug = new URLSearchParams(location.search).has('debug');
    if (opts.settings.fastForwardDefault) this.speed = 3;
    if (opts.settings.autoStart && !this.world.autoStart) this.world.issue({ t: 'auto', on: true });
    this.bindInput();
    // prebuild: compile all shaders now (no mid-game compiles)
    renderer.precompile();
    this.opts.audio.music('calm');
    (window as unknown as { __pf: unknown }).__pf = this.debugApi();
  }

  /** Fast-forward a recorded input log (resume / replay). */
  private replay(log: InputLog) {
    const w = this.world;
    w.emitEvents = false;
    let i = 0;
    const cmds = log.commands;
    while (w.tick < log.endTick) {
      while (i < cmds.length && cmds[i].tick === w.tick) w.issue(cmds[i++].cmd);
      w.step();
    }
    w.emitEvents = true;
    w.drainEvents();
  }

  // -------------------------------------------------------------------------
  frame(nowMs: number) {
    const dtMs = this.lastFrame ? Math.min(100, nowMs - this.lastFrame) : 16.7;
    this.lastFrame = nowMs;
    const dt = dtMs / 1000;
    this.time += dt;
    const t0 = performance.now();
    let steps = 0;
    if (!this.paused && !this.ended) {
      this.acc += dt * 60 * this.speed;
      const maxSteps = this.maxStepsPerFrame || (this.speed === 1 ? 2 : this.speed); // no catch-up bursts at 3x
      const budget = this.script ? 1e9 : 9; // ms of sim per frame; the game slows slightly instead of hitching
      const wasWon = this.world.state === 'won';
      while (this.acc >= 1 && steps < maxSteps && (steps === 0 || performance.now() - t0 < budget)) {
        if (this.script) { const sc = this.script; while (sc.i < sc.commands.length && sc.commands[sc.i].tick === this.world.tick) this.world.issue(sc.commands[sc.i++].cmd); }
        this.world.step(); this.acc -= 1; steps++;
        if (this.world.state === 'defeat' || this.ended || (this.world.state === 'won' && !wasWon)) break; // stop exactly on the deciding tick
      }
      if (this.acc > 2 && !this.script) this.acc = 0; // drop backlog instead of spiralling
      if (this.script) this.acc = Math.min(this.acc, maxSteps);
    }
    const t1 = performance.now();
    const alpha = this.paused ? 1 : Math.min(1, Math.max(0, this.acc));
    for (const ev of this.world.drainEvents()) this.onEvent(ev);
    this.mapScene.update(this.time, dt);
    this.balloons.update(this.world, alpha, dt);
    this.projectiles.update(this.world, alpha, dt);
    this.defenders.update(this.world, alpha, dt, this.selected);
    this.updatePlacementGhost();
    this.effects.update(dt);
    this.hud.update(this.selected, this.speed, this.paused);
    this.opts.renderer.render();
    const t2 = performance.now();
    this.profiler.record(t2 - t0, t1 - t0, t2 - t1, steps, this.world.balloons.length, this.world.projectiles.length);
    if (this.opts.settings.showFps && Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this.hud.setFps(`${(1000 / Math.max(1, this.profiler.avg())).toFixed(0)} FPS`);
    if (this.hud.debug && (Math.floor(this.time * 4) !== Math.floor((this.time - dt) * 4))) {
      const r = this.opts.renderer.gl.info.render;
      this.hud.updateDebug({ fps: (1000 / Math.max(1, this.profiler.avg())).toFixed(0), 'frame ms (avg/max)': `${this.profiler.avg().toFixed(1)} / ${this.profiler.maxFrame.toFixed(1)}`, 'sim ms': this.profiler.avgSim().toFixed(2), 'render ms': this.profiler.avgRender().toFixed(2), balloons: this.world.balloons.length, projectiles: this.world.projectiles.length, defenders: this.world.defenders.length, 'draw calls': r.calls, triangles: r.triangles, tick: this.world.tick, hash: this.world.hash() });
    }
  }

  private onEvent(ev: SimEvent) {
    const a = this.opts.audio;
    const pan = (x: number) => ((x / MAP_W) * 2 - 1) * 0.6;
    this.effects.handle(ev, (id) => this.defenders.muzzleOf(id, this.world));
    switch (ev.e) {
      case 'pop': a.play(ev.type === 'lead' ? 'popLead' : ev.type === 'ceramic' ? 'popCeramic' : 'pop', { pitch: 0.85 + Math.random() * 0.3, pan: pan(ev.x), volume: 0.7 }); break;
      case 'blimpHit': a.play('blimpHit', { pan: pan(ev.x), volume: 0.5 }); break;
      case 'blimpPop': a.play('popBlimp', { pan: pan(ev.x) }); break;
      case 'leak': { a.play('leak'); const t = this.world.tracks[0]; const s = this.opts.renderer.worldToScreen(Math.min(MAP_W - 30, Math.max(30, t.x(t.length - 60))), Math.min(MAP_H - 30, Math.max(30, t.y(t.length - 60))), 20); if (ev.lives > 0) this.hud.floatText(`-${ev.lives}`, s.x, s.y, '#ff5a6e'); break; }
      case 'fire': { this.defenders.onFire(ev.defender); const d = this.world.defenderById(ev.defender); if (d) a.play(FIRE_SFX[d.defId] ?? 'fire_magic', { pan: pan(ev.x), volume: 0.45, pitch: 0.95 + Math.random() * 0.1 }); if (ev.visual === 'ice') a.play('freeze', { volume: 0.4 }); break; }
      case 'explode': a.play(ev.dmgType === 'cold' ? 'freeze' : 'explosion', { pan: pan(ev.x), volume: 0.5 }); break;
      case 'place': { const d = this.world.defenderById(ev.defender); a.play(d?.def?.footprint === 'water' ? 'placeWater' : 'place'); if (d) this.effects.ring(d.x, d.y, d.radius * 2.5, 0xffffff); break; }
      case 'upgrade': { a.play(ev.tier >= 3 ? 'upgradeBig' : 'upgrade'); const d = this.world.defenderById(ev.defender); if (d) this.effects.ring(d.x, d.y, d.radius * 3, ev.tier >= 5 ? 0xffd23f : 0x9ff3a0); break; }
      case 'sell': { a.play('sell'); break; }
      case 'roundStart': a.play('roundStart', { volume: 0.6 }); this.updateMusic(); break;
      case 'roundEnd': {
        a.play('roundEnd', { volume: 0.6 });
        this.opts.onAutosave(this.world.exportLog(), ev.round);
        if (this.gpuSampledRound !== ev.round) { this.gpuSampledRound = ev.round; this.gpu.measure('round ' + ev.round); }
        break;
      }
      case 'defeat': a.play('defeat'); this.ended = true; this.opts.onEnd('defeat', this); break;
      case 'victory': a.play('victory'); this.ended = true; this.opts.onEnd('victory', this); break;
      case 'heroLevel': a.play('levelUp'); this.hud.toast(`Hero reached level ${ev.level}!`); break;
      case 'bark': { const h = this.world.defenders.find((d) => d.isHero); if (h) { const s = this.opts.renderer.worldToScreen(h.x, h.y, 50); this.hud.bark(ev.text, s.x, s.y); } break; }
      case 'ability': a.play('ability'); break;
      case 'crate': a.play('crate', { volume: 0.5 }); break;
      case 'bossSpawn': a.play('upgradeBig'); this.hud.toast(`Puffington, the Patchwork King (Tier ${ev.tier}) floats in!`, 3200); this.updateMusic(); break;
      case 'bossPhase': {
        a.play('explosion', { volume: 0.8 }); a.play('freeze', { volume: 0.5 });
        this.effects.ring(ev.x, ev.y, 160, 0x7af0ff);
        this.hud.toast(ev.phase < 3 ? 'The King patches himself up: shield raised, escorts released!' : 'Last patch! He is furious and calls his escorts!', 2400);
        break;
      }
      case 'bossDefeated': {
        a.play('popBlimp'); a.play('victory', { volume: 0.6 });
        this.effects.ring(ev.x, ev.y, 220, 0xffd23f);
        const s = this.opts.renderer.worldToScreen(ev.x, ev.y, 60);
        if (ev.bounty) this.hud.floatText('+$' + ev.bounty, s.x, s.y, '#ffd23f');
        this.hud.toast(`The Patchwork King is popped! Tier ${ev.tier} defeated.`, 3200);
        this.updateMusic();
        break;
      }
      case 'error': a.play('error', { volume: 0.5 }); this.hud.toast(ev.msg); break;
    }
  }

  private updateMusic() {
    const r = this.world.round;
    const w = this.world;
    const bossUp = w.config.mode === 'bossEvent' && w.balloons.some((b) => b.alive && b.bossTier > 0);
    const want = bossUp || r >= 95 ? 'boss' : r >= 46 ? 'intense' : 'calm';
    if (want !== this.musicTrack) { this.musicTrack = want; this.opts.audio.music(want); }
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  startOrSpeed() {
    if (this.world.roundActive) { this.speed = this.speed > 1 ? 1 : 3; }
    else { this.world.issue({ t: 'start' }); if (this.ended && this.world.state === 'won') this.ended = false; }
    this.opts.audio.play('click');
  }
  beginPlace(id: string) {
    const def = this.world.data.defenders[id];
    if (!def) return;
    if (!this.world.canUseDefender(id)) { this.hud.toast('Not allowed in this mode'); return; }
    this.select(null);
    this.placing = { def, hero: null };
    this.spotMode = false;
    this.opts.audio.play('click');
  }
  beginPlaceHero() {
    const hero = this.world.config.heroId ? this.world.data.heroes[this.world.config.heroId] : null;
    if (!hero || this.world.heroPlaced) return;
    this.select(null);
    this.placing = { def: null, hero };
  }
  cancel() { this.placing = null; this.spotMode = false; this.defenders.hideGhost(); this.pendingRemove = null; }
  select(id: number | null) {
    this.selected = id;
    if (id !== null) { this.placing = null; this.defenders.hideGhost(); }
  }
  upgrade(path: 0 | 1 | 2) {
    if (this.selected === null) return;
    const d = this.world.defenderById(this.selected);
    if (!d || !d.def) return;
    const st = this.world.upgradeState(d, path);
    if (st !== 'ok') { this.opts.audio.play('error'); this.hud.toast(st === 'crosspath' ? 'That path is closed by your other upgrades' : st === 'locked' ? 'Earn more XP with this defender to unlock' : st === 'tier5Taken' ? 'Only one tier-5 of this path at a time' : 'Path complete'); return; }
    if (this.world.cash < this.world.upgradeCost(d, path)) { this.opts.audio.play('error'); this.hud.toast('Not enough cash'); return; }
    this.world.issue({ t: 'upgrade', id: d.id, path });
  }
  sell() {
    if (this.selected === null) return;
    if (this.world.config.mode === 'purist') { this.hud.toast('No selling in Purist Run'); return; }
    const d = this.world.defenderById(this.selected);
    if (d) { const s = this.opts.renderer.worldToScreen(d.x, d.y, 30); this.hud.floatText(`+$${this.world.sellPrice(d)}`, s.x, s.y, '#ffd23f'); }
    this.world.issue({ t: 'sell', id: this.selected });
    this.selected = null;
  }
  cycleTarget(dir: 1 | -1) {
    if (this.selected === null) return;
    const d = this.world.defenderById(this.selected);
    if (!d) return;
    const modes = (d.def?.targetModes ?? ['first', 'last', 'close', 'strong']) as (TargetMode | SpecialTargetMode)[];
    const i = modes.indexOf(d.targeting);
    const next = modes[(i + dir + modes.length) % modes.length];
    this.world.issue({ t: 'target', id: d.id, mode: next });
    this.opts.audio.play('click');
  }
  usePower(p: PowerId) {
    if (this.world.config.mode === 'purist') { this.hud.toast('No powers in Purist Run'); return; }
    const sandbox = this.world.config.mode === 'sandbox'; // sandbox: powers are free and never consume your inventory
    if (!sandbox && !(this.hud.powerCounts[p] > 0)) { this.hud.toast('Buy powers with Shells in the main menu'); this.opts.audio.play('error'); return; }
    if (p === 'instantDefender') {
      if (!this.world.canUseDefender('pinFlinger')) { this.hud.toast('Instant Defender drops a Pin Flinger, which this mode does not allow'); this.opts.audio.play('error'); return; }
      this.hud.toast('Click a spot to drop a free Pin Flinger (2-0-2)'); this.placing = { def: this.world.data.defenders['pinFlinger'], hero: null }; (this.placing as { power?: boolean }).power = true; return;
    }
    if (!sandbox) { if (!this.opts.consumePower(p)) return; this.hud.powerCounts[p]--; }
    this.world.issue({ t: 'power', power: p });
    this.opts.audio.play('ability');
  }
  requestPause() {
    if (this.ended) return;
    this.paused = true;
    this.opts.onPause(this);
  }
  resume() { this.paused = false; this.lastFrame = 0; }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------
  private bindInput() {
    const c = this.canvas;
    const onMove = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      this.mouse.px = e.clientX - r.left; this.mouse.py = e.clientY - r.top;
      this.mouse.inside = this.mouse.px >= 0 && this.mouse.py >= 0 && this.mouse.px <= r.width && this.mouse.py <= r.height;
      const w = this.opts.renderer.screenToWorld(this.mouse.px, this.mouse.py);
      this.mouse.x = w.x; this.mouse.y = w.y;
      this.maybeSendCursor();
    };
    const onDown = (e: PointerEvent) => {
      this.opts.audio.unlock();
      if (e.button === 2) { this.cancel(); this.select(null); return; }
      if (e.button !== 0) return;
      onMove(e);
      this.click(this.mouse.x, this.mouse.y, e.shiftKey);
    };
    const onLeave = () => { this.mouse.inside = false; };
    const onCtx = (e: Event) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => this.onKey(e);
    const onVis = () => { if (document.hidden && !this.paused && !this.ended) this.requestPause(); };
    c.addEventListener('pointermove', onMove);
    c.addEventListener('pointerdown', onDown);
    c.addEventListener('pointerleave', onLeave);
    c.addEventListener('contextmenu', onCtx);
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    this.disposers.push(() => { c.removeEventListener('pointermove', onMove); c.removeEventListener('pointerdown', onDown); c.removeEventListener('pointerleave', onLeave); c.removeEventListener('contextmenu', onCtx); window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); });
  }

  private maybeSendCursor() {
    const needs = this.world.defenders.some((d) => d.def?.motion === 'cursor' || (d.def?.motion === 'heli' && d.targeting === 'follow'));
    if (!needs || !this.mouse.inside) return;
    const dx = this.mouse.x - this.lastCursor.x, dy = this.mouse.y - this.lastCursor.y;
    if (dx * dx + dy * dy < 100 || this.world.tick - this.lastCursor.tick < 10) return; // ≤6 commands/s at 1x keeps the save log small
    this.lastCursor = { x: this.mouse.x, y: this.mouse.y, tick: this.world.tick };
    this.world.issue({ t: 'cursor', x: Math.round(this.mouse.x), y: Math.round(this.mouse.y) });
  }

  private click(x: number, y: number, shift: boolean) {
    const w = this.world;
    if (this.paused || this.ended) return;
    if (this.spotMode && this.selected !== null) {
      this.world.issue({ t: 'spot', id: this.selected, x: Math.round(x), y: Math.round(y) });
      const d = w.defenderById(this.selected);
      if (d?.def?.motion === 'heli' && d.targeting !== 'lockSpot') w.issue({ t: 'target', id: d.id, mode: 'lockSpot' });
      this.spotMode = false; this.opts.audio.play('click');
      return;
    }
    if (this.placing) {
      const { def, hero } = this.placing;
      const fp = def ? def.footprint : hero!.footprint, rad = def ? def.radius : hero!.radius;
      const err = w.placementError(fp, rad, x, y);
      const power = (this.placing as { power?: boolean }).power;
      const price = def ? w.defPrice(def.id) : w.heroPrice();
      if (err) { this.hud.toast(err); this.opts.audio.play('error'); return; }
      if (!power && w.cash < price) { this.hud.toast('Not enough cash'); this.opts.audio.play('error'); return; }
      const rx = Math.round(x * 10) / 10, ry = Math.round(y * 10) / 10;
      if (power) {
        const free = w.config.mode === 'sandbox';
        if (free || this.opts.consumePower('instantDefender')) { if (!free) this.hud.powerCounts.instantDefender--; w.issue({ t: 'power', power: 'instantDefender', x: rx, y: ry, def: 'pinFlinger' }); }
        this.placing = null; this.defenders.hideGhost(); return;
      }
      if (def) w.issue({ t: 'place', def: def.id, x: rx, y: ry }); else w.issue({ t: 'placeHero', x: rx, y: ry });
      if (!shift || hero) { this.placing = null; this.defenders.hideGhost(); }
      return;
    }
    // an obstacle clear needs two clicks on the same obstacle within a few seconds, nothing in between
    const pendingObstacle = this.pendingRemove !== null && performance.now() - this.pendingRemoveAt < 3000 ? this.pendingRemove : null;
    this.pendingRemove = null;
    // crates
    for (const c of w.crates) { const dx = c.x - x, dy = c.y - y; if (dx * dx + dy * dy < 22 * 22) { w.issue({ t: 'collect', crate: c.id }); const s = this.opts.renderer.worldToScreen(c.x, c.y, 10); this.hud.floatText(`+$${c.value}`, s.x, s.y, '#ffd23f'); this.opts.audio.play('cash'); return; } }
    // defenders (vehicles too)
    let best: number | null = null, bd = Infinity;
    for (const d of w.defenders) {
      for (const [px, py] of [[d.x, d.y], [d.ex, d.ey]]) {
        const dx = px - x, dy = py - y, dd = dx * dx + dy * dy;
        if (dd < (d.radius + 8) ** 2 && dd < bd) { bd = dd; best = d.id; }
      }
    }
    if (best !== null) { this.select(best); this.opts.audio.play('click'); return; }
    // obstacles
    for (const o of w.map.obstacles) {
      if (w.removedObstacles.has(o.id) || o.removeCost <= 0) continue;
      const dx = o.x - x, dy = o.y - y;
      if (dx * dx + dy * dy < o.radius * o.radius) {
        if (pendingObstacle === o.id) { w.issue({ t: 'removeObstacle', obstacle: o.id }); setTimeout(() => { if (w.removedObstacles.has(o.id)) this.mapScene.removeObstacle(o.id); }, 50); }
        else { this.pendingRemove = o.id; this.pendingRemoveAt = performance.now(); this.hud.toast(`Click again to clear this ${o.kind} for $${o.removeCost}`, 2500); }
        return;
      }
    }
    this.select(null);
  }

  private onKey(e: KeyboardEvent) {
    if (this.ended) return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (document.body.classList.contains('menu-open')) return;
    this.opts.audio.unlock();
    const k = e.key;
    if (k === 'F3' || k === '`') { this.hud.debug = !this.hud.debug; if (!this.hud.debug) this.hud.updateDebug({}); e.preventDefault(); return; }
    if (this.paused) return;
    if (k === 'Escape') {
      if (this.placing || this.spotMode) { this.cancel(); return; }
      if (this.selected !== null) { this.select(null); return; }
      this.requestPause(); return;
    }
    if (k === ' ') { this.startOrSpeed(); e.preventDefault(); return; }
    if (this.selected !== null) {
      if (k === ',') return this.upgrade(0);
      if (k === '.') return this.upgrade(1);
      if (k === '/') { e.preventDefault(); return this.upgrade(2); }
      if (k === 'Tab') { e.preventDefault(); return this.cycleTarget(e.shiftKey ? -1 : 1); }
      if (k === 'Delete' || k === 'Backspace') return this.sell();
    }
    const lower = k.toLowerCase();
    if (lower.length === 1) {
      const def = Object.values(this.world.data.defenders).find((d) => d.hotkey === lower);
      if (def) { this.beginPlace(def.id); return; }
      if (lower === 'u' && this.world.config.heroId) { this.beginPlaceHero(); return; }
    }
  }

  private updatePlacementGhost() {
    if (!this.placing || !this.mouse.inside) { if (!this.placing) this.defenders.hideGhost(); else this.defenders.setGhost(null, null, 0, 0, false, 0); return; }
    const { def, hero } = this.placing;
    const fp = def ? def.footprint : hero!.footprint, rad = def ? def.radius : hero!.radius;
    const err = this.world.placementError(fp, rad, this.mouse.x, this.mouse.y);
    const price = def ? this.world.defPrice(def.id) : this.world.heroPrice();
    const ok = !err && (this.world.cash >= price || !!(this.placing as { power?: boolean }).power);
    let range = 120;
    if (def) { for (const a of def.attacks) if (a.kind !== 'income' && a.range < 9000) range = Math.max(range === 120 ? 0 : range, a.range); if (def.buff) range = Math.max(range, def.buff.range); if (def.attacks.every((a) => a.range >= 9000 || a.kind === 'income')) range = def.buff?.range ?? 9999; }
    else if (hero) range = Math.max(...hero.attacks.map((a) => a.range));
    this.defenders.setGhost(def, hero, this.mouse.x, this.mouse.y, ok, range);
  }

  debugApi() {
    return {
      game: this, world: this.world, profiler: this.profiler, gpu: this.gpu, THREE,
      hash: () => this.world.hash(), summary: () => this.world.summary(), rangeOf,
    };
  }

  destroy() {
    for (const d of this.disposers) d();
    this.hud.destroy();
    const r = this.opts.renderer;
    r.world.remove(this.mapScene.group);
    this.mapScene.dispose();
    // free every per-game GPU buffer (instanced layers, model arena, pools); shared materials stay compiled
    const seen = new Set<THREE.BufferGeometry>();
    r.dynamic.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose();
      if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
    });
    r.dynamic.clear();
  }
}
