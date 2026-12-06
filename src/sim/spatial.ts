// Uniform grid spatial hash for balloons (rebuilt every tick). Deterministic insertion order.
export const CELL = 48;
const GW = Math.ceil(1600 / CELL) + 2; // covers -200..1400
const GH = Math.ceil(1120 / CELL) + 2; // covers -200..920
const OX = 200, OY = 200;

export class Grid<T extends { x: number; y: number }> {
  /** Raw linked-list storage — read-only for hot loops (see bounds()). */
  heads = new Int32Array(GW * GH).fill(-1);
  next: Int32Array = new Int32Array(4096);
  items: T[] = [];
  bx0 = 0; bx1 = 0; by0 = 0; by1 = 0;
  static readonly W = GW;
  private count = 0;

  clear() { this.heads.fill(-1); this.count = 0; }
  private cellOf(x: number, y: number): number {
    let cx = Math.floor((x + OX) / CELL), cy = Math.floor((y + OY) / CELL);
    if (cx < 0) cx = 0; else if (cx >= GW) cx = GW - 1;
    if (cy < 0) cy = 0; else if (cy >= GH) cy = GH - 1;
    return cy * GW + cx;
  }
  insert(item: T) {
    if (this.count >= this.next.length) {
      const n = new Int32Array(this.next.length * 2); n.set(this.next); this.next = n;
    }
    const c = this.cellOf(item.x, item.y);
    const i = this.count++;
    this.items[i] = item;
    // append to the END of the cell list to keep insertion order (deterministic iteration)
    this.next[i] = -1;
    if (this.heads[c] === -1) { this.heads[c] = i; this.tails[c] = i; }
    else { this.next[this.tails[c]] = i; this.tails[c] = i; }
  }
  private tails = new Int32Array(GW * GH);

  /** Compute the clamped cell range overlapping the circle bbox into bx0..by1 (for closure-free inline iteration). */
  bounds(x: number, y: number, r: number): void {
    let x0 = Math.floor((x - r + OX) / CELL), x1 = Math.floor((x + r + OX) / CELL);
    let y0 = Math.floor((y - r + OY) / CELL), y1 = Math.floor((y + r + OY) / CELL);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= GW) x1 = GW - 1; if (y1 >= GH) y1 = GH - 1;
    this.bx0 = x0; this.bx1 = x1; this.by0 = y0; this.by1 = y1;
  }

  /** Push every item in cells overlapping the circle bbox into out (no closures). */
  collect(x: number, y: number, r: number, out: T[]): void {
    let x0 = Math.floor((x - r + OX) / CELL), x1 = Math.floor((x + r + OX) / CELL);
    let y0 = Math.floor((y - r + OY) / CELL), y1 = Math.floor((y + r + OY) / CELL);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= GW) x1 = GW - 1; if (y1 >= GH) y1 = GH - 1;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        let i = this.heads[cy * GW + cx];
        while (i !== -1) { out.push(this.items[i]); i = this.next[i]; }
      }
    }
  }

  /** Calls fn for every item whose cell overlaps the circle bbox. Return true from fn to stop early. */
  query(x: number, y: number, r: number, fn: (item: T) => boolean | void): void {
    let x0 = Math.floor((x - r + OX) / CELL), x1 = Math.floor((x + r + OX) / CELL);
    let y0 = Math.floor((y - r + OY) / CELL), y1 = Math.floor((y + r + OY) / CELL);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= GW) x1 = GW - 1; if (y1 >= GH) y1 = GH - 1;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        let i = this.heads[cy * GW + cx];
        while (i !== -1) { if (fn(this.items[i])) return; i = this.next[i]; }
      }
    }
  }
}
