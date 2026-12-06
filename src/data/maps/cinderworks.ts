import type { MapDef } from '../../sim/types';
import { blob, rect, strip } from './shapes';

export const cinderworks: MapDef = {
  id: 'cinderworks',
  name: 'Cinderworks',
  difficulty: 'advanced',
  theme: 'volcanic',
  desc: 'Steel gangways cross rivers of lava in a roaring foundry. Short track, hot work.',
  trackWidth: 22,
  tracks: [[
    [-60, 360], [160, 360], [260, 260], [380, 200], [520, 240], [580, 360], [520, 480], [560, 600],
    [700, 640], [840, 580], [880, 440], [960, 330], [1080, 300], [1260, 300],
  ]],
  water: [
    // cooling-water pool
    rect(290, 560, 440, 690),
  ],
  blocked: [
    // main lava channel from the north to the junction
    strip([[770, -90], [765, 40], [735, 150], [725, 260], [750, 360], [770, 430]], [30, 32, 34, 34, 32, 30]),
    // south arm (crossed by a gangway)
    strip([[770, 430], [700, 500], [650, 580], [638, 680], [650, 810]], [28, 28, 28, 28, 28]),
    // east arm (crossed by a gangway)
    strip([[770, 430], [870, 500], [1000, 525], [1130, 560], [1290, 580]], [28, 28, 30, 30, 30]),
    // lava pool in the south-west
    blob(130, 590, 72, 56, { seed: 6, wob: 0.14 }),
  ],
  obstacles: [
    { id: 'tank-1', kind: 'tank', x: 400, y: 400, radius: 30, blocksLOS: true, removeCost: 800 },
    { id: 'tank-2', kind: 'tank', x: 1100, y: 440, radius: 28, blocksLOS: true, removeCost: 800 },
    { id: 'stack', kind: 'smokestack', x: 1000, y: 150, radius: 32, blocksLOS: true, removeCost: 0 },
    { id: 'pipes-1', kind: 'pipes', x: 620, y: 130, radius: 24, blocksLOS: true, removeCost: 600 },
    { id: 'crates-1', kind: 'crates', x: 300, y: 110, radius: 18, blocksLOS: false, removeCost: 200 },
    { id: 'boiler', kind: 'boiler', x: 90, y: 200, radius: 30, blocksLOS: true, removeCost: 0 },
    { id: 'barrels-1', kind: 'barrels', x: 960, y: 640, radius: 18, blocksLOS: false, removeCost: 250 },
    { id: 'pipes-2', kind: 'pipes', x: 1150, y: 120, radius: 22, blocksLOS: true, removeCost: 500 },
  ],
  props: [
    { kind: 'bridge', x: 640, y: 628, rot: 0.3 },
    { kind: 'bridge', x: 862, y: 500, rot: -1.35 },
    { kind: 'pipe', x: 200, y: 450, rot: 0, scale: 1.4 },
    { kind: 'pipe', x: 460, y: 50, rot: 0, scale: 1.6 },
    { kind: 'pipe', x: 1180, y: 200, rot: 1.57, scale: 1.2 },
    { kind: 'pipe', x: 860, y: 260, rot: 1.57, scale: 1.1 },
    { kind: 'pipe', x: 470, y: 690, rot: 0, scale: 1.2 },
    { kind: 'barrel', x: 40, y: 290 },
    { kind: 'barrel', x: 56, y: 300 },
    { kind: 'barrel', x: 640, y: 290 },
    { kind: 'barrel', x: 1040, y: 380 },
    { kind: 'crate', x: 340, y: 300 },
    { kind: 'crate', x: 200, y: 160, rot: 0.3 },
    { kind: 'crate', x: 1180, y: 660 },
    { kind: 'crate', x: 860, y: 660, rot: 0.5 },
    { kind: 'vent', x: 490, y: 360 },
    { kind: 'vent', x: 1020, y: 240 },
    { kind: 'vent', x: 230, y: 690 },
    { kind: 'rock', x: 30, y: 460, scale: 1.1 },
    { kind: 'rock', x: 760, y: 690, scale: 0.9 },
    { kind: 'rock', x: 1190, y: 380, scale: 0.8 },
    { kind: 'rock', x: 880, y: 30, scale: 1 },
    { kind: 'lamp', x: 140, y: 420 },
    { kind: 'lamp', x: 450, y: 160 },
    { kind: 'lamp', x: 1020, y: 360 },
    { kind: 'lamp', x: 620, y: 470 },
    { kind: 'gear', x: 560, y: 50, scale: 1.2 },
    { kind: 'gear', x: 940, y: 700 },
    { kind: 'cart', x: 330, y: 470, rot: 1.57 },
  ],
  ambient: ['embers', 'smoke'],
  palette: [0x5a4f4c, 0x4a403e, 0x8c8f96],
};
