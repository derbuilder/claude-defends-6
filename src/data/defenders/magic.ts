// Magic defenders (owner: data agent B). Deterministic plain data.
import type { AbilityDef, AttackSpec, DefenderDef, UpgradeDef, UpgradeEffect } from '../../sim/types';
import type { AccessoryId, IconId } from '../ids';

const up = (
  name: string, cost: number, desc: string, icon: IconId,
  effects: UpgradeEffect[], part: AccessoryId, color: number,
): UpgradeDef => ({ name, cost, desc, icon, effects, visual: { part, color } });

const ab = (
  id: string, name: string, desc: string, kind: AbilityDef['kind'],
  value: number, cooldown: number, duration: number, icon: IconId,
): AbilityDef => ({ id, name, desc, kind, value, cooldown, duration, icon });

const ATTACKER_MODES: DefenderDef['targetModes'] = ['first', 'last', 'close', 'strong'];

// ---------------------------------------------------------------------------
// Arcanist — a bookish otter who flings glowing bolts of raw magic.
// ---------------------------------------------------------------------------
const ARCANIST_FIRE: AttackSpec = {
  id: 'fire', kind: 'projectile', damage: 1, pierce: 4, rate: 90, range: 135, dmgType: 'fire',
  speed: 9, lifetime: 25, size: 9, flight: 'straight', visual: 'fireball',
  dot: { damage: 1, interval: 60, ticks: 180, dmgType: 'fire' },
};
const ARCANIST_BREATH: AttackSpec = {
  id: 'breath', kind: 'projectile', damage: 1, pierce: 3, rate: 10, range: 95, dmgType: 'fire',
  speed: 10, lifetime: 18, size: 10, flight: 'straight', visual: 'fireball',
};
const ARCANIST_PHOENIX: AttackSpec = {
  id: 'phoenix', kind: 'projectile', damage: 3, pierce: 20, rate: 14, range: 220, dmgType: 'fire',
  speed: 11, lifetime: 30, size: 12, flight: 'homing', visual: 'fireball',
  dot: { damage: 2, interval: 30, ticks: 120, dmgType: 'fire' },
};
const ARCANIST_MIRROR: AttackSpec = {
  id: 'mirror', kind: 'projectile', damage: 2, pierce: 6, rate: 40, range: 150, dmgType: 'magic',
  speed: 13, lifetime: 22, size: 7, flight: 'straight', visual: 'orb',
};
const ARCANIST_WELL: AttackSpec = {
  id: 'well', kind: 'aura', damage: 1, pierce: 30, rate: 45, range: 120, dmgType: 'magic',
  slow: { factor: 0.6, ticks: 60 }, visual: 'orb',
};

const arcanist: DefenderDef = {
  id: 'arcanist',
  name: 'Arcanist',
  category: 'magic',
  cost: 375,
  footprint: 'land',
  radius: 13,
  camo: false,
  motion: 'static',
  hotkey: 'a',
  desc: 'Hurls bolts of raw magic that pop any balloon type, including Lead. Can learn fire spells or the sight to spot camo balloons.',
  flavor: 'Has read every book in the riverbank library twice, and footnoted most of them. Insists that magic is "just very enthusiastic physics."',
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 2, rate: 66, range: 135, dmgType: 'magic',
    speed: 12, lifetime: 21, size: 6, flight: 'straight', visual: 'bolt',
  }],
  paths: [
    [
      up('Charged Runes', 140, 'Bolts pierce 3 more balloons.', 'pierce',
        [{ attack: 'main', add: { pierce: 3 } }], 'gem', 0x7fd8ff),
      up('Sharpened Will', 320, 'Bolts deal +1 damage and fly faster.', 'bolt',
        [{ attack: 'main', add: { damage: 1, speed: 3 } }], 'robe_trim', 0x6b7bff),
      up('Prismatic Lance', 1300, 'Bolts become piercing lances: +10 pierce, +1 damage, much faster.', 'laser',
        [{ attack: 'main', add: { pierce: 10, damage: 1, speed: 8 }, set: { visual: 'laser', size: 7 } }], 'weapon_staff', 0x9be7ff),
      up('Arc Conduit', 8500, 'Doubles attack speed, +3 damage, +10 pierce and +4 damage to blimps. Ability: Arcane Surge triples attack speed for 8 seconds.', 'lightning',
        [
          { attack: 'main', add: { damage: 3, pierce: 10 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 4 } } },
          { ability: ab('arcaneSurge', 'Arcane Surge', 'Attacks 3x faster for 8 seconds.', 'rateBoost', 3, 2400, 480, 'lightning') },
        ], 'orbit_orbs', 0x8fa8ff),
      up('Sovereign of the Lattice', 38000, 'A storm of lattice-light: +12 damage, +30 pierce, faster still, huge bonus to ceramics and blimps. Ability: Starfall deals 80 damage to every balloon on screen.', 'star',
        [
          { attack: 'main', add: { damage: 12, pierce: 30 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 20, ceramic: 8 } } },
          { ability: ab('starfall', 'Starfall', 'Deals 80 damage to every balloon on screen (blimps take double).', 'globalDamage', 80, 3000, 0, 'star') },
        ], 'hat_crown', 0xbfe6ff),
    ],
    [
      up('Ember Cantrip', 300, 'Adds a fireball that sets balloons alight for 1 damage per second.', 'flame',
        [{ addAttack: ARCANIST_FIRE }], 'weapon_flask', 0xff7a2e),
      up('Kindled Breath', 500, 'Breathes a short-range stream of flame at nearby balloons.', 'fist',
        [{ addAttack: ARCANIST_BREATH }], 'scarf', 0xff5a1f),
      up('Wall of Embers', 2200, 'Fireballs explode in a burning burst (+1 damage, 12-balloon splash). Flame stream +1 pierce.', 'cluster',
        [
          { attack: 'fire', add: { damage: 1 }, set: { splash: { radius: 45, damage: 1, pierce: 12, dmgType: 'fire' } } },
          { attack: 'breath', add: { pierce: 1 } },
        ], 'cape', 0xd9381e),
      up('Phoenix Pact', 8000, 'Summons a phoenix companion that circles and scorches balloons with homing flame darts.', 'sun',
        [{ addAttack: ARCANIST_PHOENIX }], 'wings', 0xffa62b),
      up('Everflame Ascendant', 46000, 'Becomes living fire: all attacks +4 damage, phoenix +10 damage, +30 pierce and +15 vs blimps. Ability: Firestorm burns every balloon for 30 damage per second.', 'flame',
        [
          { add: { damage: 4 } },
          { attack: 'phoenix', add: { damage: 10, pierce: 30 }, set: { bonus: { blimp: 15 } } },
          { ability: ab('firestorm', 'Firestorm', 'Every balloon on screen burns for 30 damage per second for 5 seconds.', 'burnAll', 30, 3000, 300, 'flame') },
        ], 'flame_aura', 0xff6a00),
    ],
    [
      up('Reading Spectacles', 180, '+20 range.', 'range',
        [{ rangeAdd: 20 }], 'goggles', 0xc9a14a),
      up('Third Eye', 300, 'Opens the inner eye: can see and pop Camo balloons.', 'eye',
        [{ camo: true }], 'hat_hood', 0x6d3fb8),
      up('Mirror Image', 1800, 'A shimmering double fights alongside, firing orbs of magic (2 damage, 6 pierce).', 'orb',
        [{ addAttack: ARCANIST_MIRROR }], 'sparkles', 0xd6b8ff),
      up('Gravity Well', 4800, 'A swirling well pulses around the Arcanist, damaging and slowing nearby balloons. Ability: Heavy Air slows all balloons for 5 seconds.', 'ring',
        [
          { addAttack: ARCANIST_WELL },
          { ability: ab('heavyAir', 'Heavy Air', 'Slows every balloon to half speed for 5 seconds.', 'slowAll', 1, 2400, 300, 'ring') },
        ], 'ring_aura', 0x5a3fd0),
      up('The Unbound Seer', 26000, 'Sees all possible futures: all attacks +5 damage, mirror fires 2 extra orbs, +6 damage vs camo. Ability: Timeless Pause stuns every balloon for 3 seconds.', 'eye',
        [
          { add: { damage: 5 }, set: { bonus: { camo: 6 } } },
          { attack: 'mirror', add: { count: 2, spread: 20 } },
          { ability: ab('timelessPause', 'Timeless Pause', 'Stuns every non-boss balloon for 3 seconds.', 'stunAll', 0, 3000, 180, 'clock') },
        ], 'glow_aura', 0xb06bff),
    ],
  ],
  targetModes: ATTACKER_MODES,
  palette: [0x8a5a3b, 0x3b3f9e, 0x7fd8ff],
};

// ---------------------------------------------------------------------------
// Prism Titan — a hulking otter in a crystal exo-frame. Very fast energy volleys.
// ---------------------------------------------------------------------------
const TITAN_HALO: AttackSpec = {
  id: 'halo', kind: 'radial', damage: 3, pierce: 10, rate: 20, range: 150, dmgType: 'magic',
  speed: 14, lifetime: 21, count: 12, size: 7, flight: 'straight', visual: 'plasma',
};

const prismTitan: DefenderDef = {
  id: 'prismTitan',
  name: 'Prism Titan',
  category: 'magic',
  cost: 2500,
  footprint: 'land',
  radius: 18,
  camo: false,
  motion: 'static',
  hotkey: 's',
  desc: 'Unleashes a torrent of rapid energy bolts. Expensive but a late-game powerhouse. Energy cannot hurt Purple balloons until retuned.',
  flavor: 'Found a giant crystal in a cave and simply kept polishing it until it started humming. Speaks softly, hits like a lighthouse.',
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 1, rate: 14, range: 160, dmgType: 'energy',
    speed: 18, lifetime: 19, size: 5, flight: 'straight', visual: 'plasma',
  }],
  paths: [
    [
      up('Focusing Prism', 400, 'Bolts pierce 3 more balloons, +15 range.', 'pierce',
        [{ attack: 'main', add: { pierce: 3, range: 15 } }], 'goggles', 0x9ff3ff),
      up('Laser Lattice', 800, 'Bolts become lasers: +1 damage, +2 pierce, faster.', 'laser',
        [{ attack: 'main', add: { damage: 1, pierce: 2, speed: 6 }, set: { visual: 'laser' } }], 'visor', 0xff4fa3),
      up('Searing Lance', 3800, 'Superheated plasma: +2 damage, +6 pierce, +2 damage vs ceramics.', 'sun',
        [{ attack: 'main', add: { damage: 2, pierce: 6 }, set: { dmgType: 'plasma', bonus: { ceramic: 2 } } }], 'armor_chest', 0xffd23f),
      up('Sunforge Ray', 9500, '+6 damage, +10 pierce, +10 damage vs blimps, 25% faster.', 'sun',
        [{ attack: 'main', add: { damage: 6, pierce: 10 }, mul: { rate: 0.8 }, set: { bonus: { ceramic: 4, blimp: 10 } } }], 'gem', 0xffb21f),
      up('Dawnbreaker', 68000, 'A sunrise in otter form: +12 damage, +40 pierce, +35 vs blimps, faster again. Its light is pure, hurting every balloon type including Purple.', 'crown',
        [{ attack: 'main', add: { damage: 12, pierce: 40 }, mul: { rate: 0.75 }, set: { dmgType: 'normal', bonus: { ceramic: 8, blimp: 35 } } }], 'wings', 0xfff1a8),
    ],
    [
      up('Twin Emitters', 350, 'Fires 2 bolts per volley.', 'darts3',
        [{ attack: 'main', add: { count: 1, spread: 10 } }], 'shoulder_pads', 0x5fe0ff),
      up('Chromatic Tuning', 750, 'Retuned crystals deal magic damage, popping Purple balloons. +1 pierce.', 'orb',
        [{ attack: 'main', add: { pierce: 1 }, set: { dmgType: 'magic' } }], 'antenna', 0xb070ff),
      up('Split Spectrum', 4000, 'Fires 4 bolts per volley in a wide fan, +2 pierce.', 'star',
        [{ attack: 'main', add: { count: 2, spread: 20, pierce: 2 } }], 'orbit_orbs', 0xff7ad9),
      up('Halo Array', 10000, 'A crystal halo spins overhead, firing 12 magic shards in all directions.', 'ring',
        [{ addAttack: TITAN_HALO }], 'ring_aura', 0xe0b0ff),
      up('Prism Sovereign', 62000, 'All attacks +8 damage and +10 vs blimps, halo fires 24 shards. Ability: Spectrum Burst deals 200 damage to every balloon.', 'crown',
        [
          { add: { damage: 8 }, set: { bonus: { blimp: 10, ceramic: 4 } } },
          { attack: 'halo', add: { count: 12, pierce: 10 } },
          { ability: ab('spectrumBurst', 'Spectrum Burst', 'Deals 200 damage to every balloon on screen (blimps take double).', 'globalDamage', 200, 3600, 0, 'star') },
        ], 'hat_crown', 0xf2c8ff),
    ],
    [
      up('Heat Sinks', 380, 'Attacks 15% faster.', 'clock',
        [{ mul: { rate: 0.85 } }], 'pipes', 0x7c8a99),
      up('Capacitor Banks', 700, '+25 range and +1 pierce.', 'range',
        [{ rangeAdd: 25 }, { attack: 'main', add: { pierce: 1 } }], 'backpack', 0x46c1ff),
      up('Overcharge Core', 3500, '+1 damage. Ability: Overcharge fires 3x faster for 10 seconds.', 'lightning',
        [
          { attack: 'main', add: { damage: 1 } },
          { ability: ab('overcharge', 'Overcharge', 'Fires 3x faster for 10 seconds.', 'rateBoost', 3, 2700, 600, 'lightning') },
        ], 'glow_aura', 0x4fdcff),
      up('Orbital Mirror', 9000, '+2 damage, 15% faster. Ability: Orbital Beam deals 3000 damage to the strongest blimp.', 'laser',
        [
          { add: { damage: 2 }, mul: { rate: 0.85 } },
          { ability: ab('orbitalBeam', 'Orbital Beam', 'Deals 3000 damage to the strongest blimp on screen.', 'blimpStrike', 3000, 3000, 0, 'laser') },
        ], 'radar', 0xc4f4ff),
      up('Celestial Engine', 78000, '+10 damage, +30 vs blimps, attacks much faster. Ability: Celestial Cascade deals 500 damage to every balloon.', 'sun',
        [
          { add: { damage: 10 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 30, ceramic: 6 } } },
          { ability: ab('celestialCascade', 'Celestial Cascade', 'Deals 500 damage to every balloon on screen (blimps take double).', 'globalDamage', 500, 3600, 0, 'meteor') },
        ], 'base_gold', 0xffe27a),
    ],
  ],
  targetModes: ATTACKER_MODES,
  palette: [0x6e4a33, 0xd8e6f2, 0x5fe0ff],
};

// ---------------------------------------------------------------------------
// Ronin — a silent wandering otter swordsman who throws razor stars.
// ---------------------------------------------------------------------------
const RONIN_PELLET: AttackSpec = {
  id: 'pellet', kind: 'projectile', damage: 1, pierce: 1, rate: 90, range: 140, dmgType: 'explosive',
  speed: 10, lifetime: 24, size: 7, flight: 'lob', visual: 'bomb', stun: 40,
  splash: { radius: 40, damage: 1, pierce: 15, dmgType: 'explosive' },
};
const RONIN_SEAL: AttackSpec = {
  id: 'seal', kind: 'hitscan', damage: 30, pierce: 1, rate: 150, range: 160, dmgType: 'normal',
  bonus: { blimp: 120 }, visual: 'blade',
};
const RONIN_FOX: AttackSpec = {
  id: 'fox', kind: 'projectile', damage: 2, pierce: 4, rate: 30, range: 180, dmgType: 'magic',
  speed: 10, lifetime: 28, size: 8, flight: 'homing', visual: 'orb',
};

const ronin: DefenderDef = {
  id: 'ronin',
  name: 'Ronin',
  category: 'magic',
  cost: 500,
  footprint: 'land',
  radius: 12,
  camo: true,
  motion: 'static',
  hotkey: 'd',
  desc: 'Throws two razor stars at a time. Detects Camo balloons by default.',
  flavor: 'Wandered in from somewhere far upstream and never said where. Communicates mostly through meaningful nods.',
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 2, rate: 38, range: 140, dmgType: 'sharp',
    speed: 16, lifetime: 19, count: 2, spread: 12, size: 6, flight: 'straight', visual: 'shuriken',
  }],
  paths: [
    [
      up('Honed Edges', 300, 'Stars pierce 2 more balloons.', 'shuriken',
        [{ attack: 'main', add: { pierce: 2 } }], 'hat_bandana', 0xc23b3b),
      up('Swift Wrist', 380, 'Throws 30% faster.', 'clock',
        [{ attack: 'main', mul: { rate: 0.7 } }], 'gauntlets', 0x2b2b33),
      up('Seeking Stars', 1100, 'Throws 4 stars that curve toward their targets, +1 damage.', 'crosshair',
        [{ attack: 'main', add: { count: 2, damage: 1, spread: 10 }, set: { flight: 'homing' } }], 'quiver', 0x6a4a2a),
      up('Moonblade Mastery', 5000, '+2 damage, +4 pierce, throws much faster, +3 damage vs ceramics.', 'blade',
        [{ attack: 'main', add: { damage: 2, pierce: 4 }, mul: { rate: 0.55 }, set: { bonus: { ceramic: 3 } } }], 'weapon_katana', 0xdfe8f0),
      up('Thousand-Cut Wind', 34000, 'Becomes a blur of steel: 8 stars per throw, +8 damage, +8 vs blimps. Ability: Gale of Blades throws 3x faster for 6 seconds.', 'wind',
        [
          { attack: 'main', add: { damage: 8, count: 2, spread: 10 }, mul: { rate: 0.6 }, set: { bonus: { ceramic: 6, blimp: 8 } } },
          { ability: ab('galeOfBlades', 'Gale of Blades', 'Throws 3x faster for 6 seconds.', 'rateBoost', 3, 2400, 360, 'wind') },
        ], 'cape', 0x15151c),
    ],
    [
      up('Startle Charms', 250, 'Paper charms on each star knock balloons back a short way.', 'wind',
        [{ attack: 'main', add: { knockback: 12 } }], 'tail_ribbon', 0xf2e6c4),
      up('Thunder Pellets', 550, 'Tosses a thunder pellet that stuns up to 15 balloons briefly.', 'bomb',
        [{ addAttack: RONIN_PELLET }], 'belt_pouches', 0x4d3a2a),
      up('Binding Seal', 2000, 'Slaps a paper seal on the strongest target that bursts for 30 damage (+120 vs blimps).', 'flag',
        [{ addAttack: RONIN_SEAL }], 'scarf', 0xe9d27a),
      up('Seal Master', 6800, 'Seals deal +70 damage (+300 vs blimps) and recharge 40% faster. Pellets stun longer.', 'skull',
        [
          { attack: 'seal', add: { damage: 70 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 420 } } },
          { attack: 'pellet', add: { stun: 30 } },
        ], 'hat_hood', 0x24242e),
      up('Grand Unsealing', 30000, 'Seals deal +400 damage (+1000 vs blimps) twice as often. Ability: Final Seal deals 6000 damage to the strongest blimp.', 'star',
        [
          { attack: 'seal', add: { damage: 400 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 1420, fortified: 200 } } },
          { ability: ab('finalSeal', 'Final Seal', 'Deals 6000 damage to the strongest blimp on screen.', 'blimpStrike', 6000, 2400, 0, 'flag') },
        ], 'glow_aura', 0xffd66b),
    ],
    [
      up("Wanderer's Hat", 220, '+25 range.', 'range',
        [{ rangeAdd: 25 }], 'hat_cap', 0xd8b26a),
      up('Iron Stars', 600, 'Weighted iron stars can pop Lead balloons, +1 pierce.', 'shield',
        [{ attack: 'main', add: { pierce: 1 }, set: { dmgType: 'normal' } }], 'shoulder_pads', 0x7a808a),
      up('Spirit Fox', 2000, 'A glowing fox spirit joins, launching homing wisps (2 damage, 4 pierce).', 'paw',
        [{ addAttack: RONIN_FOX }], 'sparkles', 0xffb36b),
      up('Twin Spirits', 7000, 'A second fox spirit appears: 2 wisps per volley, +3 damage, +4 pierce, faster.', 'paw',
        [{ attack: 'fox', add: { count: 1, spread: 16, damage: 3, pierce: 4 }, mul: { rate: 0.7 } }], 'orbit_orbs', 0xff9a3d),
      up('Lantern of Nine Tails', 28000, 'Nine fox spirits: 4 wisps per volley, +10 damage, +10 vs blimps. Ability: Spirit Lantern stuns every balloon for 3 seconds.', 'star',
        [
          { attack: 'fox', add: { count: 2, spread: 20, damage: 10, pierce: 6 }, set: { bonus: { blimp: 10, ceramic: 4 } } },
          { ability: ab('spiritLantern', 'Spirit Lantern', 'Stuns every non-boss balloon for 3 seconds.', 'stunAll', 0, 3000, 180, 'sun') },
        ], 'ring_aura', 0xffc15a),
    ],
  ],
  targetModes: ATTACKER_MODES,
  palette: [0x4a3426, 0x2a2a3a, 0xc23b3b],
};

// ---------------------------------------------------------------------------
// Alchemist — a giggly otter chemist who lobs acid flasks and brews tonics.
// ---------------------------------------------------------------------------
const ALCH_DISSOLVE: AttackSpec = {
  id: 'dissolve', kind: 'projectile', damage: 10, pierce: 1, rate: 90, range: 160, dmgType: 'normal',
  speed: 10, lifetime: 26, size: 9, flight: 'lob', visual: 'potion',
  bonus: { blimp: 40 }, dot: { damage: 10, interval: 30, ticks: 240, dmgType: 'normal' },
};
const ALCH_SHRINK: AttackSpec = {
  id: 'shrink', kind: 'projectile', damage: 1, pierce: 6, rate: 120, range: 150, dmgType: 'normal',
  speed: 10, lifetime: 25, size: 8, flight: 'straight', visual: 'goo',
  slow: { factor: 0.5, ticks: 180, affectsBlimps: true }, affectsBlimps: true, bonus: { blimp: 20 },
};
const ALCH_MIST: AttackSpec = {
  id: 'mist', kind: 'aura', damage: 2, pierce: 40, rate: 180, range: 120, dmgType: 'normal',
  stun: 60, visual: 'goo',
};

const alchemist: DefenderDef = {
  id: 'alchemist',
  name: 'Alchemist',
  category: 'magic',
  cost: 550,
  footprint: 'land',
  radius: 13,
  camo: false,
  motion: 'static',
  hotkey: 'f',
  desc: 'Lobs acid flasks that splash and corrode balloons, including Lead. Can brew tonics that strengthen nearby defenders.',
  flavor: 'Labels every bottle "DO NOT DRINK" and drinks them anyway. Eyebrows regrow surprisingly fast.',
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 1, rate: 75, range: 130, dmgType: 'normal',
    speed: 9, lifetime: 25, size: 8, flight: 'lob', visual: 'potion',
    splash: { radius: 35, damage: 1, pierce: 10, dmgType: 'normal' },
    dot: { damage: 1, interval: 60, ticks: 120, dmgType: 'normal' },
  }],
  paths: [
    [
      up('Larger Flasks', 250, 'Bigger splash: hits up to 16 balloons in a wider area.', 'flask',
        [{ attack: 'main', set: { splash: { radius: 45, damage: 1, pierce: 16, dmgType: 'normal' } } }], 'belt_pouches', 0x8a5a2a),
      up('Brewing Tonic', 450, 'Shares tonics: nearby defenders attack 15% faster and gain +1 pierce.', 'potion',
        [{ buff: { range: 130, rateMul: 0.85, pierceAdd: 1 } }], 'weapon_flask', 0xff5ad1),
      up('Overclock Elixir', 2800, 'Potent elixir: nearby defenders attack 20% faster, +2 pierce, +1 damage and +10% range.', 'heart',
        [{ buff: { range: 150, rateMul: 0.8, pierceAdd: 2, damageAdd: 1, rangeMul: 1.1 } }], 'backpack', 0xd13ab0),
      up('Golden Distillate', 4500, 'Acid flasks earn +1 cash per pop. Ability: Distill Gold yields 1500 cash.', 'coin',
        [
          { attack: 'main', add: { cashPerPop: 1 } },
          { ability: ab('distillGold', 'Distill Gold', 'Instantly gain 1500 cash.', 'cashDrop', 1500, 2700, 0, 'coin') },
        ], 'gem', 0xffd23a),
      up('Grand Elixir of Ages', 46000, 'The masterwork brew: nearby defenders attack 30% faster, +4 pierce, +2 damage, +15% range. Ability: Distill Gold now yields 5000 cash.', 'crown',
        [
          { buff: { range: 170, rateMul: 0.7, pierceAdd: 4, damageAdd: 2, rangeMul: 1.15 } },
          { ability: ab('grandDistill', 'Grand Distillation', 'Instantly gain 5000 cash.', 'cashDrop', 5000, 2700, 0, 'moneybag') },
        ], 'hat_crown', 0xffe07a),
    ],
    [
      up('Stronger Acid', 300, 'Acid burns twice as fast and lasts longer.', 'acid',
        [{ attack: 'main', set: { dot: { damage: 1, interval: 30, ticks: 150, dmgType: 'normal' } } }], 'goggles', 0x7cff4a),
      up('Corrosive Splash', 600, '+1 damage, +2 vs ceramics, +1 vs fortified balloons.', 'drop',
        [{ attack: 'main', add: { damage: 1 }, set: { bonus: { ceramic: 2, fortified: 1 } } }], 'gauntlets', 0x5bd13a),
      up('Unstable Brew', 2500, 'Volatile flasks explode in a large 25-balloon splash for 3 damage, thrown 25% faster.', 'cluster',
        [{ attack: 'main', mul: { rate: 0.75 }, set: { splash: { radius: 60, damage: 3, pierce: 25, dmgType: 'normal' } } }], 'weapon_big', 0x9cff3a),
      up('Dissolving Draught', 6000, 'Throws a blimp-melting draught: 10 damage, +40 vs blimps, and 20 damage per second of acid.', 'acid',
        [{ addAttack: ALCH_DISSOLVE }], 'pipes', 0x3fae2a),
      up('Solvent Sovereign', 44000, 'Draughts deal +60 damage (+200 vs blimps) and 80 acid damage per second. Ability: Total Dissolution deals 8000 damage to the strongest blimp.', 'skull',
        [
          { attack: 'dissolve', add: { damage: 60 }, set: { bonus: { blimp: 240, ceramic: 20 }, dot: { damage: 40, interval: 30, ticks: 300, dmgType: 'normal' } } },
          { ability: ab('totalDissolution', 'Total Dissolution', 'Deals 8000 damage to the strongest blimp on screen.', 'blimpStrike', 8000, 3000, 0, 'acid') },
        ], 'flame_aura', 0x7cff4a),
    ],
    [
      up('Sticky Syrup', 200, 'Flasks leave sticky syrup that slows balloons by 30%.', 'drop',
        [{ attack: 'main', set: { slow: { factor: 0.7, ticks: 90 } } }], 'scarf', 0xe0a030),
      up('Volatile Fumes', 500, '+20 range, throws 15% faster.', 'wind',
        [{ rangeAdd: 20 }, { attack: 'main', mul: { rate: 0.85 } }], 'hat_beanie', 0x7a3fa8),
      up('Shrinking Solution', 3000, 'Fires a shrinking goo that slows even blimps by half and deals +20 vs blimps.', 'flask',
        [{ addAttack: ALCH_SHRINK }], 'hat_wizard', 0x5ac8ff),
      up('Petrifying Mist', 8000, 'A mist cloud periodically stuns up to 40 nearby balloons. Ability: Syrup Flood slows all balloons for 5 seconds.', 'storm',
        [
          { addAttack: ALCH_MIST },
          { ability: ab('syrupFlood', 'Syrup Flood', 'Slows every balloon to half speed for 5 seconds.', 'slowAll', 1, 2400, 300, 'drop') },
        ], 'storm_cloud', 0x9ab0a0),
      up('Unmaking Formula', 40000, 'Shrinking goo deals +50 damage (+300 vs blimps), mist +10 damage. Ability: Stillwater freezes every balloon for 4 seconds.', 'snowflake',
        [
          { attack: 'shrink', add: { damage: 50, pierce: 6 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 320, ceramic: 10 } } },
          { attack: 'mist', add: { damage: 10 } },
          { ability: ab('stillwater', 'Stillwater', 'Freezes every non-White, non-blimp balloon for 4 seconds.', 'freezeAll', 0, 3000, 240, 'snowflake') },
        ], 'orbit_orbs', 0x8affe8),
    ],
  ],
  targetModes: ATTACKER_MODES,
  palette: [0xa0703f, 0x3f7a4a, 0xff5ad1],
};

// ---------------------------------------------------------------------------
// Grove Keeper — a mossy old otter druid with a frog companion named Puddle.
// ---------------------------------------------------------------------------
const GROVE_GUST: AttackSpec = {
  id: 'gust', kind: 'projectile', damage: 1, pierce: 20, rate: 150, range: 140, dmgType: 'normal',
  speed: 6, lifetime: 34, size: 20, flight: 'straight', visual: 'leaf', knockback: 60,
};
const GROVE_LIGHTNING: AttackSpec = {
  id: 'lightning', kind: 'hitscan', damage: 2, pierce: 1, rate: 50, range: 150, dmgType: 'energy',
  splash: { radius: 50, damage: 1, pierce: 12, dmgType: 'energy' }, visual: 'beam',
};
const GROVE_WILDFIRE: AttackSpec = {
  id: 'wildfire', kind: 'projectile', damage: 1, pierce: 2, rate: 100, range: 135, dmgType: 'fire',
  speed: 9, lifetime: 25, size: 9, flight: 'straight', visual: 'fireball',
  splash: { radius: 45, damage: 1, pierce: 14, dmgType: 'fire' },
  dot: { damage: 1, interval: 45, ticks: 180, dmgType: 'fire' },
};
const GROVE_FROG: AttackSpec = {
  id: 'frog', kind: 'hitscan', damage: 1, pierce: 1, rate: 45, range: 110, dmgType: 'normal', visual: 'goo',
};
const GROVE_VINES: AttackSpec = {
  id: 'vines', kind: 'trackSpike', damage: 2, pierce: 4, rate: 150, range: 130, dmgType: 'normal',
  lifetime: 300, stun: 40, visual: 'leaf',
};

const groveKeeper: DefenderDef = {
  id: 'groveKeeper',
  name: 'Grove Keeper',
  category: 'magic',
  cost: 400,
  footprint: 'land',
  radius: 13,
  camo: false,
  motion: 'static',
  hotkey: 'g',
  desc: 'Flings a fan of thorns. Can call storms that blow balloons back, grow vines that grab balloons on the track, and befriend a hungry frog.',
  flavor: 'Has been tending the same patch of woods for longer than anyone can remember. Talks to plants; the plants are polite enough to listen.',
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 1, rate: 66, range: 125, dmgType: 'sharp',
    speed: 12, lifetime: 20, count: 5, spread: 40, size: 5, flight: 'straight', visual: 'thorn',
  }],
  paths: [
    [
      up('Hardened Thorns', 200, 'Thorns pierce 1 more balloon.', 'spike',
        [{ attack: 'main', add: { pierce: 1 } }], 'hat_hood', 0x4f7a3a),
      up('Squall', 450, 'Summons gusts of wind that push up to 20 balloons back along the track.', 'wind',
        [{ addAttack: GROVE_GUST }], 'storm_cloud', 0xb8c8d8),
      up('Thunderhead', 1500, 'Calls down lightning that splashes onto nearby balloons.', 'lightning',
        [{ addAttack: GROVE_LIGHTNING }], 'weapon_staff', 0x7a5a3a),
      up('Tempest Antlers', 5500, 'Stronger, more frequent gusts that push farther; lightning strikes harder and faster. Ability: Downpour slows all balloons for 6 seconds.', 'storm',
        [
          { attack: 'gust', add: { damage: 2, pierce: 20, knockback: 60 }, mul: { rate: 0.6 } },
          { attack: 'lightning', add: { damage: 2 }, mul: { rate: 0.7 }, set: { splash: { radius: 60, damage: 2, pierce: 20, dmgType: 'energy' } } },
          { ability: ab('downpour', 'Downpour', 'Slows every balloon to half speed for 6 seconds.', 'slowAll', 1, 2400, 360, 'storm') },
        ], 'horns', 0x8a6a3a),
      up('Heart of the Hurricane', 40000, 'Becomes the eye of the storm: lightning +15 damage (+20 vs blimps), gusts hit twice as many. Ability: Hurricane deals 120 damage to every balloon.', 'storm',
        [
          { attack: 'lightning', add: { damage: 15 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 20, ceramic: 6 }, dmgType: 'normal', splash: { radius: 70, damage: 8, pierce: 30, dmgType: 'normal' } } },
          { attack: 'gust', add: { pierce: 40, damage: 4 } },
          { ability: ab('hurricane', 'Hurricane', 'Deals 120 damage to every balloon on screen (blimps take double).', 'globalDamage', 120, 3000, 0, 'wind') },
        ], 'ring_aura', 0x7fe0ff),
    ],
    [
      up('Thornburst', 250, 'Throws 7 thorns instead of 5.', 'darts3',
        [{ attack: 'main', add: { count: 2, spread: 14 } }], 'quiver', 0x5a7a2a),
      up('Heartwood Thorns', 500, 'Thorns deal +1 damage.', 'leaf',
        [{ attack: 'main', add: { damage: 1 } }], 'armor_chest', 0x6b4a2a),
      up('Wildfire Bloom', 2000, 'Hurls blooming wildfire seeds that explode and burn balloons.', 'flame',
        [{ addAttack: GROVE_WILDFIRE }], 'flame_aura', 0xff8a2a),
      up('Briarstorm', 7000, '13 thorns per throw, +1 damage, +2 pierce, 40% faster.', 'spike',
        [{ attack: 'main', add: { count: 6, spread: 30, damage: 1, pierce: 2 }, mul: { rate: 0.6 } }], 'spikes_ring', 0x3f5a22),
      up('Elder of the Thornwood', 36000, 'Ancient heartwood: thorns +6 damage, 19 per throw, can pop Lead, bonus vs ceramics and blimps. Ability: Bramble Fury throws 3x faster for 8 seconds.', 'leaf',
        [
          { attack: 'main', add: { damage: 6, count: 6, spread: 30 }, set: { dmgType: 'normal', bonus: { ceramic: 4, blimp: 6 } } },
          { attack: 'wildfire', add: { damage: 4 } },
          { ability: ab('brambleFury', 'Bramble Fury', 'Throws 3x faster for 8 seconds.', 'rateBoost', 3, 2400, 480, 'leaf') },
        ], 'leaf_aura', 0x5fd03a),
    ],
    [
      up('Puddle the Frog', 220, 'A frog companion snaps up nearby balloons with its tongue.', 'paw',
        [{ addAttack: GROVE_FROG }], 'base_platform', 0x5ab84a),
      up('Creeping Vines', 600, 'Grows vines on the track that grab and stall up to 4 balloons.', 'vine',
        [{ addAttack: GROVE_VINES }], 'scarf', 0x3f8a2a),
      up("Jungle's Grasp", 2600, 'Vines grow twice as fast, grab 10 balloons for longer, +2 damage, +4 vs ceramics.', 'vine',
        [{ attack: 'vines', add: { damage: 2, pierce: 6, stun: 20, lifetime: 120 }, mul: { rate: 0.5 }, set: { bonus: { ceramic: 4 } } }], 'backpack', 0x2f6a1f),
      up('Great Toad Puddle', 7000, 'Puddle grows huge: +4 damage, +5 vs blimps, eats 3 balloons per gulp, twice as often. Ability: Thunder Croak stuns all balloons for 2 seconds.', 'paw',
        [
          { attack: 'frog', add: { damage: 4, pierce: 2, range: 30 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 5, ceramic: 2 } } },
          { ability: ab('thunderCroak', 'Thunder Croak', 'Stuns every non-boss balloon for 2 seconds.', 'stunAll', 0, 2700, 120, 'paw') },
        ], 'banner', 0x7ad05a),
      up('Avatar of the Deepwood', 38000, 'The forest itself awakens: vines +20 damage, grab 22 balloons and can hold blimps. Ability: Rootfall plants 80 spikes at the end of the track.', 'vine',
        [
          { attack: 'vines', add: { damage: 20, pierce: 12 }, set: { bonus: { blimp: 30, ceramic: 10 }, affectsBlimps: true } },
          { attack: 'frog', add: { damage: 6 } },
          { ability: ab('rootfall', 'Rootfall', 'Places 80 thorn spikes along the end of the track.', 'spawnSpikes', 80, 2400, 0, 'vine') },
        ], 'wings', 0x9fe07a),
    ],
  ],
  targetModes: ATTACKER_MODES,
  palette: [0x7a5a3a, 0x4f7a3a, 0xa8e05a],
};

export const MAGIC: DefenderDef[] = [arcanist, prismTitan, ronin, alchemist, groveKeeper];
