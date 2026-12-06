// Seeded deterministic RNG (sfc32). The ONLY source of randomness in the sim.
export class Rng {
  private a: number; private b: number; private c: number; private d: number;
  constructor(seed: number) {
    this.a = 0x9e3779b9; this.b = 0x243f6a88; this.c = 0xb7e15162; this.d = seed >>> 0;
    for (let i = 0; i < 15; i++) this.nextU32();
  }
  nextU32(): number {
    let t = (this.a + this.b) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.d = (this.d + 1) | 0;
    t = (t + this.d) | 0;
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }
  /** Float in [0,1). */
  next(): number { return this.nextU32() / 4294967296; }
  /** Integer in [0, n). */
  int(n: number): number { return Math.floor(this.next() * n); }
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  state(): number[] { return [this.a, this.b, this.c, this.d]; }
  setState(s: number[]) { [this.a, this.b, this.c, this.d] = s; }
}

/** Deterministic trig via precomputed table (identical across JS engines). 4096 steps per turn. */
const TRIG_N = 4096;
const SIN = new Float64Array(TRIG_N);
{
  // Build with a Taylor-series-free method: rotate a unit vector by a fixed small angle using exact constants,
  // re-normalising every step. Deterministic because only + - * / sqrt are used.
  const c = 0.9999988234517019; // cos(2*pi/4096)
  const s = 0.0015339801862847655; // sin(2*pi/4096)
  let x = 1, y = 0;
  for (let i = 0; i < TRIG_N; i++) {
    SIN[i] = y;
    const nx = x * c - y * s; const ny = x * s + y * c;
    const len = Math.sqrt(nx * nx + ny * ny);
    x = nx / len; y = ny / len;
  }
}
const TWO_PI = 6.283185307179586;
export function dsin(a: number): number {
  let i = Math.round((a / TWO_PI) * TRIG_N) % TRIG_N;
  if (i < 0) i += TRIG_N;
  return SIN[i];
}
export function dcos(a: number): number { return dsin(a + TWO_PI / 4); }
/** Deterministic atan2 approximation (max err ~1e-5 rad) using only arithmetic. */
export function datan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const ax = Math.abs(x), ay = Math.abs(y);
  const a = Math.min(ax, ay) / Math.max(ax, ay);
  const s = a * a;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = 1.5707963267948966 - r;
  if (x < 0) r = 3.141592653589793 - r;
  if (y < 0) r = -r;
  return r;
}
