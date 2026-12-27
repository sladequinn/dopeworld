import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, lathe, tube } from '../core/geo';
import { reach, type Limb } from '../core/ik';
import { bump, lerp, noise3, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo, stoneGeo } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import { limb } from '../people/human';
import type { GuestDef } from '../types';

const v = new THREE.Vector3();
const t2 = new THREE.Vector3();
const pole = new THREE.Vector3();
const ORE = { color: '#5d5563', grain: 'stone' as const, rough: 0.85 };
const gold = new THREE.Color('#ffb52e');

function vein(p: THREE.Vector3, c: THREE.Color, surf: Float32Array): void {
  const a = Math.abs(noise3(p.x * 9 + 4, p.y * 9, p.z * 9));
  const b = Math.abs(noise3(p.x * 14, p.y * 14 + 7, p.z * 14));
  if (surf[0] !== 1) return;
  if (a < 0.055 || (a < 0.16 && b < 0.08)) {
    c.copy(gold);
    surf[0] = 7;
    surf[1] = 0.28;
    surf[2] = 0.75;
  } else if (noise3(p.x * 6, p.y * 6, p.z * 6 + 2) > 0.3) c.lerp(new THREE.Color('#7f6f86'), 0.6);
}

const facet = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  return f;
};

/** A knee-high lump of ore with a miner's lamp. Travels underground, with only the lamp showing. */
export class Muki extends GuestBase {
  private readonly body = this.group(this.root);
  private readonly head: THREE.Group;
  private readonly arms: Limb[];
  private readonly feet: THREE.Group[];
  private readonly mound: THREE.Group;
  private readonly clods: THREE.Mesh[] = [];
  private readonly flame: THREE.Mesh;
  private readonly lampHalo: THREE.Mesh;
  private readonly bowl: THREE.Group;
  private readonly filling: THREE.Mesh;
  private readonly jaw: THREE.Mesh;
  private readonly setEyes: (joy: number, blink: number, wide: number) => void;
  private readonly ears: THREE.Mesh[];
  private readonly beard: THREE.Mesh;
  private readonly pupils: THREE.Mesh;

  constructor(def: GuestDef) {
    super(def);
    this.speed = 1.25;
    this.turnRate = 7;
    this.eatTime = 6;
    this.mesh('body', () => {
      const p = new Part().add(
        new Sculpt()
          .ell([0, 0.25, -0.01], [0.215, 0.2, 0.18], ORE)
          .ell([0, 0.15, 0.03], [0.2, 0.12, 0.17], { ...ORE, k: 0.08 })
          .build({ min: [-0.28, 0, -0.26], max: [0.28, 0.5, 0.26], cell: 0.0175, displace: (x, y, z) => 0.022 * noise3(x * 8, y * 8, z * 8), tint: (q, _n, c, s) => vein(q, c, s) }),
      );
      // A vicuña poncho, the good one, for business.
      p.add(lathe([[0.268, 0.1], [0.262, 0.17], [0.235, 0.28], [0.17, 0.385], [0.1, 0.42]], { segs: 40, rows: 12, sz: 0.9, warp: (a, t) => 0.035 * (1 - t) * Math.sin(a * 9) - 0.12 * (1 - t) * Math.sin(a) ** 2 }), { strip: 'blanket', repeat: 1.5, grain: 'cloth', swayFn: (q) => 0.005 * smooth(0.3, 0.1, q.y) });
      return p.build();
    }, this.body);

    this.head = this.group(this.body, 0, 0.43, 0.02);
    this.head.rotation.order = 'YXZ';
    this.mesh('head', () => {
      const o = { ...ORE, color: '#85778c' };
      const s = new Sculpt()
        .ell([0, 0.06, 0], [0.205, 0.135, 0.17], o)
        .ell([0, 0.0, 0.05], [0.2, 0.082, 0.15], { ...o, k: 0.06 })
        .ell([0.135, 0.01, 0.09], [0.075, 0.062, 0.07], { ...o, k: 0.04, mirror: true })
        .ell([0.082, 0.085, 0.165], [0.056, 0.05, 0.04], { ...o, op: 'cut', k: 0.025, mirror: true })
        // A potato of a nose.
        .ell([0, 0.045, 0.205], [0.066, 0.052, 0.056], { ...o, color: '#c07a6c', grain: 'skin', k: 0.018 })
        .ell([0, -0.03, 0.215], [0.15, 0.011, 0.07], { ...o, color: '#1d1318', op: 'cut', k: 0.012 });
      return new Part().add(s.build({ min: [-0.28, -0.13, -0.22], max: [0.28, 0.25, 0.3], cell: 0.0125, displace: (x, y, z) => 0.012 * noise3(x * 12, y * 12, z * 12 + 5), tint: (q, _n, c, sf) => void ((q.z < 0.07 || Math.abs(q.x) > 0.17) && vein(q, c, sf)) })).build();
    }, this.head);
    this.jaw = this.mesh('mouth', () => {
      const p = new Part().add(ball(0.07, 16), { color: '#3a1216', scale: [1.5, 0.75, 0.35] });
      for (const s of [-0.06, -0.02, 0.025, 0.065]) p.add(ball(0.014, 6), { color: gold, grain: 'metal', rough: 0.25, glow: 0.3, pos: [s, 0.03, 0.022], scale: [0.9, 1.1, 0.6] });
      return p.build();
    }, this.head);
    this.jaw.position.set(0, -0.045, 0.185);
    this.ears = [1, -1].map((s) => {
      const e = this.mesh(`ear${s}`, () => {
        const k = new Sculpt()
          .cone([0, 0, 0], [s * 0.17, 0.055, -0.03], 0.048, 0.014, { ...ORE, color: '#6b6070' })
          .cone([s * 0.03, 0.006, 0.035], [s * 0.12, 0.044, 0.006], 0.026, 0.01, { ...ORE, color: '#b0707a', op: 'cut', k: 0.014 });
        return k.build({ min: [-0.22, -0.07, -0.09], max: [0.22, 0.1, 0.08], cell: 0.0105 });
      }, this.head);
      e.position.set(s * 0.185, 0.05, -0.01);
      return e;
    });
    this.beard = this.mesh('beard', () => {
      const p = new Part();
      const r = rng(5);
      for (let i = 0; i < 17; i++) {
        const a = (i / 16 - 0.5) * 2.3;
        const L = 0.075 + 0.085 * Math.cos(a) + r() * 0.03;
        const w = 0.016 + 0.009 * ((i * 5) % 3) * 0.5;
        const long = L * (i % 2 ? 0.72 : 1.1);
        const g = facet(new THREE.CylinderGeometry(w * 0.7, w, long, 6, 1).translate(0, -long / 2, 0));
        const tip = facet(new THREE.ConeGeometry(w, w * 2.4, 6, 1).rotateX(Math.PI).translate(0, -long - w * 1.2, 0));
        const c = ['#efe6fb', '#cdb6ee', '#f7f2ff', '#b79ce2'][i % 4]!;
        for (const q of [g, tip]) p.add(q, { color: c, grain: 'ice', rough: 0.12, glow: 0.12, pos: [Math.sin(a) * 0.145, -0.078 + 0.03 * Math.abs(Math.sin(a)), 0.05 + Math.cos(a) * 0.135], rot: [-0.32, a, (r() - 0.5) * 0.35] });
      }
      return p.build();
    }, this.head);
    this.setEyes = this.face(this.head, 'eyes', 0.084, 0.04, [0, 0.088, 0.15], { color: '#ffe2a0', glow: 1.1, tall: 1.05, toe: 0.4, shine: 0.01, arc: '#ffb04a', arcGlow: 1.9 });

    this.pupils = this.mesh('pupils', () => {
      const q = new Part();
      for (const s of [-1, 1]) q.add(ball(0.0185, 12), { color: '#2a1420', rough: 0.2, pos: [s * 0.078, 0, 0.03], scale: [1, 1.15, 0.6] }).add(ball(0.006, 8), { color: '#fff6dc', glow: 1.2, pos: [s * 0.078 + 0.007, 0.009, 0.041] });
      return q.build();
    }, this.head);
    this.pupils.position.set(0, 0.088, 0.152);

    const helm = this.group(this.head, 0, 0.13, -0.005);
    this.mesh('helmet', () => {
      const p = new Part()
        .add(lathe([[0.262, -0.012], [0.268, 0.0], [0.212, 0.014], [0.205, 0.05], [0.17, 0.115], [0.1, 0.152], [0.001, 0.163]], { segs: 34, rows: 26, sz: 0.94, warp: (a, t) => 0.012 * Math.sin(a * 7 + t * 9) }), { color: '#e0a02c', grain: 'metal', rough: 0.3 })
        .add(new THREE.CapsuleGeometry(0.016, 0.26, 4, 10), { color: '#c98a22', grain: 'metal', rough: 0.3, pos: [0, 0.155, -0.02], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.8] });
      for (const s of [-1, 1]) {
        p.add(tube([[s * 0.13, 0.09, -0.02], [s * 0.2, 0.15, -0.02], [s * 0.21, 0.235, 0.0], [s * 0.17, 0.285, 0.03]], (t) => 0.034 * (1 - 0.82 * t), { segs: 10, rows: 16 }), { color: '#efe0bd', grain: 'wood', rough: 0.5 });
        for (let i = 0; i < 4; i++) p.add(ball(0.011, 7), { color: '#fff0b8', grain: 'metal', rough: 0.25, pos: [s * (0.06 + i * 0.045), 0.02 - 0.004 * i, 0.198 - i * i * 0.0145] });
      }
      // Carbide lamp: canister, dished reflector.
      p.add(new THREE.CylinderGeometry(0.03, 0.034, 0.07, 16), { color: '#c67b2a', grain: 'metal', rough: 0.3, pos: [0, 0.062, 0.2] });
      const dish = lathe([[0.008, 0], [0.04, 0.008], [0.058, 0.03]], { segs: 22 });
      dish.rotateX(Math.PI / 2);
      p.add(dish, { color: '#ffe3a0', grain: 'metal', rough: 0.2, glow: 0.7, pos: [0, 0.072, 0.232] });
      return p.build();
    }, helm);
    this.flame = this.mesh('flame', () => new Part().add(lathe([[0.001, 0], [0.013, 0.012], [0.009, 0.034], [0.001, 0.062]], { segs: 10 }), { color: '#ffd27a', glow: 3.2 }).build(), helm);
    this.flame.position.set(0, 0.062, 0.262);
    this.flame.rotation.x = 0.35;
    this.lampHalo = this.halo(helm, '#ffb04a', 0.42, [0, 0.082, 0.28]);
    this.lamp = { anchor: this.flame, color: 0xffb04a };

    this.arms = [1, -1].map((s) => {
      const upper = this.group(this.body, s * 0.2, 0.32, 0.02);
      const lower = this.group(upper, 0, -0.14, 0);
      const end = this.group(lower, 0, -0.13, 0);
      this.mesh('upperarm', () => new Part().add(limb(0.14, 0.055, 0.052, 0.05, {}), { ...ORE }).build(), upper);
      this.mesh('forearm', () => new Part().add(limb(0.13, 0.052, 0.062, 0.066, {}), { ...ORE }).build(), lower);
      this.mesh(`hand${s}`, () => {
        const k = new Sculpt().ell([0, -0.035, 0.01], [0.075, 0.06, 0.05], { ...ORE, color: '#6b6070' });
        for (let i = 0; i < 3; i++) k.cone([-0.048 + i * 0.048, -0.07, 0.02], [-0.058 + i * 0.058, -0.125, 0.05], 0.028, 0.02, { ...ORE, color: '#6b6070', k: 0.012 });
        k.cone([-s * 0.06, -0.02, 0.03], [-s * 0.1, -0.055, 0.065], 0.024, 0.018, { ...ORE, color: '#6b6070', k: 0.014 });
        const p = new Part().add(k.build({ min: [-0.15, -0.17, -0.06], max: [0.15, 0.05, 0.11], cell: 0.0125 }));
        for (let i = 0; i < 3; i++) p.add(new THREE.ConeGeometry(0.017, 0.06, 8), { color: '#e0a02c', grain: 'metal', rough: 0.25, pos: [-0.061 + i * 0.061, -0.155, 0.068], rot: [Math.PI - 0.45, 0, 0] });
        return p.build();
      }, end);
      return { upper, lower, end, l1: 0.14, l2: 0.13, bend: 1 as const };
    });
    this.feet = [1, -1].map(() => {
      const f = this.group(this.body);
      this.mesh('foot', () => new Part().add(stoneGeo([0.075, 0.05, 0.105], 4, ['#4a434d', '#5d5563'], 0), {}).build(), f);
      return f;
    });

    this.mound = this.group(this.root);
    this.mesh('mound', () => new Part().add(lathe([[0.4, -0.03], [0.34, 0.03], [0.22, 0.12], [0.12, 0.17], [0.001, 0.185]], { segs: 34, rows: 16, warp: (a, t) => 0.14 * noise3(Math.sin(a) * 2, t * 4, Math.cos(a) * 2) }), { color: '#6b4630', grain: 'stone', rough: 1 }).build(), this.mound);
    for (let i = 0; i < 12; i++) {
      const c = this.mesh(`clod${i % 3}`, () => stoneGeo([0.032, 0.025, 0.03], i + 1, ['#6b4630', '#8a5d3c'], 0), this.root);
      this.clods.push(c);
    }
    this.bowl = this.group(this.body);
    this.mesh('bowl', () => bowlGeo(0.08), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.08, '#f5bd2f', ['#ffe08a', '#f7cf5a', '#ffd76a']), this.bowl);
    this.mist({ count: 34, tint: '#cdbfe6', spread: 0.9, size: 0.27, home: (r) => { const a = r() * 6.28; return [Math.sin(a) * 0.24, 0.04 + r() * 0.66, Math.cos(a) * 0.22]; } });
    this.voice.position.y = 1.0;
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const dig = smooth(0.05, 0.75, p.walk) * (1 - p.sit);
    const sit = smooth(0, 1, p.sit);
    const hop = Math.abs(Math.sin(p.reactT * 8));
    this.body.position.y = lerp(0, p.seatH - 0.03, sit) + 0.3 * bump(p.sit) - 0.43 * dig + 0.13 * hop * m.delighted + 0.05 * Math.sin(p.t * 26) * dig * 0.3 + 0.16 * bump(dig) * (1 - dig);
    // Drills down as he goes under, and unwinds as he pops up.
    this.body.rotation.y = dig * Math.PI * 4;
    this.body.rotation.z = 0.05 * Math.sin(p.t * 1.7) * (1 - dig) + m.happy * 0.12 * Math.sin(p.reactT * 6);
    this.body.rotation.x = 0.1 * p.eat + 0.12 * m.moved - 0.16 * m.surprised;
    this.body.scale.setScalar(1);

    this.mound.scale.setScalar(Math.max(0.001, dig));
    this.mound.visible = dig > 0.02;
    this.mound.position.y = 0.02 * Math.sin(p.t * 31);
    this.clods.forEach((c, i) => {
      const life = (p.t * 1.9 + i / 12) % 1;
      const a = i * 2.4;
      c.visible = dig > 0.1;
      c.position.set(Math.sin(a) * (0.2 + life * 0.3), 0.1 + 0.9 * life * (1 - life) * (0.8 + 0.4 * Math.sin(i * 3)), Math.cos(a) * (0.2 + life * 0.22) - life * 0.3);
      c.rotation.set(p.t * 5 + i, i, 0);
      c.scale.setScalar(dig * (1 - 0.4 * life));
    });

    const bite = (p.eatT / 1.15) % 1;
    const up = smooth(0.12, 0.36, bite) * (1 - smooth(0.6, 0.9, bite));
    this.head.rotation.set(-0.06 + 0.06 * Math.sin(p.t * 0.8) + 0.2 * p.eat * (1 - up) + 0.3 * m.moved - 0.18 * m.delighted, 0.35 * Math.sin(p.t * 0.45) * (1 - p.eat) * (1 - dig), 0.3 * m.puzzled);
    this.head.position.y = 0.43 + 0.05 * m.surprised;
    const open = Math.max(p.eat * up, m.delighted * (0.6 + 0.4 * hop), m.surprised * 0.8);
    this.jaw.visible = open > 0.05;
    this.jaw.scale.set(1, 0.3 + 0.8 * open, 1);
    this.beard.position.y = -0.045 * open + 0.012 * p.eat * (1 - up) * Math.sin(p.t * 17);
    this.ears.forEach((e, i) => {
      const s = i === 0 ? 1 : -1;
      e.rotation.z = s * (0.1 * Math.sin(p.t * 1.3 + i) + 0.35 * m.surprised + 0.25 * m.delighted - 0.4 * m.moved - (i ? 0.5 : -0.2) * m.puzzled);
    });
    const joy = Math.max(m.happy, m.delighted, m.moved, p.wave);
    this.setEyes(joy, p.blink, m.surprised);
    this.pupils.visible = !(joy > 0.5 && m.surprised < 0.4) && p.blink < 0.6;

    this.arms.forEach((L, i) => {
      const s = i === 0 ? 1 : -1;
      v.set(s * 0.29, 0.12, 0.07);
      v.lerp(t2.set(s * 0.105, 0.235, 0.27), Math.max(sit * 0.7, 0.0));
      v.lerp(t2.set(s * 0.1, lerp(0.25, 0.36, up), lerp(0.3, 0.3, up)), p.eat);
      v.lerp(t2.set(s * 0.33, 0.62 + 0.05 * hop, 0.1), m.delighted);
      v.lerp(t2.set(s * 0.33, 0.42, 0.18), m.surprised);
      if (s < 0) v.lerp(t2.set(-0.1, 0.36, 0.27), m.puzzled);
      v.lerp(t2.set(s * 0.05, 0.24, 0.26), m.moved);
      if (s < 0) v.lerp(t2.set(-0.36 + 0.06 * Math.sin(p.t * 11), 0.6, 0.1), p.wave);
      reach(L, v, pole.set(s, -0.4, -0.6));
      if (i === 0 || i === 1) L.end.rotation.set(-0.5 * p.eat, 0, 0);
    });
    this.feet.forEach((f, i) => {
      const s = i === 0 ? 1 : -1;
      f.position.set(s * 0.1, lerp(0.045, 0.06, sit), lerp(0.06, 0.24, sit));
      f.rotation.x = -0.9 * sit + 0.25 * sit * Math.sin(p.t * 3 + i * 3.1);
    });
    const flick = 1 + 0.12 * Math.sin(p.t * 19) + 0.08 * Math.sin(p.t * 31);
    this.flame.scale.set(1, flick + 0.6 * m.delighted, 1);
    this.setHalo(this.lampHalo, (0.35 + 0.65 * p.night) * flick * (1 + 0.6 * m.delighted));

    this.bowl.visible = p.eat > 0.05;
    this.bowl.position.set(0, lerp(0.235, 0.35, up), lerp(0.33, 0.315, up));
    this.bowl.rotation.x = -0.6 * up;
    this.bowl.scale.setScalar(smooth(0.05, 0.5, p.eat));
    this.filling.position.y = lerp(0.02, 0.05, p.bowl);
    this.filling.scale.setScalar(lerp(0.5, 0.96, p.bowl));
  }
}
