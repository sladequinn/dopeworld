import * as THREE from 'three';
import type { Script, Species } from './beast';
import type { QuadPlan } from './quad';
import { Quad, ear, eye } from './quad';
import type { Paint, Shape } from './sculpt';
import { MAT, Sculpt } from './sculpt';
import type { Balanced, BehaviorOpts } from './types';
import type { V3 } from './util';
import { Rng, YARN, lerp, mixC, mulC, noise3, rgb, sat, smooth } from './util';

const EYE_DIR: V3 = [0.93, 0.2, 0.32];

function sculpt(coarse: boolean): Shape {
  const s = new Sculpt([
    { name: 'body', parent: null, at: [0, 0.37, 0] },
    { name: 'pelvis', parent: 'body', at: [0, 0.38, -0.14] },
    { name: 'chest', parent: 'body', at: [0, 0.38, 0.14] },
    { name: 'neck1', parent: 'chest', at: [0, 0.43, 0.3] },
    { name: 'head', parent: 'neck1', at: [0, 0.52, 0.42] },
    { name: 'jaw', parent: 'head', at: [0, 0.47, 0.47] },
    { name: 'earL', parent: 'head', at: [0.075, 0.645, 0.405] },
    { name: 'earR', parent: 'head', at: [-0.075, 0.645, 0.405] },
    { name: 'lidL', parent: 'head', at: [0.082, 0.6, 0.524] },
    { name: 'lidR', parent: 'head', at: [-0.082, 0.6, 0.524] },
    { name: 'hat1', parent: 'head', at: [0, 0.655, 0.45] },
    { name: 'hat2', parent: 'head', at: [0, 0.655, 0.45] },
    { name: 'hat3', parent: 'head', at: [0, 0.655, 0.45] },
    ...[1, -1].flatMap((x) => {
      const n = x > 0 ? 'L' : 'R';
      return [
        { name: `fu${n}`, parent: 'chest', at: [0.125 * x, 0.31, 0.24] as V3 },
        { name: `fl${n}`, parent: `fu${n}`, at: [0.13 * x, 0.17, 0.215] as V3 },
        { name: `ff${n}`, parent: `fl${n}`, at: [0.13 * x, 0.035, 0.245] as V3 },
        { name: `hu${n}`, parent: 'pelvis', at: [0.125 * x, 0.32, -0.26] as V3 },
        { name: `hl${n}`, parent: `hu${n}`, at: [0.14 * x, 0.16, -0.32] as V3 },
        { name: `hf${n}`, parent: `hl${n}`, at: [0.14 * x, 0.035, -0.29] as V3 },
      ];
    }),
  ]);

  s.coarse = coarse;
  s.limb('pelvis', [0, 0.385, -0.25], [0, 0.375, 0.2], 0.225, 0.2, { to: 'chest', k: 0.1, scale: [0.96, 1, 1] });
  s.blob('pelvis', [0, 0.36, -0.3], 0.2, { k: 0.12 });
  s.blob('body', [0, 0.32, -0.03], 0.215, { k: 0.12, scale: [1.02, 0.9, 1.2] });
  s.limb('chest', [0, 0.4, 0.24], [0, 0.5, 0.4], 0.175, 0.135, { to: 'neck1', k: 0.1 });
  // A long, deep, blunt head: the muzzle ends like a shoebox with rounded corners.
  s.limb('head', [0, 0.535, 0.4], [0, 0.53, 0.56], 0.118, 0.098, { k: 0.07 });
  s.limb('head', [0, 0.6, 0.42], [0, 0.578, 0.62], 0.06, 0.05, { k: 0.06 });
  for (const x of [1, -1]) {
    s.limb('head', [0.038 * x, 0.51, 0.52], [0.034 * x, 0.51, 0.678], 0.072, 0.064, { k: 0.045 });
    s.blob('head', [0.03 * x, 0.568, 0.69], 0.042, { k: 0.035 });
    s.blob('head', [0.06 * x, 0.475, 0.47], 0.075, { k: 0.06 });
    // Brow over the eye.
    s.blob('head', [0.066 * x, 0.612, 0.508], 0.034, { k: 0.04 });
  }
  s.limb('jaw', [0, 0.452, 0.47], [0, 0.45, 0.655], 0.06, 0.048, { k: 0.035 });
  for (const x of [1, -1]) {
    const n = x > 0 ? 'L' : 'R';
    s.limb('chest', [0.1 * x, 0.36, 0.2], [0.125 * x, 0.27, 0.23], 0.1, 0.07, { k: 0.08, to: `fu${n}` });
    s.limb(`fu${n}`, [0.125 * x, 0.28, 0.235], [0.13 * x, 0.17, 0.218], 0.068, 0.05, { k: 0.05 });
    s.limb(`fl${n}`, [0.13 * x, 0.17, 0.215], [0.13 * x, 0.05, 0.24], 0.047, 0.036, { k: 0.03 });
    s.blob('pelvis', [0.1 * x, 0.32, -0.26], 0.14, { k: 0.1 });
    s.limb(`hu${n}`, [0.125 * x, 0.3, -0.25], [0.14 * x, 0.17, -0.31], 0.105, 0.06, { k: 0.07 });
    s.limb(`hl${n}`, [0.14 * x, 0.17, -0.32], [0.14 * x, 0.05, -0.295], 0.052, 0.038, { k: 0.03 });
    for (const [t, len] of [[-1, 0.045], [0, 0.058], [1, 0.045]] as const) {
      s.limb(`ff${n}`, [0.13 * x + t * 0.014, 0.028, 0.245], [0.13 * x + t * 0.03, 0.017, 0.255 + len], 0.026, 0.017, { k: 0.018 });
      s.limb(`hf${n}`, [0.14 * x + t * 0.014, 0.028, -0.285], [0.14 * x + t * 0.03, 0.017, -0.265 + len], 0.027, 0.017, { k: 0.018 });
    }
    s.blob('head', [0.106 * x, 0.6, 0.53], 0.024, { k: 0.016, cut: true });
    // Heavy lid folds, so a drowsy eye sinks into the face.
    s.limb('head', [0.072 * x, 0.63, 0.495], [0.074 * x, 0.624, 0.55], 0.021, 0.015, { k: 0.014 });
    s.limb('head', [0.078 * x, 0.571, 0.505], [0.076 * x, 0.572, 0.555], 0.02, 0.016, { k: 0.014 });
  }
  s.relief((x, y, z) => (noise3(x * 11, y * 11, z * 7) - 0.5) * 0.012 * smooth(0.45, 0.2, z));

  const q = coarse ? 1.6 : 1;
  s.skin(
    [-0.3, -0.02, -0.56],
    [0.3, 0.72, 0.8],
    {
      x: (x) => q * (x < 0.09 ? 0.021 : 0.028),
      y: (y) => q * (y < 0.08 ? 0.02 : y > 0.42 ? 0.021 : 0.044),
      z: (z) => q * (z > 0.38 ? 0.022 : z > 0.2 || z < -0.2 ? 0.032 : 0.062),
    },
    { tag: 'skin', mat: MAT.fur },
    0.022,
  );

  for (const x of [1, -1] as const) {
    // Slit nostrils, wide apart.
    const nostril = s.project([0.026 * x, 0.56, 0.68], [0.12 * x, 0.28, 1], 0.0005);
    s.ball('head', nostril, [0.0125, 0.0065, 0.005], { tag: 'nostril', color: [0.006, 0.004, 0.004], rough: 0.6 }, {
      seg: [8, 5], rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0.3 * x, 0.65 * x)),
    });
    eye(s, x, [0.082, 0.6, 0.524], EYE_DIR, 0.0265, rgb(0x5a3a26), rgb(0x1c0f0a));
    ear(s, x > 0 ? 'earL' : 'earR', x, [0.072, 0.638, 0.4], [0.092, 0.7, 0.385], [0.75, 0, 0.66], (t) => 0.029 * Math.sin(Math.PI * (0.2 + 0.72 * t)) ** 0.7, {
      cup: 0.75, inner: rgb(0x4a2c22), outer: rgb(0x6b4527), fur: 0.005, seg: [5, 5],
    });
    if (!coarse)
      for (let i = 0; i < 6; i++) {
        const y = 0.5 + (i % 3) * 0.02;
        const z = 0.645 - Math.floor(i / 3) * 0.028;
        const root = s.project([0, y, z], [x, 0, 0], -0.002);
        s.tube('head', [root, [root[0] + 0.05 * x, y + 0.004, z + 0.016], [root[0] + 0.088 * x, y - 0.022, z + 0.014]], (t) => lerp(0.0014, 0.0004, t), { tag: 'whisker', color: rgb(0x2a1a12) }, 3);
      }
  }

  const lip = [-1, -0.5, 0, 0.5, 1].map((u) => s.project([0.045 * u, 0.487 - 0.012 * Math.abs(u), 0.6], [u * 0.5, 0, 1], 0.004));
  s.tube('head', lip, () => 0.003, { tag: 'nostril', color: rgb(0x1a0d0a) }, 3);
  s.tube('head', [s.project([0, 0.545, 0.65], [0, 0, 1], 0.001), s.project([0, 0.49, 0.65], [0, 0, 1], 0.003)], () => 0.0026, { tag: 'nostril', color: rgb(0x1a0d0a) }, 3);

  // Things worth balancing. Each hides at zero scale until asked for.
  const lump = (t: V3) => 1 + (noise3(t[0] * 40, t[1] * 40, t[2] * 40) - 0.5) * 0.25;
  const purple = rgb(0x5b2a63);
  s.ball('hat1', [0, 0.692, 0.45], [0.058, 0.042, 0.043], (u, v) => ({
    tag: 'hat', rough: 0.7,
    color: mulC(mixC(purple, rgb(0xd7a44e), noise3(u * 9, v * 6, 2) > 0.66 ? 0.85 : 0), lump([u, v, 0])),
  }), { seg: [12, 8], rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.5, 0.08)) });
  s.ball('hat2', [0, 0.69, 0.45], [0.037, 0.039, 0.037], { tag: 'hat', color: rgb(0x9dbb2f), rough: 0.45 }, { seg: [12, 8] });
  s.sheet(1, 3, (u, v) => [(u - 0.5) * 0.028 * Math.sin(v * Math.PI) + v * 0.045, 0.728 + Math.sin(v * 2.4) * 0.018, 0.45 + (u - 0.5) * 0.024 * Math.sin(v * Math.PI)], { tag: 'hat', color: rgb(0x3c7a2d) }, 'hat2', { double: 0.0008 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    s.sheet(2, 3, (u, v) => {
      const w = (u - 0.5) * 0.058 * Math.sin(Math.min(1, v * 1.1 + 0.12) * Math.PI);
      const r = 0.006 + v * 0.06;
      return [Math.cos(a) * r - Math.sin(a) * w, 0.689 + Math.sin(v * 1.9) * 0.02, 0.45 + Math.sin(a) * r + Math.cos(a) * w];
    }, { tag: 'hat', color: i % 2 ? YARN.magenta : rgb(0xe8478c), rough: 0.7 }, 'hat3', { double: 0.0008 });
  }
  s.ball('hat3', [0, 0.7, 0.45], [0.019, 0.014, 0.019], { tag: 'hat', color: YARN.marigold }, { seg: [8, 5] });
  return s.build();
}

let species: Species | null = null;
const PLAN: QuadPlan = {
  legs: [
    { bones: ['huL', 'hlL', 'hfL'], fore: false, bend: -1, phase: 0, lie: [0.17, 0.02, -0.2], sit: [0.17, 0.035, -0.2] },
    { bones: ['fuL', 'flL', 'ffL'], fore: true, bend: -1, phase: 0.27, lie: [0.12, 0.02, 0.36] },
    { bones: ['huR', 'hlR', 'hfR'], fore: false, bend: -1, phase: 0.5, lie: [-0.17, 0.02, -0.2], sit: [-0.17, 0.035, -0.2] },
    { bones: ['fuR', 'flR', 'ffR'], fore: true, bend: -1, phase: 0.77, lie: [-0.12, 0.02, 0.36] },
  ],
  neck: [['neck1', 1]],
  speed: 0.62,
  stride: 0.4,
  duty: 0.66,
  lift: 0.055,
  bob: 0.008,
  sway: 0.035,
  nod: 0.045,
  hop: 0,
  turnRate: 1.7,
  lieDrop: 0.205,
  sitDrop: 0.1,
  sitPitch: 0.42,
  yawMax: 1.05,
  lidOpen: 2.0,
};

const COATS: [number, number][] = [
  [0x8f6a49, 0xb39469],
  [0x7d5738, 0xa27c52],
  [0xa07e58, 0xc2a37a],
  [0x6a4a35, 0x8d6a4b],
];

function painter(seed: number): (v: Paint) => void {
  const rng = new Rng(seed);
  const [a, b] = rng.pick(COATS);
  const coat = rgb(a);
  const pale = rgb(b);
  const dark = rgb(0x3a241a);
  const off = rng.range(0, 50);
  const mask = rng.range(0.55, 0.9);
  return (v) => {
    if (v.tag === 'earOut') {
      v.color = mixC(coat, dark, 0.35);
      return;
    }
    if (v.tag === 'lid') v.color = mixC(mixC(coat, pale, 0.3), dark, 0.12);
    if (v.tag !== 'skin') return;
    const patch = noise3(v.x * 7 + off, v.y * 7, v.z * 5);
    let c = mixC(coat, pale, sat(patch * 0.7 + smooth(0.35, 0.12, v.y) * 0.5));
    c = mixC(c, mulC(coat, 0.72), smooth(0.5, 0.95, v.ny) * 0.5 * smooth(0.35, 0.1, v.z));
    const muzzle = smooth(0.58, 0.73, v.z) * smooth(0.44, 0.52, v.y);
    c = mixC(c, dark, muzzle * mask);
    const foot = smooth(0.13, 0.03, v.y);
    c = mixC(c, dark, foot * 0.85);
    const nose = smooth(0.7, 0.732, v.z) * smooth(0.51, 0.56, v.y);
    c = mixC(c, rgb(0x211412), nose * 0.85);
    v.color = c;
    const face = smooth(0.42, 0.56, v.z);
    v.fur = lerp(0.034, 0.0065, face) * (1 - 0.75 * foot) * (1 - 0.8 * nose);
    v.fur = lerp(v.fur, 0.012, smooth(0.24, 0.1, v.y));
    const socket = Math.hypot(Math.abs(v.x) - 0.082, v.y - 0.6, v.z - 0.524);
    if (socket < 0.056) {
      v.fur *= smooth(0.026, 0.05, socket);
      v.color = mixC(dark, v.color, 0.55 + 0.45 * smooth(0.027, 0.036, socket));
    }
    v.rough = lerp(0.82, 0.5, nose);
    v.soft = smooth(0.35, 0.1, Math.abs(v.z)) * smooth(0.15, 0.3, v.y);
  };
}

const at = new THREE.Vector3();
const HATS: Record<Balanced, string | null> = { none: null, potato: 'hat1', lime: 'hat2', flower: 'hat3' };

export class Capybara extends Quad {
  readonly behaviors = ['idle', 'walk', 'rest', 'react', 'petted', 'soak', 'sniff', 'auto'] as const;
  private readonly appetite: Balanced;

  constructor(seed: number) {
    species ??= {
      kind: 'capybara',
      near: sculpt(false),
      far: sculpt(true),
      look: { fine: 95, short: 230, clump: 26, clumpMix: 0.3, stretch: 0.28, comb: [0, -0.55, -1.15], root: 0.6, tone: 0.34, rim: 0.5 },
      size: 0.75,
      centre: 0.36,
    };
    super(species, PLAN, EYE_DIR, seed, painter(seed));
    this.setSize(this.rng.range(0.88, 1.12));
    this.mat.coat.uFurLen.value = this.rng.range(0.85, 1.25);
    this.mat.coat.uPlump.value = this.rng.range(-0.1, 0.6);
    this.rig.get('head').scale.setScalar(this.rng.range(0.97, 1.08));
    this.appetite = this.rng.pick(['potato', 'lime', 'flower'] as const);
    this.earRest = { out: 0.1, back: 0 };
    for (const h of ['hat1', 'hat2', 'hat3']) this.ch.snap(h, 0);
    this.ch.snap('wet', 0);
    this.ch.snap('waterline', 0.3);
  }

  private hat(item: Balanced): void {
    for (const k of Object.keys(HATS) as Balanced[]) {
      const bone = HATS[k];
      if (bone) this.ch.aim(bone, k === item ? 1 : 0, 7);
    }
  }

  protected override stand(): void {
    this.calm(3.2, ['wet', 'waterline']);
    this.look(null);
  }

  protected make(name: string, o: BehaviorOpts): Script {
    switch (name) {
      case 'walk':
        return this.wander(o, () => this.pause());
      case 'rest':
        return this.loaf(o);
      case 'react':
        return this.notice();
      case 'petted':
        return this.melt();
      case 'soak':
        return this.soak(o);
      case 'sniff':
        return this.sniff(o);
      case 'auto':
        return this.live(o);
      default:
        return this.idle(o);
    }
  }

  private *pause(): Script {
    if (this.rng.chance(0.45)) yield* this.nibble(this.rng.range(2, 4));
    else yield* this.lookAround(this.rng.range(2, 5));
  }

  private *nibble(sec: number): Script {
    this.ch.aim('neck', 0.75, 3);
    this.ch.aim('nose', 0.75, 3);
    this.ch.aim('pitch', 0.07, 3);
    this.ch.aim('chew', 1, 3);
    yield* this.hold(sec);
    this.calm(3);
    this.ch.aim('chew', 1);
    yield* this.hold(1.4);
    this.ch.aim('chew', 0);
  }

  private *idle(o: BehaviorOpts): Script {
    this.stand();
    if (o.balance) this.hat(o.balance);
    const end = this.t + this.span(o);
    while (this.t < end) {
      this.ch.aim('shift', this.rng.range(-0.02, 0.02), 1.5);
      this.ch.aim('lid', this.rng.range(0.12, 0.4), 2);
      if (this.playerDistance() < 3.5) {
        this.lookAtPlayer();
        yield* this.hold(2.4);
      }
      if (this.rng.chance(0.3)) yield* this.nibble(2.5);
      else yield* this.lookAround(this.rng.range(2, 4));
    }
  }

  private lieDown(): void {
    this.calm(2.6, ['wet', 'waterline', 'hat1', 'hat2', 'hat3']);
    this.ch.aim('lie', 1, 2.4);
    this.ch.aim('neck', 0.12, 2);
  }

  private *loaf(o: BehaviorOpts): Script {
    this.lieDown();
    if (o.balance) this.hat(o.balance);
    this.look(null);
    const end = this.t + this.span(o);
    while (this.t < end) {
      this.ch.aim('lid', 0.98, 0.9);
      // The chin sinks, meets the ground, and stays there.
      this.ch.aim('neck', 0.62, 0.8);
      this.ch.aim('nose', 0.06, 0.8);
      this.ch.aim('earBack', 0.35, 1);
      yield* this.hold(this.rng.range(5, 10));
      this.ch.aim('lid', 0.45, 1.6);
      this.ch.aim('neck', 0.3, 1.4);
      yield* this.hold(this.rng.range(1.5, 3));
    }
  }

  private *notice(): Script {
    this.calm(5, ['lie', 'swim', 'float', 'wet', 'waterline', 'hat1', 'hat2', 'hat3']);
    this.ch.aim('chew', 0, 20);
    this.lookAtPlayer();
    // It takes a moment for the news to arrive.
    yield* this.hold(0.7);
    this.ch.aim('lid', -0.1, 4);
    this.ch.aim('earOut', -0.25, 9);
    yield* this.hold(0.8);
    if (this.ch.get('lie') < 0.4) yield* this.face(this.ctx.playerPos, 0.6);
    this.ch.aim('nose', -0.22, 7);
    this.emit('sound', 'capybara-purr');
    yield* this.hold(0.5);
    this.ch.aim('nose', 0.05, 6);
    this.ch.aim('chew', 1, 5);
    this.ch.aim('lid', 0.5, 1.5);
    yield* this.hold(2.2, () => this.lookAtPlayer());
    this.ch.aim('chew', 0);
    this.look(null);
  }

  private *melt(): Script {
    const wet = this.ch.get('swim') > 0.4;
    this.emit('sound', 'capybara-purr');
    this.look(null);
    this.ch.aim('lid', 1.0, 3);
    this.ch.aim('nose', -0.32, 2.6);
    this.ch.aim('earOut', 0.4, 4);
    this.ch.aim('chew', 0);
    yield* this.hold(1.1, (t) => this.ch.aim('roll', Math.sin(t * 7) * 0.03, 10));
    if (!wet) {
      // Capybaras really do topple over when scratched.
      this.ch.aim('lie', 1, 3.2);
      this.ch.aim('neck', 0.5, 2);
      yield* this.hold(0.6);
      this.ch.aim('flop', 1, 3);
      this.ch.aim('nose', 0, 3);
      yield* this.hold(3.4);
      this.ch.aim('flop', 0, 2.4);
      yield* this.hold(0.8);
    } else {
      this.ch.aim('tilt', 0.3, 2);
      yield* this.hold(3);
      this.ch.aim('tilt', 0, 2);
    }
    this.ch.aim('roll', 0);
    this.ch.aim('nose', 0, 2);
    this.ch.aim('earOut', 0, 2);
    this.ch.aim('lid', 0.4, 2);
    yield* this.hold(0.4);
  }

  private *soak(o: BehaviorOpts): Script {
    this.calm(2.5, ['wet', 'waterline', 'hat1', 'hat2', 'hat3']);
    this.hat(o.balance ?? this.appetite);
    this.look(null);
    this.ch.aim('swim', 1, 2);
    const end = this.t + this.span(o);
    let next = 0;
    while (this.t < end) {
      const water = (o.waterY ?? this.root.position.y + 0.46 * this.size) - this.root.position.y;
      // Float so the water reaches just over the shoulders.
      const line = 0.495;
      this.ch.aim('float', water / this.size - line + Math.sin(this.t * 0.9) * 0.012, 3);
      this.ch.aim('wet', 1, 3);
      this.ch.snap('waterline', line + 0.02);
      this.ch.aim('roll', Math.sin(this.t * 0.63) * 0.035, 3);
      this.ch.aim('pitch', -0.06 + Math.sin(this.t * 0.5) * 0.02, 2);
      this.ch.aim('neck', -0.05, 1.5);
      this.ch.aim('nose', -0.12, 1.5);
      if (this.t > next) {
        next = this.t + this.rng.range(4, 9);
        this.ch.aim('lid', this.rng.chance(0.4) ? 0.95 : this.rng.range(0.44, 0.56), 1.2);
        this.ch.aim('yaw', this.rng.range(-0.35, 0.35), 0.8);
        this.ch.aim('chew', this.rng.chance(0.3) ? 0.7 : 0, 2);
        this.ch.aim('earOut', this.rng.range(0, 0.35), 2);
      }
      yield;
    }
    this.hat('none');
    this.ch.aim('float', 0, 2);
    this.ch.aim('swim', 0, 2);
  }

  private *sniff(o: BehaviorOpts): Script {
    const spot = (o.target ?? this.ahead(1.6)).clone();
    this.stand();
    this.hat('none');
    this.ch.aim('lid', 0, 3);
    yield* this.hold(0.3, () => this.look(spot));
    this.ch.aim('neck', 0.72, 3);
    this.ch.aim('nose', 0.6, 3);
    this.ch.aim('sniff', 1, 4);
    this.look(null);
    // Stop with the nose, not the feet, over the prize.
    const p = this.root.position;
    const stop = at.copy(p).sub(spot).setY(0);
    const reach = 0.7 * this.size;
    const goal = stop.length() > reach ? stop.setLength(reach).add(spot).clone() : null;
    if (goal) yield* this.travel(goal, 0.75);
    yield* this.face(spot, 0.08);
    this.ch.aim('yaw', 0.18, 5);
    yield* this.hold(0.6);
    this.ch.aim('yaw', -0.18, 5);
    yield* this.hold(0.6);
    this.ch.aim('yaw', 0, 5);
    this.ch.aim('paw', 1, 6);
    this.ch.aim('pitch', 0.1, 4);
    this.emit('sound', 'dig', spot);
    yield* this.hold(1.7);
    this.ch.aim('paw', 0, 8);
    this.ch.aim('sniff', 0, 5);
    this.emit('help', 'sniff', spot);
    // Sits by the find and looks up, quietly pleased.
    this.calm(4);
    this.ch.aim('sit', 1, 3.5);
    this.ch.aim('lid', 0.35, 2);
    this.ch.aim('earOut', -0.2, 6);
    yield* this.hold(3.5, () => this.lookAtPlayer());
    this.ch.aim('sit', 0, 3);
    this.look(null);
    yield* this.hold(0.6);
  }

  private ahead(d: number): THREE.Vector3 {
    const p = this.root.position;
    const a = this.root.rotation.y;
    const x = p.x + Math.sin(a) * d;
    const z = p.z + Math.cos(a) * d;
    return new THREE.Vector3(x, this.ctx.groundAt(x, z), z);
  }

  private *live(o: BehaviorOpts): Script {
    let greeted = -20;
    for (;;) {
      const r = this.rng.next();
      if (this.playerDistance() < 2.4 && this.t - greeted > 18) {
        greeted = this.t;
        yield* this.notice();
      } else if (r < 0.4) yield* this.wander({ ...o, duration: this.rng.range(8, 16) }, () => this.pause());
      else if (r < 0.65) yield* this.idle({ duration: this.rng.range(6, 12) });
      else yield* this.loaf({ duration: this.rng.range(14, 26) });
    }
  }

  protected details(dt: number, s: { ph: number; g: number; pitch: number; roll: number; breath: number }): void {
    void dt;
    const c = (k: string) => this.ch.get(k);
    const chew = c('chew');
    const jaw = this.rig.get('jaw');
    jaw.rotation.set(Math.max(0, Math.sin(this.t * 9)) * 0.1 * chew, 0, 0);
    jaw.position.x = Math.sin(this.t * 4.5) * 0.007 * chew;
    if (c('sniff') > 0.01) this.rig.get('head').rotation.x += Math.sin(this.t * 24) * 0.022 * c('sniff');
    for (const h of ['hat1', 'hat2', 'hat3']) {
      const b = this.rig.get(h);
      b.scale.setScalar(Math.max(0.0001, c(h)));
      // The cargo stays level while the head does not.
      b.rotation.set(-s.pitch * 0.5, 0, -s.roll * 0.8 + Math.sin(this.t * 1.1) * 0.03);
    }
    this.mat.coat.uWet.value.set(c('wet'), c('waterline'));
    if (c('swim') < 0.1) this.ch.aim('wet', 0, 0.12);
  }
}
