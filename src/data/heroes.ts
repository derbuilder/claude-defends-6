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


// ---------------------------------------------------------------------------
// Quill Marshwader — prim, deadpan heron lookout (primary feel). Not an otter: perches on land OR water.
// ---------------------------------------------------------------------------
const quill: HeroDef = {
  id: 'quill',
  name: 'Quill Marshwader',
  title: 'Heron Lookout',
  category: 'primary',
  cost: 650,
  unlockShells: 1800,
  footprint: 'both',
  radius: 12,
  camo: true,
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 3, rate: 34, range: 175, dmgType: 'sharp',
    speed: 20, lifetime: 14, size: 5, flight: 'straight', visual: 'thorn',
  }],
  levels: [
    lv(2, 'Reed spears pierce 1 more balloon.', { attack: 'main', add: { pierce: 1 } }),
    lv(3, 'Unlocks Startling Shriek.'),
    lv(4, '+15 range.', { rangeAdd: 15 }),
    lv(5, 'Learns the Plunge: a beak strike that hits hard and never misses.', {
      addAttack: {
        id: 'plunge', kind: 'hitscan', damage: 3, pierce: 1, rate: 90, range: 200, dmgType: 'sharp',
        visual: 'beam', needsLOS: false, bonus: { ceramic: 2 },
      },
    }),
    lv(6, 'Throws 15% faster.', { attack: 'main', mul: { rate: 0.85 } }),
    lv(7, 'Reed spears deal +1 damage.', { attack: 'main', add: { damage: 1 } }),
    lv(8, 'Plunge splashes through 2 more balloons.', { attack: 'plunge', add: { pierce: 2 } }),
    lv(9, 'Throws 2 reed spears at once.', { attack: 'main', add: { count: 1, spread: 10 } }),
    lv(10, 'Unlocks Skylance Plunge.'),
    lv(11, 'Plunge pops Lead and deals +2 damage.', { attack: 'plunge', add: { damage: 2 }, set: { dmgType: 'normal' } }),
    lv(12, '+20 range.', { rangeAdd: 20 }),
    lv(13, 'All attacks 20% faster.', { mul: { rate: 0.8 } }),
    lv(14, 'Reed spears pierce 2 more balloons.', { attack: 'main', add: { pierce: 2 } }),
    lv(15, 'Plunge +6 vs blimps and strikes 25% more often.', { attack: 'plunge', mul: { rate: 0.75 }, set: { bonus: { ceramic: 2, blimp: 6 } } }),
    lv(16, 'Reed spears +1 damage, +2 vs ceramics.', { attack: 'main', add: { damage: 1 }, set: { bonus: { ceramic: 2 } } }),
    lv(17, 'Throws 3 reed spears at once.', { attack: 'main', add: { count: 1, spread: 8 } }),
    lv(18, 'Plunge +10 damage.', { attack: 'plunge', add: { damage: 10 } }),
    lv(19, 'All attacks +2 damage.', { add: { damage: 2 } }),
    lv(20, 'Sky Sovereign: attacks 25% faster, Plunge +20 vs blimps and +6 vs ceramics.', { mul: { rate: 0.75 } }, { attack: 'plunge', set: { bonus: { ceramic: 8, blimp: 26 } } }),
  ],
  abilities: [
    ab('startlingShriek', 'Startling Shriek', 'An ear-splitting cry stuns every balloon (except bosses) for 1.3 seconds.', 'stunAll', 0, 2400, 80, 'wind'),
    ab('skylancePlunge', 'Skylance Plunge', 'Dives from the clouds for 900 damage to the strongest blimp on screen.', 'blimpStrike', 900, 2400, 0, 'dart'),
  ],
  barks: {
    place: ['I have been standing here for some time. You simply did not notice.', 'Lookout post established. Kindly keep the splashing down.', 'One leg is plenty. The other is for emergencies.', 'Ah. A view. And intruders. In that order.'],
    levelUp: ['Noted, catalogued, improved.', 'My posture has never been better.', 'Patience pays. Usually in levels.', 'A modest refinement. I accept your applause.'],
    blimp: ['That is not a fish. I shall stab it regardless.', 'Large, slow, smug. I know the type.', 'Altitude: insufficient. Mine: superior.', 'I have speared bigger. Well. Longer.'],
    lifeLost: ['I was observing. It counts as defending.', 'Unacceptable. Writing a strongly worded note.', 'It slipped past like an eel. A rude eel.', 'Hm. I shall pretend I meant to let that through.'],
    idle: ['Stillness is a skill. Watch. ...Still watching?', 'The pond reflects. So do I.', 'I do not blink. I merely pause my eyes.', 'Somewhere, a frog is nervous.'],
  },
  skins: [
    { id: 'quill_default', name: 'Marsh Grey', palette: [0x8fa3b8, 0x2f6a72, 0xf0b030], shells: 0 },
    { id: 'quill_egret', name: 'Moonlit Egret', palette: [0xf2efe8, 0x3a3a72, 0xffd36a], shells: 1100 },
  ],
  desc: 'A fastidious heron who perches on land or water, spots camo from the start and hurls reed spears from very long range. Later learns a pinpoint beak plunge.',
};

// ---------------------------------------------------------------------------
// Gus Timberlock — cheerful, over-prepared beaver engineer (support feel).
// ---------------------------------------------------------------------------
const gus: HeroDef = {
  id: 'gus',
  name: 'Gus Timberlock',
  title: 'Master Dam-Builder',
  category: 'support',
  cost: 720,
  unlockShells: 2200,
  footprint: 'land',
  radius: 14,
  camo: false,
  attacks: [{
    id: 'main', kind: 'projectile', damage: 1, pierce: 1, rate: 55, range: 135, dmgType: 'sharp',
    speed: 11, lifetime: 24, size: 7, flight: 'lob', visual: 'rock',
    splash: { radius: 32, damage: 1, pierce: 8, dmgType: 'sharp' },
  }],
  levels: [
    lv(2, 'Packed mortar: splash hits 12 balloons.', { attack: 'main', set: { splash: { radius: 36, damage: 1, pierce: 12, dmgType: 'sharp' } } }),
    lv(3, 'Unlocks Logjam.'),
    lv(4, 'Blueprints: nearby defenders get +10% range.', { buff: { range: 140, rangeMul: 1.1 } }),
    lv(5, 'Builds a little nail-spitter that sprays nails all around.', {
      addAttack: {
        id: 'nailer', kind: 'radial', damage: 1, pierce: 2, rate: 50, range: 95, dmgType: 'sharp',
        count: 6, speed: 9, lifetime: 13, size: 5, visual: 'spike',
      },
    }),
    lv(6, 'Throws 20% faster.', { attack: 'main', mul: { rate: 0.8 } }),
    lv(7, 'Reinforced tips: nearby defenders can pop Lead.', { buff: { range: 140, leadPop: true } }),
    lv(8, 'Nail-spitter fires 9 nails with +1 pierce.', { attack: 'nailer', add: { count: 3, pierce: 1 } }),
    lv(9, 'Mortar deals +1 damage.', { attack: 'main', add: { damage: 1 } }),
    lv(10, 'Unlocks Open the Floodgates.'),
    lv(11, 'Hardwood mortar: splash 2 damage on 16 balloons, pops Lead, +2 vs fortified.', { attack: 'main', set: { dmgType: 'normal', splash: { radius: 40, damage: 2, pierce: 16, dmgType: 'normal' }, bonus: { fortified: 2 } } }),
    lv(12, 'Efficient workflow: nearby defenders attack 8% faster.', { buff: { range: 150, rateMul: 0.92 } }),
    lv(13, '+20 range.', { rangeAdd: 20 }),
    lv(14, 'Nail-spitter fires twice as often.', { attack: 'nailer', mul: { rate: 0.5 } }),
    lv(15, 'Sharper toolkit: nearby defenders get +1 pierce.', { buff: { range: 160, pierceAdd: 1 } }),
    lv(16, 'Mortar +4 vs ceramics and +4 vs blimps.', { attack: 'main', set: { bonus: { fortified: 2, ceramic: 4, blimp: 4 } } }),
    lv(17, 'All attacks +2 damage.', { add: { damage: 2 } }),
    lv(18, 'Overtime: nearby defenders attack 15% faster and get +15% range.', { buff: { range: 165, rateMul: 0.85, rangeMul: 1.15 } }),
    lv(19, 'Mega mortar: splash radius 55, 30 balloons, 5 damage.', { attack: 'main', set: { splash: { radius: 55, damage: 5, pierce: 30, dmgType: 'normal' } } }),
    lv(20, 'Grand Architect: attacks 30% faster, nearby defenders deal +1 damage.', { mul: { rate: 0.7 } }, { buff: { range: 170, damageAdd: 1 } }),
  ],
  abilities: [
    ab('logjam', 'Logjam', 'Wedges 40 sharpened stakes along the end of the track.', 'spawnSpikes', 40, 2400, 0, 'spike'),
    ab('floodgates', 'Open the Floodgates', 'Floods the track: every balloon moves at half speed for 7 seconds.', 'slowAll', 1, 3000, 420, 'drop'),
  ],
  barks: {
    place: ['Right! Site survey says: excellent spot for a dam.', 'Hard hat on. Safety first, popping second.', 'I brought blueprints. And backup blueprints.', 'Measure twice, pop once!'],
    levelUp: ['Load-bearing improvements!', 'New skill unlocked: even more structural.', 'That is going in the portfolio.', 'Upgraded to code. My own code. It is very strict.'],
    blimp: ['Big fella. Wonder what it is rated for.', 'That thing has no permit to be that large.', 'Time to demolish without planning permission!', 'Ooh, solid construction. Shame about that.'],
    lifeLost: ['Leak in the dam! Patching!', 'That gap was NOT in the blueprints.', 'Note to foreman: reinforce that bend.', 'Drat. Should have used the thicker logs.'],
    idle: ['Anyone else hear that? Sounds like a loose bolt.', 'I could build a gazebo here. Just saying.', 'Teeth sharpened, coffee lukewarm. Perfect.', 'If you need me, I will be gnawing something.'],
  },
  skins: [
    { id: 'gus_default', name: 'Day Shift', palette: [0x7a4a26, 0x3a62a0, 0xf5c22a], shells: 0 },
    { id: 'gus_night', name: 'Midnight Crew', palette: [0x5a3a2a, 0x2c2c34, 0xff7a1a], shells: 1000 },
  ],
  desc: 'A beaver engineer who lobs mortar, builds a nail-spitter and hands out blueprints that make nearby defenders reach further, pop Lead and work faster.',
};

// ---------------------------------------------------------------------------
// Hettie Sett — loud, big-hearted badger brawler (military feel). Short reach, huge hits.
// ---------------------------------------------------------------------------
const hettie: HeroDef = {
  id: 'hettie',
  name: 'Hettie Sett',
  title: 'Brawler of the Old Sett',
  category: 'military',
  cost: 680,
  unlockShells: 2600,
  footprint: 'land',
  radius: 14,
  camo: false,
  attacks: [{
    id: 'main', kind: 'hitscan', damage: 2, pierce: 1, rate: 40, range: 78, dmgType: 'normal', visual: 'rock',
    splash: { radius: 30, damage: 1, pierce: 6, dmgType: 'normal' },
  }],
  levels: [
    lv(2, 'Shovel slams deal +1 damage.', { attack: 'main', add: { damage: 1 } }),
    lv(3, 'Unlocks Hothead Frenzy.'),
    lv(4, 'Wider slams: splash radius 38, 10 balloons.', { attack: 'main', set: { splash: { radius: 38, damage: 1, pierce: 10, dmgType: 'normal' } } }),
    lv(5, 'Stomps out a shockwave that shoves nearby balloons back.', {
      addAttack: {
        id: 'shockwave', kind: 'aura', damage: 1, pierce: 15, rate: 120, range: 85, dmgType: 'normal', knockback: 12, visual: 'orb',
      },
    }),
    lv(6, 'Slams 15% faster.', { attack: 'main', mul: { rate: 0.85 } }),
    lv(7, 'Slams deal +3 vs ceramics and knock balloons back.', { attack: 'main', add: { knockback: 8 }, set: { bonus: { ceramic: 3 } } }),
    lv(8, 'Longer shovel: +15 range.', { rangeAdd: 15 }),
    lv(9, 'Shockwave dazes balloons for a moment.', { attack: 'shockwave', add: { stun: 20 } }),
    lv(10, 'Unlocks Seismic Slam.'),
    lv(11, 'Badger nose: smells out Camo balloons.', { camo: true }),
    lv(12, 'Slams +3 damage, splash +1 damage.', { attack: 'main', add: { damage: 3 }, set: { splash: { radius: 38, damage: 2, pierce: 10, dmgType: 'normal' } } }),
    lv(13, 'Shockwave +2 damage, +20 range, stronger shove.', { attack: 'shockwave', add: { damage: 2, range: 20, knockback: 6 } }),
    lv(14, 'Slams 20% faster.', { attack: 'main', mul: { rate: 0.8 } }),
    lv(15, 'Slams +6 vs ceramics, +3 vs fortified.', { attack: 'main', set: { bonus: { ceramic: 6, fortified: 3 } } }),
    lv(16, 'Crater slams: splash radius 50, 18 balloons, 4 damage.', { attack: 'main', set: { splash: { radius: 50, damage: 4, pierce: 18, dmgType: 'normal' } } }),
    lv(17, 'Slams +8 vs blimps.', { attack: 'main', set: { bonus: { ceramic: 6, fortified: 3, blimp: 8 } } }),
    lv(18, 'All attacks +3 damage.', { add: { damage: 3 } }),
    lv(19, 'Shockwave dazes blimps too and pulses 30% faster.', { attack: 'shockwave', mul: { rate: 0.7 }, set: { affectsBlimps: true } }),
    lv(20, 'Unstoppable: slams 25% faster, +15 vs ceramics, +20 vs blimps.', { mul: { rate: 0.75 } }, { attack: 'main', set: { bonus: { ceramic: 15, fortified: 5, blimp: 20 } } }),
  ],
  abilities: [
    ab('hotheadFrenzy', 'Hothead Frenzy', 'Loses her temper (on purpose): attacks 3x faster for 6 seconds.', 'rateBoost', 3, 2100, 360, 'fist'),
    ab('seismicSlam', 'Seismic Slam', 'Hits the ground so hard every balloon on screen takes 40 damage (blimps take double).', 'globalDamage', 40, 2700, 0, 'meteor'),
  ],
  barks: {
    place: ['Right then. Who wants a cuddle? With a shovel.', 'This patch is MINE now. Lovely patch.', 'Dug in! Literally! I dug a hole!', 'Stand back, petals. Hettie is working.'],
    levelUp: ['Stronger! Grumpier! Better!', 'Ooh, my arms feel like tree trunks.', 'That one went straight to the shoulders.', 'Level up! Somebody hold my tea.'],
    blimp: ['Oi! Big balloon! Come here and say that!', 'The bigger they are, the louder they pop.', 'Finally, something worth swinging at.', 'I am going to dig a hole the size of THAT.'],
    lifeLost: ['Get BACK here, you!', 'Nobody sneaks past Hettie! ...Except that one.', 'Grr. Short legs, long grudges.', 'I will remember your colour, balloon.'],
    idle: ['I could nap. I will not. But I could.', 'Who wants to arm-wrestle? Anyone? Cowards.', 'Mum always said: hit it until it stops.', 'Smells like worms and victory out here.'],
  },
  skins: [
    { id: 'hettie_default', name: 'Hedgerow Scrapper', palette: [0x4a4a54, 0x8a3226, 0xe0b040], shells: 0 },
    { id: 'hettie_honey', name: 'Honeycomb Champion', palette: [0x6a5640, 0xe0a020, 0x2a2a30], shells: 1200 },
  ],
  desc: 'A stocky badger with a battered shovel and a short fuse. Short reach, but every slam splashes, crushes ceramics and shoves balloons back down the track.',
};

// ---------------------------------------------------------------------------
// Dr. Ingrid Cloudmere — breathless storm-chasing meteorologist (magic feel). Late-game blimp hunter.
// ---------------------------------------------------------------------------
const ingrid: HeroDef = {
  id: 'ingrid',
  name: 'Ingrid Cloudmere',
  title: 'Stormchaser',
  category: 'magic',
  cost: 900,
  unlockShells: 3200,
  footprint: 'land',
  radius: 13,
  camo: false,
  attacks: [{
    id: 'main', kind: 'projectile', damage: 2, pierce: 1, rate: 48, range: 160, dmgType: 'normal',
    speed: 16, lifetime: 20, size: 6, flight: 'straight', visual: 'bolt', bonus: { blimp: 2 },
  }],
  levels: [
    lv(2, 'Charged bolts +3 vs blimps.', { attack: 'main', set: { bonus: { blimp: 5 } } }),
    lv(3, 'Unlocks Static Squall.'),
    lv(4, '+15 range.', { rangeAdd: 15 }),
    lv(5, 'Lightning rod: zaps a target and arcs to balloons right next to it.', {
      addAttack: {
        id: 'zap', kind: 'hitscan', damage: 1, pierce: 4, rate: 70, range: 150, dmgType: 'energy', visual: 'beam', needsLOS: false,
      },
    }),
    lv(6, 'Bolts deal +1 damage.', { attack: 'main', add: { damage: 1 } }),
    lv(7, 'Fires 15% faster.', { attack: 'main', mul: { rate: 0.85 } }),
    lv(8, 'Bolts pierce 2 more balloons, +5 vs blimps.', { attack: 'main', add: { pierce: 2 }, set: { bonus: { blimp: 10 } } }),
    lv(9, 'Barometric sense: detects Camo balloons.', { camo: true }),
    lv(10, 'Unlocks Thunderhead.'),
    lv(11, 'Zap +2 damage and arcs to 3 more balloons.', { attack: 'zap', add: { damage: 2, pierce: 3 } }),
    lv(12, 'Bolts slow blimps they hit.', { attack: 'main', set: { slow: { factor: 0.75, ticks: 60, affectsBlimps: true } } }),
    lv(13, '+20 range.', { rangeAdd: 20 }),
    lv(14, 'Fires 2 bolts at once.', { attack: 'main', add: { count: 1, spread: 8 } }),
    lv(15, 'Bolts +15 vs blimps, +4 vs ceramics.', { attack: 'main', set: { bonus: { blimp: 25, ceramic: 4 } } }),
    lv(16, 'Zap strikes 30% more often.', { attack: 'zap', mul: { rate: 0.7 } }),
    lv(17, 'All attacks 20% faster.', { mul: { rate: 0.8 } }),
    lv(18, 'Bolts +3 damage.', { attack: 'main', add: { damage: 3 } }),
    lv(19, 'Zap +6 damage, +10 vs blimps.', { attack: 'zap', add: { damage: 6 }, set: { bonus: { blimp: 10 } } }),
    lv(20, 'Eye of the Storm: attacks 25% faster, bolts +30 vs blimps.', { mul: { rate: 0.75 } }, { attack: 'main', set: { bonus: { blimp: 55, ceramic: 6 } } }),
  ],
  abilities: [
    ab('staticSquall', 'Static Squall', 'Crackling static scorches every balloon on screen for 3 damage per second for 6 seconds.', 'burnAll', 3, 2100, 360, 'storm'),
    ab('thunderhead', 'Thunderhead', 'Calls down a colossal bolt: 2000 damage to the strongest blimp on screen.', 'blimpStrike', 2000, 2700, 0, 'lightning'),
  ],
  barks: {
    place: ['Pressure is dropping! Oh, this is going to be GOOD.', 'Instruments calibrated. Hair... uncalibrated.', 'Forecast: ninety percent chance of popping.', 'Set up the anemometer! Nobody touch the anemometer.'],
    levelUp: ['Data confirms it: I am improving!', 'Peer-reviewed and approved. By me.', 'My readings are off the charts. Literally. I need new charts.', 'Front moving in. The front is me.'],
    blimp: ['LOOK at that cumulonimbus! Wait, no, that is a blimp.', 'Massive low-pressure system incoming! Wonderful!', 'Finally, a specimen worth the lightning.', 'Category five blimp. I have been waiting all season.'],
    lifeLost: ['That was not in the forecast!', 'Unexpected turbulence. Recalibrating.', 'Scribbling that down as an anomaly.', 'Ugh. Margin of error, margin of error.'],
    idle: ['Smell that? Ozone. Gorgeous.', 'Humidity: delightful. Balloons: irritating.', 'That cloud is called Bartholomew. He is moody.', 'Wind from the south-south-west. I just know these things.'],
  },
  skins: [
    { id: 'ingrid_default', name: 'Yellow Slicker', palette: [0x8a5a3a, 0xe8c02a, 0x3ac0ff], shells: 0 },
    { id: 'ingrid_aurora', name: 'Aurora Watch', palette: [0x6a4a3a, 0x283a6a, 0x9affc0], shells: 1400 },
  ],
  desc: 'An excitable storm-chasing scientist whose charged bolts get much nastier against blimps. Calls down a colossal thunderbolt on the biggest target late in the game.',
};

export const HEROES: HeroDef[] = [tamsin, hollis, seraphine, barnaby, quill, gus, hettie, ingrid];
