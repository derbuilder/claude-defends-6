// Tiny raster helper for audit images (pngjs).
import { PNG } from 'pngjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type RGB = [number, number, number];

export class Raster {
  readonly png: PNG;
  constructor(readonly w: number, readonly h: number, bg: RGB = [0, 0, 0]) {
    this.png = new PNG({ width: w, height: h });
    this.fillRect(0, 0, w, h, bg);
  }
  set(x: number, y: number, c: RGB, a = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, d = this.png.data;
    if (a >= 1) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
    else { d[i] = d[i] * (1 - a) + c[0] * a; d[i + 1] = d[i + 1] * (1 - a) + c[1] * a; d[i + 2] = d[i + 2] * (1 - a) + c[2] * a; }
    d[i + 3] = 255;
  }
  fillRect(x0: number, y0: number, w: number, h: number, c: RGB) {
    for (let y = Math.max(0, y0); y < Math.min(this.h, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(this.w, x0 + w); x++) this.set(x, y, c);
  }
  /** Thick line (round brush). */
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, width = 1) {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(len * 2)), r = width / 2;
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
      if (r <= 0.5) this.set(x, y, c);
      else for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r) this.set(x + dx, y + dy, c);
    }
  }
  polyline(pts: [number, number][], c: RGB, width = 1, closed = false) {
    for (let i = 0; i + 1 < pts.length; i++) this.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], c, width);
    if (closed && pts.length > 2) this.line(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], c, width);
  }
  circle(cx: number, cy: number, r: number, c: RGB, width = 1) {
    const n = Math.max(16, Math.ceil(r * 6));
    let px = cx + r, py = cy;
    for (let k = 1; k <= n; k++) { const a = (k / n) * Math.PI * 2; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; this.line(px, py, x, y, c, width); px = x; py = y; }
  }
  save(path: string) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, PNG.sync.write(this.png)); }
}
