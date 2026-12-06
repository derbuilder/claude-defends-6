// All out-of-game menu screens + in-game dialogs (pause / defeat / victory), as plain DOM overlays.
import './styles.css';
import type { DefenderCategory, DefenderDef, Difficulty, HeroDef, MapDef, MapDifficulty, SubMode } from '../sim/types';
import type { SfxId } from '../data/ids';
import { cloneSave, defaultSave, exportSaveFile, importSaveText, POWER_IDS, type PowerId, type SaveData, type Settings } from '../meta/save';
import {
  buyHero, buyPower, buySkin, DIFFICULTIES, DIFFICULTY_INFO, equipSkin, heroSkinId, isHeroOwned, isSkinOwned, MAP_DIFFICULTY_INFO,
  medalKey, MODE_INFO, MODES, parseMedalKey, POWER_INFO, POWER_PRICES, selectHero, tierThresholds, xpProgress,
} from '../meta/progression';
import { bonusesFromSkills, buySkill, SKILL_CATEGORIES, SKILL_CATEGORY_NAMES, SKILL_NODES, skillState } from '../meta/skilltree';
import { ACHIEVEMENTS } from '../meta/achievements';
import { iconSvg } from './icons';

export interface MenuDeps {
  root: HTMLElement;
  maps: MapDef[]; defenders: DefenderDef[]; heroes: HeroDef[];
  getSave(): SaveData; commit(s: SaveData): void;
  sfx(id: SfxId): void; music(track: 'menu' | 'calm' | 'intense' | 'boss' | null): void; applySettings(s: Settings): void;
  mapThumb(mapId: string): HTMLCanvasElement;
  defenderIcon(defId: string): string;
  heroIcon(heroId: string, skinId: string): string;
  credits: string;
  onPlay(cfg: { mapId: string; difficulty: Difficulty; mode: SubMode; heroId: string | null }): void;
  onResume(): void;
}

type Child = Node | string | null | undefined | false;
interface HProps {
  cls?: string; text?: string; html?: string; title?: string; style?: string;
  attrs?: Record<string, string>;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: HProps | string | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const p: HProps = typeof props === 'string' ? { cls: props } : props ?? {};
  if (p.cls) el.className = p.cls;
  if (p.text != null) el.textContent = p.text;
  if (p.html != null) el.innerHTML = p.html;
  if (p.title) el.title = p.title;
  if (p.style) el.setAttribute('style', p.style);
  if (p.attrs) for (const [k, v] of Object.entries(p.attrs)) el.setAttribute(k, v);
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
function icon(id: string, color?: string, cls = 'pf-ico'): HTMLSpanElement {
  return h('span', { cls, html: iconSvg(id, color ?? '#ffffff', 32) });
}
function fmt(n: number): string {
  return Math.floor(n).toLocaleString('en-US');
}
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
function fmtTime(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${Math.floor(sec % 60)}s`;
}

const CATEGORY_COLORS: Record<DefenderCategory, string> = { primary: '#ff6f61', military: '#4f9d4a', magic: '#8e5cd9', support: '#f5a623' };
const CATEGORY_ICONS: Record<DefenderCategory, string> = { primary: 'dart', military: 'cannon', magic: 'orb', support: 'fruit' };
const MEDAL_COLORS: Record<Difficulty, string> = { breeze: '#45d0bd', steady: '#c9d3df', brutal: '#ffc933', nightmare: '#b678ff' };
const BALLOON_COLORS = ['#ff5a5f', '#3fa7ff', '#4cd26b', '#ffd23f', '#ff8fd0', '#9b6bff', '#ff9f43', '#2ee6c9'];
const MAP_DIFFS: MapDifficulty[] = ['beginner', 'intermediate', 'advanced', 'expert'];

type ScreenId = 'main' | 'maps' | 'difficulty' | 'modes' | 'heroPick' | 'heroes' | 'powers' | 'collection' | 'skills'
  | 'achievements' | 'stats' | 'settings' | 'credits' | 'pause' | 'defeat' | 'victory';

type PauseCb = { onResume(): void; onRestart(): void; onSettings(): void; onMenu(): void; onSaveQuit(): void };

export class Menus {
  private deps: MenuDeps;
  private layer: HTMLDivElement;
  private toastHost: HTMLDivElement;
  private current: ScreenId | null = null;
  private escHandler: (() => void) | null = null;
  private lastHover = 0;
  private inGame = false;
  private lastPause: PauseCb | null = null;
  private heroSel: string | null = null;
  private defSel: string | null = null;
  private collectionCat: DefenderCategory = 'primary';
  private skillCat: DefenderCategory = 'primary';
  private thumbCache = new Map<string, HTMLCanvasElement>();
  private rafs: number[] = [];

  constructor(deps: MenuDeps) {
    this.deps = deps;
    this.layer = h('div', { cls: 'pf-layer', attrs: { role: 'dialog' } });
    this.layer.hidden = true;
    this.toastHost = h('div', 'pf-toasts');
    deps.root.append(this.layer, this.toastHost);
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.visible) return;
      const modal = this.layer.querySelector('.pf-modal-wrap');
      if (modal) { modal.remove(); e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (this.escHandler) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.escHandler();
      }
    }, true);
  }

  get visible(): boolean {
    return !this.layer.hidden;
  }

  hide(): void {
    this.cancelAnims();
    this.layer.hidden = true;
    this.layer.replaceChildren();
    this.current = null;
    this.escHandler = null;
  }

  // -------------------------------------------------------------------------
  // Plumbing
  // -------------------------------------------------------------------------
  private get save(): SaveData {
    return this.deps.getSave();
  }
  private commit(s: SaveData): void {
    this.deps.commit(s);
  }
  private cancelAnims(): void {
    for (const id of this.rafs) cancelAnimationFrame(id);
    this.rafs = [];
  }
  private mount(id: ScreenId, content: HTMLElement, esc: (() => void) | null, opts: { ingame?: boolean; menuBg?: boolean } = {}): void {
    this.cancelAnims();
    this.current = id;
    this.escHandler = esc;
    this.layer.hidden = false;
    this.layer.className = 'pf-layer' + (opts.ingame ? ' is-ingame' : ' is-menu');
    const kids: Node[] = [];
    if (opts.menuBg) kids.push(this.balloonsBg());
    kids.push(content);
    this.layer.replaceChildren(...kids);
    // focus first primary button for keyboard users
    const first = content.querySelector<HTMLElement>('.pf-btn:not(.is-disabled)');
    first?.focus({ preventScroll: true });
  }
  private hover = () => {
    const now = performance.now();
    if (now - this.lastHover > 70) {
      this.lastHover = now;
      this.deps.sfx('hover');
    }
  };
  /** disabled may be a reason string; clicking a disabled control explains why instead of only beeping. */
  private clickable<T extends HTMLElement>(el: T, fn: () => void, disabled: boolean | string = false): T {
    el.addEventListener('mouseenter', this.hover);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (disabled || el.classList.contains('is-disabled')) {
        this.deps.sfx('error');
        const txt = el.textContent ?? '';
        const reason = typeof disabled === 'string' ? disabled : el.dataset.reason || (/shell/i.test(txt) || /\d/.test(txt) ? 'Not enough Shells' : '');
        if (reason) this.toast(reason);
        return;
      }
      this.deps.sfx('click');
      fn();
    });
    if (el.tagName !== 'BUTTON') {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
      });
    }
    if (disabled) el.classList.add('is-disabled');
    return el;
  }
  private btn(label: string, fn: () => void, opts: { variant?: 'teal' | 'coral' | 'sun' | 'ghost' | 'danger' | 'plain'; icon?: string; disabled?: boolean; cls?: string; title?: string; big?: boolean } = {}): HTMLButtonElement {
    const b = h('button', { cls: `pf-btn pf-btn-${opts.variant ?? 'teal'}${opts.big ? ' pf-btn-big' : ''}${opts.cls ? ' ' + opts.cls : ''}`, title: opts.title, attrs: { type: 'button' } });
    if (opts.icon) b.append(icon(opts.icon));
    b.append(h('span', { text: label }));
    return this.clickable(b, fn, opts.disabled);
  }
  private shellsPill(amount = this.save.shells): HTMLElement {
    return h('div', { cls: 'pf-shells', title: 'Shells' }, icon('coin', '#ffd23f'), h('span', { text: fmt(amount) }));
  }
  /** Standard sub-screen frame: header with back button, title, shells; scrollable body. */
  private frame(title: string, back: () => void, opts: { subtitle?: string; wide?: boolean } = {}): { root: HTMLElement; body: HTMLElement; header: HTMLElement } {
    const body = h('div', 'pf-body');
    const header = h('div', 'pf-header',
      this.btn('Back', back, { variant: 'ghost', icon: 'back', cls: 'pf-back' }),
      h('div', 'pf-titles', h('h2', { cls: 'pf-title', text: title }), opts.subtitle ? h('div', { cls: 'pf-subtitle', text: opts.subtitle }) : null),
      this.shellsPill(),
    );
    const panel = h('div', `pf-panel${opts.wide ? ' pf-panel-wide' : ''}`, header, body);
    return { root: h('div', 'pf-screen', panel), body, header };
  }
  private refreshShells(scope: HTMLElement): void {
    scope.querySelectorAll('.pf-shells > span:last-child').forEach((s) => (s.textContent = fmt(this.save.shells)));
  }

  private balloonsBg(): HTMLElement {
    const bg = h('div', { cls: 'pf-balloons', attrs: { 'aria-hidden': 'true' } });
    for (let i = 0; i < 18; i++) {
      const b = h('div', 'pf-balloon');
      const dur = 14 + Math.random() * 14;
      b.style.setProperty('--x', `${Math.round(Math.random() * 100)}%`);
      b.style.setProperty('--c', BALLOON_COLORS[i % BALLOON_COLORS.length]);
      b.style.setProperty('--s', (0.6 + Math.random() * 0.8).toFixed(2));
      b.style.setProperty('--dur', `${dur.toFixed(1)}s`);
      b.style.setProperty('--delay', `${(-Math.random() * dur).toFixed(1)}s`);
      b.style.setProperty('--sway', `${(Math.random() * 6 + 2).toFixed(1)}vmin`);
      bg.append(b);
    }
    return bg;
  }

  private thumb(mapId: string): HTMLElement {
    const box = h('div', 'pf-thumb');
    try {
      let src = this.thumbCache.get(mapId);
      if (!src) { src = this.deps.mapThumb(mapId); this.thumbCache.set(mapId, src); }
      const c = document.createElement('canvas');
      c.width = src.width || 300; c.height = src.height || 180;
      c.getContext('2d')?.drawImage(src, 0, 0);
      box.append(c);
    } catch {
      box.classList.add('is-empty');
    }
    return box;
  }

  private medalBadge(diff: Difficulty, mode: SubMode, earned: boolean, small = false): HTMLElement {
    const m = h('div', { cls: `pf-medal-pip${earned ? ' is-earned' : ''}${small ? ' is-small' : ''}`, title: `${DIFFICULTY_INFO[diff].name} · ${MODE_INFO[mode].name}${earned ? '' : ' (not earned)'}` });
    m.style.setProperty('--mc', MEDAL_COLORS[diff]);
    if (!small) m.append(icon(MODE_INFO[mode].icon, earned ? '#ffffff' : '#c7ced8'));
    return m;
  }

  private confirm(text: string, yesLabel: string, onYes: () => void, danger = false): void {
    const wrap = h('div', 'pf-modal-wrap');
    const close = () => wrap.remove();
    const box = h('div', 'pf-modal',
      h('p', { cls: 'pf-modal-text', text }),
      h('div', 'pf-row pf-row-center',
        this.btn('Cancel', close, { variant: 'ghost' }),
        this.btn(yesLabel, () => { close(); onYes(); }, { variant: danger ? 'danger' : 'coral' }),
      ),
    );
    wrap.append(box);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    this.layer.append(wrap);
    box.querySelector<HTMLElement>('.pf-btn')?.focus();
  }

  toast(text: string): void {
    const t = h('div', { cls: 'pf-toast', text });
    this.toastHost.append(t);
    while (this.toastHost.children.length > 4) this.toastHost.firstElementChild?.remove();
    setTimeout(() => t.classList.add('is-out'), 2600);
    setTimeout(() => t.remove(), 3100);
  }

  // -------------------------------------------------------------------------
  // Main menu
  // -------------------------------------------------------------------------
  showMain(): void {
    this.inGame = false;
    this.deps.music('menu');
    const s = this.save;
    const title = h('h1', { cls: 'pf-logo', attrs: { 'aria-label': 'Popfront' } });
    'POPFRONT'.split('').forEach((ch, i) => {
      const sp = h('span', { text: ch });
      sp.style.setProperty('--i', String(i));
      sp.style.setProperty('--lc', ['#ff6f61', '#ffd23f', '#2ec4b6', '#7bdff2', '#ff8fd0', '#ffd23f', '#ff6f61', '#2ec4b6'][i]);
      title.append(sp);
    });
    const main = h('div', 'pf-main-buttons');
    main.append(this.btn('Play', () => this.showMapSelect(), { variant: 'coral', icon: 'flag', big: true }));
    if (s.midGame) {
      const mapName = this.deps.maps.find((m) => m.id === s.midGame!.mapId)?.name ?? s.midGame.mapId;
      main.append(this.btn(`Resume · ${mapName} · Round ${s.midGame.round}`, () => { this.hide(); this.deps.onResume(); }, { variant: 'teal', icon: 'clock', big: true, cls: 'pf-resume' }));
    }
    const grid = h('div', 'pf-main-grid',
      this.btn('Heroes', () => this.showHeroes(), { variant: 'sun', icon: 'crown' }),
      this.btn('Powers', () => this.showPowers(), { variant: 'sun', icon: 'lightning' }),
      this.btn('Collection', () => this.showCollection(), { variant: 'sun', icon: 'paw' }),
      this.btn('Skill Tree', () => this.showSkillTree(), { variant: 'sun', icon: 'leaf' }),
      this.btn('Achievements', () => this.showAchievements(), { variant: 'plain', icon: 'star' }),
      this.btn('Stats', () => this.showStats(), { variant: 'plain', icon: 'binoculars' }),
      this.btn('Settings', () => this.showSettings(), { variant: 'plain', icon: 'gear' }),
      this.btn('Credits', () => this.showCredits(), { variant: 'plain', icon: 'heart' }),
    );
    const root = h('div', 'pf-screen pf-main',
      h('div', 'pf-main-top', this.shellsPill()),
      h('div', 'pf-main-center',
        title,
        h('div', { cls: 'pf-tagline', text: 'Hold the line. Pop everything.' }),
        main,
        grid,
      ),
      h('div', { cls: 'pf-main-foot', text: 'An original otter-powered tower defense' }),
    );
    this.mount('main', root, null, { menuBg: true });
  }

  // -------------------------------------------------------------------------
  // Play flow: map -> difficulty -> mode -> hero -> onPlay
  // -------------------------------------------------------------------------
  showMapSelect(): void {
    this.inGame = false;
    const f = this.frame('Choose a Map', () => this.showMain(), { wide: true });
    const s = this.save;
    for (const md of MAP_DIFFS) {
      const maps = this.deps.maps.filter((m) => m.difficulty === md);
      if (!maps.length) continue;
      const info = MAP_DIFFICULTY_INFO[md];
      const sec = h('section', 'pf-section', h('h3', { cls: 'pf-section-title', style: `--sc:${info.color}`, text: info.name }));
      const grid = h('div', 'pf-map-grid');
      for (const m of maps) {
        const medals = s.medals[m.id] ?? [];
        const best = s.bestRound[m.id] ?? {};
        let bestRound = 0, bestDiff: Difficulty | null = null;
        for (const d of DIFFICULTIES) for (const mode of MODES) {
          const r = best[medalKey(d, mode)] ?? 0;
          if (r > bestRound) { bestRound = r; bestDiff = d; }
        }
        const pips = h('div', 'pf-pips');
        for (const d of DIFFICULTIES) pips.append(this.medalBadge(d, 'standard', medals.includes(medalKey(d, 'standard')), true));
        const card = h('div', 'pf-card pf-map-card',
          this.thumb(m.id),
          h('div', 'pf-map-info',
            h('div', 'pf-map-name-row', h('div', { cls: 'pf-map-name', text: m.name }), h('span', { cls: 'pf-badge', style: `--bc:${info.color}`, text: info.name })),
            h('div', 'pf-map-meta',
              pips,
              h('span', { cls: 'pf-muted', text: bestRound > 0 ? `Best R${bestRound}${bestDiff ? ' · ' + DIFFICULTY_INFO[bestDiff].name : ''}` : 'Unplayed' }),
              h('span', { cls: 'pf-medal-count', title: 'Medals earned', text: `${medals.length}/${DIFFICULTIES.length * (MODES.length - 1)}` }),
            ),
          ),
        );
        grid.append(this.clickable(card, () => this.showDifficulty(m.id)));
      }
      sec.append(grid);
      f.body.append(sec);
    }
    if (!this.deps.maps.length) f.body.append(h('p', { cls: 'pf-empty', text: 'No maps available.' }));
    this.mount('maps', f.root, () => this.showMain(), { menuBg: true });
  }

  showDifficulty(mapId: string): void {
    const map = this.deps.maps.find((m) => m.id === mapId);
    if (!map) return this.showMapSelect();
    const back = () => this.showMapSelect();
    const f = this.frame('Choose Difficulty', back, { subtitle: map.name });
    const s = this.save;
    const grid = h('div', 'pf-diff-grid');
    for (const d of DIFFICULTIES) {
      const info = DIFFICULTY_INFO[d];
      const earned = (s.medals[map.id] ?? []).includes(medalKey(d, 'standard'));
      const best = s.bestRound[map.id]?.[medalKey(d, 'standard')] ?? 0;
      const card = h('div', { cls: 'pf-card pf-diff-card', style: `--dc:${info.color}` },
        h('div', 'pf-diff-head', this.medalBadge(d, 'standard', earned), h('div', { cls: 'pf-diff-name', text: info.name })),
        h('p', { cls: 'pf-diff-desc', text: info.desc }),
        h('div', 'pf-kv', h('span', { text: 'Lives' }), h('b', { text: String(info.lives) })),
        h('div', 'pf-kv', h('span', { text: 'Prices' }), h('b', { text: `×${info.priceMul.toFixed(2)}` })),
        h('div', 'pf-kv', h('span', { text: 'Rounds' }), h('b', { text: String(info.rounds) })),
        h('div', 'pf-kv', h('span', { text: 'Best' }), h('b', { text: best ? `Round ${best}` : '—' })),
      );
      grid.append(this.clickable(card, () => this.showModes(map.id, d)));
    }
    f.body.append(grid);
    this.mount('difficulty', f.root, back, { menuBg: true });
  }

  showModes(mapId: string, difficulty: Difficulty): void {
    const map = this.deps.maps.find((m) => m.id === mapId);
    if (!map) return this.showMapSelect();
    const back = () => this.showDifficulty(mapId);
    const f = this.frame('Choose a Mode', back, { subtitle: `${map.name} · ${DIFFICULTY_INFO[difficulty].name}` });
    const s = this.save;
    const grid = h('div', 'pf-mode-grid');
    for (const mode of MODES) {
      const info = MODE_INFO[mode];
      const key = medalKey(difficulty, mode);
      const earned = (s.medals[map.id] ?? []).includes(key);
      const best = s.bestRound[map.id]?.[key] ?? 0;
      const card = h('div', `pf-card pf-mode-card${mode === 'standard' ? ' is-feature' : mode === 'bossEvent' ? ' is-feature is-boss' : ''}`,
        h('div', 'pf-mode-head',
          mode === 'sandbox' ? h('div', 'pf-mode-ico', icon(info.icon)) : this.medalBadge(difficulty, mode, earned),
          h('div', { cls: 'pf-mode-name', text: info.name }),
        ),
        h('p', { cls: 'pf-mode-desc', text: info.desc }),
        h('div', { cls: 'pf-muted', text: mode === 'sandbox' ? 'Practice — no rewards' : best ? `Best: Round ${best}${earned ? ' · Medal earned' : ''}` : 'Not yet played' }),
      );
      grid.append(this.clickable(card, () => this.showHeroPick(map.id, difficulty, mode)));
    }
    f.body.append(grid);
    this.mount('modes', f.root, back, { menuBg: true });
  }

  showHeroPick(mapId: string, difficulty: Difficulty, mode: SubMode): void {
    const map = this.deps.maps.find((m) => m.id === mapId);
    if (!map) return this.showMapSelect();
    const s = this.save;
    const owned = this.deps.heroes.filter((hr) => isHeroOwned(s, hr));
    const play = (heroId: string | null) => {
      this.hide();
      this.inGame = true;
      this.deps.onPlay({ mapId, difficulty, mode, heroId });
    };
    if (!owned.length) return play(null);
    const back = () => this.showModes(mapId, difficulty);
    const f = this.frame('Pick Your Hero', back, { subtitle: `${map.name} · ${DIFFICULTY_INFO[difficulty].name} · ${MODE_INFO[mode].name}` });
    let chosen: string | null = s.selectedHero && owned.some((o) => o.id === s.selectedHero) ? s.selectedHero : null;
    const grid = h('div', 'pf-hero-pick');
    const cards: HTMLElement[] = [];
    const sync = () => cards.forEach((c) => c.classList.toggle('is-selected', (c.dataset.id || null) === chosen));
    const none = h('div', { cls: 'pf-card pf-pick-card', attrs: { 'data-id': '' } }, h('div', 'pf-pick-portrait is-none', icon('paw', '#c7ced8')), h('div', { cls: 'pf-pick-name', text: 'No Hero' }), h('div', { cls: 'pf-muted', text: 'Go it alone' }));
    cards.push(this.clickable(none, () => { chosen = null; sync(); }));
    for (const hr of owned) {
      const img = h('img', { cls: 'pf-pick-img', attrs: { alt: hr.name, draggable: 'false' } });
      try { img.src = this.deps.heroIcon(hr.id, heroSkinId(s, hr)); } catch { /* no icon */ }
      const c = h('div', { cls: 'pf-card pf-pick-card', attrs: { 'data-id': hr.id } },
        h('div', 'pf-pick-portrait', img), h('div', { cls: 'pf-pick-name', text: hr.name }), h('div', { cls: 'pf-muted', text: hr.title }));
      c.style.setProperty('--cc', CATEGORY_COLORS[hr.category]);
      cards.push(this.clickable(c, () => { chosen = hr.id; sync(); }));
    }
    grid.append(...cards);
    sync();
    f.body.append(grid);
    const powers = h('div', 'pf-power-inv', h('span', { cls: 'pf-muted', text: mode === 'purist' ? 'Powers are disabled in Purist Run' : 'Powers in stock:' }));
    if (mode !== 'purist') for (const p of POWER_IDS) powers.append(h('span', { cls: 'pf-chip', title: POWER_INFO[p].name }, icon(POWER_INFO[p].icon), h('b', { text: `×${s.powers[p] ?? 0}` })));
    f.body.append(powers);
    const go = this.btn('Start Game', () => {
      if (chosen !== this.save.selectedHero) this.commit(selectHero(this.save, chosen));
      play(chosen);
    }, { variant: 'coral', icon: 'flag', big: true });
    f.body.append(h('div', 'pf-row pf-row-center pf-start-row', go));
    this.mount('heroPick', f.root, back, { menuBg: true });
  }

  // -------------------------------------------------------------------------
  // Heroes
  // -------------------------------------------------------------------------
  showHeroes(): void {
    const back = () => this.showMain();
    const f = this.frame('Heroes', back, { wide: true });
    const heroes = this.deps.heroes;
    if (!heroes.length) {
      f.body.append(h('p', { cls: 'pf-empty', text: 'No heroes yet.' }));
      return this.mount('heroes', f.root, back, { menuBg: true });
    }
    if (!this.heroSel || !heroes.some((x) => x.id === this.heroSel)) this.heroSel = this.save.selectedHero ?? heroes[0].id;
    const list = h('div', 'pf-side-list');
    const detail = h('div', 'pf-detail');
    const render = () => {
      const s = this.save;
      list.replaceChildren();
      for (const hr of heroes) {
        const owned = isHeroOwned(s, hr);
        const img = h('img', { attrs: { alt: '', draggable: 'false' } });
        try { img.src = this.deps.heroIcon(hr.id, heroSkinId(s, hr)); } catch { /* */ }
        const item = h('div', `pf-list-item${hr.id === this.heroSel ? ' is-selected' : ''}${owned ? '' : ' is-locked'}`,
          h('div', 'pf-list-thumb', img),
          h('div', 'pf-list-text', h('b', { text: hr.name }), h('span', { cls: 'pf-muted', text: owned ? (s.selectedHero === hr.id ? 'Selected' : 'Owned') : `${fmt(hr.unlockShells)} Shells` })),
        );
        item.style.setProperty('--cc', CATEGORY_COLORS[hr.category]);
        list.append(this.clickable(item, () => { this.heroSel = hr.id; render(); }));
      }
      const hr = heroes.find((x) => x.id === this.heroSel)!;
      const owned = isHeroOwned(s, hr);
      const skin = heroSkinId(s, hr);
      const portrait = h('img', { cls: 'pf-hero-portrait', attrs: { alt: hr.name, draggable: 'false' } });
      try { portrait.src = this.deps.heroIcon(hr.id, skin); } catch { /* */ }
      const actions = h('div', 'pf-row');
      if (!owned) {
        actions.append(this.btn(`Unlock · ${fmt(hr.unlockShells)} Shells`, () => {
          const n = buyHero(this.save, hr);
          if (!n) return this.toast('Not enough Shells');
          this.commit(n); this.deps.sfx('cash'); this.toast(`${hr.name} joined your crew!`); render(); this.refreshShells(f.root);
        }, { variant: 'coral', icon: 'coin', disabled: s.shells < hr.unlockShells }));
      } else if (s.selectedHero !== hr.id) {
        actions.append(this.btn('Set as Default Hero', () => { this.commit(selectHero(this.save, hr.id)); render(); }, { variant: 'teal', icon: 'star' }));
      } else {
        actions.append(h('span', { cls: 'pf-chip is-good', text: 'Default hero' }));
      }
      const skins = h('div', 'pf-skins');
      for (const k of hr.skins) {
        const has = isSkinOwned(s, hr, k.id);
        const sw = h('div', `pf-skin${k.id === skin ? ' is-selected' : ''}${has ? '' : ' is-locked'}`,
          h('div', 'pf-skin-swatch', ...k.palette.map((c) => h('i', { style: `background:#${c.toString(16).padStart(6, '0')}` }))),
          h('b', { text: k.name }),
          h('span', { cls: 'pf-muted', text: has ? (k.id === skin ? 'Equipped' : 'Owned') : `${fmt(k.shells)} Shells` }),
        );
        skins.append(this.clickable(sw, () => {
          const cur = this.save;
          if (isSkinOwned(cur, hr, k.id)) {
            const n = equipSkin(cur, hr, k.id); if (n) this.commit(n);
          } else {
            const n = buySkin(cur, hr, k.id);
            if (!n) return this.toast('Not enough Shells');
            this.commit(n); this.deps.sfx('cash'); this.toast(`Unlocked skin: ${k.name}`); this.refreshShells(f.root);
          }
          render();
        }));
      }
      const abil = h('div', 'pf-abilities');
      hr.abilities.forEach((a, i) => abil.append(h('div', 'pf-ability', icon(a.icon), h('div', null, h('b', { text: `${a.name} ` }), h('span', { cls: 'pf-muted', text: `(level ${i === 0 ? 3 : 10})` }), h('p', { text: a.desc })))));
      const levels = h('ol', 'pf-levels');
      for (const lv of hr.levels) levels.append(h('li', null, h('b', { text: `Lv ${lv.level}` }), h('span', { text: lv.desc })));
      const parts: Child[] = [
        h('div', 'pf-detail-head',
          h('div', 'pf-portrait-box', portrait),
          h('div', null,
            h('h3', { cls: 'pf-detail-name', text: hr.name }),
            h('div', { cls: 'pf-detail-sub', text: hr.title }),
            h('div', 'pf-row pf-tags',
              h('span', { cls: 'pf-badge', style: `--bc:${CATEGORY_COLORS[hr.category]}`, text: SKILL_CATEGORY_NAMES[hr.category] }),
              h('span', { cls: 'pf-chip', text: `In-game cost ${fmt(hr.cost)}` })),
            h('p', { cls: 'pf-desc', text: hr.desc }),
            actions,
          ),
        ),
        hr.skins.length ? h('h4', { cls: 'pf-h4', text: 'Skins' }) : null, hr.skins.length ? skins : null,
        h('h4', { cls: 'pf-h4', text: 'Abilities' }), abil,
        h('h4', { cls: 'pf-h4', text: 'Level Bonuses' }), levels,
      ];
      detail.replaceChildren(...parts.filter((x): x is Node | string => !!x));
    };
    render();
    f.body.classList.add('pf-split');
    f.body.append(list, detail);
    this.mount('heroes', f.root, back, { menuBg: true });
  }

  // -------------------------------------------------------------------------
  // Powers shop
  // -------------------------------------------------------------------------
  showPowers(): void {
    const back = () => this.showMain();
    const f = this.frame('Powers Shop', back, { subtitle: 'One-time boosts you can use during any game (except Purist Run).' });
    const grid = h('div', 'pf-power-grid');
    const render = () => {
      const s = this.save;
      grid.replaceChildren();
      for (const p of POWER_IDS) {
        const info = POWER_INFO[p];
        const price = POWER_PRICES[p];
        grid.append(h('div', 'pf-card pf-power-card',
          h('div', 'pf-power-ico', icon(info.icon)),
          h('div', { cls: 'pf-power-name', text: info.name }),
          h('p', { cls: 'pf-desc', text: info.desc }),
          h('div', { cls: 'pf-power-owned', text: `Owned: ${s.powers[p] ?? 0}` }),
          this.btn(`Buy · ${price}`, () => this.buyPowerAction(p, () => { render(); this.refreshShells(f.root); }), { variant: 'coral', icon: 'coin', disabled: s.shells < price }),
        ));
      }
    };
    render();
    f.body.append(grid);
    this.mount('powers', f.root, back, { menuBg: true });
  }
  private buyPowerAction(p: PowerId, after: () => void): void {
    const n = buyPower(this.save, p);
    if (!n) { this.toast('Not enough Shells'); return; }
    this.commit(n);
    this.deps.sfx('cash');
    after();
  }

  // -------------------------------------------------------------------------
  // Collection
  // -------------------------------------------------------------------------
  showCollection(): void {
    const back = () => this.showMain();
    const f = this.frame('Collection', back, { wide: true });
    const tabs = h('div', 'pf-tabs');
    const grid = h('div', 'pf-def-grid');
    const detail = h('div', 'pf-detail');
    const iconCache = new Map<string, string>();
    const defIcon = (id: string) => {
      if (!iconCache.has(id)) { try { iconCache.set(id, this.deps.defenderIcon(id)); } catch { iconCache.set(id, ''); } }
      return iconCache.get(id)!;
    };
    const render = () => {
      const s = this.save;
      tabs.replaceChildren(...SKILL_CATEGORIES.map((c) => {
        const t = h('button', { cls: `pf-tab${c === this.collectionCat ? ' is-active' : ''}`, attrs: { type: 'button' } }, icon(CATEGORY_ICONS[c]), h('span', { text: SKILL_CATEGORY_NAMES[c] }));
        t.style.setProperty('--tc', CATEGORY_COLORS[c]);
        return this.clickable(t, () => { this.collectionCat = c; this.defSel = null; render(); });
      }));
      const defs = this.deps.defenders.filter((d) => d.category === this.collectionCat);
      if (!this.defSel || !defs.some((d) => d.id === this.defSel)) this.defSel = defs[0]?.id ?? null;
      grid.replaceChildren();
      for (const d of defs) {
        const pr = xpProgress(s, d);
        const pct = pr.next == null ? 100 : Math.min(100, ((pr.xp - pr.prev) / (pr.next - pr.prev)) * 100);
        const card = h('div', `pf-card pf-def-card${d.id === this.defSel ? ' is-selected' : ''}`,
          h('div', 'pf-def-img', h('img', { attrs: { src: defIcon(d.id), alt: '', draggable: 'false' } })),
          h('div', { cls: 'pf-def-name', text: d.name }),
          h('div', 'pf-xpbar', h('i', { style: `width:${pct.toFixed(1)}%` })),
          h('div', { cls: 'pf-muted', text: `Tier ${pr.tier} unlocked` }),
        );
        card.style.setProperty('--cc', CATEGORY_COLORS[d.category]);
        grid.append(this.clickable(card, () => { this.defSel = d.id; render(); }));
      }
      if (!defs.length) grid.append(h('p', { cls: 'pf-empty', text: 'No defenders in this category yet.' }));
      const d = defs.find((x) => x.id === this.defSel);
      if (!d) { detail.replaceChildren(); return; }
      const pr = xpProgress(s, d);
      const th = tierThresholds(d);
      const pct = pr.next == null ? 100 : Math.min(100, ((pr.xp - pr.prev) / (pr.next - pr.prev)) * 100);
      const paths = h('div', 'pf-paths');
      d.paths.forEach((path, pi) => {
        const col = h('div', 'pf-path', h('div', { cls: 'pf-path-title', text: `Path ${pi + 1}` }));
        path.forEach((u, ti) => {
          const tier = ti + 1;
          const locked = tier > pr.tier;
          col.append(h('div', { cls: `pf-upg${locked ? ' is-locked' : ''}`, title: u.desc },
            icon(u.icon, locked ? '#aab4c0' : '#ffffff'),
            h('div', 'pf-upg-text', h('b', { text: u.name }), h('span', { cls: 'pf-muted', text: locked ? `Tier ${tier} · needs ${fmt(th[tier - 3])} XP` : `Tier ${tier} · ${fmt(u.cost)}` })),
          ));
        });
        paths.append(col);
      });
      detail.replaceChildren(
        h('div', 'pf-detail-head',
          h('div', 'pf-portrait-box', h('img', { cls: 'pf-hero-portrait', attrs: { src: defIcon(d.id), alt: d.name, draggable: 'false' } })),
          h('div', null,
            h('h3', { cls: 'pf-detail-name', text: d.name }),
            h('div', 'pf-row pf-tags',
              h('span', { cls: 'pf-badge', style: `--bc:${CATEGORY_COLORS[d.category]}`, text: SKILL_CATEGORY_NAMES[d.category] }),
              h('span', { cls: 'pf-chip', text: `Cost ${fmt(d.cost)}` }),
              d.camo ? h('span', { cls: 'pf-chip', text: 'Sees camo' }) : null,
              h('span', { cls: 'pf-chip', text: d.footprint === 'water' ? 'Water' : d.footprint === 'both' ? 'Land & water' : 'Land' })),
            h('p', { cls: 'pf-desc', text: d.desc }),
            h('p', { cls: 'pf-flavor', text: d.flavor }),
          ),
        ),
        h('div', 'pf-xp-block',
          h('div', 'pf-row pf-xp-row', h('b', { text: `${fmt(pr.xp)} XP` }), h('span', { cls: 'pf-muted', text: pr.next == null ? 'All tiers unlocked!' : `Next tier at ${fmt(pr.next)} XP` })),
          h('div', 'pf-xpbar is-big', h('i', { style: `width:${pct.toFixed(1)}%` })),
          h('div', { cls: 'pf-muted pf-small', text: 'Earn XP by popping balloons with this defender. Tiers 1–2 are always available.' }),
        ),
        paths,
      );
    };
    render();
    f.body.classList.add('pf-split', 'pf-split-wide');
    f.body.append(h('div', 'pf-col', tabs, grid), detail);
    this.mount('collection', f.root, back, { menuBg: true });
  }

  // -------------------------------------------------------------------------
  // Skill tree
  // -------------------------------------------------------------------------
  showSkillTree(): void {
    const back = () => this.showMain();
    const f = this.frame('Skill Tree', back, { wide: true, subtitle: 'Permanent bonuses bought with Shells' });
    const tabs = h('div', 'pf-tabs');
    const tree = h('div', 'pf-tree');
    const summary = h('div', 'pf-tree-summary');
    const render = () => {
      const s = this.save;
      tabs.replaceChildren(...SKILL_CATEGORIES.map((c) => {
        const count = SKILL_NODES.filter((n) => n.category === c && s.skills.includes(n.id)).length;
        const t = h('button', { cls: `pf-tab${c === this.skillCat ? ' is-active' : ''}`, attrs: { type: 'button' } }, icon(CATEGORY_ICONS[c]), h('span', { text: `${SKILL_CATEGORY_NAMES[c]} ${count}/15` }));
        t.style.setProperty('--tc', CATEGORY_COLORS[c]);
        return this.clickable(t, () => { this.skillCat = c; render(); });
      }));
      const nodes = SKILL_NODES.filter((n) => n.category === this.skillCat);
      const rows = Math.max(...nodes.map((n) => n.row)) + 1;
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('class', 'pf-tree-lines');
      svg.setAttribute('viewBox', `0 0 300 ${rows * 100}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      const pos = (n: { row: number; col: number }) => [(n.col + 0.5) * 100, (n.row + 0.5) * 100];
      for (const n of nodes) for (const r of n.requires) {
        const p = nodes.find((x) => x.id === r);
        if (!p) continue;
        const [x1, y1] = pos(p), [x2, y2] = pos(n);
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', String(x1)); line.setAttribute('y1', String(y1));
        line.setAttribute('x2', String(x2)); line.setAttribute('y2', String(y2));
        line.setAttribute('class', s.skills.includes(r) ? 'is-on' : '');
        line.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.append(line);
      }
      const grid = h('div', 'pf-tree-grid');
      grid.style.setProperty('--rows', String(rows));
      for (const n of nodes) {
        const st = skillState(s, n.id);
        const node = h('div', { cls: `pf-node is-${st}`, style: `grid-row:${n.row + 1};grid-column:${n.col + 1}`, title: n.requires.length ? `Requires: ${n.requires.map((r) => SKILL_NODES.find((x) => x.id === r)?.name ?? r).join(', ')}` : '' },
          h('div', 'pf-node-ico', icon(n.icon)),
          h('div', 'pf-node-text',
            h('b', { text: n.name }),
            h('span', { cls: 'pf-node-desc', text: n.desc }),
            h('span', { cls: 'pf-node-cost', text: st === 'owned' ? 'Owned' : st === 'locked' ? `Locked · ${n.cost}` : `${n.cost} Shells` }),
          ),
        );
        node.style.setProperty('--cc', CATEGORY_COLORS[n.category]);
        grid.append(this.clickable(node, () => {
          const cur = this.save;
          const stt = skillState(cur, n.id);
          if (stt === 'owned') return;
          if (stt === 'locked') return this.toast('Unlock the connected skills first');
          if (stt === 'unaffordable') return this.toast('Not enough Shells');
          const next = buySkill(cur, n.id);
          if (next) { this.commit(next); this.deps.sfx('upgrade'); render(); this.refreshShells(f.root); }
        }, st === 'locked' ? 'Unlock the connected skills first' : st === 'unaffordable' ? 'Not enough Shells' : false));
      }
      tree.replaceChildren(svg, grid);
      // bonus summary
      const b = bonusesFromSkills(s.skills);
      const c = this.skillCat;
      const pct = (m: number | undefined, inv = false) => {
        const v = Math.round(((inv ? 1 - (m ?? 1) : (m ?? 1) - 1)) * 1000) / 10;
        return `${v > 0 ? '+' : ''}${v}%`;
      };
      summary.replaceChildren(
        h('h4', { cls: 'pf-h4', text: `${SKILL_CATEGORY_NAMES[c]} bonuses` }),
        h('div', 'pf-kv', h('span', { text: 'Cost discount' }), h('b', { text: pct(b.categoryCostMul?.[c], true) })),
        h('div', 'pf-kv', h('span', { text: 'Range' }), h('b', { text: pct(b.categoryRangeMul?.[c]) })),
        h('div', 'pf-kv', h('span', { text: 'Attack speed' }), h('b', { text: pct(b.categoryRateMul?.[c], true) })),
        h('div', 'pf-kv', h('span', { text: 'Pierce' }), h('b', { text: `+${b.categoryPierceAdd?.[c] ?? 0}` })),
        h('h4', { cls: 'pf-h4', text: 'Global bonuses' }),
        h('div', 'pf-kv', h('span', { text: 'Starting cash' }), h('b', { text: `+${b.startCash ?? 0}` })),
        h('div', 'pf-kv', h('span', { text: 'Starting lives' }), h('b', { text: `+${b.startLives ?? 0}` })),
        h('div', 'pf-kv', h('span', { text: 'Income' }), h('b', { text: pct(b.incomeMul) })),
        h('div', 'pf-kv', h('span', { text: 'Hero XP' }), h('b', { text: pct(b.heroXpMul) })),
        h('div', 'pf-kv', h('span', { text: 'Ability cooldowns' }), h('b', { text: pct(b.abilityCooldownMul) })),
        h('div', { cls: 'pf-muted pf-small', text: `${s.skills.length} / ${SKILL_NODES.length} skills unlocked` }),
      );
    };
    render();
    f.body.classList.add('pf-split', 'pf-split-tree');
    f.body.append(h('div', 'pf-col', tabs, tree), summary);
    this.mount('skills', f.root, back, { menuBg: true });
  }

  // -------------------------------------------------------------------------
  // Achievements / Stats / Credits
  // -------------------------------------------------------------------------
  showAchievements(): void {
    const back = () => this.showMain();
    const s = this.save;
    const got = ACHIEVEMENTS.filter((a) => s.achievements.includes(a.id)).length;
    const f = this.frame('Achievements', back, { wide: true, subtitle: `${got} / ${ACHIEVEMENTS.length} unlocked` });
    const grid = h('div', 'pf-ach-grid');
    for (const a of ACHIEVEMENTS) {
      const has = s.achievements.includes(a.id);
      grid.append(h('div', `pf-card pf-ach${has ? ' is-done' : ''}`,
        h('div', 'pf-ach-ico', icon(a.icon, has ? '#ffffff' : '#b9c2cd')),
        h('div', 'pf-ach-text', h('b', { text: a.name }), h('span', { text: a.desc }), h('span', { cls: 'pf-ach-reward', text: has ? 'Unlocked' : `Reward: ${a.shells} Shells` })),
      ));
    }
    f.body.append(grid);
    this.mount('achievements', f.root, back, { menuBg: true });
  }

  showStats(): void {
    const back = () => this.showMain();
    const s = this.save;
    const st = s.stats;
    const f = this.frame('Stats', back);
    const medals = Object.values(s.medals).reduce((a, l) => a + l.length, 0);
    const winRate = st.gamesPlayed ? Math.round((st.gamesWon / st.gamesPlayed) * 100) : 0;
    const rows: [string, string, string][] = [
      ['Balloons popped', fmt(st.totalPops), 'dart'],
      ['Blimps popped', fmt(st.blimpsPopped), 'missile'],
      ['Bosses popped', fmt(st.bossesDefeated ?? 0), 'crown'],
      ['Games played', fmt(st.gamesPlayed), 'flag'],
      ['Games won', `${fmt(st.gamesWon)} (${winRate}%)`, 'crown'],
      ['Highest round', fmt(st.highestRound), 'clock'],
      ['Defenders placed', fmt(st.defendersPlaced), 'paw'],
      ['Upgrades bought', fmt(st.upgradesBought), 'gear'],
      ['Tier 5 upgrades', fmt(st.tier5Bought), 'star'],
      ['Cash earned', fmt(st.cashEarned), 'moneybag'],
      ['Abilities used', fmt(st.abilitiesUsed), 'lightning'],
      ['Lives lost', fmt(st.livesLost), 'heart'],
      ['Continues used', fmt(st.continuesUsed), 'wind'],
      ['Time played', fmtTime(st.playTimeSec), 'clock'],
      ['Medals', fmt(medals), 'shield'],
      ['Achievements', `${s.achievements.length} / ${ACHIEVEMENTS.length}`, 'star'],
      ['Skills unlocked', `${s.skills.length} / ${SKILL_NODES.length}`, 'leaf'],
      ['Shells', fmt(s.shells), 'coin'],
    ];
    const grid = h('div', 'pf-stats');
    for (const [k, v, ic] of rows) grid.append(h('div', 'pf-stat', icon(ic), h('span', { text: k }), h('b', { text: v })));
    f.body.append(grid);
    // best rounds per map
    const bestRows = this.deps.maps.filter((m) => s.bestRound[m.id]);
    if (bestRows.length) {
      f.body.append(h('h4', { cls: 'pf-h4', text: 'Best rounds' }));
      const t = h('div', 'pf-best-table');
      t.append(h('b', { text: 'Map' }), ...DIFFICULTIES.map((d) => h('b', { text: DIFFICULTY_INFO[d].name })));
      for (const m of bestRows) {
        t.append(h('span', { text: m.name }));
        for (const d of DIFFICULTIES) {
          let best = 0;
          for (const mode of MODES) best = Math.max(best, s.bestRound[m.id]?.[medalKey(d, mode)] ?? 0);
          t.append(h('span', { text: best ? String(best) : '—' }));
        }
      }
      f.body.append(t);
    }
    this.mount('stats', f.root, back, { menuBg: true });
  }

  showCredits(): void {
    const back = () => this.showMain();
    const f = this.frame('Credits', back);
    const box = h('div', 'pf-credits');
    let html = '';
    let inList = false;
    for (const raw of (this.deps.credits || '').split(/\r?\n/)) {
      const line = raw.trim();
      const inline = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[(.+?)\]\((.+?)\)/g, '$1');
      if (/^[-*]\s+/.test(line)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`;
        continue;
      }
      if (inList) { html += '</ul>'; inList = false; }
      const m = /^(#{1,4})\s+(.*)$/.exec(line);
      if (m) html += `<h${Math.min(4, m[1].length + 1)}>${inline(m[2])}</h${Math.min(4, m[1].length + 1)}>`;
      else if (line) html += `<p>${inline(line)}</p>`;
    }
    if (inList) html += '</ul>';
    box.innerHTML = html || '<p>Popfront — an original game.</p>';
    f.body.append(box);
    this.mount('credits', f.root, back, { menuBg: true });
  }

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------
  showSettings(): void {
    const fromGame = this.inGame && (this.current === 'pause' || this.current === 'settings');
    const back = fromGame && this.lastPause ? () => this.showPause(this.lastPause!) : () => this.showMain();
    const f = this.frame('Settings', back);
    const settings: Settings = { ...this.save.settings };
    const persist = () => {
      const n = cloneSave(this.save);
      n.settings = { ...settings };
      this.commit(n);
    };
    const apply = () => this.deps.applySettings({ ...settings });

    const slider = (label: string, key: 'master' | 'sfx' | 'music') => {
      const val = h('b', { cls: 'pf-slider-val', text: `${Math.round(settings[key] * 100)}%` });
      const input = h('input', { cls: 'pf-slider', attrs: { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(settings[key] * 100)), 'aria-label': label } });
      input.addEventListener('input', () => {
        settings[key] = Number(input.value) / 100;
        val.textContent = `${input.value}%`;
        apply();
      });
      input.addEventListener('change', () => { persist(); if (key !== 'music') this.deps.sfx('click'); });
      return h('div', 'pf-set-row', h('span', { cls: 'pf-set-label', text: label }), input, val);
    };
    const toggle = (label: string, key: 'colorblind' | 'autoStart' | 'showFps' | 'fastForwardDefault', hint: string) => {
      const sw = h('button', { cls: `pf-switch${settings[key] ? ' is-on' : ''}`, attrs: { type: 'button', role: 'switch', 'aria-checked': String(settings[key]), 'aria-label': label } }, h('i'));
      this.clickable(sw, () => {
        settings[key] = !settings[key];
        sw.classList.toggle('is-on', settings[key]);
        sw.setAttribute('aria-checked', String(settings[key]));
        apply(); persist();
      });
      return h('div', 'pf-set-row', h('div', 'pf-set-label', h('span', { text: label }), h('small', { cls: 'pf-muted', text: hint })), sw);
    };
    const quality = h('div', 'pf-seg');
    const qs: Settings['quality'][] = ['low', 'medium', 'high'];
    const renderQ = () => quality.replaceChildren(...qs.map((q) => this.clickable(
      h('button', { cls: `pf-seg-btn${settings.quality === q ? ' is-active' : ''}`, text: q[0].toUpperCase() + q.slice(1), attrs: { type: 'button' } }),
      () => { settings.quality = q; renderQ(); apply(); persist(); })));
    renderQ();

    const file = h('input', { attrs: { type: 'file', accept: '.json,application/json' }, style: 'display:none' });
    file.addEventListener('change', async () => {
      const fl = file.files?.[0];
      file.value = '';
      if (!fl) return;
      let text = '';
      try { text = await fl.text(); } catch { /* */ }
      const imported = importSaveText(text);
      if (!imported) { this.deps.sfx('error'); this.toast('That file is not a valid Popfront save'); return; }
      this.confirm('Replace your current progress with the imported save?', 'Import', () => {
        this.commit(imported);
        this.deps.applySettings(imported.settings);
        this.toast('Save imported!');
        this.showSettings();
      });
    });

    f.body.append(
      h('div', 'pf-set-group', h('h4', { cls: 'pf-h4', text: 'Audio' }), slider('Master volume', 'master'), slider('Sound effects', 'sfx'), slider('Music', 'music')),
      h('div', 'pf-set-group', h('h4', { cls: 'pf-h4', text: 'Graphics' }),
        h('div', 'pf-set-row', h('div', 'pf-set-label', h('span', { text: 'Quality' }), h('small', { cls: 'pf-muted', text: 'Lower settings run faster on older devices' })), quality),
        toggle('Show FPS', 'showFps', 'Frame-rate counter in the corner'),
        toggle('Colour-blind patterns', 'colorblind', 'Adds stripes and dots to balloons')),
      h('div', 'pf-set-group', h('h4', { cls: 'pf-h4', text: 'Gameplay' }),
        toggle('Auto-start rounds', 'autoStart', 'Next round begins automatically'),
        toggle('Fast-forward by default', 'fastForwardDefault', 'Start games at double speed')),
      h('div', 'pf-set-group', h('h4', { cls: 'pf-h4', text: 'Save data' }),
        h('div', 'pf-row pf-row-wrap',
          this.btn('Export save', () => { exportSaveFile(this.save); this.toast('Save exported'); }, { variant: 'teal', icon: 'flag' }),
          this.btn('Import save', () => file.click(), { variant: 'teal', icon: 'crate' }),
          this.btn('Reset save', () => this.confirm('Erase ALL progress (Shells, heroes, skills, medals)? This cannot be undone.', 'Erase everything', () => {
            const d = defaultSave();
            this.commit(d);
            this.deps.applySettings(d.settings);
            this.toast('Progress reset');
            this.showSettings();
          }, true), { variant: 'danger', icon: 'skull' }),
          file),
      ),
    );
    this.mount('settings', f.root, back, { menuBg: !fromGame, ingame: fromGame });
  }

  // -------------------------------------------------------------------------
  // In-game dialogs
  // -------------------------------------------------------------------------
  showPause(cb: PauseCb): void {
    this.inGame = true;
    this.lastPause = cb;
    const resume = () => { this.hide(); cb.onResume(); };
    const d = h('div', 'pf-dialog',
      h('h2', { cls: 'pf-dialog-title', text: 'Paused' }),
      h('div', 'pf-dialog-buttons',
        this.btn('Resume', resume, { variant: 'coral', icon: 'flag', big: true }),
        this.btn('Settings', () => cb.onSettings(), { variant: 'sun', icon: 'gear' }),
        this.btn('Restart', () => this.confirm('Restart this game from round one?', 'Restart', () => { this.hide(); cb.onRestart(); }), { variant: 'teal', icon: 'clock' }),
        this.btn('Save & Quit', () => { cb.onSaveQuit(); this.afterMenuCb(); }, { variant: 'teal', icon: 'crate' }),
        this.btn('Main Menu', () => this.confirm('Quit to the main menu? This game will not be saved.', 'Quit', () => { cb.onMenu(); this.afterMenuCb(); }, true), { variant: 'ghost', icon: 'skull' }),
      ),
      h('div', { cls: 'pf-muted pf-small', text: 'Press Esc to resume' }),
    );
    this.mount('pause', h('div', 'pf-screen pf-center', d), resume, { ingame: true });
  }

  /** After a callback that leaves the game, make sure the main menu is up. */
  private afterMenuCb(): void {
    if (this.current !== 'main') this.showMain();
  }

  showDefeat(info: { round: number; canContinue: boolean; continueCost: number; shells: number }, cb: { onContinue(): void; onRestart(): void; onMenu(): void }): void {
    this.inGame = true;
    const canAfford = info.shells >= info.continueCost;
    const buttons = h('div', 'pf-dialog-buttons');
    if (info.canContinue) {
      buttons.append(this.btn(`Continue · ${fmt(info.continueCost)} Shells`, () => { this.hide(); cb.onContinue(); }, { variant: 'coral', icon: 'heart', big: true, disabled: !canAfford, title: canAfford ? 'Restore your lives and keep going' : 'Not enough Shells' }));
    }
    buttons.append(
      this.btn('Restart', () => { this.hide(); cb.onRestart(); }, { variant: 'teal', icon: 'clock' }),
      this.btn('Main Menu', () => { cb.onMenu(); this.afterMenuCb(); }, { variant: 'ghost', icon: 'flag' }),
    );
    const d = h('div', 'pf-dialog pf-defeat',
      h('div', 'pf-defeat-pop', icon('skull', '#ffffff')),
      h('h2', { cls: 'pf-dialog-title', text: 'Popped Out!' }),
      h('p', { cls: 'pf-dialog-sub', text: `The balloons broke through on round ${info.round}.` }),
      info.canContinue ? h('div', 'pf-row pf-row-center', this.shellsPill(info.shells)) : null,
      buttons,
    );
    this.mount('defeat', h('div', 'pf-screen pf-center', d), null, { ingame: true });
  }

  showVictory(
    info: { round: number; medal: string | null; rewards: { shells: number; xp: Record<string, number> }; newAchievements: { name: string; desc: string }[] },
    cb: { onFreeplay(): void; onMenu(): void },
  ): void {
    this.inGame = true;
    const parsed = info.medal ? parseMedalKey(info.medal) : null;
    const medalBox = h('div', 'pf-victory-medal');
    if (parsed) {
      const m = h('div', 'pf-big-medal', h('div', 'pf-big-medal-ribbon'), h('div', 'pf-big-medal-disc', icon(MODE_INFO[parsed.mode].icon), h('i', 'pf-shine')));
      m.style.setProperty('--mc', MEDAL_COLORS[parsed.difficulty]);
      medalBox.append(m, h('div', { cls: 'pf-medal-label', text: `${DIFFICULTY_INFO[parsed.difficulty].name} · ${MODE_INFO[parsed.mode].name} medal` }));
      setTimeout(() => { if (this.current === 'victory') this.deps.sfx('medal'); }, 650);
    } else {
      medalBox.append(h('div', 'pf-big-medal is-none', h('div', 'pf-big-medal-disc', icon('star'))));
    }
    const confetti = h('div', { cls: 'pf-confetti', attrs: { 'aria-hidden': 'true' } });
    for (let i = 0; i < 36; i++) {
      const c = h('i');
      c.style.setProperty('--x', `${Math.random() * 100}%`);
      c.style.setProperty('--c', BALLOON_COLORS[i % BALLOON_COLORS.length]);
      c.style.setProperty('--d', `${(Math.random() * 1.2).toFixed(2)}s`);
      c.style.setProperty('--t', `${(2.2 + Math.random() * 1.8).toFixed(2)}s`);
      c.style.setProperty('--r', `${Math.round(Math.random() * 720 - 360)}deg`);
      confetti.append(c);
    }
    const shellsVal = h('b', { text: '+0' });
    const xpList = h('div', 'pf-xp-list');
    const xpEntries = Object.entries(info.rewards.xp).sort((a, b) => b[1] - a[1]).slice(0, 6);
    for (const [id, x] of xpEntries) {
      const name = this.deps.defenders.find((d) => d.id === id)?.name ?? this.deps.heroes.find((hr) => hr.id === id)?.name ?? id;
      xpList.append(h('div', 'pf-xp-item', h('span', { text: name }), h('b', { text: `+${fmt(x)} XP` })));
    }
    const achList = info.newAchievements.length
      ? h('div', 'pf-new-ach', h('h4', { cls: 'pf-h4', text: 'Achievements unlocked' }),
        ...info.newAchievements.map((a) => h('div', 'pf-new-ach-item', icon('star', '#ffd23f'), h('div', null, h('b', { text: a.name }), h('span', { cls: 'pf-muted', text: ` — ${a.desc}` })))))
      : null;
    const d = h('div', 'pf-dialog pf-victory',
      confetti,
      medalBox,
      h('h2', { cls: 'pf-dialog-title pf-victory-title', text: 'Victory!' }),
      h('p', { cls: 'pf-dialog-sub', text: `You held the line through round ${info.round}.` }),
      h('div', 'pf-reward-row', icon('coin', '#ffd23f'), shellsVal, h('span', { text: 'Shells' })),
      xpEntries.length ? xpList : null,
      achList,
      h('div', 'pf-dialog-buttons pf-row-horizontal',
        this.btn('Keep Going (Freeplay)', () => { this.hide(); cb.onFreeplay(); }, { variant: 'teal', icon: 'meteor' }),
        this.btn('Main Menu', () => { cb.onMenu(); this.afterMenuCb(); }, { variant: 'coral', icon: 'flag' }),
      ),
    );
    this.mount('victory', h('div', 'pf-screen pf-center', d), null, { ingame: true });
    // count-up animation
    const total = Math.max(0, Math.floor(info.rewards.shells));
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0 - 500) / 1100);
      shellsVal.textContent = `+${fmt(total * Math.max(0, k) ** 0.6)}`;
      if (k < 1) this.rafs.push(requestAnimationFrame(step));
    };
    this.rafs.push(requestAnimationFrame(step));
  }
}
