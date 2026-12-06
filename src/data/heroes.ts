// Heroes (owner: data agent B). Deterministic plain data.
// Each hero levels 1..20; `levels` lists the bonus applied on reaching each level (2..20).
import type { AbilityDef, HeroDef, HeroLevelBonus, UpgradeEffect } from '../sim/types';
import type { IconId } from './ids';

const ab = (
  id: string, name: string, desc: string, kind: AbilityDef['kind'],
  value: number, cooldown: number, duration: number, icon: IconId,
): AbilityDef => ({ id, name, desc, kind, value, cooldown, duration, icon });

const lv = (level: number, desc: string, ...effects: UpgradeEffect[]): HeroLevelBonus => ({ level, desc, effects });

// ---------------------------------------------------------------------------
// Tamsin Reed — cocky riverbank marksman (primary feel). Free starter.
// ---------------------------------------------------------------------------
const tamsin: HeroDef = {
  id: 'tamsin',
  name: 'Tamsin Reed',
  title: 'The Riverbank Marksman',
  category: 'primary',
  cost: 600,
  unlockShells: 0,
  footprint: 'land',
  radius: 12,
  camo: false,
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 3, rate: 30, range: 150, dmgType: 'sharp',
    speed: 18, lifetime: 18, size: 6, flight: 'straight', visual: 'dart',
  }],
  levels: [
    lv(2, 'Darts pierce 1 more balloon.', { attack: 'main', add: { pierce: 1 } }),
    lv(3, 'Unlocks Trick Shot Volley.'),
    lv(4, '+15 range.', { rangeAdd: 15 }),
    lv(5, 'Fires 2 darts at once.', { attack: 'main', add: { count: 1, spread: 8 } }),
    lv(6, 'Attacks 15% faster.', { attack: 'main', mul: { rate: 0.85 } }),
    lv(7, 'Adds a bouncing ricochet shot.', {
      addAttack: {
        id: 'ricochet', kind: 'projectile', damage: 2, pierce: 6, rate: 75, range: 160, dmgType: 'sharp',
        speed: 14, lifetime: 30, size: 7, flight: 'boomerang', visual: 'glaive',
      },
    }),
    lv(8, 'Darts deal +1 damage.', { attack: 'main', add: { damage: 1 } }),
    lv(9, 'Sharp eyes: detects Camo balloons.', { camo: true }),
    lv(10, 'Unlocks Bullseye.'),
    lv(11, 'Steel-tipped darts pop Lead, +2 pierce.', { attack: 'main', add: { pierce: 2 }, set: { dmgType: 'normal' } }),
    lv(12, 'Ricochet +2 damage and +4 pierce.', { attack: 'ricochet', add: { damage: 2, pierce: 4 } }),
    lv(13, 'Attacks 20% faster.', { mul: { rate: 0.8 } }),
    lv(14, '+3 damage vs ceramics.', { attack: 'main', set: { bonus: { ceramic: 3 } } }),
    lv(15, 'Fires 3 darts at once, +1 damage.', { attack: 'main', add: { count: 1, spread: 6, damage: 1 } }),
    lv(16, '+20 range.', { rangeAdd: 20 }),
    lv(17, 'Darts deal +4 damage to blimps.', { attack: 'main', set: { bonus: { ceramic: 3, blimp: 4 } } }),
    lv(18, 'Ricochet +6 damage and fires twice as often.', { attack: 'ricochet', add: { damage: 6 }, mul: { rate: 0.5 } }),
    lv(19, 'All attacks +3 damage.', { add: { damage: 3 } }),
    lv(20, 'Legendary aim: attacks 30% faster, darts +10 vs blimps.', { mul: { rate: 0.7 } }, { attack: 'main', set: { bonus: { ceramic: 6, blimp: 14 } } }),
  ],
  abilities: [
    ab('trickShot', 'Trick Shot Volley', 'Fires 4x faster for 6 seconds.', 'rateBoost', 4, 2400, 360, 'darts3'),
    ab('bullseye', 'Bullseye', 'Deals 1500 damage to the strongest blimp on screen.', 'blimpStrike', 1500, 2700, 0, 'crosshair'),
  ],
  barks: {
    place: ['Relax, the best shot on the river just arrived.', 'Point me at something round.', 'I brought snacks AND darts.', 'Who ordered one marksman, extra smug?'],
    levelUp: ['Somehow even better. Unbelievable.', 'New level, same dazzling aim.', 'Did everyone see that? Tell me you saw that.', 'Practice makes perfect. I skipped practice.'],
    blimp: ['Big target. Rude of it to make this easy.', "That's not a balloon, that's a lifestyle choice.", 'Ooh, a challenge. Finally!', 'I am going to need a bigger dart.'],
    lifeLost: ['That one was clearly cheating.', 'Hey! I was blinking!', 'Okay, okay, that one got past me.', 'Note to self: aim at ALL of them.'],
    idle: ['Anyone want an autograph?', 'I could hit a fly from here. Not that I would.', 'Is it lunchtime yet?', '*twirls dart* ...nobody saw me drop that.'],
  },
  skins: [
    { id: 'tamsin_default', name: 'Riverbank Classic', palette: [0x9a6a42, 0x2f7f5a, 0xf2c94c], shells: 0 },
    { id: 'tamsin_sunset', name: 'Sunset Sharpshooter', palette: [0xb07a52, 0xd0542f, 0xffe08a], shells: 900 },
  ],
  desc: 'A cheerful, slightly too confident marksman with darts that only get sharper. Great all-rounder that learns to pop camo and Lead.',
};

// ---------------------------------------------------------------------------
// Hollis Ironwhisker — gruff sapper commander (military feel).
// ---------------------------------------------------------------------------
const hollis: HeroDef = {
  id: 'hollis',
  name: 'Hollis Ironwhisker',
  title: 'Sapper Commander',
  category: 'military',
  cost: 850,
  unlockShells: 2000,
  footprint: 'land',
  radius: 14,
  camo: false,
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 1, rate: 50, range: 140, dmgType: 'explosive',
    speed: 11, lifetime: 23, size: 8, flight: 'lob', visual: 'bomb',
    splash: { radius: 35, damage: 1, pierce: 10, dmgType: 'explosive' },
  }],
  levels: [
    lv(2, 'Bigger charges: splash hits 14 balloons.', { attack: 'main', set: { splash: { radius: 40, damage: 1, pierce: 14, dmgType: 'explosive' } } }),
    lv(3, 'Unlocks Demolition Charge.'),
    lv(4, '+15 range.', { rangeAdd: 15 }),
    lv(5, 'Deploys a little sentry turret that fires bolts.', {
      addAttack: {
        id: 'sentry', kind: 'projectile', damage: 1, pierce: 2, rate: 20, range: 130, dmgType: 'sharp',
        speed: 16, lifetime: 18, size: 5, flight: 'straight', visual: 'bullet',
      },
    }),
    lv(6, 'Throws 15% faster.', { attack: 'main', mul: { rate: 0.85 } }),
    lv(7, 'Shrapnel charges: +1 splash damage, +2 vs fortified.', { attack: 'main', set: { splash: { radius: 45, damage: 2, pierce: 18, dmgType: 'explosive' }, bonus: { fortified: 2 } } }),
    lv(8, 'Sentry rounds pop Lead and pierce +1.', { attack: 'sentry', add: { pierce: 1 }, set: { dmgType: 'normal' } }),
    lv(9, 'Field radar: detects Camo balloons.', { camo: true }),
    lv(10, 'Unlocks Carpet Bombardment.'),
    lv(11, 'Charges deal +3 damage to blimps.', { attack: 'main', set: { bonus: { fortified: 2, blimp: 3 } } }),
    lv(12, 'Sentry fires 30% faster.', { attack: 'sentry', mul: { rate: 0.7 } }),
    lv(13, 'Huge charges: splash radius 60, 25 balloons, 3 damage.', { attack: 'main', set: { splash: { radius: 60, damage: 3, pierce: 25, dmgType: 'explosive' } } }),
    lv(14, '+20 range.', { rangeAdd: 20 }),
    lv(15, 'Sentry upgraded to twin barrels, +2 damage.', { attack: 'sentry', add: { count: 1, spread: 8, damage: 2 } }),
    lv(16, 'Throws 20% faster.', { attack: 'main', mul: { rate: 0.8 } }),
    lv(17, 'Concussive charges stun briefly and deal +8 vs blimps.', { attack: 'main', add: { stun: 20 }, set: { bonus: { fortified: 4, blimp: 11 } } }),
    lv(18, 'All attacks +3 damage.', { add: { damage: 3 } }),
    lv(19, 'Mega splash: radius 75, 40 balloons, 8 damage, pops Black balloons.', { attack: 'main', set: { splash: { radius: 75, damage: 8, pierce: 40, dmgType: 'normal' } } }),
    lv(20, 'Field Marshal: attacks 30% faster, +20 vs blimps.', { mul: { rate: 0.7 } }, { attack: 'main', set: { bonus: { fortified: 8, blimp: 31 } } }),
  ],
  abilities: [
    ab('demolitionCharge', 'Demolition Charge', 'Deals 800 damage to the strongest blimp on screen.', 'blimpStrike', 800, 2400, 0, 'bomb'),
    ab('carpetBombardment', 'Carpet Bombardment', 'Deals 60 damage to every balloon on screen (blimps take double).', 'globalDamage', 60, 3000, 0, 'plane'),
  ],
  barks: {
    place: ['Sapper reporting. Nobody touch the red wires.', 'Dig in, troops. And by troops I mean me.', 'Perimeter secured. Mostly.', 'Right. Who wants a controlled explosion?'],
    levelUp: ['Promotion accepted. Paperwork later.', 'Hmph. Adequate progress.', 'Experience is just survived mistakes.', 'Another stripe for the sleeve.'],
    blimp: ['Large incoming! Charges ready!', 'That thing is a structural problem. I solve those.', 'Brace yourselves. Then blow it up.', 'Finally, a target worth the dynamite.'],
    lifeLost: ['Breach in the line! Tighten up!', 'Unacceptable. Do it again, but correctly.', 'Write that down as a learning opportunity.', 'My whiskers felt that one.'],
    idle: ['Back in my day, balloons had manners.', 'I named the turret Gerald. Do not tell anyone.', 'Checking fuses. Again. Always.', 'Quiet. Too quiet. Suspiciously balloon-free.'],
  },
  skins: [
    { id: 'hollis_default', name: 'Field Fatigues', palette: [0x6a4a32, 0x5a6a3a, 0xd0a040], shells: 0 },
    { id: 'hollis_arctic', name: 'Arctic Detachment', palette: [0xe8e4dc, 0xb8c8d8, 0x2a6ab0], shells: 1200 },
  ],
  desc: 'A gruff old sapper who lobs explosive charges and later deploys a trusty sentry turret. Excellent against dense groups and blimps.',
};

// ---------------------------------------------------------------------------
// Seraphine Mistbrook — dreamy, cryptic tide mystic (magic feel).
// ---------------------------------------------------------------------------
const seraphine: HeroDef = {
  id: 'seraphine',
  name: 'Seraphine Mistbrook',
  title: 'Tidecaller Mystic',
  category: 'magic',
  cost: 750,
  unlockShells: 2500,
  footprint: 'land',
  radius: 12,
  camo: true,
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 3, rate: 40, range: 145, dmgType: 'magic',
    speed: 12, lifetime: 22, size: 7, flight: 'homing', visual: 'orb',
  }],
  levels: [
    lv(2, 'Orbs pierce 2 more balloons.', { attack: 'main', add: { pierce: 2 } }),
    lv(3, 'Unlocks Riptide.'),
    lv(4, 'Orbs fly faster, +10 range.', { attack: 'main', add: { speed: 3 } }, { rangeAdd: 10 }),
    lv(5, 'Summons a tidal pulse that slows nearby balloons.', {
      addAttack: {
        id: 'tide', kind: 'aura', damage: 1, pierce: 20, rate: 90, range: 110, dmgType: 'cold',
        slow: { factor: 0.6, ticks: 90 }, visual: 'ice',
      },
    }),
    lv(6, 'Orbs deal +1 damage.', { attack: 'main', add: { damage: 1 } }),
    lv(7, 'Casts 20% faster.', { attack: 'main', mul: { rate: 0.8 } }),
    lv(8, 'Tidal pulse +1 damage, larger.', { attack: 'tide', add: { damage: 1, range: 20, pierce: 10 } }),
    lv(9, 'Fires 2 orbs at once.', { attack: 'main', add: { count: 1, spread: 14 } }),
    lv(10, 'Unlocks Moonlit Stillness.'),
    lv(11, '+3 damage vs ceramics.', { attack: 'main', set: { bonus: { ceramic: 3 } } }),
    lv(12, 'Tidal pulse also slows blimps.', { attack: 'tide', set: { slow: { factor: 0.6, ticks: 90, affectsBlimps: true }, affectsBlimps: true } }),
    lv(13, 'Orbs +2 damage, +3 pierce.', { attack: 'main', add: { damage: 2, pierce: 3 } }),
    lv(14, '+20 range.', { rangeAdd: 20 }),
    lv(15, 'Fires 3 orbs at once.', { attack: 'main', add: { count: 1, spread: 10 } }),
    lv(16, 'Orbs +6 vs blimps.', { attack: 'main', set: { bonus: { ceramic: 3, blimp: 6 } } }),
    lv(17, 'Casts 25% faster.', { mul: { rate: 0.75 } }),
    lv(18, 'Tidal pulse +6 damage, now magic water that hurts White balloons.', { attack: 'tide', add: { damage: 6 }, set: { dmgType: 'magic' } }),
    lv(19, 'All attacks +3 damage.', { add: { damage: 3 } }),
    lv(20, 'Avatar of the Tides: orbs +12 vs blimps, 4 orbs per cast.', { attack: 'main', add: { count: 1, spread: 8 }, set: { bonus: { ceramic: 6, blimp: 18 } } }),
  ],
  abilities: [
    ab('riptide', 'Riptide', 'Slows every balloon to half speed for 5 seconds.', 'slowAll', 1, 2400, 300, 'wave'),
    ab('moonlitStillness', 'Moonlit Stillness', 'Freezes every non-White, non-blimp balloon for 4 seconds.', 'freezeAll', 0, 3000, 240, 'snowflake'),
  ],
  barks: {
    place: ['The river whispered your name. Mostly in vowels.', 'I have foreseen this spot. It is... a spot.', 'The tides are with us. Probably.', 'Hello again. Or for the first time. Time is soup.'],
    levelUp: ['The moon approves.', 'I feel the currents shift.', 'Ah. I remember this from next week.', 'Deeper waters, clearer vision.'],
    blimp: ['A great shadow drifts upon the wind.', 'The big ones dream too. Not for long.', 'The stars warned me about this one.', 'Even mountains erode, darling.'],
    lifeLost: ['The current carried that one away.', 'I saw that coming. I just looked away.', 'A ripple of misfortune.', 'Sigh. The universe has a sense of humour.'],
    idle: ['Have you ever really looked at a pebble?', 'The fish say hello.', 'I am meditating. With my eyes open. Very advanced.', 'Shh. The clouds are gossiping.'],
  },
  skins: [
    { id: 'seraphine_default', name: 'Mistbrook Robes', palette: [0x8a6a5a, 0x3a5aa8, 0x8af0ff], shells: 0 },
    { id: 'seraphine_eclipse', name: 'Eclipse Oracle', palette: [0x4a3a4a, 0x2a1a3a, 0xff8ad8], shells: 1300 },
  ],
  desc: 'A drifting mystic who casts homing orbs and calls tidal pulses that slow balloons. Sees camo from the start.',
};

// ---------------------------------------------------------------------------
// Barnaby Thistlewick — pun-loving wandering fruit merchant (support feel).
// ---------------------------------------------------------------------------
const barnaby: HeroDef = {
  id: 'barnaby',
  name: 'Barnaby Thistlewick',
  title: 'Wandering Fruit Merchant',
  category: 'support',
  cost: 700,
  unlockShells: 3500,
  footprint: 'land',
  radius: 13,
  camo: false,
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 2, rate: 45, range: 135, dmgType: 'normal',
    speed: 11, lifetime: 22, size: 7, flight: 'lob', visual: 'rock', cashPerPop: 0,
  }],
  levels: [
    lv(2, 'Sells his surplus: +40 cash per round.', { income: 40 }),
    lv(3, 'Unlocks Clearance Sale.'),
    lv(4, 'Thrown fruit pierces 2 more balloons.', { attack: 'main', add: { pierce: 2 } }),
    lv(5, 'Haggling aura: nearby defenders get +1 pierce.', { buff: { range: 140, pierceAdd: 1 } }),
    lv(6, '+60 cash per round.', { income: 60 }),
    lv(7, 'Throws 20% faster.', { attack: 'main', mul: { rate: 0.8 } }),
    lv(8, 'Each pop by Barnaby earns +1 cash.', { attack: 'main', add: { cashPerPop: 1 } }),
    lv(9, 'Lantern of bargains: nearby defenders see Camo balloons.', { buff: { range: 150, pierceAdd: 1, camo: true } }),
    lv(10, 'Unlocks Spiky Seed Scatter.'),
    lv(11, '+120 cash per round.', { income: 120 }),
    lv(12, 'Fruit +2 damage.', { attack: 'main', add: { damage: 2 } }),
    lv(13, 'Nearby defenders also attack 10% faster.', { buff: { range: 160, pierceAdd: 1, camo: true, rateMul: 0.9 } }),
    lv(14, 'Throws coconuts: splash for 2 damage on 12 balloons.', { attack: 'main', set: { splash: { radius: 40, damage: 2, pierce: 12, dmgType: 'normal' } } }),
    lv(15, '+200 cash per round.', { income: 200 }),
    lv(16, 'Nearby defenders get +2 pierce and attack 15% faster.', { buff: { range: 170, pierceAdd: 2, camo: true, rateMul: 0.85 } }),
    lv(17, 'Fruit +4 damage, +6 vs blimps.', { attack: 'main', add: { damage: 4 }, set: { bonus: { blimp: 6, ceramic: 2 } } }),
    lv(18, '+300 cash per round.', { income: 300 }),
    lv(19, 'Nearby defenders get +1 damage.', { buff: { range: 180, pierceAdd: 2, camo: true, rateMul: 0.85, damageAdd: 1 } }),
    lv(20, 'Merchant Prince: +500 cash per round, throws 30% faster.', { income: 500 }, { mul: { rate: 0.7 } }),
  ],
  abilities: [
    ab('clearanceSale', 'Clearance Sale', 'Instantly gain 600 cash.', 'cashDrop', 600, 2400, 0, 'moneybag'),
    ab('seedScatter', 'Spiky Seed Scatter', 'Scatters 60 spiky seed pods along the end of the track.', 'spawnSpikes', 60, 2700, 0, 'fruit'),
  ],
  barks: {
    place: ["Fresh fruit! Sharp prices! Sharper fruit!", 'Setting up shop. No refunds on popped goods.', 'Pear-fectly positioned, if I say so myself.', 'Business is blooming!'],
    levelUp: ["I'm on a roll. A fruit roll.", 'Profits up, prices... also up.', 'Another level? Put it on my tab.', 'Ripe for success!'],
    blimp: ["Now THAT'S a bulk order.", 'Big customer incoming. Very rude customer.', 'That thing owes me money, I can feel it.', 'Time for a melon-dramatic response.'],
    lifeLost: ['Shoplifter! Somebody stop that balloon!', 'Well, that was a bad deal.', 'Put it on the loss column, I suppose.', 'Oh, crumbs. Fruit crumbs.'],
    idle: ['Anyone want a slightly bruised plum? Half price!', 'I accept cash, shells, and compliments.', 'Rhubarb. Just thought you should know.', 'Psst. Want to buy a pineapple? Very exclusive.'],
  },
  skins: [
    { id: 'barnaby_default', name: 'Market Day', palette: [0xa0703f, 0x7a3a5a, 0xffc83a], shells: 0 },
    { id: 'barnaby_harvest', name: 'Harvest Moon Peddler', palette: [0x7a5030, 0x2a4a3a, 0xff8a2a], shells: 1000 },
  ],
  desc: 'A chatty travelling merchant who pelts balloons with fruit, earns cash every round and haggles nearby defenders into fighting better.',
};

export const HEROES: HeroDef[] = [tamsin, hollis, seraphine, barnaby];
