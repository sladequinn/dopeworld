import * as THREE from 'three';

export type V3 = [number, number, number];

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sat = (v: number) => clamp(v, 0, 1);
export const smooth = (lo: number, hi: number, v: number) => {
  const t = sat((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach factor. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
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
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)] as T;
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

const hash3 = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth value noise in 0..1. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const c = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

/** Rounded lumps, like the curls of a fleece. */
export function lumps3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  let best = 9;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++) {
        const cx = xi + i + 0.15 + 0.7 * hash3(xi + i, yi + j, zi + k);
        const cy = yi + j + 0.15 + 0.7 * hash3(xi + i + 71, yi + j, zi + k);
        const cz = zi + k + 0.15 + 0.7 * hash3(xi + i, yi + j + 37, zi + k);
        const d = (cx - x) ** 2 + (cy - y) ** 2 + (cz - z) ** 2;
        if (d < best) best = d;
      }
  return 1 - Math.min(1, best);
}

/** sRGB hex to linear RGB. */
export function rgb(hex: number): V3 {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
export const mixC = (a: V3, b: V3, t: number): V3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
export const mulC = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

export const YARN = {
  cochineal: rgb(0xb3202e),
  marigold: rgb(0xf0a01e),
  magenta: rgb(0xd02a78),
  turquoise: rgb(0x1fa39c),
  cream: rgb(0xf3e6c8),
  indigo: rgb(0x2c3a78),
} as const;

/** Damped spring for ears, tails, tassels and other things that follow late. */
export class Spring {
  x = 0;
  v = 0;
  private readonly k: number;
  private readonly c: number;
  constructor(freq: number, damping: number, x = 0) {
    const w = freq * Math.PI * 2;
    this.k = w * w;
    this.c = 2 * damping * w;
    this.x = x;
  }
  step(target: number, dt: number): number {
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.k * (target - this.x) - this.c * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  kick(v: number): void {
    this.v += v;
  }
}
