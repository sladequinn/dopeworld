import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, lathe, sheet, tube, type ColorIn } from '../core/geo';
import { bump, lerp, noise3, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import { DYE } from '../core/textiles';
import type { GuestDef } from '../types';

const v = new THREE.Vector3();

interface Brother {
  g: THREE.Group;
  body: THREE.Group;
  eyes: (joy: number, blink: number, wide: number) => void;
  mouth: THREE.Mesh;
  smile: THREE.Mesh;
  hands: THREE.Mesh[];
  /** Height, and where the mouth is. */
  h: number;
  my: number;
  mz: number;
}

/** Grandmother knitted three scarves from one ball of wool. They have never lost one. */
function scarf(p: Part, r: number, y: number, tail: number): void {
  p.add(new THREE.TorusGeometry(r, 0.034, 9, 32), { strip: 'scarf', repeat: 2, grain: 'wool', rot: [Math.PI / 2, 0, 0], pos: [0, y, 0], scale: [1, 1, 1.25] });
  p.add(
    sheet(4, 9, (u, t) => [r * 0.7 + (u - 0.5) * 0.075 + 0.02 * Math.sin(t * 4), y - 0.01 - t * tail, r * 0.72 + 0.03 + 0.03 * Math.sin(t * 5)]),
    { strip: 'scarf', repeat: 0.12, grain: 'wool', swayFn: (q) => 0.03 * smooth(y, y - tail, q.y) },
  );
  for (let i = 0; i < 4; i++) p.add(tube([[r * 0.7 - 0.03 + i * 0.02, y - tail, r * 0.74 + 0.02], [r * 0.7 - 0.03 + i * 0.02, y - tail - 0.045, r * 0.74 + 0.025]], 0.006, { segs: 5 }), { color: DYE.marigold, grain: 'wool', sway: 0.03 });
}

/** Hail, frost and wind: three small bodies who share one chair, one bowl and one apology. */
export class Chicotillos extends GuestBase {
  private readonly bros: Brother[];
  private readonly leaves: THREE.Mesh[] = [];
  private readonly pellets: THREE.Mesh[] = [];
  private readonly funnel: THREE.Mesh;
  private readonly bowl = this.group(this.root);
  private readonly filling: THREE.Mesh;

  constructor(def: GuestDef) {
    super(def);
    this.speed = 1.05;
    this.turnRate = 5;
    this.gatherTime = 5;
    this.eatTime = 7.5;
    this.bros = [this.hail(), this.frost(), this.wind()];
    this.funnel = this.bros[2]!.body.getObjectByName('funnel') as THREE.Mesh;
    const r = rng(2);
    for (let i = 0; i < 7; i++) {
      const leaf = this.mesh(`leaf${i % 2}`, () => new Part().add(ball(0.034, 8), { color: i % 2 ? '#d98a2b' : '#8fae3f', scale: [0.55, 0.12, 1.2], rough: 0.7, glow: 0.1 }).build(), this.bros[2]!.g);
      leaf.userData.k = [r(), r(), r()];
      this.leaves.push(leaf);
    }
    for (let i = 0; i < 9; i++) this.pellets.push(this.mesh('pellet', () => new Part().add(ball(0.02, 9), { color: '#f4f8ff', grain: 'ice', rough: 0.2, glow: 0.3 }).build(), this.root));
    this.mesh('bowl', () => bowlGeo(0.09), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.09, '#c4702c', ['#f2d27a', '#8a4a9c', '#e6b95a']), this.bowl);
    this.mist({ count: 60, tint: '#c5d6f2', spread: 1.2, size: 0.36, home: (rr, i) => { const a = rr() * 6.28; return [(i % 3) * 0.55 - 0.55 + Math.sin(a) * 0.18, 0.05 + rr() * 0.6, Math.cos(a) * 0.2]; } });
    this.voice.position.y = 1.0;
  }

  private brother(key: string, h: number, my: number, mz: number, sep: number, er: number, ey: number, ez: number, eye: object, hand: ColorIn): Brother {
    const g = this.group(this.root);
    const body = this.group(g);
    const eyes = this.face(body, `${key}-eyes`, sep, er, [0, ey, ez], eye);
    const mouth = this.mesh(`${key}-gape`, () => new Part().add(ball(er * 1.35, 12), { color: '#3a1a2a', scale: [1, 1, 0.35] }).build(), body);
    const smile = this.mesh(`${key}-smile`, () => new Part().add(tube([[-er * 1.3, er * 0.4, -0.004], [0, -er * 0.3, 0.004], [er * 1.3, er * 0.4, -0.004]], er * 0.2, { segs: 6 }), { color: '#3a2a48' }).build(), body);
    mouth.position.set(0, my, mz);
    smile.position.set(0, my, mz);
    const hands = [1, -1].map(() => this.mesh(`${key}-hand`, () => new Part().add(ball(0.044, 10), { color: hand, grain: 'smooth', rough: 0.4, glow: 0.12, scale: [1, 0.85, 1.05] }).build(), g));
    return { g, body, eyes, mouth, smile, hands, h, my, mz };
  }

  private hail(): Brother {
    const b = this.brother('hail', 0.5, 0.2, 0.232, 0.078, 0.027, 0.275, 0.222, { tall: 1.15 }, '#eaf1fb');
    this.mesh('hail', () => {
      const s = new Sculpt().ell([0, 0.25, 0], [0.235, 0.225, 0.225], { color: '#eef4fc', grain: 'ice', rough: 0.35, glow: 0.14 });
      const r = rng(5);
      for (let i = 0; i < 24; i++) {
        const y = 1 - ((i + 0.5) / 24) * 2;
        const a = i * 2.4;
        const c = Math.sqrt(1 - y * y);
        const z = Math.cos(a) * c;
        if (z > 0.55 && Math.abs(y) < 0.6) continue;
        s.ell([Math.sin(a) * c * 0.215, 0.25 + y * 0.205, z * 0.205], 0.05 + r() * 0.022, { color: i % 3 ? '#dce8f8' : '#ffffff', grain: 'ice', rough: 0.3, glow: 0.16, k: 0.03 });
      }
      const p = new Part().add(s.build({ min: [-0.33, -0.06, -0.33], max: [0.33, 0.57, 0.33], cell: 0.019 }));
      for (const q of [-1, 1]) {
        p.add(ball(0.048, 10), { color: '#c9d8ee', grain: 'ice', rough: 0.35, glow: 0.12, pos: [q * 0.09, 0.025, 0.06], scale: [1, 0.55, 1.35] });
        p.add(ball(0.03, 10), { color: '#ffb3c4', pos: [q * 0.135, 0.22, 0.2], scale: [1, 0.65, 0.4], rot: [0, q * 0.6, 0] });
      }
      scarf(p, 0.205, 0.115, 0.13);
      return p.build();
    }, b.body);
    return b;
  }

  private frost(): Brother {
    const b = this.brother('frost', 0.72, 0.335, 0.142, 0.052, 0.02, 0.4, 0.14, { tall: 1.25, color: '#1d2a5a' }, '#a8d6f6');
    this.mesh('frost', () => {
      const s = new Sculpt()
        .cone([0, 0.12, 0], [0, 0.36, 0], 0.15, 0.142, { color: '#8cc4f0', grain: 'ice', rough: 0.2, glow: 0.3 })
        .cone([0, 0.4, -0.01], [0.0, 0.66, -0.06], 0.14, 0.022, { color: '#a9d9f8', grain: 'ice', rough: 0.18, glow: 0.34, k: 0.05 })
        .ell([0, 0.37, 0.085], [0.108, 0.092, 0.07], { color: '#e6f5ff', grain: 'ice', rough: 0.3, glow: 0.24, k: 0.02 });
      const p = new Part().add(
        s.build({
          min: [-0.22, -0.05, -0.22], max: [0.22, 0.72, 0.22], cell: 0.0165,
          // Faceted like a crystal rather than rounded like a drop.
          displace: (x, y, z) => { const a = Math.atan2(x, z); return z > 0.06 && y > 0.27 && y < 0.47 ? 0 : 0.016 * (Math.abs(((a / (Math.PI * 2)) * 7 + 10) % 1 - 0.5) * 2 - 0.5) + 0.006 * noise3(x * 20, y * 20, z * 20); },
        }),
      );
      // Frost ferns: crown and skirt of icicles.
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * 6.283 + 0.35;
        const front = Math.cos(a) > 0.6;
        const L = front ? 0.07 : 0.13 + 0.05 * (i % 2);
        const k = new THREE.ConeGeometry(0.024, L, 6);
        k.translate(0, L / 2, 0);
        p.add(k, { color: '#d4eeff', grain: 'ice', rough: 0.12, glow: 0.42, pos: [Math.sin(a) * 0.115, 0.475, Math.cos(a) * 0.1 - 0.01], rot: [Math.cos(a) * 0.75, 0, -Math.sin(a) * 0.75] });
        const d = new THREE.ConeGeometry(0.03, 0.12, 6);
        d.rotateX(Math.PI);
        p.add(d, { color: '#b9e2fb', grain: 'ice', rough: 0.12, glow: 0.38, pos: [Math.sin(a) * 0.125, 0.055, Math.cos(a) * 0.125], rot: [-Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12] });
      }
      scarf(p, 0.158, 0.245, 0.15);
      return p.build();
    }, b.body);
    return b;
  }

  private wind(): Brother {
    const b = this.brother('wind', 0.6, 0.315, 0.17, 0.062, 0.025, 0.385, 0.158, { tall: 1.35, color: '#173b3a' }, '#d3efe0');
    const swirl = (a: number, y: number) => 0.028 * Math.sin(a * 2 + y * 26);
    this.mesh('head', () => {
      const s = new Sculpt()
        .ell([0, 0.36, 0], [0.165, 0.145, 0.16], { color: '#bfe6d4', grain: 'smooth', rough: 0.7, glow: 0.2 })
        // A forelock that curls over, the way gusts are drawn on old maps.
        .cone([0, 0.47, -0.02], [0.05, 0.57, -0.02], 0.065, 0.045, { color: '#d9f4e6', rough: 0.7, glow: 0.22, k: 0.05 })
        .cone([0.05, 0.57, -0.02], [0.14, 0.58, 0.0], 0.045, 0.028, { color: '#d9f4e6', rough: 0.7, glow: 0.22, k: 0.03 })
        .cone([0.14, 0.58, 0.0], [0.165, 0.52, 0.01], 0.028, 0.014, { color: '#eefcf5', rough: 0.7, glow: 0.24, k: 0.02 });
      const p = new Part().add(s.build({ min: [-0.23, 0.17, -0.22], max: [0.24, 0.67, 0.22], cell: 0.0165, displace: (x, y, z) => 0.35 * swirl(Math.atan2(x, z), y) * (z > 0.08 ? 0.2 : 1) }));
      scarf(p, 0.142, 0.235, 0.2);
      return p.build();
    }, b.body);
    const f = this.mesh('funnel', () =>
      new Part()
        .add(lathe([[0.012, 0.0], [0.045, 0.05], [0.085, 0.13], [0.145, 0.24], [0.15, 0.27]], { segs: 34, rows: 30, warp: (a, t) => 0.28 * Math.sin(a * 2 + t * 13) }), { grain: 'smooth', rough: 0.7, glow: 0.22, tint: (q, _n, c) => { const k = 0.5 + 0.5 * Math.sin(Math.atan2(q.x, q.z) * 2 + (q.y / 0.27) * 13); c.set('#7fc4ae').lerp(new THREE.Color('#eafaf2'), k); } })
        .build(), b.body);
    f.name = 'funnel';
    return b;
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const sit = smooth(0, 1, p.sit);
    const joy = Math.max(m.happy, m.delighted, m.moved, p.wave);
    const T = p.t;
    // Seated, they make a totem: hail at the bottom, wind on top because he will not hold still.
    const order = [0, 1, 2];
    let stackY = p.seatH - 0.015;
    const turn = Math.floor((p.eatT / 2.05) % 3);
    const bite = (p.eatT / 2.05) % 1;
    const up = smooth(0.18, 0.42, bite) * (1 - smooth(0.68, 0.92, bite));

    for (const i of order) {
      const b = this.bros[i]!;
      const w = p.walk * (1 - sit);
      const nod = Math.sin(T * (1.4 + i * 0.5) + i * 2);
      // Each has his own way over the ground.
      let x = (i - 1) * 0.56;
      let z = i === 1 ? -0.05 : 0.06;
      let y = 0;
      let rx = 0;
      let rz = 0.05 * nod;
      let ry = 0.12 * Math.sin(T * 0.7 + i);
      let sq = 1;
      if (i === 0) {
        const k = (p.stride / 0.5 + 0.2) % 1;
        const h = 4 * k * (1 - k);
        y = 0.34 * h * w + 0.05 * Math.abs(Math.sin(T * 3.1)) * (1 - w) * (1 - sit) * (Math.sin(T * 0.6) > 0.3 ? 1 : 0);
        sq = 1 + (h > 0.12 ? 0.08 * h : -0.22 * (1 - h / 0.12)) * w;
        rx = 0.3 * w * Math.sin(k * 6.28);
      } else if (i === 1) {
        rx = 0.13 * w;
        z += 0.05 * Math.sin(p.stride * 1.5) * w;
      } else {
        const a = T * 4.4;
        x = lerp(x, 0.62 * Math.sin(a * 0.55), w * 0.75);
        z += 0.42 * Math.cos(a * 0.55) * w * 0.75 + 0.03 * Math.sin(T * 5.1);
        y = 0.08 + 0.05 * Math.sin(T * 3.7) + 0.12 * w;
        rz = 0.13 * Math.sin(T * 4.3) + 0.2 * w * Math.sin(a * 0.55);
        ry += 0.25 * Math.sin(T * 2.3);
      }
      const jump = m.delighted * Math.abs(Math.sin(p.reactT * 7.5 - i * 0.9));
      const sway = 0.035 * Math.sin(T * 1.5) + 0.07 * m.happy * Math.sin(p.reactT * 5);
      const k = i / 2;
      const sy = stackY + 0.08 * i * jump + bump(p.sit) * 0.25 * (i + 1);
      b.g.position.set(lerp(x, sway * k * 1.6 + 0.16 * m.puzzled * k, sit), lerp(y + 0.17 * jump, sy, sit), lerp(z, 0.02 - 0.12 * m.surprised * k, sit));
      b.g.rotation.set(rx + 0.12 * m.moved - 0.12 * m.surprised, ry * (1 - 0.6 * sit), lerp(rz, -sway * 0.8 + 0.04 * nod, sit) + (i === 1 ? 0.28 : -0.2) * m.puzzled);
      b.body.scale.set(1 / Math.sqrt(sq), sq * (1 + 0.012 * nod + 0.1 * m.surprised), 1 / Math.sqrt(sq));
      stackY += b.h * (i === 0 ? 0.88 : 0.8);

      const mine = p.eat > 0.05 && turn === i;
      const open = Math.max(mine ? p.eat * up : 0, m.surprised, m.delighted * 0.75);
      b.eyes(mine ? 0 : joy, i === 1 ? Math.max(p.blink, 0.28 * (1 - m.surprised)) : p.blink, Math.max(m.surprised, !mine && p.eat > 0.3 ? 0.25 : 0));
      b.mouth.visible = open > 0.06;
      b.smile.visible = !b.mouth.visible;
      b.mouth.scale.set(0.85 + 0.35 * open, 0.35 + 0.8 * open, 1);
      const R = i === 0 ? 0.255 : i === 1 ? 0.19 : 0.21;
      b.hands.forEach((h, j) => {
        const s = j === 0 ? 1 : -1;
        const base = i === 0 ? 0.17 : 0.23;
        v.set(s * R, base + 0.015 * Math.sin(T * 2 + j + i), 0.07);
        v.lerp(v2.set(s * R * 1.05, b.h * 0.86 + 0.04 * Math.sin(p.reactT * 14 + j), 0.05), Math.max(m.delighted, s < 0 || i === 2 ? p.wave : 0));
        if (s < 0 && p.wave > 0.1) v.x += 0.05 * Math.sin(T * 12 + i) * p.wave;
        v.lerp(v2.set(s * R * 0.62, b.my - 0.01, b.mz + 0.03), m.surprised);
        if (mine) v.lerp(v2.set(s * 0.085, b.my - 0.075 + 0.035 * up, b.mz + lerp(0.13, 0.085, up)), p.eat);
        v.lerp(v2.set(s * 0.035, b.my - 0.09, b.mz + 0.03), m.moved);
        h.position.copy(v);
      });
      if (mine) {
        v.set(0, b.my - 0.085 + 0.04 * up, b.mz + lerp(0.15, 0.1, up)).applyEuler(b.g.rotation).add(b.g.position);
        const near = smooth(0, 0.16, bite);
        if (this.bowl.visible) this.bowl.position.lerp(v, near < 1 ? near * 0.3 + 0.05 : 1);
        else this.bowl.position.copy(v);
        this.bowl.rotation.x = -0.6 * up;
      }
    }
    this.funnel.rotation.y = -T * (7 + 6 * p.walk + 8 * m.delighted);
    this.leaves.forEach((l, i) => {
      const [a, b, c] = l.userData.k as [number, number, number];
      const an = T * (2.4 + a * 1.8) + i * 0.9;
      const R = 0.2 + b * 0.16 + 0.12 * m.delighted;
      l.position.set(Math.sin(an) * R, 0.06 + 0.55 * c + 0.06 * Math.sin(T * 2 + i), Math.cos(an) * R);
      l.rotation.set(T * 3 + i, an, a * 3);
    });
    const hail = this.bros[0]!.g.position;
    this.pellets.forEach((q, i) => {
      const life = (T * 1.25 + i / 9) % 1;
      const a = i * 2.4 + Math.floor(T * 1.25 + i / 9) * 1.3;
      const on = Math.max(p.walk, m.delighted, 0.35);
      q.position.set(hail.x + Math.sin(a) * (0.16 + life * 0.3), hail.y + 0.05 + 1.5 * life * (0.62 - life) * on + 0.02, hail.z + Math.cos(a) * (0.16 + life * 0.26) - life * 0.3 * p.walk);
      q.scale.setScalar(Math.max(0.001, on * (1 - life)));
      q.visible = q.position.y > 0.01;
    });
    this.bowl.visible = p.eat > 0.05;
    this.bowl.scale.setScalar(smooth(0.05, 0.5, p.eat));
    this.filling.position.y = lerp(0.024, 0.056, p.bowl);
    this.filling.scale.setScalar(lerp(0.5, 0.96, p.bowl));
    this.voice.position.set(0, lerp(1.0, p.seatH + 1.75, sit), 0);
  }
}
const v2 = new THREE.Vector3();
