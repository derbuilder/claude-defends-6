/**
 * Popfront procedural audio toolkit + original music.
 *
 * Everything here is synthesized with the Web Audio API: no samples, no external assets.
 * The first half of the file is a tiny synth toolkit (`Synth`) shared by the SFX renderer in
 * `audio.ts`; the second half is a small step sequencer plus the four original tracks, written
 * as note data, rendered into seamless loops with an OfflineAudioContext.
 */

export type MusicTrack = 'menu' | 'calm' | 'intense' | 'boss';
export const MUSIC_TRACKS: readonly MusicTrack[] = ['menu', 'calm', 'intense', 'boss'];

// ---------------------------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------------------------

/** Smallest value used as an exponential-ramp target (exponential ramps cannot reach 0). */
export const EPS = 1e-4;

/** Clamp `v` to [lo, hi]; non-finite input yields `fallback`. Every scheduled param goes through this. */
export function fin(v: number | undefined, lo: number, hi: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : v > hi ? hi : v;
}

/** MIDI note number to frequency in Hz. */
export function mtof(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/** Deterministic PRNG (mulberry32) so renders are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

let yieldChannel: MessageChannel | null = null;
const yieldQueue: Array<() => void> = [];

/**
 * Give the main thread back to the browser. Uses a MessageChannel (not throttled in background
 * tabs like setTimeout) when available.
 */
export function yieldToMain(): Promise<void> {
  if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
  if (!yieldChannel) {
    yieldChannel = new MessageChannel();
    yieldChannel.port1.onmessage = () => {
      const next = yieldQueue.shift();
      if (next) next();
    };
  }
  const ch = yieldChannel;
  return new Promise((r) => {
    yieldQueue.push(r);
    ch.port2.postMessage(0);
  });
}

/** Cooperative time slicing: call `await budget.tick()` inside loops to stay under `ms` per slice. */
export class TimeBudget {
  private start = nowMs();
  private readonly ms: number;
  constructor(ms = 6) {
    this.ms = ms;
  }
  get spent(): boolean {
    return nowMs() - this.start > this.ms;
  }
  async tick(): Promise<void> {
    if (!this.spent) return;
    await yieldToMain();
    this.start = nowMs();
  }
}

// ---------------------------------------------------------------------------------------------
// Synth toolkit
// ---------------------------------------------------------------------------------------------

export type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle';

export interface EnvSpec {
  /** attack (s) */ a?: number;
  /** hold at peak (s) */ hold?: number;
  /** decay (s): to silence if `s` is 0 (percussive), otherwise to the sustain level */ d?: number;
  /** sustain level, fraction of peak. 0 = percussive envelope */ s?: number;
  /** release (s), only used when s > 0 */ r?: number;
}

export interface FilterSpec {
  type: BiquadFilterType;
  f: number;
  /** Q (for lowpass/highpass this is the resonance in dB, per the Web Audio spec) */
  q?: number;
  /** exponential frequency ramps: [freq, time offset from note start] */
  to?: Array<[number, number]>;
  gain?: number;
}

export interface ToneSpec extends EnvSpec {
  /** start time relative to the synth's t0 */ t?: number;
  f: number;
  wave?: Wave;
  /** glide target and time (exponential) */ f2?: number;
  glide?: number;
  /** additional exponential pitch points [freq, time offset] (after f2) */ slide?: Array<[number, number]>;
  /** sustain duration (s) for envelopes with s > 0 */ dur?: number;
  gain?: number;
  detune?: number;
  /** unison voices: detune in cents for each oscillator (all share filter + envelope) */ unison?: number[];
  filter?: FilterSpec | FilterSpec[];
  /** vibrato [rate Hz, depth cents, delay s] */ vib?: [number, number, number?];
}

export interface NoiseSpec extends EnvSpec {
  t?: number;
  dur?: number;
  gain?: number;
  filter?: FilterSpec | FilterSpec[];
  /** playback rate of the noise buffer (lower = darker/grainier) */ rate?: number;
}

export interface FmSpec extends ToneSpec {
  /** modulator frequency ratio */ ratio: number;
  /** modulation index at note start (in multiples of the modulator frequency) */ index: number;
  index2?: number;
  indexTime?: number;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

/**
 * Minimal voice builder on top of any BaseAudioContext. All methods schedule nodes into `out` and
 * return the time at which the sound ends (absolute context time).
 */
export class Synth {
  readonly ctx: BaseAudioContext;
  readonly out: AudioNode;
  readonly t0: number;
  private readonly nyq: number;
  private readonly rng: () => number;

  constructor(ctx: BaseAudioContext, out: AudioNode, t0 = 0, seed = 1) {
    this.ctx = ctx;
    this.out = out;
    this.t0 = fin(t0, 0, 1e6, 0);
    this.nyq = ctx.sampleRate / 2;
    this.rng = mulberry32(seed);
  }

  /** Absolute start time for a relative offset. */
  at(t: number | undefined): number {
    return this.t0 + fin(t, 0, 1e5, 0);
  }

  private hz(f: number): number {
    return fin(f, 1, this.nyq * 0.97, 440);
  }

  /** Schedules an envelope on `p` (which should start at 0). Returns end time. */
  envelope(p: AudioParam, t: number, peak: number, dur: number, e: EnvSpec): number {
    const a = fin(e.a, 0.0005, 10, 0.004);
    const hold = fin(e.hold, 0, 10, 0);
    const d = fin(e.d, 0.002, 20, 0.2);
    const s = fin(e.s, 0, 1, 0);
    const r = fin(e.r, 0.002, 20, 0.04);
    const pk = fin(peak, 0, 8, 0);
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(pk, t + a);
    let tt = t + a;
    if (hold > 0) {
      tt += hold;
      p.setValueAtTime(pk, tt);
    }
    if (s <= 0 || pk <= 0) {
      const end = tt + d;
      p.exponentialRampToValueAtTime(EPS, end);
      p.linearRampToValueAtTime(0, end + 0.004);
      return end + 0.004;
    }
    const sv = Math.max(EPS, pk * s);
    const tD = tt + d;
    p.exponentialRampToValueAtTime(sv, tD);
    const tR = Math.max(tD, t + fin(dur, 0, 600, 0));
    if (tR > tD) p.setValueAtTime(sv, tR);
    p.exponentialRampToValueAtTime(EPS, tR + r);
    p.linearRampToValueAtTime(0, tR + r + 0.004);
    return tR + r + 0.004;
  }

  private pitch(p: AudioParam, t: number, o: ToneSpec, mul: number): void {
    p.setValueAtTime(this.hz(o.f * mul), t);
    let last = t;
    if (o.f2 !== undefined) {
      last = t + fin(o.glide, 0.001, 30, 0.1);
      p.exponentialRampToValueAtTime(this.hz(o.f2 * mul), last);
    }
    if (o.slide) {
      for (const [f, dt] of o.slide) {
        const tt = Math.max(last + 0.0005, t + fin(dt, 0.001, 30, 0.1));
        p.exponentialRampToValueAtTime(this.hz(f * mul), tt);
        last = tt;
      }
    }
  }

  makeFilter(spec: FilterSpec, t: number): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = spec.type;
    b.Q.setValueAtTime(fin(spec.q, 0.0001, 30, 1), t);
    b.frequency.setValueAtTime(fin(spec.f, 10, this.nyq * 0.97, 1000), t);
    if (spec.gain !== undefined) b.gain.setValueAtTime(fin(spec.gain, -40, 40, 0), t);
    if (spec.to) {
      let last = t;
      for (const [f, dt] of spec.to) {
        const tt = Math.max(last + 0.0005, t + fin(dt, 0.001, 60, 0.1));
        b.frequency.exponentialRampToValueAtTime(fin(f, 10, this.nyq * 0.97, 1000), tt);
        last = tt;
      }
    }
    return b;
  }

  /** Connects src → [filters...] → dest. */
  private chain(src: AudioNode, spec: FilterSpec | FilterSpec[] | undefined, t: number, dest: AudioNode): void {
    const specs = spec === undefined ? [] : Array.isArray(spec) ? spec : [spec];
    let node: AudioNode = src;
    for (const sp of specs) {
      const f = this.makeFilter(sp, t);
      node.connect(f);
      node = f;
    }
    node.connect(dest);
  }

  private vibrato(target: AudioParam, t: number, end: number, vib: [number, number, number?]): void {
    const lfo = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    lfo.frequency.value = fin(vib[0], 0.1, 60, 5);
    const start = t + fin(vib[2], 0, 10, 0);
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(fin(vib[1], 0, 2400, 10), Math.max(start, t) + 0.08);
    lfo.connect(depth);
    depth.connect(target);
    lfo.start(t);
    lfo.stop(end + 0.01);
  }

  /** Oscillator voice (optionally unison) with filter, pitch glide, vibrato and envelope. */
  tone(o: ToneSpec): number {
    const t = this.at(o.t);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    const end = this.envelope(g.gain, t, o.gain ?? 0.5, o.dur ?? 0, o);
    const mix = this.ctx.createGain();
    const detunes = o.unison && o.unison.length > 0 ? o.unison : [0];
    mix.gain.value = 1 / Math.sqrt(detunes.length);
    for (const dc of detunes) {
      const osc = this.ctx.createOscillator();
      osc.type = o.wave ?? 'sine';
      this.pitch(osc.frequency, t, o, 1);
      osc.detune.setValueAtTime(fin((o.detune ?? 0) + dc, -4800, 4800, 0), t);
      if (o.vib) this.vibrato(osc.detune, t, end, o.vib);
      osc.connect(mix);
      osc.start(t);
      osc.stop(end + 0.01);
    }
    this.chain(mix, o.filter, t, g);
    g.connect(this.out);
    return end;
  }

  /** Two-operator FM voice (sine modulator into carrier frequency). Great for bells and metal. */
  fm(o: FmSpec): number {
    const t = this.at(o.t);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    const end = this.envelope(g.gain, t, o.gain ?? 0.5, o.dur ?? 0, o);
    const ratio = fin(o.ratio, 0.01, 32, 1);
    const car = this.ctx.createOscillator();
    car.type = o.wave ?? 'sine';
    this.pitch(car.frequency, t, o, 1);
    const mod = this.ctx.createOscillator();
    this.pitch(mod.frequency, t, o, ratio);
    const modGain = this.ctx.createGain();
    const depth = (ix: number | undefined) => fin(ix, 0, 50, 1) * fin(o.f * ratio, 0, 40000, 0);
    modGain.gain.setValueAtTime(depth(o.index), t);
    modGain.gain.linearRampToValueAtTime(depth(o.index2 ?? o.index), t + fin(o.indexTime, 0.001, 30, end - t));
    mod.connect(modGain);
    modGain.connect(car.frequency);
    this.chain(car, o.filter, t, g);
    g.connect(this.out);
    car.start(t);
    mod.start(t);
    car.stop(end + 0.01);
    mod.stop(end + 0.01);
    return end;
  }

  private noiseBuffer(): AudioBuffer {
    let buf = noiseCache.get(this.ctx);
    if (!buf) {
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      const rnd = mulberry32(0x5eed);
      for (let i = 0; i < len; i++) d[i] = rnd() * 2 - 1;
      noiseCache.set(this.ctx, buf);
    }
    return buf;
  }

  /** Filtered white-noise burst. */
  noise(o: NoiseSpec): number {
    const t = this.at(o.t);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    const end = this.envelope(g.gain, t, o.gain ?? 0.5, o.dur ?? 0, o);
    const src = this.ctx.createBufferSource();
    const buf = this.noiseBuffer();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = fin(o.rate, 0.05, 8, 1);
    this.chain(src, o.filter, t, g);
    g.connect(this.out);
    src.start(t, this.rng() * (buf.duration - 0.1));
    src.stop(end + 0.01);
    return end;
  }
}

// ---------------------------------------------------------------------------------------------
// Music: instruments
// ---------------------------------------------------------------------------------------------

type Instrument = (s: Synth, t: number, midi: number, dur: number, vel: number) => void;

const INSTRUMENTS = {
  // --- pitched ---
  marimba: (s, t, m, _d, v) => {
    const f = mtof(m);
    s.tone({ t, f, wave: 'sine', a: 0.002, d: 0.55, gain: 0.55 * v });
    s.tone({ t, f: f * 3.98, wave: 'sine', a: 0.001, d: 0.06, gain: 0.16 * v });
  },
  bell: (s, t, m, _d, v) => {
    const f = mtof(m);
    s.tone({ t, f, wave: 'sine', a: 0.002, d: 1.1, gain: 0.32 * v });
    s.tone({ t, f: f * 2.76, wave: 'sine', a: 0.001, d: 0.32, gain: 0.12 * v });
    s.tone({ t, f: f * 5.4, wave: 'sine', a: 0.001, d: 0.1, gain: 0.05 * v });
  },
  squareLead: (s, t, m, dur, v) => {
    s.tone({ t, f: mtof(m), wave: 'square', a: 0.008, d: 0.12, s: 0.6, r: 0.09, dur, gain: 0.26 * v, vib: [5.5, 10, 0.18] });
  },
  sawLead: (s, t, m, dur, v) => {
    s.tone({ t, f: mtof(m), wave: 'sawtooth', unison: [-9, 9], a: 0.012, d: 0.2, s: 0.7, r: 0.14, dur, gain: 0.3 * v, vib: [5, 12, 0.22] });
  },
  horn: (s, t, m, dur, v) => {
    const f = mtof(m);
    s.tone({
      t, f, wave: 'sawtooth', unison: [-6, 6], a: 0.03, d: 0.3, s: 0.75, r: 0.18, dur, gain: 0.34 * v,
      filter: { type: 'lowpass', f: 380, q: 2, to: [[2400, 0.08], [1500, 0.5]] }, vib: [4.8, 14, 0.25],
    });
  },
  pluckBass: (s, t, m, dur, v) => {
    const f = mtof(m);
    s.tone({ t, f, wave: 'sawtooth', a: 0.003, d: 0.22, s: 0.3, r: 0.06, dur, gain: 0.32 * v, filter: { type: 'lowpass', f: f * 9, q: 5, to: [[f * 1.6, 0.18]] } });
    s.tone({ t, f, wave: 'sine', a: 0.003, d: 0.3, s: 0.6, r: 0.06, dur, gain: 0.5 * v });
  },
  subBass: (s, t, m, dur, v) => {
    const f = mtof(m);
    s.tone({ t, f, wave: 'sawtooth', a: 0.005, d: 0.1, s: 0.8, r: 0.05, dur, gain: 0.3 * v, filter: { type: 'lowpass', f: 650, q: 3 } });
    s.tone({ t, f, wave: 'sine', a: 0.005, d: 0.1, s: 0.85, r: 0.05, dur, gain: 0.55 * v });
  },
  pad: (s, t, m, dur, v) => {
    s.tone({ t, f: mtof(m), wave: 'sawtooth', unison: [-8, 8], a: 0.35, d: 0.6, s: 0.7, r: 0.7, dur, gain: 0.2 * v });
  },
  stab: (s, t, m, _d, v) => {
    const f = mtof(m);
    s.tone({ t, f, wave: 'triangle', a: 0.002, d: 0.15, gain: 0.3 * v });
    s.tone({ t, f, wave: 'square', a: 0.002, d: 0.09, gain: 0.08 * v });
  },
  brass: (s, t, m, dur, v) => {
    s.tone({
      t, f: mtof(m), wave: 'sawtooth', unison: [-10, 0, 10], a: 0.02, d: 0.25, s: 0.55, r: 0.12, dur, gain: 0.3 * v,
      filter: { type: 'lowpass', f: 300, q: 3, to: [[2600, 0.07], [1100, 0.45]] },
    });
  },
  arpSaw: (s, t, m, _d, v) => {
    s.tone({ t, f: mtof(m), wave: 'sawtooth', a: 0.002, d: 0.17, gain: 0.26 * v, filter: { type: 'lowpass', f: 3600, q: 4, to: [[650, 0.16]] } });
  },
  strings: (s, t, m, dur, v) => {
    s.tone({ t, f: mtof(m), wave: 'sawtooth', unison: [-7, 7], a: 0.006, d: 0.12, s: 0.35, r: 0.08, dur, gain: 0.18 * v });
  },
  // --- drums (midi only used by toms) ---
  kick: (s, t, _m, _d, v) => {
    s.tone({ t, f: 165, f2: 46, glide: 0.09, wave: 'sine', a: 0.001, d: 0.36, gain: 0.95 * v });
    s.tone({ t, f: 1400, f2: 120, glide: 0.015, wave: 'triangle', a: 0.0005, d: 0.02, gain: 0.25 * v });
  },
  snare: (s, t, _m, _d, v) => {
    s.noise({ t, a: 0.001, d: 0.16, gain: 0.5 * v, filter: [{ type: 'highpass', f: 1400 }, { type: 'peaking', f: 4200, q: 1, gain: 5 }] });
    s.tone({ t, f: 205, f2: 165, glide: 0.08, wave: 'triangle', a: 0.001, d: 0.09, gain: 0.4 * v });
  },
  clap: (s, t, _m, _d, v) => {
    const filter: FilterSpec = { type: 'bandpass', f: 1250, q: 1.3 };
    for (let i = 0; i < 3; i++) s.noise({ t: t + i * 0.011, a: 0.0008, d: 0.011, gain: 0.55 * v, filter });
    s.noise({ t: t + 0.03, a: 0.002, d: 0.14, gain: 0.45 * v, filter });
  },
  hat: (s, t, _m, _d, v) => {
    s.noise({ t, a: 0.0008, d: 0.035, gain: 0.32 * v, filter: { type: 'highpass', f: 7200, q: 0.8 } });
  },
  openHat: (s, t, _m, _d, v) => {
    s.noise({ t, a: 0.002, d: 0.22, gain: 0.24 * v, filter: { type: 'highpass', f: 6800, q: 0.8 } });
  },
  shaker: (s, t, _m, _d, v) => {
    s.noise({ t, a: 0.012, d: 0.05, gain: 0.2 * v, filter: { type: 'bandpass', f: 6500, q: 1.4 } });
  },
  rim: (s, t, _m, _d, v) => {
    s.tone({ t, f: 1750, wave: 'sine', a: 0.0008, d: 0.03, gain: 0.3 * v });
    s.noise({ t, a: 0.0008, d: 0.02, gain: 0.25 * v, filter: { type: 'bandpass', f: 2600, q: 2 } });
  },
  tom: (s, t, m, _d, v) => {
    const f = mtof(m);
    s.tone({ t, f, f2: f * 0.62, glide: 0.28, wave: 'sine', a: 0.001, d: 0.38, gain: 0.8 * v });
    s.noise({ t, a: 0.001, d: 0.05, gain: 0.2 * v, filter: { type: 'lowpass', f: 1600 } });
  },
  crash: (s, t, _m, _d, v) => {
    s.noise({ t, a: 0.002, d: 1.4, gain: 0.22 * v, filter: { type: 'highpass', f: 3600 } });
    s.noise({ t, a: 0.002, d: 0.7, gain: 0.12 * v, filter: { type: 'bandpass', f: 7800, q: 0.9 } });
  },
} satisfies Record<string, Instrument>;

export type InstName = keyof typeof INSTRUMENTS;

// ---------------------------------------------------------------------------------------------
// Music: sequencer data model
// ---------------------------------------------------------------------------------------------

/** Pattern strings: 16 chars per bar. 'X' = 1.0, 'x' = 0.8, 'o' = 0.55, 'g' = 0.3 velocity; '-' holds; '.' rests. */
type Pattern = string | string[];

type Part =
  /** Note tokens per bar separated by '|'; tokens: note names ("F#5", "Bb4"), '-' hold, '.' rest. */
  | { kind: 'melody'; inst: InstName; bus: string; notes: string; vel?: number; transpose?: number }
  /** Bass tokens per bar (count must divide 16): R root, 3 third, 5 fifth, 7 seventh, 8 octave, '-' hold, '.' rest. */
  | { kind: 'bass'; inst: InstName; bus: string; pattern: Pattern; low: number; vel?: number }
  /** Whole-chord hits on a rhythm pattern, voiced around `center`. */
  | { kind: 'chords'; inst: InstName; bus: string; rhythm: Pattern; center: number; vel?: number }
  /** Arpeggio over chord tones (2 octaves above the voicing), one note every `every` 16th steps. */
  | { kind: 'arp'; inst: InstName; bus: string; seq: number[]; every: number; center: number; vel?: number; gate?: number }
  /** Unpitched (or fixed-pitch) hits. */
  | { kind: 'drum'; inst: InstName; bus: string; pattern: Pattern; midi?: number; vel?: number };

interface Section {
  bars: number;
  /** One chord per bar, space separated; "Am7,D7" splits a bar in halves. */
  chords: string;
  parts: Part[];
}

interface BusDef {
  gain: number;
  pan?: number;
  lp?: number;
  hp?: number;
  /** reverb send */ rev?: number;
  /** ping-pong echo send */ echo?: number;
}

interface TrackDef {
  bpm: number;
  /** delay of odd 16th steps as a fraction of a step */ swing?: number;
  buses: Record<string, BusDef>;
  sections: Section[];
  seed: number;
}

export interface NoteEvent {
  t: number;
  inst: InstName;
  bus: string;
  midi: number;
  dur: number;
  vel: number;
}

export interface ComposedTrack {
  bpm: number;
  bars: number;
  loopDur: number;
  barDur: number;
  events: NoteEvent[];
}

const rep = (s: string, n: number): string[] => Array.from({ length: n }, () => s);
const EMPTY = '................';

// ---------------------------------------------------------------------------------------------
// Music: the four original tracks
// ---------------------------------------------------------------------------------------------

/** "Balloon Parade" — cheerful, bouncy menu theme in F major. */
const MENU: TrackDef = {
  bpm: 100,
  seed: 11,
  buses: {
    lead: { gain: 0.34, pan: 0.08, lp: 3000, rev: 0.22, echo: 0.14 },
    bell: { gain: 0.2, pan: -0.25, rev: 0.32, echo: 0.18 },
    stab: { gain: 0.2, pan: -0.12, lp: 2600, rev: 0.18 },
    pad: { gain: 0.14, lp: 1500, rev: 0.4 },
    bass: { gain: 0.5, rev: 0.02 },
    drums: { gain: 0.5, rev: 0.07 },
    hats: { gain: 0.3, pan: 0.22, rev: 0.05 },
  },
  sections: [
    {
      bars: 8,
      chords: 'F C Dm Bb F Am Bb C',
      parts: [
        {
          kind: 'melody', inst: 'squareLead', bus: 'lead',
          notes: 'C5 . F5 . A5 - G5 F5 | E5 - G5 - C5 - . . | D5 . F5 . A5 - G5 F5 | F5 - D5 - Bb4 - . C5 | ' +
            'A4 . C5 . F5 - A5 - | G5 . E5 . C5 - E5 - | D5 - F5 - Bb5 - A5 G5 | E5 - - - G5 - - .',
        },
        { kind: 'chords', inst: 'stab', bus: 'stab', rhythm: '..x-..x-..x-..x-', center: 65 },
        { kind: 'bass', inst: 'pluckBass', bus: 'bass', pattern: 'R . 5 R 8 . 5 .', low: 38 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x.....x.x.......' },
        { kind: 'drum', inst: 'clap', bus: 'drums', pattern: [...rep('....x.......x...', 7), '....x.......x.xo'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: 'o.x.o.x.o.x.o.x.' },
      ],
    },
    {
      bars: 8,
      chords: 'Bb C Am Dm Gm C7 F C',
      parts: [
        {
          kind: 'melody', inst: 'squareLead', bus: 'lead',
          notes: 'F5 - D5 F5 Bb5 - - . | G5 - E5 G5 C6 - - . | A5 - G5 E5 C5 - E5 - | F5 - E5 D5 A4 - - . | ' +
            'Bb4 - D5 - G5 - F5 - | E5 - G5 - Bb5 - A5 G5 | A5 - - . F5 - - . | C5 . D5 . E5 . G5 .',
        },
        {
          kind: 'melody', inst: 'bell', bus: 'bell', transpose: 12, vel: 0.8,
          notes: 'F5 - D5 F5 Bb5 - - . | G5 - E5 G5 C6 - - . | A5 - G5 E5 C5 - E5 - | F5 - E5 D5 A4 - - . | ' +
            'Bb4 - D5 - G5 - F5 - | E5 - G5 - Bb5 - A5 G5 | A5 - - . F5 - - . | . . . . . . . .',
        },
        { kind: 'chords', inst: 'stab', bus: 'stab', rhythm: '..x-..x-..x-..x-', center: 65 },
        { kind: 'chords', inst: 'pad', bus: 'pad', rhythm: 'x---------------', center: 60, vel: 0.8 },
        { kind: 'bass', inst: 'pluckBass', bus: 'bass', pattern: 'R . 5 R 8 . 5 .', low: 38 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x.....x.x.......' },
        { kind: 'drum', inst: 'clap', bus: 'drums', pattern: [...rep('....x.......x...', 7), '....x.......xoxx'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: 'o.x.o.x.o.x.o.x.' },
        { kind: 'drum', inst: 'shaker', bus: 'hats', pattern: '.g.g.g.g.g.g.g.g' },
        { kind: 'drum', inst: 'crash', bus: 'drums', pattern: ['o...............', ...rep(EMPTY, 7)] },
      ],
    },
  ],
};

/** "Lazy Afternoon" — relaxed in-game groove in G major with marimba and plucky bass. */
const CALM: TrackDef = {
  bpm: 92,
  swing: 0.14,
  seed: 23,
  buses: {
    lead: { gain: 0.46, pan: 0.1, rev: 0.28, echo: 0.16 },
    arp: { gain: 0.24, pan: -0.3, rev: 0.3, echo: 0.2 },
    pad: { gain: 0.13, lp: 1300, rev: 0.45 },
    bass: { gain: 0.5, rev: 0.03 },
    drums: { gain: 0.42, rev: 0.08 },
    perc: { gain: 0.3, pan: 0.25, rev: 0.12 },
  },
  sections: [
    {
      bars: 8,
      chords: 'Gmaj7 Em7 Cmaj7 D Gmaj7 Bm7 Cmaj7 D7',
      parts: [
        {
          kind: 'melody', inst: 'marimba', bus: 'lead',
          notes: 'B4 - D5 . F#5 - D5 . | E5 - . G5 - - B4 . | E5 - G5 . B5 - G5 . | A5 - F#5 - D5 - . . | ' +
            'D5 - B4 . D5 - G5 . | F#5 - - . D5 - A4 . | G5 - E5 . C5 - E5 . | F#5 - A5 - C6 - . .',
        },
        { kind: 'chords', inst: 'pad', bus: 'pad', rhythm: 'x---------------', center: 62 },
        { kind: 'bass', inst: 'pluckBass', bus: 'bass', pattern: 'R - . R 5 - . 3', low: 40 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x.....x...x.....', vel: 0.75 },
        { kind: 'drum', inst: 'rim', bus: 'perc', pattern: [...rep('....x.......x...', 7), '....x.......x.o.'] },
        { kind: 'drum', inst: 'shaker', bus: 'perc', pattern: 'gogogogogogogogo' },
      ],
    },
    {
      bars: 8,
      chords: 'Em7 Cmaj7 G D Em7 Am7 Cadd9 D',
      parts: [
        {
          kind: 'melody', inst: 'marimba', bus: 'lead',
          notes: 'G5 - . E5 B4 - E5 . | B5 - - . G5 - E5 . | D5 - G5 . B5 - A5 G5 | F#5 - - - . . A4 . | ' +
            'B4 - E5 . G5 - F#5 E5 | C5 - E5 . A5 - G5 E5 | D5 - - . E5 - G5 . | F#5 - - - A5 - . .',
        },
        { kind: 'arp', inst: 'bell', bus: 'arp', seq: [0, 2, 1, 3, 2, 4, 3, 1], every: 2, center: 72, vel: 0.5 },
        { kind: 'chords', inst: 'pad', bus: 'pad', rhythm: 'x---------------', center: 62 },
        { kind: 'bass', inst: 'pluckBass', bus: 'bass', pattern: 'R - . R 5 - . 3', low: 40 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x.....x...x.....', vel: 0.75 },
        { kind: 'drum', inst: 'rim', bus: 'perc', pattern: '....x.......x...' },
        { kind: 'drum', inst: 'shaker', bus: 'perc', pattern: 'gogogogogogogogo' },
        { kind: 'drum', inst: 'hat', bus: 'perc', pattern: '..g...g...g...g.' },
      ],
    },
  ],
};

/** "Pressure Front" — driving A-minor groove at 128 BPM with saw arpeggios. */
const INTENSE: TrackDef = {
  bpm: 128,
  seed: 37,
  buses: {
    arp: { gain: 0.24, pan: -0.15, rev: 0.12, echo: 0.22 },
    lead: { gain: 0.3, pan: 0.1, lp: 3400, rev: 0.24, echo: 0.12 },
    pad: { gain: 0.12, lp: 1600, rev: 0.4 },
    bass: { gain: 0.5, rev: 0.02 },
    drums: { gain: 0.58, rev: 0.06 },
    hats: { gain: 0.3, pan: 0.2, rev: 0.04 },
  },
  sections: [
    {
      bars: 8,
      chords: 'Am F C G Am F Dm E',
      parts: [
        { kind: 'arp', inst: 'arpSaw', bus: 'arp', seq: [0, 1, 2, 3, 4, 3, 2, 1], every: 1, center: 64 },
        { kind: 'bass', inst: 'pluckBass', bus: 'bass', pattern: 'R R 8 R R R 8 R', low: 33 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x...x...x...x...' },
        { kind: 'drum', inst: 'snare', bus: 'drums', pattern: [...rep('....x.......x...', 7), '....x...x.x.xxxx'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: 'xgxgxgxgxgxgxgxg' },
      ],
    },
    {
      bars: 8,
      chords: 'F G Em Am F G E E',
      parts: [
        {
          kind: 'melody', inst: 'sawLead', bus: 'lead', transpose: -12,
          notes: 'A5 - - - C6 - B5 A5 | B5 - - - D6 - C6 B5 | G5 - - - E5 - G5 B5 | A5 - - - - - . . | ' +
            'C6 - A5 - F5 - A5 C6 | D6 - B5 - G5 - B5 D6 | E6 - - - D6 - C6 B5 | G#5 - - - B5 - - .',
        },
        { kind: 'arp', inst: 'arpSaw', bus: 'arp', seq: [0, 1, 2, 3, 4, 3, 2, 1], every: 1, center: 64, vel: 0.85 },
        { kind: 'bass', inst: 'pluckBass', bus: 'bass', pattern: 'R R 8 R R R 8 R', low: 33 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x...x...x...x...' },
        { kind: 'drum', inst: 'snare', bus: 'drums', pattern: [...rep('....x.......x...', 7), '....x.......xoxx'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: 'xgxgxgxgxgxgxgxg' },
        { kind: 'drum', inst: 'openHat', bus: 'hats', pattern: '..o...o...o...o.' },
        { kind: 'drum', inst: 'crash', bus: 'drums', pattern: ['x...............', ...rep(EMPTY, 7)] },
      ],
    },
    {
      bars: 8,
      chords: 'Dm Am F E Dm Am Bb E',
      parts: [
        {
          kind: 'melody', inst: 'sawLead', bus: 'lead', transpose: -12, vel: 0.9,
          notes: 'F5 - - - E5 - D5 - | E5 - - - - - . . | A5 - - - G5 - F5 - | G#5 - - - - - . . | ' +
            'D6 - - - C6 - A5 - | C6 - - - B5 - A5 - | D6 - - - F6 - D6 - | E6 - - - - - - .',
        },
        { kind: 'arp', inst: 'arpSaw', bus: 'arp', seq: [0, 2, 1, 3, 2, 4, 3, 5], every: 1, center: 64 },
        { kind: 'chords', inst: 'pad', bus: 'pad', rhythm: 'x---------------', center: 60 },
        { kind: 'bass', inst: 'pluckBass', bus: 'bass', pattern: ['R - - - 8 - - -', 'R - - - 8 - - -', 'R - - - 8 - - -', 'R - - - 8 - - -', 'R R 8 R R R 8 R'], low: 33 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: [...rep('x.......x.......', 4), ...rep('x...x...x...x...', 4)] },
        { kind: 'drum', inst: 'snare', bus: 'drums', pattern: [...rep('........x.......', 4), ...rep('....x.......x...', 3), 'x.x.x.x.xxxxXXXX'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: [...rep('x.x.x.x.x.x.x.x.', 4), ...rep('xgxgxgxgxgxgxgxg', 4)] },
      ],
    },
  ],
};

/** "Big Top Titan" — dramatic C-minor boss theme: low brass stabs, toms and a heroic horn. */
const BOSS: TrackDef = {
  bpm: 140,
  seed: 53,
  buses: {
    brass: { gain: 0.36, pan: -0.08, rev: 0.22 },
    lead: { gain: 0.34, pan: 0.1, rev: 0.28, echo: 0.1 },
    strings: { gain: 0.2, pan: 0.28, lp: 2600, rev: 0.25 },
    pad: { gain: 0.12, lp: 1200, rev: 0.45 },
    bass: { gain: 0.5, lp: 900, rev: 0.02 },
    drums: { gain: 0.56, rev: 0.08 },
    toms: { gain: 0.42, pan: -0.18, rev: 0.16 },
    hats: { gain: 0.24, pan: 0.2, rev: 0.04 },
  },
  sections: [
    {
      bars: 8,
      chords: 'Cm Cm Ab Bb Cm Cm Fm G',
      parts: [
        { kind: 'chords', inst: 'brass', bus: 'brass', rhythm: 'X--x--x---x-x---', center: 55 },
        { kind: 'bass', inst: 'subBass', bus: 'bass', pattern: 'R R R R R R R R', low: 36 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x..x..x...x.....' },
        { kind: 'drum', inst: 'snare', bus: 'drums', pattern: '....x.......x...' },
        { kind: 'drum', inst: 'tom', bus: 'toms', midi: 43, pattern: [...rep('x..x..x.........', 7), 'x.x.x.x.x.x.xxxx'] },
        { kind: 'drum', inst: 'tom', bus: 'toms', midi: 50, pattern: [...rep('............x.o.', 7), '.x.x.x.x.x.x....'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: '..x...x...x...x.' },
      ],
    },
    {
      bars: 8,
      chords: 'Ab Bb Gm Cm Ab Fm G G',
      parts: [
        {
          kind: 'melody', inst: 'horn', bus: 'lead', transpose: -12,
          notes: 'C5 - - - Eb5 - D5 C5 | D5 - - - F5 - Eb5 D5 | Bb4 - - - D5 - G5 - | G5 - - - - - . . | ' +
            'Ab5 - - - G5 - Eb5 - | F5 - - - Ab5 - C6 - | B5 - - - D6 - B5 - | G5 - - - - - . .',
        },
        { kind: 'arp', inst: 'strings', bus: 'strings', seq: [0, 1, 2, 1], every: 1, center: 72, vel: 0.8 },
        { kind: 'chords', inst: 'brass', bus: 'brass', rhythm: 'X--x--x---x-x---', center: 55, vel: 0.85 },
        { kind: 'bass', inst: 'subBass', bus: 'bass', pattern: 'R R R R R R R R', low: 36 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x..x..x...x.....' },
        { kind: 'drum', inst: 'snare', bus: 'drums', pattern: [...rep('....x.......x...', 7), '....x...x.x.xxxx'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: 'x.x.x.x.x.x.x.x.' },
        { kind: 'drum', inst: 'crash', bus: 'drums', pattern: ['x...............', ...rep(EMPTY, 7)] },
      ],
    },
    {
      bars: 8,
      chords: 'Cm Db Cm G Cm Db Ab G',
      parts: [
        {
          kind: 'melody', inst: 'horn', bus: 'lead', transpose: -12,
          notes: 'C6 - - - G5 - - - | Ab5 - - - F5 - Db5 - | Eb5 - - - G5 - C6 - | B5 - - - D6 - - - | ' +
            'C6 - - - Eb6 - D6 C6 | Db6 - - - C6 - Ab5 - | C6 - - - Eb6 - C6 Ab5 | B5 - - - G5 - - .',
        },
        { kind: 'arp', inst: 'strings', bus: 'strings', seq: [0, 1, 2, 3, 2, 1, 2, 1], every: 1, center: 72, vel: 0.85 },
        { kind: 'chords', inst: 'brass', bus: 'brass', rhythm: 'X--x--x-X--x--x-', center: 55 },
        { kind: 'chords', inst: 'pad', bus: 'pad', rhythm: 'x---------------', center: 60 },
        { kind: 'bass', inst: 'subBass', bus: 'bass', pattern: 'R R R R R R R R', low: 36 },
        { kind: 'drum', inst: 'kick', bus: 'drums', pattern: 'x..x..x...x..x..' },
        { kind: 'drum', inst: 'snare', bus: 'drums', pattern: '....x.......x...' },
        { kind: 'drum', inst: 'tom', bus: 'toms', midi: 43, pattern: [...rep('x.....x.........', 7), 'x.x.x.x.xxxxxxxx'] },
        { kind: 'drum', inst: 'hat', bus: 'hats', pattern: 'xgxgxgxgxgxgxgxg' },
        { kind: 'drum', inst: 'crash', bus: 'drums', pattern: ['X...............', ...rep(EMPTY, 7)] },
      ],
    },
  ],
};

const TRACKS: Record<MusicTrack, TrackDef> = { menu: MENU, calm: CALM, intense: INTENSE, boss: BOSS };

// ---------------------------------------------------------------------------------------------
// Music: compiler (note data → timed events). Pure, no Web Audio needed.
// ---------------------------------------------------------------------------------------------

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#5" → 78. Throws on malformed input (data bug). */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`music: bad note "${name}"`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + acc;
}

const CHORD_QUALITIES: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  add9: [0, 4, 7, 14],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  dim: [0, 3, 6],
};

interface Chord {
  root: number; // pitch class
  iv: number[];
}

export function parseChord(sym: string): Chord {
  const m = /^([A-G])([#b]?)(.*)$/.exec(sym);
  const iv = m ? CHORD_QUALITIES[m[3]] : undefined;
  if (!m || !iv) throw new Error(`music: bad chord "${sym}"`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return { root: (PC[m[1]] + acc + 12) % 12, iv };
}

/** Close voicing with the root placed in [center - 7, center + 5). */
function voice(ch: Chord, center: number): number[] {
  let root = ch.root;
  while (root < center - 7) root += 12;
  while (root >= center + 5) root -= 12;
  return ch.iv.map((i) => root + i);
}

const VEL: Record<string, number> = { X: 1, x: 0.8, o: 0.55, g: 0.3 };

function barPattern(p: Pattern, bar: number): string {
  return Array.isArray(p) ? p[bar % p.length] : p;
}

function tokens(s: string): string[] {
  return s.trim().split(/\s+/).filter((x) => x.length > 0);
}

export function composeTrack(track: MusicTrack): ComposedTrack {
  const def = TRACKS[track];
  const step = 60 / def.bpm / 4;
  const swing = fin(def.swing, 0, 0.5, 0) * step;
  const rnd = mulberry32(def.seed);
  const events: NoteEvent[] = [];
  const timeOf = (absStep: number) => absStep * step + (absStep % 2 === 1 ? swing : 0);
  const human = (v: number) => (v >= 1 ? v : v * (0.92 + 0.16 * rnd()));
  const push = (inst: InstName, bus: string, midi: number, s0: number, len: number, vel: number) => {
    events.push({ t: timeOf(s0), inst, bus, midi, dur: Math.max(0.03, len * step * 0.95), vel: fin(human(vel), 0, 1.5, 0.8) });
  };

  let barBase = 0;
  for (const sec of def.sections) {
    const barChords = tokens(sec.chords).map((b) => b.split(',').map(parseChord));
    if (barChords.length !== sec.bars) throw new Error(`music(${track}): ${barChords.length} chord bars, expected ${sec.bars}`);
    const chordAt = (bar: number, st: number) => {
      const cs = barChords[bar];
      return cs[Math.min(cs.length - 1, Math.floor((st * cs.length) / 16))];
    };

    for (const part of sec.parts) {
      const pv = part.vel ?? 1;
      if (!(part.bus in def.buses)) throw new Error(`music(${track}): unknown bus ${part.bus}`);
      if (part.kind === 'melody') {
        const bars = part.notes.split('|').map(tokens);
        if (bars.length !== sec.bars) throw new Error(`music(${track}): melody has ${bars.length} bars, expected ${sec.bars}`);
        let open: { midi: number; s0: number; len: number } | null = null;
        const flush = () => {
          if (open) push(part.inst, part.bus, open.midi, open.s0, open.len, pv);
          open = null;
        };
        bars.forEach((toks, b) => {
          if (16 % toks.length !== 0) throw new Error(`music(${track}): bar ${b} has ${toks.length} tokens`);
          const per = 16 / toks.length;
          toks.forEach((tk, i) => {
            const s0 = (barBase + b) * 16 + i * per;
            if (tk === '-') {
              if (open) open.len += per;
            } else if (tk === '.') {
              flush();
            } else {
              flush();
              open = { midi: noteToMidi(tk) + (part.transpose ?? 0), s0, len: per };
            }
          });
        });
        flush();
      } else if (part.kind === 'bass') {
        for (let b = 0; b < sec.bars; b++) {
          const toks = tokens(barPattern(part.pattern, b));
          if (16 % toks.length !== 0) throw new Error(`music(${track}): bass pattern token count ${toks.length}`);
          const per = 16 / toks.length;
          for (let i = 0; i < toks.length; i++) {
            const tk = toks[i];
            if (tk === '-' || tk === '.') continue;
            let len = per;
            for (let j = i + 1; j < toks.length && toks[j] === '-'; j++) len += per;
            const ch = chordAt(b, i * per);
            let root = ch.root;
            while (root < part.low) root += 12;
            const off: Record<string, number> = { R: 0, '3': ch.iv[1], '5': 7, '7': ch.iv[3] ?? 10, '8': 12 };
            if (!(tk in off)) throw new Error(`music(${track}): bad bass token ${tk}`);
            push(part.inst, part.bus, root + off[tk], (barBase + b) * 16 + i * per, len, pv);
          }
        }
      } else if (part.kind === 'chords' || part.kind === 'drum') {
        for (let b = 0; b < sec.bars; b++) {
          const pat = barPattern(part.kind === 'chords' ? part.rhythm : part.pattern, b);
          if (pat.length !== 16) throw new Error(`music(${track}): pattern "${pat}" must have 16 steps`);
          for (let i = 0; i < 16; i++) {
            const v = VEL[pat[i]];
            if (v === undefined) continue;
            let len = 1;
            while (i + len < 16 && pat[i + len] === '-') len++;
            const s0 = (barBase + b) * 16 + i;
            if (part.kind === 'drum') {
              push(part.inst, part.bus, part.midi ?? 60, s0, len, v * pv);
            } else {
              for (const n of voice(chordAt(b, i), part.center)) push(part.inst, part.bus, n, s0, len, v * pv);
            }
          }
        }
      } else {
        const every = Math.max(1, Math.round(part.every));
        let k = 0;
        for (let b = 0; b < sec.bars; b++) {
          for (let i = 0; i < 16; i += every) {
            const base = voice(chordAt(b, i), part.center);
            const pool = [...base, ...base.map((n) => n + 12), ...base.map((n) => n + 24)];
            const idx = part.seq[k++ % part.seq.length];
            push(part.inst, part.bus, pool[Math.min(pool.length - 1, Math.max(0, idx))], (barBase + b) * 16 + i, every * (part.gate ?? 1), pv);
          }
        }
      }
    }
    barBase += sec.bars;
  }

  events.sort((a, b) => a.t - b.t);
  const barDur = step * 16;
  return { bpm: def.bpm, bars: barBase, barDur, loopDur: barBase * barDur, events };
}

/** Tempo / length info for every track (cheap; compiles note data only). */
export function trackInfo(track: MusicTrack): { bpm: number; bars: number; seconds: number } {
  const c = composeTrack(track);
  return { bpm: c.bpm, bars: c.bars, seconds: c.loopDur };
}

// ---------------------------------------------------------------------------------------------
// Music: offline renderer
// ---------------------------------------------------------------------------------------------

/** Release + reverb + echo tail rendered past the loop end and wrapped onto the loop start. */
const TAIL_SEC = 3;
/** Notes are scheduled one bar at a time, this far ahead of the render position. */
const LOOKAHEAD = 0.1;

/** Cheap stereo comb-filter reverb (damped feedback combs per channel). */
function makeReverb(ctx: BaseAudioContext, dest: AudioNode): AudioNode {
  const input = ctx.createGain();
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 220;
  input.connect(hp);
  const merger = ctx.createChannelMerger(2);
  const out = ctx.createGain();
  out.gain.value = 0.16;
  const sets = [
    [0.0297, 0.0371, 0.0411, 0.0437],
    [0.0313, 0.0353, 0.0397, 0.0451],
  ];
  sets.forEach((delays, ch) => {
    for (const dt of delays) {
      const d = ctx.createDelay(0.1);
      d.delayTime.value = dt;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 3200;
      const fb = ctx.createGain();
      fb.gain.value = 0.8;
      hp.connect(d);
      d.connect(damp);
      damp.connect(fb);
      fb.connect(d);
      d.connect(merger, 0, ch);
    }
  });
  merger.connect(out);
  out.connect(dest);
  return input;
}

/** Ping-pong echo with a dotted-eighth delay time. */
function makeEcho(ctx: BaseAudioContext, dest: AudioNode, bpm: number): AudioNode {
  const input = ctx.createGain();
  const time = fin((60 / bpm) * 0.75, 0.05, 1.5, 0.4);
  const dl = ctx.createDelay(2);
  const dr = ctx.createDelay(2);
  dl.delayTime.value = time;
  dr.delayTime.value = time;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 2600;
  const fbl = ctx.createGain();
  const fbr = ctx.createGain();
  fbl.gain.value = 0.34;
  fbr.gain.value = 0.34;
  const pl = ctx.createStereoPanner();
  const pr = ctx.createStereoPanner();
  pl.pan.value = -0.6;
  pr.pan.value = 0.6;
  input.connect(tone);
  tone.connect(dl);
  dl.connect(fbl);
  fbl.connect(dr);
  dr.connect(fbr);
  fbr.connect(dl);
  dl.connect(pl);
  dr.connect(pr);
  const out = ctx.createGain();
  out.gain.value = 0.5;
  pl.connect(out);
  pr.connect(out);
  out.connect(dest);
  return input;
}

function buildMix(ctx: BaseAudioContext, def: TrackDef): Map<string, Synth> {
  const master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);
  const rev = makeReverb(ctx, master);
  const echo = makeEcho(ctx, master, def.bpm);
  const echoToRev = ctx.createGain();
  echoToRev.gain.value = 0.3;
  echo.connect(echoToRev);
  echoToRev.connect(rev);

  const buses = new Map<string, Synth>();
  let seed = def.seed;
  for (const [name, b] of Object.entries(def.buses)) {
    const input = ctx.createGain();
    input.gain.value = fin(b.gain, 0, 2, 0.3);
    let node: AudioNode = input;
    const filt = (type: BiquadFilterType, f: number) => {
      const bq = ctx.createBiquadFilter();
      bq.type = type;
      bq.frequency.value = fin(f, 10, ctx.sampleRate * 0.48, 1000);
      node.connect(bq);
      node = bq;
    };
    if (b.hp) filt('highpass', b.hp);
    if (b.lp) filt('lowpass', b.lp);
    const pan = ctx.createStereoPanner();
    pan.pan.value = fin(b.pan, -1, 1, 0);
    node.connect(pan);
    pan.connect(master);
    if (b.rev) {
      const s = ctx.createGain();
      s.gain.value = fin(b.rev, 0, 1, 0);
      pan.connect(s);
      s.connect(rev);
    }
    if (b.echo) {
      const s = ctx.createGain();
      s.gain.value = fin(b.echo, 0, 1, 0);
      pan.connect(s);
      s.connect(echo);
    }
    buses.set(name, new Synth(ctx, input, 0, ++seed));
  }
  return buses;
}

/**
 * Render one original track into a seamless stereo loop of exactly `bars` length.
 * Main-thread work is sliced: notes are scheduled bar by bar via OfflineAudioContext.suspend()
 * where supported (keeps the live node count tiny and the render fast), otherwise up front in
 * time-budgeted chunks.
 */
export async function renderMusic(ctxSampleRate: number, track: MusicTrack): Promise<AudioBuffer> {
  const song = composeTrack(track);
  const def = TRACKS[track];
  const sr = Math.round(fin(ctxSampleRate, 22050, 48000, 44100));
  const loopFrames = Math.round(song.loopDur * sr);
  const tailFrames = Math.round(TAIL_SEC * sr);
  const ctx = new OfflineAudioContext(2, loopFrames + tailFrames, sr);
  const buses = buildMix(ctx, def);

  let idx = 0;
  const ev = song.events;
  const scheduleUntil = (tEnd: number) => {
    while (idx < ev.length && ev[idx].t < tEnd) {
      const e = ev[idx++];
      const bus = buses.get(e.bus);
      if (bus) INSTRUMENTS[e.inst](bus, e.t, e.midi, e.dur, e.vel);
    }
  };

  const canSuspend = typeof (ctx as { suspend?: unknown }).suspend === 'function';
  if (canSuspend) {
    scheduleUntil(song.barDur + LOOKAHEAD);
    for (let k = 1; k < song.bars; k++) {
      const st = k * song.barDur;
      const until = (k + 1) * song.barDur + LOOKAHEAD;
      ctx
        .suspend(st)
        .then(() => {
          scheduleUntil(until);
          return ctx.resume();
        })
        .catch(() => {
          // Suspend not usable at this point: schedule the bar anyway (notes scheduled in the
          // past start immediately) and keep rendering.
          scheduleUntil(until);
          ctx.resume().catch(() => undefined);
        });
    }
  } else {
    const budget = new TimeBudget(6);
    while (idx < ev.length) {
      scheduleUntil(ev[idx].t + 0.5);
      await budget.tick();
    }
  }

  const rendered = await ctx.startRendering();
  await yieldToMain();

  // Wrap the tail onto the loop start, find the peak, then normalize — sliced per channel.
  const SLICE = 1 << 18;
  const chans = [rendered.getChannelData(0), rendered.getChannelData(1)];
  let peak = 0;
  for (const d of chans) {
    for (let i = 0; i < tailFrames; i++) d[i] += d[loopFrames + i];
    for (let s0 = 0; s0 < loopFrames; s0 += SLICE) {
      const end = Math.min(loopFrames, s0 + SLICE);
      for (let i = s0; i < end; i++) {
        const a = d[i] < 0 ? -d[i] : d[i];
        if (a > peak) peak = a;
      }
      await yieldToMain();
    }
  }
  const gain = peak > 1e-6 ? Math.min(4, 0.89 / peak) : 1;
  const out = ctx.createBuffer(2, loopFrames, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = chans[ch];
    if (gain !== 1) {
      for (let s0 = 0; s0 < loopFrames; s0 += SLICE) {
        const end = Math.min(loopFrames, s0 + SLICE);
        for (let i = s0; i < end; i++) d[i] *= gain;
        await yieldToMain();
      }
    }
    out.copyToChannel(d.subarray(0, loopFrames), ch);
  }
  return out;
}
