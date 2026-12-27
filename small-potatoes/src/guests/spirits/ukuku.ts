import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, sheet, tube, type V3 } from '../core/geo';
import { reach, type Limb } from '../core/ik';
import { lerp, noise3, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo, fringe } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import { DYE } from '../core/textiles';
import { limb } from '../people/human';
import type { GuestDef } from '../types';

const v = new THREE.Vector3();
const t2 = new THREE.Vector3();
const q = new THREE.Quaternion();
const E = new THREE.Euler();
const DARK = '#55403a';
const FUR = ['#47352f', '#5c443a', '#745444', '#4d3a3d'];
const BACK = new THREE.Vector3(0, 0.1, -1);
const FWD = new THREE.Vector3(0, 0.15, 1);

function strands(p: Part, count: number, seed: number, surface: (a: number, b: number) => { p: V3; n: V3 }, len: number, width: number, lean: V3, light = 0.06): void {
  const r = rng(seed);
  fringe(p, {
    count,
    rand: r,
    width,
    sway: 0.012,
    at: (i) => {
      const s = surface((i * 0.61803) % 1, (i + 0.5) / count);
      const c = r();
      const color = c < light ? [DYE.cochineal, DYE.marigold, DYE.turquoise, DYE.cream][i % 4]! : FUR[i % 4]!;
      return { p: s.p, dir: [s.n[0] * 0.75 + lean[0], s.n[1] * 0.75 + lean[1], s.n[2] * 0.75 + lean[2]], len: len * (0.75 + 0.5 * r()), color };
    },
  });
}

function headGeo(): THREE.BufferGeometry {
  const fur = { color: DARK, grain: 'wool' as const, rough: 0.95 };
  const knit = { color: '#f0e3c6', grain: 'wool' as const, rough: 0.95 };
  const s = new Sculpt()
    .ell([0, 0, 0], [0.27, 0.255, 0.25], fur)
    .ell([0.215, 0.2, -0.03], [0.085, 0.085, 0.05], { ...fur, k: 0.03, mirror: true })
    .ell([0.22, 0.2, 0.015], [0.05, 0.05, 0.03], { ...fur, color: '#c98f6a', op: 'paint', k: 0.015, mirror: true })
    .ell([0, -0.065, 0.2], [0.135, 0.105, 0.13], { ...knit, k: 0.07 })
    .ell([0, 0.0, 0.18], [0.225, 0.225, 0.16], { ...knit, op: 'paint', k: 0.012 })
    .ell([0, -0.02, 0.325], [0.045, 0.034, 0.03], { color: '#3a1d22', grain: 'wool', k: 0.012 });
  // Eye holes edged in crochet: dark, then dyed.
  s.ell([0.104, 0.062, 0.215], [0.079, 0.082, 0.07], { color: '#241a1c', grain: 'wool', op: 'paint', k: 0.006, mirror: true })
    .ell([0.104, 0.062, 0.222], [0.06, 0.063, 0.07], { color: DYE.marigold, grain: 'wool', op: 'paint', k: 0.006, mirror: true })
    .ell([0.104, 0.062, 0.228], [0.043, 0.046, 0.07], { color: '#f7edd6', grain: 'wool', op: 'paint', k: 0.006, mirror: true })
    // A stitched smile, turned up at the corners.
    .ell([0, -0.118, 0.3], [0.05, 0.026, 0.06], { color: DYE.cochineal, grain: 'wool', op: 'paint', k: 0.006 })
    .ell([0.054, -0.1, 0.29], [0.026, 0.019, 0.06], { color: DYE.cochineal, grain: 'wool', op: 'paint', k: 0.006, mirror: true })
    .ell([0, -0.119, 0.305], [0.04, 0.012, 0.06], { color: '#2a1418', grain: 'wool', op: 'paint', k: 0.005 })
    .ell([0.05, -0.105, 0.29], [0.018, 0.009, 0.06], { color: '#2a1418', grain: 'wool', op: 'paint', k: 0.005, mirror: true, rot: [0, 0, 0.6] });
  const bands = [DYE.cochineal, DYE.cream, DYE.turquoise, DYE.cream, DYE.marigold].map((c) => new THREE.Color(c));
  const stitch = new THREE.Color('#7d2b3a');
  return s.build({
    min: [-0.34, -0.31, -0.29],
    max: [0.34, 0.33, 0.4],
    cell: 0.0145,
    displace: (x, y, z) => 0.012 * noise3(x * 16, y * 16, z * 16),
    tint: (p, _n, c) => {
      const mask = c.r > 0.6 && c.g > 0.5;
      if (mask && p.y > 0.155) c.copy(bands[Math.floor((p.y - 0.155) / 0.017) % 5]!);
      // Embroidered whiskers.
      if (mask && p.z > 0.24 && p.y < -0.03 && p.y > -0.075 && Math.abs(p.x) > 0.06 && Math.floor((p.y + 0.2) / 0.013) % 2) c.copy(stitch);
    },
  });
}

/** Half bear, half person: ambles on four legs, sits on two, and keeps a soul of knitted wool around its neck. */
export class Ukuku extends GuestBase {
  private readonly torso = this.group(this.root);
  private readonly head: THREE.Group;
  private readonly legs: { limb: Limb; at: V3; side: number; front: boolean; phase: number }[] = [];
  private readonly doll: THREE.Group;
  private readonly bowl: THREE.Group;
  private readonly filling: THREE.Mesh;
  private readonly gape: THREE.Mesh;
  private readonly setEyes: (joy: number, blink: number, wide: number) => void;
  private readonly iceGlow?: THREE.Mesh;

  constructor(def: GuestDef, visit: number) {
    super(def);
    this.speed = 0.95;
    this.reactTime = 3.2;
    this.torso.rotation.order = 'YXZ';
    this.mesh(
      'torso',
      () => {
        const p = new Part().add(
          new Sculpt()
            .ell([0, 0, 0], [0.33, 0.33, 0.33], { color: DARK, grain: 'wool', rough: 0.95 })
            .ell([0, 0.05, 0.52], [0.31, 0.33, 0.29], { color: DARK, grain: 'wool', rough: 0.95, k: 0.2 })
            .build({ min: [-0.42, -0.42, -0.42], max: [0.42, 0.46, 0.92], cell: 0.04 }),
        );
        const skin = (a: number, b: number): { p: V3; n: V3 } => {
          const z = lerp(-0.34, 0.76, b);
          const an = a * Math.PI * 2;
          const R = 0.325 * Math.sqrt(Math.max(0.12, 1 - Math.pow(Math.max(0, z < 0 ? -z / 0.36 : (z - 0.5) / 0.32), 2)));
          return { p: [Math.sin(an) * R, 0.03 + Math.cos(an) * R, z], n: [Math.sin(an), Math.cos(an), z < 0 ? -0.6 : 0] };
        };
        strands(p, 520, 3, skin, 0.27, 0.021, [0, -0.5, -0.62]);
        // Cream bib, like a spectacled bear's.
        const r = rng(9);
        fringe(p, { count: 46, rand: r, width: 0.02, sway: 0.01, at: (i) => ({ p: [(r() - 0.5) * 0.3, -0.24 + r() * 0.05, 0.4 + (i / 46) * 0.36], dir: [(r() - 0.5) * 0.4, -0.7, -0.4], len: 0.2, color: i % 5 ? '#eadcbc' : DYE.marigold }) });
        // Carrying cloth over the shoulders.
        p.add(
          sheet(26, 12, (a, t) => {
            const an = (a - 0.5) * 3.5;
            const R = 0.385 + 0.014 * Math.sin(an * 7) + 0.03 * Math.abs(an / 1.75) ** 3;
            return [Math.sin(an) * R, 0.05 + Math.cos(an) * R, 0.1 + t * 0.44 + 0.02 * Math.sin(an * 4)];
          }),
          { strip: 'kerchief', repeat: 1.4, grain: 'cloth', sway: 0.002 },
        );
        p.add(new THREE.TorusGeometry(0.4, 0.014, 6, 40), { color: '#d9c08e', grain: 'wool', pos: [0, 0.05, 0.22], scale: [1, 1.04, 1] });
        p.add(new THREE.TorusGeometry(0.4, 0.014, 6, 40), { color: '#d9c08e', grain: 'wool', pos: [0, 0.05, 0.42], scale: [1, 1.04, 1] });
        return p.build();
      },
      this.torso,
    );

    const load = this.group(this.torso, 0, 0.52, 0.31);
    if (visit < 4) {
      load.scale.setScalar([1, 1, 0.82, 0.56][visit] ?? 1);
      load.position.y = 0.4 + 0.13 * load.scale.y;
      this.mesh(
        'ice',
        () => {
          const s = new Sculpt()
            .box([0, 0, 0], [0.24, 0.155, 0.2], 0.05, { color: '#9fd4f2', grain: 'ice', rough: 0.14, glow: 0.42 })
            .box([0.08, 0.12, 0.03], [0.13, 0.09, 0.11], 0.035, { color: '#c4e8fb', grain: 'ice', rough: 0.12, glow: 0.5, k: 0.03, rot: [0.2, 0.4, 0.3] })
            .box([-0.13, 0.1, -0.06], [0.07, 0.1, 0.07], 0.03, { color: '#b5dff7', grain: 'ice', rough: 0.12, glow: 0.5, k: 0.03, rot: [0.1, 0.2, 0.35] });
          const p = new Part().add(s.build({ min: [-0.33, -0.22, -0.29], max: [0.33, 0.3, 0.29], cell: 0.022, displace: (x, y, z) => 0.018 * noise3(x * 9, y * 9, z * 9) }));
          for (const a of [0, 1]) p.add(new THREE.TorusGeometry(0.235, 0.0135, 6, 36), { color: '#d9c08e', grain: 'wool', rot: [0, a * Math.PI * 0.5, 0], scale: [a ? 0.95 : 1.12, 0.84, 1] });
          return p.build();
        },
        load,
      );
      this.iceGlow = this.halo(load, '#6fb8ff', 0.62, [0, 0.05, 0]);
    } else {
      // Cantuta, the bell-shaped flower that grows where the ice was.
      load.position.y = 0.43;
      this.mesh(
        'cantuta',
        () => {
          const p = new Part();
          const r = rng(6);
          for (let i = 0; i < 9; i++) {
            const a = i * 2.4;
            const h = 0.2 + r() * 0.2;
            const x = Math.cos(a) * (0.08 + r() * 0.1);
            const z = Math.sin(a) * (0.08 + r() * 0.1);
            p.add(tube([[x * 0.3, -0.04, z * 0.3], [x * 0.8, h * 0.6, z * 0.8], [x * 1.5, h, z * 1.5]], 0.009), { color: '#5d8a3a', sway: 0.006 });
            for (let k = 0; k < 3; k++) p.add(ball(0.035, 8), { color: k % 2 ? '#4f8a35' : '#7bab45', scale: [1, 0.25, 0.5], rot: [0.4, a + k, 0.3], pos: [x * (0.5 + k * 0.3), h * (0.3 + k * 0.25), z * (0.5 + k * 0.3)] });
            for (let k = 0; k < 2; k++) {
              const bx = x * 1.5 + 0.03 * k;
              const bell = tube([[bx, h, z * 1.5], [bx * 1.12, h - 0.06, z * 1.7], [bx * 1.2, h - 0.13, z * 1.85]], (t) => 0.012 + 0.024 * t * t, { segs: 9 });
              p.add(bell, { color: '#e0275a', glow: 0.18, sway: 0.008, tint: (pt, _n, c) => void (pt.y > h - 0.04 && c.set('#f2b02a')) });
            }
          }
          return p.build();
        },
        load,
      );
    }

    this.head = this.group(this.root);
    this.head.rotation.order = 'YXZ';
    this.mesh(
      'head',
      () => {
        const p = new Part().add(headGeo());
        const r = rng(2);
        // Ruff below the mask, tassels on the crown.
        fringe(p, { count: 60, rand: r, width: 0.016, sway: 0.01, at: (i) => { const a = (i / 60 - 0.5) * 4.6; return { p: [Math.sin(a) * 0.2, -0.17 + 0.05 * (1 - Math.cos(a)), Math.cos(a) * 0.16 + 0.03], dir: [Math.sin(a) * 0.5, -0.7, Math.cos(a) * 0.5], len: 0.15, color: i % 6 === 0 ? DYE.cochineal : FUR[i % 4]! }; } });
        for (let i = 0; i < 3; i++) {
          p.add(tube([[(i - 1) * 0.05, 0.24, 0.02], [(i - 1) * 0.09, 0.31, 0.01], [(i - 1) * 0.14, 0.33, 0.05]], 0.009), { color: DYE.cream, grain: 'wool', sway: 0.008 });
          p.add(ball(0.034, 9), { color: [DYE.turquoise, DYE.magenta, DYE.marigold][i], grain: 'wool', pos: [(i - 1) * 0.15, 0.325, 0.06], sway: 0.008 });
        }
        return p.build();
      },
      this.head,
    );
    this.setEyes = this.face(this.head, 'eyes', 0.104, 0.031, [0, 0.062, 0.262], { tall: 1.15, toe: 0.35, shine: 1.15 });
    this.gape = this.mesh('gape', () => new Part().add(ball(0.045, 12), { color: '#240f14', scale: [1, 1, 0.4] }).add(ball(0.026, 10), { color: '#c4545a', pos: [0, -0.018, 0.012], scale: [1, 0.5, 0.3] }).build(), this.head);
    this.gape.position.set(0, -0.118, 0.32);
    this.voice.removeFromParent();
    this.voice.position.set(0, 0.5, 0);
    this.head.add(this.voice);

    for (const front of [true, false])
      for (const side of [1, -1]) {
        const upper = this.group(this.root);
        const l1 = front ? 0.31 : 0.29;
        const l2 = front ? 0.3 : 0.29;
        const lower = this.group(upper, 0, -l1, 0);
        const end = this.group(lower, 0, -l2, 0);
        this.mesh(front ? 'upperF' : 'upperB', () => {
          const p = new Part().add(limb(l1, 0.135, 0.125, 0.105, { grain: 'wool' }), { color: DARK, grain: 'wool', rough: 0.95 });
          strands(p, 46, 7, (a, b) => ({ p: [Math.sin(a * 6.283) * 0.12, -b * l1, Math.cos(a * 6.283) * 0.12], n: [Math.sin(a * 6.283), 0, Math.cos(a * 6.283)] }), 0.17, 0.017, [0, -0.9, 0]);
          return p.build();
        }, upper);
        this.mesh(front ? 'lowerF' : 'lowerB', () => {
          const p = new Part().add(limb(l2, 0.106, 0.1, 0.088, { grain: 'wool' }), { color: DARK, grain: 'wool', rough: 0.95 });
          strands(p, 34, 8, (a, b) => ({ p: [Math.sin(a * 6.283) * 0.095, -b * l2 * 0.8, Math.cos(a * 6.283) * 0.095], n: [Math.sin(a * 6.283), 0, Math.cos(a * 6.283)] }), 0.14, 0.016, [0, -0.9, 0]);
          p.add(new THREE.TorusGeometry(0.093, 0.014, 7, 22), { color: DYE.cochineal, grain: 'wool', rot: [Math.PI / 2, 0, 0], pos: [0, -l2 + 0.05, 0], scale: [1, 1, 1.4] });
          return p.build();
        }, lower);
        this.mesh('paw', () => {
          const s = new Sculpt().ell([0, -0.005, 0.045], [0.1, 0.062, 0.12], { color: '#4a362e', grain: 'wool', k: 0.02 });
          for (let i = 0; i < 4; i++) s.ell([-0.066 + i * 0.044, -0.012, 0.14 - 0.012 * Math.abs(i - 1.5)], [0.03, 0.036, 0.034], { color: '#4a362e', grain: 'wool', k: 0.014 });
          s.ell([0, -0.055, 0.05], [0.066, 0.03, 0.075], { color: '#d39a7c', grain: 'skin', op: 'paint', k: 0.012 });
          const p = new Part().add(s.build({ min: [-0.13, -0.09, -0.1], max: [0.13, 0.08, 0.2], cell: 0.0155 }));
          for (let i = 0; i < 4; i++) p.add(new THREE.ConeGeometry(0.0095, 0.045, 7), { color: '#efe3c8', rough: 0.4, pos: [-0.066 + i * 0.044, -0.024, 0.182 - 0.012 * Math.abs(i - 1.5)], rot: [1.9, 0, 0] });
          return p.build();
        }, end);
        this.legs.push({ limb: { upper, lower, end, l1, l2, bend: front ? 1 : -1 }, at: front ? [side * 0.21, -0.08, 0.52] : [side * 0.2, -0.06, 0.02], side, front, phase: (front ? 0 : 0.5) + (side > 0 ? 0 : 0.5) + (front ? 0 : 0.18) });
      }

    this.doll = this.group(this.root);
    this.mesh('doll', () => {
      const p = new Part()
        .add(tube([[-0.17, 0.2, -0.13], [-0.06, 0.05, 0.0], [0, 0.0, 0.01], [0.06, 0.05, 0.0], [0.17, 0.2, -0.13]], 0.008), { color: DYE.marigold, grain: 'wool' })
        .add(ball(0.052, 12), { color: DARK, grain: 'wool', pos: [0, -0.085, 0.01], scale: [0.95, 1.15, 0.85] })
        .add(ball(0.044, 12), { color: DARK, grain: 'wool', pos: [0, -0.015, 0.015] })
        .add(ball(0.036, 12), { color: '#f0e3c6', grain: 'wool', pos: [0, -0.016, 0.03], scale: [0.95, 0.95, 0.8] });
      for (const s of [-1, 1]) {
        p.add(ball(0.0075, 8), { color: '#1b1216', rough: 0.2, pos: [s * 0.015, -0.008, 0.058] });
        p.add(ball(0.015, 8), { color: DARK, grain: 'wool', pos: [s * 0.035, 0.022, 0.01] });
        p.add(ball(0.018, 8), { color: DARK, grain: 'wool', pos: [s * 0.052, -0.075, 0.025], scale: [1.5, 0.8, 0.8], rot: [0, 0, -s * 0.6] });
        p.add(ball(0.02, 8), { color: DARK, grain: 'wool', pos: [s * 0.027, -0.145, 0.02], scale: [0.8, 1.2, 0.9] });
      }
      const r = rng(11);
      fringe(p, { count: 22, rand: r, width: 0.006, sway: 0.004, at: (i) => { const a = (i / 22) * 6.28; return { p: [Math.sin(a) * 0.045, -0.09, 0.01 + Math.cos(a) * 0.04], dir: [Math.sin(a) * 0.5, -0.8, Math.cos(a) * 0.5], len: 0.055, color: FUR[i % 4]! }; } });
      return p.build();
    }, this.doll);

    this.bowl = this.group(this.root);
    this.mesh('bowl', () => bowlGeo(0.11), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.11, '#b5651d', ['#e08a2e', '#d2741f', '#eba24a']), this.bowl);
    this.mist({ count: 52, tint: '#bcd0f2', spread: 1.2, size: 0.42, home: (r) => { const a = r() * 6.28; return [Math.sin(a) * 0.4, 0.08 + r() * 1.1, Math.cos(a) * 0.6]; } });
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const sit = smooth(0, 1, p.sit);
    // Up on two legs for a moment when thrilled or waving.
    const rear = Math.max(m.delighted, m.surprised * 0.9, m.moved * 0.8, p.wave, p.eat) * (1 - sit);
    const w = p.walk * (1 - sit);
    const ph = p.stride / 0.78;
    const wave = (k: number) => Math.sin((ph + k) * Math.PI * 2);
    const breath = Math.sin(p.t * 1.3);
    const upright = Math.max(sit, rear);
    const pitch = lerp(0.02, sit > rear ? 1.16 : 1.22, upright) + 0.02 * breath;
    const hipY = lerp(0.66, lerp(0.74, 0.36, sit), upright) + 0.02 * wave(0.25) * w + 0.05 * m.delighted * Math.abs(Math.sin(p.reactT * 7));
    this.torso.position.set(0.025 * wave(0) * w, hipY, lerp(-0.3, -0.16, upright));
    this.torso.rotation.set(-pitch, 0.1 * wave(0.1) * w, 0.085 * wave(0) * w + 0.07 * m.happy * Math.sin(p.reactT * 5) + 0.06 * m.delighted * Math.sin(p.reactT * 7));
    this.torso.updateMatrix();

    // Head rides the shoulders but keeps its own horizon.
    v.set(0, 0.17, 0.79).lerp(t2.set(0, 0.03, 0.95), upright).applyMatrix4(this.torso.matrix);
    this.head.position.copy(v);
    this.head.position.y += 0.02 * wave(0.3) * w;
    const bite = (p.eatT / 1.6) % 1;
    const up = smooth(0.15, 0.4, bite) * (1 - smooth(0.6, 0.9, bite));
    this.head.rotation.set(
      0.1 * w + 0.05 * wave(0.4) * w + 0.05 * Math.sin(p.t * 0.6) + p.eat * (0.3 - 0.25 * up) + 0.38 * m.moved - 0.22 * m.delighted,
      0.2 * Math.sin(p.t * 0.37) * (1 - p.eat),
      0.42 * m.puzzled + 0.12 * m.happy * Math.sin(p.reactT * 5) - 0.07 * wave(0) * w + 0.03 * Math.sin(p.t * 0.5),
    );
    this.setEyes(Math.max(m.happy, m.delighted, m.moved, p.wave), p.blink, m.surprised);
    const mouth = Math.max(m.delighted * 0.8, m.surprised, p.eat * smooth(0.3, 0.42, bite) * (1 - smooth(0.5, 0.6, bite)), 0.0);
    this.gape.visible = mouth > 0.05;
    this.gape.scale.set(1, 0.3 + mouth, 1);

    for (const L of this.legs) {
      const f = (ph + L.phase) * Math.PI * 2;
      v.set(...L.at).applyMatrix4(this.torso.matrix);
      L.limb.upper.position.copy(v);
      const s = L.side;
      if (L.front) {
        t2.set(s * 0.2, 0.07 + Math.max(0, Math.cos(f)) * 0.12 * w, 0.27 + Math.sin(f) * 0.2 * w);
        const h = this.torso.position.y;
        t2.lerp(v.set(s * 0.28, h + 0.12, 0.34), upright);
        t2.lerp(v.set(s * 0.15, lerp(h + 0.32, h + 0.5, up), lerp(0.42, 0.4, up)), p.eat);
        t2.lerp(v.set(s * (0.42 + 0.05 * Math.sin(p.reactT * 13)), h + 0.98, 0.3), m.delighted);
        // Startled: both paws over the eyes, then peeks.
        t2.lerp(v.set(s * 0.12, h + 0.68 - 0.1 * smooth(1.2, 1.7, p.reactT), 0.5), m.surprised);
        if (s < 0) t2.lerp(v.set(-0.13, h + 0.42, 0.42), m.puzzled * upright);
        t2.lerp(v.set(s * 0.07, h + 0.24, 0.42), m.moved);
        if (s < 0) t2.lerp(v.set(-0.42 + 0.1 * Math.sin(p.t * 10), h + 0.95, 0.3), p.wave);
        q.setFromEuler(E.set(lerp(0, -1.0 - 0.5 * p.eat, upright), -s * 0.5 * Math.max(p.eat, m.moved), s * 0.2 * upright));
        reach(L.limb, t2, BACK, q);
      } else {
        t2.set(s * 0.21, 0.07 + Math.max(0, Math.cos(f)) * 0.11 * w, -0.28 + Math.sin(f) * 0.2 * w);
        t2.lerp(v.set(s * 0.2, 0.07, -0.06), rear);
        t2.lerp(v.set(s * 0.32, 0.11, 0.36), sit);
        q.setFromEuler(E.set(-1.05 * sit, s * 0.35 * sit, 0));
        reach(L.limb, t2, FWD, q);
      }
    }

    this.head.updateMatrix();
    v.set(0, -0.27, 0.12).applyMatrix4(this.head.matrix);
    this.doll.position.copy(v);
    this.doll.position.z += lerp(0.0, 0.12, upright);
    this.doll.position.y -= 0.04 * upright;
    this.doll.rotation.set(0.12 * wave(0.2) * w, 0.3 * Math.sin(p.t * 0.8), 0.14 * Math.sin(p.t * 1.7) + 0.2 * wave(0) * w);
    this.doll.scale.setScalar(1.25);

    this.bowl.visible = p.eat > 0.05;
    const h = this.torso.position.y;
    this.bowl.position.set(0, lerp(h + 0.33, h + 0.49, up), lerp(0.52, 0.5, up));
    this.bowl.rotation.x = -0.55 * up;
    this.bowl.scale.setScalar(smooth(0.05, 0.5, p.eat));
    this.filling.position.y = lerp(0.03, 0.068, p.bowl);
    this.filling.scale.setScalar(lerp(0.5, 0.96, p.bowl));
    if (this.iceGlow) this.setHalo(this.iceGlow, (0.12 + 0.5 * p.night) * (1 + 0.12 * Math.sin(p.t * 1.1)));
  }
}
