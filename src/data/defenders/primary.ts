// Primary defenders (owner: data agent A). Pure deterministic data.
import type { AbilityDef, AttackSpec, DefenderDef, UpgradeDef, UpgradeEffect } from '../../sim/types';
import type { AccessoryId, IconId } from '../ids';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function up(name: string, cost: number, desc: string, icon: IconId, effects: UpgradeEffect[], part: AccessoryId, color: number): UpgradeDef {
  return { name, cost, desc, icon, effects, visual: { part, color } };
}

function ability(
  id: string, name: string, desc: string, kind: AbilityDef['kind'],
  cooldown: number, duration: number, value: number, icon: IconId,
): AbilityDef {
  return { id, name, desc, kind, cooldown, duration, value, icon };
}

const STATIC_MODES: DefenderDef['targetModes'] = ['first', 'last', 'close', 'strong'];

// ---------------------------------------------------------------------------
// Pin Flinger — throws sharp darts
// ---------------------------------------------------------------------------
const pinFlingerMain: AttackSpec = {
  id: 'main', kind: 'projectile', damage: 1, pierce: 2, rate: 57, range: 130, dmgType: 'sharp',
  speed: 14, count: 1, spread: 0, lifetime: 20, size: 5, flight: 'straight', visual: 'dart', knockback: 0,
};

const pinFlinger: DefenderDef = {
  id: 'pinFlinger',
  name: 'Pin Flinger',
  category: 'primary',
  cost: 200,
  footprint: 'land',
  radius: 12,
  camo: false,
  motion: 'static',
  hotkey: 'q',
  desc: 'Cheap, reliable otter that flings sharp pins at passing balloons.',
  flavor: 'Has never missed a throw in her life, and will happily tell you about every single one. Keeps a spare pin behind each ear.',
  attacks: [pinFlingerMain],
  paths: [
    [
      up('Whetted Tips', 140, 'Pins pierce 1 more balloon.', 'pierce',
        [{ attack: 'main', add: { pierce: 1 } }], 'weapon_dart', 0xc8ccd4),
      up('Barbed Bundle', 210, 'Pins pierce 2 more balloons.', 'spike',
        [{ attack: 'main', add: { pierce: 2 } }], 'quiver', 0x9b6a3a),
      up('Burr Bowler', 650, 'Hurls a huge spiked burr that rolls through up to 18 balloons.', 'wheel',
        [{ attack: 'main', add: { pierce: 13, size: 4 }, mul: { speed: 0.75, lifetime: 1.6 }, set: { visual: 'spike' } }], 'weapon_big', 0x7a5a3a),
      up('Boulder Heave', 1900, 'Throws a crushing boulder: +2 damage, +15 pierce, pops Lead and deals +2 to Ceramics.', 'fist',
        [{ attack: 'main', add: { damage: 2, pierce: 15 }, set: { dmgType: 'normal', visual: 'rock', bonus: { ceramic: 2 } } }], 'gauntlets', 0x8a8f99),
      up('Avalanche Arm', 16000, 'Each throw is a rolling avalanche: +6 damage, +40 pierce, 20% faster, +8 vs Ceramics and blimps.', 'meteor',
        [{ attack: 'main', add: { damage: 6, pierce: 40, size: 4 }, mul: { rate: 0.8 }, set: { bonus: { ceramic: 8, blimp: 8 } } }], 'flame_aura', 0xff7a2a),
    ],
    [
      up('Quick Wrist', 100, 'Throws 15% faster.', 'clock',
        [{ attack: 'main', mul: { rate: 0.85 } }], 'hat_bandana', 0xd9442b),
      up('Snap Release', 190, 'Throws another 20% faster.', 'wind',
        [{ attack: 'main', mul: { rate: 0.8 } }], 'scarf', 0xe8a33a),
      up('Triple Toss', 450, 'Throws 3 pins at once in a fan.', 'darts3',
        [{ attack: 'main', add: { count: 2, spread: 24 } }], 'weapon_triple', 0xc8ccd4),
      up('Pin Squall', 5500, 'Throws 5 pins per volley, twice as fast. Ability: Squall Burst triples attack speed for 8s.', 'storm',
        [
          { attack: 'main', add: { count: 2, spread: 16 }, mul: { rate: 0.5 } },
          { ability: ability('squallBurst', 'Squall Burst', 'Attack 3x faster for 8 seconds.', 'rateBoost', 2700, 480, 3, 'storm') },
        ], 'gauntlets', 0x4ab0ff),
      up('Thousand-Pin Tempest', 38000, 'An endless storm of pins: 8 per volley, twice as fast, +2 damage, +2 pierce, +3 vs blimps, detects Camo.', 'star',
        [
          { attack: 'main', add: { count: 3, damage: 2, pierce: 2, spread: 10 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 3 } } },
          { camo: true },
        ], 'orbit_orbs', 0x7fd4ff),
    ],
    [
      up('Long Arm', 90, '+30 range.', 'range',
        [{ rangeAdd: 30 }, { attack: 'main', add: { lifetime: 3 } }], 'shoulder_pads', 0x2f7fd8),
      up('Hawkeye Goggles', 130, '+15 range and can see Camo balloons.', 'eye',
        [{ rangeAdd: 15, camo: true }, { attack: 'main', add: { lifetime: 1 } }], 'goggles', 0x3ad1c8),
      up('Crossbow Kit', 600, 'Swaps to a crossbow: +2 damage, +1 pierce, much faster bolts.', 'crosshair',
        [{ attack: 'main', add: { damage: 2, pierce: 1, speed: 8 }, set: { visual: 'bolt' } }], 'weapon_bow', 0x8b5a2b),
      up('Ironhead Bolts', 2400, '+3 damage, bolts pop Lead and deal +3 to Ceramics.', 'pierce',
        [{ attack: 'main', add: { damage: 3 }, set: { dmgType: 'normal', bonus: { ceramic: 3 } } }], 'visor', 0x8a919c),
      up('Heartseeker Legend', 24000, 'Homing bolts: +10 damage, +4 pierce, 40% faster, huge bonus vs blimps. Ability: Marked Volley strikes the strongest blimp for 800.', 'crown',
        [
          { attack: 'main', add: { damage: 10, pierce: 4 }, mul: { rate: 0.6 }, set: { flight: 'homing', bonus: { ceramic: 6, blimp: 10, fortified: 4 } } },
          { ability: ability('markedVolley', 'Marked Volley', 'Deal 800 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 800, 'crosshair') },
        ], 'wings', 0xffd34d),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x8b5a2b, 0x2f7fd8, 0xf2c14e],
};

// ---------------------------------------------------------------------------
// Spike Wheel — radial burst of 8 spikes
// ---------------------------------------------------------------------------
const spikeWheel: DefenderDef = {
  id: 'spikeWheel',
  name: 'Spike Wheel',
  category: 'primary',
  cost: 280,
  footprint: 'land',
  radius: 14,
  camo: false,
  motion: 'static',
  hotkey: 'w',
  desc: 'Spins a cart wheel that sprays 8 spikes in every direction.',
  flavor: 'A tinkerer who bolted spikes to a cart wheel and never looked back. Gets dizzy, but only a little.',
  attacks: [{
    id: 'spikes', kind: 'radial', damage: 1, pierce: 1, rate: 84, range: 100, dmgType: 'sharp',
    speed: 10, count: 8, lifetime: 12, size: 5, flight: 'straight', visual: 'spike', knockback: 0,
  }],
  paths: [
    [
      up('Greased Axle', 150, 'Spins 20% faster.', 'gear',
        [{ attack: 'spikes', mul: { rate: 0.8 } }], 'hat_cap', 0x5a5f6a),
      up('Overdrive Gears', 300, 'Spins another 20% faster.', 'clock',
        [{ attack: 'spikes', mul: { rate: 0.8 } }], 'extra_engine', 0xe8432c),
      up('Whirling Blades', 650, 'Swaps spikes for blades: 12 per burst, +2 pierce.', 'blade',
        [{ attack: 'spikes', add: { count: 4, pierce: 2 }, set: { visual: 'blade' } }], 'spikes_ring', 0xd0d8e0),
      up('Blade Typhoon', 2800, 'Bursts 40% faster with +1 pierce. Ability: Spin Cycle triples burst speed for 6s.', 'storm',
        [
          { attack: 'spikes', add: { pierce: 1 }, mul: { rate: 0.6 } },
          { ability: ability('spinCycle', 'Spin Cycle', 'Burst 3x faster for 6 seconds.', 'rateBoost', 2400, 360, 3, 'wheel') },
        ], 'storm_cloud', 0x9fb4c8),
      up('Grinder Cyclone', 22000, 'A whirlwind of steel: 24 blades per burst, +2 damage, 40% faster, +3 vs Ceramics.', 'wheel',
        [{ attack: 'spikes', add: { count: 12, damage: 2 }, mul: { rate: 0.6 }, set: { bonus: { ceramic: 3 } } }], 'orbit_orbs', 0xc0c8d0),
    ],
    [
      up('Longer Spokes', 110, '+12 range.', 'range',
        [{ rangeAdd: 12 }, { attack: 'spikes', add: { lifetime: 2 } }], 'base_platform', 0x7a5a3a),
      up('Extra Spokes', 230, 'Fires 10 spikes per burst.', 'spike',
        [{ attack: 'spikes', add: { count: 2 } }], 'shoulder_pads', 0x5a5f6a),
      up('Ember Ring', 650, 'Fires flaming spikes: +1 damage and pops Lead and Black.', 'flame',
        [{ attack: 'spikes', add: { damage: 1 }, set: { dmgType: 'fire', visual: 'fireball' } }], 'ring_aura', 0xff8a2a),
      up('Furnace Core', 2900, 'Adds a constant ring of fire that burns 30 nearby balloons for 2 damage twice a second.', 'sun',
        [{ addAttack: { id: 'blaze', kind: 'aura', damage: 2, pierce: 30, rate: 30, range: 95, dmgType: 'fire', visual: 'fireball' } }], 'pipes', 0xff5a1a),
      up('Inferno Hub', 34000, 'Fire ring: +6 damage, +40 pierce, twice as fast, +25 range; spikes +2 damage. Ability: Firestorm burns every balloon.', 'flame',
        [
          { attack: 'blaze', add: { damage: 6, pierce: 40, range: 25 }, mul: { rate: 0.5 } },
          { attack: 'spikes', add: { damage: 2 } },
          { ability: ability('firestorm', 'Firestorm', 'Burn every balloon on screen for 5 damage per second for 5 seconds.', 'burnAll', 3000, 300, 5, 'flame') },
        ], 'flame_aura', 0xff6a1a),
    ],
    [
      up('Sharpened Spokes', 180, 'Spikes pierce 1 more balloon.', 'pierce',
        [{ attack: 'spikes', add: { pierce: 1 } }], 'gauntlets', 0xb0b8c0),
      up('Heavy Spokes', 350, '+1 pierce and spikes knock balloons back a little.', 'fist',
        [{ attack: 'spikes', add: { pierce: 1, knockback: 6 } }], 'armor_chest', 0x5a5f6a),
      up('Saw Rims', 900, 'Fires spinning saws: +1 damage, +2 vs Ceramics.', 'blade',
        [{ attack: 'spikes', add: { damage: 1 }, set: { visual: 'blade', bonus: { ceramic: 2 } } }], 'hat_helmet', 0xc0c8d0),
      up('Shredder Discs', 4200, 'Larger discs that pop everything: +2 damage, bigger hitbox, +3 vs Ceramics, +5 vs blimps.', 'shuriken',
        [{ attack: 'spikes', add: { damage: 2, size: 3 }, set: { dmgType: 'normal', visual: 'shuriken', bonus: { ceramic: 3, blimp: 5 } } }], 'armor_plates', 0x8a919c),
      up('Maelstrom Engine', 26000, 'Discs gain +5 damage, +5 pierce, 30% faster and shred blimps. Ability: Rending Gale hits the strongest blimp for 1500.', 'crown',
        [
          { attack: 'spikes', add: { damage: 5, pierce: 5 }, mul: { rate: 0.7 }, set: { bonus: { ceramic: 6, blimp: 14, fortified: 4 } } },
          { ability: ability('rendingGale', 'Rending Gale', 'Deal 1500 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 1500, 'shuriken') },
        ], 'base_gold', 0xffc93a),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x7a4b25, 0x5a5f6a, 0xe8432c],
};

// ---------------------------------------------------------------------------
// Glaive Ranger — curving, returning blades
// ---------------------------------------------------------------------------
const glaiveRanger: DefenderDef = {
  id: 'glaiveRanger',
  name: 'Glaive Ranger',
  category: 'primary',
  cost: 325,
  footprint: 'land',
  radius: 13,
  camo: false,
  motion: 'static',
  hotkey: 'e',
  desc: 'Throws curved glaives that loop out and return, slicing through lines of balloons.',
  flavor: 'Spent years practising the perfect return catch. Only lost two hats and a sandwich in the process.',
  attacks: [{
    id: 'glaive', kind: 'projectile', damage: 1, pierce: 4, rate: 72, range: 150, dmgType: 'sharp',
    speed: 10, count: 1, spread: 0, lifetime: 50, size: 7, flight: 'boomerang', visual: 'glaive', knockback: 0,
  }],
  paths: [
    [
      up('Keener Edge', 200, 'Glaives pierce 3 more balloons.', 'blade',
        [{ attack: 'glaive', add: { pierce: 3 } }], 'weapon_glaive', 0xd0d8e0),
      up('Twin Glaives', 300, 'Throws 2 glaives at once.', 'glaive',
        [{ attack: 'glaive', add: { count: 1, spread: 20 } }], 'backpack', 0x2e8b57),
      up('Rebound Rings', 1300, 'Glaives fly longer loops: +18 pierce, longer flight.', 'ring',
        [{ attack: 'glaive', add: { pierce: 18, lifetime: 20, speed: 3 } }], 'shoulder_pads', 0xd8dde3),
      up('Halo Blades', 2700, 'Blades orbit the ranger, slicing 40 nearby balloons for 2 damage five times a second.', 'orb',
        [{ addAttack: { id: 'halo', kind: 'aura', damage: 2, pierce: 40, rate: 12, range: 60, dmgType: 'sharp', visual: 'glaive' } }], 'ring_aura', 0xe0f0ff),
      up('Vortex Sovereign', 32000, 'Halo: +6 damage, +40 pierce, +35 range, pops anything. Glaives: +4 damage, bonus vs blimps.', 'storm',
        [
          { attack: 'halo', add: { damage: 6, pierce: 40, range: 35 }, set: { dmgType: 'normal' } },
          { attack: 'glaive', add: { damage: 4 }, set: { bonus: { ceramic: 4, blimp: 6 } } },
        ], 'orbit_orbs', 0x9ae6ff),
    ],
    [
      up('Swift Throw', 175, 'Throws 20% faster.', 'clock',
        [{ attack: 'glaive', mul: { rate: 0.8 } }], 'hat_bandana', 0x2e8b57),
      up('Quickcatch Gloves', 250, 'Catches and rethrows 20% faster.', 'paw',
        [{ attack: 'glaive', mul: { rate: 0.8 } }], 'gauntlets', 0x6b3e1f),
      up('Molten Glaives', 1100, 'Red-hot glaives: +1 damage, pop Lead and set balloons ablaze.', 'flame',
        [{ attack: 'glaive', add: { damage: 1 }, set: { dmgType: 'fire', dot: { damage: 1, interval: 30, ticks: 120, dmgType: 'fire' } } }], 'glow_aura', 0xff6a20),
      up('Dual Throw', 3600, 'Throws an extra glaive, 30% faster. Ability: Frenzy throws 2.5x faster for 8s.', 'glaive',
        [
          { attack: 'glaive', add: { count: 1, spread: 10 }, mul: { rate: 0.7 } },
          { ability: ability('frenzy', 'Frenzy', 'Throw 2.5x faster for 8 seconds.', 'rateBoost', 2400, 480, 2.5, 'glaive') },
        ], 'cape', 0xc0392b),
      up('Sunfire Champion', 40000, 'Blazing glaives: +6 damage, twice as fast, strong burn and bonus vs Ceramics and blimps.', 'sun',
        [{ attack: 'glaive', add: { damage: 6 }, mul: { rate: 0.5 }, set: { bonus: { ceramic: 5, blimp: 6 }, dot: { damage: 5, interval: 20, ticks: 180, dmgType: 'fire' } } }], 'flame_aura', 0xffb02a),
    ],
    [
      up('Long Throw', 150, '+25 range.', 'range',
        [{ rangeAdd: 25 }, { attack: 'glaive', add: { lifetime: 8 } }], 'hat_hood', 0x2e8b57),
      up('Weighted Rims', 300, '+1 damage and glaives knock balloons back.', 'fist',
        [{ attack: 'glaive', add: { damage: 1, knockback: 5 } }], 'armor_chest', 0x6a6f78),
      up('Thunder Disc', 1600, '+2 damage, pops every balloon type, +3 vs Ceramics.', 'lightning',
        [{ attack: 'glaive', add: { damage: 2 }, set: { dmgType: 'normal', bonus: { ceramic: 3 } } }], 'visor', 0x5ab0ff),
      up('Comet Disc', 4500, 'Heavy discs: +4 damage, bigger, more knockback, +5 vs Ceramics, +10 vs blimps.', 'meteor',
        [{ attack: 'glaive', add: { damage: 4, size: 3, knockback: 10 }, set: { bonus: { ceramic: 5, blimp: 10 } } }], 'armor_plates', 0x8a919c),
      up('Skyfall Discus', 28000, 'Legendary disc: +15 damage, +8 pierce, massive blimp damage. Ability: Skyfall hits the strongest blimp for 3000.', 'crown',
        [
          { attack: 'glaive', add: { damage: 15, pierce: 8 }, set: { bonus: { ceramic: 10, blimp: 25, fortified: 10 } } },
          { ability: ability('skyfall', 'Skyfall', 'Deal 3000 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 3000, 'meteor') },
        ], 'wings', 0xffd34d),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x9c6a3c, 0x2e8b57, 0xd8dde3],
};

// ---------------------------------------------------------------------------
// Powder Keg — explosive bombs with splash
// ---------------------------------------------------------------------------
const powderKeg: DefenderDef = {
  id: 'powderKeg',
  name: 'Powder Keg',
  category: 'primary',
  cost: 525,
  footprint: 'land',
  radius: 14,
  camo: false,
  motion: 'static',
  hotkey: 'r',
  desc: 'Lobs fused kegs that explode in a splash. Cannot pop Black balloons.',
  flavor: 'Eyebrows grow back. Probably. He measures fuses by humming and has never once been bored.',
  attacks: [{
    id: 'keg', kind: 'projectile', damage: 1, pierce: 1, rate: 90, range: 140, dmgType: 'explosive',
    speed: 9, count: 1, spread: 0, lifetime: 26, size: 7, flight: 'straight', visual: 'bomb',
    splash: { radius: 40, damage: 1, pierce: 14, dmgType: 'explosive' },
  }],
  paths: [
    [
      up('Wider Fuse', 250, 'Bigger blasts that hit up to 22 balloons.', 'bomb',
        [{ attack: 'keg', set: { splash: { radius: 52, damage: 1, pierce: 22, dmgType: 'explosive' } } }], 'backpack', 0x3b3b3b),
      up('Heavy Charge', 600, 'Even bigger blasts that hit up to 32 balloons.', 'barrel',
        [{ attack: 'keg', set: { splash: { radius: 60, damage: 1, pierce: 32, dmgType: 'explosive' } } }], 'crates', 0x8b5a2b),
      up('Thunder Barrel', 1200, 'Blasts deal 2 damage to 44 balloons and briefly stun them.', 'lightning',
        [{ attack: 'keg', set: { stun: 30, splash: { radius: 72, damage: 2, pierce: 44, dmgType: 'explosive' } } }], 'weapon_cannon', 0x3b3b3b),
      up('Shockwave Siege', 3400, 'Huge shockwaves: 4 splash damage to 60 balloons, longer stun, +3 direct damage, +4 vs Ceramics.', 'wave',
        [{ attack: 'keg', add: { damage: 3 }, set: { stun: 60, bonus: { ceramic: 4 }, splash: { radius: 82, damage: 4, pierce: 60, dmgType: 'explosive' } } }], 'armor_plates', 0x5a5f6a),
      up('Cataclysm Keg', 30000, 'Earth-shattering blasts that pop anything: 14 splash damage, +20 direct, huge blimp bonus. Ability: Earthshaker stuns all balloons.', 'meteor',
        [
          { attack: 'keg', add: { damage: 20 }, set: { stun: 90, bonus: { ceramic: 10, blimp: 30 }, splash: { radius: 90, damage: 14, pierce: 60, dmgType: 'normal' } } },
          { ability: ability('earthshaker', 'Earthshaker', 'Stun every non-boss balloon for 3 seconds.', 'stunAll', 3000, 180, 0, 'wave') },
        ], 'flame_aura', 0xff6a1a),
    ],
    [
      up('Quick Fuse', 250, 'Throws 20% faster.', 'clock',
        [{ attack: 'keg', mul: { rate: 0.8 } }], 'hat_cap', 0xff8a1f),
      up('Long Barrel', 300, '+25 range and faster kegs.', 'range',
        [{ rangeAdd: 25 }, { attack: 'keg', add: { speed: 3 } }], 'weapon_big', 0x3b3b3b),
      up('Scatter Kegs', 900, 'Throws 3 kegs at once in a spread.', 'cluster',
        [{ attack: 'keg', add: { count: 2, spread: 40 } }], 'belt_pouches', 0x8b5a2b),
      up('Carpet Kegs', 3000, 'Throws 5 kegs per volley, 30% faster.', 'bomb',
        [{ attack: 'keg', add: { count: 2, spread: 20 }, mul: { rate: 0.7 } }], 'turret', 0x5a5f6a),
      up('Barrage Baron', 40000, 'Endless barrage: 8 kegs per volley, twice as fast, +6 damage, +6 vs blimps. Ability: Bombardment triples throw speed for 6s.', 'crown',
        [
          { attack: 'keg', add: { count: 3, spread: 20, damage: 6 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 6 } } },
          { ability: ability('bombardment', 'Bombardment', 'Throw 3x faster for 6 seconds.', 'rateBoost', 2700, 360, 3, 'bomb') },
        ], 'base_gold', 0xffc93a),
    ],
    [
      up('Tail Fins', 200, 'Faster kegs and +10 range.', 'missile',
        [{ rangeAdd: 10 }, { attack: 'keg', add: { speed: 5 } }], 'goggles', 0xff8a1f),
      up('Shrapnel Casing', 400, 'Direct hits pop Black balloons and pierce 2 more.', 'pierce',
        [{ attack: 'keg', add: { pierce: 2 }, set: { dmgType: 'normal' } }], 'armor_chest', 0x6a6f78),
      up('Hull Breaker', 1400, 'Fires homing rockets: +4 damage, +8 vs blimps.', 'missile',
        [{ attack: 'keg', add: { damage: 4 }, set: { visual: 'missile', flight: 'homing', bonus: { blimp: 8 } } }], 'weapon_launcher', 0xd94f2b),
      up('Blimp Buster', 4500, '+10 damage, +25 vs blimps, +5 vs Ceramics. Ability: Breach Charge hits the strongest blimp for 1000.', 'skull',
        [
          { attack: 'keg', add: { damage: 10 }, set: { bonus: { blimp: 25, ceramic: 5 } } },
          { ability: ability('breachCharge', 'Breach Charge', 'Deal 1000 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 1000, 'skull') },
        ], 'shoulder_pads', 0xd94f2b),
      up('Skysunder Rocket', 35000, 'Colossal rockets: +40 damage, 40% faster, +60 vs blimps. Ability: Skysunder hits the strongest blimp for 6000.', 'star',
        [
          { attack: 'keg', add: { damage: 40 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 60, ceramic: 10, fortified: 30 } } },
          { ability: ability('skysunder', 'Skysunder', 'Deal 6000 damage to the strongest blimp.', 'blimpStrike', 3000, 0, 6000, 'missile') },
        ], 'missile_pods', 0xff3a2a),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x6e4423, 0x3b3b3b, 0xff8a1f],
};

// ---------------------------------------------------------------------------
// Frost Totem — freezing aura
// ---------------------------------------------------------------------------
const frostTotem: DefenderDef = {
  id: 'frostTotem',
  name: 'Frost Totem',
  category: 'primary',
  cost: 500,
  footprint: 'land',
  radius: 13,
  camo: false,
  motion: 'static',
  hotkey: 't',
  desc: 'Pulses icy air that freezes nearby balloons in place. Cannot hurt White balloons.',
  flavor: 'Prefers her fish chilled and her friends nearby. Hums lullabies that frost the windows.',
  attacks: [{
    id: 'chill', kind: 'aura', damage: 1, pierce: 30, rate: 140, range: 80, dmgType: 'cold', freeze: 60, visual: 'ice',
  }],
  paths: [
    [
      up('Lasting Ice', 175, 'Balloons stay frozen 50% longer.', 'snowflake',
        [{ attack: 'chill', add: { freeze: 30 } }], 'hat_beanie', 0x7fc8ef),
      up('Permafrost', 225, 'Balloons stay slowed for 2s after thawing.', 'drop',
        [{ attack: 'chill', set: { slow: { factor: 0.6, ticks: 120 } } }], 'scarf', 0xbfe8ff),
      up('Glacier Grip', 1300, '+1 damage, +2 vs blimps, and the chill slows blimps too.', 'shield',
        [{ attack: 'chill', add: { damage: 1 }, set: { slow: { factor: 0.5, ticks: 120, affectsBlimps: true }, bonus: { blimp: 2 } } }], 'armor_chest', 0x7fc8ef),
      up('Brittle Rime', 3000, 'Pulses 30% faster, +2 damage, +3 vs Ceramics, +6 vs blimps.', 'skull',
        [{ attack: 'chill', add: { damage: 2 }, mul: { rate: 0.7 }, set: { bonus: { ceramic: 3, blimp: 6 } } }], 'horns', 0xdff4ff),
      up('Absolute Zero', 28000, 'Freezes up to 90 balloons for much longer, +4 damage, twice as fast. Ability: Whiteout freezes every balloon.', 'star',
        [
          { attack: 'chill', add: { freeze: 60, damage: 4, pierce: 60 }, mul: { rate: 0.5 } },
          { ability: ability('whiteout', 'Whiteout', 'Freeze every non-White, non-blimp balloon for 5 seconds.', 'freezeAll', 3000, 300, 0, 'snowflake') },
        ], 'frost_aura', 0xbfefff),
    ],
    [
      up('Wider Chill', 200, '+20 range.', 'range',
        [{ rangeAdd: 20 }], 'base_platform', 0xbfe8ff),
      up('Deep Chill', 300, 'Pulses 20% faster.', 'clock',
        [{ attack: 'chill', mul: { rate: 0.8 } }], 'hat_hood', 0x4a90c8),
      up('Ice Shard Volley', 900, 'Also throws freezing ice shards at balloons in range.', 'snowflake',
        [{ addAttack: { id: 'shard', kind: 'projectile', damage: 1, pierce: 3, rate: 30, range: 150, dmgType: 'cold', speed: 12, count: 1, spread: 0, lifetime: 22, size: 5, flight: 'straight', visual: 'ice', freeze: 20 } }], 'weapon_staff', 0x9fe0ff),
      up('Arctic Gale', 2600, 'Detects Camo, +25 range, slowing chill and shards pierce 3 more.', 'wind',
        [
          { camo: true, rangeAdd: 25 },
          { attack: 'chill', set: { slow: { factor: 0.5, ticks: 90 } } },
          { attack: 'shard', add: { pierce: 3 } },
        ], 'cape', 0x4a90c8),
      up('Polar Tempest', 24000, 'Shards: 5 per throw, +4 damage, twice as fast, shatter anything. Ability: Blizzard slows all balloons for 10s.', 'storm',
        [
          { attack: 'shard', add: { damage: 4, count: 4, spread: 60 }, mul: { rate: 0.5 }, set: { dmgType: 'normal' } },
          { ability: ability('blizzard', 'Blizzard', 'Slow every balloon to half speed for 10 seconds.', 'slowAll', 2700, 600, 0, 'storm') },
        ], 'storm_cloud', 0xdff4ff),
    ],
    [
      up('Frosted Spines', 120, 'Each pulse hits 10 more balloons.', 'spike',
        [{ attack: 'chill', add: { pierce: 10 } }], 'shoulder_pads', 0x7fc8ef),
      up('Frostbite', 350, 'Frozen balloons take 1 damage per second for 3s (hurts White too).', 'drop',
        [{ attack: 'chill', set: { dot: { damage: 1, interval: 60, ticks: 180, dmgType: 'normal' } } }], 'gauntlets', 0x4a90c8),
      up('Crystal Shatter', 1800, '+1 damage and the chill now shatters every balloon type.', 'pierce',
        [{ attack: 'chill', add: { damage: 1 }, set: { dmgType: 'normal' } }], 'gem', 0x9fe0ff),
      up('Cryo Cannon', 4000, 'Adds a cannon that fires freezing ice bombs (4 damage, splash).', 'cannon',
        [{ addAttack: {
          id: 'cryo', kind: 'projectile', damage: 4, pierce: 20, rate: 45, range: 170, dmgType: 'cold', speed: 12, count: 1, spread: 0,
          lifetime: 25, size: 8, flight: 'straight', visual: 'ice', freeze: 45,
          splash: { radius: 50, damage: 2, pierce: 20, dmgType: 'cold' },
        } }], 'weapon_cannon', 0x7fc8ef),
      up('Frostheart Titan', 30000, 'Cryo cannon: +20 damage, 40% faster, huge splash that hits anything, +25 vs blimps. Ability: Glacial Lock stuns all balloons.', 'crown',
        [
          { attack: 'cryo', add: { damage: 20, freeze: 45 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 25, ceramic: 5 }, splash: { radius: 70, damage: 8, pierce: 40, dmgType: 'normal' } } },
          { ability: ability('glacialLock', 'Glacial Lock', 'Stun every non-boss balloon for 4 seconds.', 'stunAll', 2700, 240, 0, 'snowflake') },
        ], 'wings', 0xbfe8ff),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0xa0703f, 0x7fc8ef, 0xffffff],
};

// ---------------------------------------------------------------------------
// Goo Sprayer — slowing, corroding goo
// ---------------------------------------------------------------------------
const gooSprayer: DefenderDef = {
  id: 'gooSprayer',
  name: 'Goo Sprayer',
  category: 'primary',
  cost: 270,
  footprint: 'land',
  radius: 12,
  camo: false,
  motion: 'static',
  hotkey: 'y',
  desc: 'Squirts sticky goo that slows balloons and slowly eats through them.',
  flavor: 'Cooks up new goo recipes in a bathtub. Nobody asks what is in the green batch.',
  attacks: [{
    id: 'goo', kind: 'projectile', damage: 0, pierce: 1, rate: 66, range: 140, dmgType: 'normal',
    speed: 11, count: 1, spread: 0, lifetime: 24, size: 6, flight: 'straight', visual: 'goo',
    slow: { factor: 0.5, ticks: 240 },
    dot: { damage: 1, interval: 90, ticks: 180, dmgType: 'normal' },
  }],
  paths: [
    [
      up('Acid Mix', 220, 'Goo corrodes faster and longer: 1 damage per second for 4s.', 'acid',
        [{ attack: 'goo', set: { dot: { damage: 1, interval: 60, ticks: 240, dmgType: 'normal' } } }], 'weapon_flask', 0xb6ff3a),
      up('Caustic Brew', 330, 'Goo deals 2 damage every 0.75s.', 'flask',
        [{ attack: 'goo', set: { dot: { damage: 2, interval: 45, ticks: 240, dmgType: 'normal' } } }], 'goggles', 0x6b8e23),
      up('Melting Goo', 2200, 'Goo deals 3 damage every 0.5s for 5s and hits 1 more balloon.', 'drop',
        [{ attack: 'goo', add: { pierce: 1 }, set: { dot: { damage: 3, interval: 30, ticks: 300, dmgType: 'normal' } } }], 'belt_pouches', 0x9cff3a),
      up('Dissolver', 5200, 'Goo deals 10 damage every 0.5s, +2 impact damage, and slows blimps.', 'skull',
        [{ attack: 'goo', add: { damage: 2 }, set: { bonus: { blimp: 4 }, slow: { factor: 0.4, ticks: 300, affectsBlimps: true }, dot: { damage: 10, interval: 30, ticks: 300, dmgType: 'normal' } } }], 'armor_chest', 0x6b8e23),
      up('Universal Solvent', 30000, 'Goo melts anything: 50 damage every 1/3s, +10 impact damage, +2 pierce. Ability: Acid Rain burns every balloon.', 'potion',
        [
          { attack: 'goo', add: { damage: 10, pierce: 2 }, set: { bonus: { blimp: 20, ceramic: 5 }, dot: { damage: 50, interval: 20, ticks: 360, dmgType: 'normal' } } },
          { ability: ability('acidRain', 'Acid Rain', 'Burn every balloon on screen for 10 damage per second for 5 seconds.', 'burnAll', 3000, 300, 10, 'acid') },
        ], 'glow_aura', 0x7dff4a),
    ],
    [
      up('Bigger Globs', 120, 'Globs hit 1 more balloon and are bigger.', 'drop',
        [{ attack: 'goo', add: { pierce: 1, size: 2 } }], 'hat_cap', 0x6b8e23),
      up('Splatter Shot', 270, 'Globs splatter onto 2 more balloons.', 'wave',
        [{ attack: 'goo', add: { pierce: 2 } }], 'scarf', 0xb6ff3a),
      up('Twin Nozzles', 2000, 'Sprays 2 globs at once, twice as fast.', 'gear',
        [{ attack: 'goo', add: { count: 1, spread: 15 }, mul: { rate: 0.5 } }], 'pipes', 0x5a5f6a),
      up('Goo Flood', 3500, 'Globs hit 8 more balloons. Ability: Gluetide slows every balloon for 10s.', 'wave',
        [
          { attack: 'goo', add: { pierce: 8 } },
          { ability: ability('gluetide', 'Gluetide', 'Slow every balloon to half speed for 10 seconds.', 'slowAll', 2700, 600, 0, 'drop') },
        ], 'backpack', 0x6b8e23),
      up('Primordial Deluge', 18000, 'Sprays 4 globs per shot, 40% faster, +20 pierce, much stronger slow.', 'storm',
        [{ attack: 'goo', add: { count: 2, spread: 25, pierce: 20 }, mul: { rate: 0.6 }, set: { slow: { factor: 0.35, ticks: 300 } } }], 'storm_cloud', 0x9cff3a),
    ],
    [
      up('Sticky Reach', 100, '+25 range.', 'range',
        [{ rangeAdd: 25 }, { attack: 'goo', add: { lifetime: 3 } }], 'visor', 0xb6ff3a),
      up('Super Bond', 300, 'Stronger, longer slow (60% slower for 5s).', 'magnet',
        [{ attack: 'goo', set: { slow: { factor: 0.4, ticks: 300 } } }], 'gauntlets', 0x6b8e23),
      up('Blimp Glue', 2500, 'Goo now slows blimps, +1 impact damage, +3 vs blimps.', 'shield',
        [{ attack: 'goo', add: { damage: 1 }, set: { affectsBlimps: true, slow: { factor: 0.6, ticks: 240, affectsBlimps: true }, bonus: { blimp: 3 } } }], 'weapon_launcher', 0x9cff3a),
      up('Hull Melt', 5500, '+8 impact damage and +14 vs blimps.', 'acid',
        [{ attack: 'goo', add: { damage: 8 }, set: { bonus: { blimp: 14 } } }], 'armor_plates', 0x6b8e23),
      up('Gravity Glue', 26000, 'Blimps crawl at 20% speed, +20 impact damage, +40 vs blimps. Ability: Grounding Glob hits the strongest blimp for 2500.', 'magnet',
        [
          { attack: 'goo', add: { damage: 20 }, set: { slow: { factor: 0.2, ticks: 300, affectsBlimps: true }, bonus: { blimp: 40, fortified: 10 } } },
          { ability: ability('groundingGlob', 'Grounding Glob', 'Deal 2500 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 2500, 'drop') },
        ], 'orbit_orbs', 0xa0ff60),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x8b5e34, 0x6b8e23, 0xb6ff3a],
};

export const PRIMARY: DefenderDef[] = [pinFlinger, spikeWheel, glaiveRanger, powderKeg, frostTotem, gooSprayer];
