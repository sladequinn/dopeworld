/**
 * Sample-level building blocks. Everything here is a pure function of its
 * arguments, so it runs the same in a worker, on the main thread and offline.
 * Each `add*` function mixes into `out` starting at `t0` seconds.
 */

export type Buf = Float32Array<ArrayBuffer>;
export type Clip = Buf[];

const TAU = Math.PI * 2;

export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = (seed ^ 0x9e3779b9) >>> 0;
    this.next();
    this.next();
  }

  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  /** Log-uniform, the right spread for frequencies and gains. */
  lrange(a: number, b: number): number {
    return a * Math.pow(b / a, this.next());
  }

  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }

  /** Bell-shaped, mean 0, stays within -1..1. */
  bell(): number {
    return (this.next() + this.next() + this.next()) / 1.5 - 1;
  }

  /** `v` nudged by up to ±`amount` as a fraction. */
  vary(v: number, amount: number): number {
    return v * (1 + this.bell() * amount);
  }

  exp(mean: number): number {
    return -Math.log(1 - this.next()) * mean;
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)] as T;
  }

  seed(): number {
    return Math.floor(this.next() * 4294967296);
  }
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const db = (d: number): number => Math.pow(10, d / 20);
export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export function make(sr: number, seconds: number): Buf {
  return new Float32Array(Math.max(1, Math.ceil(sr * seconds)));
}

/** State-variable filter whose cutoff can move every sample without clicks. */
export class Svf {
  lp = 0;
  bp = 0;
  hp = 0;
  private z1 = 0;
  private z2 = 0;
  private k = 1;
  private a1 = 0;
  private a2 = 0;
  private a3 = 0;

  set(freq: number, q: number, sr: number): this {
    const g = Math.tan((Math.PI * clamp(freq, 10, sr * 0.45)) / sr);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    return this;
  }

  /** `bp` is scaled to unity gain at its centre. */
  tick(x: number): this {
    const v3 = x - this.z2;
    const v1 = this.a1 * this.z1 + this.a2 * v3;
    const v2 = this.z2 + this.a2 * this.z1 + this.a3 * v3;
    this.z1 = 2 * v1 - this.z1;
    this.z2 = 2 * v2 - this.z2;
    this.lp = v2;
    this.bp = this.k * v1;
    this.hp = x - this.k * v1 - v2;
    return this;
  }
}

export type Env = (u: number) => number;

/** Rises over `a` of the length, then falls away with power `p`. */
export const swell = (a: number, p = 1.5): Env => (u) =>
  u < a ? Math.sin((u / a) * Math.PI * 0.5) : Math.pow((1 - u) / (1 - a), p);

export interface NoiseOpts {
  type?: 'lp' | 'bp' | 'hp';
  freq: number;
  freqEnd?: number;
  q?: number;
  amp: number;
  env?: Env;
}

export function addNoise(out: Buf, sr: number, rng: Rng, t0: number, dur: number, o: NoiseOpts): void {
  const start = Math.round(t0 * sr);
  const n = Math.min(Math.round(dur * sr), out.length - start);
  if (n <= 0 || start < 0) return;
  const f = new Svf();
  const type = o.type ?? 'bp';
  const q = o.q ?? 0.8;
  const env = o.env ?? swell(0.05);
  const ratio = (o.freqEnd ?? o.freq) / o.freq;
  // Narrow and low bands pass less noise. Levelling that out makes `amp` mean the same everywhere.
  const width = type === 'bp' ? (1.57 * o.freq) / q : type === 'lp' ? 1.2 * o.freq : sr / 2;
  const amp = (o.amp * 0.6) / Math.sqrt(Math.min(1, width / (sr / 2)));
  f.set(o.freq, q, sr);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    if (ratio !== 1 && (i & 15) === 0) f.set(o.freq * Math.pow(ratio, u), q, sr);
    f.tick(rng.next() * 2 - 1);
    out[start + i]! += f[type] * amp * env(u);
  }
}

/** A decaying resonance: one mode of a struck object. */
export function addMode(
  out: Buf, sr: number, t0: number, freq: number, amp: number, t60: number, attack = 0.0006,
): void {
  if (freq > sr * 0.45) return;
  const start = Math.round(t0 * sr);
  const n = Math.min(Math.round(t60 * 1.15 * sr), out.length - start);
  const r = Math.pow(10, -3 / (t60 * sr));
  const c = 2 * r * Math.cos((TAU * freq) / sr);
  const r2 = r * r;
  let y1 = 0;
  let y2 = -Math.sin((TAU * freq) / sr) / r;
  const ak = Math.exp(-1 / (attack * sr));
  let a = 1;
  for (let i = 0; i < n; i++) {
    const y = c * y1 - r2 * y2;
    y2 = y1;
    y1 = y;
    a *= ak;
    out[start + i]! += y * amp * (1 - a);
  }
}

/** A sine that slides from `f0` towards `f1` and dies away: thuds and pops. */
export function addDrop(
  out: Buf, sr: number, t0: number, f0: number, f1: number, slide: number, amp: number, t60: number, attack = 0.002,
): void {
  const start = Math.round(t0 * sr);
  const n = Math.min(Math.round(t60 * 1.15 * sr), out.length - start);
  const kd = Math.pow(10, -3 / (t60 * sr));
  const ks = Math.exp(-1 / (slide * sr));
  const ak = Math.exp(-1 / (attack * sr));
  let e = amp;
  let s = 1;
  let a = 1;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (TAU * (f1 + (f0 - f1) * s)) / sr;
    s *= ks;
    a *= ak;
    out[start + i]! += Math.sin(ph) * e * (1 - a);
    e *= kd;
  }
}

/**
 * An air bubble in liquid: a damped sine whose pitch climbs as it nears the
 * surface. Damping follows the bubble's size, as in van den Doel's model.
 */
export function addBubble(out: Buf, sr: number, t0: number, freq: number, amp: number, rise = 0.1): void {
  const damp = 0.043 * freq + 0.0014 * Math.pow(freq, 1.5);
  const start = Math.round(t0 * sr);
  const n = Math.min(Math.round((6 / damp) * sr), out.length - start);
  const kd = Math.exp(-damp / sr);
  const ak = Math.exp(-1 / (Math.min(0.004, 0.6 / freq) * sr));
  let e = amp;
  let a = 1;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += (TAU * freq * (1 + (rise * damp * i) / sr)) / sr;
    a *= ak;
    out[start + i]! += Math.sin(ph) * e * (1 - a);
    e *= kd;
  }
}

/** One crumb, crackle or fibre: a few milliseconds of band-passed noise. */
export function addGrain(
  out: Buf, sr: number, rng: Rng, t0: number, dur: number, freq: number, amp: number, q = 1.2,
): void {
  addNoise(out, sr, rng, t0, dur, { freq, q, amp, env: grainEnv });
}
const grainEnv: Env = (u) => (u < 0.08 ? u / 0.08 : Math.exp(-5 * (u - 0.08)) * (1 - u));

/** Scatters `count` calls of `fn` over `dur`, crowded wherever `density` is high. */
export function scatter(
  rng: Rng, t0: number, dur: number, count: number, density: Env, fn: (t: number, u: number) => void,
): void {
  for (let i = 0; i < count; i++) {
    let u = rng.next();
    for (let tries = 0; tries < 12 && rng.next() > density(u); tries++) u = rng.next();
    fn(t0 + u * dur, u);
  }
}

export function mix(dst: Buf, src: Buf, gain: number, t0 = 0, sr = 0): void {
  const off = Math.round(t0 * sr);
  const n = Math.min(src.length, dst.length - off);
  for (let i = 0; i < n; i++) dst[off + i]! += src[i]! * gain;
}

/** Constant-power pan position to left and right gains. */
export function panGains(pan: number): [number, number] {
  const a = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
}

export function filterClip(clip: Clip, sr: number, type: 'lp' | 'hp', freq: number, q = 0.707): void {
  for (const ch of clip) {
    const f = new Svf().set(freq, q, sr);
    for (let i = 0; i < ch.length; i++) ch[i] = f.tick(ch[i]!)[type];
  }
}

/** Loudest 60 ms of the clip, discounting lows the ear barely notices. */
export function loudness(clip: Clip, sr: number): number {
  const win = Math.round(sr * 0.06);
  const hop = win >> 2;
  const len = clip[0]!.length;
  const energy = new Float64Array(Math.ceil(len / hop) + 1);
  for (const ch of clip) {
    const f = new Svf().set(160, 0.6, sr);
    for (let i = 0; i < len; i++) {
      const x = f.tick(ch[i]!).hp;
      energy[(i / hop) | 0]! += x * x;
    }
  }
  let best = 1e-12;
  for (let i = 0; i < energy.length; i++) {
    let e = 0;
    for (let j = 0; j < 4 && i + j < energy.length; j++) e += energy[i + j]!;
    if (e > best) best = e;
  }
  return Math.sqrt(best / win / clip.length);
}

/** Scales a clip to `targetDb`, rounds off any stray peak and fades both ends. */
export function finish(clip: Clip, sr: number, targetDb: number): Clip {
  filterClip(clip, sr, 'hp', 32);
  const g = db(targetDb) / loudness(clip, sr);
  const fade = Math.round(sr * 0.012);
  for (const ch of clip) {
    const n = ch.length;
    for (let i = 0; i < n; i++) {
      let x = ch[i]! * g;
      const m = Math.abs(x);
      if (m > 0.5) x = Math.sign(x) * (0.5 + 0.3 * Math.tanh((m - 0.5) / 0.3));
      if (i < 24) x *= i / 24;
      if (n - i < fade) x *= (n - i) / fade;
      ch[i] = x;
    }
  }
  return clip;
}

/** Noise that repeats without a seam. `tilt` 0 is pink, 1 is brown. */
export function noiseLoop(sr: number, rng: Rng, seconds: number, tilt: number): Clip {
  const n = Math.round(sr * seconds);
  const x = Math.round(sr * 0.5);
  return [0, 1].map(() => {
    const raw = make(sr, seconds + 0.5);
    let b0 = 0, b1 = 0, b2 = 0, br = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = rng.next() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      br = 0.995 * br + w * 0.09;
      raw[i] = lerp((b0 + b1 + b2 + w * 0.1848) * 0.22, br, tilt);
    }
    const out = new Float32Array(n);
    out.set(raw.subarray(0, n));
    for (let i = 0; i < x; i++) {
      const u = (i / x) * Math.PI * 0.5;
      out[i] = raw[i]! * Math.sin(u) + raw[n + i]! * Math.cos(u);
    }
    return out;
  });
}

/** Stereo reverb tail for open mountain air: soft early slaps, a dark wash, a faint far echo. */
export function mountainIr(sr: number, rng: Rng): Clip {
  const dur = 2.4;
  return [0, 1].map((side) => {
    const out = make(sr, dur);
    const f = new Svf();
    for (let i = 0; i < out.length; i++) {
      const t = i / sr;
      if ((i & 63) === 0) f.set(lerp(5200, 900, Math.min(1, t / 1.3)), 0.6, sr);
      const onset = 1 - Math.exp(-t / 0.03);
      out[i] = f.tick(rng.next() * 2 - 1).lp * onset * Math.exp(-t / 0.36) * 0.5;
    }
    for (const [t, g] of [[0.019, 0.5], [0.037, 0.35], [0.061, 0.28], [0.094, 0.2]] as const) {
      addGrain(out, sr, rng, t * (side ? 1.13 : 1), 0.004, 2200, g * 2, 0.6);
    }
    for (const [t, g] of [[0.43, 0.09], [0.71, 0.05]] as const) {
      addNoise(out, sr, rng, t * (side ? 1.06 : 1), 0.12, { type: 'lp', freq: 1500, amp: g, env: swell(0.2, 2) });
    }
    let e = 0;
    for (let i = 0; i < out.length; i++) e += out[i]! * out[i]!;
    const g = 1 / Math.sqrt(e);
    const fade = sr * 0.2;
    for (let i = 0; i < out.length; i++) out[i]! *= g * Math.min(1, (out.length - i) / fade);
    return out;
  });
}
