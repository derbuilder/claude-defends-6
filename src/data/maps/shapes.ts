// Deterministic shape helpers for map data. All outputs are rounded to integers so
// the resulting polygons are identical on every JS engine (sin/cos results are only
// used before rounding, effectively acting as a precomputed table).
import type { Vec2 } from '../../sim/types';

/** Wobbly ellipse polygon (n vertices). */
export function blob(cx: number, cy: number, rx: number, ry: number, opts: { n?: number; wob?: number; seed?: number; rot?: number } = {}): Vec2[] {
  const n = opts.n ?? 22, wob = opts.wob ?? 0.1, seed = opts.seed ?? 1, rot = opts.rot ?? 0;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + wob * (0.6 * Math.sin(a * 3 + seed) + 0.4 * Math.sin(a * 5 + seed * 2.3));
    const x = Math.cos(a) * rx * r, y = Math.sin(a) * ry * r;
    out.push([Math.round(cx + x * cr - y * sr), Math.round(cy + x * sr + y * cr)]);
  }
  return out;
}

/** Axis-aligned rectangle. */
export function rect(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/**
 * A strip polygon of half-width `hw` around a polyline (used for rivers / channels).
 * Corners are mitred (clamped). Vertices rounded.
 */
export function strip(line: Vec2[], hw: number | number[]): Vec2[] {
  const left: Vec2[] = [], right: Vec2[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= l; dy /= l;
    const w = Array.isArray(hw) ? hw[Math.min(hw.length - 1, i)] : hw;
    left.push([Math.round(line[i][0] - dy * w), Math.round(line[i][1] + dx * w)]);
    right.push([Math.round(line[i][0] + dy * w), Math.round(line[i][1] - dx * w)]);
  }
  return left.concat(right.reverse());
}

/**
 * Fills the outside of a rounded island corner. (x, y) is the square corner, (dx, dy) (each ±1)
 * points into the island, r is the rounding radius. Returns a polygon covering the corner
 * region outside the quarter circle.
 */
export function cornerFill(x: number, y: number, dx: number, dy: number, r: number, n = 6): Vec2[] {
  const out: Vec2[] = [[x - dx * 30, y - dy * 30], [x + dx * r, y - dy * 30]];
  const cx = x + dx * r, cy = y + dy * r;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * (Math.PI / 2);
    out.push([Math.round(cx - dx * r * Math.sin(t)), Math.round(cy - dy * r * Math.cos(t))]);
  }
  out.push([x - dx * 30, y + dy * r]);
  return out;
}
