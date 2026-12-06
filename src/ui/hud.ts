// In-game HUD (owner: lead): top bar, defender shop, upgrade panel, powers, toasts, barks, debug overlay.
import type { World, Defender, Balloon } from '../sim/world';
import type { DefenderCategory, DefenderDef, HeroDef } from '../sim/types';
import { iconSvg } from './icons';
import { DIFFICULTIES, MODES } from '../sim/economy';
import { heroXpFor, HERO_MAX_LEVEL } from '../sim/defenders';
import { BALLOONS, BALLOON_TYPES, rbeOf } from '../sim/balloons';
import type { PowerId } from '../meta/save';

export interface HudActions {
  startRound(): void;
  toggleSpeed(): void;
  toggleAuto(): void;
  pause(): void;
  beginPlace(defId: string): void;
  beginPlaceHero(): void;
  select(id: number | null): void;
  upgrade(path: 0 | 1 | 2): void;
  sell(): void;
  cycleTarget(dir: 1 | -1): void;
  setSpotMode(): void;
  ability(id: number, ability: string): void;
  withdrawBank(): void;
  usePower(p: PowerId): void;
}

const CATS: { id: DefenderCategory | 'hero'; name: string; icon: string; color: string }[] = [
  { id: 'primary', name: 'Primary', icon: 'dart', color: '#ff6f61' },
  { id: 'military', name: 'Military', icon: 'cannon', color: '#4f9d4a' },
  { id: 'magic', name: 'Magic', icon: 'orb', color: '#8e5cd9' },
  { id: 'support', name: 'Support', icon: 'fruit', color: '#f5a623' },
  { id: 'hero', name: 'Hero', icon: 'crown', color: '#ffcf3a' },
];
const TARGET_NAMES: Record<string, string> = { first: 'First', last: 'Last', close: 'Close', strong: 'Strong', circle: 'Circle', figure8: 'Figure-8', follow: 'Follow Cursor', patrol: 'Patrol', lockSpot: 'Lock Spot', cursor: 'Aim at Cursor' };
const POWERS: { id: PowerId; name: string; icon: string }[] = [
  { id: 'cashDrop', name: 'Cash Drop', icon: 'moneybag' }, { id: 'rapidFire', name: 'Rapid Fire', icon: 'clock' },
  { id: 'roadSpikes', name: 'Road Spikes', icon: 'spike' }, { id: 'instantDefender', name: 'Instant Defender', icon: 'star' },
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e;
}
function fmt(n: number) { return Math.floor(n).toLocaleString('en-US'); }
function setText(e: HTMLElement, t: string) { if (e.textContent !== t) e.textContent = t; }
function setCls(e: HTMLElement, c: string, on: boolean) { if (e.classList.contains(c) !== on) e.classList.toggle(c, on); }

export class Hud {
  readonly root: HTMLElement;
  readonly top: HTMLElement; readonly side: HTMLElement; readonly overlay: HTMLElement;
  private bossEl: HTMLElement; private bossName: HTMLElement; private bossFill: HTMLElement; private bossKey = '';
  private lives: HTMLElement; private cash: HTMLElement; private roundEl: HTMLElement; private startBtn: HTMLButtonElement; private speedBtn: HTMLButtonElement; private autoBtn: HTMLButtonElement;
  private shop: HTMLElement; private grid: HTMLElement; private tabs: HTMLElement[] = []; private cards: { def: DefenderDef | null; hero: HeroDef | null; el: HTMLElement; price: HTMLElement }[] = [];
  private panel: HTMLElement; private panelFor = -1; private panelSig = '';
  private toastEl: HTMLElement; private debugEl: HTMLElement; private barkEl: HTMLElement;
  private powerBtns: { id: PowerId; el: HTMLButtonElement; count: HTMLElement }[] = [];
  private tab: DefenderCategory | 'hero' = 'primary';
  private floats: HTMLElement[] = []; private floatIdx = 0;
  debug = false;
  powerCounts: Record<PowerId, number> = { cashDrop: 0, rapidFire: 0, roadSpikes: 0, instantDefender: 0 };

  constructor(parent: HTMLElement, private world: World, private defs: DefenderDef[], private hero: HeroDef | null, private icons: (id: string) => string, private heroIcon: string, private act: HudActions) {
    this.root = el('div', 'hud');
    // --- top bar
    this.top = el('div', 'hud-top');
    const stat = (icon: string, color: string, cls: string) => { const s = el('div', 'hud-stat ' + cls); s.innerHTML = `<span class="hud-ico">${iconSvg(icon, color, 26)}</span><span class="hud-val">0</span>`; this.top.append(s); return s.querySelector('.hud-val') as HTMLElement; };
    this.lives = stat('heart', '#ff5a6e', 'hud-lives');
    this.cash = stat('coin', '#ffd23f', 'hud-cash');
    this.roundEl = stat('flag', '#7ad8ff', 'hud-round');
    // boss health bar (Boss Event): lives in the top bar so nothing covers the play area
    this.bossEl = el('div', 'hud-boss', `${iconSvg('crown', '#ffd23f', 20)}<div class="hud-boss-txt"><b class="hud-boss-name"></b><div class="hud-boss-bar"><i class="hud-boss-fill"></i><s style="left:25%"></s><s style="left:50%"></s><s style="left:75%"></s></div></div>`);
    this.bossEl.dataset.testid = 'boss-bar';
    this.bossEl.style.display = 'none';
    this.top.append(this.bossEl);
    this.bossName = this.bossEl.querySelector('.hud-boss-name') as HTMLElement;
    this.bossFill = this.bossEl.querySelector('.hud-boss-fill') as HTMLElement;
    const spacer = el('div', 'hud-spacer'); this.top.append(spacer);
    const powers = el('div', 'hud-powers');
    for (const p of POWERS) {
      const b = el('button', 'hud-btn hud-power', `${iconSvg(p.icon, '#fff', 22)}<span class="hud-power-n">0</span>`) as HTMLButtonElement;
      b.title = `${p.name} (power)`; b.dataset.testid = 'power-' + p.id;
      b.onclick = () => this.act.usePower(p.id);
      powers.append(b); this.powerBtns.push({ id: p.id, el: b, count: b.querySelector('.hud-power-n') as HTMLElement });
    }
    this.top.append(powers);
    this.autoBtn = el('button', 'hud-btn hud-auto', 'Auto') as HTMLButtonElement; this.autoBtn.title = 'Auto-start rounds'; this.autoBtn.onclick = () => act.toggleAuto();
    this.speedBtn = el('button', 'hud-btn hud-speed', '1×') as HTMLButtonElement; this.speedBtn.title = 'Fast forward (Space while a round runs)'; this.speedBtn.onclick = () => act.toggleSpeed(); this.speedBtn.dataset.testid = 'speed';
    this.startBtn = el('button', 'hud-btn hud-start', `${iconSvg('flag', '#fff', 22)}<span>Start</span>`) as HTMLButtonElement; this.startBtn.onclick = () => act.startRound(); this.startBtn.dataset.testid = 'start';
    const pauseBtn = el('button', 'hud-btn hud-pause', iconSvg('gear', '#fff', 22)) as HTMLButtonElement; pauseBtn.title = 'Pause / menu (Esc)'; pauseBtn.onclick = () => act.pause(); pauseBtn.dataset.testid = 'pause';
    this.top.append(this.autoBtn, this.speedBtn, this.startBtn, pauseBtn);
    // --- side panel
    this.side = el('div', 'hud-side');
    this.shop = el('div', 'hud-shop');
    const tabs = el('div', 'hud-tabs');
    const only = MODES[world.config.mode].category; // Primary/Military/Magic Only: show just that tab (+ hero)
    if (only) this.tab = only;
    for (const c of CATS) {
      if (c.id === 'hero' && !hero) continue;
      if (only && c.id !== 'hero' && c.id !== only) continue;
      const t = el('button', 'hud-tab', iconSvg(c.icon, '#fff', 20)); t.title = c.name; t.style.setProperty('--cat', c.color); t.dataset.cat = c.id; t.dataset.testid = 'tab-' + c.id;
      t.onclick = () => { this.tab = c.id; this.renderShop(); };
      tabs.append(t); this.tabs.push(t);
    }
    this.grid = el('div', 'hud-grid');
    this.shop.append(tabs, el('div', 'hud-tabname'), this.grid);
    this.panel = el('div', 'hud-panel');
    this.panel.style.display = 'none';
    if (world.config.mode === 'sandbox') this.shop.append(this.sandboxTools());
    this.side.append(this.shop, this.panel);
    // overlay over canvas (non-blocking)
    this.overlay = el('div', 'hud-overlay');
    this.toastEl = el('div', 'hud-toast');
    this.barkEl = el('div', 'hud-bark');
    this.debugEl = el('div', 'hud-debug'); this.debugEl.style.display = 'none';
    for (let i = 0; i < 24; i++) { const f = el('div', 'hud-float'); this.overlay.append(f); this.floats.push(f); }
    this.overlay.append(this.toastEl, this.barkEl, this.debugEl);
    this.root.append(this.top, this.side, this.overlay);
    parent.append(this.root);
    this.renderShop();
  }

  destroy() { this.root.remove(); }

  /** Sandbox: spawn any balloon (type, modifiers, count, track). */
  private sandboxTools(): HTMLElement {
    const box = el('div', 'hud-sandbox');
    box.dataset.testid = 'sandbox-tools';
    const title = el('div', 'hud-sandbox-h', 'Sandbox: spawn balloons');
    const sel = document.createElement('select'); sel.className = 'hud-sb-sel'; sel.dataset.testid = 'sandbox-type';
    for (const t of BALLOON_TYPES) { const o = document.createElement('option'); o.value = t; o.textContent = BALLOONS[t].name; sel.append(o); }
    const mods: Record<'camo' | 'regrow' | 'fortified', boolean> = { camo: false, regrow: false, fortified: false };
    const modRow = el('div', 'hud-sb-row');
    for (const m of ['camo', 'regrow', 'fortified'] as const) {
      const b = el('button', 'hud-btn hud-sb-tog', m[0].toUpperCase() + m.slice(1)) as HTMLButtonElement;
      b.onclick = () => { mods[m] = !mods[m]; b.classList.toggle('on', mods[m]); };
      modRow.append(b);
    }
    let track = 0;
    const trackRow = el('div', 'hud-sb-row');
    if (this.world.tracks.length > 1) {
      for (let i = 0; i < this.world.tracks.length; i++) {
        const b = el('button', 'hud-btn hud-sb-tog' + (i === 0 ? ' on' : ''), 'Track ' + (i + 1)) as HTMLButtonElement;
        b.onclick = () => { track = i; trackRow.querySelectorAll('button').forEach((x, k) => x.classList.toggle('on', k === i)); };
        trackRow.append(b);
      }
    }
    const spawnRow = el('div', 'hud-sb-row');
    for (const n of [1, 10, 50]) {
      const b = el('button', 'hud-btn hud-sb-go', `Spawn ${n}`) as HTMLButtonElement;
      b.dataset.testid = 'sandbox-spawn-' + n;
      b.onclick = () => this.world.issue({ t: 'spawn', type: sel.value as never, mods: { ...mods }, track, count: n });
      spawnRow.append(b);
    }
    box.append(title, sel, modRow, trackRow, spawnRow);
    return box;
  }

  private renderShop() {
    for (const t of this.tabs) setCls(t, 'active', t.dataset.cat === this.tab);
    const cat = CATS.find((c) => c.id === this.tab)!;
    (this.shop.querySelector('.hud-tabname') as HTMLElement).textContent = cat.name;
    this.grid.innerHTML = ''; this.cards = [];
    if (this.tab === 'hero' && this.hero) {
      const h = this.hero;
      const card = el('button', 'hud-card hud-card-hero'); card.dataset.testid = 'card-hero';
      card.innerHTML = `<img src="${this.heroIcon}" alt=""><div class="hud-card-name">${h.name}</div><div class="hud-card-price"></div>`;
      card.title = `${h.name} — ${h.title}\n${h.desc}`;
      card.onclick = () => this.act.beginPlaceHero();
      this.grid.append(card); this.cards.push({ def: null, hero: h, el: card, price: card.querySelector('.hud-card-price') as HTMLElement });
      return;
    }
    for (const d of this.defs.filter((x) => x.category === this.tab)) {
      const card = el('button', 'hud-card'); card.dataset.testid = 'card-' + d.id;
      card.innerHTML = `<img src="${this.icons(d.id)}" alt=""><span class="hud-key">${d.hotkey.toUpperCase()}</span><div class="hud-card-name">${d.name}</div><div class="hud-card-price"></div>`;
      card.title = `${d.name} (${d.hotkey.toUpperCase()})\n${d.desc}${d.footprint === 'water' ? '\nPlaced on water.' : ''}`;
      card.onclick = () => this.act.beginPlace(d.id);
      this.grid.append(card); this.cards.push({ def: d, hero: null, el: card, price: card.querySelector('.hud-card-price') as HTMLElement });
    }
  }

  /** Called every frame (cheap: only touches changed text/classes). */
  update(selected: number | null, speed: number, paused: boolean) {
    const w = this.world;
    setText(this.lives, w.config.mode === 'sandbox' ? '∞' : fmt(w.lives));
    setText(this.cash, w.config.mode === 'sandbox' ? '∞' : '$' + fmt(w.cash));
    const last = DIFFICULTIES[w.config.difficulty].lastRound;
    setText(this.roundEl, `Round ${Math.max(1, w.round)}${w.round > last ? '' : ' / ' + last}`);
    if (w.config.mode === 'bossEvent') this.updateBoss();
    setText(this.speedBtn, speed > 1 ? '3×' : '1×'); setCls(this.speedBtn, 'on', speed > 1);
    setCls(this.autoBtn, 'on', w.autoStart);
    setCls(this.startBtn, 'running', w.roundActive);
    const label = w.roundActive ? (speed > 1 ? 'Fast' : 'Faster') : w.won && w.round >= last ? 'Freeplay' : 'Start';
    const sp = this.startBtn.querySelector('span')!; setText(sp, label);
    for (const c of this.cards) {
      const price = c.def ? w.defPrice(c.def.id) : w.heroPrice();
      setText(c.price, '$' + fmt(price));
      setCls(c.el, 'cant', w.cash < price);
      setCls(c.el, 'disallowed', c.def ? !w.canUseDefender(c.def.id) : w.heroPlaced);
    }
    for (const p of this.powerBtns) { setText(p.count, String(this.powerCounts[p.id] ?? 0)); setCls(p.el, 'empty', !(this.powerCounts[p.id] > 0) || w.config.mode === 'purist'); }
    // panel
    const d = selected !== null ? w.defenderById(selected) : undefined;
    if (!d) { if (this.panelFor !== -1) { this.panelFor = -1; this.panel.style.display = 'none'; this.shop.style.display = ''; } }
    else {
      const sig = `${d.id}|${d.tiers.join('')}|${d.level}|${d.targeting}|${d.stats.abilities.length}`;
      if (sig !== this.panelSig) { this.panelSig = sig; this.buildPanel(d); }
      this.panelFor = d.id;
      this.panel.style.display = ''; this.shop.style.display = 'none';
      this.updatePanel(d);
    }
    void paused;
  }

  private buildPanel(d: Defender) {
    const w = this.world;
    const p = this.panel;
    p.innerHTML = '';
    const name = d.isHero ? `${d.hero!.name}` : d.def!.name;
    const head = el('div', 'hud-ph');
    head.innerHTML = `<img src="${d.isHero ? this.heroIcon : this.icons(d.defId)}" alt=""><div><div class="hud-ph-name">${name}</div><div class="hud-ph-sub">${d.isHero ? d.hero!.title : d.tiers.join('-')}</div></div>`;
    const close = el('button', 'hud-x', '✕') as HTMLButtonElement; close.title = 'Close (Esc)'; close.onclick = () => this.act.select(null); close.dataset.testid = 'panel-close';
    head.append(close);
    p.append(head);
    const stats = el('div', 'hud-pstats');
    stats.innerHTML = `<div><b data-k="pops">0</b><span>pops</span></div><div><b data-k="cash">0</b><span>cash made</span></div>`;
    p.append(stats);
    if (d.isHero) {
      const xp = el('div', 'hud-xp'); xp.innerHTML = `<div class="hud-xp-l">Level <b data-k="lvl">1</b></div><div class="hud-xp-bar"><i data-k="xpbar"></i></div>`;
      p.append(xp);
    }
    // targeting
    const modes = d.def?.targetModes ?? ['first', 'last', 'close', 'strong'];
    if (modes.length > 1) {
      const t = el('div', 'hud-target');
      const prev = el('button', 'hud-btn small', '◀') as HTMLButtonElement; prev.onclick = () => this.act.cycleTarget(-1);
      const lab = el('div', 'hud-target-l'); lab.dataset.k = 'target';
      const next = el('button', 'hud-btn small', '▶') as HTMLButtonElement; next.onclick = () => this.act.cycleTarget(1); next.dataset.testid = 'target-next';
      next.title = prev.title = 'Change targeting (Tab)';
      t.append(prev, lab, next); p.append(t);
    }
    const motion = d.def?.motion;
    if (motion === 'spot' || motion === 'heli') {
      const sb = el('button', 'hud-btn wide', `${iconSvg('crosshair', '#fff', 18)} Set target spot`) as HTMLButtonElement;
      sb.onclick = () => this.act.setSpotMode(); p.append(sb);
    }
    // paths
    if (d.def) {
      const cols = el('div', 'hud-paths');
      for (let path = 0; path < 3; path++) {
        const col = el('div', 'hud-path'); col.dataset.path = String(path);
        const pips = el('div', 'hud-pips');
        for (let t = 1; t <= 5; t++) { const pip = el('i'); if (d.tiers[path] >= t) pip.className = 'on'; pips.append(pip); }
        const owned = el('div', 'hud-owned');
        for (let t = 1; t <= d.tiers[path]; t++) { const u = d.def.paths[path][t - 1]; const o = el('span', '', iconSvg(u.icon, '#fff', 18)); o.title = `${u.name}: ${u.desc}`; owned.append(o); }
        const nextT = d.tiers[path] + 1;
        const btn = el('button', 'hud-up') as HTMLButtonElement; btn.dataset.testid = `up-${path}`;
        if (nextT <= 5) {
          const u = d.def.paths[path][nextT - 1];
          btn.innerHTML = `<span class="hud-up-ico">${iconSvg(u.icon, '#fff', 34)}</span><span class="hud-up-name">${u.name}</span><span class="hud-up-desc">${u.desc}</span><span class="hud-up-price" data-k="price${path}"></span><span class="hud-up-lock" data-k="lock${path}"></span><span class="hud-key">${[',', '.', '/'][path]}</span>`;
          btn.title = `${u.name} (tier ${nextT})\n${u.desc}`;
        } else btn.innerHTML = `<span class="hud-up-name">Path complete</span>`;
        btn.onclick = () => this.act.upgrade(path as 0 | 1 | 2);
        col.append(pips, btn, owned);
        cols.append(col);
      }
      p.append(cols);
    }
    // abilities
    if (d.stats.abilities.length) {
      const ab = el('div', 'hud-abilities');
      for (const a of d.stats.abilities) {
        const b = el('button', 'hud-ability', `${iconSvg(a.icon, '#fff', 26)}<i class="hud-cd" data-k="cd-${a.id}"></i>`) as HTMLButtonElement;
        b.title = `${a.name}\n${a.desc}`; b.dataset.testid = 'ability-' + a.id;
        b.onclick = () => this.act.ability(d.id, a.id);
        ab.append(b);
      }
      p.append(ab);
    }
    const bank = el('button', 'hud-btn wide hud-bank') as HTMLButtonElement; bank.dataset.k = 'bank'; bank.onclick = () => this.act.withdrawBank(); bank.style.display = 'none';
    p.append(bank);
    const sell = el('button', 'hud-btn wide hud-sell') as HTMLButtonElement; sell.dataset.k = 'sell'; sell.onclick = () => this.act.sell(); sell.dataset.testid = 'sell';
    sell.title = 'Sell (Delete)';
    p.append(sell);
    if (d.history.length) {
      const hist = el('div', 'hud-hist');
      hist.innerHTML = '<div class="hud-hist-h">Upgrade history</div>' + d.history.map(([pp, t]) => `<div>${['①', '②', '③'][pp]} ${d.def!.paths[pp][t - 1].name}</div>`).join('');
      p.append(hist);
    }
    void w;
  }

  private q(k: string) { return this.panel.querySelector(`[data-k="${k}"]`) as HTMLElement | null; }

  private updatePanel(d: Defender) {
    const w = this.world;
    const pops = this.q('pops'); if (pops) setText(pops, fmt(d.pops));
    const cash = this.q('cash'); if (cash) setText(cash, '$' + fmt(d.cashGen));
    const tg = this.q('target'); if (tg) setText(tg, TARGET_NAMES[d.targeting] ?? d.targeting);
    if (d.isHero) {
      const lvl = this.q('lvl'); if (lvl) setText(lvl, String(d.level));
      const bar = this.q('xpbar');
      if (bar) { const a = heroXpFor(d.level), b = heroXpFor(Math.min(HERO_MAX_LEVEL, d.level + 1)); bar.style.width = d.level >= HERO_MAX_LEVEL ? '100%' : `${Math.min(100, ((d.xp - a) / Math.max(1, b - a)) * 100).toFixed(1)}%`; }
    }
    if (d.def) for (let path = 0; path < 3; path++) {
      const price = this.q('price' + path), lock = this.q('lock' + path);
      if (!price || !lock) continue;
      const st = w.upgradeState(d, path);
      const cost = w.upgradeCost(d, path);
      const btn = price.closest('.hud-up') as HTMLElement;
      setText(price, st === 'maxed' ? '' : '$' + fmt(cost));
      setText(lock, st === 'crosspath' ? 'Path closed' : st === 'locked' ? 'Locked (XP)' : st === 'tier5Taken' ? 'One tier-5 only' : '');
      setCls(btn, 'blocked', st !== 'ok');
      setCls(btn, 'cant', st === 'ok' && w.cash < cost);
    }
    for (const a of d.stats.abilities) {
      const cd = this.q('cd-' + a.id);
      if (cd) { const left = d.abilityCd[a.id] ?? 0; const f = left / a.cooldown; cd.style.height = `${(f * 100).toFixed(1)}%`; setCls(cd.parentElement!, 'ready', left <= 0); }
    }
    const sell = this.q('sell');
    if (sell) { setText(sell, w.config.mode === 'purist' ? 'No selling (Purist)' : `Sell  $${fmt(w.sellPrice(d))}`); setCls(sell, 'blocked', w.config.mode === 'purist'); }
    const bank = this.q('bank');
    if (bank) { bank.style.display = d.bank > 0 ? '' : 'none'; setText(bank, `Withdraw vault  $${fmt(d.bank)}`); }
  }

  private updateBoss() {
    let boss: Balloon | null = null;
    for (const b of this.world.balloons) if (b.alive && b.bossTier) { boss = b; break; }
    if (!boss) { if (this.bossKey) { this.bossEl.style.display = 'none'; this.bossKey = ''; } return; }
    const frac = Math.max(0, boss.hp / boss.maxHp);
    const key = `${boss.id}|${Math.round(frac * 400)}|${boss.shieldTicks > 0 ? 1 : 0}`;
    if (key === this.bossKey) return;
    if (!this.bossKey) this.bossEl.style.display = '';
    this.bossKey = key;
    setText(this.bossName, `Puffington, the Patchwork King · Tier ${boss.bossTier}${boss.shieldTicks > 0 ? ' · SHIELDED' : ''}`);
    this.bossFill.style.width = (frac * 100).toFixed(1) + '%';
    this.bossEl.classList.toggle('shielded', boss.shieldTicks > 0);
  }

  toast(text: string, ms = 1600) {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('show'); void this.toastEl.offsetWidth; this.toastEl.classList.add('show');
    clearTimeout((this.toastEl as unknown as { _t: number })._t);
    (this.toastEl as unknown as { _t: number })._t = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }
  bark(text: string, x: number, y: number) {
    this.barkEl.textContent = text;
    // keep the bubble inside the play area (it is centred on x and drawn above y)
    const W = this.overlay.clientWidth || window.innerWidth, H = this.overlay.clientHeight || window.innerHeight;
    const half = Math.min(W / 2 - 8, Math.max(80, text.length * 4.2));
    x = Math.max(half + 8, Math.min(W - half - 8, x)); y = Math.max(70, Math.min(H - 10, y));
    this.barkEl.style.left = `${x}px`; this.barkEl.style.top = `${y}px`;
    this.barkEl.classList.remove('show'); void this.barkEl.offsetWidth; this.barkEl.classList.add('show');
  }
  floatText(text: string, x: number, y: number, color: string) {
    const f = this.floats[this.floatIdx++ % this.floats.length];
    f.textContent = text; f.style.left = `${x}px`; f.style.top = `${y}px`; f.style.color = color;
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }

  /** Settings → Show FPS: small counter in the corner of the play area (null hides it). */
  setFps(text: string | null) {
    if (!this.fpsEl) { if (text === null) return; this.fpsEl = el('div', 'hud-fps'); this.overlay.append(this.fpsEl); }
    this.fpsEl.style.display = text === null ? 'none' : '';
    if (text !== null) this.fpsEl.textContent = text;
  }
  private fpsEl: HTMLElement | null = null;

  updateDebug(info: Record<string, string | number>) {
    this.debugEl.style.display = this.debug ? '' : 'none';
    if (!this.debug) return;
    const w = this.world;
    const counts: Record<string, number> = {};
    let rbe = 0;
    for (const b of w.balloons) { counts[b.type] = (counts[b.type] ?? 0) + 1; rbe += b.hp + rbeOf(b.type, b.fortified) - BALLOONS[b.type].hp * (b.fortified && BALLOONS[b.type].fortifiable ? 2 : 1); }
    const rows = Object.entries(info).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    const types = BALLOON_TYPES.filter((t) => counts[t]).map((t) => `<div><span>${BALLOONS[t].name}</span><b>${counts[t]} × ${rbeOf(t)} RBE</b></div>`).join('');
    this.debugEl.innerHTML = `<div class="hud-debug-h">Debug (F3)</div>${rows}<div><span>RBE on screen</span><b>${fmt(rbe)}</b></div>${types}`;
  }
}
