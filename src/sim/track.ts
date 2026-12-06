// Track geometry: Catmull-Rom smoothed, resampled at a fixed step for O(1) lookup.
import type { Vec2 } from './types';

export const TRACK_STEP = 2; // world units between samples

export class Track {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly angles: Float64Array;
  readonly length: number;
  readonly count: number;

  constructor(control: Vec2[]) {
    const dense = smooth(control, 12);
    // cumulative length of dense polyline
    const cum = [0];
    for (let i = 1; i < dense.length; i++) {
      const dx = dense[i][0] - dense[i - 1][0], dy = dense[i][1] - dense[i - 1][1];
      cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    const total = cum[cum.length - 1];
    const n = Math.floor(total / TRACK_STEP) + 1;
    this.xs = new Float64Array(n); this.ys = new Float64Array(n); this.angles = new Float64Array(n);
    let seg = 0;
    for (let i = 0; i < n; i++) {
      const d = i * TRACK_STEP;
      while (seg < cum.length - 2 && cum[seg + 1] < d) seg++;
      const l = cum[seg + 1] - cum[seg];
      const t = l > 0 ? (d - cum[seg]) / l : 0;
      this.xs[i] = dense[seg][0] + (dense[seg + 1][0] - dense[seg][0]) * t;
      this.ys[i] = dense[seg][1] + (dense[seg + 1][1] - dense[seg][1]) * t;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      this.angles[i] = Math.atan2(this.ys[b] - this.ys[a], this.xs[b] - this.xs[a]); // render-only use
    }
    this.count = n;
    this.length = (n - 1) * TRACK_STEP;
  }

  /** Position at distance d (clamped). Linear interpolation between samples. */
  x(d: number): number { const f = d / TRACK_STEP; let i = Math.floor(f); if (i < 0) return this.xs[0]; if (i >= this.count - 1) return this.xs[this.count - 1]; return this.xs[i] + (this.xs[i + 1] - this.xs[i]) * (f - i); }
  y(d: number): number { const f = d / TRACK_STEP; let i = Math.floor(f); if (i < 0) return this.ys[0]; if (i >= this.count - 1) return this.ys[this.count - 1]; return this.ys[i] + (this.ys[i + 1] - this.ys[i]) * (f - i); }
  angle(d: number): number { let i = Math.round(d / TRACK_STEP); if (i < 0) i = 0; if (i >= this.count) i = this.count - 1; return this.angles[i]; }

  /** Min distance from point to the track centreline (sample-based, used for placement). */
  distanceTo(px: number, py: number): number {
    let best = Infinity;
    for (let i = 0; i < this.count; i += 2) {
      const dx = this.xs[i] - px, dy = this.ys[i] - py;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  /** Track distance of the nearest sample to (px,py). */
  nearestDist(px: number, py: number): number {
    let best = Infinity, bi = 0;
    for (let i = 0; i < this.count; i++) {
      const dx = this.xs[i] - px, dy = this.ys[i] - py;
      const d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = i; }
    }
    return bi * TRACK_STEP;
  }
}

/** Centripetal-ish uniform Catmull-Rom through control points. */
export function smooth(pts: Vec2[], sub: number): Vec2[] {
  if (pts.length < 3) return pts.slice();
  const out: Vec2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Point in polygon (even-odd). */
export function pointInPoly(x: number, y: number, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from point to polygon edge. */
export function distToPolyEdge(x: number, y: number, poly: Vec2[]): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    best = Math.min(best, distToSeg(x, y, poly[j][0], poly[j][1], poly[i][0], poly[i][1]));
  }
  return best;
}
export function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = ax + dx * t - px, cy = ay + dy * t - py;
  return Math.sqrt(cx * cx + cy * cy);
}
