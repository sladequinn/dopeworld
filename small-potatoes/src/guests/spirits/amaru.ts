import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, sheet, tube } from '../core/geo';
import { LiveTube } from '../core/live';
import { lerp, noise3, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo, fringe } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import { DYE } from '../core/textiles';
import type { GuestDef } from '../types';

const RINGS = 84;
const swim = new THREE.Vector3();
const rest = new THREE.Vector3();
const extra = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const Qa = new THREE.Quaternion();

/** Body radius from tail (0) to neck (1). */
const girth = (t: number) => 0.03 + 0.125 * Math.pow(smooth(0, 0.42, t), 0.8) - 0.035 * smooth(0.72, 1, t);

function headGeo(): THREE.BufferGeometry {
  const o = { color: '#2a9d97', grain: 'wool' as const, rough: 0.8 };
  const pale = { color: '#f1e2c2', grain: 'wool' as const, rough: 0.85 };
  const s = new Sculpt()
    .ell([0, 0.03, 0.02], [0.13, 0.13, 0.17], o)
    .cone([0, 0.0, 0.1], [0, -0.035, 0.34], 0.098, 0.066, { ...o, k: 0.07 })
    .ell([0, -0.02, 0.37], [0.078, 0.058, 0.066], { color: '#c93a3a', grain: 'skin', rough: 0.5, k: 0.035 })
    .cone([0, -0.07, 0.1], [0, -0.088, 0.33], 0.07, 0.046, { ...pale, k: 0.03 })
    // Llama's split lip, nostrils, and a smile that goes a long way back.
    .ell([0, -0.055, 0.435], [0.008, 0.03, 0.03], { color: '#8d2430', op: 'cut', k: 0.01 })
    .ell([0.036, 0.004, 0.428], [0.015, 0.01, 0.02], { color: '#5a1720', op: 'cut', k: 0.008, mirror: true })
    .cone([0.03, -0.062, 0.4], [0.098, -0.03, 0.17], 0.009, 0.006, { color: '#5a1720', op: 'cut', k: 0.01, mirror: true })
    .ell([0.105, 0.052, 0.115], [0.04, 0.045, 0.055], { ...pale, op: 'paint', k: 0.012, mirror: true })
    .ell([0.108, 0.055, 0.12], [0.03, 0.036, 0.042], { ...o, color: '#12454a', op: 'cut', k: 0.02, mirror: true });
  const band = new THREE.Color(DYE.marigold);
  return s.build({
    min: [-0.2, -0.19, -0.2],
    max: [0.2, 0.22, 0.49],
    cell: 0.0125,
    displace: (x, y, z) => 0.006 * noise3(x * 22, y * 22, z * 22),
    tint: (p, _n, c) => {
      const t = p.z * 26 + Math.abs(p.x) * 22;
      if (c.g > c.r && p.y > 0.03 && p.z > 0.12 && t % 2.4 < 0.55) c.copy(band);
    },
  });
}

/** A river that has been woven. Swims through the air; at rest, winds itself into a warm coil. */
export class Amaru extends GuestBase {
  private readonly body: LiveTube;
  private readonly crest: THREE.BufferGeometry;
  private readonly crestSeed: { ring: number; side: number; len: number }[] = [];
  private readonly head = this.group(this.root);
  private readonly tail = this.group(this.root);
  private readonly bowl = this.group(this.root);
  private readonly filling: THREE.Mesh;
  private readonly setEyes: (joy: number, blink: number, wide: number) => void;
  private readonly ears: THREE.Mesh[];
  private readonly glow: THREE.Mesh;
  private wander = 0;

  constructor(def: GuestDef) {
    super(def);
    this.speed = 1.15;
    this.turnRate = 2.2;
    this.gatherTime = 6;
    this.dissolveTime = 5.5;
    this.eatTime = 8;
    this.reactTime = 3.6;
    this.body = new LiveTube(RINGS, 16, { strip: 'chumpi', grain: 'wool', rough: 0.85, glow: 0.1 }, true, 5);
    this.liveMesh(this.body.geometry, this.root);

    // Yarn crest: flat tufts that follow the spine.
    const p = new Part();
    const r = rng(3);
    const cols = [DYE.cochineal, DYE.marigold, DYE.magenta, DYE.cream, DYE.turquoise];
    for (let i = 0; i < 150; i++) {
      const ring = 4 + Math.floor((i / 150) * (RINGS - 6));
      this.crestSeed.push({ ring, side: (r() - 0.5) * 0.7, len: 0.1 + 0.07 * r() });
      p.add(sheet(1, 2, (u, t) => [u, t, 0]), { color: cols[Math.floor(i / 5) % 5], grain: 'wool', rough: 0.95, glow: 0.08 });
    }
    this.crest = p.build();
    this.liveMesh(this.crest, this.root);

    this.head.rotation.order = 'YXZ';
    this.mesh('head', () => {
      const q = new Part().add(headGeo());
      const rr = rng(4);
      // Taruka antlers: a single low fork, as on the Andean deer.
      for (const s of [-1, 1]) {
        const at = { color: '#e9d3a4', grain: 'wood' as const, rough: 0.55 };
        q.add(tube([[s * 0.055, 0.13, 0.03], [s * 0.1, 0.25, -0.01], [s * 0.12, 0.38, -0.06]], (t) => 0.021 * (1 - 0.6 * t), { segs: 9 }), at);
        q.add(tube([[s * 0.075, 0.185, 0.02], [s * 0.11, 0.25, 0.08], [s * 0.115, 0.32, 0.12]], (t) => 0.017 * (1 - 0.6 * t), { segs: 9 }), at);
        q.add(ball(0.017, 8), { color: DYE.cochineal, grain: 'wool', pos: [s * 0.121, 0.39, -0.063] });
        q.add(ball(0.014, 8), { color: DYE.marigold, grain: 'wool', pos: [s * 0.115, 0.327, 0.123] });
      }
      fringe(q, { count: 44, rand: rr, width: 0.011, sway: 0.006, at: (i) => { const a = (i / 44 - 0.5) * 1.6; return { p: [Math.sin(a) * 0.09, 0.145, 0.05 - Math.abs(a) * 0.05], dir: [Math.sin(a) * 0.5, 0.35, 0.65], len: 0.13, color: [DYE.cochineal, DYE.magenta, DYE.marigold][i % 3]! }; } });
      fringe(q, { count: 26, rand: rr, width: 0.01, sway: 0.008, at: (i) => ({ p: [(rr() - 0.5) * 0.07, -0.12, 0.16 + (i / 26) * 0.17], dir: [0, -0.8, -0.2], len: 0.13, color: i % 3 ? DYE.cream : DYE.marigold }) });
      return q.build();
    }, this.head);
    this.setEyes = this.face(this.head, 'eyes', 0.115, 0.036, [0, 0.06, 0.125], { color: '#8ffcf0', glow: 1.5, tall: 1.15, toe: 1.05, shine: 1, arc: '#8ffcf0', arcGlow: 1.5 });
    this.mesh('pupil', () => {
      const q = new Part();
      for (const s of [-1, 1]) q.add(ball(0.015, 10), { color: '#0d2f38', pos: [s * 0.127, 0.06, 0.142], scale: [0.6, 1.5, 0.8], rot: [0, s * 1.05, 0] });
      return q.build();
    }, this.head);
    this.glow = this.halo(this.head, '#4fd8cc', 0.42, [0, 0.05, 0.1]);
    this.ears = [1, -1].map((s) => {
      const e = this.mesh(`ear${s}`, () => {
        const q = new Part().add(
          new Sculpt().cone([0, 0, 0], [s * 0.05, 0.16, -0.02], 0.032, 0.012, { color: '#2a9d97', grain: 'wool' }).cone([s * 0.01, 0.03, 0.03], [s * 0.045, 0.13, 0.0], 0.016, 0.008, { color: '#e9a59a', grain: 'skin', op: 'cut', k: 0.012 }).build({ min: [-0.1, -0.05, -0.06], max: [0.1, 0.19, 0.06], cell: 0.01 }),
        );
        // Red wool in the ears, the way llamas are dressed for a fiesta.
        for (let i = 0; i < 3; i++) q.add(tube([[s * 0.05, 0.1, 0.01], [s * (0.08 + i * 0.012), 0.05, 0.02], [s * (0.09 + i * 0.016), -0.03, 0.02]], 0.007, { segs: 5 }), { color: [DYE.cochineal, DYE.magenta, DYE.marigold][i], grain: 'wool', sway: 0.006 });
        return q.build();
      }, this.head);
      e.position.set(s * 0.085, 0.115, -0.045);
      return e;
    });
    this.voice.removeFromParent();
    this.voice.position.set(0, 0.62, 0);
    this.head.add(this.voice);

    this.mesh('fin', () => {
      const q = new Part();
      for (const s of [-1, 1])
        q.add(
          sheet(10, 10, (u, t) => {
            const a = s * (0.12 + u * 1.15);
            const R = t * (0.36 - 0.12 * u + 0.03 * Math.cos(u * 26));
            return [Math.sin(a) * R, 0.018 * Math.sin(u * 20) * t, -Math.cos(a) * R];
          }),
          { grain: 'cloth', glow: 0.15, tint: (pt, _n, c) => { const d = Math.hypot(pt.x, pt.z); c.set(d > 0.27 ? DYE.marigold : d > 0.2 ? DYE.cochineal : d > 0.12 ? DYE.turquoise : DYE.teal); } },
        );
      return q.build();
    }, this.tail);

    this.mesh('bowl', () => bowlGeo(0.13), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.13, '#e79a3a'), this.bowl);
    this.mist({ count: 80, tint: '#a9dbe2', spread: 1.8, size: 0.5, home: (rr) => { const a = rr() * 6.28; const R = 0.4 + rr() * 0.6; return [Math.sin(a) * R, 0.06 + rr() * 1.2 * (1 - R * 0.6), Math.cos(a) * R]; } });
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const w = smooth(0, 1, p.walk);
    const tight = smooth(0, 1, p.sit);
    const { spine } = this.body;
    this.wander += p.dt * (0.8 + 1.4 * w + 3 * m.delighted);
    const T = this.wander;
    const slurp = (p.eatT / 2) % 1;
    const dip = p.eat * smooth(0.0, 0.2, slurp) * (1 - smooth(0.5, 0.75, slurp));

    for (let i = 0; i <= RINGS; i++) {
      const s = i / RINGS;
      const back = 1 - s;
      // Swimming: a long travelling wave that calms toward the head.
      const env = 0.12 + 0.36 * smooth(0, 0.5, back);
      const a = back * 9.5 + T * 2.6;
      swim.set(env * Math.sin(a) - p.turn * back * back * 1.1, 0.72 + 0.17 * Math.sin(back * 7 + T * 1.9 + 1) + 0.42 * smooth(0.78, 1, s), 0.55 - back * 4.7);

      // Resting: a stacked coil, then a neck that rises from the middle and looks out over the front.
      const c = Math.min(1, s / 0.72);
      const loose = 1 - tight;
      const ang = -2.1 + c * Math.PI * 2 * 1.92;
      const R = lerp(0.86 + 0.12 * loose, 0.4, Math.pow(c, 1.15)) + 0.02 * Math.sin(T * 0.9 + s * 9);
      const float = loose * (0.22 + 0.06 * Math.sin(T * 1.1 + s * 7));
      rest.set(Math.sin(ang) * R, 0.13 + 0.5 * Math.pow(c, 1.4) + float, Math.cos(ang) * R);
      const nk = smooth(0.66, 1, s);
      if (nk > 0) {
        const lift = 1.42 + 0.04 * Math.sin(p.t * 1.1) + 0.26 * m.surprised - 0.5 * m.moved + 0.12 * m.delighted;
        extra.set(
          0.06 * Math.sin(p.t * 0.6) + 0.34 * m.delighted * Math.sin(p.reactT * 5) + 0.12 * m.happy * Math.sin(p.reactT * 4) + 0.12 * m.puzzled,
          lerp(0.66, lift, nk) + float * 0.6 - dip * 0.5 * nk,
          lerp(-0.12, 0.2, nk) - 0.3 * Math.sin(nk * Math.PI) * (1 - 0.3 * dip) + dip * 0.42 * nk + 0.18 * m.moved * nk + 0.1 * m.delighted * Math.cos(p.reactT * 5),
        );
        rest.lerp(extra, smooth(0, 0.55, nk));
      }
      // The tail has opinions: it carries the bowl, waves, and asks questions.
      const tl = 1 - smooth(0, 0.2, s);
      if (tl > 0) {
        const tk = tl * Math.max(p.eat, m.puzzled, p.wave, m.delighted);
        if (tk > 0.001) {
          extra.set(-0.62, 0.55, 0.62);
          extra.lerp(swimTail.set(-0.2, 0.62, 0.86), p.eat);
          extra.lerp(swimTail.set(-0.7, 1.45 + 0.05 * Math.sin(p.t * 3), 0.35), m.puzzled);
          extra.lerp(swimTail.set(-0.75 + 0.16 * Math.sin(p.t * 9), 1.4, 0.4), Math.max(p.wave, m.delighted));
          rest.lerp(extra, smooth(0, 1, tk));
          rest.x -= 0.3 * Math.sin(tl * Math.PI) * tk * 0.6;
        }
      }
      spine[i]!.copy(rest).lerp(swim, w);
      if (m.delighted > 0) spine[i]!.y += 0.05 * m.delighted * Math.sin(p.reactT * 12 + s * 14);
    }

    // Every swallow travels the whole length of her.
    const gulp = 1 - ((p.eatT - 0.9) / 2) * 1.0;
    this.body.update((t) => {
      let r = girth(t) * (1 + 0.02 * Math.sin(p.t * 1.4 + t * 5));
      if (p.eat > 0.05)
        for (let k = 0; k < 4; k++) {
          const d = (t - (gulp + k)) / 0.035;
          if (Math.abs(d) < 3) r += 0.055 * Math.exp(-d * d) * p.eat;
        }
      return r;
    });
    this.updateCrest(p, m.surprised, m.delighted);

    const top = spine[RINGS]!;
    const T1 = this.body.dir[RINGS]!;
    // The head looks where she is going, or at whoever is talking.
    Z.set(0.12 * Math.sin(p.t * 0.4) + 0.2 * m.delighted * Math.sin(p.reactT * 5), -0.06 - 0.75 * dip - 0.5 * m.moved + 0.25 * m.delighted, 1).normalize().lerp(T1, 0.25 * w).normalize();
    X.set(0, 1, 0).cross(Z).normalize();
    Y.crossVectors(Z, X);
    m4.makeBasis(X, Y, Z);
    Qa.setFromRotationMatrix(m4);
    this.head.quaternion.copy(Qa);
    this.head.rotateZ(0.4 * m.puzzled + 0.1 * Math.sin(p.t * 0.7) + 0.12 * Math.sin(T * 2.6) * w);
    this.head.position.copy(top).addScaledVector(Z, 0.06).addScaledVector(Y, 0.02);
    this.head.scale.setScalar(1.18);
    this.setEyes(Math.max(m.happy, m.delighted, m.moved, dip * 0.8), p.blink, m.surprised);
    this.ears.forEach((e, i) => {
      const s = i === 0 ? 1 : -1;
      e.rotation.z = s * (-0.25 - 0.1 * Math.sin(p.t * 2.1 + i * 2) + 0.25 * m.surprised - 0.7 * m.moved - (i ? 0.4 : 0) * m.puzzled);
      e.rotation.x = -0.5 * w;
    });

    const t0 = spine[0]!;
    Z.copy(this.body.dir[1]!);
    X.crossVectors(this.body.up[1]!, Z).normalize();
    Y.crossVectors(Z, X);
    m4.makeBasis(X, Y, Z);
    this.tail.quaternion.setFromRotationMatrix(m4);
    this.tail.position.copy(t0);
    this.tail.rotateX(0.2 * Math.sin(T * 2.4));

    this.bowl.visible = p.eat > 0.05;
    this.bowl.position.set(t0.x + 0.16, t0.y + 0.02, t0.z - 0.02);
    this.bowl.scale.setScalar(smooth(0.05, 0.5, p.eat));
    this.filling.position.y = lerp(0.035, 0.082, p.bowl);
    this.filling.scale.setScalar(lerp(0.5, 0.96, p.bowl));
    this.uniforms.uPulse.value = 0.5 * Math.sin(p.t * 1.2) + 2.5 * m.delighted;
    this.setHalo(this.glow, p.night * 0.3 * (1 + 0.2 * Math.sin(p.t * 1.2)));
  }

  private updateCrest(p: Pose, stiff: number, joy: number): void {
    const pos = this.crest.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.crest.getAttribute('normal') as THREE.BufferAttribute;
    let k = 0;
    this.crestSeed.forEach((c, i) => {
      const at = this.body.spine[c.ring]!;
      const N = this.body.up[c.ring]!;
      const D = this.body.dir[c.ring]!;
      X.crossVectors(N, D);
      const s = c.ring / RINGS;
      const r = girth(s) * 0.93;
      const L = c.len * (0.65 + 0.5 * smooth(0, 0.4, s)) * (1 + 0.5 * stiff);
      const wag = 0.25 * Math.sin(p.t * (3 + 5 * joy) + i * 0.6);
      const back = lerp(0.8, 0.15, stiff);
      for (let j = 0; j <= 2; j++) {
        const t = j / 2;
        const wide = 0.028 * (1 - 0.75 * t);
        for (let e = 0; e <= 1; e++) {
          const q = (e - 0.5) * 2 * wide;
          const side = c.side * r * 0.8 + c.side * L * t * 0.8 + wag * L * t * 0.35;
          extra.copy(at).addScaledVector(N, r * Math.sqrt(1 - c.side * c.side * 0.6) + L * t * (1 - 0.35 * t)).addScaledVector(D, q - back * L * t * t).addScaledVector(X, side);
          pos.setXYZ(k, extra.x, extra.y, extra.z);
          nor.setXYZ(k, X.x * (c.side > 0 ? 0.7 : -0.7) + N.x * 0.7, X.y * (c.side > 0 ? 0.7 : -0.7) + N.y * 0.7, X.z * (c.side > 0 ? 0.7 : -0.7) + N.z * 0.7);
          k++;
        }
      }
    });
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }
}
const swimTail = new THREE.Vector3();
