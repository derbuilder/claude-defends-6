// Renderer core (owner: lead): WebGL renderer, tilted orthographic camera, lights, shadows, outline material, picking.
import * as THREE from 'three';
import { MAP_W, MAP_H } from '../sim/types';

export type Quality = 'low' | 'medium' | 'high';

const ELEVATION = (58 * Math.PI) / 180;

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly world = new THREE.Group(); // map scene
  readonly dynamic = new THREE.Group(); // balloons, defenders, projectiles, effects
  quality: Quality;
  private ray = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private tmpV = new THREE.Vector3();
  width = 1; height = 1;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x9fd8f0);
    this.camera = new THREE.OrthographicCamera(-600, 600, 360, -360, 1, 4000);
    this.hemi = new THREE.HemisphereLight(0xdff3ff, 0x6a5a40, 1.35);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sun.position.set(MAP_W / 2 - 420, 900, MAP_H / 2 - 520);
    this.sun.target.position.set(MAP_W / 2, 0, MAP_H / 2);
    const sc = this.sun.shadow.camera;
    sc.left = -900; sc.right = 900; sc.top = 700; sc.bottom = -700; sc.near = 100; sc.far = 2400;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.6; this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.world, this.dynamic);
    this.setQuality(quality);
  }

  setQuality(q: Quality) {
    this.quality = q;
    const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1);
    this.gl.setPixelRatio(dpr);
    this.gl.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    this.resize(this.width, this.height);
  }

  /** Size the drawing buffer and fit the whole map (plus margin) into the view. */
  resize(w: number, h: number) {
    this.width = Math.max(1, w); this.height = Math.max(1, h);
    this.gl.setSize(this.width, this.height, false);
    const margin = 18;
    const needW = MAP_W + margin * 2;
    const needH = (MAP_H + margin * 2) * Math.sin(ELEVATION) + 40 * Math.cos(ELEVATION);
    const aspect = this.width / this.height;
    let fw = needW, fh = needW / aspect;
    if (fh < needH) { fh = needH; fw = fh * aspect; }
    const cam = this.camera;
    cam.left = -fw / 2; cam.right = fw / 2; cam.top = fh / 2; cam.bottom = -fh / 2;
    const cx = MAP_W / 2, cz = MAP_H / 2;
    const dist = 1600;
    cam.position.set(cx, Math.sin(ELEVATION) * dist, cz + Math.cos(ELEVATION) * dist);
    cam.lookAt(cx, 0, cz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** CSS pixel (relative to canvas) → sim world coords on the ground plane. */
  screenToWorld(px: number, py: number): { x: number; y: number } {
    const ndc = new THREE.Vector2((px / this.width) * 2 - 1, -(py / this.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(this.ground, this.tmpV);
    if (!hit) return { x: -9999, y: -9999 };
    return { x: hit.x, y: hit.z };
  }

  /** Sim world coords (+height) → CSS pixel relative to canvas. */
  worldToScreen(x: number, y: number, h = 0): { x: number; y: number } {
    const v = this.tmpV.set(x, h, y).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  /** Pixels per world unit (horizontal) — used for UI sizing. */
  pxPerUnit(): number { return this.width / (this.camera.right - this.camera.left); }

  render() { this.gl.render(this.scene, this.camera); }

  /** Compile every material currently in the scene so no shader compiles mid-game. */
  precompile() { this.gl.compile(this.scene, this.camera); }
}

// ---------------------------------------------------------------------------
// Shared materials
// ---------------------------------------------------------------------------
let outlineMat: THREE.MeshBasicMaterial | null = null;
/** Inverted-hull outline material: pushes vertices along their normal; renders back faces in dark ink. */
export function outlineMaterial(width = 0.9): THREE.MeshBasicMaterial {
  if (outlineMat) return outlineMat;
  const m = new THREE.MeshBasicMaterial({ color: 0x1b1420, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOutline = { value: width };
    sh.vertexShader = 'uniform float uOutline;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * uOutline;');
  };
  m.customProgramCacheKey = () => 'pf-outline';
  outlineMat = m;
  return m;
}

/** Outline that scales with instance size (for unit-sized instanced geometry such as balloons). */
export function outlineMaterialRelative(frac: number, key: string): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0x1b1420, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${frac.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => 'pf-outline-rel-' + key;
  return m;
}

let modelMat: THREE.MeshStandardMaterial | null = null;
export function modelMaterial(): THREE.MeshStandardMaterial {
  if (!modelMat) modelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05, flatShading: false });
  return modelMat;
}

/** Make a smooth-normal copy of a geometry for inverted-hull outlines (avoids cracks on flat-shaded parts). */
export function outlineGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', pos);
  // average normals of coincident vertices
  const n = pos.count;
  const map = new Map<string, number[]>();
  const src = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const normals = new Float32Array(n * 3);
  if (src) {
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(pos.getX(i) * 100)},${Math.round(pos.getY(i) * 100)},${Math.round(pos.getZ(i) * 100)}`;
      let acc = map.get(k);
      if (!acc) { acc = [0, 0, 0]; map.set(k, acc); }
      acc[0] += src.getX(i); acc[1] += src.getY(i); acc[2] += src.getZ(i);
    }
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(pos.getX(i) * 100)},${Math.round(pos.getY(i) * 100)},${Math.round(pos.getZ(i) * 100)}`;
      const a = map.get(k)!; const l = Math.hypot(a[0], a[1], a[2]) || 1;
      normals[i * 3] = a[0] / l; normals[i * 3 + 1] = a[1] / l; normals[i * 3 + 2] = a[2] / l;
    }
  }
  o.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (g.index) o.setIndex(g.index);
  o.computeBoundingSphere();
  return o;
}

/**
 * Invisible-but-rendered anchor: shares a geometry's attributes with drawRange 0, so the buffers are uploaded on the
 * first frame and stay resident (and counted by the GPU tracker) — "prebuilt" pools instead of lazy uploads mid-game.
 */
export function residentAnchor(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
  if (geo.index) g.setIndex(geo.index);
  g.setDrawRange(0, 0);
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.renderOrder = -10;
  return m;
}
