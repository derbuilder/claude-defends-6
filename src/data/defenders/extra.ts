// Additional defenders added after Milestone 1 (owner: defenders agent). Registered in ./index.ts.
//
// Both defenders here are WATER-only (footprint 'water').
//  - Pearl Diver (support): income tower like the Fruit Orchard (same engine mechanics: `income` per round dropped as
//    crates, extra.crates / extra.autoCollect / extra.bank + bankCap + bankInterestPct, cashDrop abilities). Path 3 is a
//    utility path: a weak shell sling with cashPerPop and a buff aura for nearby defenders.
//  - Tide Caller (magic): radial wave attack with knockback; paths add a big aimed wave (knockback), a whirlpool aura
//    (slow + stun + damage) and storm lightning (hitscan energy splash).
// Upgrade visuals use some extra accessory parts appended to src/render/models/accessories.ts (see EXTRA_PARTS).
import type { AbilityDef, AttackSpec, DefenderDef, UpgradeDef, UpgradeEffect } from '../../sim/types';
import type { AccessoryId, IconId } from '../ids';

/** Accessory parts added for these defenders (implemented in src/render/models/accessories.ts, not yet in ACCESSORY_IDS). */
export const EXTRA_PARTS = [
  'snorkel', 'pearl_strand', 'clam_bed', 'pearl_chest', 'coral_crown', 'coral_ring', 'shell_sling', 'buoy_lamp',
  'kelp_cloak', 'conch', 'trident', 'whirl_aura', 'wave_crest', 'gull',
] as const;
type PartId = AccessoryId | (typeof EXTRA_PARTS)[number];

const up = (
  name: string, cost: number, desc: string, icon: IconId,
  effects: UpgradeEffect[], part: PartId, color: number,
): UpgradeDef => ({ name, cost, desc, icon, effects, visual: { part, color } });

const ab = (
  id: string, name: string, desc: string, kind: AbilityDef['kind'],
  value: number, cooldown: number, duration: number, icon: IconId,
): AbilityDef => ({ id, name, desc, kind, value, cooldown, duration, icon });

const ATTACKER_MODES: DefenderDef['targetModes'] = ['first', 'last', 'close', 'strong'];
const PEARL = 0xf4eefa;

// ---------------------------------------------------------------------------
// Pearl Diver — a cheerful otter on a log raft who dives for pearls and sells them.
// ---------------------------------------------------------------------------
const PEARL_SLING: AttackSpec = {
  id: 'sling', kind: 'projectile', damage: 1, pierce: 2, rate: 55, range: 130, dmgType: 'sharp',
  speed: 11, lifetime: 16, count: 1, size: 6, flight: 'straight', visual: 'rock', cashPerPop: 1, needsLOS: false,
};

const pearlDiver: DefenderDef = {
  id: 'pearlDiver',
  name: 'Pearl Diver',
  category: 'support',
  cost: 950,
  footprint: 'water',
  radius: 16,
  camo: false,
  motion: 'static',
  hotkey: 'l',
  desc: 'Must be placed on water. Dives for 65 cash worth of pearls every round, left floating as clams you click to collect. Does not attack.',
  flavor: 'Can hold her breath for four minutes and her grudges for considerably longer. Names every oyster she meets, then sells them anyway.',
  attacks: [{
    id: 'main', kind: 'income', damage: 0, pierce: 0, rate: 60, range: 0, dmgType: 'normal', visual: 'crate',
  }],
  income: 65,
  paths: [
    // Path 1 — Deep Dives: bigger hauls, huge late payouts.
    [
      up('Long Breath', 300, 'Stays down longer: +25 cash per round.', 'drop',
        [{ income: 25 }], 'snorkel', 0x3fb8e0),
      up('Weighted Belt', 600, 'Sinks straight to the good beds: +35 cash per round.', 'anchor',
        [{ income: 35 }], 'belt_pouches', 0x5a6a7a),
      up('Oyster Beds', 2800, 'Farms her own oyster beds: +230 cash per round, brought up in 3 big clams.', 'star',
        [{ income: 230 }, { extra: { crates: 3 } }], 'clam_bed', 0xf0d8e0),
      up('Black Pearl Trench', 7000, '+650 cash per round. Ability: Pearl Auction gives 1300 cash.', 'coin',
        [
          { income: 650 },
          { ability: ab('pearlAuction', 'Pearl Auction', 'Instantly gain 1300 cash.', 'cashDrop', 1300, 2400, 0, 'coin') },
        ], 'pearl_strand', 0x2a2438),
      up('Moonpearl Matriarch', 19000, '+1800 cash per round. Ability: Moonpearl Hoard gives 4000 cash.', 'crown',
        [
          { income: 1800 },
          { ability: ab('moonpearlHoard', 'Moonpearl Hoard', 'Instantly gain 4000 cash.', 'cashDrop', 4000, 2400, 0, 'crown') },
        ], 'coral_crown', 0xff8aa8),
    ],
    // Path 2 — Clam Vault: pearls are stored and grow in value until withdrawn.
    [
      up('Tide Pool Stash', 300, 'A hidden stash of spare pearls: +25 cash per round.', 'crate',
        [{ income: 25 }], 'crates', 0x9a7a4a),
      up('Pearl Runner', 650, '+35 cash per round, and a runner sells the pearls for you: clams are collected automatically.', 'paw',
        [{ income: 35 }, { extra: { autoCollect: 1 } }], 'banner', 0x3fb8e0),
      up('Clamshell Vault', 2600, '+150 cash per round. Income is stored in a giant clamshell that grows 12% per round (up to 6000); click Withdraw to cash out.', 'moneybag',
        [{ income: 150 }, { extra: { bank: 1, bankCap: 6000, bankInterestPct: 12 } }], 'pearl_chest', 0xf2c230),
      up('Reef Reserve', 6500, '+450 cash per round, vault holds 13000 and grows 18% per round. Ability: Pearl Promissory gives 1800 cash.', 'coin',
        [
          { income: 450 },
          { extra: { bankCap: 7000, bankInterestPct: 6 } },
          { ability: ab('pearlPromissory', 'Pearl Promissory', 'Instantly gain 1800 cash.', 'cashDrop', 1800, 2400, 0, 'coin') },
        ], 'armor_plates', 0x8aa0b0),
      up('Sunken Treasury', 21000, '+1650 cash per round, vault holds 40000 and grows 24% per round. Ability: Treasure Tide gives 5500 cash.', 'moneybag',
        [
          { income: 1650 },
          { extra: { bankCap: 27000, bankInterestPct: 6 } },
          { ability: ab('treasureTide', 'Treasure Tide', 'Instantly gain 5500 cash.', 'cashDrop', 5500, 3000, 0, 'moneybag') },
        ], 'base_gold', 0xf2c230),
    ],
    // Path 3 — Reef Warden: a little self-defence and support for nearby defenders.
    [
      up('Shell Sling', 250, 'Slings sharp shell shards at balloons (1 damage). Every pop by the sling earns +1 cash.', 'crosshair',
        [{ addAttack: PEARL_SLING }], 'shell_sling', 0xc08a5a),
      up('Lantern Buoy', 550, '+15 cash per round. Defenders within 150 gain +10% range.', 'range',
        [{ income: 15 }, { buff: { range: 150, rangeMul: 1.1 } }], 'buoy_lamp', 0xe23b2e),
      up('Coral Garrison', 2600, '+60 cash per round. Nearby defenders gain +1 pierce and attack 10% faster. Sling shoots heavy pearls (+1 damage, pops Lead).', 'shield',
        [
          { income: 60 },
          { buff: { range: 160, rangeMul: 1.1, pierceAdd: 1, rateMul: 0.9 } },
          { attack: 'sling', add: { damage: 1 }, set: { dmgType: 'normal' } },
        ], 'coral_ring', 0xff7a6a),
      up('Reef Guardian', 6500, '+100 cash per round. Nearby defenders gain +2 pierce, attack 15% faster and see Camo. Sling fires 3 pearls, +2 cash per pop. Ability: Glittering Lure stuns all balloons for 2 seconds.', 'eye',
        [
          { income: 100 },
          { buff: { range: 170, rangeMul: 1.1, pierceAdd: 2, rateMul: 0.85, camo: true } },
          { attack: 'sling', add: { count: 2, spread: 24, damage: 1, cashPerPop: 1 } },
          { camo: true },
          { ability: ab('glitteringLure', 'Glittering Lure', 'Balloons stop to admire the pearls: stuns every non-boss balloon for 2 seconds.', 'stunAll', 0, 2700, 120, 'eye') },
        ], 'kelp_cloak', 0x3a8a5a),
      up('Pearl of the Deep', 18000, '+200 cash per round. Nearby defenders gain +3 pierce, +1 damage, +15% range and attack 20% faster. Sling +4 damage. Ability: Deep Lure stuns all balloons for 3.5 seconds.', 'sun',
        [
          { income: 200 },
          { buff: { range: 190, rangeMul: 1.15, pierceAdd: 3, damageAdd: 1, rateMul: 0.8, camo: true } },
          { attack: 'sling', add: { damage: 4, pierce: 2 } },
          { ability: ab('deepLure', 'Deep Lure', 'Stuns every non-boss balloon for 3.5 seconds.', 'stunAll', 0, 2700, 210, 'sun') },
        ], 'orbit_orbs', PEARL),
    ],
  ],
  targetModes: ATTACKER_MODES,
  palette: [0x9a6a42, 0x2f8fb8, 0xffb0c8],
};

// ---------------------------------------------------------------------------
// Tide Caller — an old otter shaman on a sea stack who commands the waves.
// ---------------------------------------------------------------------------
const TIDE_ROGUE: AttackSpec = {
  id: 'rogue', kind: 'projectile', damage: 3, pierce: 25, rate: 100, range: 160, dmgType: 'normal',
  speed: 9, lifetime: 22, count: 1, size: 24, flight: 'straight', visual: 'plasma', knockback: 50, needsLOS: false,
};
const TIDE_POOL: AttackSpec = {
  id: 'pool', kind: 'aura', damage: 1, pierce: 15, rate: 60, range: 85, dmgType: 'normal',
  slow: { factor: 0.6, ticks: 60 }, visual: 'orb',
};
const TIDE_BOLT: AttackSpec = {
  id: 'bolt', kind: 'hitscan', damage: 3, pierce: 1, rate: 55, range: 175, dmgType: 'energy',
  splash: { radius: 45, damage: 2, pierce: 10, dmgType: 'energy' }, visual: 'beam', needsLOS: false,
};

const tideCaller: DefenderDef = {
  id: 'tideCaller',
  name: 'Tide Caller',
  category: 'magic',
  cost: 550,
  footprint: 'water',
  radius: 15,
  camo: false,
  motion: 'static',
  hotkey: 'o',
  desc: 'Must be placed on water. Sends rings of stinging spray in every direction that push balloons back a little. Can raise huge waves, spin whirlpools or call down storms.',
  flavor: 'Has been arguing with the sea for sixty years and is fairly sure she is winning. Keeps a pocket full of salt for emergencies.',
  attacks: [{
    id: 'wave', kind: 'radial', damage: 1, pierce: 2, rate: 70, range: 115, dmgType: 'sharp',
    speed: 7, lifetime: 17, count: 10, size: 16, flight: 'straight', visual: 'plasma', knockback: 6,
  }],
  paths: [
    // Path 1 — Rogue Waves: heavy knockback waves.
    [
      up('Heavy Swell', 200, 'Spray rings send 2 more jets, pierce 2 more balloons and push them back further.', 'wave',
        [{ attack: 'wave', add: { count: 2, pierce: 2, knockback: 6 } }], 'wave_crest', 0x5fd0f0),
      up('Breakers', 450, 'Crashing water: +1 damage, rings sent 15% faster, and the spray can pop Lead balloons.', 'drop',
        [{ attack: 'wave', add: { damage: 1 }, mul: { rate: 0.85 }, set: { dmgType: 'normal' } }], 'kelp_cloak', 0x2f7a5a),
      up('Rogue Wave', 1800, 'Raises a towering wave that rolls through up to 25 balloons (3 damage) and shoves them far back.', 'wave',
        [{ addAttack: TIDE_ROGUE }], 'conch', 0xf0d8c0),
      up('Crashing Combers', 5500, 'Rogue waves: +4 damage, +25 pierce, more knockback, 40% more often, +4 vs Ceramics. Ability: Undertow slows all balloons for 5 seconds.', 'storm',
        [
          { attack: 'rogue', add: { damage: 4, pierce: 25, knockback: 30 }, mul: { rate: 0.6 }, set: { bonus: { ceramic: 4 } } },
          { ability: ab('undertow', 'Undertow', 'Slows every balloon to half speed for 5 seconds.', 'slowAll', 1, 2400, 300, 'wave') },
        ], 'wave_crest', 0x2fa8e0),
      up('Tsunami Herald', 32000, 'Three rogue waves at once, 40% more often: +20 damage, +60 pierce, +30 vs blimps. Spray rings +4 damage. Ability: Great Surge deals 150 damage to every balloon.', 'meteor',
        [
          { attack: 'rogue', add: { damage: 20, pierce: 60, count: 2, spread: 40 }, mul: { rate: 0.6 }, set: { bonus: { ceramic: 10, blimp: 30 } } },
          { attack: 'wave', add: { damage: 4, pierce: 4 } },
          { ability: ab('greatSurge', 'Great Surge', 'Deals 150 damage to every balloon on screen (blimps take double).', 'globalDamage', 150, 3000, 0, 'wave') },
        ], 'coral_crown', 0x5fe0ff),
    ],
    // Path 2 — Whirlpool: slowing, holding, grinding aura.
    [
      up('Eddies', 250, '+15 range.', 'range',
        [{ rangeAdd: 15 }, { attack: 'wave', add: { lifetime: 2 } }], 'scarf', 0x6fc8e8),
      up('Whirlpool', 600, 'Spins a whirlpool that hits up to 15 nearby balloons every second for 1 damage and slows them.', 'ring',
        [{ addAttack: TIDE_POOL }], 'whirl_aura', 0x3a9ad0),
      up('Maelstrom', 2400, 'Whirlpool: +2 damage, +15 pierce, +20 range, spins faster, slows harder and briefly holds balloons in place.', 'storm',
        [{ attack: 'pool', add: { damage: 2, pierce: 15, range: 20, stun: 12 }, mul: { rate: 0.75 }, set: { slow: { factor: 0.45, ticks: 60 } } }], 'whirl_aura', 0x2a6ab0),
      up('Abyssal Gyre', 6500, 'Whirlpool: +3 damage, +20 pierce, drags at blimps too, +3 vs Ceramics, +5 vs blimps. Ability: Still Waters stuns all balloons for 2 seconds.', 'orb',
        [
          { attack: 'pool', add: { damage: 3, pierce: 20 }, set: { affectsBlimps: true, slow: { factor: 0.45, ticks: 60, affectsBlimps: true }, bonus: { ceramic: 3, blimp: 5 } } },
          { ability: ab('stillWaters', 'Still Waters', 'Stuns every non-boss balloon for 2 seconds.', 'stunAll', 0, 2700, 120, 'ring') },
        ], 'hat_hood', 0x1f3a6a),
      up('Eye of the Deep', 30000, 'Whirlpool: +10 damage, +40 pierce, +30 range, 25% faster, +15 vs blimps. Ability: Swallowing Deep deals 7000 damage to the strongest blimp.', 'eye',
        [
          { attack: 'pool', add: { damage: 10, pierce: 40, range: 30 }, mul: { rate: 0.75 }, set: { bonus: { ceramic: 6, blimp: 15 } } },
          { ability: ab('swallowingDeep', 'Swallowing Deep', 'Deals 7000 damage to the strongest blimp on screen.', 'blimpStrike', 7000, 3000, 0, 'eye') },
        ], 'gem', 0x2a8aff),
    ],
    // Path 3 — Storm: camo sight and chain lightning.
    [
      up('Salt Charm', 200, 'Spray rings are sent 15% faster and pierce 1 more balloon.', 'clock',
        [{ attack: 'wave', add: { pierce: 1 }, mul: { rate: 0.85 } }], 'pearl_strand', 0xf0e8d0),
      up('Gull Lookout', 450, 'A sharp-eyed gull keeps watch: can see and pop Camo balloons.', 'binoculars',
        [{ camo: true }], 'gull', 0xf7f4ee),
      up('Squall Line', 2200, 'Calls down lightning on the first balloon in range (3 damage) that arcs to 10 nearby balloons. Energy cannot pop Purple.', 'lightning',
        [{ addAttack: TIDE_BOLT }], 'storm_cloud', 0x5a6478),
      up('Thunderhead Choir', 7000, 'Lightning: +4 damage, strikes 40% more often, bigger arcs (4 damage, 20 balloons), +6 vs blimps. Ability: Storm Call makes all attacks 3x faster for 6 seconds.', 'storm',
        [
          { attack: 'bolt', add: { damage: 4 }, mul: { rate: 0.6 }, set: { splash: { radius: 60, damage: 4, pierce: 20, dmgType: 'energy' }, bonus: { blimp: 6 } } },
          { ability: ab('stormCall', 'Storm Call', 'All attacks 3x faster for 6 seconds.', 'rateBoost', 3, 2400, 360, 'lightning') },
        ], 'trident', 0xffd23a),
      up('Stormmother of the Shoals', 36000, 'Lightning: +18 damage, arcs of 12 damage to 35 balloons, now pops Purple, +30 vs blimps. Ability: Thunder Tide deals 120 damage to every balloon.', 'bolt',
        [
          { attack: 'bolt', add: { damage: 18 }, mul: { rate: 0.7 }, set: { dmgType: 'normal', splash: { radius: 75, damage: 12, pierce: 35, dmgType: 'normal' }, bonus: { blimp: 30, ceramic: 8 } } },
          { ability: ab('thunderTide', 'Thunder Tide', 'Deals 120 damage to every balloon on screen (blimps take double).', 'globalDamage', 120, 3000, 0, 'storm') },
        ], 'sparkles', 0xfff07a),
    ],
  ],
  targetModes: ATTACKER_MODES,
  palette: [0x7a6a5a, 0x2a6a6a, 0x5fe0d0],
};

export const EXTRA: DefenderDef[] = [pearlDiver, tideCaller];
