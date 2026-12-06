// Support defenders (owner: data agent B). Deterministic plain data.
//
// Engine notes (see report):
//  - Fruit Orchard: `income` = cash per round, split into pickable crates. `extra.crates` (only set by
//    path 3) = crate count; engine default when absent is 4. `extra.autoCollect` = 1 → crates collect
//    themselves. `extra.bank` = 1 → income is stored in a vault (cap `extra.bankCap`, grows
//    `extra.bankInterestPct` % per round) instead of dropping crates. Extras are additive.
//  - Caltrop Forge: attack kind 'trackSpike' — every `rate` ticks place a pile on a track point within
//    range; pierce = spikes in pile, damage per spike, lifetime = ticks the pile lasts.
//  - Outpost: attack kind 'buff' (damage 0) + `buff` BuffSpec. Each path only touches its own buff
//    fields (path 1: range/rangeMul/camo, path 2: rateMul, path 3: pierceAdd/damageAdd/leadPop), so
//    buff effects should be MERGED field-wise (range = max) for crosspaths to combine.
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

// ---------------------------------------------------------------------------
// Fruit Orchard — a cheerful otter farmer and her prized fruit trees.
// ---------------------------------------------------------------------------
const fruitOrchard: DefenderDef = {
  id: 'fruitOrchard',
  name: 'Fruit Orchard',
  category: 'support',
  cost: 1150,
  footprint: 'land',
  radius: 20,
  camo: false,
  motion: 'static',
  hotkey: 'h',
  desc: 'Grows 80 cash worth of fruit every round, dropped as crates you click to collect. Does not attack.',
  flavor: 'Hums to her trees every morning and swears it makes the pears sweeter. Nobody has dared to argue.',
  attacks: [{
    id: 'main', kind: 'income', damage: 0, pierce: 0, rate: 60, range: 0, dmgType: 'normal', visual: 'crate',
  }],
  income: 80,
  paths: [
    [
      up('Richer Soil', 350, 'Produces +35 cash per round.', 'fruit',
        [{ income: 35 }], 'hat_cap', 0xe0b040),
      up('Pollinator Hives', 650, 'Busy bees: +35 cash per round.', 'leaf',
        [{ income: 35 }], 'crates', 0xffc83a),
      up('Orchard Guild', 3000, '+250 cash per round, and other orchards nearby produce 15% more.', 'flag',
        [{ income: 250 }, { buff: { range: 180, incomeMul: 1.15, categories: ['support'] } }], 'banner', 0x3a9a4a),
      up('Harvest Consortium', 7500, '+700 cash per round, nearby orchards +25%. Ability: Harvest Festival gives 1200 cash.', 'moneybag',
        [
          { income: 700 },
          { buff: { range: 200, incomeMul: 1.25, categories: ['support'] } },
          { ability: ab('harvestFestival', 'Harvest Festival', 'Instantly gain 1200 cash.', 'cashDrop', 1200, 2400, 0, 'fruit') },
        ], 'medal', 0xffd23a),
      up('Golden Grove Syndicate', 20000, '+1900 cash per round, nearby orchards +40%. Ability: Golden Harvest gives 4000 cash.', 'crown',
        [
          { income: 1900 },
          { buff: { range: 240, incomeMul: 1.4, categories: ['support'] } },
          { ability: ab('goldenHarvest', 'Golden Harvest', 'Instantly gain 4000 cash.', 'cashDrop', 4000, 2400, 0, 'crown') },
        ], 'base_gold', 0xffd700),
    ],
    [
      up('Sturdy Baskets', 300, 'Produces +25 cash per round.', 'crate',
        [{ income: 25 }], 'backpack', 0xa0703a),
      up('Market Stall', 700, '+40 cash per round, and fruit crates are collected automatically.', 'coin',
        [{ income: 40 }, { extra: { autoCollect: 1 } }], 'sail', 0xd04a3a),
      up('Fruit Vault', 2800, '+160 cash per round. Income is deposited into a vault that grows 15% per round (up to 7000); click the vault to withdraw.', 'moneybag',
        [{ income: 160 }, { extra: { bank: 1, bankCap: 7000, bankInterestPct: 15 } }], 'armor_plates', 0x8a8f99),
      up('Cooperative Credit', 7000, '+500 cash per round, vault holds 15000 and grows 20% per round. Ability: Fruit Loan gives 2000 cash.', 'coin',
        [
          { income: 500 },
          { extra: { bankCap: 8000, bankInterestPct: 5 } },
          { ability: ab('fruitLoan', 'Fruit Loan', 'Instantly gain 2000 cash.', 'cashDrop', 2000, 2400, 0, 'coin') },
        ], 'belt_pouches', 0xc0a050),
      up('Grand Fruit Exchange', 22000, '+1800 cash per round, vault holds 45000 and grows 25% per round. Ability: Market Rally gives 6000 cash.', 'moneybag',
        [
          { income: 1800 },
          { extra: { bankCap: 30000, bankInterestPct: 5 } },
          { ability: ab('marketRally', 'Market Rally', 'Instantly gain 6000 cash.', 'cashDrop', 6000, 3000, 0, 'moneybag') },
        ], 'turret', 0xf0c040),
    ],
    [
      up('Polished Apples', 400, 'Produces +40 cash per round.', 'fruit',
        [{ income: 40 }], 'scarf', 0xe04a3a),
      up('Exotic Grafts', 750, 'Produces +35 cash per round.', 'leaf',
        [{ income: 35 }], 'leaf_aura', 0x7ad05a),
      up('Golden Pears', 3200, '+300 cash per round, packed into 2 large, valuable crates.', 'star',
        [{ income: 300 }, { extra: { crates: 2 } }], 'gem', 0xffd23a),
      up('Crown Melons', 8000, '+800 cash per round. Ability: Prize Melon gives 1500 cash.', 'fruit',
        [
          { income: 800 },
          { ability: ab('prizeMelon', 'Prize Melon', 'Instantly gain 1500 cash.', 'cashDrop', 1500, 2400, 0, 'fruit') },
        ], 'sparkles', 0x6ad04a),
      up('Starfruit Reliquary', 24000, '+2400 cash per round in two glittering starfruit crates. Ability: Starfruit Shower gives 5000 cash.', 'sun',
        [
          { income: 2400 },
          { ability: ab('starfruitShower', 'Starfruit Shower', 'Instantly gain 5000 cash.', 'cashDrop', 5000, 3000, 0, 'star') },
        ], 'glow_aura', 0xfff07a),
    ],
  ],
  targetModes: ['first'],
  palette: [0xb07a4a, 0x6a9a3a, 0xffc83a],
};

// ---------------------------------------------------------------------------
// Caltrop Forge — a soot-smudged otter smith hammering out spike piles.
// ---------------------------------------------------------------------------
const caltropForge: DefenderDef = {
  id: 'caltropForge',
  name: 'Caltrop Forge',
  category: 'support',
  cost: 1000,
  footprint: 'land',
  radius: 20,
  camo: false,
  motion: 'static',
  hotkey: 'j',
  desc: 'Forges piles of caltrops and tosses them onto the track within range. Each spike pops one balloon layer.',
  flavor: 'Has burned off both eyebrows and most of his whiskers, and considers this a fair trade for perfect caltrops.',
  attacks: [{
    id: 'main', kind: 'trackSpike', damage: 1, pierce: 5, rate: 90, range: 130, dmgType: 'sharp',
    lifetime: 900, size: 10, visual: 'spike',
  }],
  paths: [
    [
      up('Bigger Bundles', 400, 'Piles contain 3 more spikes.', 'spike',
        [{ attack: 'main', add: { pierce: 3 } }], 'crates', 0x8a6a4a),
      up('Barbed Spikes', 750, 'Spikes deal +1 damage, piles have 2 more spikes.', 'pierce',
        [{ attack: 'main', add: { damage: 1, pierce: 2 } }], 'spikes_ring', 0x9aa0aa),
      up('Iron Caltrops', 2800, 'Heavy iron spikes pop Lead, +1 damage, +2 vs ceramics.', 'shield',
        [{ attack: 'main', add: { damage: 1 }, set: { dmgType: 'normal', bonus: { ceramic: 2 } } }], 'armor_plates', 0x5a606a),
      up('Razor Carpet', 9000, 'Piles hold 15 more spikes, +2 damage, +4 vs blimps. Ability: Caltrop Avalanche drops 50 spikes at the end of the track.', 'spike',
        [
          { attack: 'main', add: { pierce: 15, damage: 2 }, set: { bonus: { ceramic: 4, blimp: 4 } } },
          { ability: ab('caltropAvalanche', 'Caltrop Avalanche', 'Places 50 spikes along the end of the track.', 'spawnSpikes', 50, 2400, 0, 'spike') },
        ], 'pipes', 0x7a7f88),
      up('Iron Thicket Foundry', 42000, 'Huge piles of 50+ spikes, +10 damage, +20 vs blimps, forged faster. Ability: Iron Avalanche drops 200 spikes.', 'crown',
        [
          { attack: 'main', add: { damage: 10, pierce: 30 }, mul: { rate: 0.7 }, set: { bonus: { ceramic: 10, blimp: 24, fortified: 4 } } },
          { ability: ab('ironAvalanche', 'Iron Avalanche', 'Places 200 spikes along the end of the track.', 'spawnSpikes', 200, 2400, 0, 'spike') },
        ], 'base_gold', 0xd0d4dc),
    ],
    [
      up('Bellows', 380, 'Forges piles 20% faster.', 'wind',
        [{ attack: 'main', mul: { rate: 0.8 } }], 'goggles', 0x4a3a2a),
      up('Double Anvil', 750, 'Forges piles 25% faster.', 'gear',
        [{ attack: 'main', mul: { rate: 0.75 } }], 'extra_engine', 0x6a6a72),
      up('Conveyor Lines', 2500, 'Forges 40% faster, +20 range.', 'gear',
        [{ attack: 'main', mul: { rate: 0.6 } }, { rangeAdd: 20 }], 'banner', 0xd06a2a),
      up('Spike Gatling', 7500, 'Spits out piles twice as fast, +2 spikes per pile.', 'cannon',
        [{ attack: 'main', add: { pierce: 2 }, mul: { rate: 0.5 } }], 'weapon_minigun', 0x3a3a42),
      up('Perpetual Forge', 30000, 'Never-cooling forge: twice as fast again, +4 damage, +6 spikes, +6 vs blimps. Ability: Overheat forges 3x faster for 10 seconds.', 'flame',
        [
          { attack: 'main', add: { damage: 4, pierce: 6 }, mul: { rate: 0.5 }, set: { bonus: { ceramic: 3, blimp: 6 } } },
          { ability: ab('overheat', 'Overheat', 'Forges 3x faster for 10 seconds.', 'rateBoost', 3, 2700, 600, 'flame') },
        ], 'flame_aura', 0xff6a1a),
    ],
    [
      up('Long Reach', 300, '+30 range.', 'range',
        [{ rangeAdd: 30 }], 'antenna', 0x8a8f99),
      up('Hot Rivets', 700, 'Spikes deal +1 damage to fortified balloons and last 50% longer.', 'flame',
        [{ attack: 'main', add: { lifetime: 450 }, set: { bonus: { fortified: 1 } } }], 'hat_helmet', 0xd07a2a),
      up('Blast Caltrops', 2800, 'Every spike explodes, hitting up to 20 nearby balloons for 2 damage.', 'bomb',
        [{ attack: 'main', set: { splash: { radius: 45, damage: 2, pierce: 20, dmgType: 'explosive' }, visual: 'bomb' } }], 'tank_barrel', 0x4a4a4a),
      up('Siegebreaker Mines', 9500, 'Bigger blasts (6 damage, 40 balloons), +10 vs blimps, +4 vs fortified. Splash pops Black balloons too.', 'mortar',
        [{ attack: 'main', add: { damage: 2 }, set: { splash: { radius: 70, damage: 6, pierce: 40, dmgType: 'normal' }, bonus: { fortified: 5, blimp: 10 } } }], 'turret', 0x5a4a3a),
      up('Doomforge Detonators', 45000, 'Massive detonations (30 damage), +60 vs blimps, +20 vs fortified. Ability: Detonation Order deals 10000 damage to the strongest blimp.', 'skull',
        [
          { attack: 'main', add: { damage: 10 }, set: { splash: { radius: 90, damage: 30, pierce: 60, dmgType: 'normal' }, bonus: { fortified: 25, blimp: 70, ceramic: 10 } } },
          { ability: ab('detonationOrder', 'Detonation Order', 'Deals 10000 damage to the strongest blimp on screen.', 'blimpStrike', 10000, 3000, 0, 'bomb') },
        ], 'glow_aura', 0xff3a1a),
    ],
  ],
  targetModes: ['first'],
  palette: [0x5a3f2a, 0x4a4a52, 0xff8a2a],
};

// ---------------------------------------------------------------------------
// Outpost — a watchtower camp run by a bossy otter quartermaster.
// ---------------------------------------------------------------------------
const OUTPOST_SPOTTER: AttackSpec = {
  id: 'spotter', kind: 'hitscan', damage: 2, pierce: 1, rate: 30, range: 220, dmgType: 'normal',
  bonus: { camo: 3 }, visual: 'bullet',
};

const outpost: DefenderDef = {
  id: 'outpost',
  name: 'Outpost',
  category: 'support',
  cost: 650,
  footprint: 'land',
  radius: 20,
  camo: false,
  motion: 'static',
  hotkey: 'k',
  desc: 'Does not attack. Gives defenders within its radius +10% range. Upgrades grant camo detection, faster attacks, extra pierce and powerful abilities.',
  flavor: 'Runs the camp with a clipboard, a whistle and a strict snack schedule. Secretly the softest otter on the river.',
  attacks: [{
    id: 'main', kind: 'buff', damage: 0, pierce: 0, rate: 60, range: 140, dmgType: 'normal', visual: 'beam',
  }],
  buff: { range: 140, rangeMul: 1.1 },
  paths: [
    [
      up('Taller Lookout', 250, 'Larger radius (160) and nearby defenders get +15% range.', 'range',
        [{ buff: { range: 160, rangeMul: 1.15 } }], 'antenna', 0x8a6a4a),
      up('Spyglass Network', 500, 'Nearby defenders can see and pop Camo balloons.', 'binoculars',
        [{ buff: { range: 160, rangeMul: 1.15, camo: true } }], 'weapon_scope', 0x3a5a8a),
      up('Signal Fires', 2000, 'Radius 190, nearby defenders get +20% range.', 'flame',
        [{ buff: { range: 190, rangeMul: 1.2, camo: true } }], 'radar', 0xff8a2a),
      up('Sentinel Spire', 7500, 'Radius 220, +25% range. A sharpshooting lookout fires at balloons (extra damage to camo).', 'crosshair',
        [{ buff: { range: 220, rangeMul: 1.25, camo: true } }, { addAttack: OUTPOST_SPOTTER }], 'banner', 0x3a6ab0),
      up('Sky Citadel', 18000, 'Radius 260, +35% range. Spotter deals +8 damage and +12 vs blimps. Ability: Beacon Flare stuns all balloons for 3 seconds.', 'eye',
        [
          { buff: { range: 260, rangeMul: 1.35, camo: true } },
          { attack: 'spotter', add: { damage: 8 }, mul: { rate: 0.5 }, set: { bonus: { camo: 6, blimp: 12 } } },
          { ability: ab('beaconFlare', 'Beacon Flare', 'Stuns every non-boss balloon for 3 seconds.', 'stunAll', 0, 3000, 180, 'sun') },
        ], 'wings', 0xf0f4ff),
    ],
    [
      up('War Drums', 400, 'Nearby defenders attack 8% faster.', 'clock',
        [{ buff: { range: 140, rateMul: 0.92 } }], 'hat_cap', 0xb03a3a),
      up('Rally Horn', 800, 'Nearby defenders attack 12% faster.', 'flag',
        [{ buff: { range: 140, rateMul: 0.88 } }], 'scarf', 0xd0a03a),
      up('Snare Lines', 3000, 'Nearby defenders attack 15% faster. Ability: Snare Lines slow all balloons for 5 seconds.', 'vine',
        [
          { buff: { range: 140, rateMul: 0.85 } },
          { ability: ab('snareLines', 'Snare Lines', 'Slows every balloon to half speed for 5 seconds.', 'slowAll', 1, 2400, 300, 'vine') },
        ], 'belt_pouches', 0x7a5a3a),
      up("Commander's Banner", 9000, 'Nearby defenders attack 20% faster. Ability: Thunder Horn stuns all balloons for 2 seconds.', 'flag',
        [
          { buff: { range: 140, rateMul: 0.8 } },
          { ability: ab('thunderHorn', 'Thunder Horn', 'Stuns every non-boss balloon for 2 seconds.', 'stunAll', 0, 2700, 120, 'flag') },
        ], 'medal', 0xffd23a),
      up("Grand Marshal's Keep", 30000, 'Nearby defenders attack 25% faster. Ability: Total Barrage deals 300 damage to every balloon.', 'crown',
        [
          { buff: { range: 140, rateMul: 0.75 } },
          { ability: ab('totalBarrage', 'Total Barrage', 'Deals 300 damage to every balloon on screen (blimps take double).', 'globalDamage', 300, 3600, 0, 'missile') },
        ], 'hat_crown', 0xffd700),
    ],
    [
      up('Whetstones', 300, 'Nearby defenders gain +1 pierce.', 'pierce',
        [{ buff: { range: 140, pierceAdd: 1 } }], 'gauntlets', 0x7a7f88),
      up('Armory Crates', 700, 'Nearby defenders gain +1 pierce and can pop Lead balloons.', 'shield',
        [{ buff: { range: 140, pierceAdd: 1, leadPop: true } }], 'crates', 0x8a6a3a),
      up('Quartermaster', 2500, 'Nearby defenders gain +2 pierce and +1 damage.', 'gear',
        [{ buff: { range: 140, pierceAdd: 2, damageAdd: 1, leadPop: true } }], 'backpack', 0x4a6a3a),
      up('Breaker Rounds', 8000, 'Nearby defenders gain +3 pierce and +2 damage.', 'fist',
        [{ buff: { range: 140, pierceAdd: 3, damageAdd: 2, leadPop: true } }], 'shoulder_pads', 0x5a5f6a),
      up('Legion Arsenal', 32000, 'Nearby defenders gain +5 pierce and +4 damage. Ability: Supply Drop gives 3000 cash.', 'star',
        [
          { buff: { range: 140, pierceAdd: 5, damageAdd: 4, leadPop: true } },
          { ability: ab('supplyDrop', 'Supply Drop', 'Instantly gain 3000 cash.', 'cashDrop', 3000, 3000, 0, 'crate') },
        ], 'armor_chest', 0xc0c4cc),
    ],
  ],
  targetModes: ['first'],
  palette: [0x8a6a4a, 0x4a5a3a, 0xd0a03a],
};

export const SUPPORT: DefenderDef[] = [fruitOrchard, caltropForge, outpost];
