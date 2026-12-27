import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, lathe, sheet, tube } from '../core/geo';
import { reach, type Limb } from '../core/ik';
import { LiveTube } from '../core/live';
import { damp, lerp, noise3, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo, fringe } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import { DYE } from '../core/textiles';
import type { GuestDef } from '../types';
import type { WorldCtx } from '../types';

const v = new THREE.Vector3();
const t2 = new THREE.Vector3();
const pole = new THREE.Vector3();
const TRAIL = 46;

/** The wound yarn: fat at the whorl, thin at the neck. */
const cop = (y: number) => 0.075 + 0.235 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (y - 0.24) / 0.98)) ** 0.62), 0.9);

/** A hundred-year-old drop spindle. Only the wool turns; the face stays put, and does not get dizzy. */
export class Phuska extends GuestBase {
  private readonly tilt = this.group(this.root);
  private readonly spin = this.group(this.tilt);
  private readonly front = this.group(this.tilt);
  private readonly fleece: THREE.Mesh;
  private readonly arms: Limb[];
  private readonly hands: THREE.Mesh[] = [];
  private readonly setEyes: (joy: number, blink: number, wide: number) => void;
  private readonly smile: THREE.Mesh;
  private readonly gape: THREE.Mesh;
  private readonly thread: LiveTube;
  private readonly path: THREE.Vector3[] = [];
  private readonly bowl: THREE.Group;
  private readonly filling: THREE.Mesh;
  private angle = 0;
  private rate = 2;

  constructor(def: GuestDef) {
    super(def);
    this.speed = 1.1;
    this.turnRate = 5;
    this.mesh('spindle', () => {
      const p = new Part()
        .add(lathe([[0.001, 0.0], [0.014, 0.03], [0.026, 0.16], [0.028, 0.9], [0.022, 1.42], [0.034, 1.46], [0.02, 1.5], [0.001, 1.52]], { segs: 14 }), { color: '#8a5a33', grain: 'wood', rough: 0.6 })
        .add(lathe([[0.03, 0.17], [0.24, 0.185], [0.292, 0.215], [0.285, 0.25], [0.2, 0.27], [0.03, 0.275]], { segs: 44, rows: 20, warp: (a, t) => (t > 0.3 && t < 0.7 ? 0.018 * Math.cos(a * 12) : 0) }), { color: '#6d3f22', grain: 'wood', rough: 0.55 });
      // Whorl carved and inlaid, eight points.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        p.add(ball(0.026, 10), { color: i % 2 ? '#f0dcb0' : DYE.turquoise, rough: 0.4, pos: [Math.sin(a) * 0.225, 0.268, Math.cos(a) * 0.225], scale: [1, 0.35, 1] });
        p.add(ball(0.02, 8), { color: i % 2 ? DYE.cochineal : '#f0dcb0', rough: 0.4, pos: [Math.sin(a) * 0.286, 0.232, Math.cos(a) * 0.286], scale: [0.6, 0.7, 0.6] });
      }
      // The cop: a helix of real thread ridges rather than a smooth cone.
      p.add(
        sheet(40, 110, (u, t) => {
          const a = -u * Math.PI * 2;
          const y = 0.27 + t * 0.86;
          const ridge = 0.0085 * Math.abs(Math.sin(t * 74 + a * 0.5 + 0.5 * Math.sin(a * 2 + t * 9)));
          const R = cop(y) + ridge + 0.008 * noise3(Math.sin(a) * 2, y * 5, Math.cos(a) * 2);
          return [Math.sin(a) * R, y, Math.cos(a) * R];
        }, true),
        {
          grain: 'wool',
          rough: 0.9,
          tint: (q, _n, c) => {
            const wob = 0.012 * Math.sin(Math.atan2(q.x, q.z) * 3);
            const y = q.y + wob;
            c.set(y < 0.36 ? DYE.wine : y < 0.41 ? DYE.marigold : y < 0.88 ? DYE.cochineal : y < 0.915 ? DYE.cream : y < 0.99 ? DYE.magenta : y < 1.02 ? DYE.cream : DYE.wine);
          },
        },
      );
      return p.build();
    }, this.spin);

    // Unspun fleece, piled up like a very good hairdo.
    this.fleece = this.mesh('fleece', () => {
      const s = new Sculpt();
      const r = rng(6);
      const o = { color: '#f4ead9', grain: 'wool' as const, rough: 1, k: 0.05 };
      s.ell([0, 1.2, -0.01], [0.17, 0.12, 0.16], o);
      s.ell([0.03, 1.33, -0.02], [0.115, 0.1, 0.11], o);
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4;
        const h = 1.12 + r() * 0.2;
        s.ell([Math.sin(a) * 0.15, h, Math.cos(a) * 0.14 - 0.01], [0.06 + r() * 0.03, 0.055, 0.06], { ...o, k: 0.03 });
      }
      return s.build({ min: [-0.3, 0.98, -0.3], max: [0.3, 1.5, 0.3], cell: 0.017, displace: (x, y, z) => 0.022 * noise3(x * 13, y * 13, z * 13) });
    }, this.tilt);

    const zAt = (y: number) => cop(y) + 0.012;
    this.setEyes = this.face(this.front, 'eyes', 0.088, 0.029, [0, 0.82, zAt(0.82) - 0.012], { tall: 1.2, toe: 0.3 });
    this.mesh('face', () => {
      const p = new Part();
      const wire = { color: '#e8b64a', grain: 'metal' as const, rough: 0.3, glow: 0.12 };
      for (const s of [-1, 1]) {
        p.add(new THREE.TorusGeometry(0.056, 0.0052, 7, 28), { ...wire, pos: [s * 0.088, 0.815, zAt(0.815) + 0.012], rot: [-0.16, s * 0.3, 0] });
        p.add(ball(0.038, 12), { color: '#ff8aa0', grain: 'wool', pos: [s * 0.152, 0.722, zAt(0.72) - 0.05], scale: [1, 0.8, 0.6] });
        p.add(tube([[s * 0.13, 0.905, zAt(0.9) - 0.028], [s * 0.09, 0.927, zAt(0.92) - 0.002], [s * 0.045, 0.915, zAt(0.91) + 0.004]], 0.009), { color: '#f4ead9', grain: 'wool' });
      }
      p.add(tube([[-0.034, 0.822, zAt(0.82) + 0.024], [0, 0.833, zAt(0.82) + 0.032], [0.034, 0.822, zAt(0.82) + 0.024]], 0.0045), wire);
      p.add(ball(0.03, 12), { color: '#e0567a', grain: 'wool', pos: [0, 0.762, zAt(0.76) + 0.012], scale: [1.1, 0.9, 0.9] });
      // A shawl, because the evenings are cold.
      const shawl = sheet(44, 10, (u, t) => {
        const a = -Math.PI * 2 * u + Math.PI;
        const fr = Math.max(0, Math.cos(a));
        const y = 0.665 - t * (0.2 + 0.05 * Math.sin(a * 2) ** 2) - 0.05 * fr;
        const R = cop(y) + 0.03 + 0.028 * t + 0.012 * t * Math.sin(a * 11);
        return [Math.sin(a) * R, y, Math.cos(a) * R];
      }, true);
      p.add(shawl, { strip: 'lliclla', repeat: 2, grain: 'cloth', swayFn: (q) => 0.006 * smooth(0.6, 0.45, q.y) });
      p.add(ball(0.03, 14), { color: '#dfe3ea', grain: 'metal', rough: 0.25, glow: 0.1, pos: [0, 0.575, zAt(0.575) + 0.036], scale: [1, 1, 0.35] });
      const r = rng(12);
      fringe(p, { count: 60, rand: r, width: 0.0075, sway: 0.006, at: (i) => { const a = (i / 60) * 6.283; const fr = Math.max(0, Math.cos(a)); const y = 0.468 - 0.05 * Math.sin(a * 2) ** 2 - 0.05 * fr; const R = cop(y) + 0.056; return { p: [Math.sin(a) * R, y, Math.cos(a) * R], dir: [Math.sin(a) * 0.4, -0.7, Math.cos(a) * 0.4], len: 0.065, color: [DYE.magenta, DYE.marigold, DYE.cream][i % 3]! }; } });
      return p.build();
    }, this.front);
    this.smile = this.mesh('smile', () => new Part().add(tube([[-0.044, 0.012, -0.014], [-0.022, -0.006, 0], [0, -0.012, 0.004], [0.022, -0.006, 0], [0.044, 0.012, -0.014]], 0.0062), { color: '#4a1020', grain: 'wool' }).build(), this.front);
    this.gape = this.mesh('gape', () => new Part().add(ball(0.03, 12), { color: '#4a1020', scale: [1, 1, 0.35] }).build(), this.front);
    for (const g of [this.smile, this.gape]) g.position.set(0, 0.7, zAt(0.7) + 0.008);

    this.arms = [1, -1].map((s) => {
      const upper = this.group(this.front, s * 0.255, 0.62, 0.06);
      const lower = this.group(upper, 0, -0.21, 0);
      const end = this.group(lower, 0, -0.2, 0);
      const cord = (l: number) => () => {
        const p = new Part();
        // Two-ply yarn.
        for (const o of [0, Math.PI]) p.add(tube(Array.from({ length: 12 }, (_, i) => [Math.cos(i * 1.1 + o) * 0.013, (-i / 11) * l, Math.sin(i * 1.1 + o) * 0.013] as [number, number, number]), 0.0165, { segs: 7, rows: 26 }), { color: o ? DYE.cochineal : '#d8455a', grain: 'wool' });
        return p.build();
      };
      this.mesh('upperarm', cord(0.215), upper);
      this.mesh('forearm', cord(0.205), lower);
      this.hands.push(
        this.mesh(`mitten${s}`, () => {
          const k = new Sculpt().ell([0, -0.045, 0.006], [0.046, 0.058, 0.03], { color: '#f4ead9', grain: 'wool' }).cone([-s * 0.03, -0.02, 0.012], [-s * 0.062, -0.052, 0.03], 0.019, 0.017, { color: '#f4ead9', grain: 'wool', k: 0.014 });
          return new Part().add(k.build({ min: [-0.1, -0.12, -0.05], max: [0.1, 0.03, 0.07], cell: 0.011 })).add(new THREE.TorusGeometry(0.032, 0.013, 8, 18), { color: DYE.marigold, grain: 'wool', rot: [Math.PI / 2, 0, 0], pos: [0, 0.0, 0.002] }).build();
        }, end),
      );
      return { upper, lower, end, l1: 0.21, l2: 0.2, bend: 1 as const };
    });

    this.thread = new LiveTube(TRAIL, 5, { color: '#e0304c', grain: 'wool', glow: 0.35 });
    this.liveMesh(this.thread.geometry, this.root);

    this.bowl = this.group(this.front);
    this.mesh('bowl', () => bowlGeo(0.085), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.085, '#d9c24a', ['#f2d23a', '#e85d8a', '#c9d65a']), this.bowl);
    this.mist({ count: 46, tint: '#e2c6d8', spread: 1.1, size: 0.36, home: (r) => { const a = r() * 6.28; const h = r() * 1.4; return [Math.sin(a) * 0.25, 0.05 + h, Math.cos(a) * 0.25]; } });
    this.voice.position.y = 1.78;
  }

  override update(dt: number, ctx: WorldCtx): void {
    // Lay red thread along the ground behind her, in world space.
    const r = this.root.position;
    const last = this.path[0];
    if (!last || last.distanceToSquared(r) > 0.0049) {
      const side = 0.05 * Math.sin(this.path.length * 0.9 + r.x * 7 + r.z * 5);
      this.path.unshift(new THREE.Vector3(r.x + side, ctx.groundAt(r.x, r.z) + 0.012, r.z + side));
      if (this.path.length > TRAIL) this.path.pop();
    }
    super.update(dt, ctx);
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const sit = smooth(0, 1, p.sit);
    const w = p.walk * (1 - sit);
    this.rate = damp(this.rate, 2.2 + 13 * w + 16 * m.delighted + 9 * (1 - p.gather) + 5 * m.happy - 1.9 * m.puzzled - 2 * m.moved, 2.5, p.dt);
    this.angle += this.rate * p.dt;
    this.spin.rotation.y = this.angle;

    // A top's precession: the tip stays down, the head draws circles, faster and wider under way.
    const pr = p.t * (1.7 + 4 * w);
    const lean = 0.045 + 0.075 * w + 0.05 * m.delighted;
    this.tilt.rotation.set(
      lean * Math.cos(pr) + 0.12 * w + 0.1 * p.eat - 0.16 * m.surprised + 0.2 * m.moved,
      0.12 * Math.sin(pr * 0.5),
      lean * Math.sin(pr) + 0.24 * m.puzzled + 0.12 * m.happy * Math.sin(p.reactT * 5),
    );
    const hop = Math.abs(Math.sin(p.stride * 5)) * 0.05 * w + 0.16 * m.delighted * Math.abs(Math.sin(p.reactT * 6));
    this.tilt.position.y = lerp(0.0, p.seatH - 0.14, sit) + hop + 0.02;
    this.front.rotation.y = 0.22 * Math.sin(p.t * 0.5) * (1 - p.eat);

    const puff = 1 + 0.02 * Math.sin(p.t * 1.6) + 0.1 * m.surprised + 0.06 * m.delighted;
    this.fleece.scale.set(puff, 1 + 0.12 * m.surprised, puff);
    this.fleece.rotation.y = this.angle * 0.12;
    this.fleece.position.y = -0.12 * 1 * (puff - 1);

    const bite = (p.eatT / 1.7) % 1;
    const up = smooth(0.15, 0.4, bite) * (1 - smooth(0.6, 0.88, bite));
    this.setEyes(Math.max(m.happy, m.delighted, m.moved, p.wave), p.blink, m.surprised);
    const mouth = Math.max(p.eat * up, m.surprised, m.delighted * 0.7);
    this.gape.visible = mouth > 0.08;
    this.smile.visible = !this.gape.visible;
    this.gape.scale.set(0.8 + 0.4 * mouth, 0.35 + 0.8 * mouth, 1);

    this.arms.forEach((L, i) => {
      const s = i === 0 ? 1 : -1;
      const fid = 0.03 * Math.sin(p.t * 2.2 + i * 3);
      v.set(s * 0.14 - 0.02, 0.44 + fid * (i ? 1 : -1), 0.42);
      v.lerp(t2.set(s * 0.46, 0.55 + 0.05 * Math.sin(pr + i * 3), 0.05), w);
      v.lerp(t2.set(s * 0.085, lerp(0.5, 0.63, up), lerp(0.47, 0.41, up)), p.eat);
      v.lerp(t2.set(s * 0.42, 1.0 + 0.05 * Math.sin(p.reactT * 13 + i), 0.12), m.delighted);
      v.lerp(t2.set(s * 0.17, 0.7, 0.34), m.surprised);
      if (s < 0) v.lerp(t2.set(-0.12, 0.65, 0.34), m.puzzled);
      v.lerp(t2.set(s * 0.05, 0.56, 0.38), m.moved);
      if (s < 0) v.lerp(t2.set(-0.42 + 0.09 * Math.sin(p.t * 10), 0.98, 0.14), p.wave);
      reach(L, v, pole.set(s, -0.5, -0.3));
    });
    this.bowl.visible = p.eat > 0.05;
    this.bowl.position.set(0, lerp(0.45, 0.6, up), lerp(0.5, 0.42, up));
    this.bowl.rotation.x = -0.6 * up;
    this.bowl.scale.setScalar(smooth(0.05, 0.5, p.eat));
    this.filling.position.y = lerp(0.022, 0.053, p.bowl);
    this.filling.scale.setScalar(lerp(0.5, 0.96, p.bowl));

    // Red thread: from the tip of the spindle down to the ground, then back along the way she came.
    this.root.updateMatrixWorld();
    const sp = this.thread.spine;
    for (let i = 0; i <= TRAIL; i++) {
      const j = TRAIL - i;
      if (i === TRAIL) sp[i]!.set(0, this.tilt.position.y + 0.02, 0);
      else {
        const q = this.path[Math.min(j, this.path.length - 1)];
        if (q) {
          sp[i]!.copy(q);
          this.root.worldToLocal(sp[i]!);
          if (sit > 0 && j < 4) sp[i]!.y += (p.seatH - 0.14) * sit * Math.pow(1 - j / 4, 2);
          // Before she has walked anywhere, leave a loose curl.
          if (j >= this.path.length) {
            const k = j - this.path.length + 1;
            sp[i]!.x += Math.sin(k * 0.55) * 0.02 * k;
            sp[i]!.z += -0.035 * k + 0.02 * Math.cos(k * 0.55) * 2;
          }
        }
      }
    }
    this.thread.update((t) => 0.0085 * smooth(0, 0.3, t) + 0.001);
  }
}
