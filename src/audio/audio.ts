/**
 * Popfront audio engine.
 *
 * All sounds are original and synthesized procedurally with the Web Audio API. On the first user
 * gesture (`unlock()`) an AudioContext is created and every SFX is pre-rendered into an AudioBuffer
 * with small OfflineAudioContexts, followed by the music loops (see music.ts). Playback afterwards
 * is just an AudioBufferSourceNode per sound, with voice limiting and per-id rate limiting.
 *
 * Graph: [sfx voices] → sfxBus ┐
 *                              ├→ master → compressor → destination
 *        [music loops] → musicBus ┘
 */
import { SFX_IDS, type SfxId } from '../data/ids';
import {
  MUSIC_TRACKS,
  Synth,
  TimeBudget,
  fin,
  hashString,
  mtof,
  mulberry32,
  nowMs,
  renderMusic,
  type MusicTrack,
} from './music';

export type { MusicTrack } from './music';
export type VolumeKind = 'master' | 'sfx' | 'music';

export interface PlayOptions {
  /** playback-rate multiplier (1 = original; 1.15 = +15 %) */ pitch?: number;
  /** 0..2 gain multiplier */ volume?: number;
  /** -1 (left) .. 1 (right) */ pan?: number;
}

// ---------------------------------------------------------------------------------------------
// SFX definitions
// ---------------------------------------------------------------------------------------------

interface SfxDef {
  /** rendered length (s); the sound must have decayed by then */ dur: number;
  /** target peak level after normalization (0..1) */ level: number;
  build: (s: Synth, rnd: () => number) => void;
}

const lp = (f: number, q?: number, to?: Array<[number, number]>) => ({ type: 'lowpass' as const, f, q, to });
const hp = (f: number, q?: number, to?: Array<[number, number]>) => ({ type: 'highpass' as const, f, q, to });
const bp = (f: number, q?: number, to?: Array<[number, number]>) => ({ type: 'bandpass' as const, f, q, to });

/** Bell-ish ping used by several UI sounds. */
function ping(s: Synth, t: number, f: number, gain: number, d = 0.25): void {
  s.tone({ t, f, a: 0.001, d, gain });
  s.tone({ t, f: f * 2.76, a: 0.001, d: d * 0.35, gain: gain * 0.3 });
}

/** Brassy note: detuned saws through an opening low-pass. */
function brassNote(s: Synth, t: number, midi: number, dur: number, gain: number): void {
  s.tone({
    t, f: mtof(midi), wave: 'sawtooth', unison: [-8, 8], a: 0.025, d: 0.12, s: 0.7, r: 0.15, dur, gain,
    filter: lp(450, 2, [[2800, 0.07], [1600, 0.4]]), vib: [5.5, 12, 0.2],
  });
}

const SFX: Record<SfxId, SfxDef> = {
  // ---- balloon pops ----
  pop: {
    dur: 0.14, level: 0.5,
    build: (s) => {
      s.noise({ a: 0.0005, d: 0.025, gain: 0.6, filter: bp(3200, 1.2) });
      s.tone({ f: 950, f2: 260, glide: 0.06, a: 0.001, d: 0.08, gain: 0.8 });
      s.tone({ f: 1900, f2: 700, glide: 0.02, wave: 'triangle', a: 0.0005, d: 0.02, gain: 0.25 });
    },
  },
  popLead: {
    dur: 0.4, level: 0.6,
    build: (s) => {
      s.fm({ f: 310, ratio: 1.41, index: 3, index2: 0.3, indexTime: 0.2, a: 0.001, d: 0.28, gain: 0.6 });
      s.tone({ f: 170, f2: 90, glide: 0.12, a: 0.001, d: 0.16, gain: 0.6 });
      s.noise({ a: 0.001, d: 0.04, gain: 0.4, filter: lp(1400) });
    },
  },
  popCeramic: {
    dur: 0.4, level: 0.6,
    build: (s, rnd) => {
      for (let i = 0; i < 6; i++) {
        s.noise({ t: i * 0.012 + rnd() * 0.01, a: 0.0005, d: 0.02 + rnd() * 0.03, gain: 0.5, filter: bp(2500 + rnd() * 4500, 3) });
      }
      for (let i = 0; i < 3; i++) s.tone({ t: 0.01 + i * 0.03, f: 3000 + rnd() * 2500, a: 0.001, d: 0.08, gain: 0.12 });
      s.tone({ f: 1100, f2: 380, glide: 0.05, a: 0.001, d: 0.07, gain: 0.5 });
      s.noise({ a: 0.001, d: 0.12, gain: 0.25, filter: hp(3000) });
    },
  },
  popBlimp: {
    dur: 0.95, level: 0.85,
    build: (s) => {
      // deflating raspberry whoosh, then a boom
      s.noise({ a: 0.12, d: 0.35, gain: 0.5, filter: bp(2200, 1.5, [[300, 0.45]]) });
      s.tone({ f: 180, f2: 70, glide: 0.4, wave: 'sawtooth', a: 0.02, d: 0.4, gain: 0.15, vib: [22, 300], filter: lp(800) });
      s.tone({ t: 0.15, f: 120, f2: 34, glide: 0.5, a: 0.002, d: 0.6, gain: 0.9 });
      s.noise({ t: 0.15, a: 0.002, d: 0.5, gain: 0.6, filter: lp(900, 1, [[150, 0.5]]) });
    },
  },
  blimpHit: {
    dur: 0.26, level: 0.55,
    build: (s) => {
      s.fm({ f: 190, ratio: 2.76, index: 5, index2: 0, indexTime: 0.15, a: 0.0008, d: 0.18, gain: 0.55 });
      s.tone({ f: 150, f2: 70, glide: 0.08, a: 0.001, d: 0.12, gain: 0.55 });
      s.noise({ a: 0.0008, d: 0.03, gain: 0.3, filter: lp(2500) });
    },
  },
  leak: {
    dur: 0.42, level: 0.55,
    build: (s) => {
      s.tone({ f: 880, f2: 700, glide: 0.1, wave: 'triangle', a: 0.005, d: 0.12, gain: 0.5 });
      s.tone({ t: 0.14, f: 660, f2: 440, glide: 0.18, wave: 'triangle', a: 0.005, d: 0.22, gain: 0.5 });
    },
  },

  // ---- building / economy ----
  place: {
    dur: 0.3, level: 0.6,
    build: (s) => {
      s.tone({ f: 240, f2: 110, glide: 0.07, a: 0.001, d: 0.1, gain: 0.7 });
      s.noise({ a: 0.001, d: 0.03, gain: 0.3, filter: lp(1200) });
      s.tone({ t: 0.04, f: 784, wave: 'triangle', a: 0.002, d: 0.12, gain: 0.25 });
      s.tone({ t: 0.08, f: 1175, wave: 'triangle', a: 0.002, d: 0.14, gain: 0.2 });
    },
  },
  placeWater: {
    dur: 0.5, level: 0.6,
    build: (s, rnd) => {
      s.noise({ a: 0.004, d: 0.25, gain: 0.55, filter: bp(900, 0.9, [[2800, 0.06], [700, 0.3]]) });
      for (let i = 0; i < 4; i++) {
        s.tone({ t: 0.05 + i * 0.055, f: 350 + rnd() * 200, f2: 900 + rnd() * 500, glide: 0.04, a: 0.002, d: 0.05, gain: 0.3 });
      }
    },
  },
  upgrade: {
    dur: 0.65, level: 0.6,
    build: (s) => {
      [84, 88, 91, 96].forEach((n, i) => {
        s.tone({ t: i * 0.055, f: mtof(n), wave: 'triangle', a: 0.002, d: 0.25, gain: 0.35 });
        s.tone({ t: i * 0.055, f: mtof(n) * 2, a: 0.001, d: 0.12, gain: 0.1 });
      });
      s.noise({ t: 0.15, a: 0.05, d: 0.25, gain: 0.12, filter: hp(7000) });
    },
  },
  upgradeBig: {
    dur: 1.2, level: 0.75,
    build: (s) => {
      [72, 76, 79, 84, 88, 91, 96].forEach((n, i) => ping(s, i * 0.045, mtof(n), 0.28, 0.35));
      for (const n of [60, 64, 67, 72]) {
        s.tone({ t: 0.12, f: mtof(n), wave: 'sawtooth', unison: [-8, 8], a: 0.08, d: 0.3, s: 0.5, r: 0.4, dur: 0.35, gain: 0.12, filter: lp(600, 1, [[3000, 0.3]]) });
      }
      s.noise({ t: 0.1, a: 0.15, d: 0.5, gain: 0.12, filter: hp(5000, 1, [[9000, 0.5]]) });
    },
  },
  sell: {
    dur: 0.55, level: 0.55,
    build: (s) => {
      const times = [0, 0.06, 0.11, 0.15, 0.19, 0.23];
      const freqs = [2093, 2637, 2349, 2794, 3136, 2637];
      times.forEach((t, i) => ping(s, t, freqs[i], 0.35 - i * 0.03, 0.18));
    },
  },
  cash: {
    dur: 0.35, level: 0.5,
    build: (s) => {
      s.fm({ f: 2093, ratio: 3, index: 1.5, index2: 0, indexTime: 0.12, a: 0.001, d: 0.15, gain: 0.35 });
      s.fm({ t: 0.05, f: 2794, ratio: 3, index: 1.5, index2: 0, indexTime: 0.2, a: 0.001, d: 0.25, gain: 0.35 });
      s.noise({ a: 0.001, d: 0.02, gain: 0.2, filter: bp(1800, 2) });
    },
  },
  crate: {
    dur: 0.6, level: 0.6,
    build: (s) => {
      for (const t of [0, 0.07]) {
        s.tone({ t, f: 320, f2: 220, glide: 0.04, wave: 'triangle', a: 0.001, d: 0.08, gain: 0.6 });
        s.noise({ t, a: 0.001, d: 0.05, gain: 0.4, filter: bp(900, 2) });
      }
      ping(s, 0.16, mtof(88), 0.25, 0.25);
      ping(s, 0.22, mtof(95), 0.25, 0.3);
      s.noise({ t: 0.16, a: 0.04, d: 0.25, gain: 0.1, filter: hp(6000) });
    },
  },

  // ---- rounds / jingles ----
  roundStart: {
    dur: 0.8, level: 0.65,
    build: (s) => {
      brassNote(s, 0, 67, 0.1, 0.35);
      brassNote(s, 0.14, 72, 0.3, 0.4);
      s.noise({ a: 0.25, d: 0.15, gain: 0.12, filter: hp(5000) });
      s.tone({ t: 0.14, f: 150, f2: 90, glide: 0.15, a: 0.001, d: 0.2, gain: 0.4 });
    },
  },
  roundEnd: {
    dur: 1.0, level: 0.55,
    build: (s) => {
      [88, 84, 91].forEach((n, i) => ping(s, i * 0.12, mtof(n), 0.3, 0.6));
    },
  },
  defeat: {
    dur: 2.4, level: 0.7,
    build: (s) => {
      [67, 63, 60].forEach((n, i) => {
        s.tone({
          t: i * 0.34, f: mtof(n - 12), wave: 'sawtooth', unison: [-6, 6], a: 0.03, d: 0.1, s: 0.8, r: 0.08, dur: 0.26, gain: 0.35,
          filter: lp(400, 6, [[1600, 0.12], [500, 0.26]]),
        });
      });
      s.tone({
        t: 1.02, f: mtof(43), wave: 'sawtooth', unison: [-6, 6], a: 0.03, d: 0.2, s: 0.8, r: 0.45, dur: 0.85, gain: 0.38,
        vib: [6, 30, 0.2], filter: lp(400, 6, [[1500, 0.15], [350, 1.0]]),
      });
      for (const n of [48, 51, 55]) {
        s.tone({ t: 1.02, f: mtof(n), wave: 'triangle', a: 0.3, d: 0.4, s: 0.6, r: 0.5, dur: 0.8, gain: 0.12 });
      }
      s.tone({ t: 1.02, f: 90, f2: 45, glide: 0.3, a: 0.002, d: 0.4, gain: 0.5 });
    },
  },
  victory: {
    dur: 2.5, level: 0.8,
    build: (s) => {
      [67, 72, 76].forEach((n, i) => brassNote(s, i * 0.09, n, 0.06, 0.32));
      brassNote(s, 0.27, 79, 0.3, 0.38);
      brassNote(s, 0.64, 77, 0.06, 0.3);
      brassNote(s, 0.74, 79, 0.06, 0.32);
      for (const n of [60, 67, 72, 76, 79, 86]) brassNote(s, 0.86, n, 0.9, 0.22);
      [84, 88, 91, 96, 100].forEach((n, i) => ping(s, 0.86 + i * 0.06, mtof(n), 0.15, 0.8));
      s.noise({ t: 0.86, a: 0.002, d: 1.2, gain: 0.18, filter: hp(4000) });
      s.tone({ t: 0.86, f: 140, f2: 60, glide: 0.25, a: 0.002, d: 0.35, gain: 0.5 });
    },
  },
  levelUp: {
    dur: 1.6, level: 0.7,
    build: (s) => {
      [74, 76, 78, 81, 83, 86].forEach((n, i) => {
        s.tone({ t: i * 0.05, f: mtof(n), wave: 'triangle', a: 0.002, d: 0.18, gain: 0.3 });
      });
      for (const n of [74, 78, 81, 86]) {
        ping(s, 0.34, mtof(n + 12), 0.12, 1.0);
        s.tone({ t: 0.32, f: mtof(n), wave: 'sawtooth', unison: [-9, 9], a: 0.12, d: 0.3, s: 0.6, r: 0.5, dur: 0.5, gain: 0.1, filter: lp(900, 1, [[2600, 0.4]]) });
      }
      s.noise({ t: 0.3, a: 0.2, d: 0.6, gain: 0.1, filter: hp(6000) });
    },
  },
  ability: {
    dur: 0.9, level: 0.7,
    build: (s) => {
      s.noise({ a: 0.15, d: 0.25, gain: 0.5, filter: bp(300, 1.5, [[4000, 0.3]]) });
      for (const n of [62, 66, 69, 74]) {
        s.tone({ t: 0.2, f: mtof(n), wave: 'sawtooth', unison: [-8, 8], a: 0.01, d: 0.2, s: 0.5, r: 0.3, dur: 0.2, gain: 0.16, filter: lp(500, 3, [[3200, 0.1], [1500, 0.5]]) });
      }
      s.tone({ t: 0.2, f: 110, f2: 60, glide: 0.2, a: 0.002, d: 0.25, gain: 0.4 });
    },
  },
  medal: {
    dur: 1.4, level: 0.7,
    build: (s) => {
      [88, 91, 95, 100].forEach((n, i) => {
        s.fm({ t: i * 0.08, f: mtof(n), ratio: 3.5, index: 2, index2: 0, indexTime: 0.25, a: 0.001, d: 0.35, gain: 0.25 });
      });
      for (const n of [76, 79, 83, 88]) ping(s, 0.35, mtof(n), 0.15, 1.0);
      s.noise({ t: 0.3, a: 0.1, d: 0.6, gain: 0.08, filter: hp(7000) });
    },
  },

  // ---- UI ----
  click: {
    dur: 0.06, level: 0.4,
    build: (s) => {
      s.tone({ f: 1500, f2: 950, glide: 0.02, a: 0.0008, d: 0.03, gain: 0.6 });
      s.noise({ a: 0.0005, d: 0.008, gain: 0.2, filter: hp(4000) });
    },
  },
  hover: {
    dur: 0.04, level: 0.18,
    build: (s) => {
      s.tone({ f: 2400, f2: 2600, glide: 0.01, a: 0.001, d: 0.018, gain: 0.3 });
    },
  },
  error: {
    dur: 0.3, level: 0.45,
    build: (s) => {
      for (const t of [0, 0.12]) {
        s.tone({ t, f: 140, wave: 'square', unison: [0, 40], a: 0.004, d: 0.06, s: 0.8, r: 0.03, dur: 0.08, gain: 0.35, filter: lp(900) });
      }
    },
  },

  // ---- defender attacks ----
  fire_dart: {
    dur: 0.12, level: 0.4,
    build: (s) => {
      s.noise({ a: 0.004, d: 0.07, gain: 0.5, filter: bp(3000, 2, [[1200, 0.08]]) });
      s.tone({ f: 700, f2: 400, glide: 0.03, a: 0.001, d: 0.03, gain: 0.2 });
    },
  },
  fire_spike: {
    dur: 0.25, level: 0.35,
    build: (s) => {
      s.tone({ f: 2600, a: 0.001, d: 0.2, gain: 0.35 });
      s.tone({ f: 2600 * 2.41, a: 0.001, d: 0.08, gain: 0.12 });
      s.tone({ f: 2630, wave: 'triangle', a: 0.001, d: 0.12, gain: 0.1 });
    },
  },
  fire_glaive: {
    dur: 0.28, level: 0.4,
    build: (s) => {
      s.noise({ a: 0.05, d: 0.15, gain: 0.5, filter: bp(700, 3, [[3200, 0.08], [900, 0.2]]) });
      s.tone({ f: 500, f2: 900, glide: 0.1, wave: 'triangle', a: 0.03, d: 0.15, gain: 0.12, vib: [25, 80] });
    },
  },
  fire_bomb: {
    dur: 0.32, level: 0.5,
    build: (s) => {
      s.tone({ f: 200, f2: 60, glide: 0.15, a: 0.001, d: 0.22, gain: 0.8 });
      s.noise({ a: 0.001, d: 0.08, gain: 0.4, filter: lp(700) });
      s.tone({ f: 500, f2: 200, glide: 0.03, wave: 'triangle', a: 0.001, d: 0.04, gain: 0.2 });
    },
  },
  fire_ice: {
    dur: 0.3, level: 0.4,
    build: (s, rnd) => {
      for (let i = 0; i < 8; i++) {
        s.noise({ t: rnd() * 0.18, a: 0.0005, d: 0.008 + rnd() * 0.01, gain: 0.4 + rnd() * 0.3, filter: hp(5000 + rnd() * 3000) });
      }
      s.tone({ f: 3200, f2: 2400, glide: 0.2, a: 0.01, d: 0.2, gain: 0.1, vib: [13, 40] });
      s.noise({ a: 0.01, d: 0.2, gain: 0.15, filter: bp(6000, 4) });
    },
  },
  fire_goo: {
    dur: 0.25, level: 0.45,
    build: (s) => {
      s.tone({ f: 180, slide: [[520, 0.06], [140, 0.16]], wave: 'triangle', a: 0.005, d: 0.18, gain: 0.5, filter: lp(400, 10, [[1800, 0.06], [300, 0.18]]) });
      s.noise({ a: 0.002, d: 0.1, gain: 0.2, filter: lp(600) });
    },
  },
  fire_rifle: {
    dur: 0.25, level: 0.5,
    build: (s) => {
      s.noise({ a: 0.0005, d: 0.05, gain: 0.8, filter: hp(1500) });
      s.tone({ f: 1400, f2: 180, glide: 0.03, wave: 'square', a: 0.0005, d: 0.03, gain: 0.25, filter: lp(3000) });
      s.noise({ t: 0.01, a: 0.002, d: 0.15, gain: 0.3, filter: lp(800) });
    },
  },
  fire_torpedo: {
    dur: 0.45, level: 0.5,
    build: (s, rnd) => {
      s.noise({ a: 0.03, d: 0.35, gain: 0.5, filter: lp(300, 4, [[1400, 0.15], [500, 0.35]]) });
      for (let i = 0; i < 3; i++) {
        s.tone({ t: 0.05 + i * 0.07, f: 400 + rnd() * 200, f2: 1100, glide: 0.035, a: 0.002, d: 0.04, gain: 0.2 });
      }
    },
  },
  fire_cannon: {
    dur: 0.5, level: 0.65,
    build: (s) => {
      s.tone({ f: 130, f2: 38, glide: 0.35, a: 0.001, d: 0.4, gain: 0.9 });
      s.noise({ a: 0.001, d: 0.3, gain: 0.55, filter: lp(1200, 1, [[200, 0.3]]) });
      s.noise({ a: 0.0005, d: 0.03, gain: 0.4, filter: hp(2000) });
    },
  },
  fire_plane: {
    dur: 0.36, level: 0.45,
    build: (s) => {
      s.tone({ f: 130, f2: 96, glide: 0.3, wave: 'sawtooth', unison: [0, 15], a: 0.03, d: 0.28, gain: 0.35, vib: [30, 60], filter: lp(1100) });
      for (let i = 0; i < 3; i++) s.noise({ t: i * 0.06, a: 0.0005, d: 0.02, gain: 0.4, filter: hp(2500) });
    },
  },
  fire_heli: {
    dur: 0.32, level: 0.5,
    build: (s) => {
      for (let i = 0; i < 5; i++) s.noise({ t: i * 0.055, a: 0.003, d: 0.04, gain: 0.6 - i * 0.08, filter: lp(500, 4) });
      s.tone({ f: 85, wave: 'triangle', a: 0.01, d: 0.25, gain: 0.2 });
    },
  },
  fire_mortar: {
    dur: 0.38, level: 0.55,
    build: (s) => {
      s.tone({ f: 280, f2: 85, glide: 0.12, a: 0.001, d: 0.2, gain: 0.8 });
      s.noise({ a: 0.002, d: 0.15, gain: 0.4, filter: bp(250, 1.5) });
      s.tone({ t: 0.08, f: 1600, f2: 1200, glide: 0.25, a: 0.03, d: 0.25, gain: 0.06 });
    },
  },
  fire_minigun: {
    dur: 0.26, level: 0.45,
    build: (s) => {
      for (let i = 0; i < 6; i++) {
        s.noise({ t: i * 0.035, a: 0.0005, d: 0.025, gain: 0.6, filter: hp(1800) });
        s.tone({ t: i * 0.035, f: 900, f2: 250, glide: 0.02, wave: 'square', a: 0.0005, d: 0.02, gain: 0.12, filter: lp(2500) });
      }
    },
  },
  fire_magic: {
    dur: 0.42, level: 0.4,
    build: (s) => {
      [1568, 2093, 2637, 3136].forEach((f, i) => s.tone({ t: i * 0.04, f, a: 0.01, d: 0.22, gain: 0.2, vib: [9, 25] }));
      s.noise({ a: 0.05, d: 0.2, gain: 0.12, filter: hp(5000, 1, [[9000, 0.2]]) });
      s.fm({ f: 1046, ratio: 3.5, index: 2, index2: 0, indexTime: 0.3, a: 0.01, d: 0.3, gain: 0.12 });
    },
  },
  fire_laser: {
    dur: 0.2, level: 0.4,
    build: (s) => {
      s.tone({ f: 2200, f2: 280, glide: 0.14, wave: 'sawtooth', a: 0.001, d: 0.15, gain: 0.4, filter: lp(5000, 1, [[1200, 0.14]]) });
      s.tone({ f: 3300, f2: 420, glide: 0.14, wave: 'square', a: 0.001, d: 0.1, gain: 0.12, filter: lp(4000) });
    },
  },
  fire_shuriken: {
    dur: 0.22, level: 0.35,
    build: (s) => {
      s.tone({ f: 950, f2: 1300, glide: 0.18, wave: 'triangle', a: 0.01, d: 0.18, gain: 0.25, vib: [32, 120] });
      s.noise({ a: 0.01, d: 0.16, gain: 0.3, filter: bp(3200, 3) });
    },
  },
  fire_potion: {
    dur: 0.35, level: 0.45,
    build: (s) => {
      for (let i = 0; i < 3; i++) {
        s.tone({ t: i * 0.06, f: 320 + i * 60, f2: 850 + i * 120, glide: 0.05, a: 0.002, d: 0.06, gain: 0.4 });
      }
      s.tone({ t: 0.17, f: 3400, a: 0.001, d: 0.12, gain: 0.1 });
    },
  },
  fire_thorn: {
    dur: 0.32, level: 0.45,
    build: (s) => {
      s.tone({ f: 240, f2: 225, glide: 0.25, wave: 'sawtooth', a: 0.001, d: 0.28, gain: 0.45, filter: lp(3500, 6, [[350, 0.25]]), vib: [7, 25] });
      s.noise({ a: 0.0005, d: 0.015, gain: 0.3, filter: hp(3000) });
    },
  },
  fire_fruit: {
    dur: 0.15, level: 0.4,
    build: (s) => {
      s.tone({ f: 540, f2: 470, glide: 0.08, wave: 'triangle', a: 0.001, d: 0.1, gain: 0.5 });
      s.noise({ a: 0.0005, d: 0.012, gain: 0.3, filter: bp(2000, 2) });
    },
  },
  fire_forge: {
    dur: 0.52, level: 0.55,
    build: (s) => {
      s.fm({ f: 420, ratio: 3.47, index: 6, index2: 0.4, indexTime: 0.35, a: 0.0008, d: 0.45, gain: 0.5 });
      s.fm({ f: 1130, ratio: 1.93, index: 3, index2: 0, indexTime: 0.2, a: 0.0008, d: 0.25, gain: 0.2 });
      s.noise({ a: 0.0005, d: 0.03, gain: 0.35, filter: hp(2500) });
    },
  },
  fire_horn: {
    dur: 0.56, level: 0.55,
    build: (s) => {
      for (const [f, g] of [[233, 0.45], [349, 0.25]] as const) {
        s.tone({ f, wave: 'sawtooth', unison: [-7, 7], a: 0.04, d: 0.1, s: 0.8, r: 0.12, dur: 0.3, gain: g, filter: lp(400, 2, [[2000, 0.08], [1300, 0.3]]), vib: [5, 15, 0.1] });
      }
    },
  },

  // ---- effects ----
  explosion: {
    dur: 0.85, level: 0.75,
    build: (s, rnd) => {
      s.noise({ a: 0.002, d: 0.6, gain: 0.8, filter: lp(3200, 1, [[180, 0.6]]) });
      s.tone({ f: 95, f2: 30, glide: 0.6, a: 0.001, d: 0.65, gain: 0.9 });
      for (let i = 0; i < 5; i++) s.noise({ t: 0.08 + rnd() * 0.3, a: 0.0005, d: 0.015, gain: 0.25, filter: hp(3000) });
    },
  },
  freeze: {
    dur: 0.6, level: 0.5,
    build: (s, rnd) => {
      s.noise({ a: 0.005, d: 0.45, gain: 0.35, filter: hp(9000, 1, [[2500, 0.4]]) });
      for (const f of [2637, 3322, 3951, 4699]) s.tone({ t: rnd() * 0.08, f, a: 0.01, d: 0.45, gain: 0.1, vib: [11, 20] });
      for (let i = 0; i < 6; i++) s.noise({ t: rnd() * 0.3, a: 0.0005, d: 0.01, gain: 0.3, filter: hp(6000) });
    },
  },
  zap: {
    dur: 0.26, level: 0.45,
    build: (s) => {
      s.tone({ f: 1200, wave: 'sawtooth', a: 0.001, d: 0.2, gain: 0.35, filter: bp(2200, 2), vib: [63, 900] });
      s.tone({ f: 85, wave: 'square', a: 0.001, d: 0.18, gain: 0.2, filter: lp(900) });
      s.noise({ a: 0.001, d: 0.1, gain: 0.2, filter: bp(4000, 3) });
    },
  },
};

// ---------------------------------------------------------------------------------------------
// Playback policy: rate limits, priorities, render order
// ---------------------------------------------------------------------------------------------

const MAX_VOICES = 24;
const MUSIC_FADE = 1.5;
const JINGLES: ReadonlySet<SfxId> = new Set<SfxId>(['victory', 'defeat', 'levelUp', 'medal', 'roundStart', 'roundEnd']);
const UI: ReadonlySet<SfxId> = new Set<SfxId>(['click', 'hover', 'error']);

/** Token bucket per id: `rate` plays per second, bursts up to `burst`. */
function rateLimit(id: SfxId): { rate: number; burst: number } {
  if (id === 'pop') return { rate: 30, burst: 6 };
  if (id.startsWith('fire_')) return { rate: 12, burst: 3 };
  if (JINGLES.has(id)) return { rate: 2, burst: 1 };
  switch (id) {
    case 'popLead':
    case 'popCeramic':
      return { rate: 20, burst: 4 };
    case 'popBlimp':
      return { rate: 6, burst: 2 };
    case 'blimpHit':
      return { rate: 16, burst: 3 };
    case 'explosion':
    case 'zap':
    case 'freeze':
      return { rate: 10, burst: 3 };
    case 'hover':
      return { rate: 15, burst: 2 };
    default:
      return { rate: 15, burst: 3 };
  }
}

/** Higher priority voices may steal lower/equal ones when the voice pool is full. */
function priority(id: SfxId): number {
  if (JINGLES.has(id) || UI.has(id)) return 3;
  if (id === 'popBlimp' || id === 'leak' || id === 'ability' || id === 'upgrade' || id === 'upgradeBig' || id === 'place' || id === 'placeWater' || id === 'sell') return 2;
  if (id.startsWith('pop') || id.startsWith('fire_')) return 0;
  return 1;
}

/** Rendered first so the menu is responsive immediately. */
const EARLY_SFX: SfxId[] = ['click', 'hover', 'error'];

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  start: number;
  end: number;
  prio: number;
}

interface MusicVoice {
  track: MusicTrack;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

type AudioContextCtor = new (opts?: AudioContextOptions) => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------

export class AudioEngine {
  private readonly disabled: boolean;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private readonly vol: Record<VolumeKind, number> = { master: 0.8, sfx: 0.7, music: 0.5 };
  private isMuted = false;
  private sfxReady = false;
  private prerenderStarted = false;
  private readonly sfx = new Map<SfxId, AudioBuffer>();
  private readonly tracks = new Map<MusicTrack, AudioBuffer>();
  private readonly failedTracks = new Set<MusicTrack>();
  private wantedTrack: MusicTrack | null = null;
  private current: MusicVoice | null = null;
  private voices: Voice[] = [];
  private readonly buckets = new Map<SfxId, { tokens: number; last: number }>();

  constructor(opts?: { disabled?: boolean }) {
    this.disabled = !!opts?.disabled;
  }

  /** True once every SFX buffer is rendered (music tracks keep rendering in the background). */
  get ready(): boolean {
    return this.sfxReady;
  }

  get muted(): boolean {
    return this.isMuted;
  }

  /** True when the given music track has been rendered and can start instantly. */
  isTrackReady(track: MusicTrack): boolean {
    return this.tracks.has(track);
  }

  /** Call from a user-gesture handler (safe to call on every gesture). */
  unlock(): void {
    if (this.disabled) return;
    if (!this.ctx && !this.createContext()) return;
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => undefined);
    if (!this.prerenderStarted) {
      this.prerenderStarted = true;
      void this.prerender(ctx.sampleRate);
    }
  }

  setVolume(kind: VolumeKind, v: number): void {
    if (this.disabled) return;
    this.vol[kind] = fin(v, 0, 1, this.vol[kind]);
    this.applyGains();
  }

  getVolume(kind: VolumeKind): number {
    return this.vol[kind];
  }

  setMuted(m: boolean): void {
    if (this.disabled) return;
    this.isMuted = !!m;
    this.applyGains();
  }

  play(id: SfxId, opts?: PlayOptions): void {
    if (this.disabled || this.isMuted) return;
    const ctx = this.ctx;
    const bus = this.sfxBus;
    if (!ctx || !bus || ctx.state !== 'running') return;
    const buf = this.sfx.get(id);
    if (!buf) return;
    const volume = fin(opts?.volume, 0, 2, 1);
    if (volume <= 0.001) return;
    if (!this.takeToken(id)) return;

    const now = ctx.currentTime;
    const prio = priority(id);
    this.pruneVoices(now);
    if (this.voices.length >= MAX_VOICES && !this.stealVoice(prio, now)) return;

    const rate = fin(opts?.pitch, 0.25, 4, 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    const pan = fin(opts?.pan, -1, 1, 0);
    let tail: AudioNode = gain;
    let panner: StereoPannerNode | null = null;
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      tail = panner;
    }
    tail.connect(bus);

    const voice: Voice = { src, gain, start: now, end: now + buf.duration / rate, prio };
    src.onended = () => {
      const i = this.voices.indexOf(voice);
      if (i >= 0) this.voices.splice(i, 1);
      gain.disconnect();
      if (panner) panner.disconnect();
    };
    src.start(now);
    this.voices.push(voice);
  }

  /** Crossfades (1.5 s) to the given looping track; null fades music out. */
  music(track: MusicTrack | null): void {
    if (this.disabled) return;
    this.wantedTrack = track;
    this.applyMusic();
  }

  // -------------------------------------------------------------------------------------------

  private createContext(): boolean {
    const Ctor = audioContextCtor();
    if (!Ctor) return false;
    try {
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      comp.connect(ctx.destination);
      const master = ctx.createGain();
      master.connect(comp);
      const sfx = ctx.createGain();
      sfx.connect(master);
      const music = ctx.createGain();
      music.connect(master);
      master.gain.value = this.isMuted ? 0 : this.vol.master;
      sfx.gain.value = this.vol.sfx;
      music.gain.value = this.vol.music;
      this.ctx = ctx;
      this.masterGain = master;
      this.sfxBus = sfx;
      this.musicBus = music;
      return true;
    } catch (err) {
      console.warn('[audio] could not create AudioContext', err);
      return false;
    }
  }

  private applyGains(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.sfxBus || !this.musicBus) return;
    const now = ctx.currentTime;
    const ramp = (p: AudioParam, v: number) => {
      p.cancelScheduledValues(now);
      p.setValueAtTime(fin(p.value, 0, 4, 0), now);
      p.linearRampToValueAtTime(fin(v, 0, 1, 0), now + 0.06);
    };
    ramp(this.masterGain.gain, this.isMuted ? 0 : this.vol.master);
    ramp(this.sfxBus.gain, this.vol.sfx);
    ramp(this.musicBus.gain, this.vol.music);
  }

  private takeToken(id: SfxId): boolean {
    const lim = rateLimit(id);
    const now = nowMs() / 1000;
    let b = this.buckets.get(id);
    if (!b) {
      b = { tokens: lim.burst, last: now };
      this.buckets.set(id, b);
    }
    b.tokens = Math.min(lim.burst, b.tokens + Math.max(0, now - b.last) * lim.rate);
    b.last = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  /** Drops bookkeeping for voices that must have ended (in case onended was missed). */
  private pruneVoices(now: number): void {
    if (this.voices.length < MAX_VOICES) return;
    this.voices = this.voices.filter((v) => v.end + 0.05 > now);
  }

  /** Frees one slot by fading out the oldest voice with priority ≤ prio. */
  private stealVoice(prio: number, now: number): boolean {
    let idx = -1;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.prio <= prio && (idx < 0 || v.start < this.voices[idx].start)) idx = i;
    }
    if (idx < 0) return false;
    const [v] = this.voices.splice(idx, 1);
    try {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(fin(v.gain.gain.value, 0, 2, 0), now);
      v.gain.gain.linearRampToValueAtTime(0, now + 0.015);
      v.src.stop(now + 0.02);
    } catch {
      // already stopped
    }
    return true;
  }

  private applyMusic(): void {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    const want = this.wantedTrack;
    const cur = this.current;
    if (cur && cur.track === want) return;
    const now = ctx.currentTime;
    if (cur) {
      const g = cur.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(fin(g.value, 0, 1, 0), now);
      g.linearRampToValueAtTime(0, now + MUSIC_FADE);
      try {
        cur.src.stop(now + MUSIC_FADE + 0.05);
      } catch {
        // ignore
      }
      this.current = null;
    }
    const buf = want ? this.tracks.get(want) : undefined;
    if (!want || !buf) return; // starts when its render finishes
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + MUSIC_FADE);
    src.connect(gain);
    gain.connect(bus);
    src.onended = () => gain.disconnect();
    src.start(now);
    this.current = { track: want, src, gain };
  }

  // ---- pre-rendering -------------------------------------------------------------------------

  private async prerender(sampleRate: number): Promise<void> {
    const sr = Math.round(fin(sampleRate, 22050, 96000, 44100));
    const early = EARLY_SFX;
    const rest = SFX_IDS.filter((id) => !early.includes(id));
    await this.renderSfxBatch(early, sr);
    await this.renderTrack(this.wantedTrack ?? 'menu');
    await this.renderSfxBatch(rest, sr);
    this.sfxReady = true;
    for (;;) {
      const next = this.nextTrack();
      if (!next) break;
      await this.renderTrack(next);
    }
  }

  private nextTrack(): MusicTrack | null {
    const w = this.wantedTrack;
    if (w && !this.tracks.has(w) && !this.failedTracks.has(w)) return w;
    return MUSIC_TRACKS.find((t) => !this.tracks.has(t) && !this.failedTracks.has(t)) ?? null;
  }

  private async renderTrack(track: MusicTrack): Promise<void> {
    if (this.tracks.has(track) || this.failedTracks.has(track) || !this.ctx) return;
    try {
      const buf = await renderMusic(this.ctx.sampleRate, track);
      this.tracks.set(track, buf);
      if (this.wantedTrack === track) this.applyMusic();
    } catch (err) {
      this.failedTracks.add(track);
      console.warn(`[audio] music render failed (${track})`, err);
    }
  }

  private async renderSfxBatch(ids: readonly SfxId[], sr: number): Promise<void> {
    const PARALLEL = 6;
    const budget = new TimeBudget(6);
    for (let i = 0; i < ids.length; i += PARALLEL) {
      const group = ids.slice(i, i + PARALLEL);
      const jobs = group.map((id) =>
        renderSfx(id, sr)
          .then((buf) => {
            this.sfx.set(id, buf);
          })
          .catch((err) => console.warn(`[audio] sfx render failed (${id})`, err)),
      );
      await Promise.all(jobs);
      await budget.tick();
    }
  }
}

/** Renders one SFX into a mono buffer, normalized to its target level with a click-free end. */
async function renderSfx(id: SfxId, sr: number): Promise<AudioBuffer> {
  const def = SFX[id];
  const frames = Math.max(64, Math.ceil(fin(def.dur, 0.01, 5, 0.3) * sr));
  const ctx = new OfflineAudioContext(1, frames, sr);
  const synth = new Synth(ctx, ctx.destination, 0.001, hashString(id));
  def.build(synth, mulberry32(hashString(id) ^ 0x9e3779b9));
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) {
    const a = Math.abs(d[i]);
    if (a > peak) peak = a;
  }
  const g = peak > 1e-6 ? fin(def.level, 0, 1, 0.5) / peak : 0;
  const fade = Math.min(d.length, Math.floor(sr * 0.008));
  const fadeStart = d.length - fade;
  for (let i = 0; i < d.length; i++) {
    const f = i >= fadeStart ? (d.length - i) / fade : 1;
    d[i] = Number.isFinite(d[i]) ? d[i] * g * f : 0;
  }
  return buf;
}

/**
 * Engine factory: disabled (silent, no AudioContext) for `?mute=1`, automated browsers
 * (navigator.webdriver, i.e. headless tests) and environments without Web Audio.
 */
export function createAudio(): AudioEngine {
  let disabled = false;
  try {
    if (typeof location !== 'undefined' && /(?:^|[?&])mute=1(?:&|$)/.test(location.search)) disabled = true;
    if (typeof navigator !== 'undefined' && navigator.webdriver) disabled = true;
    if (!audioContextCtor() || typeof OfflineAudioContext === 'undefined') disabled = true;
  } catch {
    disabled = true;
  }
  return new AudioEngine({ disabled });
}

