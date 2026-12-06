// Frame-spike profiler (owner: lead). Ring buffer of frame/sim/render times; records spikes with context.
export interface Spike { t: number; frame: number; sim: number; render: number; steps: number; balloons: number; projectiles: number; label: string }

export class Profiler {
  readonly size = 600;
  frame = new Float32Array(this.size); sim = new Float32Array(this.size); render = new Float32Array(this.size);
  private i = 0; count = 0;
  spikes: Spike[] = [];
  spikeMs = 25;
  maxFrame = 0; total = 0; frames = 0;
  private hist = new Uint32Array(64); // 1 ms buckets

  record(frameMs: number, simMs: number, renderMs: number, steps: number, balloons: number, projectiles: number, label = '') {
    this.frame[this.i] = frameMs; this.sim[this.i] = simMs; this.render[this.i] = renderMs;
    this.i = (this.i + 1) % this.size; this.count = Math.min(this.size, this.count + 1);
    this.frames++; this.total += frameMs; if (frameMs > this.maxFrame) this.maxFrame = frameMs;
    this.hist[Math.min(63, Math.floor(frameMs))]++;
    if (frameMs > this.spikeMs && this.spikes.length < 500) this.spikes.push({ t: performance.now(), frame: frameMs, sim: simMs, render: renderMs, steps, balloons, projectiles, label });
  }
  reset() { this.count = 0; this.spikes = []; this.maxFrame = 0; this.total = 0; this.frames = 0; this.hist.fill(0); }
  avg(): number { let s = 0; for (let k = 0; k < this.count; k++) s += this.frame[k]; return this.count ? s / this.count : 0; }
  avgSim(): number { let s = 0; for (let k = 0; k < this.count; k++) s += this.sim[k]; return this.count ? s / this.count : 0; }
  avgRender(): number { let s = 0; for (let k = 0; k < this.count; k++) s += this.render[k]; return this.count ? s / this.count : 0; }
  percentile(p: number): number {
    const target = this.frames * p; let acc = 0;
    for (let k = 0; k < 64; k++) { acc += this.hist[k]; if (acc >= target) return k + 1; }
    return 64;
  }
  report() {
    return { frames: this.frames, avgFrame: this.frames ? this.total / this.frames : 0, maxFrame: this.maxFrame, p99: this.percentile(0.99), p999: this.percentile(0.999), spikes: this.spikes.length, spikeList: this.spikes.slice(0, 20), avgSim: this.avgSim(), avgRender: this.avgRender() };
  }
}
