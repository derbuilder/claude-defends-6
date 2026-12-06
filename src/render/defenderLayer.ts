// Defenders, heroes, vehicles, range circles, placement ghost, crates (owner: lead).
import * as THREE from 'three';
import type { World, Defender } from '../sim/world';
import type { DefenderDef, HeroDef } from '../sim/types';
import { buildDefenderModel, buildVehicleModel, buildHeroModel, buildProjectileGeometry, type BuiltModel } from './models';
import { modelMaterial, outlineMaterial, residentAnchor } from './renderer';
import { ModelArena } from './modelArena';

interface View {
  id: number; root: THREE.Group; body: THREE.Mesh; outline: THREE.Mesh; key: string; facing: number; recoil: number;
  vehicle: THREE.Group | null; vehicleBody: THREE.Mesh | null; vehicleOutline: THREE.Mesh | null; vehicleKey: string; height: number; muzzle: [number, number, number];
  aura: THREE.Mesh | null; levelGlow: THREE.Mesh | null; bornAt: number;
}

const EMPTY_GEO = new THREE.BufferGeometry();

export class DefenderLayer {
  readonly group = new THREE.Group();
  private views = new Map<number, View>();
  /** All model variants live in one preallocated vertex arena → GPU memory stays flat however many upgrades are bought. */
  readonly arena = new ModelArena((g) => {
    if (this.ghostBody.geometry === g) return true;
    for (const v of this.views.values()) if (v.body.geometry === g || v.outline.geometry === g || v.vehicleBody?.geometry === g || v.vehicleOutline?.geometry === g) return true;
    return false;
  });
  private rangeRing: THREE.Mesh; private rangeDisc: THREE.Mesh; private selRing: THREE.Mesh; private spotMarker: THREE.Mesh;
  private ghost: THREE.Group; private ghostBody: THREE.Mesh; private ghostKey = '';
  private crateMesh: THREE.InstancedMesh;
  private auraGeo = new THREE.RingGeometry(0.92, 1, 64).rotateX(-Math.PI / 2);
  private auraMat = new THREE.MeshBasicMaterial({ color: 0xffe68a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
  private time = 0;
  heroSkin = 0;

  constructor() {
    const ringGeo = new THREE.RingGeometry(0.975, 1, 128).rotateX(-Math.PI / 2);
    this.rangeRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.rangeDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.selRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7af0ff, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.spotMarker = new THREE.Mesh(new THREE.RingGeometry(0.6, 1, 4, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.9, depthWrite: false }));
    for (const m of [this.rangeRing, this.rangeDisc, this.selRing, this.spotMarker]) { m.visible = false; m.renderOrder = 3; this.group.add(m); }
    this.rangeRing.position.y = 1.6; this.rangeDisc.position.y = 1.5; this.selRing.position.y = 1.7; this.spotMarker.position.y = 2;
    this.ghost = new THREE.Group();
    this.ghostBody = new THREE.Mesh(EMPTY_GEO, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.7, roughness: 0.7 }));
    this.ghost.add(this.ghostBody); this.ghost.visible = false; this.group.add(this.ghost);
    const crateGeo = buildProjectileGeometry('crate');
    this.crateMesh = new THREE.InstancedMesh(crateGeo, modelMaterial(), 256);
    this.crateMesh.frustumCulled = false; this.crateMesh.count = 0; this.crateMesh.castShadow = true;
    this.group.add(this.crateMesh);
    // keep the arena buffers referenced from the scene from the start (memory accounting; drawRange 0 → never drawn)
    const anchor = new THREE.BufferGeometry();
    anchor.setAttribute('position', this.arena.pos); anchor.setAttribute('normal', this.arena.nrm); anchor.setAttribute('color', this.arena.col);
    const anchorO = new THREE.BufferGeometry(); anchorO.setAttribute('position', this.arena.pos); anchorO.setAttribute('normal', this.arena.onrm);
    this.group.add(residentAnchor(anchor, modelMaterial()), residentAnchor(anchorO, outlineMaterial()));
  }

  private model(key: string, build: () => BuiltModel) {
    return this.arena.get(key, build);
  }

  defModel(def: DefenderDef, tiers: [number, number, number]) {
    const key = `${def.id}|${tiers.join('')}`;
    return this.model(key, () => buildDefenderModel(def.id, def.radius, def.palette, tiers, partsFor(def, tiers)));
  }
  heroModel(hero: HeroDef, skin: number, level: number) {
    const lv = level >= 20 ? 20 : level >= 10 ? 10 : 1;
    const key = `hero:${hero.id}|${skin}|${lv}`;
    const pal = hero.skins[skin]?.palette ?? hero.skins[0].palette;
    return this.model(key, () => buildHeroModel(hero.id, hero.radius, pal, lv));
  }

  /** Called when the world fires (recoil animation). */
  onFire(defId: number) { const v = this.views.get(defId); if (v) v.recoil = 1; }

  muzzleOf(id: number, world: World): { x: number; y: number; h: number } | null {
    const v = this.views.get(id);
    const d = world.defenderById(id);
    if (!v || !d) return null;
    if (v.vehicle) return { x: d.ex, y: d.ey, h: v.vehicle.position.y };
    return { x: d.x, y: d.y, h: v.muzzle[1] };
  }

  update(world: World, alpha: number, dt: number, selected: number | null) {
    this.time += dt;
    const seen = new Set<number>();
    for (const d of world.defenders) {
      seen.add(d.id);
      let v = this.views.get(d.id);
      const key = d.isHero ? `h${d.level >= 20 ? 20 : d.level >= 10 ? 10 : 1}` : d.tiers.join('');
      if (!v) { v = this.createView(d); this.views.set(d.id, v); }
      if (v.key !== key) this.rebuild(v, d, key);
      this.animate(v, d, dt, alpha);
    }
    for (const [id, v] of this.views) if (!seen.has(id)) { this.group.remove(v.root); if (v.vehicle) this.group.remove(v.vehicle); this.views.delete(id); }
    // selection
    const sel = selected !== null ? world.defenderById(selected) : undefined;
    if (sel) {
      const range = rangeOf(sel);
      this.showRange(sel.x, sel.y, range, true);
      this.selRing.visible = true; this.selRing.position.x = sel.x; this.selRing.position.z = sel.y; this.selRing.scale.setScalar(sel.radius + 5);
      const motion = sel.def?.motion;
      if (motion === 'spot' || (motion === 'heli' && sel.targeting === 'lockSpot')) { this.spotMarker.visible = true; this.spotMarker.position.set(sel.spotX, 2, sel.spotY); this.spotMarker.scale.setScalar(14 + Math.sin(this.time * 6) * 2); this.spotMarker.rotation.y = this.time; }
      else this.spotMarker.visible = false;
    } else if (!this.ghost.visible) { this.rangeRing.visible = false; this.rangeDisc.visible = false; this.selRing.visible = false; this.spotMarker.visible = false; }
    else { this.selRing.visible = false; this.spotMarker.visible = false; }
    // crates
    let n = 0;
    const m4 = new THREE.Matrix4();
    for (const c of world.crates) {
      if (n >= 256) break;
      const bob = Math.sin(this.time * 4 + c.id) * 1.5;
      m4.makeRotationY(c.id * 0.7 + this.time * 0.5).setPosition(c.x, 4 + bob, c.y);
      m4.scale(new THREE.Vector3(1.6, 1.6, 1.6));
      this.crateMesh.setMatrixAt(n++, m4);
    }
    this.crateMesh.count = n; this.crateMesh.instanceMatrix.needsUpdate = true;
  }

  showRange(x: number, y: number, range: number, ok: boolean) {
    const r = Math.min(range, 2400);
    const col = ok ? 0xffffff : 0xff3b30;
    (this.rangeRing.material as THREE.MeshBasicMaterial).color.setHex(col);
    (this.rangeDisc.material as THREE.MeshBasicMaterial).color.setHex(col);
    this.rangeRing.visible = range < 9000; this.rangeDisc.visible = range < 9000;
    this.rangeRing.position.x = x; this.rangeRing.position.z = y; this.rangeRing.scale.setScalar(r);
    this.rangeDisc.position.x = x; this.rangeDisc.position.z = y; this.rangeDisc.scale.setScalar(r);
  }

  /** Placement preview. */
  setGhost(def: DefenderDef | null, hero: HeroDef | null, x: number, y: number, ok: boolean, range: number) {
    if (!def && !hero) { this.ghost.visible = false; this.ghostKey = ''; this.ghostBody.geometry = EMPTY_GEO; return; }
    const key = def ? def.id : 'hero:' + hero!.id;
    if (key !== this.ghostKey) {
      this.ghostKey = key;
      const c = def ? this.defModel(def, [0, 0, 0]) : this.heroModel(hero!, this.heroSkin, 1);
      this.ghostBody.geometry = c.m.geometry;
    }
    this.ghost.visible = true;
    this.ghost.position.set(x, 0, y);
    this.ghost.rotation.y = Math.sin(this.time * 2) * 0.2;
    const mat = this.ghostBody.material as THREE.MeshStandardMaterial;
    mat.color.setHex(ok ? 0xffffff : 0xff6b60);
    this.showRange(x, y, range, ok);
  }
  hideGhost() { this.ghost.visible = false; this.ghostKey = ''; this.ghostBody.geometry = EMPTY_GEO; }

  private createView(d: Defender): View {
    const root = new THREE.Group();
    const body = new THREE.Mesh(EMPTY_GEO, modelMaterial());
    body.castShadow = true; body.receiveShadow = false;
    const outline = new THREE.Mesh(EMPTY_GEO, outlineMaterial());
    root.add(body, outline);
    root.position.set(d.x, 0, d.y);
    this.group.add(root);
    const v: View = { id: d.id, root, body, outline, key: '', facing: 0, recoil: 0, vehicle: null, vehicleBody: null, vehicleOutline: null, vehicleKey: '', height: 20, muzzle: [0, 14, 0], aura: null, levelGlow: null, bornAt: this.time };
    return v;
  }

  private rebuild(v: View, d: Defender, key: string) {
    v.key = key;
    const c = d.isHero && d.hero ? this.heroModel(d.hero, this.heroSkin, d.level) : this.defModel(d.def!, d.tiers);
    v.body.geometry = c.m.geometry; v.outline.geometry = c.outline; v.height = c.m.height; v.muzzle = c.m.muzzle;
    // tier-5 / hero-20 aura ring
    const maxT = Math.max(...d.tiers);
    const wantAura = maxT >= 5 || (d.isHero && d.level >= 20);
    if (wantAura && !v.aura) { v.aura = new THREE.Mesh(this.auraGeo, this.auraMat); v.aura.position.y = 1.8; v.aura.scale.setScalar(d.radius * 1.7); v.root.add(v.aura); }
    const motion = d.def?.motion;
    if (motion === 'orbit' || motion === 'heli') {
      const vkey = `${motion}|${d.tiers.join('')}`;
      if (vkey !== v.vehicleKey) {
        v.vehicleKey = vkey;
        const vc = this.model('veh:' + d.defId + vkey, () => buildVehicleModel(motion === 'orbit' ? 'skyhawk' : 'rotor', d.def!.palette, d.tiers));
        if (!v.vehicle) {
          v.vehicle = new THREE.Group();
          v.vehicleBody = new THREE.Mesh(vc.m.geometry, modelMaterial()); v.vehicleBody.castShadow = true;
          v.vehicleOutline = new THREE.Mesh(vc.outline, outlineMaterial());
          v.vehicle.add(v.vehicleBody, v.vehicleOutline);
          this.group.add(v.vehicle);
        } else { v.vehicleBody!.geometry = vc.m.geometry; v.vehicleOutline!.geometry = vc.outline; }
      }
    }
    v.recoil = 0.6; // little pop on upgrade
  }

  private animate(v: View, d: Defender, dt: number, alpha: number) {
    void alpha;
    const target = -d.angle;
    let diff = target - v.facing; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
    if (!v.vehicle) v.facing += diff * Math.min(1, dt * 14);
    v.recoil = Math.max(0, v.recoil - dt * 6);
    const born = Math.min(1, (this.time - v.bornAt) * 5);
    const squash = 1 + Math.sin(this.time * 2.2 + d.id) * 0.025 - v.recoil * 0.08;
    v.root.rotation.y = v.facing;
    v.root.scale.set(born * (1 + v.recoil * 0.04), born * squash, born * (1 + v.recoil * 0.04));
    if (v.aura) { v.aura.rotation.y = this.time * 0.8; v.aura.scale.setScalar(d.radius * (1.6 + Math.sin(this.time * 3) * 0.08)); }
    if (v.vehicle) {
      const h = d.def?.motion === 'orbit' ? 95 : 62;
      v.vehicle.position.set(d.ex, h + Math.sin(this.time * 2 + d.id) * 2, d.ey);
      let vd = -d.angle - v.vehicle.rotation.y; while (vd > Math.PI) vd -= Math.PI * 2; while (vd < -Math.PI) vd += Math.PI * 2;
      v.vehicle.rotation.y += vd * Math.min(1, dt * 8);
      v.vehicle.rotation.z = d.def?.motion === 'orbit' ? 0.35 : Math.sin(this.time * 3) * 0.05;
    }
  }

  viewCount() { return this.views.size; }
}

export function rangeOf(d: Defender): number {
  let r = 0;
  for (const a of d.stats.attacks) if (a.kind !== 'income' && a.range < 9000) r = Math.max(r, a.range);
  if (d.stats.buff) r = Math.max(r, d.stats.buff.range);
  return r || 9999;
}

/** Accessory parts of purchased upgrades. */
export function partsFor(def: DefenderDef, tiers: [number, number, number]) {
  const parts: { part: string; color?: number; path: number; tier: number }[] = [];
  for (let p = 0; p < 3; p++) for (let t = 1; t <= tiers[p]; t++) { const u = def.paths[p][t - 1]; parts.push({ part: u.visual.part, color: u.visual.color, path: p, tier: t }); }
  return parts;
}
