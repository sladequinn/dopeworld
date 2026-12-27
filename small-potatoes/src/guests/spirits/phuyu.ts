import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, tube } from '../core/geo';
import { reach, type Limb } from '../core/ik';
import { LiveTube } from '../core/live';
import { lerp, noise3, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo, fringe } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import type { GuestDef } from '../types';

const v = new THREE.Vector3();
const t2 = new THREE.Vector3();
const pole = new THREE.Vector3();
const L = 1.24;
const RINGS = 34;

/** The fog itself: a low cloud on legs like cold rain, with two moons for eyes. Drinks steam. */
export class Phuyu extends GuestBase {
  private readonly cloud = this.group(this.root);
  private readonly legs: { limb: Limb; side: number; fore: number; phase: number }[] = [];
  private readonly trunk: LiveTube;
  private readonly setEyes: (joy: number, blink: number, wide: number) => void;
  private readonly halos: THREE.Mesh[];
  private readonly belly: THREE.Mesh;
  private readonly lights: THREE.Mesh[] = [];
  private readonly bowl = this.group(this.root);
  private readonly tip: THREE.Mesh;
  private readonly filling: THREE.Mesh;

  constructor(def: GuestDef) {
    super(def);
    this.speed = 0.85;
    this.turnRate = 1.5;
    this.gatherTime = 7;
    this.dissolveTime = 6.5;
    this.eatTime = 8;
    this.reactTime = 3.8;
    this.mesh('cloud', () => {
      const s = new Sculpt();
      const r = rng(21);
      const o = { color: '#aeb6dc', grain: 'cloud' as const, rough: 1, glow: 0.16, k: 0.16 };
      s.ell([0, 0.05, 0.04], [0.5, 0.42, 0.44], o);
      s.ell([0, -0.02, -0.5], [0.42, 0.33, 0.42], o);
      s.ell([0, -0.1, -0.95], [0.25, 0.2, 0.32], o);
      s.ell([0, 0.36, -0.08], [0.3, 0.22, 0.28], o);
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4;
        const z = 0.25 - (i / 16) * 1.2;
        const R = 0.42 - 0.18 * Math.max(0, -z - 0.2);
        s.ell([Math.sin(a) * R, 0.08 + Math.cos(a) * R * 0.72, z], [0.16 + r() * 0.1, 0.14 + r() * 0.06, 0.17], { ...o, k: 0.09 });
      }
      // A soft muzzle for the trunk to come from.
      s.ell([0, -0.12, 0.42], [0.2, 0.17, 0.17], { ...o, color: '#c3c9ea', k: 0.12 });
      const low = new THREE.Color('#8a90cc');
      const high = new THREE.Color('#f3f6ff');
      const p = new Part().add(
        s.build({
          min: [-0.85, -0.62, -1.4],
          max: [0.85, 0.78, 0.78],
          cell: 0.045,
          displace: (x, y, z) => 0.05 * noise3(x * 5, y * 5, z * 5),
          tint: (_q, n, c, sf) => {
            const h = 0.5 + 0.5 * n.y;
            c.copy(low).lerp(high, h * 0.85 + 0.1);
            sf[2] = 0.13 + 0.12 * (1 - h);
          },
        }),
      );
      // Rain that has not made up its mind, hanging from the belly, with a light in every drop.
      const threads = new Part();
      fringe(threads, {
        count: 62,
        rand: r,
        width: 0.0085,
        sway: 0.03,
        at: () => {
          const a = r() * 6.283;
          const R = Math.sqrt(r());
          const z = -0.35 + Math.cos(a) * R * 0.75;
          return { p: [Math.sin(a) * R * 0.4, -0.25 + 0.08 * R, z], dir: [0, -1, 0], len: 0.3 + r() * 0.62, color: '#9ea9dc' };
        },
      });
      p.add(threads.build());
      return p.build();
    }, this.cloud);
    const r = rng(33);
    for (let i = 0; i < 15; i++) {
      const g = this.mesh('drop', () => new Part().add(ball(0.0165, 8), { color: '#ffe9b0', glow: 2.6, scale: [1, 1.5, 1] }).build(), this.cloud);
      const a = r() * 6.283;
      const R = Math.sqrt(r());
      g.position.set(Math.sin(a) * R * 0.42, -0.62 - r() * 0.45, -0.35 + Math.cos(a) * R * 0.72);
      g.userData.y = g.position.y;
      this.lights.push(g);
    }
    this.setEyes = this.face(this.cloud, 'eyes', 0.2, 0.085, [0, 0.13, 0.455], { color: '#fff0c4', glow: 0.85, tall: 1.1, toe: 0.42, shine: 0.01, arc: '#fff6d6', arcGlow: 1.6 });
    this.mesh('pupils', () => {
      const p = new Part();
      for (const s of [-1, 1]) {
        p.add(ball(0.032, 12), { color: '#2b2b5e', pos: [s * 0.196, 0.118, 0.497], scale: [1, 1.25, 0.5], rot: [0, s * 0.42, 0] });
        p.add(ball(0.055, 12), { color: '#f0a7c4', glow: 0.35, pos: [s * 0.325, -0.02, 0.36], scale: [1, 0.6, 0.4], rot: [0, s * 0.8, 0] });
      }
      return p.build();
    }, this.cloud);
    this.halos = [1, -1].map((s) => this.halo(this.cloud, '#ffeebb', 0.32, [s * 0.2, 0.13, 0.52]));
    this.belly = this.halo(this.cloud, '#8f9cff', 1.15, [0, 0, -0.2]);

    this.trunk = new LiveTube(RINGS, 10, { grain: 'cloud', color: '#b9c0e8', rough: 1, glow: 0.2 });
    this.liveMesh(this.trunk.geometry, this.root);
    this.tip = this.mesh('tip', () => new Part().add(new THREE.TorusGeometry(0.036, 0.014, 8, 18), { color: '#dfe5fb', glow: 0.5 }).build(), this.root);

    for (const fore of [1, -1])
      for (const side of [1, -1]) {
        const upper = this.group(this.root);
        const lower = this.group(upper, 0, -L, 0);
        const end = this.group(lower, 0, -L, 0);
        this.mesh('thigh', () => new Part().add(tube([[0, 0.1, 0], [0.012, -L * 0.35, 0.01], [-0.012, -L * 0.7, 0], [0, -L, 0]], (t) => 0.062 - 0.036 * t, { segs: 10, rows: 24 }), { color: '#8f98cf', grain: 'cloud', rough: 1, glow: 0.12 }).add(ball(0.045, 12), { color: '#c9d0f2', glow: 0.35, pos: [0, -L, 0] }).build(), upper);
        this.mesh('shank', () => new Part().add(tube([[0, 0, 0], [0.01, -L * 0.4, 0], [-0.008, -L * 0.75, 0], [0, -L, 0]], (t) => 0.026 - 0.008 * t, { segs: 9, rows: 24 }), { color: '#7f8ac6', rough: 0.6, glow: 0.22, tint: (q, _n, c) => void c.lerp(new THREE.Color('#dfe6ff'), smooth(-0.5, -L, q.y)) }).build(), lower);
        this.mesh('foot', () => {
          const p = new Part().add(ball(0.03, 10), { color: '#dfe6ff', glow: 0.35, scale: [1, 0.7, 1] });
          // Three long toes; where they touch, dew.
          for (const a of [-0.55, 0, 0.55]) p.add(tube([[0, 0, 0], [Math.sin(a) * 0.09, 0.012, Math.cos(a) * 0.09], [Math.sin(a) * 0.17, -0.018, Math.cos(a) * 0.17]], (t) => 0.013 * (1 - 0.6 * t), { segs: 6 }), { color: '#cfd8ff', glow: 0.3 });
          return p.build();
        }, end);
        this.legs.push({ limb: { upper, lower, end, l1: L, l2: L, bend: fore > 0 ? -1 : 1 }, side, fore, phase: (fore > 0 ? 0 : 0.27) + (side > 0 ? 0 : 0.5) });
      }

    this.mesh('bowl', () => bowlGeo(0.11), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.11, '#9fc27a', ['#7fae4a']), this.bowl);
    this.mist({
      count: 110,
      tint: '#bcc6f0',
      spread: 2.2,
      size: 0.72,
      band: 2.55,
      home: (rr, i) => {
        const a = rr() * 6.28;
        if (i % 3 === 0) return [Math.sin(a) * 0.62, 2.42 + rr() * 0.3, Math.cos(a) * 0.7 - 0.35];
        return [Math.sin(a) * 0.7, 0.05 + rr() * 2.8, Math.cos(a) * 0.7 - 0.2];
      },
    });
    this.voice.removeFromParent();
    this.voice.position.set(0, 0.95, 0.1);
    this.cloud.add(this.voice);
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const sit = smooth(0, 1, p.sit);
    const w = p.walk;
    const ph = p.stride / 1.15;
    const g = Math.sin(ph * Math.PI * 2);
    const drift = Math.sin(p.t * 0.8);
    const low = Math.max(sit, m.moved * 0.35);
    const y = lerp(2.5, 1.42, low) + 0.05 * drift + 0.04 * Math.cos(ph * Math.PI * 4) * w + 0.16 * m.surprised + 0.12 * m.delighted * Math.sin(p.reactT * 5);
    const slurp = (p.eatT / 2.3) % 1;
    const sip = p.eat * smooth(0.08, 0.25, slurp) * (1 - smooth(0.8, 0.95, slurp));
    this.cloud.position.set(0.07 * g * w + 0.04 * Math.sin(p.t * 0.5), y, 0.05 * Math.sin(p.t * 0.6) - 0.1 * m.surprised);
    this.cloud.rotation.set(
      0.05 * drift * 0.4 + 0.24 * low + 0.1 * p.eat + 0.2 * m.moved - 0.1 * m.surprised,
      0.14 * Math.sin(p.t * 0.33) * (1 - p.eat),
      0.05 * g * w + 0.3 * m.puzzled + 0.09 * m.happy * Math.sin(p.reactT * 3.4) + 0.12 * m.delighted * Math.sin(p.reactT * 5),
    );
    const b = 1 + 0.025 * Math.sin(p.t * 1.1) + 0.07 * p.eat * (1 - p.bowl) + 0.05 * m.delighted;
    this.cloud.scale.set(b, 1 + 0.02 * Math.sin(p.t * 1.1 + 1), b);
    this.cloud.updateMatrix();
    this.setEyes(Math.max(m.happy, m.delighted, m.moved, p.wave, sip * 0.9), p.blink, m.surprised);

    for (const q of this.legs) {
      const f = (ph + q.phase) * Math.PI * 2;
      v.set(q.side * 0.3, -0.14, q.fore > 0 ? 0.08 : -0.6).applyMatrix4(this.cloud.matrix);
      q.limb.upper.position.copy(v);
      // Slow heron steps: high knee, long pause, no sound.
      const lift = Math.pow(Math.max(0, Math.cos(f)), 1.4);
      t2.set(q.side * lerp(0.36, 0.62, low), 0.025 + lift * 0.42 * w, (q.fore > 0 ? 0.2 : -0.62) + Math.sin(f) * 0.36 * w);
      if (q.fore > 0 && q.side < 0) t2.lerp(v.set(-0.95 + 0.12 * Math.sin(p.t * 6), y + 0.35, 0.55), p.wave);
      if (m.delighted > 0.01) t2.y += m.delighted * 0.22 * Math.max(0, Math.sin(p.reactT * 7 + (q.side > 0 ? 0 : 3.14) + q.fore));
      reach(q.limb, t2, pole.set(q.side * lerp(0.35, 1.3, low), 0.4, q.fore));
    }

    // Trunk: curls idly, or lowers to a bowl and drinks what rises off it.
    const root = v.set(0, -0.17, 0.52).applyMatrix4(this.cloud.matrix).clone();
    const dropY = lerp(1.35, 0.95, low);
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS;
      const curl = Math.max(0, t - 0.55) / 0.45;
      const a = curl * (3.6 + 0.5 * Math.sin(p.t * 0.9)) * (1 - 0.8 * m.surprised);
      const s = this.trunk.spine[i]!;
      s.set(
        root.x + 0.05 * Math.sin(p.t * 1.3 + t * 5) * t + 0.4 * m.delighted * Math.sin(p.reactT * 6 + t * 3) * t + 0.22 * m.puzzled * t,
        root.y - dropY * Math.min(t, 0.55) * 0.95 - 0.16 * Math.sin(a) * (curl > 0 ? 1 : 0) + m.delighted * 1.1 * t * t + m.surprised * 0.5 * t * t,
        root.z + 0.12 * Math.sin(t * 3) + (curl > 0 ? 0.16 * (1 - Math.cos(a)) : 0) + 0.25 * m.surprised * t,
      );
      if (p.eat > 0.001) {
        const e = t * t * (3 - 2 * t);
        t2.set(lerp(root.x, 0, e) + 0.03 * Math.sin(p.t * 2 + t * 6) * (1 - t), lerp(root.y, 0.98 - 0.1 * sip, Math.pow(t, 1.1)), root.z + 0.24 * Math.sin(t * Math.PI) + lerp(0, 0.82 - root.z, e));
        s.lerp(t2, smooth(0, 1, p.eat));
      }
    }
    const pull = p.t * 1.6;
    this.trunk.update((t) => {
      const lump = sip > 0.02 ? 0.03 * sip * Math.pow(Math.max(0, Math.sin((t * 2.2 + pull) * Math.PI * 2)), 6) : 0;
      return lerp(0.105, 0.035, Math.pow(t, 0.7)) + lump;
    });
    const end = this.trunk.spine[RINGS]!;
    this.tip.position.copy(end);
    t2.copy(end).add(this.trunk.dir[RINGS]!);
    this.tip.quaternion.setFromUnitVectors(FZ, this.trunk.dir[RINGS]!);

    this.lights.forEach((d, i) => {
      d.position.y = (d.userData.y as number) + 0.05 * Math.sin(p.t * 1.2 + i * 1.3);
      const k = 0.55 + 0.45 * Math.sin(p.t * (1.1 + i * 0.07) + i * 2.1) + 0.8 * m.delighted;
      d.scale.setScalar(Math.max(0.15, k) * (0.6 + 0.4 * p.night));
    });
    const shut = Math.max(m.happy, m.delighted, m.moved) > 0.5;
    for (const h of this.halos) this.setHalo(h, (0.05 + 0.24 * p.night) * (shut ? 0.5 : 1 - 0.7 * p.blink));
    this.setHalo(this.belly, p.night * (0.26 + 0.05 * Math.sin(p.t * 0.9) + 0.2 * sip + 0.25 * m.delighted));

    this.bowl.visible = p.eat > 0.05;
    this.bowl.position.set(0, 0.72 + 0.015 * Math.sin(p.t * 1.7), 0.84);
    this.bowl.scale.setScalar(smooth(0.05, 0.5, p.eat));
    this.filling.position.y = 0.068;
    this.filling.scale.setScalar(0.96);
  }
}
const FZ = new THREE.Vector3(0, 0, 1);
