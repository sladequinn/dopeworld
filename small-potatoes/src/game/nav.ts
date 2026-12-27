import * as THREE from 'three';
import { ALL_STAIRS, bedMask, BOXES, GATE, groundAt, KITCHEN, OBSTACLES, sAt, SPRING, wildness } from '../world/layout';

/** Anyone who moves: animals, guests and the cook. Each keeps its own entry up to date. */
export interface Walker {
  x: number;
  y: number;
  z: number;
  r: number;
}
export const WALKERS: Walker[] = [];

const CELL = 0.4;
const X0 = -32;
const Z0 = -46;
const W = 160;
const H = 190;
/** Taller than one stair riser over a cell, lower than any terrace wall. */
const STEP = 0.36;

const onStair = (x: number, z: number, side: number) => ALL_STAIRS.some((s) => s !== GATE && Math.abs(x - s.x) < s.w / 2 - side && z > s.zTop - 0.5 && z < s.zTop + s.len + 0.4);

/** Everything solid enough to walk around, with room for a body of radius `r`. */
function open(x: number, z: number, r: number): boolean {
  const s = sAt(x, z);
  if (s > 25.2 || s < -29.4 || wildness(x, z) > 0.25) return false;
  if (Math.abs(x - KITCHEN.x) < KITCHEN.w / 2 + r && Math.abs(z - KITCHEN.z) < KITCHEN.d / 2 + r) return false;
  if (((x - SPRING.x) / (SPRING.rx + 0.5 + r)) ** 2 + ((z - SPRING.z) / (SPRING.rz + 0.5 + r)) ** 2 < 1) return false;
  if (bedMask(x, z) > 0.02) return false;
  for (const o of OBSTACLES) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return false;
  for (const b of BOXES) if (Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r) return false;
  if (onStair(x, z, 0.45)) return true;
  const y = groundAt(x, z);
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]] as const) if (Math.abs(groundAt(x + dx, z + dz) - y) > STEP) return false;
  return true;
}

/** A walkable grid of the ridge, searched whenever an animal or a guest needs to get somewhere politely. */
export class Nav {
  private free = new Uint8Array(W * H);
  private y = new Float32Array(W * H);
  private g = new Float32Array(W * H);
  private from = new Int32Array(W * H);

  constructor(r = 0.38) {
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const x = X0 + i * CELL;
        const z = Z0 + j * CELL;
        this.y[j * W + i] = groundAt(x, z);
        this.free[j * W + i] = open(x, z, r) ? 1 : 0;
      }
  }
  private cell(x: number, z: number): number {
    const i = Math.round((x - X0) / CELL);
    const j = Math.round((z - Z0) / CELL);
    return i < 1 || j < 1 || i > W - 2 || j > H - 2 ? -1 : j * W + i;
  }
  canStand = (x: number, z: number): boolean => {
    const c = this.cell(x, z);
    return c >= 0 && this.free[c] === 1;
  };
  private nearest(x: number, z: number): number {
    const c = this.cell(x, z);
    if (c < 0) return -1;
    const y = groundAt(x, z);
    let best = -1;
    let d = 1e9;
    for (let b = -7; b <= 7; b++)
      for (let a = -7; a <= 7; a++) {
        const q = c + b * W + a;
        if (q < 0 || q >= W * H || !this.free[q] || Math.abs(this.y[q]! - y) > 0.6) continue;
        const k = a * a + b * b;
        if (k < d) {
          d = k;
          best = q;
        }
      }
    return best;
  }
  /** True when a straight walk stays on open ground. */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
    let y = groundAt(ax, az);
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      const h = groundAt(x, z);
      if (Math.abs(h - y) > 0.34 || (k < n && !this.canStand(x, z))) return false;
      y = h;
    }
    return true;
  }

  /** Waypoints that never cross a wall, a bed or a prop. Falls back to a straight line only when nothing else exists. */
  path = (a: { x: number; z: number }, b: { x: number; z: number }): THREE.Vector3[] => {
    const end = new THREE.Vector3(b.x, groundAt(b.x, b.z), b.z);
    if (this.clear(a.x, a.z, b.x, b.z)) return [end];
    const s = this.nearest(a.x, a.z);
    const t = this.nearest(b.x, b.z);
    if (s < 0 || t < 0) return [end];
    this.g.fill(1e9);
    this.g[s] = 0;
    this.from[s] = -1;
    const heap: [number, number][] = [[0, s]];
    const pop = () => {
      const top = heap[0]!;
      const last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++;
          if (heap[c]![0] >= last[0]) break;
          heap[i] = heap[c]!;
          i = c;
        }
        heap[i] = last;
      }
      return top;
    };
    const push = (f: number, c: number) => {
      let i = heap.push([f, c]) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p]![0] <= f) break;
        heap[i] = heap[p]!;
        i = p;
      }
      heap[i] = [f, c];
    };
    const ti = t % W;
    const tj = (t / W) | 0;
    let found = false;
    while (heap.length) {
      const [, c] = pop();
      if (c === t) {
        found = true;
        break;
      }
      const gc = this.g[c]!;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const q = c + dj * W + di;
          if (!this.free[q] || Math.abs(this.y[q]! - this.y[c]!) > STEP) continue;
          if (di && dj && (!this.free[c + di] || !this.free[c + dj * W])) continue;
          const k = gc + (di && dj ? 1.414 : 1);
          if (k >= this.g[q]!) continue;
          this.g[q] = k;
          this.from[q] = c;
          push(k + Math.hypot((q % W) - ti, ((q / W) | 0) - tj), q);
        }
    }
    if (!found) return [end];
    const pts: { x: number; z: number }[] = [];
    for (let c = t; c >= 0; c = this.from[c]!) pts.push({ x: X0 + (c % W) * CELL, z: Z0 + ((c / W) | 0) * CELL });
    pts.reverse();
    const out: THREE.Vector3[] = [];
    let at: { x: number; z: number } = a;
    for (let i = 0; i < pts.length; ) {
      let j = i;
      for (let k = Math.min(pts.length - 1, i + 40); k > i; k--)
        if (this.clear(at.x, at.z, pts[k]!.x, pts[k]!.z)) {
          j = k;
          break;
        }
      const p = pts[j]!;
      out.push(new THREE.Vector3(p.x, groundAt(p.x, p.z), p.z));
      at = p;
      i = j + 1;
    }
    out.push(end);
    return out;
  };

  /** Slides a walker away from anyone it is about to bump into, but never off the path it may stand on. */
  nudge(p: THREE.Vector3, r: number, self: Walker, dt: number) {
    for (const o of WALKERS) {
      if (o === self || Math.abs(o.y - p.y) > 0.9) continue;
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const m = r + o.r - d;
      if (m <= 0) continue;
      const k = Math.min(m, dt * 1.1);
      // A touch of sideways slip lets two walkers pass instead of pushing noses.
      const x = p.x + ((dx + dz * 0.5) / d) * k;
      const z = p.z + ((dz - dx * 0.5) / d) * k;
      if (this.canStand(x, z) && Math.abs(groundAt(x, z) - p.y) < 0.3) p.set(x, p.y, z);
    }
  }
}
