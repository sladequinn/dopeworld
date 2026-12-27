import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, sheet, tube, type V3 } from '../core/geo';
import { bump, lerp, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo, fringe, stoneGeo } from '../core/parts';
import { DYE } from '../core/textiles';
import type { GuestDef } from '../types';

const STONES: { r: V3; seed: number; c: [string, string, string] }[] = [
  { r: [0.4, 0.17, 0.34], seed: 1, c: ['#77706c', '#5f5a5c', '#8fa04a'] },
  { r: [0.33, 0.15, 0.3], seed: 2, c: ['#a08a74', '#82705f', '#d8c25a'] },
  { r: [0.35, 0.1, 0.29], seed: 5, c: ['#8d5a48', '#74493d', '#c9c08a'] },
  { r: [0.27, 0.14, 0.25], seed: 4, c: ['#93908f', '#76757a', '#e0a73c'] },
  { r: [0.29, 0.135, 0.25], seed: 7, c: ['#b0a08a', '#928270', '#9fb052'] },
  { r: [0.18, 0.085, 0.16], seed: 6, c: ['#7f6a78', '#665562', '#d8c25a'] },
  { r: [0.105, 0.07, 0.095], seed: 8, c: ['#c9bba6', '#a8987f', '#e0a73c'] },
];
const FACE = 3; // the gap above this stone is where it looks out, and where lunch goes in
const STEP = 0.46;

/** A pile of other people's tiredness, held together by manners. Walks by restacking itself. */
export class Apacheta extends GuestBase {
  private readonly stones: { g: THREE.Group; y: number; h: number }[] = [];
  private readonly glow: THREE.Mesh;
  private readonly core: THREE.Mesh;
  private readonly eyes = this.group(this.root);
  private readonly setEyes: (joy: number, blink: number, wide: number) => void;
  private readonly pebbles: THREE.Group[] = [];
  private readonly bowl = this.group(this.root);
  private readonly filling: THREE.Mesh;
  private readonly offerings: THREE.Group;
  private chew = 0;

  constructor(def: GuestDef, visit: number) {
    super(def);
    this.speed = 0.72;
    this.turnRate = 2.4;
    this.gatherTime = 5.5;
    this.dissolveTime = 5.2;
    let y = 0;
    STONES.forEach((s, i) => {
      // On the fourth visit it has left one old stone in your wall.
      if (visit >= 4 && i === 1) return;
      const h = s.r[1] * 1.76;
      const g = this.group(this.root);
      this.mesh(`stone${i}`, () => stoneGeo(s.r, s.seed, s.c, 0.24), g);
      this.stones.push({ g, y: y + h / 2, h });
      y += h;
    });
    const fi = this.stones.length - 4;
    // Wool, coca and thread that travelers tied on.
    this.offerings = this.stones[fi]!.g;
    this.mesh('ribbons', () => {
      const p = new Part();
      const r = rng(3);
      const cols = [DYE.cochineal, DYE.marigold, DYE.turquoise, DYE.magenta, DYE.cream];
      for (let i = 0; i < 13; i++) {
        const a = 0.9 + (i / 12) * 4.5;
        const x = Math.sin(a);
        const z = Math.cos(a);
        const L = 0.14 + r() * 0.16;
        p.add(
          sheet(2, 7, (u, t) => {
            const R = 1.0 + 0.05 * Math.sin(t * 5 + i) + t * 0.1;
            const off = (u - 0.5) * 0.04;
            return [x * 0.265 * R + z * off, 0.02 - t * L, z * 0.24 * R - x * off + 0.012 * Math.sin(t * 7 + i)];
          }),
          { color: cols[i % 5], grain: 'cloth', swayFn: (q) => 0.02 * smooth(0.02, -0.25, q.y) },
        );
      }
      p.add(new THREE.TorusGeometry(0.262, 0.011, 6, 40), { color: DYE.cochineal, grain: 'wool', rot: [Math.PI / 2, 0, 0], scale: [1, 0.92, 1], pos: [0, 0.022, 0] });
      for (let i = 0; i < 3; i++) p.add(ball(0.05, 10), { color: '#6f9a3f', scale: [0.42, 0.1, 1], pos: [0.2 + i * 0.012, 0.045, 0.1 - i * 0.05], rot: [0.2, 0.5 + i * 0.7, 0.35], rough: 0.5 });
      // A lichen moustache, older than the road.
      fringe(p, {
        count: 64,
        rand: r,
        width: 0.013,
        sway: 0.004,
        at: (i) => {
          const s = i % 2 ? 1 : -1;
          const t = (i >> 1) / 31;
          return { p: [s * (0.008 + t * 0.12), 0.078 - 0.012 * t + r() * 0.02, 0.232 - 0.24 * t * t], dir: [s * (0.75 + 0.5 * t), 0.25 - 0.95 * (1 - t), 0.55], len: 0.09 + 0.05 * Math.sin(t * 3), color: ['#b9c46a', '#d6d793', '#93a64c'][i % 3]! };
        },
      });
      return p.build();
    }, this.offerings);
    this.mesh('brows', () => {
      const p = new Part();
      const r = rng(17);
      fringe(p, {
        count: 44,
        rand: r,
        width: 0.012,
        sway: 0.003,
        at: (i) => {
          const s = i % 2 ? 1 : -1;
          const t = (i >> 1) / 21;
          return { p: [s * (0.045 + t * 0.1), -0.052 - 0.012 * t + r() * 0.02, 0.235 - 0.05 * t], dir: [s * 0.8, 0.35 - 0.5 * t, 0.7], len: 0.065, color: ['#b9c46a', '#d6d793', '#93a64c'][i % 3]! };
        },
      });
      return p.build();
    }, this.stones[fi + 1]!.g);
    this.mesh('sprig', () => {
      const p = new Part().add(tube([[0, 0.04, 0], [0.01, 0.13, 0], [0.03, 0.22, 0.01]], 0.007), { color: '#8a5a33', grain: 'wood' });
      p.add(sheet(6, 4, (u, t) => [0.03 + u * 0.15, 0.205 - t * 0.075 + 0.012 * Math.sin(u * 6), 0.01 + 0.012 * Math.sin(u * 5)]), { strip: 'kerchief', repeat: 0.2, grain: 'cloth', swayFn: (q) => 0.13 * Math.max(0, q.x - 0.03) });
      if (visit >= 4)
        for (let i = 0; i < 6; i++) p.add(ball(0.022, 8), { color: i === 5 ? DYE.marigold : '#c9a6f0', pos: [-0.05 + 0.024 * Math.cos(i * 1.256), 0.075 + (i === 5 ? 0.012 : 0.006), 0.04 + 0.024 * Math.sin(i * 1.256)], scale: [1, 0.4, 1] });
      return p.build();
    }, this.stones[this.stones.length - 1]!.g);

    this.core = this.mesh('core', () => new Part().add(ball(0.2, 18), { color: '#ff9a3a', glow: 1.3, scale: [1.12, 0.36, 1.02] }).build(), this.root);
    this.glow = this.halo(this.root, '#ff8a30', 0.5);
    this.setEyes = this.face(this.eyes, 'eyes', 0.092, 0.044, [0, 0, 0], { color: '#fff4c8', glow: 1.5, tall: 0.95, toe: 0.3, shine: 0.01, arc: '#fff0b0', arcGlow: 2.2 });
    this.mesh('pupils', () => new Part().add(ball(0.02, 10), { color: '#3a1808', pos: [0.09, 0, 0.034], scale: [1, 1.1, 0.5] }).add(ball(0.02, 10), { color: '#3a1808', pos: [-0.09, 0, 0.034], scale: [1, 1.1, 0.5] }).build(), this.eyes);

    // Two loose stones do for hands.
    for (let i = 0; i < 2; i++) {
      const g = this.group(this.root);
      this.mesh(`palm${i}`, () => stoneGeo([0.085, 0.045, 0.075], 11 + i, ['#8d8782', '#6f6964', '#d8c25a']), g);
      this.pebbles.push(g);
    }
    this.mesh('bowl', () => bowlGeo(0.1), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.1, '#f2c94c', ['#f7de8a', '#7a4a8c', '#f2c94c']), this.bowl);
    this.mist({ count: 50, tint: '#c3c6df', spread: 1.2, size: 0.4, home: (r) => { const a = r() * 6.28; const h = r() * 1.35; const R = lerp(0.36, 0.1, h / 1.35); return [Math.sin(a) * R, 0.05 + h, Math.cos(a) * R]; } });
    this.voice.position.y = 1.75;
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const sit = smooth(0, 1, p.sit);
    const n = this.stones.length;
    const face = FACE - (STONES.length - n);
    const S = p.stride / STEP;
    const base = Math.floor(S);
    const f = S - base;
    const bite = (p.eatT / 2.2) % 1;
    const eating = p.eat;
    // Lunch: the gap yawns, the bowl slides in, everything grinds, the bowl slides out.
    const inn = smooth(0.12, 0.3, bite) * (1 - smooth(0.68, 0.84, bite));
    const yawn = smooth(0.05, 0.16, bite) * (1 - smooth(0.3, 0.42, bite)) + smooth(0.6, 0.7, bite) * (1 - smooth(0.84, 0.95, bite));
    const grind = eating * smooth(0.4, 0.46, bite) * (1 - smooth(0.56, 0.62, bite));
    this.chew += p.dt * grind * 9;
    const gap = 0.066 + 0.012 * Math.sin(p.t * 1.2) + 0.12 * yawn * eating + 0.05 * inn * eating * (1 - grind) + 0.06 * m.surprised + 0.05 * m.delighted;

    // Gathering: stones arrive from the mist one by one, the lowest first.
    let faceY = 0;
    this.stones.forEach((s, i) => {
      const k = i / (n - 1);
      const come = smooth(k * 0.5, k * 0.5 + 0.45, p.gather);
      const lag = 0.09 * i;
      const e = smooth(lag, lag + 0.4, f);
      const dz = (base + e - S) * STEP * p.walk;
      const hop = bump((f - lag) / 0.4) * (0.045 + 0.035 * i) * p.walk;
      const above = i > face ? 1 : 0;
      const breath = 0.006 * Math.sin(p.t * 1.3 - i * 0.5) * i;
      const jump = m.delighted * Math.max(0, Math.sin(p.reactT * 8 - i * 0.55)) * (0.03 + 0.05 * i);
      const fly = m.surprised * 0.035 * i;
      s.g.position.set(
        0.012 * Math.sin(p.t * 0.9 + i * 1.7) * k + m.happy * 0.06 * k * Math.sin(p.reactT * 5 - i * 0.5) + 0.17 * m.puzzled * k * k,
        s.y + sit * (p.seatH - 0.02) + gap * above + hop + breath + jump + fly + (1 - come) * (0.7 + i * 0.12),
        dz + 0.1 * m.moved * k * k - 0.05 * k * m.surprised,
      );
      const seed = i * 2.1;
      s.g.rotation.set(
        0.05 * Math.sin(seed) + 0.2 * hop * 5 * 0.4 + 0.16 * m.moved * k + (1 - come) * 1.3,
        Math.sin(seed * 3) * 0.35 + (above ? 0.55 : -0.3) * Math.sin(this.chew) * (grind > 0.01 ? 1 : 0) + (1 - come) * 2.4 + m.delighted * 0.5 * Math.sin(p.reactT * 6 + i),
        0.04 * Math.cos(seed) - 0.3 * m.puzzled * k * k - m.happy * 0.07 * Math.sin(p.reactT * 5 - i * 0.5),
      );
      if (i === face) faceY = s.g.position.y + s.h / 2;
    });
    const f0 = this.stones[face]!.g;
    const f1 = this.stones[face + 1]!.g;
    const mid = faceY + gap * 0.5 - 0.004;
    const zc = (f0.position.z + f1.position.z) / 2;
    this.core.position.set(f0.position.x, mid, zc);
    this.core.scale.set(1, 0.9 + gap * 4, 1);
    this.glow.position.set(f0.position.x, mid, zc + 0.2);
    this.setHalo(this.glow, (0.25 + 0.75 * p.night) * (0.45 + 0.1 * Math.sin(p.t * 2.3) + 0.6 * m.delighted + 0.3 * yawn * eating));
    this.eyes.position.set((f0.position.x + f1.position.x) / 2 + 0.03 * Math.sin(p.t * 0.5) * (1 - eating), mid + 0.012 * eating, zc + 0.2);
    this.eyes.rotation.z = -0.25 * m.puzzled;
    // The eyes duck out of the way when the bowl comes through.
    this.eyes.visible = !(eating > 0.3 && inn > 0.25);
    this.setEyes(Math.max(m.happy, m.delighted, m.moved, p.wave), p.blink, m.surprised);

    this.pebbles.forEach((g, i) => {
      const s = i === 0 ? 1 : -1;
      const o = 0.04 * Math.sin(p.t * 1.4 + i * 2.4);
      const y0 = sit * (p.seatH - 0.02);
      tmp.set(s * 0.47, 0.62 + o + y0, 0.12 + 0.08 * Math.sin(S * 6.28 + i * 3.1) * p.walk);
      tmp.lerp(tb.set(s * 0.13, mid - 0.045, lerp(0.52, 0.32, inn)), eating);
      tmp.lerp(tb.set(s * 0.44, 1.35 + y0 + 0.08 * Math.sin(p.reactT * 12 + i), 0.12), m.delighted);
      tmp.lerp(tb.set(s * 0.3, mid + 0.02, 0.33), m.surprised * 0.9);
      if (i) tmp.lerp(tb.set(-0.16, mid - 0.16, 0.36), m.puzzled);
      tmp.lerp(tb.set(s * 0.07, 0.52 + y0, 0.4), m.moved);
      if (i) tmp.lerp(tb.set(-0.5 + 0.1 * Math.sin(p.t * 10), 1.35 + y0, 0.14), p.wave);
      g.position.copy(tmp);
      g.position.y += (1 - smooth(0.6, 1, p.gather)) * 0.7;
      g.rotation.set(0.2 + 0.9 * Math.max(m.delighted, i ? p.wave : 0), s * 0.3 + p.t * 0.1, s * 0.2);
    });
    this.bowl.visible = eating > 0.05;
    this.bowl.position.set(f0.position.x, mid - 0.055 + 0.03 * (1 - inn), lerp(0.52, 0.12, inn));
    this.bowl.scale.setScalar(smooth(0.05, 0.5, eating) * (1 - 0.15 * inn));
    this.filling.position.y = lerp(0.028, 0.062, p.bowl);
    this.filling.scale.setScalar(lerp(0.5, 0.96, p.bowl));
  }
}
const tmp = new THREE.Vector3();
const tb = new THREE.Vector3();
