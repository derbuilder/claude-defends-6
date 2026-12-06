// Renders 3D model portraits to data URLs (owner: lead). Uses the main renderer with an offscreen target.
import * as THREE from 'three';
import type { DefenderDef, HeroDef } from '../sim/types';
import { buildDefenderModel, buildHeroModel } from './models';
import { modelMaterial, outlineMaterial, outlineGeometry } from './renderer';

export class IconFactory {
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  private target: THREE.WebGLRenderTarget;
  private canvas = document.createElement('canvas');
  private cache = new Map<string, string>();
  private mesh: THREE.Mesh; private outline: THREE.Mesh;
  constructor(private gl: THREE.WebGLRenderer, private size = 128) {
    this.target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.canvas.width = this.canvas.height = size;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x886644, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-1, 2, 1.5); this.scene.add(sun);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), modelMaterial());
    this.outline = new THREE.Mesh(new THREE.BufferGeometry(), outlineMaterial());
    this.scene.add(this.mesh, this.outline);
  }
  private shoot(geo: THREE.BufferGeometry, key: string): string {
    const hit = this.cache.get(key); if (hit) return hit;
    this.mesh.geometry = geo; this.outline.geometry = outlineGeometry(geo);
    geo.computeBoundingBox();
    const bb = geo.boundingBox!; const c = bb.getCenter(new THREE.Vector3()); const s = bb.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.y, s.z) * 0.62;
    this.mesh.rotation.y = this.outline.rotation.y = -0.6;
    this.cam.left = -r; this.cam.right = r; this.cam.top = r; this.cam.bottom = -r; this.cam.updateProjectionMatrix();
    this.cam.position.set(c.x + r * 1.2, c.y + r * 1.4, c.z + r * 2.6); this.cam.lookAt(c.x, c.y, c.z);
    const prevTarget = this.gl.getRenderTarget(); const prevClear = this.gl.getClearAlpha();
    this.gl.setRenderTarget(this.target); this.gl.setClearColor(0x000000, 0); this.gl.clear();
    this.gl.render(this.scene, this.cam);
    const px = new Uint8Array(this.size * this.size * 4);
    this.gl.readRenderTargetPixels(this.target, 0, 0, this.size, this.size, px);
    this.gl.setRenderTarget(prevTarget); this.gl.setClearAlpha(prevClear);
    const ctx = this.canvas.getContext('2d')!;
    const img = ctx.createImageData(this.size, this.size);
    for (let y = 0; y < this.size; y++) img.data.set(px.subarray((this.size - 1 - y) * this.size * 4, (this.size - y) * this.size * 4), y * this.size * 4);
    ctx.putImageData(img, 0, 0);
    const url = this.canvas.toDataURL('image/png');
    this.outline.geometry.dispose();
    this.cache.set(key, url);
    return url;
  }
  defender(def: DefenderDef): string { const m = buildDefenderModel(def.id, def.radius, def.palette, [0, 0, 0], []); const u = this.shoot(m.geometry, 'd:' + def.id); m.geometry.dispose(); return u; }
  hero(hero: HeroDef, skin: number): string { const pal = hero.skins[skin]?.palette ?? hero.skins[0].palette; const m = buildHeroModel(hero.id, hero.radius, pal, 1); const u = this.shoot(m.geometry, `h:${hero.id}:${skin}`); m.geometry.dispose(); return u; }
}
