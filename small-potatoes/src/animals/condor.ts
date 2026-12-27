import * as THREE from 'three';
import type { Script, Species } from './beast';
import { Bird, feather } from './bird';
import { eye } from './quad';
import type { Limb } from './rig';
import { limb, reach } from './rig';
import type { BoneDef, Paint, Shape, Style } from './sculpt';
import { MAT, Sculpt } from './sculpt';
import type { BehaviorOpts } from './types';
import type { V3 } from './util';
import { Rng, Spring, clamp, ease, lerp, mixC, mulC, noise3, rgb, sat, smooth, wrapAngle } from './util';

const EYE_DIR: V3 = [0.95, 0.08, 0.3];
const Y = 0.55;
const SHOULDER: V3 = [0.115, Y + 0.05, 0.12];
const ELBOW: V3 = [0.46, Y + 0.05, 0.02];
const WRIST: V3 = [0.82, Y + 0.05, 0.13];
const HAND: V3 = [1.0, Y + 0.05, 0.1];
/** Hinges along the forearm. Each turns three flight feathers as the wing folds. */
const SECONDARY = [0.455, 0.625, 0.795];
const BLACK = rgb(0x1f1c20);
const WHITE = rgb(0xe9e4d8);

const flip = (p: V3, x: number): V3 => [p[0] * x, p[1], p[2]];

function sculpt(coarse: boolean): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, Y, 0] },
    { name: 'neck1', parent: 'body', at: [0, Y + 0.05, 0.2] },
    { name: 'neck2', parent: 'neck1', at: [0, Y + 0.075, 0.3] },
    { name: 'head', parent: 'neck2', at: [0, Y + 0.09, 0.4] },
    { name: 'jaw', parent: 'head', at: [0, Y + 0.075, 0.425] },
    { name: 'lidL', parent: 'head', at: [0.036, Y + 0.107, 0.437] },
    { name: 'lidR', parent: 'head', at: [-0.036, Y + 0.107, 0.437] },
    { name: 'ruff', parent: 'neck1', at: [0, Y + 0.05, 0.2] },
    { name: 'tail', parent: 'body', at: [0, Y, -0.24] },
  ];
  for (const x of [1, -1]) {
    const n = x > 0 ? 'L' : 'R';
    bones.push(
      { name: `w1${n}`, parent: 'body', at: flip(SHOULDER, x) },
      { name: `w2${n}`, parent: `w1${n}`, at: flip(ELBOW, x) },
      { name: `w3${n}`, parent: `w2${n}`, at: flip(WRIST, x) },
      { name: `ter${n}`, parent: `w1${n}`, at: flip([0.25, Y + 0.05, 0.06], x) },
      ...SECONDARY.map((sx, i) => ({ name: `sec${n}${i}`, parent: `w2${n}`, at: flip([sx, Y + 0.05, lerp(0.02, 0.09, (sx - 0.4) / 0.45)], x) })),
      { name: `pri${n}`, parent: `w3${n}`, at: flip([0.9, Y + 0.05, 0.12], x) },
      { name: `out${n}`, parent: `w3${n}`, at: flip(HAND, x) },
      { name: `hu${n}`, parent: 'body', at: [0.07 * x, Y - 0.06, -0.06] },
      { name: `hl${n}`, parent: `hu${n}`, at: [0.08 * x, Y - 0.26, -0.12] },
      { name: `hf${n}`, parent: `hl${n}`, at: [0.08 * x, 0.028, -0.04] },
    );
  }
  const s = new Sculpt(bones);
  s.coarse = coarse;
  s.limb('body', [0, Y, -0.2], [0, Y + 0.01, 0.1], 0.09, 0.135, { k: 0.06 });
  s.blob('body', [0, Y - 0.02, 0.08], 0.135, { k: 0.06 });
  s.limb('body', [0, Y + 0.03, 0.12], [0, Y + 0.055, 0.22], 0.095, 0.06, { k: 0.06, to: 'neck1' });
  s.limb('neck1', [0, Y + 0.05, 0.2], [0, Y + 0.075, 0.3], 0.05, 0.036, { k: 0.02, to: 'neck2' });
  s.limb('neck2', [0, Y + 0.075, 0.3], [0, Y + 0.09, 0.39], 0.036, 0.034, { k: 0.02, to: 'head' });
  s.limb('head', [0, Y + 0.103, 0.395], [0, Y + 0.093, 0.45], 0.046, 0.03, { k: 0.02 });
  // The cock's comb runs from bill to crown.
  s.limb('head', [0, Y + 0.148, 0.405], [0, Y + 0.13, 0.474], 0.02, 0.014, { k: 0.014, scale: [0.55, 1, 1] });
  s.limb('head', [0, Y + 0.055, 0.4], [0, Y + 0.045, 0.365], 0.016, 0.012, { k: 0.016, scale: [0.6, 1, 1] });
  // The ruff: a fat white collar of down.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    s.blob('ruff', [Math.sin(a) * 0.062, Y + 0.052 + Math.cos(a) * 0.06, 0.222 + Math.cos(a) * -0.012], 0.036, { k: 0.02 });
  }
  for (const x of [1, -1]) {
    const n = x > 0 ? 'L' : 'R';
    // Feathered breeches over plain grey shanks.
    s.limb(`hu${n}`, [0.065 * x, Y - 0.05, -0.05], [0.08 * x, Y - 0.24, -0.115], 0.075, 0.034, { k: 0.05 });
    s.limb(`hl${n}`, [0.08 * x, Y - 0.26, -0.12], [0.08 * x, 0.045, -0.045], 0.024, 0.017, { k: 0.012 });
    for (const [tx, tz] of [[-0.032, 0.075], [0, 0.09], [0.032, 0.075], [0, -0.055]] as const)
      s.limb(`hf${n}`, [0.08 * x, 0.022, -0.04], [0.08 * x + tx, 0.012, -0.04 + tz], 0.015, 0.0085, { k: 0.01 });
  }
  const q = coarse ? 1.6 : 1;
  s.skin(
    [-0.24, -0.02, -0.36],
    [0.24, Y + 0.22, 0.54],
    {
      x: (x) => q * (x < 0.06 ? 0.0125 : 0.02),
      y: (y) => q * (y < 0.05 ? 0.013 : y > Y + 0.02 ? 0.0145 : 0.027),
      z: (z) => q * (z > 0.35 ? 0.0125 : z > 0.16 ? 0.018 : 0.026),
    },
    { tag: 'skin', mat: MAT.fur },
    0.015,
  );

  for (const x of [1, -1] as const) eye(s, x, [0.036, Y + 0.107, 0.437], EYE_DIR, 0.0125, rgb(0x6d4a45), rgb(0x5a1d12));
  // Ivory bill with a proper hook.
  const bill = (v: number): Style => ({ tag: 'bill', color: mixC(rgb(0x3a3230), rgb(0xe6d9ba), smooth(0.25, 0.6, v)), rough: 0.4 });
  s.tube('head', [[0, Y + 0.097, 0.455], [0, Y + 0.1, 0.5], [0, Y + 0.09, 0.535], [0, Y + 0.062, 0.547]], (t) => lerp(0.023, 0.005, t ** 1.4), bill, 7, 0.8);
  s.tube('jaw', [[0, Y + 0.078, 0.445], [0, Y + 0.075, 0.485], [0, Y + 0.077, 0.522]], (t) => lerp(0.016, 0.005, t), bill, 6, 0.8);

  for (const x of [1, -1]) {
    const n = x > 0 ? 'L' : 'R';
    const P = (p: V3) => flip(p, x);
    const dark = (k: number): ((v: number) => Style) => (v) => ({ tag: 'quill', color: mulC(BLACK, k * (1 - v * 0.25)), rough: 0.62 });
    // White panels cross the top of the wing and show when it folds.
    const pale = (k: number): ((v: number) => Style) => (v) => ({ tag: 'panel', color: mixC(mulC(WHITE, k), BLACK, smooth(0.66, 0.78, v)), rough: 0.7 });
    const up: V3 = [0, 1, 0];
    const primaries = coarse ? 6 : 8;
    for (let i = 0; i < primaries; i++) {
      const t = i / (primaries - 1);
      const a = lerp(1.35, -0.08, t);
      const r: V3 = [lerp(0.86, 1.01, t), Y + 0.05 - i * 0.0015, lerp(0.07, 0.11, t)];
      feather(s, [`pri${n}`, `out${n}`, t], P(r), P([Math.cos(a), -0.02, -Math.sin(a)]), up, lerp(0.46, 0.62, Math.sin(t * 2.4)), 0.088, dark(0.9 + (i % 2) * 0.25), -0.12);
    }
    const seconds = coarse ? 6 : 9;
    for (let i = 0; i < seconds; i++) {
      const t = i / (seconds - 1);
      const r: V3 = [lerp(0.4, 0.85, t), Y + 0.045 + (i % 2) * 0.003, lerp(0.02, 0.09, t)];
      feather(s, `sec${n}${Math.min(2, Math.floor(t * 3))}`, P(r), P([lerp(-0.08, 0.16, t), 0, -1]), up, 0.31, coarse ? 0.13 : 0.095, pale(0.94 + (i % 2) * 0.08), 0.06);
    }
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      feather(s, `ter${n}`, P([lerp(0.13, 0.36, t), Y + 0.05 + i * 0.002, lerp(0.07, 0.03, t)]), P([-0.05, 0, -1]), up, lerp(0.3, 0.35, t), 0.12, dark(1.1), 0.05);
    }
    // Coverts round off the leading edge.
    const line = [SHOULDER, ELBOW, WRIST, HAND];
    const along = (u: number): V3 => {
      const g = u * 3;
      const i = Math.min(2, Math.floor(g));
      const f = g - i;
      return line[i]!.map((c, k) => lerp(c, line[i + 1]![k]!, f)) as V3;
    };
    s.sheet(
      12,
      6,
      (u, v) => {
        const c = along(u);
        const a = v * Math.PI * 2;
        const chord = lerp(0.19, 0.1, u ** 2);
        const thick = lerp(0.045, 0.018, u);
        const z = Math.cos(a);
        return P([c[0], c[1] + Math.sin(a) * thick * (0.55 + 0.45 * z), c[2] - chord * 0.5 + z * chord * 0.62]);
      },
      { tag: 'covert', color: BLACK, fur: 0.012, mat: MAT.fur, rough: 0.8 },
      (u) => {
        const g = u * 3;
        const names = [`w1${n}`, `w2${n}`, `w3${n}`, `w3${n}`];
        const i = Math.min(2, Math.floor(g));
        const f = i === 2 ? 0 : smooth(0.55, 1, g - i) * 0.5;
        const b = i > 0 && i < 3 ? smooth(0.45, 0, g - i) * 0.5 : 0;
        return b > 0
          ? [[s.bone(names[i]!), s.bone(names[i - 1]!), 0, 0], [1 - b, b, 0, 0]]
          : [[s.bone(names[i]!), s.bone(names[Math.min(2, i + 1)]!), 0, 0], [1 - f, f, 0, 0]];
      },
      { flip: x < 0 },
    );
  }
  for (let i = -3; i <= 3; i++)
    feather(s, 'tail', [i * 0.013, Y + 0.02 - Math.abs(i) * 0.003, -0.22], [i * 0.1, -0.02, -1], [0, 1, 0], 0.29 - Math.abs(i) * 0.012, 0.075, (v) => ({ tag: 'quill', color: mulC(BLACK, 1.05 - v * 0.2), rough: 0.65 }), 0.03);
  return s.build();
}

function painter(seed: number): (v: Paint) => void {
  const rng = new Rng(seed + 77);
  const hen = seed % 3 === 0;
  const skin = mixC(rgb(0xb98276), rgb(0x8a7470), rng.next());
  const comb = mixC(rgb(0x8c5a54), rgb(0x6d5c60), rng.next());
  return (v) => {
    if (v.tag === 'covert') v.color = mulC(BLACK, 0.85 + 0.5 * noise3(v.x * 22, v.y * 20, v.z * 30));
    if (v.tag === 'lid') v.color = mulC(mixC(skin, rgb(0x4a4048), 0.35), 0.8);
    if (v.tag !== 'skin') return;
    const fr = Math.hypot(v.x, v.y - (Y + 0.052), (v.z - 0.222) * 1.7);
    const ruff = smooth(0.17, 0.262, v.z) * smooth(0.305, 0.27, v.z) * smooth(0.045, 0.062, fr);
    const bare = smooth(0.255, 0.285, v.z);
    const shank = smooth(Y - 0.23, Y - 0.27, v.y);
    let c = mulC(BLACK, 0.85 + noise3(v.x * 20, v.y * 20, v.z * 16) * 0.6);
    c = mixC(c, mulC(skin, 0.8 + 0.4 * noise3(v.x * 60, v.y * 60, v.z * 40)), bare);
    c = mixC(c, rgb(0x4a4048), smooth(Y + 0.12, Y + 0.14, v.y) * bare * 0.6);
    if (!hen) c = mixC(c, comb, smooth(0.38, 0.4, v.z) * smooth(Y + 0.138, Y + 0.15, v.y));
    c = mixC(c, WHITE, ruff * (1 - bare * 0.5));
    c = mixC(c, rgb(0x8d8680), shank);
    v.color = c;
    v.fur = lerp(lerp(0.017, 0.034, ruff), 0, Math.max(bare * (1 - ruff), shank));
    v.rough = lerp(0.85, 0.6, bare);
    v.soft = 0.6 * (1 - bare) * (1 - shank);
  };
}

let species: Species | null = null;
const target = new THREE.Vector3();
const bend = new THREE.Vector3(0, 0, -1);
const flat = new THREE.Quaternion();
const tuck = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

export class Condor extends Bird {
  readonly behaviors = ['idle', 'walk', 'rest', 'react', 'petted', 'soar', 'scout', 'auto'] as const;
  private readonly legs: { l: Limb; side: number }[];
  private beat = 0;
  private step = 0;
  private stepAmp = 0;
  private readonly lag = new Spring(2.2, 0.35);
  private aloft = false;

  constructor(seed: number) {
    species ??= {
      kind: 'condor',
      near: sculpt(false),
      far: sculpt(true),
      look: { fine: 75, short: 160, clump: 40, clumpMix: 0.2, stretch: 0.4, comb: [0, -0.3, -1.4], root: 0.6, tone: 0.4, rim: 0.7 },
      size: 0.95,
      centre: 0.5,
    };
    super(species, EYE_DIR, seed, painter(seed));
    this.mesh.boundingSphere!.radius = 1.9;
    this.setSize(this.rng.range(0.95, 1.12));
    this.legs = ['L', 'R'].map((n, i) => ({ l: limb(this.rig, `hu${n}`, `hl${n}`, `hf${n}`), side: i ? -1 : 1 }));
    for (const k of ['air', 'open', 'flap', 'neck', 'nose', 'tilt', 'lid', 'ruff', 'bow', 'lean', 'shake']) this.ch.aim(k, 0);
  }

  private get perchedYet(): boolean {
    return !this.aloft && this.ch.get('air') < 0.25;
  }

  protected stand(): void {
    this.ch.relax(4, ['air']);
    this.look(null);
  }

  protected locomote(dt: number): void {
    if (this.aloft) {
      this.steer(dt, false);
      this.floor(0.1);
      return;
    }
    this.vel.set(0, 0, 0);
    if (dt <= 0) return;
    const p = this.root.position;
    let turn = 0;
    let want = 0;
    if (this.goal) {
      const dx = this.goal.x - p.x;
      const dz = this.goal.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.06) this.goal = null;
      else {
        const off = wrapAngle(Math.atan2(dx, dz) - this.root.rotation.y);
        turn = clamp(off * 4, -2, 2);
        want = 0.42 * Math.max(0, Math.cos(off));
      }
    } else if (this.turnTo !== null) turn = clamp(wrapAngle(this.turnTo - this.root.rotation.y) * 4, -2, 2);
    this.speed = lerp(this.speed, want, ease(6, dt));
    this.turning = lerp(this.turning, turn, ease(8, dt));
    this.root.rotation.y += this.turning * dt;
    if (this.speed > 0.02) {
      const a = this.root.rotation.y;
      p.x += Math.sin(a) * this.speed * dt;
      p.z += Math.cos(a) * this.speed * dt;
      p.y = lerp(p.y, this.ctx.groundAt(p.x, p.z), ease(14, dt));
    }
  }

  protected *travel(to: THREE.Vector3): Script {
    const p = this.root.position;
    const far = Math.hypot(to.x - p.x, to.z - p.z) > 2.5 || Math.abs(to.y - p.y) > 0.4;
    if (!far && this.perchedYet) {
      this.goal = to;
      while (this.goal) yield;
      return;
    }
    yield* this.takeOff();
    const rise = Math.max(p.y, to.y) + 1.6;
    yield* this.flyTo(new THREE.Vector3(lerp(p.x, to.x, 0.6), rise, lerp(p.z, to.z, 0.6)), 0.8);
    yield* this.land(to);
  }

  private *takeOff(): Script {
    if (this.aloft) return;
    this.ch.relax(5, ['air']);
    this.look(null);
    this.turnTo = null;
    this.ch.aim('bow', 0.8, 6);
    this.ch.aim('open', 1, 5);
    yield* this.hold(0.45);
    this.ch.aim('bow', 0, 6);
    this.ch.aim('air', 1, 3.2);
    this.ch.aim('flap', 1, 10);
    this.ch.aim('open', 1, 8);
    this.aloft = true;
    this.topSpeed = 2.4;
    this.accel = 2;
    const a = this.root.rotation.y;
    const p = this.root.position;
    this.dest = new THREE.Vector3(p.x + Math.sin(a) * 2, p.y + 1.8, p.z + Math.cos(a) * 2);
    yield* this.hold(1.3);
    this.dest = null;
    this.ch.aim('flap', 0.15, 1);
    this.topSpeed = 3.4;
    this.yawRate = 1.5;
  }

  private *land(at: THREE.Vector3): Script {
    this.topSpeed = 2.6;
    yield* this.flyTo(at.clone().setY(at.y + 0.7), 0.45);
    this.ch.aim('flap', 1, 6);
    this.ch.aim('air', 0.35, 3);
    this.topSpeed = 1.2;
    this.accel = 5;
    yield* this.flyTo(at, 0.05);
    this.root.position.copy(at);
    this.aloft = false;
    this.dest = null;
    this.speed = 0;
    this.bank = 0;
    this.ch.aim('air', 0, 5);
    this.ch.aim('flap', 0, 5);
    this.ch.aim('open', 0.8, 5);
    this.ch.aim('bow', 0.4, 7);
    yield* this.hold(0.35);
    this.ch.aim('bow', 0, 4);
    this.ch.aim('open', 0, 2);
    // Every landing is followed by a look round to see who noticed.
    yield* this.hold(0.8);
  }

  private *ground(): Script {
    if (!this.aloft) return;
    const p = this.root.position;
    const spot = Math.hypot(this.home.x - p.x, this.home.z - p.z) < 14 ? this.home.clone() : new THREE.Vector3(p.x, 0, p.z);
    if (spot !== this.home && spot.y === 0) spot.y = this.ctx.groundAt(spot.x, spot.z);
    yield* this.land(spot);
  }

  protected make(name: string, o: BehaviorOpts): Script {
    switch (name) {
      case 'walk':
        return this.waddle(o);
      case 'rest':
        return this.sun(o);
      case 'react':
        return this.salute();
      case 'petted':
        return this.puff();
      case 'soar':
        return this.soar(o);
      case 'scout':
        return this.scout(o);
      case 'auto':
        return this.live(o);
      default:
        return this.idle(o);
    }
  }

  private *peer(sec: number): Script {
    const end = this.t + sec;
    while (this.t < end) {
      const a = this.root.rotation.y + this.rng.range(-1.4, 1.4);
      const p = this.root.position;
      this.look(target.set(p.x + Math.sin(a) * 5, p.y + this.rng.range(-0.5, 1.2), p.z + Math.cos(a) * 5));
      this.ch.aim('tilt', this.rng.range(-0.4, 0.4), 9);
      yield* this.hold(this.rng.range(0.7, 2.2));
    }
    this.look(null);
    this.ch.aim('tilt', 0, 6);
  }

  private *idle(o: BehaviorOpts): Script {
    yield* this.ground();
    this.stand();
    const end = this.t + this.span(o);
    while (this.t < end) {
      yield* this.peer(this.rng.range(3, 6));
      if (this.rng.chance(0.4)) {
        // Straightens a feather that was already straight.
        this.ch.aim('preen', this.rng.chance(0.5) ? 1 : -1, 4);
        yield* this.hold(0.8);
        yield* this.hold(1.4, (t) => this.ch.aim('nose', 0.5 + Math.sin(t * 16) * 0.14, 20));
        this.ch.aim('nose', 0, 5);
        this.ch.aim('preen', 0, 4);
        yield* this.hold(0.6);
      }
      if (this.playerDistance() < 4) {
        this.lookAtPlayer();
        yield* this.hold(1.6);
      }
    }
  }

  private *waddle(o: BehaviorOpts): Script {
    yield* this.ground();
    this.stand();
    const end = this.t + this.span(o);
    while (this.t < end) {
      const to = this.spot(Math.min(o.radius ?? 1.6, 2.2), o.canStand);
      if (to) {
        this.goal = to;
        while (this.goal) yield;
      }
      yield* this.peer(this.rng.range(1.5, 3.5));
    }
  }

  /** By day it hangs its wings out like washing. By night it sinks into its ruff. */
  private *sun(o: BehaviorOpts): Script {
    yield* this.ground();
    this.stand();
    const end = this.t + this.span(o);
    while (this.t < end) {
      const day = this.ctx.night < 0.5;
      this.ch.aim('open', day ? 0.93 : 0, 1.6);
      this.ch.aim('lid', day ? 0.75 : 1, 1.2);
      this.ch.aim('neck', day ? -0.1 : 0.75, 1.4);
      this.ch.aim('ruff', day ? 0.2 : 0.7, 1.4);
      this.ch.aim('nose', day ? -0.15 : 0.25, 1.4);
      if (this.rng.chance(0.004)) this.ch.aim('tilt', this.rng.range(-0.3, 0.3), 1);
      yield;
    }
  }

  private *salute(): Script {
    if (this.aloft) {
      yield* this.hold(1.2, () => this.lookAtPlayer());
      return;
    }
    this.stand();
    this.lookAtPlayer();
    this.ch.aim('tilt', 0.7, 8);
    yield* this.hold(0.9);
    this.ch.aim('tilt', -0.7, 8);
    yield* this.hold(0.8);
    this.ch.aim('tilt', 0, 8);
    this.facePoint(this.ctx.playerPos);
    yield* this.hold(0.6);
    this.turnTo = null;
    // An old gentleman's bow, coat and all.
    this.ch.aim('open', 0.62, 5);
    this.ch.aim('ruff', 1, 5);
    yield* this.hold(0.5);
    this.look(null);
    this.ch.aim('bow', 1, 3.5);
    this.ch.aim('nose', 0.5, 4);
    yield* this.hold(1.3);
    this.stand();
    yield* this.hold(1);
  }

  private *puff(): Script {
    if (this.aloft) return;
    this.stand();
    this.ch.aim('ruff', 1.2, 3);
    this.ch.aim('neck', 0.7, 2.4);
    this.ch.aim('lid', 1, 3);
    this.ch.aim('lean', 1, 2);
    yield* this.hold(2.6);
    this.ch.aim('lean', 0, 3);
    this.ch.aim('lid', 0, 6);
    this.ch.aim('neck', -0.2, 5);
    this.ch.snap('shake', 1);
    this.ch.aim('shake', 0, 2.2);
    this.ch.aim('open', 0.3, 7);
    yield* this.hold(0.9);
    this.stand();
    yield* this.hold(0.7);
  }

  /** Rides a slow circle above `home`. */
  private *soar(o: BehaviorOpts, centre = this.home.clone(), laps = Infinity): Script {
    yield* this.takeOff();
    const r = o.radius ?? 7;
    const h = o.altitude ?? 6;
    const p = this.root.position;
    let a = Math.atan2(p.x - centre.x, p.z - centre.z);
    const end = this.t + this.span(o);
    let gone = 0;
    let flap = this.t + 4;
    const w = 2.9 / r;
    this.topSpeed = 4.2;
    while (this.t < end && gone < laps * Math.PI * 2) {
      a += w * this.dt;
      gone += w * this.dt;
      const lead = a + 0.5;
      const y = this.ctx.groundAt(centre.x, centre.z) + h + Math.sin(this.t * 0.35) * 0.5;
      this.dest = target.set(centre.x + Math.sin(lead) * r, y, centre.z + Math.cos(lead) * r).clone();
      if (this.t > flap) {
        flap = this.t + this.rng.range(5, 10);
        this.ch.aim('flap', this.ch.get('flap') > 0.4 ? 0 : 0.8, 2);
      } else if (this.t > flap - 3.5) this.ch.aim('flap', 0, 1.5);
      this.look(centre);
      yield;
    }
    this.dest = null;
    this.look(null);
    if (laps === Infinity) yield* this.ground();
  }

  /** Circles over a spot worth finding, so it can be seen from any terrace. */
  private *scout(o: BehaviorOpts): Script {
    const back = this.home.clone();
    const a = this.root.rotation.y;
    const p = this.root.position;
    const spot = (o.target ?? new THREE.Vector3(p.x + Math.sin(a) * 6, p.y, p.z + Math.cos(a) * 6)).clone();
    this.look(spot);
    yield* this.hold(0.7);
    yield* this.takeOff();
    const h = o.altitude ?? 3.6;
    yield* this.flyTo(new THREE.Vector3(spot.x, this.ctx.groundAt(spot.x, spot.z) + h, spot.z), 1.8);
    this.emit('help', 'scout', spot);
    yield* this.soar({ radius: o.radius ?? 2.6, altitude: h }, spot, 2.5);
    yield* this.land(back);
  }

  private *live(o: BehaviorOpts): Script {
    for (;;) {
      const r = this.rng.next();
      if (r < 0.3 && this.ctx.night < 0.6) yield* this.soar({ ...o, duration: this.rng.range(22, 40) });
      else if (r < 0.6) yield* this.idle({ duration: this.rng.range(8, 14) });
      else if (r < 0.75 && this.playerDistance() < 4) yield* this.salute();
      else yield* this.sun({ duration: this.rng.range(12, 20) });
    }
  }

  protected animate(dt: number): void {
    const { rig } = this;
    const c = (k: string) => this.ch.get(k);
    const air = c('air');
    const open = Math.max(c('open'), air);
    this.beat += dt * lerp(1.1, 1.75, c('flap'));
    const w = this.beat * Math.PI * 2;
    const flap = c('flap') * open;
    const down = Math.sin(w) * flap;
    const trail = Math.sin(w - 0.9) * flap;
    const shake = c('shake') * Math.sin(this.t * 32);

    const moving = clamp(this.speed / 0.3 + Math.abs(this.turning) * 0.3, 0, 1) * (1 - air);
    this.stepAmp = lerp(this.stepAmp, moving, ease(8, dt));
    this.step = (this.step + dt * 1.35 * Math.max(moving, 0.001)) % 1;
    const sp = this.step * Math.PI * 2;

    const bow = c('bow');
    const climb = clamp(-this.vel.y * 0.22, -0.45, 0.4) * air;
    const body = rig.get('body');
    const breath = Math.sin(this.t * 1.7);
    body.position.set(
      Math.sin(sp) * 0.025 * this.stepAmp + c('lean') * 0.03,
      lerp(Y - 0.03 - bow * 0.03, 0.35 - down * 0.05, air) + Math.abs(Math.cos(sp)) * 0.014 * this.stepAmp,
      0,
    );
    const pitch = lerp(-0.92 + bow * 0.75, climb - 0.05, air);
    body.rotation.set(pitch, 0, lerp(Math.sin(sp) * 0.13 * this.stepAmp - c('lean') * 0.16 + shake * 0.12, this.bank, air));

    this.watch(1.5, 0.75);
    const yaw = c('gy') * lerp(1, 0.5, air);
    const preen = c('preen');
    const neck = c('neck');
    // The neck makes an S when perched and lies straight in flight.
    const n1 = lerp(-0.25 + neck * 0.5, 0.05, air);
    const n2 = lerp(0.42 + neck * 0.35, 0, air);
    rig.get('neck1').rotation.set(n1, yaw * 0.35 + preen * 0.9, 0);
    rig.get('neck2').rotation.set(n2, yaw * 0.3 + preen * 0.8, 0);
    rig.get('head').rotation.set(
      -(pitch * (1 - Math.abs(preen) * 0.6)) - n1 - n2 + c('nose') - c('gp') * 0.8 + Math.sin(sp * 2) * 0.09 * this.stepAmp + 0.05,
      yaw * 0.35 + preen * 0.5,
      c('tilt') + shake * 0.4,
      'YXZ',
    );
    rig.get('neck1').position.z = 0.2 + Math.sin(sp * 2) * 0.012 * this.stepAmp - neck * 0.045;
    rig.get('ruff').scale.setScalar(1 + c('ruff') * 0.28 + breath * 0.012);
    rig.get('jaw').rotation.x = c('bill') * 0.3;
    this.lidOpen = 1.9;
    this.blink(dt);

    const lag = this.lag.step(-this.turning * 0.1 * air, dt);
    const fold = 1 - open;
    for (const { side } of this.legs) {
      const n = side > 0 ? 'L' : 'R';
      const sunny = open * (1 - air);
      const w1 = rig.get(`w1${n}`);
      w1.rotation.order = 'ZYX';
      // Fold in the plane of the wing, then drop the packet against the flank.
      const lift = lerp(-1.18, lerp(0.16, 0.1, air) + down * 0.62 - sunny * 0.12, open);
      w1.rotation.set(
        lerp(0.06, down * -0.18 + sunny * 0.55, open),
        side * (lerp(1.42, 0.06 + (1 - air) * 0.12, open)),
        side * lift + shake * 0.12,
      );
      rig.get(`w2${n}`).rotation.set(0, side * lerp(-2.92, -0.05, open), side * open * (trail * 0.4 - 0.04));
      rig.get(`w3${n}`).rotation.set(0, side * lerp(2.9, 0.02 + lag, open), side * open * (Math.sin(w - 1.5) * flap * 0.45 + 0.08 * air));
      rig.get(`ter${n}`).rotation.set(0, side * lerp(-1.36, 0, open), 0);
      for (const i of [0, 1, 2]) rig.get(`sec${n}${i}`).rotation.set(0, side * lerp(1.62 + i * 0.05, 0, open), 0);
      rig.get(`pri${n}`).rotation.set(0, side * lerp(-1.18, 0, open), side * 0.05 * air);
      // Fingertips bend up under load.
      rig.get(`out${n}`).rotation.set(0, side * fold * 0.12, side * (0.2 * air - trail * 0.25));
    }
    rig.get('tail').rotation.set(lerp(0.42, 0.05 - climb * 0.6, air), this.bank * 0.3, this.bank * 0.4);

    for (const { l, side } of this.legs) {
      const ph = (this.step + (side > 0 ? 0 : 0.5)) % 1;
      const swing = ph > 0.55 ? Math.sin(((ph - 0.55) / 0.45) * Math.PI) : 0;
      const z = (ph < 0.55 ? lerp(0.5, -0.5, ph / 0.55) : lerp(-0.5, 0.5, (ph - 0.55) / 0.45)) * 0.2 * this.stepAmp;
      target.set(l.home.x, l.home.y + swing * 0.09 * this.stepAmp, 0.055 + z);
      if (air > 0.001) {
        tuck.set(0.06 * side, -0.1, -0.3).applyQuaternion(body.quaternion).add(body.position);
        target.lerp(tuck, sat(air * 1.4 - 0.2));
      }
      reach(rig, l, target, bend, flat.setFromAxisAngle(X, swing * 0.7 * this.stepAmp + air * 1.4));
    }
    this.mat.coat.uBreath.value = breath * 0.004;
    this.mat.coat.uFurLen.value = 1 + c('ruff') * 0.4;
    this.mat.coat.uSway.value.set(shake * 0.5, 0, -air * 0.2);
  }
}
