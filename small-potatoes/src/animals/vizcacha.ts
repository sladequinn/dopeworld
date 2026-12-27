import * as THREE from 'three';
import type { Script, Species } from './beast';
import type { QuadPlan } from './quad';
import { Quad, ear, eye } from './quad';
import type { Paint, Shape } from './sculpt';
import { MAT, Sculpt } from './sculpt';
import type { BehaviorOpts } from './types';
import type { V3 } from './util';
import { Rng, Spring, lerp, mixC, mulC, noise3, rgb, sat, smooth } from './util';

const EYE_DIR: V3 = [0.88, 0.12, 0.46];
const EYE: V3 = [0.0515, 0.268, 0.202];
/** The tail leaves low, kicks back and rolls up over itself like a fern. */
const TAIL: V3[] = [
  [0, 0.115, -0.17],
  [0, 0.085, -0.235],
  [0, 0.105, -0.305],
  [0, 0.175, -0.345],
  [0, 0.245, -0.32],
  [0, 0.262, -0.255],
];

function sculpt(coarse: boolean): Shape {
  const s = new Sculpt([
    { name: 'body', parent: null, at: [0, 0.145, 0] },
    { name: 'pelvis', parent: 'body', at: [0, 0.145, -0.05] },
    { name: 'chest', parent: 'body', at: [0, 0.15, 0.05] },
    { name: 'neck1', parent: 'chest', at: [0, 0.185, 0.11] },
    { name: 'head', parent: 'neck1', at: [0, 0.235, 0.155] },
    { name: 'jaw', parent: 'head', at: [0, 0.222, 0.19] },
    { name: 'earL', parent: 'head', at: [0.034, 0.3, 0.155] },
    { name: 'earR', parent: 'head', at: [-0.034, 0.3, 0.155] },
    { name: 'lidL', parent: 'head', at: EYE },
    { name: 'lidR', parent: 'head', at: [-EYE[0], EYE[1], EYE[2]] },
    { name: 'whiskL', parent: 'head', at: [0.028, 0.232, 0.24] },
    { name: 'whiskR', parent: 'head', at: [-0.028, 0.232, 0.24] },
    ...TAIL.slice(0, 5).map((at, i) => ({ name: `tail${i + 1}`, parent: i ? `tail${i}` : 'pelvis', at })),
    ...[1, -1].flatMap((x) => {
      const n = x > 0 ? 'L' : 'R';
      return [
        { name: `fu${n}`, parent: 'chest', at: [0.044 * x, 0.12, 0.085] as V3 },
        { name: `fl${n}`, parent: `fu${n}`, at: [0.046 * x, 0.065, 0.075] as V3 },
        { name: `ff${n}`, parent: `fl${n}`, at: [0.044 * x, 0.014, 0.095] as V3 },
        { name: `hu${n}`, parent: 'pelvis', at: [0.062 * x, 0.115, -0.055] as V3 },
        { name: `hl${n}`, parent: `hu${n}`, at: [0.078 * x, 0.058, -0.105] as V3 },
        { name: `hf${n}`, parent: `hl${n}`, at: [0.074 * x, 0.014, -0.075] as V3 },
      ];
    }),
  ]);
  s.coarse = coarse;

  // A pear on its side, with a small wise head.
  s.limb('pelvis', [0, 0.148, -0.075], [0, 0.155, 0.065], 0.108, 0.08, { to: 'chest', k: 0.06 });
  s.blob('body', [0, 0.115, -0.02], 0.095, { k: 0.05 });
  s.limb('chest', [0, 0.16, 0.08], [0, 0.23, 0.15], 0.068, 0.052, { to: 'neck1', k: 0.05 });
  s.blob('head', [0, 0.256, 0.158], 0.064, { k: 0.03 });
  s.limb('head', [0, 0.258, 0.175], [0, 0.238, 0.232], 0.05, 0.03, { k: 0.03 });
  for (const x of [1, -1]) {
    const n = x > 0 ? 'L' : 'R';
    s.blob('head', [0.03 * x, 0.233, 0.186], 0.036, { k: 0.03 });
    s.blob('head', [0.016 * x, 0.23, 0.236], 0.021, { k: 0.016 });
    s.limb(`fu${n}`, [0.044 * x, 0.125, 0.085], [0.046 * x, 0.066, 0.077], 0.036, 0.02, { k: 0.035 });
    s.limb(`fl${n}`, [0.046 * x, 0.065, 0.075], [0.044 * x, 0.02, 0.09], 0.019, 0.014, { k: 0.012 });
    s.limb(`ff${n}`, [0.044 * x, 0.014, 0.092], [0.046 * x, 0.011, 0.122], 0.015, 0.011, { k: 0.01 });
    s.limb(`hu${n}`, [0.062 * x, 0.12, -0.05], [0.078 * x, 0.065, -0.095], 0.075, 0.042, { k: 0.05 });
    s.limb(`hl${n}`, [0.078 * x, 0.058, -0.105], [0.074 * x, 0.02, -0.075], 0.024, 0.016, { k: 0.02 });
    s.limb(`hf${n}`, [0.074 * x, 0.014, -0.08], [0.08 * x, 0.012, 0.0], 0.0165, 0.013, { k: 0.01 });
  }
  s.limb('jaw', [0, 0.212, 0.19], [0, 0.212, 0.226], 0.023, 0.014, { k: 0.012 });
  const R = [0.026, 0.024, 0.029, 0.034, 0.033, 0.02];
  for (let i = 0; i < 5; i++)
    s.limb(`tail${i + 1}`, TAIL[i]!, TAIL[i + 1]!, R[i]!, R[i + 1]!, { k: 0.014, to: `tail${Math.min(5, i + 2)}` });

  const q = coarse ? 1.55 : 1;
  s.skin(
    [-0.17, -0.02, -0.42],
    [0.17, 0.36, 0.3],
    {
      x: (x) => q * (x < 0.06 ? 0.0115 : 0.0155),
      y: (y) => q * (y < 0.03 ? 0.0105 : y > 0.19 ? 0.0125 : 0.019),
      z: (z) => q * (z > 0.12 ? 0.012 : z < -0.17 ? 0.0165 : 0.02),
    },
    { tag: 'skin', mat: MAT.fur },
    0.012,
  );

  for (const x of [1, -1] as const) {
    const n = x > 0 ? 'L' : 'R';
    eye(s, x, EYE, EYE_DIR, 0.0185, [1, 1, 1], rgb(0x1d0f0a));
    ear(s, `ear${n}`, x, [0.028, 0.298, 0.158], [0.06, 0.448, 0.115], [0.42, 0, 0.9], (t) => 0.0285 * Math.sin(Math.PI * (0.13 + 0.77 * t)) ** 0.75, { arc: [0.012, 0, -0.012], cup: 0.72, fur: 0.004, seg: [6, 8] });
    // Whiskers long enough to have opinions of their own.
    for (let i = 0; i < 6; i++) {
      const y = 0.226 + (i % 3) * 0.0065;
      const z = 0.247 - Math.floor(i / 3) * 0.011;
      const root = s.project([0, y, z], [x, 0, 0], -0.001);
      const up = (i % 3) * 0.022;
      s.tube(`whisk${n}`, [root, [root[0] + 0.065 * x, y + 0.012 + up, z - 0.004], [root[0] + 0.125 * x, y - 0.014 + up * 0.9, z - 0.02], [root[0] + 0.155 * x, y - 0.062 + up * 0.8, z - 0.034]], (t) => lerp(0.0011, 0.0003, t), { tag: 'whisker', color: i % 3 === 0 ? rgb(0xe9e2d4) : rgb(0x1d1714) }, 3);
    }
    s.ball('head', [0.0042 * x, 0.2125, 0.2475], [0.0038, 0.008, 0.0025], { tag: 'tooth', color: rgb(0xeed9a4), rough: 0.4 }, { seg: [6, 4], box: 0.7 });
  }
  s.ball('head', s.project([0, 0.24, 0.23], [0, 0.18, 1], 0.003), [0.0095, 0.0065, 0.006], { tag: 'nose', color: rgb(0x5b3a37), rough: 0.45 }, { seg: [8, 5] });
  return s.build();
}

const PLAN: QuadPlan = {
  legs: [1, -1].flatMap((x) => {
    const n = x > 0 ? 'L' : 'R';
    const d = x > 0 ? 0 : 0.05;
    return [
      { bones: [`hu${n}`, `hl${n}`, `hf${n}`] as [string, string, string], fore: false, bend: -1 as const, phase: 0.02 + d, lie: [0.082 * x, 0.012, -0.05] as V3, sit: [0.08 * x, 0.014, -0.045] as V3 },
      { bones: [`fu${n}`, `fl${n}`, `ff${n}`] as [string, string, string], fore: true, bend: -1 as const, phase: 0.5 + d, lie: [0.036 * x, 0.012, 0.115] as V3 },
    ];
  }),
  neck: [['neck1', 1]],
  speed: 0.95,
  stride: 0.36,
  duty: 0.5,
  lift: 0.04,
  bob: 0,
  sway: 0.01,
  nod: 0.05,
  hop: 0.065,
  turnRate: 4,
  lieDrop: 0.05,
  sitDrop: 0.005,
  sitPitch: 0.35,
  riseUp: 0.045,
  paws: [0.024, -0.045, 0.062],
  yawMax: 1.3,
  lidOpen: 2.05,
};

const COATS: [number, number, number][] = [
  [0x8d8272, 0xd9c49a, 0x2c2520],
  [0x9a8466, 0xe0c591, 0x33271e],
  [0x7c7672, 0xcfc3ab, 0x24201f],
  [0xa58c6b, 0xe8d2a6, 0x3d2c20],
];

function painter(seed: number): (v: Paint) => void {
  const rng = new Rng(seed + 900);
  const [a, b, d] = COATS[(Math.abs(seed) + 1) % COATS.length]!.map(rgb) as [V3, V3, V3];
  const off = rng.range(0, 60);
  return (v) => {
    if (v.tag === 'lid') v.color = mixC(a, b, 0.3);
    if (v.tag === 'earOut') v.color = mixC(a, d, smooth(0.37, 0.45, v.y) * 0.8);
    if (v.tag === 'earIn') v.color = mixC(rgb(0xc79a86), a, 0.3);
    if (v.tag !== 'skin') return;
    const tail = smooth(-0.17, -0.22, v.z);
    let c = mixC(a, mulC(a, 0.72), noise3(v.x * 28 + off, v.y * 28, v.z * 22));
    const belly = smooth(0.12, 0.05, v.y) * (1 - tail) + smooth(0.2, -0.4, v.ny) * smooth(0.0, 0.1, v.z) * smooth(0.22, 0.16, v.z);
    c = mixC(c, b, sat(belly) * 0.85);
    // Dark line down the spine, and a dark crest along the tail.
    const spine = smooth(0.022, 0.008, Math.abs(v.x)) * smooth(0.6, 0.9, v.ny) * smooth(0.12, 0.04, v.z);
    c = mixC(c, d, spine * 0.7 * (1 - tail));
    const outer = Math.hypot(v.y - 0.19, v.z + 0.255);
    c = mixC(c, mixC(b, a, 0.4), tail * 0.6);
    c = mixC(c, d, tail * smooth(0.075, 0.105, outer) * smooth(-0.24, -0.3, v.z + (v.y > 0.2 ? -0.06 : 0)));
    const muzzle = smooth(0.205, 0.235, v.z) * smooth(0.25, 0.235, v.y);
    c = mixC(c, rgb(0xf0e4cc), muzzle * 0.9);
    const foot = smooth(0.032, 0.018, v.y) * (1 - tail);
    c = mixC(c, mixC(b, d, 0.25), foot * 0.6);
    v.color = c;
    const head = smooth(0.13, 0.2, v.z);
    v.fur = lerp(0.019, 0.0048, head) * (1 - foot * 0.75);
    v.fur = lerp(v.fur, 0.016 + 0.02 * smooth(0.07, 0.11, outer), tail);
    const socket = Math.hypot(Math.abs(v.x) - EYE[0], v.y - EYE[1], v.z - EYE[2]);
    if (socket < 0.04) {
      v.fur *= smooth(0.019, 0.036, socket);
      v.color = mixC(mixC(d, b, 0.25), v.color, smooth(0.018, 0.025, socket));
      // A pale brow, worn like reading glasses.
      v.color = mixC(v.color, b, smooth(0.02, 0.026, socket) * smooth(0.04, 0.03, socket) * 0.6);
    }
    v.soft = 0.5 * smooth(0.14, 0.02, Math.abs(v.z + 0.02));
  };
}

let species: Species | null = null;

export class Vizcacha extends Quad {
  readonly behaviors = ['idle', 'walk', 'rest', 'react', 'petted', 'lookout', 'auto'] as const;
  private readonly curl = new Spring(2.1, 0.22);
  private readonly side = new Spring(1.7, 0.2);
  private readonly fluff: number;
  private readonly droop: number;

  constructor(seed: number) {
    species ??= {
      kind: 'vizcacha',
      near: sculpt(false),
      far: sculpt(true),
      look: { fine: 210, short: 430, clump: 70, clumpMix: 0.35, stretch: 0.5, comb: [0, -0.5, -0.7], root: 0.58, tone: 0.3, rim: 0.6 },
      size: 0.4,
      centre: 0.2,
    };
    super(species, PLAN, EYE_DIR, seed, painter(seed));
    this.setSize(this.rng.range(1.0, 1.22));
    this.fluff = this.rng.range(0.85, 1.3);
    this.droop = this.rng.range(0, 0.35);
    const ears = this.rng.range(0.9, 1.15);
    this.rig.get('earL').scale.setScalar(ears);
    this.rig.get('earR').scale.setScalar(ears);
    this.earRest = { out: 0.05 + this.droop * 0.6, back: 0.05 };
  }

  protected make(name: string, o: BehaviorOpts): Script {
    switch (name) {
      case 'walk':
        return this.wander({ radius: 2, ...o }, () => this.pause());
      case 'rest':
        return this.doze(o);
      case 'react':
        return this.startle();
      case 'petted':
        return this.puddle();
      case 'lookout':
        return this.lookout(o);
      case 'auto':
        return this.live(o);
      default:
        return this.idle(o);
    }
  }

  private *pause(): Script {
    this.ch.aim('sit', 1, 6);
    this.ch.aim('chew', 1, 6);
    yield* this.lookAround(this.rng.range(1.5, 3.5));
    this.ch.aim('chew', 0);
    this.ch.aim('sit', 0, 7);
    yield* this.hold(0.3);
  }

  private *idle(o: BehaviorOpts): Script {
    this.stand();
    const end = this.t + this.span(o);
    while (this.t < end) {
      this.ch.aim('sit', this.rng.chance(0.6) ? 1 : 0, 4);
      this.ch.aim('chew', this.rng.chance(0.4) ? 1 : 0, 5);
      this.ch.aim('lid', this.rng.range(0.0, 0.32), 2);
      this.ch.aim('tailUp', this.rng.range(-0.3, 0.3), 1.5);
      if (this.playerDistance() < 3) {
        this.lookAtPlayer();
        yield* this.hold(2);
      }
      yield* this.lookAround(this.rng.range(2, 4));
      if (this.rng.chance(0.3)) yield* this.yawn();
    }
  }

  private *yawn(): Script {
    this.ch.aim('chew', 0, 10);
    this.ch.aim('yawn', 1, 3.5);
    this.ch.aim('nose', -0.45, 3);
    this.ch.aim('lid', 1, 5);
    this.ch.aim('earBack', 0.6, 3);
    yield* this.hold(1.4);
    this.ch.aim('yawn', 0, 6);
    this.ch.aim('nose', 0, 4);
    this.ch.aim('lid', 0.45, 3);
    this.ch.aim('earBack', 0, 4);
    yield* this.hold(0.7);
  }

  private loaf(): void {
    this.calm(2.5);
    this.ch.aim('lie', 1, 2.2);
    this.ch.aim('neck', 0.35, 1.2);
    this.ch.aim('nose', 0.12, 1.2);
    this.ch.aim('earBack', 0.75, 1.4);
    this.ch.aim('earOut', 0.28, 1.4);
    this.ch.aim('tailUp', -0.25, 1.2);
  }

  /** Nods off, catches itself, nods off. */
  private *doze(o: BehaviorOpts): Script {
    this.look(null);
    this.loaf();
    const end = this.t + this.span(o);
    this.ch.aim('lid', 0.7, 1.2);
    yield* this.hold(1.6);
    while (this.t < end) {
      this.ch.aim('lid', 1, 1);
      this.ch.aim('neck', 0.62, 0.7);
      this.ch.aim('nose', 0.32, 0.7);
      this.ch.aim('tilt', this.rng.range(-0.3, 0.3), 0.5);
      yield* this.hold(this.rng.range(4, 8));
      if (this.rng.chance(0.55)) {
        this.ch.aim('neck', 0.3, 14);
        this.ch.aim('nose', 0, 14);
        this.ch.aim('lid', 0.35, 14);
        yield* this.hold(0.6);
        this.ch.aim('lid', 0.75, 1.6);
        yield* this.hold(1.1);
      } else if (this.rng.chance(0.4)) {
        yield* this.yawn();
        this.loaf();
      }
    }
  }

  /** Straight up, twice its size, with no plan for landing. */
  private *startle(): Script {
    const lying = this.ch.get('lie') > 0.4;
    this.calm(14);
    this.look(null);
    this.ch.aim('lid', -0.15, 40);
    this.ch.aim('fluff', 1, 30);
    this.ch.aim('earBack', -0.15, 30);
    this.ch.aim('earOut', -0.2, 30);
    this.ch.aim('tailUp', 1, 24);
    this.emit('sound', 'vizcacha-chirp');
    yield* this.hold(0.1);
    this.ch.snap('lie', 0);
    this.ch.snap('sit', 0);
    yield* this.hold(0.46, (t) => {
      const k = t / 0.46;
      this.ch.snap('bounce', Math.sin(k * Math.PI) * 0.34);
      this.ch.snap('pitch', Math.sin(k * Math.PI * 2) * 0.25);
      this.ch.snap('splay', Math.sin(k * Math.PI));
    });
    this.ch.snap('bounce', 0);
    this.ch.snap('splay', 0);
    this.ch.snap('pitch', 0);
    // Frozen. If it does not move, it was never here.
    yield* this.hold(0.9);
    this.ch.snap('quick', 1);
    const p = this.root.position;
    for (const a of [0.9, -1.0, 0.7]) {
      const h = this.root.rotation.y + a;
      this.look(new THREE.Vector3(p.x + Math.sin(h) * 3, p.y + 0.5, p.z + Math.cos(h) * 3));
      yield* this.hold(0.42);
    }
    this.lookAtPlayer();
    yield* this.hold(1.1);
    this.ch.aim('quick', 0, 3);
    // Oh. It is only you.
    this.ch.aim('fluff', 0, 1.2);
    this.ch.aim('tailUp', 0, 1.5);
    this.ch.aim('lid', 0.6, 1.1);
    yield* this.hold(1.3);
    this.look(null);
    if (lying) {
      this.loaf();
      this.ch.aim('lie', 1, 5);
      this.ch.aim('lid', 1, 1.5);
      yield* this.hold(1.2);
    }
  }

  private *puddle(): Script {
    this.look(null);
    this.loaf();
    this.ch.aim('flat', 1, 1.6);
    this.ch.aim('lid', 1, 2.4);
    this.ch.aim('neck', 0.8, 1.6);
    this.ch.aim('nose', 0.05, 1.6);
    this.ch.aim('earOut', 0.9, 2);
    yield* this.hold(1.2);
    this.emit('sound', 'vizcacha-chirp');
    this.ch.aim('thump', 1, 6);
    yield* this.hold(2.2);
    this.ch.aim('thump', 0, 5);
    yield* this.hold(0.9);
    this.calm(3, ['lie']);
    yield* this.hold(0.5);
  }

  /** Stands tall, whistles, and points its whole face at whoever is coming. */
  private *lookout(o: BehaviorOpts): Script {
    this.stand();
    const spot = (o.target ?? this.ctx.playerPos).clone();
    this.ch.aim('earBack', -0.15, 12);
    this.ch.aim('earOut', -0.2, 12);
    this.ch.snap('quick', 1);
    this.look(spot);
    yield* this.hold(0.4);
    yield* this.face(spot, 0.35);
    this.ch.aim('rise', 1, 7);
    this.ch.aim('lid', -0.12, 10);
    this.ch.aim('tailUp', 0.4, 5);
    yield* this.hold(0.8);
    this.emit('help', 'lookout', spot);
    for (let i = 0; i < 3; i++) {
      this.emit('sound', 'vizcacha-chirp');
      this.ch.aim('yawn', 0.55, 20);
      this.ch.aim('nose', -0.2, 16);
      yield* this.hold(0.2);
      this.ch.aim('yawn', 0, 14);
      this.ch.aim('nose', 0, 10);
      yield* this.hold(0.45);
    }
    this.lookAtPlayer();
    yield* this.hold(1.1);
    this.look(spot);
    yield* this.hold(this.span(o) === Infinity ? 2.5 : this.span(o));
    this.ch.snap('quick', 0);
    this.look(null);
    this.calm(4);
    yield* this.hold(0.8);
  }

  private *live(o: BehaviorOpts): Script {
    let scared = -20;
    for (;;) {
      if (this.playerDistance() < 1.8 && this.t - scared > 40 && this.ch.get('lid') > 0.8) {
        scared = this.t;
        yield* this.startle();
      }
      const r = this.rng.next();
      if (r < 0.55) {
        // Dozing in short spells keeps an ear out for footsteps.
        yield* this.doze({ duration: this.rng.range(6, 12) });
      } else if (r < 0.8) yield* this.idle({ duration: this.rng.range(4, 8) });
      else yield* this.wander({ radius: 1.6, ...o, duration: this.rng.range(3, 7) }, () => this.pause());
    }
  }

  protected details(dt: number, s: { ph: number; g: number; pitch: number; breath: number; shake: number }): void {
    const c = (k: string) => this.ch.get(k);
    const fluff = c('fluff');
    this.mat.coat.uFurLen.value = this.fluff * (1 + fluff * 0.9);
    this.mat.coat.uPlump.value = fluff * 0.8;
    const flat = c('flat');
    this.mesh.scale.set(this.size * (1 + flat * 0.14), this.size * (1 - flat * 0.2), this.size * (1 + flat * 0.06));

    const jaw = this.rig.get('jaw');
    const yawn = c('yawn');
    jaw.rotation.x = Math.max(0, Math.sin(this.t * 17)) * 0.12 * c('chew') + yawn * 0.75;
    const twitch = Math.sin(this.t * 19) * 0.06 * c('chew') + Math.sin(this.t * 1.3) * 0.05;
    const spread = yawn * 0.35 + fluff * 0.4;
    this.rig.get('whiskL').rotation.set(0, -spread, twitch + spread * 0.4 - c('lie') * 0.12);
    this.rig.get('whiskR').rotation.set(0, spread, -twitch - spread * 0.4 + c('lie') * 0.12);

    const up = this.curl.step(c('tailUp') + Math.sin(s.ph) * 0.35 * s.g - s.pitch * 0.4, dt);
    const sway = this.side.step(Math.sin(this.t * 0.9) * 0.16 - this.turning * 0.25, dt);
    const open = Math.max(0, c('tailUp')) * 0.42;
    for (let i = 1; i <= 5; i++) this.rig.get(`tail${i}`).rotation.set((i === 1 ? up * 0.8 : up * 0.12) - (i > 2 ? open : 0), sway * (i < 3 ? 0.6 : 0.25), 0);

    const thump = c('thump');
    if (thump > 0.01) this.rig.get('hfL').rotation.x += Math.max(0, Math.sin(this.t * 22)) * 0.6 * thump;
  }
}
