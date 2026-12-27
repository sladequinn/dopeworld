import * as THREE from 'three';
import type { Script, Species } from './beast';
import { Bird, feather } from './bird';
import { eye } from './quad';
import type { Paint, Shape } from './sculpt';
import { MAT, Sculpt } from './sculpt';
import type { BehaviorOpts } from './types';
import type { V3 } from './util';
import { Spring, clamp, lerp, mixC, mulC, rgb, smooth } from './util';

const EYE_DIR: V3 = [0.94, 0.1, 0.32];

/** Built level along +Z at the origin's height, with the feet at y = 0. */
const Y = 0.045;

function sculpt(coarse: boolean): Shape {
  const s = new Sculpt([
    { name: 'body', parent: null, at: [0, Y, 0] },
    { name: 'neck1', parent: 'body', at: [0, Y + 0.008, 0.032] },
    { name: 'head', parent: 'neck1', at: [0, Y + 0.014, 0.05] },
    { name: 'lidL', parent: 'head', at: [0.0165, Y + 0.02, 0.061] },
    { name: 'lidR', parent: 'head', at: [-0.0165, Y + 0.02, 0.061] },
    { name: 'tail', parent: 'body', at: [0, Y - 0.002, -0.045] },
    { name: 'fan', parent: 'tail', at: [0, Y - 0.002, -0.045] },
    { name: 'forkL', parent: 'tail', at: [0.004, Y - 0.002, -0.05] },
    { name: 'forkR', parent: 'tail', at: [-0.004, Y - 0.002, -0.05] },
    ...[1, -1].flatMap((x) => {
      const n = x > 0 ? 'L' : 'R';
      return [
        { name: `wing${n}`, parent: 'body', at: [0.016 * x, Y + 0.014, 0.016] as V3 },
        { name: `blur${n}`, parent: 'body', at: [0.016 * x, Y + 0.014, 0.016] as V3 },
        { name: `wire${n}1`, parent: 'tail', at: [0.005 * x, Y - 0.002, -0.05] as V3 },
        { name: `wire${n}2`, parent: `wire${n}1`, at: [0.03 * x, Y - 0.008, -0.095] as V3 },
        { name: `wire${n}3`, parent: `wire${n}2`, at: [0.028 * x, Y - 0.012, -0.15] as V3 },
        { name: `foot${n}`, parent: 'body', at: [0.008 * x, Y - 0.02, -0.004] as V3 },
      ];
    }),
  ]);
  s.coarse = coarse;
  s.limb('body', [0, Y - 0.001, -0.03], [0, Y + 0.001, 0.016], 0.0135, 0.0235, { k: 0.02 });
  s.limb('body', [0, Y - 0.002, -0.026], [0, Y - 0.003, -0.052], 0.012, 0.006, { k: 0.012, to: 'tail' });
  s.limb('body', [0, Y + 0.004, 0.022], [0, Y + 0.013, 0.048], 0.0195, 0.017, { k: 0.014, to: 'neck1' });
  s.blob('head', [0, Y + 0.0165, 0.054], 0.0192, { k: 0.01 });
  s.limb('head', [0, Y + 0.014, 0.064], [0, Y + 0.012, 0.077], 0.011, 0.004, { k: 0.008 });
  const q = coarse ? 1.7 : 1;
  const c = () => 0.0046 * q;
  s.skin([-0.036, 0.005, -0.07], [0.036, Y + 0.048, 0.092], { x: c, y: c, z: () => 0.0052 * q }, { tag: 'skin', mat: MAT.sheen, rough: 0.45 }, 0.004);

  for (const x of [1, -1] as const) {
    const n = x > 0 ? 'L' : 'R';
    eye(s, x, [0.0142, Y + 0.0195, 0.06], EYE_DIR, 0.0056, [0.012, 0.014, 0.014], rgb(0x120a08));
    // A solid wing for perching, and a smear of motion for everything else.
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const a = lerp(1.2, 0.12, t);
      feather(s, `wing${n}`, [(0.018 + t * 0.012) * x, Y + 0.014 + i * 0.0004, 0.014 + t * 0.005], [Math.cos(a) * x, 0, -Math.sin(a)], [0, 1, 0], lerp(0.045, 0.098, t), 0.02, (v) => ({ tag: 'quill', color: mulC(rgb(0x3b3a45), 1.2 - v * 0.4), rough: 0.5 }), 0.03);
    }
    s.sheet(
      5,
      14,
      (u, v) => {
        const a = lerp(-1.05, 1.1, v);
        const r = 0.012 + u * 0.1 * (1 - 0.12 * Math.cos(a * 2));
        return [(0.016 + Math.cos(a) * r) * x, Y + 0.014 + Math.sin(a) * r * 0.22 + u * 0.01, 0.016 + Math.sin(a) * r];
      },
      (u, v) => ({
        tag: 'blur',
        mat: MAT.blur,
        color: rgb(0x8d90a4),
        rough: 0.7,
        // Wings linger at the ends of each stroke.
        alpha: (0.24 + 0.6 * Math.abs(v * 2 - 1) ** 3) * smooth(0, 0.35, u) * smooth(1.02, 0.82, u) * smooth(0, 0.06, v) * smooth(1, 0.94, v),
      }),
      `blur${n}`,
      { double: 0.0004 },
    );
    // Spatuletail wires, crossing and ending in discs.
    const w: V3[] = [[0.004 * x, Y - 0.002, -0.05], [0.03 * x, Y - 0.006, -0.085], [0.034 * x, Y - 0.012, -0.125], [0.02 * x, Y - 0.014, -0.165]];
    s.tube([`wire${n}1`, `wire${n}2`, `wire${n}3`], w, () => 0.0011, { tag: 'wire', color: rgb(0x23222c), rough: 0.5 }, 4);
    s.ball(`wire${n}3`, [0.013 * x, Y - 0.015, -0.18], [0.0165, 0.0018, 0.019], { tag: 'disc', color: rgb(0x3f2fb0), rough: 0.35, mat: MAT.sheen }, { seg: [10, 6] });
    // A sylph's long fork.
    for (let i = 0; i < 3; i++)
      feather(s, `fork${n}`, [(0.002 + i * 0.002) * x, Y - 0.003, -0.048], [(0.12 + i * 0.12) * x, -0.02, -1], [0, 1, 0], 0.15 - i * 0.045, 0.017, (v) => ({ tag: 'fork', color: mixC(rgb(0x18a58c), rgb(0x3a35c4), v), rough: 0.35, mat: MAT.sheen }), 0.06);
    s.tube(`foot${n}`, [[0.008 * x, Y - 0.017, -0.004], [0.009 * x, Y - 0.032, -0.001], [0.009 * x, Y - 0.041, 0.008]], () => 0.0013, { tag: 'foot', color: rgb(0x2a2220) }, 4);
  }
  for (let i = -2; i <= 2; i++)
    feather(s, 'fan', [i * 0.0018, Y - 0.002, -0.046], [i * 0.2, -0.02, -1], [0, 1, 0], 0.044, 0.016, (v) => ({ tag: 'fan', color: mixC(rgb(0x1b8f62), rgb(0x1d3f66), smooth(0.5, 0.8, v)), rough: 0.4, mat: MAT.sheen }), 0.05);
  s.tube('head', [[0, Y + 0.013, 0.07], [0, Y + 0.011, 0.095], [0, Y + 0.0085, 0.124]], (t) => lerp(0.0028, 0.0009, t), { tag: 'bill', color: rgb(0x17120f), rough: 0.35 }, 5);
  return s.build();
}

interface Morph {
  back: number;
  gorget: number;
  crown: number;
  belly: number;
  tail: 'wire' | 'fork' | 'fan';
}
const MORPHS: Morph[] = [
  { back: 0x2f9a4f, gorget: 0x18b8a8, crown: 0x4a35b8, belly: 0xe9e6d6, tail: 'wire' },
  { back: 0x1fa06a, gorget: 0x1fb4d0, crown: 0x35c06a, belly: 0x6fae7a, tail: 'fork' },
  { back: 0x2a9d55, gorget: 0x5a35c9, crown: 0x2f9f5c, belly: 0x3c8f6a, tail: 'fan' },
  { back: 0xa86a2c, gorget: 0xd62f6d, crown: 0xc98a35, belly: 0xefd9b4, tail: 'fan' },
];

function painter(m: Morph): (v: Paint) => void {
  const [back, gorget, crown, belly] = [m.back, m.gorget, m.crown, m.belly].map(rgb) as [V3, V3, V3, V3];
  return (v) => {
    if (v.tag !== 'skin') return;
    let c = back;
    const under = smooth(0.15, -0.35, v.ny);
    c = mixC(c, belly, under * smooth(0.03, 0.012, v.z));
    c = mixC(c, gorget, smooth(0.35, -0.1, v.ny) * smooth(0.018, 0.034, v.z));
    c = mixC(c, crown, smooth(0.35, 0.75, v.ny) * smooth(0.036, 0.05, v.z));
    const eyeSpot = Math.hypot(Math.abs(v.x) - 0.0148, v.y - Y - 0.0195, v.z - 0.06);
    c = mixC(c, [0.01, 0.01, 0.012], smooth(0.0105, 0.0065, eyeSpot));
    v.color = c;
  };
}

let species: Species | null = null;
const spot = new THREE.Vector3();

const tip = new THREE.Vector3();
/** Measured from the head joint. */
const BILL_TIP = new THREE.Vector3(0, -0.0055, 0.074);

export class Hummingbird extends Bird {
  readonly behaviors = ['idle', 'walk', 'rest', 'react', 'petted', 'pollinate', 'auto'] as const;
  protected override fluffy = false;
  private readonly wires = [new Spring(3, 0.12), new Spring(3, 0.12), new Spring(3, 0.12)];
  private readonly tilt = new Spring(3, 0.4);
  private readonly tail: Morph['tail'];
  private placed = false;

  constructor(seed: number) {
    species ??= {
      kind: 'hummingbird',
      near: sculpt(false),
      far: sculpt(true),
      look: { fine: 420, short: 420, clump: 200, clumpMix: 0, stretch: 1, comb: [0, 0, -1], root: 1, tone: 0.7, rim: 0.3 },
      transparent: true,
      size: 0.35,
      centre: 0.05,
    };
    const m = MORPHS[(((seed - 1) % MORPHS.length) + MORPHS.length) % MORPHS.length]!;
    super(species, EYE_DIR, seed, painter(m));
    this.tail = m.tail;
    // Larger than life, so they read from a few steps away.
    this.setSize(this.rng.range(1.35, 1.6));
    this.topSpeed = 3.4;
    this.accel = 7;
    this.yawRate = 9;
    this.ch.snap('air', 1);
    for (const k of ['puff', 'nod', 'lid', 'spin', 'sip']) this.ch.aim(k, 0);
    for (const x of ['L', 'R']) {
      for (const i of [1, 2, 3]) this.rig.get(`wire${x}${i}`).scale.setScalar(i > 1 || m.tail === 'wire' ? 1 : 0.0001);
      this.rig.get(`fork${x}`).scale.setScalar(m.tail === 'fork' ? 1 : 0.0001);
    }
    this.rig.get('fan').scale.setScalar(m.tail === 'fork' ? 0.7 : 1);
  }

  protected stand(): void {
    this.ch.relax(8, ['air']);
    this.ch.aim('air', 1, 9);
    this.look(null);
    this.turnTo = null;
  }

  protected locomote(dt: number): void {
    if (!this.placed) {
      // Set down on the ground, it starts at flower height.
      this.placed = true;
      const p = this.root.position;
      const g = this.ctx.groundAt(p.x, p.z);
      if (p.y - g < 0.25) p.y = g + 1.15;
      this.home.copy(p);
    }
    this.steer(dt, true);
    if (this.ch.get('air') > 0.5) this.floor(0.12);
  }

  protected *travel(to: THREE.Vector3): Script {
    this.ch.aim('air', 1, 9);
    const g = this.ctx.groundAt(to.x, to.z);
    const at = to.clone();
    if (at.y - g < 0.25) at.y = g + 1.1;
    this.topSpeed = 3.4;
    yield* this.flyTo(at, 0.05);
  }

  protected make(name: string, o: BehaviorOpts): Script {
    switch (name) {
      case 'walk':
        return this.roam(o);
      case 'rest':
        return this.perch(o);
      case 'react':
        return this.inspect();
      case 'petted':
        return this.twirl();
      case 'pollinate':
        return this.pollinate(o);
      case 'auto':
        return this.live(o);
      default:
        return this.hover(o);
    }
  }

  private around(centre: THREE.Vector3, r: number): THREE.Vector3 {
    const a = this.rng.range(0, Math.PI * 2);
    return new THREE.Vector3(centre.x + Math.cos(a) * r, centre.y + this.rng.range(-0.4, 0.5) * r, centre.z + Math.sin(a) * r);
  }

  private *hover(o: BehaviorOpts): Script {
    this.stand();
    const centre = this.root.position.clone();
    const g = this.ctx.groundAt(centre.x, centre.z);
    if (centre.y - g < 0.25) centre.y = g + 1.15;
    const end = this.t + this.span(o);
    while (this.t < end) {
      yield* this.flyTo(this.around(centre, this.rng.range(0.03, 0.14)), 0.02);
      const a = this.root.rotation.y + this.rng.range(-0.8, 0.8);
      this.turnTo = a;
      if (this.playerDistance() < 2.5) this.facePoint(this.ctx.playerPos);
      yield* this.hold(this.rng.range(0.4, 1.6));
    }
    this.turnTo = null;
  }

  /** Quick straight dashes with full stops between them. */
  private *roam(o: BehaviorOpts): Script {
    this.stand();
    const r = o.radius ?? 2;
    const end = this.t + this.span(o);
    while (this.t < end) {
      const at = this.around(this.home, this.rng.range(0.3, r));
      at.y = Math.max(at.y, this.ctx.groundAt(at.x, at.z) + 0.5);
      this.turnTo = null;
      if (this.rng.chance(0.4)) this.emit('sound', 'hummingbird');
      yield* this.flyTo(at, 0.06);
      this.turnTo = this.root.rotation.y + this.rng.range(-1.2, 1.2);
      yield* this.hold(this.rng.range(0.3, 1.3));
    }
    this.turnTo = null;
  }

  /** Lands at `target`, or right below, and shrinks into a small round thing. */
  private *perch(o: BehaviorOpts): Script {
    const p = this.root.position;
    const at = o.target?.clone() ?? new THREE.Vector3(p.x, this.ctx.groundAt(p.x, p.z), p.z);
    this.topSpeed = 1.4;
    this.ch.aim('air', 1, 9);
    yield* this.flyTo(at.clone().setY(at.y + 0.08), 0.03);
    this.ch.aim('air', 0, 5);
    yield* this.flyTo(at, 0.008);
    this.root.position.copy(at);
    this.topSpeed = 3.4;
    const end = this.t + this.span(o);
    while (this.t < end) {
      this.ch.aim('air', 0, 8);
      this.ch.aim('puff', 1, 1.5);
      this.ch.aim('lid', this.rng.chance(0.5) ? 1 : 0.6, 1.5);
      this.ch.aim('nod', this.rng.range(-0.25, 0.2), 1.5);
      this.ch.aim('headYaw', this.rng.range(-0.7, 0.7), 7);
      yield* this.hold(this.rng.range(1.5, 4));
    }
  }

  /** Comes to your nose, checks both your ears for nectar, reports back. */
  private *inspect(): Script {
    this.stand();
    const back = this.root.position.clone();
    const p = this.ctx.playerPos;
    const face = new THREE.Vector3(p.x, p.y + 1.45, p.z);
    const out = spot.copy(back).sub(face).setY(0);
    const base = Math.atan2(out.x, out.z);
    const near = Math.min(0.75, Math.max(0.3, out.length()));
    this.emit('sound', 'hummingbird');
    for (const [a, wait] of [[0, 0.9], [0.55, 0.6], [-0.55, 0.6], [0, 0.7]] as const) {
      const at = new THREE.Vector3(face.x + Math.sin(base + a) * near, face.y + this.rng.range(-0.06, 0.06), face.z + Math.cos(base + a) * near);
      this.dest = at;
      let t = 0;
      while (t < 2.2 && this.root.position.distanceTo(at) > 0.05) {
        this.facePoint(face);
        t += this.dt;
        yield;
      }
      this.dest = null;
      this.ch.aim('nod', a === 0 ? 0 : 0.2, 12);
      this.ch.aim('cock', a * 1.1, 12);
      yield* this.hold(wait, () => this.facePoint(face));
    }
    this.ch.aim('cock', 0, 10);
    this.turnTo = null;
    yield* this.flyTo(back, 0.06);
  }

  private *twirl(): Script {
    this.stand();
    const c = this.root.position.clone();
    this.emit('sound', 'hummingbird');
    this.ch.aim('puff', 0.8, 6);
    // A rising corkscrew, then a bow.
    for (let t = 0; t < 1.5; t += this.dt) {
      const a = t * 8;
      const r = 0.16 * Math.sin((t / 1.5) * Math.PI);
      this.dest = new THREE.Vector3(c.x + Math.sin(a) * r, c.y + t * 0.22, c.z + Math.cos(a) * r);
      this.turnTo = null;
      yield;
    }
    this.dest = null;
    this.facePoint(this.ctx.playerPos);
    yield* this.hold(0.3);
    this.ch.aim('nod', 0.7, 9);
    this.ch.aim('lid', 0.7, 6);
    yield* this.hold(0.6);
    this.ch.aim('nod', 0, 8);
    this.ch.aim('lid', 0, 8);
    yield* this.flyTo(c, 0.05);
    this.ch.aim('puff', 0, 3);
    this.turnTo = null;
  }

  /** Visits each flower in `targets`, or three spots nearby. */
  private *pollinate(o: BehaviorOpts): Script {
    this.stand();
    const list = o.targets?.length ? o.targets : [0, 1, 2].map(() => this.around(this.home, 0.7));
    const bill = 0.115 * this.size;
    const mouth = new THREE.Vector3();
    for (const f of list) {
      const p = this.root.position;
      const from = o.facing ? spot.copy(o.facing).setY(0) : spot.set(p.x - f.x, 0, p.z - f.z);
      if (from.length() < 0.05) from.set(0, 0, 1);
      from.normalize();
      // Stops short of the bloom, then steers by the tip of the bill until it is inside.
      const at = from.clone().multiplyScalar(bill + 0.06).add(f);
      at.y -= 0.03 * this.size;
      mouth.copy(from).multiplyScalar(-0.022).add(f);
      this.turnTo = null;
      yield* this.flyTo(at, 0.03);
      this.facePoint(f);
      yield* this.hold(0.35);
      this.ch.aim('sip', 1, 12);
      const drink = () => {
        this.rig.get('head').localToWorld(tip.copy(BILL_TIP));
        this.dest = (this.dest ?? new THREE.Vector3()).copy(mouth).sub(tip).add(p);
      };
      yield* this.hold(1.3, drink);
      this.emit('help', 'pollinate', f);
      this.emit('sound', 'hummingbird');
      yield* this.hold(0.5, drink);
      this.ch.aim('sip', 0, 12);
      yield* this.flyTo(at, 0.02);
    }
    this.turnTo = null;
  }

  private *live(o: BehaviorOpts): Script {
    for (;;) {
      const r = this.rng.next();
      if (this.playerDistance() < 2 && r < 0.2) yield* this.inspect();
      else if (o.targets?.length && r < 0.6) yield* this.pollinate(o);
      else if (r < 0.85) yield* this.roam({ ...o, duration: this.rng.range(5, 10) });
      else yield* this.hover({ duration: this.rng.range(3, 6) });
    }
  }

  protected animate(dt: number): void {
    const { rig } = this;
    const c = (k: string) => this.ch.get(k);
    const air = c('air');
    const fwd = this.vel.x * Math.sin(this.root.rotation.y) + this.vel.z * Math.cos(this.root.rotation.y);
    // Upright at a hover, level in a dash.
    const lean = this.tilt.step(clamp(fwd * 0.22, -0.3, 0.7), dt);
    const pitch = lerp(-0.62, -0.78 + lean + c('sip') * 0.35, air);
    const body = rig.get('body');
    const buzz = Math.sin(this.t * 60) * 0.0006 * air;
    body.position.set(0, Y + (1 - air) * 0.004 + buzz + Math.sin(this.t * 3.1) * 0.005 * air, 0);
    body.rotation.set(pitch, 0, this.bank * air);
    const puff = c('puff');
    this.mat.coat.uBreath.value = puff * 0.0045 + Math.sin(this.t * 3) * 0.0004;

    this.watch(1.2, 0.05);
    const nod = c('nod');
    rig.get('neck1').rotation.set(-pitch * 0.45 + nod * 0.4, c('gy') * 0.4 + c('headYaw') * 0.5, 0);
    rig.get('neck1').position.z = 0.032 - puff * 0.008;
    rig.get('head').rotation.set(-pitch * 0.55 + nod * 0.6 - c('gp') * 0.6, c('gy') * 0.5 + c('headYaw') * 0.5, c('cock'), 'YXZ');
    this.blink(dt);

    const on = air > 0.5 ? 1 : 0.0001;
    const off = air > 0.5 ? 0.0001 : 1;
    // Wingbeats are far above the frame rate, so the smear shimmers instead of flapping.
    const beat = Math.sin(this.t * 71) * 0.14;
    for (const x of [1, -1]) {
      const n = x > 0 ? 'L' : 'R';
      const blur = rig.get(`blur${n}`);
      blur.scale.setScalar(on);
      // The stroke is tipped forward a little more than life, so it shows from the front.
      blur.rotation.set(-pitch * 0.8 + 0.6, beat * x, x * (0.16 + beat * 0.5));
      const wing = rig.get(`wing${n}`);
      wing.scale.setScalar(off);
      wing.rotation.order = 'ZYX';
      wing.rotation.set(0.05, x * 1.35, x * -0.75);
      const foot = rig.get(`foot${n}`);
      foot.rotation.x = air * 1.3 + (1 - air) * -pitch * 0.9;
      // Tucked into the belly feathers in flight.
      foot.scale.setScalar(lerp(1, 0.42, clamp(air, 0, 1)));
    }
    const tail = rig.get('tail');
    tail.rotation.set(lerp(0.25, 0.3 + Math.sin(this.t * 5) * 0.09 - lean * 0.6, air), this.turning * -0.05, 0);
    if (this.tail !== 'fan') {
      const drive = clamp(this.turning * 0.09, -0.7, 0.7);
      const push = clamp(-fwd * 0.14 - this.vel.y * 0.18, -0.6, 0.6);
      const a = this.wires[0]!.step(-drive, dt);
      const b = this.wires[1]!.step(a * 1.2, dt);
      const u = this.wires[2]!.step(push, dt);
      for (const x of [1, -1]) {
        const n = x > 0 ? 'L' : 'R';
        const wave = Math.sin(this.t * 2.6 + x) * 0.12;
        rig.get(`wire${n}1`).rotation.set(u * 0.6, a + wave * x, 0);
        rig.get(`wire${n}2`).rotation.set(u, b + wave, 0);
        rig.get(`wire${n}3`).rotation.set(u, b * 0.8, 0);
        rig.get(`fork${n}`).rotation.set(u * 0.9, a + wave * x * 0.6, 0);
      }
    }
  }
}
