import * as THREE from 'three';
import { type Pose } from '../core/base';
import { Part, ball, lathe, sheet, tube, type ColorIn, type V3 } from '../core/geo';
import { lerp, noise3, rng, smooth } from '../core/noise';
import { fringe } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import { DYE } from '../core/textiles';
import type { GuestDef } from '../types';
import { Human, type Targets } from './human';

const v = new THREE.Vector3();

function sandal(skin: ColorIn): () => THREE.BufferGeometry {
  return () =>
    new Part()
      .add(
        new Sculpt()
          .ell([0, -0.02, 0.035], [0.042, 0.03, 0.082], { color: skin, grain: 'skin', rough: 0.75, k: 0.03 })
          .ell([0, 0.0, -0.012], [0.036, 0.042, 0.04], { color: skin, grain: 'skin', rough: 0.75, k: 0.03 })
          .build({ min: [-0.07, -0.07, -0.08], max: [0.07, 0.06, 0.14], cell: 0.011 }),
      )
      .add(new THREE.CapsuleGeometry(0.048, 0.1, 4, 14), { color: '#2a211f', pos: [0, -0.05, 0.034], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.26], rough: 0.95 })
      .add(new THREE.TorusGeometry(0.041, 0.008, 6, 16), { color: '#3a2a22', pos: [0, -0.02, 0.06], rot: [0.3, 0, 0], scale: [1, 0.85, 1.6] })
      .add(new THREE.TorusGeometry(0.039, 0.008, 6, 16), { color: '#3a2a22', pos: [0, 0.0, -0.01], rot: [1.2, 0, 0] })
      .build();
}

function boot(leather: ColorIn, sole: ColorIn, big = 1, stripe?: ColorIn): () => THREE.BufferGeometry {
  return () => {
    const o = { color: leather, grain: 'skin' as const, rough: 0.7, k: 0.03 };
    const p = new Part()
      .add(
        new Sculpt()
          .ell([0, -0.012, 0.075], [0.05 * big, 0.042, 0.066], o)
          .ell([0, -0.012, 0.0], [0.045 * big, 0.044, 0.056], o)
          .cone([0, 0.0, -0.008], [0, 0.085, -0.01], 0.05 * big, 0.054 * big, o)
          .build({ min: [-0.09, -0.07, -0.1], max: [0.09, 0.16, 0.17], cell: 0.0115 }),
      )
      .add(new THREE.CapsuleGeometry(0.054 * big, 0.105, 4, 16), { color: sole, pos: [0, -0.043, 0.034], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.36], rough: 0.8 });
    for (let i = 0; i < 4; i++)
      p.add(new THREE.CapsuleGeometry(0.006, 0.045, 3, 6), { color: stripe ?? '#f2e2b8', pos: [0, 0.03 - i * 0.013 + 0.008, 0.045 + i * 0.016], rot: [0, 0, Math.PI / 2] });
    if (stripe)
      for (const s of [-1, 1]) p.add(new THREE.CapsuleGeometry(0.009, 0.05, 3, 6), { color: stripe, pos: [s * 0.045 * big, -0.012, 0.02], rot: [0.9, 0, 0] });
    return p.build();
  };
}

/** Cloth draped over the shoulders: an ellipse at the neck widening to the hem, higher over the arms. */
function drape(neckY: number, len: number, halfW: number, halfD: number, arch: number, bulge = 2.4): THREE.BufferGeometry {
  return sheet(
    56,
    12,
    (u, t) => {
      const a = -u * Math.PI * 2;
      const s = Math.sin(a);
      const c = Math.cos(a);
      const over = Math.pow(1 - Math.pow(1 - t, bulge), 0.72);
      const x = lerp(0.075, halfW, over) * Math.sign(s) * Math.pow(Math.abs(s), 0.8);
      const z = lerp(0.075, halfD, Math.min(1, over * 1.06)) * Math.sign(c) * Math.pow(Math.abs(c), 0.8);
      const drop = len * Math.pow(t, 1.35) * (1 - arch * s * s);
      const fold = t * t * 0.018 * Math.sin(a * 9 + 1);
      return [x * (1 + fold * 2), neckY - drop - 0.05 * s * s * smooth(0, 0.5, t), z + fold * Math.sign(c)];
    },
    true,
  );
}

function braid(p: Part, pts: V3[], r: number, color: ColorIn): void {
  const c = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
  const n = 13;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const q = c.getPointAt(t);
    const s = r * (1 - 0.45 * t);
    p.add(ball(s, 9), { color, grain: 'wool', rough: 0.55, pos: [q.x + (i % 2 ? 1 : -1) * s * 0.28, q.y, q.z], scale: [0.95, 1.15, 0.85], rot: [0, 0, i % 2 ? 0.6 : -0.6] });
  }
}

// ---------------------------------------------------------------- weaver

export class Weaver extends Human {
  private readonly spindle: THREE.Group;
  private readonly thread: THREE.Mesh;
  private readonly fleece: THREE.Mesh;

  constructor(def: GuestDef) {
    const skin = '#b06e48';
    super(def, {
      scale: 0.93,
      head: {
        skin,
        blush: '#c4573f',
        nose: [0.027, 0.024, 0.03],
        width: 1.03,
        cheeks: 1.16,
        temples: '#3a3338',
        age: 1.1,
        hair: (s) =>
          s
            .ell([0, 0.05, -0.05], [0.168, 0.168, 0.15], { color: '#3a3338', grain: 'wood', rough: 0.62, k: 0.02 })
            .ell([0.075, 0.115, 0.075], [0.075, 0.05, 0.06], { color: '#3f373d', grain: 'wood', rough: 0.62, k: 0.02, mirror: true }),
      },
      brow: '#3a3338',
      sleeve: { color: DYE.cochineal, grain: 'cloth' },
      cuff: { color: DYE.marigold, grain: 'cloth' },
      sleeveR: [0.075, 0.066, 0.056],
      leg: { color: skin, grain: 'skin' },
      foot: sandal(skin),
      sauce: '#d9b13a',
      gait: 0.8,
      torso: () => {
        const p = new Part();
        p.add(lathe([[0.15, -0.06], [0.17, 0.02], [0.165, 0.16], [0.18, 0.32], [0.15, 0.44], [0.07, 0.5]], { sx: 1.08, sz: 0.88 }), { color: DYE.cochineal, grain: 'cloth' });
        // Rows of white buttons down the jacket.
        for (const s of [-1, 1]) for (let i = 0; i < 6; i++) p.add(ball(0.011, 8), { color: '#fbf5e6', pos: [s * 0.05, 0.08 + i * 0.055, 0.152 + 0.004 * (i > 2 ? 1 : 0)], scale: [1, 1, 0.5], rough: 0.3 });
        p.add(drape(0.525, 0.31, 0.262, 0.2, 0.05), { strip: 'lliclla', repeat: 2, grain: 'cloth', swayFn: (q) => 0.004 * smooth(0.45, 0.22, q.y) });
        // The silver tupu pin that holds the shawl.
        p.add(ball(0.026, 14), { color: '#dfe3ea', grain: 'metal', rough: 0.25, pos: [0, 0.392, 0.2], scale: [1, 1, 0.3] });
        p.add(new THREE.CylinderGeometry(0.004, 0.002, 0.12, 6), { color: '#dfe3ea', grain: 'metal', rough: 0.25, pos: [0, 0.34, 0.206], rot: [0, 0, 0.25] });
        braid(p, [[0.12, 0.56, -0.05], [0.16, 0.44, 0.08], [0.125, 0.32, 0.2], [0.11, 0.17, 0.215]], 0.032, '#332c32');
        braid(p, [[-0.12, 0.56, -0.05], [-0.16, 0.44, 0.08], [-0.125, 0.32, 0.2], [-0.11, 0.17, 0.215]], 0.032, '#332c32');
        for (const s of [-1, 1]) p.add(ball(0.02, 8), { color: DYE.magenta, grain: 'wool', pos: [s * 0.11, 0.145, 0.216], scale: [1, 1.5, 0.8] });
        return p.build();
      },
    });
    // Layered pollera. When she sits it spreads forward over her knees.
    this.mesh(
      'skirt',
      () => {
        const p = new Part();
        const morph = (q: THREE.Vector3): V3 => {
          const down = smooth(0.02, -0.5, q.y);
          const front = smooth(-0.12, 0.24, q.z);
          return [q.x * 0.1 * down, down * (0.13 * front + (1 - front) * 0.1), 0.3 * front * smooth(0.0, -0.22, q.y) + 0.02 * down];
        };
        const layer = (r: number, y: number, o: object) =>
          p.add(
            lathe([[0.155, 0.02], [0.2, -0.06], [r * 0.82, -0.26], [r, y]], { segs: 60, rows: 14, sz: 0.92, warp: (a, t) => 0.05 * t * Math.sin(a * 15) + 0.02 * t * Math.sin(a * 7 + 1) }),
            { grain: 'cloth', morph, swayFn: (q) => 0.007 * smooth(0, -0.5, q.y), ...o },
          );
        layer(0.32, -0.55, { color: DYE.magenta });
        layer(0.335, -0.5, { color: '#2a2030' });
        p.add(
          lathe([[0.313, -0.42], [0.341, -0.5]], { segs: 60, rows: 4, sz: 0.92, warp: (a, t) => 0.046 * (0.8 + 0.2 * t) * Math.sin(a * 15) + 0.02 * Math.sin(a * 7 + 1) }),
          { strip: 'hem', repeat: 2, grain: 'cloth', morph, scale: [1.012, 1, 1.012], swayFn: (q) => 0.007 * smooth(0, -0.5, q.y) },
        );
        p.add(lathe([[0.165, -0.02], [0.17, 0.035]], { segs: 30, rows: 3, sz: 0.9 }), { strip: 'chumpi', repeat: 0.7, grain: 'cloth', scale: [1.03, 1, 1.03] });
        return p.build();
      },
      this.hips,
    );
    // Montera: a wide flat dish of red wool with a tasselled rim.
    const hat = this.group(this.head, 0, 0.142, -0.01);
    hat.rotation.x = -0.08;
    this.mesh(
      'montera',
      () => {
        const p = new Part()
          .add(lathe([[0.001, 0.012], [0.1, 0.0], [0.2, 0.02], [0.262, 0.056], [0.268, 0.07], [0.2, 0.05], [0.1, 0.046], [0.001, 0.05]], { segs: 40, rows: 24 }), { color: '#a31c33', grain: 'cloth' })
          .add(lathe([[0.255, 0.045], [0.273, 0.064], [0.262, 0.078]], { segs: 48, rows: 4 }), { strip: 'scarf', repeat: 2, grain: 'cloth' })
          .add(lathe([[0.12, -0.03], [0.125, 0.012]], { segs: 30, rows: 3 }), { color: '#241c24', grain: 'cloth' });
        for (let i = 0; i < 8; i++) {
          const a = i * 0.785;
          p.add(ball(0.02, 8), { color: [DYE.marigold, DYE.turquoise, DYE.magenta, DYE.cream][i % 4], grain: 'wool', pos: [Math.sin(a) * 0.12, 0.062, Math.cos(a) * 0.12], scale: [1, 0.6, 1] });
        }
        const r = rng(5);
        fringe(p, {
          count: 54,
          rand: r,
          width: 0.0065,
          sway: 0.004,
          at: (i) => {
            const a = (i / 54) * Math.PI * 2;
            return { p: [Math.sin(a) * 0.262, 0.056, Math.cos(a) * 0.262], dir: [Math.sin(a) * 0.4, -0.2, Math.cos(a) * 0.4], len: 0.052, color: [DYE.marigold, DYE.magenta, DYE.cream, DYE.turquoise][i % 4]! };
          },
        });
        return p.build();
      },
      hat,
    );

    this.spindle = this.group(this.torso);
    this.mesh(
      'spindle',
      () =>
        new Part()
          .add(new THREE.CylinderGeometry(0.006, 0.004, 0.26, 8), { color: '#8b5b34', grain: 'wood', pos: [0, -0.13, 0] })
          .add(lathe([[0.004, -0.215], [0.04, -0.21], [0.042, -0.198], [0.004, -0.193]], { segs: 18 }), { color: '#6b3f24', grain: 'wood' })
          .add(lathe([[0.006, -0.192], [0.032, -0.18], [0.024, -0.12], [0.007, -0.07]], { segs: 16 }), { color: DYE.cochineal, grain: 'wool' })
          .build(),
      this.spindle,
    );
    this.thread = this.mesh('thread', () => new Part().add(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 5), { color: '#f3dfcf', pos: [0, 0.5, 0] }).build(), this.torso);
    this.fleece = this.mesh(
      'fleece',
      () => new Part().add(ball(0.05, 12), { color: '#f1e4d2', grain: 'wool', scale: [1, 1.3, 0.9] }).add(ball(0.035, 10), { color: '#f6ecdf', grain: 'wool', pos: [0.02, -0.05, 0.01] }).build(),
      this.arms[0].end,
    );
    this.fleece.position.set(0, -0.07, 0.03);
  }

  // She spins on the move, as highland weavers do. The spindle drops, fills and is wound back up.
  protected override flavor(p: Pose, k: Targets): void {
    const busy = (1 - p.eat) * (1 - p.wave) * (1 - Math.max(p.mood.delighted, p.mood.surprised, p.mood.puzzled, p.mood.moved));
    const c = (p.t * 0.28) % 1;
    const drop = smooth(0, 0.72, c) * (1 - smooth(0.82, 1, c));
    k.hand[0].lerp(v.set(0.21, 0.44, 0.27), busy);
    k.pole[0].lerp(v.set(0.6, -0.9, -0.2), busy);
    k.hand[1].lerp(v.set(-0.06, 0.4 + 0.02 * Math.sin(p.t * 6), 0.29), busy);
    k.head.x += busy * 0.12;
    const on = busy > 0.55;
    this.spindle.visible = this.thread.visible = this.fleece.visible = on;
    if (!on) return;
    const len = 0.05 + (p.sit > 0.5 ? 0.08 : 0.3) * drop;
    this.spindle.position.set(-0.075 + 0.012 * Math.sin(p.t * 2.2), 0.33 - len, 0.33 + 0.012 * Math.cos(p.t * 1.9));
    this.spindle.rotation.y = p.t * 24;
    this.thread.position.copy(this.spindle.position);
    this.thread.scale.y = len;
  }
}

// ---------------------------------------------------------------- muleteer

export class Muleteer extends Human {
  private readonly bell: THREE.Group;

  constructor(def: GuestDef) {
    const skin = '#9c5f3d';
    super(def, {
      scale: 1.04,
      head: {
        skin,
        blush: '#b0523a',
        nose: [0.034, 0.03, 0.036],
        width: 1.08,
        chin: 1.3,
        temples: '#8d8784',
        cheeks: 1.05,
        age: 1.2,
        hair: (s) => {
          const g = { color: '#8d8784', grain: 'wool' as const, rough: 0.8 };
          s.ell([0, 0.03, -0.06], [0.172, 0.13, 0.13], { ...g, k: 0.02 });
          // The moustache arrives at the table a moment before he does.
          s.cone([0.012, -0.066, 0.182], [0.085, -0.088, 0.142], 0.02, 0.013, { ...g, color: '#a39c97', k: 0.012, mirror: true });
          s.cone([0.085, -0.088, 0.142], [0.128, -0.066, 0.112], 0.013, 0.005, { ...g, color: '#a39c97', k: 0.012, mirror: true });
        },
      },
      brow: '#77706c',
      browThick: 1.7,
      eyeSize: 0.86,
      sleeve: { color: '#d9c7a4', grain: 'cloth' },
      cuff: { color: '#b89d74', grain: 'cloth' },
      sleeveR: [0.06, 0.06, 0.054],
      leg: { color: '#4d3b34', grain: 'cloth' },
      legR: [0.098, 0.084, 0.076],
      foot: sandal(skin),
      sauce: '#c77f2e',
      gait: 0.98,
      torso: () => {
        const p = new Part();
        p.add(lathe([[0.15, -0.09], [0.18, 0.0], [0.19, 0.12], [0.19, 0.3], [0.15, 0.44], [0.07, 0.5]], { sx: 1.05, sz: 0.9 }), { color: '#d9c7a4', grain: 'cloth' });
        p.add(drape(0.54, 0.57, 0.335, 0.235, 0.4, 3.6), { strip: 'poncho', repeat: 1.35, grain: 'cloth', swayFn: (q) => 0.012 * smooth(0.35, 0.0, q.y), morph: (q) => [0, 0.05 * smooth(0.2, 0, q.y), 0.1 * smooth(0.25, 0, q.y) * smooth(0, 0.2, q.z)] });
        p.add(lathe([[0.155, -0.12], [0.184, -0.05], [0.192, 0.05]], { segs: 34, rows: 4, sx: 1.07, sz: 0.93 }), { strip: 'chumpi', repeat: 1, grain: 'cloth' });
        p.add(new THREE.TorusGeometry(0.083, 0.024, 8, 24), { strip: 'scarf', repeat: 2, grain: 'cloth', rot: [Math.PI / 2, 0, 0], pos: [0, 0.525, 0.01] });
        const r = rng(8);
        fringe(p, {
          count: 74,
          rand: r,
          width: 0.006,
          sway: 0.01,
          at: (i) => {
            const front = i % 2 ? 1 : -1;
            const x = ((i >> 1) / 36 - 0.5) * 0.42;
            return { p: [x, 0.02 + Math.abs(x) * 0.36, front * (0.222 - x * x * 0.7)], dir: [0, -0.7, front * 0.1], len: 0.055, color: i % 3 ? DYE.wine : DYE.cream };
          },
        });
        // Coiled lead rope, worn across the body.
        for (let i = 0; i < 3; i++)
          p.add(new THREE.TorusGeometry(0.27 + i * 0.006, 0.0125, 6, 48), { color: i % 2 ? '#cbb48a' : '#8f6b45', grain: 'wool', rot: [0.06, 0.1, 0.62 + i * 0.05], pos: [0.02, 0.27 - i * 0.012, 0.012 * i], scale: [1.02, 1.12, 1.0] });
        return p.build();
      },
    });
    const hat = this.group(this.head, 0, 0.1, -0.015);
    hat.rotation.x = -0.05;
    this.mesh(
      'hat',
      () =>
        new Part()
          .add(
            sheet(
              48,
              22,
              (u, t) => {
                const a = -u * Math.PI * 2;
                // Crown, then brim, with a pinch at the front and a droop at the sides.
                const crown = t < 0.55;
                const k = crown ? t / 0.55 : (t - 0.55) / 0.45;
                const r = crown ? 0.172 * Math.pow(k, 0.42) : lerp(0.172, 0.31, k);
                const s = Math.sin(a);
                const c = Math.cos(a);
                let y = crown ? 0.175 * (1 - Math.pow(k, 4.2)) + 0.02 : 0.02 - 0.012 * Math.sin(k * 3) + 0.035 * k * k * Math.cos(2 * a);
                if (crown) y -= 0.05 * Math.exp(-(s * s) * 14) * (1 - k) * (c > 0 ? 1.2 : 0.7);
                return [s * r, y + 0.006 * noise3(s * 3, k * 2, c * 3), c * r * 1.05];
              },
              true,
            ),
            { color: '#5b4132', grain: 'cloth', rough: 0.95 },
          )
          .add(lathe([[0.173, 0.02], [0.176, 0.055]], { segs: 32, rows: 3 }), { strip: 'chumpi', repeat: 1, grain: 'cloth', scale: [1.02, 1, 1.05] })
          .add(tube([[0.17, 0.05, 0.03], [0.2, 0.12, 0.0], [0.2, 0.19, -0.04]], (t) => 0.018 * (1 - t * 0.7), { flat: 0.3 }), { color: '#e8e2d6', grain: 'wool' })
          .build(),
      hat,
    );
    this.bell = this.group(this.torso, -0.1, 0.09, 0.265);
    this.mesh(
      'bell',
      () =>
        new Part()
          .add(lathe([[0.043, -0.075], [0.037, -0.06], [0.03, -0.02], [0.012, 0.0], [0.001, 0.003]], { segs: 18 }), { color: '#d29b3c', grain: 'metal', rough: 0.32 })
          .add(ball(0.012, 8), { color: '#7a5a28', grain: 'metal', pos: [0, -0.078, 0] })
          .add(new THREE.TorusGeometry(0.014, 0.005, 6, 12), { color: '#8f6b45', pos: [0, 0.014, 0] })
          .build(),
      this.bell,
    );
  }

  protected override flavor(p: Pose, k: Targets): void {
    // One thumb hooked in the sash when idle; a slow rolling walk.
    const idle = (1 - p.walk) * (1 - p.eat) * (1 - p.sit) * (1 - Math.max(...Object.values(p.mood)));
    k.hand[0].lerp(v.set(0.2, -0.05, 0.19), idle);
    k.lean.z += 0.05 * Math.sin((p.stride / 0.98) * Math.PI * 2) * p.walk;
    this.bell.rotation.z = 0.12 * Math.sin(p.t * 1.6) + 0.4 * Math.sin(p.stride * 12.8) * p.walk + 0.5 * Math.sin(p.t * 16) * p.mood.delighted;
    this.bell.rotation.x = 0.1 + 0.1 * Math.sin(p.t * 1.1) - k.lean.x;
  }
}

// ---------------------------------------------------------------- hiker

export class Hiker extends Human {
  private readonly poles: [THREE.Mesh, THREE.Mesh];
  private readonly beam: THREE.Mesh;

  constructor(def: GuestDef) {
    const skin = '#c98a5e';
    super(def, {
      scale: 0.98,
      head: {
        skin,
        blush: '#dc6b52',
        nose: [0.021, 0.02, 0.022],
        noseColor: '#d67a5a',
        width: 0.98,
        temples: '#2c1b18',
        cheeks: 1.05,
        hair: (s) => {
          const h = { color: '#2c1b18', grain: 'wood' as const, rough: 0.65, k: 0.02 };
          s.ell([0, 0.05, -0.055], [0.168, 0.16, 0.14], h);
          for (const [x, y, z, r] of [[0.15, -0.06, -0.04, 0.05], [0.145, -0.13, -0.03, 0.046], [0.135, -0.19, -0.01, 0.036], [0.06, -0.16, -0.13, 0.07]] as const) s.ell([x, y, z], [r, r * 1.05, r], { ...h, mirror: true, k: 0.012 });
          s.ell([0.06, 0.1, 0.12], [0.055, 0.026, 0.03], { ...h, mirror: true, k: 0.012 });
        },
      },
      brow: '#2c1b18',
      sleeve: { color: '#d8692f', grain: 'cloth', rough: 0.7 },
      cuff: { color: '#2f3b52', grain: 'cloth' },
      sleeveR: [0.082, 0.074, 0.062],
      leg: { color: '#46506a', grain: 'cloth' },
      foot: boot('#7a4a2b', '#2b2422', 1.08),
      sauce: '#7fae4a',
      torso: () => {
        const p = new Part();
        // Down jacket: stacked baffles.
        for (let i = 0; i < 6; i++)
          p.add(lathe([[0.02, -0.052], [0.165, -0.042], [0.19, 0], [0.165, 0.042], [0.02, 0.052]], { segs: 28, sx: 1.03 - 0.018 * Math.abs(i - 3), sz: 0.86 }), { color: i % 2 ? '#d8692f' : '#df7436', grain: 'cloth', rough: 0.62, pos: [0, -0.04 + i * 0.083, 0], scale: i === 5 ? [0.86, 1, 0.9] : 1 });
        p.add(new THREE.TorusGeometry(0.088, 0.036, 10, 24), { color: '#df7436', grain: 'cloth', rot: [Math.PI / 2, 0, 0], pos: [0, 0.482, 0.0] });
        p.add(new THREE.CapsuleGeometry(0.005, 0.42, 3, 6), { color: '#2f3b52', pos: [0, 0.17, 0.166], rot: [-0.02, 0, 0] });
        // Pack, bedroll, tin cup.
        const pack = new Sculpt()
          .box([0, 0.24, -0.27], [0.165, 0.27, 0.115], 0.07, { color: '#1c6b70', grain: 'cloth' })
          .box([0, 0.12, -0.385], [0.11, 0.1, 0.05], 0.04, { color: '#257e80', grain: 'cloth', k: 0.015 })
          .ell([0, 0.5, -0.27], [0.165, 0.065, 0.13], { color: '#e0a733', grain: 'cloth', k: 0.015 })
          .ell([0.17, 0.12, -0.27], [0.045, 0.1, 0.07], { color: '#257e80', grain: 'cloth', k: 0.015, mirror: true })
          .build({ min: [-0.27, -0.1, -0.5], max: [0.27, 0.62, -0.1], cell: 0.02 });
        p.add(pack);
        p.add(new THREE.CapsuleGeometry(0.07, 0.34, 6, 18), { strip: 'blanket', repeat: 1, grain: 'cloth', rot: [0, 0, Math.PI / 2], pos: [0, 0.62, -0.27] });
        for (const s of [-1, 1]) {
          p.add(new THREE.TorusGeometry(0.075, 0.012, 6, 20), { color: '#4a3226', rot: [0, Math.PI / 2, 0], pos: [s * 0.1, 0.62, -0.27] });
          p.add(tube([[s * 0.13, 0.5, -0.16], [s * 0.145, 0.5, 0.02], [s * 0.135, 0.38, 0.168], [s * 0.15, 0.14, 0.15], [s * 0.17, 0.04, -0.14]], 0.022, { flat: 0.45, rows: 20 }), { color: '#174f54', grain: 'cloth' });
        }
        p.add(lathe([[0.001, 0], [0.034, 0], [0.036, 0.06], [0.031, 0.06], [0.03, 0.008], [0.001, 0.008]], { segs: 16 }), { color: '#cfd6da', grain: 'metal', rough: 0.3, pos: [0.225, 0.2, -0.3], rot: [0.2, 0, 0.3] });
        return p.build();
      },
    });
    const top = this.group(this.head, 0, 0.055, -0.02);
    this.mesh(
      'beanie',
      () => {
        const p = new Part()
          .add(lathe([[0.176, 0.0], [0.18, 0.05], [0.165, 0.11], [0.11, 0.165], [0.001, 0.19]], { segs: 32, sz: 1.02 }), { strip: 'chullo', repeat: 1, grain: 'wool' })
          .add(new THREE.TorusGeometry(0.176, 0.024, 10, 32), { color: '#f1e3c5', grain: 'wool', rot: [Math.PI / 2, 0, 0], scale: [1, 1.02, 1.2], pos: [0, 0.012, 0] });
        for (let i = 0; i < 22; i++) {
          const a = i * 2.4;
          const y = 1 - (i / 21) * 2;
          const r = Math.sqrt(1 - y * y);
          p.add(ball(0.018, 7), { color: i % 3 ? DYE.marigold : DYE.cream, grain: 'wool', pos: [Math.cos(a) * r * 0.034, 0.215 + y * 0.032, Math.sin(a) * r * 0.034] });
        }
        // Headlamp.
        p.add(new THREE.BoxGeometry(0.055, 0.038, 0.03), { color: '#2a2e37', pos: [0, 0.035, 0.198] });
        p.add(ball(0.0155, 12), { color: '#fff1c9', glow: 2.4, pos: [0, 0.035, 0.213], scale: [1, 1, 0.5] });
        return p.build();
      },
      top,
    );
    this.beam = this.halo(top, '#ffdf9a', 0.17, [0, 0.035, 0.23]);
    this.mesh(
      'glasses',
      () => {
        const p = new Part();
        for (const s of [-1, 1]) {
          p.add(new THREE.TorusGeometry(0.037, 0.0042, 6, 24), { color: '#c79332', grain: 'metal', rough: 0.3, pos: [s * 0.062, 0.01, 0.186], rot: [0, s * 0.18, 0] });
          p.add(new THREE.CylinderGeometry(0.0028, 0.0028, 0.15, 5), { color: '#c79332', grain: 'metal', pos: [s * 0.13, 0.014, 0.11], rot: [Math.PI / 2, 0, -s * 0.42] });
        }
        p.add(tube([[-0.026, 0.014, 0.192], [0, 0.022, 0.2], [0.026, 0.014, 0.192]], 0.0035, { segs: 5 }), { color: '#c79332', grain: 'metal' });
        return p.build();
      },
      this.head,
    );
    const pole = () =>
      new Part()
        .add(new THREE.CylinderGeometry(0.009, 0.007, 1.0, 8), { color: '#5fbfa8', grain: 'metal', rough: 0.35, pos: [0, -0.42, 0] })
        .add(new THREE.CapsuleGeometry(0.016, 0.09, 4, 8), { color: '#26201f', pos: [0, 0.05, 0] })
        .add(new THREE.TorusGeometry(0.022, 0.006, 6, 14), { color: '#26201f', rot: [Math.PI / 2, 0, 0], pos: [0, -0.84, 0] })
        .build();
    this.poles = [this.mesh('pole', pole, this.body), this.mesh('pole', pole, this.body)];
    this.lamp = { anchor: top, color: 0xffdf9a };
  }

  protected override flavor(p: Pose, k: Targets): void {
    const pack = 1 - Math.max(p.eat, p.sit, p.mood.delighted, p.mood.surprised, p.mood.puzzled, p.mood.moved);
    const ph = p.stride * Math.PI * 2;
    k.lean.x += 0.05;
    for (const i of [0, 1] as const) {
      const s = i === 0 ? 1 : -1;
      const swing = Math.sin(ph + (i === 0 ? Math.PI : 0)) * p.walk;
      const wv = i === 1 ? p.wave : 0;
      k.hand[i].lerp(v.set(s * 0.255, 0.14 + 0.04 * swing, 0.24 + 0.12 * swing), pack * (1 - wv));
      const m = this.poles[i];
      m.visible = pack > 0.4;
      m.position.set(k.hand[i].x * 1.0, 0.74 + k.hand[i].y - 0.06, k.hand[i].z + 0.05);
      m.rotation.set(-0.16 - 0.32 * swing, 0, s * 0.05);
    }
    this.setHalo(this.beam, 0.25 + 0.75 * p.night);
  }
}

// ---------------------------------------------------------------- tourist

export class Tourist extends Human {
  private readonly flyer: THREE.Mesh;
  private readonly cap: THREE.Mesh;
  private readonly chullo: THREE.Mesh;
  private readonly rec: THREE.Mesh;

  constructor(def: GuestDef, visit: number) {
    const skin = '#e8ad8b';
    super(def, {
      scale: 1.12,
      head: {
        skin,
        blush: '#e8705c',
        nose: [0.029, 0.025, 0.04],
        noseColor: '#f0705f',
        width: 0.97,
        chin: 0.8,
        temples: '#b9823f',
        cheeks: 1.08,
        hair: (s) => {
          const h = { color: '#b9823f', grain: 'wool' as const, rough: 0.6, k: 0.018 };
          s.ell([0, 0.05, -0.05], [0.164, 0.14, 0.13], h);
          // Business in the front.
          s.cone([0.05, -0.06, -0.12], [0.075, -0.2, -0.13], 0.075, 0.05, { ...h, mirror: true });
          s.cone([0, -0.06, -0.13], [0, -0.225, -0.15], 0.08, 0.05, h);
          s.cone([0.016, -0.064, 0.178], [0.05, -0.076, 0.158], 0.0125, 0.0075, { ...h, color: '#a8712f', mirror: true, k: 0.008 });
          // Zinc on the nose, applied with optimism.
          s.ell([0, 0.006, 0.182], [0.028, 0.013, 0.022], { color: '#7ff0d8', rough: 0.6, op: 'paint', k: 0.007 });
        },
      },
      brow: '#a8712f',
      eyeSize: 1.12,
      sleeve: { color: '#5b2a9d', grain: 'cloth', rough: 0.5 },
      cuff: { color: '#ff3d9a', grain: 'cloth' },
      sleeveR: [0.088, 0.082, 0.066],
      leg: { strip: 'denim', repeat: 0.5, grain: 'cloth' },
      shin: { color: skin, grain: 'skin' },
      legR: [0.112, 0.074, 0.05],
      foot: () => {
        const sock = new Part()
          .add(boot('#f7f5f0', '#f1eee6', 1.24, '#16a7a5')())
          .add(lathe([[0.056, 0.05], [0.06, 0.1], [0.066, 0.2], [0.069, 0.245], [0.06, 0.25]], { segs: 18 }), { color: '#fbfaf5', grain: 'wool' });
        for (const [y, c] of [[0.185, '#d4202c'], [0.212, '#1b3f8f']] as const) sock.add(new THREE.TorusGeometry(0.0665, 0.007, 6, 20), { color: c, grain: 'wool', rot: [Math.PI / 2, 0, 0], pos: [0, y, 0] });
        return sock.build();
      },
      belly: 0.07,
      sauce: '#e8873a',
      gait: 1.12,
      torso: () => {
        const p = new Part();
        const wrap = (a: number, t: number) => 0.035 * Math.sin(a * 5 + t * 9) + (t < 0.45 ? 0.16 * Math.max(0, Math.cos(a)) * Math.sin((t / 0.45) * Math.PI) : 0);
        p.add(lathe([[0.15, -0.07], [0.186, -0.05], [0.196, 0.02], [0.2, 0.16], [0.21, 0.32], [0.17, 0.45], [0.085, 0.52]], { segs: 40, rows: 20, sx: 1.03, sz: 0.88, warp: wrap }), { strip: 'shell', repeat: 1, grain: 'smooth', rough: 0.42 });
        p.add(new THREE.TorusGeometry(0.095, 0.03, 10, 24), { color: '#ff3d9a', rough: 0.45, rot: [Math.PI / 2 - 0.12, 0, 0], pos: [0, 0.5, 0.0] });
        p.add(new THREE.CapsuleGeometry(0.0055, 0.4, 3, 6), { color: '#ffe14a', pos: [0, 0.23, 0.206], rot: [-0.12, 0, 0] });
        p.add(new THREE.TorusGeometry(0.185, 0.019, 8, 30), { color: '#5b2a9d', rough: 0.5, rot: [Math.PI / 2, 0, 0], scale: [1.02, 0.9, 1], pos: [0, -0.065, 0.005] });
        // Fanny pack, worn in front, where he can see it.
        p.add(
          new Sculpt().box([0, -0.07, 0.25], [0.105, 0.06, 0.05], 0.04, { color: '#ff5fae', rough: 0.45 }).box([0, -0.082, 0.292], [0.066, 0.034, 0.02], 0.018, { color: '#ffe14a', rough: 0.45, k: 0.008 }).build({ min: [-0.15, -0.16, 0.16], max: [0.15, 0.02, 0.35], cell: 0.013 }),
        );
        p.add(new THREE.TorusGeometry(0.208, 0.011, 6, 34), { color: '#22202a', rot: [Math.PI / 2 + 0.05, 0, 0], scale: [1, 0.98, 1.7], pos: [0, -0.052, 0.018] });
        // Camcorder strap.
        p.add(tube([[0.09, 0.53, -0.06], [0.03, 0.5, 0.13], [-0.1, 0.38, 0.21], [-0.16, 0.24, 0.24]], 0.011, { flat: 0.35, rows: 16 }), { color: '#22202a' });
        p.add(tube([[-0.05, 0.53, -0.07], [-0.13, 0.46, 0.08], [-0.17, 0.36, 0.19], [-0.17, 0.24, 0.24]], 0.011, { flat: 0.35, rows: 16 }), { color: '#22202a' });
        return p.build();
      },
    });
    const cam = this.group(this.torso, -0.165, 0.18, 0.27);
    cam.rotation.set(0.05, 0.25, 0);
    this.mesh(
      'camcorder',
      () =>
        new Part()
          .add(new Sculpt().box([0, 0, 0], [0.04, 0.052, 0.085], 0.014, { color: '#2d2c33', rough: 0.45 }).cone([0, 0.008, 0.08], [0, 0.008, 0.12], 0.034, 0.034, { color: '#1c1b21', rough: 0.35, k: 0.006 }).cone([0.0, 0.066, -0.06], [0.0, 0.072, 0.03], 0.018, 0.018, { color: '#3a3942', rough: 0.45, k: 0.006 }).build({ min: [-0.07, -0.08, -0.12], max: [0.07, 0.11, 0.18], cell: 0.0105 }))
          .add(ball(0.024, 14), { color: '#4b5f9a', rough: 0.1, pos: [0, 0.008, 0.147], scale: [1, 1, 0.4] })
          .add(ball(0.007, 8), { color: '#ff2a2a', glow: 2.5, pos: [0.026, 0.045, 0.084] })
          .add(new THREE.BoxGeometry(0.002, 0.03, 0.09), { color: '#d8d8de', pos: [-0.041, 0.0, 0] })
          .build(),
      cam,
    );
    this.rec = this.halo(cam, '#ff3020', 0.045, [0.026, 0.045, 0.1]);

    this.cap = this.mesh(
      'cap',
      () => {
        const p = new Part()
          .add(lathe([[0.172, 0.0], [0.176, 0.05], [0.158, 0.12], [0.09, 0.168], [0.001, 0.178]], { segs: 30 }), { color: '#f7f5ee', grain: 'cloth', tint: (q, _n, c) => void (Math.abs(Math.atan2(q.x, q.z)) > 0.72 && c.set('#16a7a5')) })
          .add(
            sheet(20, 8, (u, t) => {
              const a = (u - 0.5) * 2.1;
              const r = 0.168 + 0.125 * t * Math.cos(a * 0.75);
              return [Math.sin(a) * r * 0.98, 0.006 - 0.03 * t * t - 0.045 * Math.sin(a) ** 2 * t, Math.cos(a) * r];
            }),
            { color: '#5b2a9d', grain: 'cloth' },
          )
          .add(ball(0.013, 8), { color: '#5b2a9d', pos: [0, 0.178, 0] });
        // Embroidered potato-coloured oval nobody has asked him about.
        p.add(ball(0.04, 14), { color: '#ff3d9a', grain: 'cloth', pos: [0, 0.072, 0.163], scale: [1.25, 0.75, 0.22], rot: [-0.25, 0, 0] });
        // Wraparound shades parked on the brim, on a neon cord.
        for (const s of [-1, 1]) p.add(ball(0.043, 14), { color: '#3a1f66', rough: 0.08, pos: [s * 0.05, 0.036, 0.2], scale: [1.08, 0.58, 0.42], rot: [-0.5, s * 0.3, s * 0.1] });
        p.add(tube([[-0.1, 0.05, 0.16], [-0.05, 0.062, 0.196], [0, 0.056, 0.212], [0.05, 0.062, 0.196], [0.1, 0.05, 0.16], [0.178, 0.03, 0.03]], 0.0065, { rows: 20 }), { color: '#ffe14a', rough: 0.3 });
        p.add(tube([[0.178, 0.03, 0.03], [0.19, -0.05, -0.06], [0.1, -0.13, -0.18], [-0.1, -0.13, -0.18], [-0.19, -0.05, -0.06], [-0.178, 0.03, 0.03], [-0.1, 0.05, 0.16]], 0.006, { rows: 34 }), { color: '#3dff9a', rough: 0.5 });
        return p.build();
      },
      this.head,
    );
    this.chullo = this.mesh(
      'chullo',
      () => {
        const p = new Part()
          .add(lathe([[0.176, -0.01], [0.182, 0.05], [0.165, 0.12], [0.1, 0.2], [0.03, 0.26], [0.001, 0.27]], { segs: 34 }), { strip: 'chullo', repeat: 1, grain: 'wool' })
          .add(new THREE.TorusGeometry(0.177, 0.013, 8, 34), { color: DYE.marigold, grain: 'wool', rot: [Math.PI / 2, 0, 0], pos: [0, -0.008, 0] });
        for (const s of [-1, 1]) {
          p.add(
            sheet(10, 10, (u, t) => {
              const w = 0.075 * Math.sqrt(1 - t * t * 0.98);
              return [s * (0.182 + 0.012 * Math.sin(t * 3)), -0.01 - t * 0.15, (u - 0.5) * 2 * w - 0.01];
            }),
            { strip: 'chullo', repeat: 0.25, grain: 'wool' },
          );
          p.add(tube([[s * 0.183, -0.155, -0.01], [s * 0.18, -0.23, 0.02], [s * 0.17, -0.3, 0.03]], 0.008), { color: DYE.magenta, grain: 'wool', sway: 0.004 });
          p.add(ball(0.022, 9), { color: DYE.marigold, grain: 'wool', pos: [s * 0.17, -0.315, 0.032], scale: [1, 1.3, 1], sway: 0.004 });
        }
        for (let i = 0; i < 16; i++) p.add(ball(0.018, 7), { color: i % 2 ? DYE.turquoise : DYE.cream, grain: 'wool', pos: [Math.cos(i * 2.4) * 0.026, 0.285 + 0.024 * Math.sin(i * 1.9), Math.sin(i * 2.4) * 0.026] });
        return p.build();
      },
      this.head,
    );
    this.cap.position.set(0, 0.052, -0.015);
    this.cap.rotation.x = -0.1;
    this.chullo.position.set(0, 0.052, -0.012);
    this.chullo.rotation.x = -0.1;
    // By the fifth visit he has bought a hat from Justina.
    this.chullo.visible = visit >= 5;
    this.cap.visible = !this.chullo.visible;

    this.flyer = this.mesh(
      'flyer',
      () => {
        const page = (front: boolean) =>
          sheet(12, 8, (u, t) => {
            // Both pages bend along the same curve, or one pokes through the other.
            const s = front ? u : 1 - u;
            return [(s - 0.5) * 0.27, (t - 0.5) * 0.19, 0.012 * Math.sin(s * 5) + 0.006 * Math.sin(t * 9) + (front ? 0.0015 : -0.0015)];
          });
        const p = new Part().add(page(true), { strip: 'flyer', repeat: 0.5, rough: 0.7, glow: 0.12, sway: 0.002 });
        const back = page(false);
        const uv = back.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + 0.5);
        return p.add(back, { strip: 'flyer', rough: 0.7, sway: 0.002 }).build();
      },
      this.torso,
    );
  }

  // The flyer never leaves his hand unless there is a bowl in it.
  protected override flavor(p: Pose, k: Targets): void {
    const m = p.mood;
    const hold = 1 - p.eat;
    const show = smooth(0.1, 0.6, Math.sin(p.t * 0.6)) * (1 - p.walk) * (1 - m.surprised) * (1 - m.delighted);
    const read = m.puzzled;
    k.hand[0].lerp(v.set(lerp(0.22, 0.15, show), lerp(0.18, 0.34, show), lerp(0.3, 0.36, show)), hold * (1 - m.delighted) * (1 - m.surprised));
    k.hand[0].lerp(v.set(0.13, 0.36, 0.34), read);
    k.hand[0].lerp(v.set(0.2 + 0.02 * Math.sin(p.t * 25), 0.38, 0.36), m.surprised);
    k.head.y += read * 0.12;
    k.head.x += read * 0.22;
    // Mind blown: the head recoils and rattles.
    k.head.z += m.surprised * 0.07 * Math.sin(p.t * 21);
    k.head.x -= m.surprised * 0.16;
    k.browUp += m.surprised * 0.5;
    const f = this.flyer;
    f.visible = hold > 0.4;
    f.position.copy(k.hand[0]).add(v.set(-0.118, 0.1, 0.045));
    f.rotation.set(-0.2 + read * -0.5 + m.surprised * 0.1 * Math.sin(p.t * 30), read * Math.PI * 0.88 + (1 - read) * -0.12, 0.06 * Math.sin(p.t * 1.4) + m.delighted * 0.5 * Math.sin(p.t * 12));
    this.setHalo(this.rec, Math.sin(p.t * 5) > 0 ? 0.8 : 0.0);
  }
}
