// Military defenders (owner: data agent A). Pure deterministic data.
import type { AbilityDef, DefenderDef, UpgradeDef, UpgradeEffect } from '../../sim/types';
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
// Sharpshooter — infinite-range hitscan rifle
// ---------------------------------------------------------------------------
const sharpshooter: DefenderDef = {
  id: 'sharpshooter',
  name: 'Sharpshooter',
  category: 'military',
  cost: 350,
  footprint: 'land',
  radius: 12,
  camo: false,
  motion: 'static',
  hotkey: 'z',
  desc: 'Hits any balloon on the map instantly with a long rifle. Slow but strong.',
  flavor: 'Lies very still in the grass for hours. Claims it is focus; everyone else suspects napping.',
  attacks: [{ id: 'shot', kind: 'hitscan', damage: 2, pierce: 1, rate: 95, range: 9999, dmgType: 'sharp', visual: 'bullet' }],
  paths: [
    [
      up('Jacketed Rounds', 350, 'Bullets pop Lead and every other balloon type.', 'shield',
        [{ attack: 'shot', set: { dmgType: 'normal' } }], 'belt_pouches', 0xc9a24a),
      up('Heavy Caliber', 600, '+2 damage per shot.', 'crosshair',
        [{ attack: 'shot', add: { damage: 2 } }], 'weapon_rifle', 0x556b2f),
      up('Hull Piercer', 2500, '+5 damage, +4 vs Ceramics and +6 vs blimps.', 'pierce',
        [{ attack: 'shot', add: { damage: 5 }, set: { bonus: { ceramic: 4, blimp: 6 } } }], 'weapon_scope', 0x3a3f4a),
      up('Blimp Breaker', 5000, '+10 damage, +20 vs blimps. Ability: Precision Shot hits the strongest blimp for 1200.', 'skull',
        [
          { attack: 'shot', add: { damage: 10 }, set: { bonus: { ceramic: 6, blimp: 20 } } },
          { ability: ability('precisionShot', 'Precision Shot', 'Deal 1200 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 1200, 'crosshair') },
        ], 'hat_helmet', 0x556b2f),
      up('Thunderclap Rifle', 32000, '+30 damage, 20% faster, +80 vs blimps and +40 vs fortified.', 'lightning',
        [{ attack: 'shot', add: { damage: 30 }, mul: { rate: 0.8 }, set: { bonus: { ceramic: 15, blimp: 80, fortified: 40 } } }], 'flame_aura', 0xffd34d),
    ],
    [
      up('Quick Bolt', 250, 'Shoots 15% faster.', 'clock',
        [{ attack: 'shot', mul: { rate: 0.85 } }], 'hat_cap', 0x556b2f),
      up('Night Lenses', 300, 'Can see and shoot Camo balloons.', 'eye',
        [{ camo: true }], 'goggles', 0x3ad16a),
      up('Semi-Auto Action', 3000, 'Shoots almost 3x faster.', 'gear',
        [{ attack: 'shot', mul: { rate: 0.35 } }], 'shoulder_pads', 0x556b2f),
      up('Full-Auto Kit', 4200, 'Shoots twice as fast again. Ability: Lock & Load triples fire rate for 8s.', 'bolt',
        [
          { attack: 'shot', mul: { rate: 0.5 } },
          { ability: ability('lockAndLoad', 'Lock & Load', 'Shoot 3x faster for 8 seconds.', 'rateBoost', 2700, 480, 3, 'bolt') },
        ], 'headset', 0x3a3f4a),
      up('Storm Squad Elite', 16000, 'Twice as fast again, +2 damage, pops every type, +2 vs Ceramics.', 'star',
        [{ attack: 'shot', add: { damage: 2 }, mul: { rate: 0.5 }, set: { dmgType: 'normal', bonus: { ceramic: 2 } } }], 'base_gold', 0xffc93a),
    ],
    [
      up('Shrapnel Shot', 250, 'Hits burst into shrapnel that pops 4 nearby balloons.', 'cluster',
        [{ attack: 'shot', set: { splash: { radius: 30, damage: 1, pierce: 4, dmgType: 'sharp' } } }], 'backpack', 0x556b2f),
      up('Bouncing Bullet', 450, 'Shrapnel spreads wider and hits 8 balloons.', 'pierce',
        [{ attack: 'shot', set: { splash: { radius: 40, damage: 1, pierce: 8, dmgType: 'sharp' } } }], 'scarf', 0xc9a24a),
      up('Stun Rounds', 2400, 'Shots stun their target and shrapnel deals 2 damage to 12 balloons of any type.', 'lightning',
        [{ attack: 'shot', set: { stun: 45, splash: { radius: 45, damage: 2, pierce: 12, dmgType: 'normal' } } }], 'antenna', 0x5ab0ff),
      up('Supply Drop', 6500, 'Ability: Supply Drop calls in a crate worth 1200 cash.', 'crate',
        [{ ability: ability('supplyDrop', 'Supply Drop', 'Gain 1200 cash.', 'cashDrop', 3600, 0, 1200, 'crate') }], 'crates', 0x8b5a2b),
      up('Field Marshal', 15000, 'Shoots 40% faster and inspires nearby Military defenders: 15% faster, +1 pierce, Camo detection. Ability: Grand Airdrop gives 2500 cash.', 'flag',
        [
          { attack: 'shot', mul: { rate: 0.6 } },
          { buff: { range: 220, rateMul: 0.85, pierceAdd: 1, camo: true, categories: ['military'] } },
          { ability: ability('grandAirdrop', 'Grand Airdrop', 'Gain 2500 cash.', 'cashDrop', 3600, 0, 2500, 'moneybag') },
        ], 'banner', 0xffd34d),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x7a5230, 0x556b2f, 0xc9a24a],
};

// ---------------------------------------------------------------------------
// Deep Diver — submarine
// ---------------------------------------------------------------------------
const deepDiver: DefenderDef = {
  id: 'deepDiver',
  name: 'Deep Diver',
  category: 'military',
  cost: 325,
  footprint: 'water',
  radius: 16,
  camo: false,
  motion: 'static',
  hotkey: 'x',
  desc: 'A little submarine that fires homing darts from the water.',
  flavor: 'Built the sub from a bathtub and a barrel. It has leaked exactly once, which he does not discuss.',
  attacks: [{
    id: 'darts', kind: 'projectile', damage: 1, pierce: 2, rate: 45, range: 125, dmgType: 'sharp',
    speed: 13, count: 1, spread: 0, lifetime: 20, size: 5, flight: 'homing', visual: 'dart', needsLOS: false,
  }],
  paths: [
    [
      up('Extended Periscope', 150, '+40 range.', 'binoculars',
        [{ rangeAdd: 40 }, { attack: 'darts', add: { lifetime: 4 } }], 'periscope', 0x1f4e79),
      up('Sonar Array', 450, 'Detects Camo balloons.', 'eye',
        [{ camo: true }], 'radar', 0x3ad1c8),
      up('Pressure Wave', 1100, 'Emits a pressure wave every second that pops 30 nearby balloons of any type and pushes them back.', 'wave',
        [{ addAttack: { id: 'wave', kind: 'aura', damage: 1, pierce: 30, rate: 60, range: 100, dmgType: 'normal', knockback: 10, visual: 'orb' } }], 'ring_aura', 0x4ab0ff),
      up('Abyssal Reactor', 3000, 'Pressure waves: +2 damage, twice as often, +30 range.', 'orb',
        [{ attack: 'wave', add: { damage: 2, range: 30 }, mul: { rate: 0.5 } }], 'glow_aura', 0x3ad1ff),
      up('Trench Reactor Core', 30000, 'Waves: +15 damage, +60 pierce, crush blimps. Ability: Meltdown Pulse damages every balloon for 25.', 'sun',
        [
          { attack: 'wave', add: { damage: 15, pierce: 60 }, set: { bonus: { blimp: 20, ceramic: 5 } } },
          { ability: ability('meltdownPulse', 'Meltdown Pulse', 'Deal 25 damage to every balloon on screen (50 to blimps).', 'globalDamage', 3000, 0, 25, 'sun') },
        ], 'orbit_orbs', 0x7fffd4),
    ],
    [
      up('Twin Tubes', 300, 'Fires 25% faster.', 'clock',
        [{ attack: 'darts', mul: { rate: 0.75 } }], 'pipes', 0xe0b021),
      up('Torpedo Bay', 500, 'Adds a torpedo that explodes on impact (splash, 12 balloons).', 'torpedo',
        [{ addAttack: {
          id: 'torpedo', kind: 'projectile', damage: 2, pierce: 1, rate: 120, range: 180, dmgType: 'explosive', speed: 9, count: 1, spread: 0,
          lifetime: 30, size: 7, flight: 'straight', visual: 'torpedo', needsLOS: false,
          splash: { radius: 35, damage: 1, pierce: 12, dmgType: 'explosive' },
        } }], 'turret', 0x1f4e79),
      up('Torpedo Salvo', 1300, 'Fires 3 torpedoes at once, 25% faster.', 'torpedo',
        [{ attack: 'torpedo', add: { count: 2, spread: 30 }, mul: { rate: 0.75 } }], 'crates', 0xe0b021),
      up('Hunter-Killer', 3200, 'Homing torpedoes: +10 damage, +12 vs blimps, bigger blasts. Ability: Depth Strike hits the strongest blimp for 1200.', 'crosshair',
        [
          { attack: 'torpedo', add: { damage: 10 }, set: { flight: 'homing', bonus: { blimp: 12 }, splash: { radius: 50, damage: 3, pierce: 30, dmgType: 'explosive' } } },
          { ability: ability('depthStrike', 'Depth Strike', 'Deal 1200 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 1200, 'torpedo') },
        ], 'antenna', 0x1f4e79),
      up('Fleet Breaker', 32000, '6 torpedoes per salvo, +30 damage, twice as fast, blasts pop anything, +45 vs blimps.', 'missile',
        [{ attack: 'torpedo', add: { count: 3, spread: 20, damage: 30 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 45, ceramic: 10, fortified: 15 }, splash: { radius: 70, damage: 8, pierce: 50, dmgType: 'normal' } } }], 'missile_pods', 0xff5a2a),
    ],
    [
      up('Barbed Darts', 250, 'Darts pierce 2 more balloons.', 'pierce',
        [{ attack: 'darts', add: { pierce: 2 } }], 'visor', 0xe0b021),
      up('Heated Tips', 500, 'Hot darts pop Lead and Black balloons.', 'flame',
        [{ attack: 'darts', set: { dmgType: 'fire' } }], 'extra_engine', 0xff6a20),
      up('Ironclad Hull', 1500, 'Darts +2 damage, +3 pierce, 30% faster.', 'shield',
        [{ attack: 'darts', add: { damage: 2, pierce: 3 }, mul: { rate: 0.7 } }], 'armor_plates', 0x5a5f6a),
      up('Triple Launchers', 4500, 'Fires 3 darts at once, +2 damage, +3 vs Ceramics.', 'darts3',
        [{ attack: 'darts', add: { count: 2, spread: 20, damage: 2 }, set: { bonus: { ceramic: 3 } } }], 'weapon_triple', 0xe0b021),
      up('Abyssal Admiral', 25000, '5 darts per volley, +8 damage, twice as fast, bonus vs blimps. Ability: Undertow stuns every balloon.', 'anchor',
        [
          { attack: 'darts', add: { count: 2, spread: 10, damage: 8 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 10, ceramic: 5 } } },
          { ability: ability('undertow', 'Undertow', 'Stun every non-boss balloon for 3 seconds.', 'stunAll', 3000, 180, 0, 'wave') },
        ], 'base_gold', 0xffc93a),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x6b4426, 0xe0b021, 0x1f4e79],
};

// ---------------------------------------------------------------------------
// Corsair — ship with darts, cannons and a trade path
// ---------------------------------------------------------------------------
const corsair: DefenderDef = {
  id: 'corsair',
  name: 'Corsair',
  category: 'military',
  cost: 400,
  footprint: 'water',
  radius: 20,
  camo: false,
  motion: 'static',
  hotkey: 'c',
  desc: 'A sailing ship that fires darts from both rails. Can become a cannon warship or a rich trading vessel.',
  flavor: 'Captain of a crew of one and a parrot-shaped weathervane. Sings sea shanties completely off-key.',
  attacks: [{
    id: 'darts', kind: 'projectile', damage: 1, pierce: 4, rate: 45, range: 150, dmgType: 'sharp',
    speed: 14, count: 2, spread: 20, lifetime: 20, size: 5, flight: 'straight', visual: 'dart', cashPerPop: 0, needsLOS: false,
  }],
  paths: [
    [
      up('Swivel Guns', 300, 'Darts fire 20% faster.', 'clock',
        [{ attack: 'darts', mul: { rate: 0.8 } }], 'hat_bandana', 0x7a1f2b),
      up('Broadside Cannons', 450, 'Adds a cannon that fires exploding cannonballs.', 'cannon',
        [{ addAttack: {
          id: 'cannon', kind: 'projectile', damage: 1, pierce: 1, rate: 60, range: 150, dmgType: 'explosive', speed: 10, count: 1, spread: 0,
          lifetime: 25, size: 7, flight: 'straight', visual: 'cannonball', needsLOS: false, cashPerPop: 0,
          splash: { radius: 40, damage: 1, pierce: 16, dmgType: 'explosive' },
        } }], 'weapon_cannon', 0x3b3b3b),
      up('Grapeshot Deck', 2500, 'Cannons fire 3 balls at once, 30% faster.', 'cluster',
        [{ attack: 'cannon', add: { count: 2, spread: 40 }, mul: { rate: 0.7 } }], 'turret', 0x3b3b3b),
      up("Harpooner's Deck", 6000, 'Adds a heavy harpoon that deals 30 damage (+70 vs blimps). Ability: Grapple Haul hits the strongest blimp for 1500.', 'anchor',
        [
          { addAttack: {
            id: 'harpoon', kind: 'projectile', damage: 30, pierce: 1, rate: 180, range: 220, dmgType: 'normal', speed: 16, count: 1, spread: 0,
            lifetime: 25, size: 6, flight: 'straight', visual: 'blade', needsLOS: false, cashPerPop: 0, bonus: { blimp: 70 },
          } },
          { ability: ability('grappleHaul', 'Grapple Haul', 'Deal 1500 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 1500, 'anchor') },
        ], 'armor_plates', 0x5a5f6a),
      up('Dreadnought Flagship', 26000, 'Cannons: +6 damage, twice as fast, huge blasts that pop anything. Harpoon: +60 damage, twice as fast.', 'crown',
        [
          { attack: 'cannon', add: { damage: 6 }, mul: { rate: 0.5 }, set: { splash: { radius: 70, damage: 8, pierce: 60, dmgType: 'normal' } } },
          { attack: 'harpoon', add: { damage: 60 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 120, fortified: 40 } } },
        ], 'flame_aura', 0xff6a1a),
    ],
    [
      up('Merchant Pennant', 350, 'Earns 60 cash at the end of each round.', 'flag',
        [{ income: 60 }], 'banner', 0xe6c35a),
      up('Cargo Hold', 500, 'Earns 120 more cash per round.', 'crate',
        [{ income: 120 }], 'crates', 0x8b5a2b),
      up('Plunder Rights', 2900, '+1 cash for every balloon popped and +200 cash per round.', 'moneybag',
        [{ income: 200 }, { add: { cashPerPop: 1 } }], 'hat_tricorn', 0x7a1f2b),
      up('Treasure Galleon', 7500, '+500 cash per round. Ability: Buried Treasure gives 1500 cash.', 'coin',
        [
          { income: 500 },
          { ability: ability('buriedTreasure', 'Buried Treasure', 'Gain 1500 cash.', 'cashDrop', 3600, 0, 1500, 'coin') },
        ], 'sail', 0xf4e7c5),
      up('Golden Armada', 25000, '+1500 cash per round and +1 more cash per pop. Ability: Royal Bounty gives 4000 cash.', 'crown',
        [
          { income: 1500 },
          { add: { cashPerPop: 1 } },
          { ability: ability('royalBounty', 'Royal Bounty', 'Gain 4000 cash.', 'cashDrop', 3600, 0, 4000, 'moneybag') },
        ], 'base_gold', 0xffc93a),
    ],
    [
      up("Crow's Nest", 200, '+25 range.', 'binoculars',
        [{ rangeAdd: 25 }, { attack: 'darts', add: { lifetime: 3 } }], 'antenna', 0x8b5a2b),
      up('Spyglass Lookout', 450, 'Detects Camo balloons.', 'eye',
        [{ camo: true }], 'goggles', 0xe6c35a),
      up('Fire Pots', 1500, 'Flaming darts: +1 damage, pop Lead and set balloons on fire.', 'flame',
        [{ attack: 'darts', add: { damage: 1 }, set: { dmgType: 'fire', visual: 'fireball', dot: { damage: 1, interval: 30, ticks: 120, dmgType: 'fire' } } }], 'weapon_flask', 0xff6a20),
      up('Squall Captain', 4800, 'Nearby Military defenders attack 12% faster and pierce +1. Ability: Full Sail doubles attack speed for 10s.', 'wind',
        [
          { buff: { range: 200, rateMul: 0.88, pierceAdd: 1, categories: ['military'] } },
          { ability: ability('fullSail', 'Full Sail', 'Attack 2x faster for 10 seconds.', 'rateBoost', 2700, 600, 2, 'wind') },
        ], 'cape', 0x7a1f2b),
      up('Storm Admiral', 28000, '6 darts per volley, +5 damage, twice as fast, bonus vs blimps. Ability: Thunder Broadside deals 40 to every balloon.', 'storm',
        [
          { attack: 'darts', add: { count: 4, spread: 30, damage: 5 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 6, ceramic: 4 } } },
          { ability: ability('thunderBroadside', 'Thunder Broadside', 'Deal 40 damage to every balloon on screen (80 to blimps).', 'globalDamage', 3000, 0, 40, 'lightning') },
        ], 'storm_cloud', 0x9fb4c8),
    ],
  ],
  targetModes: STATIC_MODES,
  palette: [0x8f5d30, 0x7a1f2b, 0xe6c35a],
};

// ---------------------------------------------------------------------------
// Skyhawk — plane looping the map
// ---------------------------------------------------------------------------
const skyhawk: DefenderDef = {
  id: 'skyhawk',
  name: 'Skyhawk',
  category: 'military',
  cost: 800,
  footprint: 'land',
  radius: 20,
  camo: false,
  motion: 'orbit',
  hotkey: 'v',
  desc: 'A biplane that loops over the map, spraying 8 darts in every direction.',
  flavor: 'Wears her scarf for drama, not warmth. Has never once landed the plane on the first try.',
  attacks: [{
    id: 'darts', kind: 'radial', damage: 1, pierce: 5, rate: 80, range: 9999, dmgType: 'sharp',
    speed: 14, count: 8, lifetime: 30, size: 5, flight: 'straight', visual: 'dart', needsLOS: false,
  }],
  paths: [
    [
      up('Quick Release', 300, 'Fires darts 15% faster.', 'clock',
        [{ attack: 'darts', mul: { rate: 0.85 } }], 'hat_cap', 0xc94c3a),
      up('Gyro Sights', 650, 'Darts home in on balloons.', 'crosshair',
        [{ attack: 'darts', set: { flight: 'homing' } }], 'visor', 0x5ab0ff),
      up('Cluster Racks', 2000, 'Fires 12 darts per burst, +2 pierce.', 'darts3',
        [{ attack: 'darts', add: { count: 4, pierce: 2 } }], 'turret', 0xc94c3a),
      up('Thunderwing', 6500, 'Bursts twice as fast, +2 damage. Ability: Afterburner triples fire rate for 6s.', 'lightning',
        [
          { attack: 'darts', add: { damage: 2 }, mul: { rate: 0.5 } },
          { ability: ability('afterburner', 'Afterburner', 'Fire 3x faster for 6 seconds.', 'rateBoost', 2700, 360, 3, 'plane') },
        ], 'extra_engine', 0xff8a2a),
      up('Stormcrown Squadron', 45000, '20 darts per burst, +4 damage, twice as fast, pops anything, bonus vs Ceramics and blimps.', 'storm',
        [{ attack: 'darts', add: { count: 8, damage: 4 }, mul: { rate: 0.5 }, set: { dmgType: 'normal', bonus: { ceramic: 4, blimp: 4 } } }], 'orbit_orbs', 0xffd34d),
    ],
    [
      up('Bomb Bay', 300, 'Drops an exploding bomb every 2s.', 'bomb',
        [{ addAttack: {
          id: 'bomb', kind: 'projectile', damage: 1, pierce: 1, rate: 120, range: 9999, dmgType: 'explosive', speed: 9, count: 1, spread: 0,
          lifetime: 60, size: 7, flight: 'homing', visual: 'bomb', needsLOS: false,
          splash: { radius: 45, damage: 1, pierce: 20, dmgType: 'explosive' },
        } }], 'crates', 0x3b3b3b),
      up('Payload Expansion', 550, 'Bombs drop 20% faster and deal 2 splash damage to 28 balloons.', 'barrel',
        [{ attack: 'bomb', mul: { rate: 0.8 }, set: { splash: { radius: 55, damage: 2, pierce: 28, dmgType: 'explosive' } } }], 'backpack', 0x5a5f6a),
      up('Firebomb Racks', 3000, 'Bombs burst into flames that pop Black balloons and burn.', 'flame',
        [{ attack: 'bomb', set: { splash: { radius: 60, damage: 2, pierce: 36, dmgType: 'fire' }, dot: { damage: 2, interval: 30, ticks: 180, dmgType: 'fire' } } }], 'armor_plates', 0xff6a20),
      up('Carpet Bomber', 7500, 'Drops 3 bombs at a time, 40% faster. Ability: Scorched Earth burns every balloon.', 'cluster',
        [
          { attack: 'bomb', add: { count: 2, spread: 60 }, mul: { rate: 0.6 } },
          { ability: ability('scorchedEarth', 'Scorched Earth', 'Burn every balloon for 3 damage per second for 5 seconds.', 'burnAll', 2700, 300, 3, 'flame') },
        ], 'missile_pods', 0x3b3b3b),
      up('Sunstrike Bomber', 50000, 'Bombs: +20 damage, twice as fast, enormous blasts that pop anything. Ability: Sunstrike deals 100 to every balloon.', 'sun',
        [
          { attack: 'bomb', add: { damage: 20 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 30, ceramic: 8 }, splash: { radius: 90, damage: 10, pierce: 60, dmgType: 'normal' } } },
          { ability: ability('sunstrike', 'Sunstrike', 'Deal 100 damage to every balloon on screen (200 to blimps).', 'globalDamage', 3600, 0, 100, 'sun') },
        ], 'flame_aura', 0xffb02a),
    ],
    [
      up('Streamlined Frame', 200, 'Flies faster and fires 10% faster.', 'wind',
        [{ attack: 'darts', mul: { rate: 0.9 } }, { extra: { orbitSpeedMul: 1.3 } }], 'tail_ribbon', 0xf0f0f0),
      up('Seeker Missiles', 600, 'Adds homing missiles (3 damage, +3 vs blimps, small splash).', 'missile',
        [{ addAttack: {
          id: 'missile', kind: 'projectile', damage: 3, pierce: 1, rate: 90, range: 9999, dmgType: 'explosive', speed: 12, count: 1, spread: 0,
          lifetime: 80, size: 6, flight: 'homing', visual: 'missile', needsLOS: false, bonus: { blimp: 3 },
          splash: { radius: 30, damage: 1, pierce: 8, dmgType: 'explosive' },
        } }], 'weapon_launcher', 0xc94c3a),
      up('Spotter Radar', 1800, 'Detects Camo balloons; missiles fire 30% faster.', 'eye',
        [{ camo: true }, { attack: 'missile', mul: { rate: 0.7 } }], 'radar', 0x3ad1c8),
      up('Strike Interceptor', 6000, '2 missiles per volley, +12 damage, +18 vs blimps. Ability: Lock-On Barrage hits the strongest blimp for 2000.', 'crosshair',
        [
          { attack: 'missile', add: { damage: 12, count: 1, spread: 20 }, set: { bonus: { blimp: 18 } } },
          { ability: ability('lockOnBarrage', 'Lock-On Barrage', 'Deal 2000 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 2000, 'missile') },
        ], 'antenna', 0xf0f0f0),
      up('Aurora Interceptor', 42000, '4 missiles per volley, +40 damage, twice as fast, devastating vs blimps.', 'star',
        [{ attack: 'missile', add: { damage: 40, count: 2, spread: 20 }, mul: { rate: 0.5 }, set: { dmgType: 'normal', bonus: { blimp: 60, ceramic: 10, fortified: 20 } } }], 'wings', 0xffd34d),
    ],
  ],
  targetModes: ['circle', 'figure8'],
  palette: [0x9a6638, 0xc94c3a, 0xf0f0f0],
};

// ---------------------------------------------------------------------------
// Rotor Pilot — helicopter
// ---------------------------------------------------------------------------
const rotorPilot: DefenderDef = {
  id: 'rotorPilot',
  name: 'Rotor Pilot',
  category: 'military',
  cost: 1600,
  footprint: 'land',
  radius: 22,
  camo: false,
  motion: 'heli',
  hotkey: 'b',
  desc: 'A helicopter that follows your cursor or patrols the track, firing twin darts.',
  flavor: 'Talks to the rotor blades like old friends. They have never answered back, but she is patient.',
  attacks: [{
    id: 'guns', kind: 'projectile', damage: 1, pierce: 3, rate: 36, range: 140, dmgType: 'sharp',
    speed: 16, count: 2, spread: 10, lifetime: 15, size: 5, flight: 'straight', visual: 'dart', needsLOS: false,
  }],
  paths: [
    [
      up('Quad Darts', 330, 'Fires 4 darts per volley.', 'darts3',
        [{ attack: 'guns', add: { count: 2, spread: 10 } }], 'weapon_triple', 0x4b6b3a),
      up('Tracer Rounds', 600, 'Darts pierce 2 more balloons and fly faster.', 'pierce',
        [{ attack: 'guns', add: { pierce: 2, speed: 4 } }], 'visor', 0xffcc33),
      up('Gunship Rigging', 2500, 'Fires 40% faster with +1 pierce.', 'gear',
        [{ attack: 'guns', add: { pierce: 1 }, mul: { rate: 0.6 } }], 'turret', 0x4b6b3a),
      up('Rocket Pods', 7500, 'Adds homing rocket pairs (4 damage, splash, +6 vs blimps).', 'missile',
        [{ addAttack: {
          id: 'rocket', kind: 'projectile', damage: 4, pierce: 1, rate: 40, range: 200, dmgType: 'explosive', speed: 14, count: 2, spread: 20,
          lifetime: 22, size: 6, flight: 'homing', visual: 'missile', needsLOS: false, bonus: { blimp: 6 },
          splash: { radius: 45, damage: 3, pierce: 25, dmgType: 'explosive' },
        } }], 'missile_pods', 0xd94f2b),
      up('Thunderhead Gunship', 45000, 'Guns: 6 darts, +4 damage, twice as fast, pop anything. Rockets: +12 damage, huge blimp bonus. Ability: Strafing Run deals 40 to every balloon.', 'storm',
        [
          { attack: 'guns', add: { count: 2, damage: 4 }, mul: { rate: 0.5 }, set: { dmgType: 'normal' } },
          { attack: 'rocket', add: { damage: 12 }, set: { bonus: { blimp: 24, ceramic: 6 } } },
          { ability: ability('strafingRun', 'Strafing Run', 'Deal 40 damage to every balloon on screen (80 to blimps).', 'globalDamage', 3000, 0, 40, 'rotor') },
        ], 'storm_cloud', 0x9fb4c8),
    ],
    [
      up('Long-Range Tanks', 300, '+25 range.', 'range',
        [{ rangeAdd: 25 }, { attack: 'guns', add: { lifetime: 2 } }], 'backpack', 0x4b6b3a),
      up('Night Vision Pods', 400, 'Detects Camo balloons.', 'eye',
        [{ camo: true }], 'goggles', 0x3ad16a),
      up('Downdraft', 2000, 'Rotor wash blows 30 nearby balloons back along the track.', 'wind',
        [{ addAttack: { id: 'gust', kind: 'aura', damage: 0, pierce: 30, rate: 50, range: 90, dmgType: 'normal', knockback: 25, visual: 'orb' } }], 'ring_aura', 0xdff4ff),
      up('Cyclone Rotors', 6000, 'Stronger, wider wash that pushes 60 balloons. Ability: Downwash slows every balloon for 6s.', 'rotor',
        [
          { attack: 'gust', add: { pierce: 30, knockback: 25, range: 20 } },
          { ability: ability('downwash', 'Downwash', 'Slow every balloon to half speed for 6 seconds.', 'slowAll', 2400, 360, 0, 'wind') },
        ], 'extra_engine', 0xffcc33),
      up('Skystrike Command', 30000, 'Guns: +3 damage, 40% faster. Nearby Military defenders get 15% faster attacks and +10% range. Ability: Thunder Rotor stuns every balloon.', 'flag',
        [
          { attack: 'guns', add: { damage: 3 }, mul: { rate: 0.6 }, set: { bonus: { ceramic: 3 } } },
          { buff: { range: 240, rateMul: 0.85, rangeMul: 1.1, categories: ['military'] } },
          { ability: ability('thunderRotor', 'Thunder Rotor', 'Stun every non-boss balloon for 3 seconds.', 'stunAll', 3000, 180, 0, 'rotor') },
        ], 'base_gold', 0xffc93a),
    ],
    [
      up('Armored Slugs', 250, 'Darts pop Lead and every other type.', 'shield',
        [{ attack: 'guns', set: { dmgType: 'normal' } }], 'armor_chest', 0x5a5f6a),
      up('Hardened Rounds', 600, '+1 damage per dart.', 'fist',
        [{ attack: 'guns', add: { damage: 1 } }], 'shoulder_pads', 0x4b6b3a),
      up('Heavy Gatling', 3000, 'Fires twice as fast, +2 vs Ceramics.', 'barrel',
        [{ attack: 'guns', mul: { rate: 0.5 }, set: { bonus: { ceramic: 2 } } }], 'weapon_minigun', 0x3a3f4a),
      up('Winch Hook', 8000, 'Every 10s a winch hook rips 120 damage (+200 vs blimps) out of the strongest target. Ability: Snatch hits the strongest blimp for 3000.', 'magnet',
        [
          { addAttack: { id: 'hook', kind: 'hitscan', damage: 120, pierce: 1, rate: 600, range: 160, dmgType: 'normal', visual: 'beam', needsLOS: false, bonus: { blimp: 200 } } },
          { ability: ability('snatch', 'Snatch', 'Deal 3000 damage to the strongest blimp.', 'blimpStrike', 2400, 0, 3000, 'magnet') },
        ], 'armor_plates', 0x8a919c),
      up('Iron Albatross', 40000, 'Guns: +6 damage, 40% faster, +10 vs blimps. Hook: +300 damage and fires 2.5x as often.', 'anchor',
        [
          { attack: 'guns', add: { damage: 6 }, mul: { rate: 0.6 }, set: { bonus: { blimp: 10, ceramic: 4 } } },
          { attack: 'hook', add: { damage: 300 }, mul: { rate: 0.4 } },
        ], 'flame_aura', 0xff6a1a),
    ],
  ],
  targetModes: ['follow', 'patrol', 'lockSpot'],
  palette: [0x7d5230, 0x4b6b3a, 0xffcc33],
};

// ---------------------------------------------------------------------------
// Siege Mortar — fires at a chosen spot
// ---------------------------------------------------------------------------
const siegeMortar: DefenderDef = {
  id: 'siegeMortar',
  name: 'Siege Mortar',
  category: 'military',
  cost: 750,
  footprint: 'land',
  radius: 16,
  camo: false,
  motion: 'spot',
  hotkey: 'n',
  desc: 'Lobs explosive shells at a target spot anywhere on the map.',
  flavor: 'Does long division in his head to aim every shot, then adds a little extra for luck.',
  attacks: [{
    id: 'shell', kind: 'projectile', damage: 1, pierce: 1, rate: 85, range: 9999, dmgType: 'explosive',
    speed: 8, count: 1, spread: 0, lifetime: 60, size: 8, flight: 'lob', visual: 'shell', needsLOS: false,
    splash: { radius: 50, damage: 1, pierce: 40, dmgType: 'explosive' },
  }],
  paths: [
    [
      up('Bigger Shells', 300, 'Wider blasts that hit 40 balloons.', 'bomb',
        [{ attack: 'shell', set: { splash: { radius: 55, damage: 1, pierce: 40, dmgType: 'explosive' } } }], 'hat_helmet', 0x6b6b4f),
      up('Heavy Shells', 500, 'Blasts deal 2 damage to 50 balloons.', 'barrel',
        [{ attack: 'shell', set: { splash: { radius: 60, damage: 2, pierce: 50, dmgType: 'explosive' } } }], 'crates', 0x8b5a2b),
      up('Bunker Buster', 1500, 'Blasts deal 4 damage, +3 direct damage, +4 vs Ceramics.', 'mortar',
        [{ attack: 'shell', add: { damage: 3 }, set: { bonus: { ceramic: 4 }, splash: { radius: 65, damage: 4, pierce: 60, dmgType: 'explosive' } } }], 'weapon_cannon', 0x3b3b3b),
      up('Shatter Shells', 4200, 'Blasts deal 6 damage to any balloon type, +5 direct damage, +10 vs blimps.', 'cluster',
        [{ attack: 'shell', add: { damage: 5 }, set: { bonus: { ceramic: 6, blimp: 10 }, splash: { radius: 75, damage: 6, pierce: 60, dmgType: 'normal' } } }], 'armor_plates', 0x5a5f6a),
      up('Earthbreaker Howitzer', 34000, 'Ground-splitting shells: 20 splash damage, +30 direct, stun, +60 vs blimps. Ability: Seismic Volley stuns every balloon.', 'meteor',
        [
          { attack: 'shell', add: { damage: 30 }, set: { stun: 45, bonus: { blimp: 60, ceramic: 10, fortified: 20 }, splash: { radius: 90, damage: 20, pierce: 60, dmgType: 'normal' } } },
          { ability: ability('seismicVolley', 'Seismic Volley', 'Stun every non-boss balloon for 4 seconds.', 'stunAll', 3000, 240, 0, 'mortar') },
        ], 'base_gold', 0xffc93a),
    ],
    [
      up('Quick Loader', 300, 'Fires 20% faster.', 'clock',
        [{ attack: 'shell', mul: { rate: 0.8 } }], 'gauntlets', 0x6b6b4f),
      up('Recoil Dampers', 500, 'Fires another 20% faster.', 'gear',
        [{ attack: 'shell', mul: { rate: 0.8 } }], 'shoulder_pads', 0xd94f2b),
      up('Rapid Battery', 900, 'Fires 40% faster.', 'mortar',
        [{ attack: 'shell', mul: { rate: 0.6 } }], 'belt_pouches', 0x6b6b4f),
      up('Barrage Doctrine', 4000, 'Fires 3 shells per volley, 30% faster. Ability: Shell Storm triples fire rate for 6s.', 'cluster',
        [
          { attack: 'shell', add: { count: 2, spread: 30 }, mul: { rate: 0.7 } },
          { ability: ability('shellStorm', 'Shell Storm', 'Fire 3x faster for 6 seconds.', 'rateBoost', 2700, 360, 3, 'mortar') },
        ], 'pipes', 0x5a5f6a),
      up('Thunder Battery', 26000, '5 shells per volley, 2.5x as fast, +5 damage, +8 vs blimps.', 'storm',
        [{ attack: 'shell', add: { count: 2, spread: 10, damage: 5 }, mul: { rate: 0.4 }, set: { bonus: { blimp: 8 } } }], 'missile_pods', 0xd94f2b),
    ],
    [
      up('Flare Shells', 200, 'Shells can hit Camo balloons.', 'sun',
        [{ camo: true }], 'antenna', 0xffcc33),
      up('Incendiary Mix', 450, 'Blasts set balloons on fire.', 'flame',
        [{ attack: 'shell', set: { dot: { damage: 1, interval: 30, ticks: 120, dmgType: 'fire' } } }], 'weapon_flask', 0xff6a20),
      up('Shock Shells', 2200, 'Blasts briefly stun balloons and burn hotter.', 'lightning',
        [{ attack: 'shell', set: { stun: 30, dot: { damage: 3, interval: 30, ticks: 180, dmgType: 'fire' } } }], 'goggles', 0x5ab0ff),
      up('Firestorm Barrage', 6000, 'Fires burn for 8 damage every 0.5s. Ability: Wildfire burns every balloon.', 'flame',
        [
          { attack: 'shell', set: { dot: { damage: 8, interval: 30, ticks: 240, dmgType: 'fire' } } },
          { ability: ability('wildfire', 'Wildfire', 'Burn every balloon for 4 damage per second for 5 seconds.', 'burnAll', 2700, 300, 4, 'flame') },
        ], 'armor_chest', 0xd94f2b),
      up('Pyroclasm Battery', 30000, 'Molten shells: burn for 30 damage every 1/3s, +10 direct damage, +20 vs blimps.', 'meteor',
        [{ attack: 'shell', add: { damage: 10 }, set: { bonus: { blimp: 20 }, dot: { damage: 30, interval: 20, ticks: 300, dmgType: 'fire' } } }], 'flame_aura', 0xff5a1a),
    ],
  ],
  targetModes: ['lockSpot'],
  palette: [0x5f3b1f, 0x6b6b4f, 0xd94f2b],
};

// ---------------------------------------------------------------------------
// Rotary Gunner — aims at the cursor
// ---------------------------------------------------------------------------
const rotaryGunner: DefenderDef = {
  id: 'rotaryGunner',
  name: 'Rotary Gunner',
  category: 'military',
  cost: 850,
  footprint: 'land',
  radius: 16,
  camo: false,
  motion: 'cursor',
  hotkey: 'm',
  desc: 'A spinning multi-barrel gun that sprays bullets wherever you point.',
  flavor: 'Loves the sound of spinning barrels more than any song. Wears ear muffs at all times, even to bed.',
  attacks: [{
    id: 'bullets', kind: 'projectile', damage: 1, pierce: 1, rate: 8, range: 9999, dmgType: 'sharp',
    speed: 20, count: 1, spread: 10, lifetime: 25, size: 4, flight: 'straight', visual: 'bullet', knockback: 0,
  }],
  paths: [
    [
      up('Faster Spin', 300, 'Fires 15% faster.', 'gear',
        [{ attack: 'bullets', mul: { rate: 0.85 } }], 'goggles', 0xffa31a),
      up('Hot Barrels', 600, 'Bullets pierce 1 more balloon.', 'pierce',
        [{ attack: 'bullets', add: { pierce: 1 } }], 'gauntlets', 0xff6a20),
      up('Laser Barrels', 2900, 'Fires lasers: +1 damage, +2 pierce, pops Lead, Black and White.', 'laser',
        [{ attack: 'bullets', add: { damage: 1, pierce: 2 }, set: { dmgType: 'energy', visual: 'laser' } }], 'visor', 0xff3a3a),
      up('Plasma Barrels', 9000, 'Fires plasma: +2 damage, +2 pierce.', 'bolt',
        [{ attack: 'bullets', add: { damage: 2, pierce: 2 }, set: { dmgType: 'plasma', visual: 'plasma' } }], 'glow_aura', 0xb04aff),
      up('Sunbreaker Array', 55000, 'Fires searing beams: +10 damage, +20 pierce, bonus vs Ceramics and blimps.', 'sun',
        [{ attack: 'bullets', add: { damage: 10, pierce: 20 }, set: { visual: 'beam', bonus: { ceramic: 5, blimp: 10 } } }], 'flame_aura', 0xffd34d),
    ],
    [
      up('Barrel Shroud', 250, 'Tighter spread for better accuracy.', 'crosshair',
        [{ attack: 'bullets', mul: { spread: 0.5 } }], 'hat_cap', 0x3a3f4a),
      up('Longer Barrels', 400, 'Bullets fly faster and farther.', 'range',
        [{ attack: 'bullets', add: { lifetime: 10, speed: 4 } }], 'weapon_minigun', 0x5a5f6a),
      up('Armor-Piercing', 1200, '+1 damage and bullets pop every balloon type.', 'shield',
        [{ attack: 'bullets', add: { damage: 1 }, set: { dmgType: 'normal' } }], 'armor_chest', 0x8a919c),
      up('Rocket Storm', 6000, 'Adds a homing rocket barrage (4 rockets, splash, +4 vs blimps). Ability: Overclock fires 2.5x faster for 8s.', 'missile',
        [
          { addAttack: {
            id: 'rockets', kind: 'projectile', damage: 3, pierce: 1, rate: 45, range: 9999, dmgType: 'explosive', speed: 14, count: 4, spread: 30,
            lifetime: 40, size: 6, flight: 'homing', visual: 'missile', bonus: { blimp: 4 },
            splash: { radius: 40, damage: 2, pierce: 20, dmgType: 'explosive' },
          } },
          { ability: ability('overclock', 'Overclock', 'Fire 2.5x faster for 8 seconds.', 'rateBoost', 2700, 480, 2.5, 'gear') },
        ], 'missile_pods', 0xd94f2b),
      up('Skyrender Battery', 30000, '10 rockets per barrage, +8 damage, twice as fast, bonus vs blimps.', 'meteor',
        [{ attack: 'rockets', add: { count: 6, spread: 30, damage: 8 }, mul: { rate: 0.5 }, set: { bonus: { blimp: 12, ceramic: 4 } } }], 'orbit_orbs', 0xff8a2a),
    ],
    [
      up('Heavy Slugs', 200, 'Bullets knock balloons back slightly.', 'fist',
        [{ attack: 'bullets', add: { knockback: 3 } }], 'shoulder_pads', 0x3a3f4a),
      up('Bigger Bullets', 500, 'Larger bullets, +1 vs Ceramics.', 'barrel',
        [{ attack: 'bullets', add: { size: 2 }, set: { bonus: { ceramic: 1 } } }], 'belt_pouches', 0xffa31a),
      up('Tracer Sight', 1500, 'Detects Camo balloons; +1 vs Ceramics, +2 vs blimps.', 'eye',
        [{ camo: true }, { attack: 'bullets', set: { bonus: { ceramic: 1, blimp: 2 } } }], 'headset', 0x3ad16a),
      up('Depleted Rounds', 5000, '+2 damage, pops every type, +6 vs blimps.', 'skull',
        [{ attack: 'bullets', add: { damage: 2 }, set: { dmgType: 'normal', bonus: { ceramic: 3, blimp: 6, fortified: 2 } } }], 'armor_plates', 0x5a5f6a),
      up('Ironstorm Titan', 38000, '+6 damage, 40% faster, +14 vs blimps. Ability: Hammerfall Burst hits the strongest blimp for 5000.', 'crown',
        [
          { attack: 'bullets', add: { damage: 6 }, mul: { rate: 0.6 }, set: { bonus: { ceramic: 6, blimp: 14, fortified: 6 } } },
          { ability: ability('hammerfall', 'Hammerfall Burst', 'Deal 5000 damage to the strongest blimp.', 'blimpStrike', 3000, 0, 5000, 'fist') },
        ], 'base_gold', 0xffc93a),
    ],
  ],
  targetModes: ['cursor', 'first', 'strong'],
  palette: [0x8a5a33, 0x3a3f4a, 0xffa31a],
};

export const MILITARY: DefenderDef[] = [sharpshooter, deepDiver, corsair, skyhawk, rotorPilot, siegeMortar, rotaryGunner];
