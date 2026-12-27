import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, lathe, tube, type ColorIn, type PartOpts, type V3 } from '../core/geo';
import { reach, type Limb } from '../core/ik';
import { bump, lerp, smooth } from '../core/noise';
import { arcEyes, beadEyes, bowlGeo, fillingGeo, spoonGeo } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import type { GuestDef } from '../types';

export interface HeadLook {
  skin: ColorIn;
  blush: ColorIn;
  /** Nose half-width, half-height and how far it stands out. */
  nose: V3;
  noseColor?: ColorIn;
  width?: number;
  chin?: number;
  cheeks?: number;
  /** Wrinkles at the eyes and mouth. */
  age?: number;
  hair?: (s: Sculpt) => void;
  /** Hair colour in front of the ears. */
  temples?: ColorIn;
}

export interface HumanLook {
  scale: number;
  head: HeadLook;
  brow: ColorIn;
  browThick?: number;
  eyeSize?: number;
  sleeve: PartOpts;
  cuff?: PartOpts;
  sleeveR?: [number, number, number];
  leg: PartOpts;
  shin?: PartOpts;
  legR?: [number, number, number];
  foot: () => THREE.BufferGeometry;
  torso: () => THREE.BufferGeometry;
  belly?: number;
  sauce?: ColorIn;
  gait?: number;
}

export interface Targets {
  hand: [THREE.Vector3, THREE.Vector3];
  pole: [THREE.Vector3, THREE.Vector3];
  foot: [THREE.Vector3, THREE.Vector3];
  head: THREE.Euler;
  lean: THREE.Euler;
  /** Vertical offset of the hips. */
  lift: number;
  mouth: number;
  joy: number;
  wide: number;
  browUp: number;
  browTilt: number;
}

const HIP = 0.762;
const L1 = 0.36;
const L2 = 0.34;
const A1 = 0.25;
const A2 = 0.24;
const Zf = new THREE.Vector3(0, 0, 1);
const v = new THREE.Vector3();
const q = new THREE.Quaternion();
const qi = new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0.1, 1);

export function limb(l: number, a: number, b: number, c: number, o: PartOpts): THREE.BufferGeometry {
  return lathe(
    [
      [0.001, -l - c * 0.7],
      [c * 0.8, -l - c * 0.35],
      [c, -l],
      [b, -l * 0.5],
      [a, -0.01],
      [a * 0.8, a * 0.55],
      [0.001, a * 0.9],
    ],
    { segs: 14, warp: (t, w) => (o.grain === 'cloth' ? 0.05 * Math.sin(t * 2 + w * 14) : 0) },
  );
}

/** side: +1 is the figure's left hand. Fingers curl forward, thumb toward the body. */
function handGeo(skin: ColorIn, side: number): THREE.BufferGeometry {
  const s = new Sculpt().ell([0, -0.035, 0.004], [0.032, 0.042, 0.024], { color: skin, grain: 'skin', rough: 0.7, k: 0.012 });
  for (let i = 0; i < 4; i++) {
    const x = -0.024 + i * 0.016;
    s.cone([x, -0.062, 0.006], [x * 1.1, -0.094 + 0.006 * Math.abs(i - 1.5), 0.026], 0.0115, 0.0095, { color: skin, grain: 'skin', rough: 0.7, k: 0.006 });
  }
  s.cone([-side * 0.022, -0.02, 0.014], [-side * 0.04, -0.052, 0.034], 0.012, 0.01, { color: skin, grain: 'skin', rough: 0.7, k: 0.012 });
  return s.build({ min: [-0.07, -0.13, -0.045], max: [0.07, 0.03, 0.065], cell: 0.0065 });
}

function headGeo(h: HeadLook): THREE.BufferGeometry {
  const w = h.width ?? 1;
  const c = h.cheeks ?? 1;
  const skin = { color: h.skin, grain: 'skin' as const, rough: 0.68 };
  const s = new Sculpt()
    .ell([0, 0.03, -0.01], [0.158 * w, 0.172, 0.16], { ...skin })
    .ell([0, -0.075, 0.03], [0.122 * w, 0.1, 0.118], { ...skin, k: 0.09 })
    .ell([0.068 * w, -0.05, 0.098], [0.056 * c, 0.047 * c, 0.05 * c], { ...skin, k: 0.045, mirror: true })
    .ell([0, -0.142, 0.094], [0.046, 0.034, 0.038 * (h.chin ?? 1)], { ...skin, k: 0.045 })
    // Eye hollows and brow shelf.
    .ell([0.064, 0.016, 0.182], [0.038, 0.028, 0.03], { ...skin, op: 'cut', k: 0.035, mirror: true })
    .ell([0, 0.056, 0.132], [0.105, 0.022, 0.032], { ...skin, k: 0.03 })
    .cone([0, 0.03, 0.146], [0, -0.022, 0.15 + h.nose[2] * 0.6], 0.016, h.nose[0] * 0.8, { ...skin, k: 0.02 })
    .ell([0, -0.028, 0.15 + h.nose[2]], [h.nose[0], h.nose[1], h.nose[1] * 1.05], { ...skin, color: h.noseColor ?? h.skin, k: 0.016 })
    .ell([h.nose[0] * 0.85, -0.036, 0.142 + h.nose[2] * 0.7], [0.013, 0.012, 0.014], { ...skin, color: h.noseColor ?? h.skin, k: 0.012, mirror: true })
    // Ears.
    .ell([0.163 * w, -0.012, -0.012], [0.02, 0.042, 0.03], { ...skin, k: 0.014, mirror: true })
    .ell([0.186 * w, -0.012, 0.002], [0.012, 0.024, 0.016], { ...skin, op: 'cut', k: 0.012, mirror: true })
    .ell([0.084 * w, -0.054, 0.15], [0.03, 0.022, 0.03], { color: h.blush, grain: 'skin', rough: 0.68, op: 'paint', k: 0.03, mirror: true })
    .cone([0, -0.13, -0.02], [0, -0.24, -0.02], 0.062, 0.066, { ...skin, k: 0.03 });
  const age = h.age ?? 0;
  if (age > 0) {
    const line = { color: new THREE.Color(h.skin).multiplyScalar(0.62), grain: 'skin' as const, op: 'cut' as const, k: 0.006, mirror: true };
    for (let i = 0; i < 3; i++)
      s.cone([0.112 * w, 0.02 - i * 0.012, 0.128], [0.142 * w, 0.034 - i * 0.024, 0.092], 0.0025 * age, 0.0015, line);
    s.cone([0.036, -0.044, 0.182], [0.062, -0.1, 0.152], 0.004 * age, 0.003, line);
  }
  h.hair?.(s);
  if (h.temples) s.ell([0.146 * w, 0.045, 0.028], [0.034, 0.075, 0.058], { color: h.temples, grain: 'wood', rough: 0.68, k: 0.012, mirror: true });
  return s.build({ min: [-0.27, -0.3, -0.3], max: [0.27, 0.27, 0.27], cell: 0.0115 });
}

export abstract class Human extends GuestBase {
  protected readonly body: THREE.Group;
  protected readonly hips: THREE.Group;
  protected readonly torso: THREE.Group;
  protected readonly head: THREE.Group;
  protected readonly arms: [Limb, Limb];
  protected readonly legs: [Limb, Limb];
  protected readonly bowl: THREE.Group;
  protected readonly spoon: THREE.Mesh;
  private readonly filling: THREE.Mesh;
  private readonly eyes: THREE.Mesh;
  private readonly arcs: THREE.Mesh;
  private readonly brows: [THREE.Mesh, THREE.Mesh];
  protected readonly smile: THREE.Mesh;
  protected readonly gape: THREE.Mesh;
  protected readonly k: Targets = {
    hand: [new THREE.Vector3(), new THREE.Vector3()],
    pole: [new THREE.Vector3(), new THREE.Vector3()],
    foot: [new THREE.Vector3(), new THREE.Vector3()],
    head: new THREE.Euler(),
    lean: new THREE.Euler(),
    lift: 0,
    mouth: 0,
    joy: 0,
    wide: 0,
    browUp: 0,
    browTilt: 0,
  };
  /** Subclasses set these to keep a hand busy while standing about. 0 is left, 1 is right. */
  protected idleHands = true;

  constructor(def: GuestDef, protected readonly look: HumanLook) {
    super(def);
    const L = look;
    this.speed = 1.05;
    this.body = this.group(this.root);
    this.body.scale.setScalar(L.scale);
    this.hips = this.group(this.body, 0, HIP, 0);
    this.torso = this.group(this.hips);
    this.head = this.group(this.torso, 0, 0.665, 0.01);
    this.head.rotation.order = 'YXZ';
    this.mesh('torso', L.torso, this.torso);
    this.mesh('head', () => headGeo(L.head), this.head);

    const er = 0.0205 * (L.eyeSize ?? 1);
    this.eyes = this.mesh('eyes', () => beadEyes(0.062, er, { tall: 1.3 }), this.head);
    this.arcs = this.mesh('arcs', () => arcEyes(0.062, er * 1.05), this.head);
    this.eyes.position.set(0, 0.012, 0.158);
    this.arcs.position.set(0, 0.006, 0.162);
    this.brows = [1, -1].map((s) => {
      const b = this.mesh(
        `brow${s}`,
        () => {
          const t = 0.0085 * (L.browThick ?? 1);
          return new Part()
            .add(tube([[-0.034 * s, 0, 0.006], [0, 0.008, 0.004], [0.034 * s, -0.004, -0.014]], (a) => t * (1.1 - 0.5 * a), { segs: 6 }), { color: L.brow, grain: 'wool' })
            .build();
        },
        this.head,
      );
      b.position.set(0.064 * s, 0.062, 0.166);
      return b;
    }) as [THREE.Mesh, THREE.Mesh];
    this.smile = this.mesh(
      'smile',
      () => new Part().add(tube([[-0.036, 0.008, -0.008], [-0.02, -0.004, 0.003], [0, -0.008, 0.006], [0.02, -0.004, 0.003], [0.036, 0.008, -0.008]], 0.0042, { segs: 6, rows: 10 }), { color: new THREE.Color(L.head.skin).multiplyScalar(0.38) }).build(),
      this.head,
    );
    this.gape = this.mesh(
      'gape',
      () =>
        new Part()
          .add(ball(0.026, 14), { color: '#4a1519', scale: [1, 1, 0.35], rough: 0.5 })
          .add(ball(0.016, 10), { color: '#c4545a', scale: [1, 0.6, 0.3], pos: [0, -0.012, 0.005], rough: 0.5 })
          .build(),
      this.head,
    );
    this.smile.position.set(0, -0.09, 0.148);
    this.gape.position.set(0, -0.094, 0.142);
    this.voice.removeFromParent();
    this.voice.position.set(0, 0.36, 0);
    this.head.add(this.voice);

    const [r0, r1, r2] = L.sleeveR ?? [0.066, 0.056, 0.05];
    const mkArm = (side: 1 | -1): Limb => {
      const upper = this.group(this.torso, side * 0.182, 0.44, 0);
      const lower = this.group(upper, 0, -A1, 0);
      const end = this.group(lower, 0, -A2, 0);
      this.mesh('upperarm', () => new Part().add(limb(A1, r0, r1 * 1.05, r1, L.sleeve), L.sleeve).build(), upper);
      this.mesh(
        'forearm',
        () => {
          const p = new Part().add(limb(A2 - 0.02, r1, r1 * 0.98, r2, L.sleeve), L.sleeve);
          if (L.cuff) p.add(new THREE.TorusGeometry(r2 * 0.92, 0.013, 8, 18), { ...L.cuff, pos: [0, -A2 + 0.012, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.5] });
          return p.build();
        },
        lower,
      );
      this.mesh(side > 0 ? 'handL' : 'handR', () => handGeo(L.head.skin, side), end);
      return { upper, lower, end, l1: A1, l2: A2, bend: 1 };
    };
    this.arms = [mkArm(1), mkArm(-1)];

    const [g0, g1, g2] = L.legR ?? [0.088, 0.072, 0.056];
    const mkLeg = (side: 1 | -1): Limb => {
      const upper = this.group(this.hips, side * 0.088, -0.01, 0);
      const lower = this.group(upper, 0, -L1, 0);
      const end = this.group(lower, 0, -L2, 0);
      const shin = L.shin ?? L.leg;
      this.mesh('thigh', () => new Part().add(limb(L1, g0, g0 * 0.94, g1, L.leg), L.leg).build(), upper);
      this.mesh('shin', () => new Part().add(limb(L2, g1 * 0.97, g1 * 0.9, g2, shin), shin).build(), lower);
      this.mesh('foot', L.foot, end);
      return { upper, lower, end, l1: L1, l2: L2, bend: -1 };
    };
    this.legs = [mkLeg(1), mkLeg(-1)];

    this.bowl = this.group(this.torso);
    this.mesh('bowl', () => bowlGeo(0.088), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.088, L.sauce), this.bowl);
    this.spoon = this.mesh('spoon', spoonGeo, this.arms[1].end);
    this.spoon.position.set(0.0, -0.06, 0.02);
  }

  /** Adjust targets for props and personality. Runs before the limbs are solved. */
  protected flavor(_p: Pose, _k: Targets): void {}

  protected override pose(p: Pose): void {
    const k = this.k;
    const m = p.mood;
    const ph = (p.stride / (this.look.gait ?? 1)) * Math.PI * 2;
    const w = p.walk * (1 - p.sit);
    const breath = Math.sin(p.t * 1.5);
    const sat = smooth(0, 1, p.sit);
    const s = this.look.scale;

    k.lift = (0.012 * Math.cos(ph * 2) - 0.02) * w + 0.004 * breath;
    k.lean.set(0.05 * w + 0.03 * sat + 0.16 * p.eat, 0.09 * Math.sin(ph) * w, 0.03 * Math.sin(ph) * w);
    k.head.set(0.05 * Math.sin(p.t * 0.53) - 0.02 * w, 0.16 * Math.sin(p.t * 0.31) * (1 - p.eat), 0.03 * Math.sin(p.t * 0.41));
    k.mouth = 0;
    k.wide = 0;
    k.browUp = 0;
    k.browTilt = 0;
    k.joy = Math.max(m.happy, m.delighted, m.moved);

    for (const i of [0, 1] as const) {
      const side = i === 0 ? 1 : -1;
      const f = ph + (i === 0 ? 0 : Math.PI);
      const seatY = p.seatH / s + 0.095;
      k.foot[i].set(
        side * lerp(0.092, 0.115, sat),
        lerp(0.062 + Math.max(0, Math.cos(f)) * 0.11 * w, Math.max(0.062, seatY - 0.66), sat),
        lerp(Math.sin(f) * 0.25 * w, 0.37, sat),
      );
      k.hand[i].set(side * lerp(0.265, 0.15, sat), lerp(-0.03 + 0.006 * breath, 0.05, sat), lerp(0.05 - Math.sin(f) * 0.17 * w, 0.3, sat));
      k.pole[i].set(side * 0.55, -0.25, -0.8);
    }

    // Spoon travels bowl → mouth → bowl, with a dip and a pause to chew.
    const bite = (p.eatT / 1.75) % 1;
    const up = smooth(0.18, 0.42, bite) * (1 - smooth(0.62, 0.86, bite));
    const L = this.look.belly ?? 0;
    v.set(0.055, 0.2, 0.3 + L * 0.4);
    k.hand[0].lerp(v, p.eat);
    v.set(-0.105 - 0.01 * up, lerp(0.335 - 0.02 * bump(bite * 6), 0.545, up), lerp(0.27 + L * 0.4, 0.27, up));
    k.hand[1].lerp(v, p.eat);
    k.pole[1].x -= 0.6 * p.eat;
    k.head.x += p.eat * (0.24 - 0.2 * up);
    k.mouth = Math.max(k.mouth, p.eat * smooth(0.3, 0.42, bite) * (1 - smooth(0.52, 0.6, bite)) * 0.8);
    const chew = p.eat * smooth(0.6, 0.66, bite) * (1 - smooth(0.93, 1, bite));

    // Moods.
    const hop = Math.abs(Math.sin(p.reactT * 7));
    k.lift += m.delighted * hop * lerp(0.07, 0.025, sat);
    for (const i of [0, 1] as const) {
      const side = i === 0 ? 1 : -1;
      k.hand[i].lerp(v.set(side * (0.33 + 0.03 * Math.sin(p.reactT * 14 + i)), 0.72 + 0.05 * hop, 0.14), m.delighted);
      k.hand[i].lerp(v.set(side * 0.155, 0.6, 0.2), m.surprised);
      k.pole[i].lerp(v.set(side * 1, -0.5, 0.1), Math.max(m.delighted, m.surprised));
    }
    k.head.z += m.happy * 0.1 * Math.sin(p.reactT * 4.5);
    k.head.x -= m.happy * 0.06 + m.delighted * 0.2;
    k.lean.x -= m.surprised * 0.15;
    k.wide = m.surprised;
    k.browUp = m.surprised * 1 + m.delighted * 0.5 + m.puzzled * 0.3;
    k.mouth = Math.max(k.mouth, m.surprised * 0.95, m.delighted * (0.7 + 0.3 * hop));
    k.head.z += m.puzzled * 0.26;
    k.head.y += m.puzzled * 0.15;
    k.browTilt = m.puzzled;
    k.hand[1].lerp(v.set(-0.045, 0.475, 0.225), m.puzzled);
    k.hand[1].lerp(v.set(0.03, 0.3, 0.2), m.moved);
    k.head.x += m.moved * 0.24;

    // Goodbye wave.
    k.hand[1].lerp(v.set(-0.36 + 0.09 * Math.sin(p.t * 11), 0.72, 0.16), p.wave);
    k.joy = Math.max(k.joy, p.wave);

    this.flavor(p, k);

    this.hips.position.y = lerp(HIP + k.lift, p.seatH / s + 0.095 + k.lift, sat);
    this.hips.position.z = -0.02 * sat;
    this.torso.rotation.copy(k.lean);
    this.torso.scale.set(1, 1 + 0.006 * breath, 1 + 0.01 * breath);
    this.head.rotation.copy(k.head);

    for (const i of [0, 1] as const) {
      v.copy(k.foot[i]);
      v.y -= this.hips.position.y;
      v.z -= this.hips.position.z;
      const f = ph + (i === 0 ? 0 : Math.PI);
      q.setFromEuler(new THREE.Euler(w * (0.4 * Math.max(0, -Math.sin(f)) - 0.18 * Math.max(0, Math.sin(f))), (i === 0 ? 1 : -1) * 0.16, 0));
      reach(this.legs[i], v, FWD, q);
      reach(this.arms[i], k.hand[i], k.pole[i]);
    }

    const showBowl = p.eat > 0.04;
    this.bowl.visible = this.spoon.visible = showBowl;
    if (showBowl) {
      // Palm up under the bowl; the spoon points at whatever it is busy with.
      this.bowl.position.set(0.03, k.hand[0].y - 0.0, k.hand[0].z + 0.02);
      this.bowl.scale.setScalar(smooth(0.04, 0.5, p.eat));
      this.spoon.scale.setScalar(smooth(0.04, 0.5, p.eat));
      this.filling.position.y = lerp(0.02, 0.055, p.bowl);
      this.filling.scale.setScalar(lerp(0.55, 0.96, p.bowl));
      v.set(0.0, lerp(0.255, 0.575, up), lerp(0.32 + L * 0.4, 0.2, up)).sub(k.hand[1]).normalize();
      q.setFromUnitVectors(Zf, v);
      qi.copy(this.arms[1].upper.quaternion).multiply(this.arms[1].lower.quaternion).invert();
      this.spoon.quaternion.copy(qi.multiply(q));
    }

    const joy = k.joy > 0.5 && k.wide < 0.4;
    this.arcs.visible = joy;
    this.eyes.visible = !joy;
    const e = 1 + 0.45 * k.wide;
    this.eyes.scale.set(e > 1 ? 1 + (e - 1) * 0.1 : 1, Math.max(0.08, 1 - p.blink * 0.95) * e, 1);
    for (const [i, s2] of [[0, 1], [1, -1]] as const) {
      const b = this.brows[i];
      b.position.y = 0.062 + 0.022 * k.browUp + (i === 0 ? 0.02 : -0.012) * k.browTilt;
      b.rotation.z = s2 * (0.05 + 0.18 * k.browUp) - k.browTilt * 0.16;
    }
    this.gape.visible = k.mouth > 0.06;
    this.smile.visible = !this.gape.visible;
    this.gape.scale.set(0.8 + 0.3 * k.mouth, Math.max(0.12, k.mouth) * 1.25, 1);
    this.smile.scale.set(1 + 0.18 * k.joy - 0.35 * k.browTilt, 1 + 1.3 * k.joy - 1.6 * k.browTilt + chew * 0.7 * Math.sin(p.t * 15), 1);
  }
}
