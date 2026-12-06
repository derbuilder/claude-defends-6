import type { DefenderDef, MapDef, UpgradeDef, GameConfig } from '../src/sim/types';
import { World, type DataRegistry } from '../src/sim/world';

const up = (name: string, cost: number, effects: UpgradeDef['effects']): UpgradeDef => ({ name, cost, desc: name, icon: 'dart', effects, visual: { part: 'hat_cap' } });

export const TEST_DEF: DefenderDef = {
  id: 'testDart', name: 'Test Dart', category: 'primary', cost: 200, footprint: 'land', radius: 12, camo: false, motion: 'static', hotkey: 'q',
  desc: 'test', flavor: 'test',
  attacks: [{ id: 'main', kind: 'projectile', damage: 1, pierce: 2, rate: 30, range: 150, dmgType: 'sharp', speed: 12, visual: 'dart' }],
  paths: [
    [up('p1', 100, [{ add: { pierce: 1 } }]), up('p2', 200, [{ add: { pierce: 2 } }]), up('p3', 400, [{ add: { damage: 1 } }]), up('p4', 800, [{ add: { damage: 2 } }]), up('p5', 1600, [{ add: { damage: 5 } }])],
    [up('q1', 100, [{ mul: { rate: 0.8 } }]), up('q2', 200, [{ camo: true }]), up('q3', 400, [{ set: { dmgType: 'normal' } }]), up('q4', 800, [{ mul: { rate: 0.5 } }]), up('q5', 1600, [{ add: { count: 2 } }])],
    [up('r1', 100, [{ rangeAdd: 20 }]), up('r2', 200, [{ add: { speed: 4 } }]), up('r3', 400, [{ add: { pierce: 3 } }]), up('r4', 800, [{ add: { damage: 3 } }]), up('r5', 1600, [{ add: { damage: 10 } }])],
  ],
  targetModes: ['first', 'last', 'close', 'strong'], palette: [0x7a4a2a, 0x3355aa, 0xffcc00],
};

export const TEST_MAP: MapDef = {
  id: 'test', name: 'Test Strip', difficulty: 'beginner', theme: 'park',
  tracks: [[[-60, 360], [300, 360], [600, 360], [900, 360], [1260, 360]]],
  trackWidth: 22, water: [[[100, 560], [400, 560], [400, 700], [100, 700]]], blocked: [], obstacles: [
    { id: 'rock1', kind: 'rock', x: 600, y: 200, radius: 30, blocksLOS: true, removeCost: 300 },
  ], props: [], ambient: [], palette: [0x55aa44, 0x66bb55, 0xaa8855], desc: 'test',
};

export const TEST_DATA: DataRegistry = { defenders: { testDart: TEST_DEF }, heroes: {}, maps: { test: TEST_MAP } };

export function testWorld(over: Partial<GameConfig> = {}): World {
  return new World({ mapId: 'test', difficulty: 'steady', mode: 'standard', seed: 1234, ...over }, TEST_DATA);
}
