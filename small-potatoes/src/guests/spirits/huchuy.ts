import * as THREE from 'three';
import { GuestBase, type Pose } from '../core/base';
import { Part, ball, lathe, sheet, tube, type V3 } from '../core/geo';
import { bump, clamp, fbm3, lerp, noise3, rng, smooth } from '../core/noise';
import { bowlGeo, fillingGeo, fringe, stoneGeo } from '../core/parts';
import { Sculpt } from '../core/sculpt';
import { DYE } from '../core/textiles';
import type { GuestDef } from '../types';

const v = new THREE.Vector3();
const STEP = 0.17;
const MOUTH = 0.775;
/** Where the hillside is farmed: all round the skirts, but kept off the face. */
const farmed = (x: number, y: number, z: number) => {
  const front = smooth(0.25, 0.6, z) * (1 - smooth(0.5, 0.75, Math.abs(x)));
  return smooth(1.12 - 0.62 * front, 0.92 - 0.62 * front, y);
};

function mountain(): THREE.BufferGeometry {
  const rock = { color: '#8a7f78', grain: 'stone' as const, rough: 0.95 };
  const s = new Sculpt()
    .cone([0, 0.18, 0], [0, 1.72, -0.03], 1.02, 0.4, { ...rock })
    .ell([0.62, 0.74, -0.05], [0.42, 0.62, 0.46], { ...rock, k: 0.3, mirror: true })
    .cone([0, 1.6, -0.06], [0.07, 2.2, -0.14], 0.4, 0.13, { ...rock, k: 0.2 })
    .cone([0.36, 1.45, -0.18], [0.42, 1.78, -0.24], 0.2, 0.07, { ...rock, k: 0.14 })
    .cone([-0.4, 1.35, -0.12], [-0.5, 1.58, -0.16], 0.2, 0.06, { ...rock, k: 0.14 })
    // Face: a brow of overhanging rock, two caves, a long ridge of a nose, a ledge for a lip.
    .ell([0, 1.03, 0.52], [0.46, 0.42, 0.28], { ...rock, k: 0.16 })
    .ell([0.2, 1.4, 0.6], [0.23, 0.075, 0.15], { ...rock, k: 0.07, mirror: true, rot: [0, 0, -0.2] })
    .ell([0.205, 1.235, 0.78], [0.125, 0.105, 0.13], { color: '#3a2c2c', grain: 'stone', op: 'cut', k: 0.06, mirror: true })
    .cone([0, 1.34, 0.64], [0, 1.0, 0.9], 0.07, 0.135, { ...rock, color: '#9a8d83', k: 0.05 })
    .ell([0.09, 0.985, 0.87], [0.07, 0.06, 0.07], { ...rock, color: '#9a8d83', k: 0.04, mirror: true })
    .ell([0.31, 0.99, 0.67], [0.16, 0.13, 0.14], { ...rock, color: '#a2897b', k: 0.09, mirror: true })
    .ell([0, 0.63, 0.74], [0.31, 0.12, 0.19], { ...rock, k: 0.08 });
  const snow = new THREE.Color('#f3f7ff');
  const moss = new THREE.Color('#5f8f3c');
  const lush = new THREE.Color('#86ad48');
  const soil = new THREE.Color('#7a4f33');
  const wall = new THREE.Color('#9c9084');
  const ochre = new THREE.Color('#a87a52');
  const snowLine = (x: number, y: number, z: number) => y - 1.72 - 0.16 * noise3(x * 3.2, 2, z * 3.2) + 0.12 * Math.abs(x);
  return s.build({
    min: [-1.4, -0.08, -1.3],
    max: [1.4, 2.42, 1.3],
    cell: 0.047,
    displace: (x, y, z) => {
      const u = y / STEP - Math.floor(y / STEP);
      const t = u < 0.72 ? u / 0.72 : (1 - u) / 0.28;
      const f = farmed(x, y, z);
      const craggy = 1 - f;
      const face = smooth(0.4, 0.6, z) * smooth(0.6, 0.75, y);
      const sn = smooth(-0.04, 0.06, snowLine(x, y, z));
      return (
        -0.09 * t * f +
        0.07 * craggy * (1 - 0.75 * face) * fbm3(x * 2.6, y * 1.6, z * 2.6) * 1.4 +
        0.02 * Math.abs(noise3(x * 5, y * 9, z * 5)) * craggy -
        0.045 * sn
      );
    },
    tint: (p, n, c, surf) => {
      const f = farmed(p.x, p.y, p.z);
      const q = noise3(p.x * 4, p.y * 4, p.z * 4);
      if (surf[0] === 1 && c.r > 0.12) c.lerp(ochre, clamp(0.25 + 0.4 * q) * 0.7);
      if (f > 0.5) {
        const row = Math.floor(p.y / STEP);
        if (n.y > 0.5) c.copy(row % 3 === 1 ? soil : moss).lerp(lush, clamp(0.4 + q * 0.7) * (row % 3 === 1 ? 0.25 : 1));
        else c.copy(wall).multiplyScalar(0.82 + 0.25 * (0.5 + 0.5 * noise3(p.x * 14, p.y * 26, p.z * 14)));
      } else if (n.y > 0.35 && q > 0.05 && p.y < 1.6) c.lerp(moss, 0.6);
      if (snowLine(p.x, p.y, p.z) > 0 && n.y > -0.35) {
        c.copy(snow);
        surf[0] = 0;
        surf[1] = 0.55;
        surf[2] = 0.05;
      }
    },
  });
}

/** Houses with lit windows, nine goats, some queñua trees. Placed on the finished slope by ray. */
function village(ground: THREE.BufferGeometry): THREE.BufferGeometry {
  const part = new Part();
  const ray = new THREE.Raycaster();
  const mesh = new THREE.Mesh(ground, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const drop = (x: number, z: number): V3 | undefined => {
    ray.set(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(mesh)[0];
    return hit ? [x, hit.point.y, z] : undefined;
  };
  const house = (x: number, z: number, yaw: number, s: number) => {
    const at = drop(x, z);
    if (!at) return;
    const place = (g: THREE.BufferGeometry, o: V3, opts: object) => {
      const c = Math.cos(yaw);
      const sn = Math.sin(yaw);
      part.add(g, { ...opts, scale: s, rot: [0, yaw, 0], pos: [at[0] + (o[0] * c + o[2] * sn) * s, at[1] + o[1] * s, at[2] + (o[2] * c - o[0] * sn) * s] });
    };
    place(new THREE.BoxGeometry(0.13, 0.1, 0.1), [0, 0.04, 0], { color: '#d3a878', grain: 'stone' });
    const roof = new THREE.CylinderGeometry(0.001, 0.1, 0.07, 4, 1);
    roof.rotateY(Math.PI / 4);
    roof.scale(1.15, 1, 0.95);
    place(roof, [0, 0.122, 0], { color: '#b0522f', grain: 'cloth' });
    for (const wx of [-0.03, 0.03]) place(new THREE.BoxGeometry(0.026, 0.034, 0.008), [wx, 0.045, 0.051], { color: '#ffb44a', glow: 2.2 });
  };
  house(0.7, 0.32, 0.8, 1);
  house(0.86, 0.12, 1.2, 0.9);
  house(0.62, 0.56, 0.5, 0.82);
  house(0.92, 0.44, 0.9, 0.78);
  house(0.5, 0.05, 1.0, 0.75);
  const r = rng(12);
  let goats = 0;
  for (let i = 0; goats < 9 && i < 60; i++) {
    const a = -0.4 - r() * 1.9;
    const R = 0.62 + r() * 0.42;
    const at = drop(Math.sin(a) * R, Math.cos(a) * R);
    if (!at || at[1] > 1.15) continue;
    goats++;
    const yaw = r() * 6.28;
    const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const col = goats % 3 ? '#f7f1e3' : '#8f6a4c';
    part.add(ball(0.026, 8), { color: col, grain: 'wool', scale: [0.8, 0.85, 1.3], rot: [0, yaw, 0], pos: [at[0], at[1] + 0.038, at[2]] });
    part.add(ball(0.014, 7), { color: col, pos: [at[0] + f.x * 0.035, at[1] + 0.062, at[2] + f.z * 0.035] });
    for (const s of [-1, 1]) part.add(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 4), { color: '#4a3a34', pos: [at[0] + f.x * 0.02 * s, at[1] + 0.012, at[2] + f.z * 0.02 * s] });
  }
  for (let i = 0; i < 17; i++) {
    const a = r() * 6.28;
    const R = 0.55 + r() * 0.5;
    if (Math.cos(a) * R > 0.45 && Math.abs(Math.sin(a) * R) < 0.5) continue;
    const at = drop(Math.sin(a) * R, Math.cos(a) * R);
    if (!at || at[1] > 1.3) continue;
    const h = 0.05 + r() * 0.05;
    part.add(new THREE.CylinderGeometry(0.006, 0.009, h, 5), { color: '#8a4b32', pos: [at[0], at[1] + h / 2, at[2]] });
    part.add(ball(0.045, 8), { color: r() > 0.5 ? '#3f7a3a' : '#5c9140', grain: 'wool', pos: [at[0], at[1] + h + 0.02, at[2]], scale: [1, 0.85, 1] });
  }
  return part.build();
}

/** A long level smile laid onto the rock, lit from somewhere inside. Origin at its middle, so it can open. */
function mouthGeo(ground: THREE.BufferGeometry): THREE.BufferGeometry {
  const ray = new THREE.Raycaster();
  const mesh = new THREE.Mesh(ground, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const front = (x: number, y: number) => {
    ray.set(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1));
    return ray.intersectObject(mesh)[0]?.point.z ?? 0.8;
  };
  const W = 0.215;
  const curve = (x: number) => 1.35 * x * x;
  const row = (grow: number, lift: number) => (u: number, t: number): V3 => {
    const x = (u - 0.5) * 2 * W * grow;
    const h = (0.012 + 0.04 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2))) * grow;
    const y = curve(x) + (0.5 - t) * 2 * h;
    return [x, y, front(x, y + MOUTH) + lift + 0.012 * (1 - Math.abs(2 * t - 1))];
  };
  return new Part()
    .add(sheet(36, 6, row(1.16, 0.004)), { color: '#4b3f3b', grain: 'stone', rough: 0.95 })
    .add(sheet(36, 8, row(1, 0.018)), { color: '#24100f', rough: 0.9 })
    .add(sheet(30, 5, (u, t) => row(0.86, 0.026)(u, 0.55 + 0.45 * t)), { color: '#c9502a', glow: 0.55 })
    .build();
}

function hand(side: number): THREE.BufferGeometry {
  const s = new Sculpt();
  const o = { color: '#8f847b', grain: 'stone' as const, rough: 0.95, k: 0.035 };
  s.ell([0, 0, 0], [0.13, 0.11, 0.15], o);
  for (let i = 0; i < 3; i++) s.cone([-0.075 + i * 0.075, 0.0, 0.11], [-0.09 + i * 0.09, 0.02, 0.215], 0.05, 0.042, { ...o, k: 0.02 });
  s.cone([-side * 0.1, 0.02, 0.0], [-side * 0.19, 0.06, 0.08], 0.05, 0.04, { ...o, k: 0.02 });
  const moss = new THREE.Color('#6d9a42');
  return s.build({
    min: [-0.32, -0.2, -0.24],
    max: [0.32, 0.22, 0.33],
    cell: 0.026,
    displace: (x, y, z) => 0.02 * noise3(x * 11 + side, y * 11, z * 11),
    tint: (p, n, c) => void (n.y > 0.35 && noise3(p.x * 9, p.y * 9, p.z * 9 + side) > -0.15 && c.lerp(moss, 0.85)),
  });
}

/** Seen from the front he is a hillside; then the hillside looks up. */
export class Huchuy extends GuestBase {
  private readonly hill = this.group(this.root);
  private readonly hands: [THREE.Group, THREE.Group];
  private readonly rubble: THREE.Group[] = [];
  private readonly setEyes: (joy: number, blink: number, wide: number) => void;
  private readonly brows: THREE.Mesh;
  private readonly glow: THREE.Mesh;
  private readonly mouth: THREE.Mesh;
  private readonly bowl: THREE.Group;
  private readonly filling: THREE.Mesh;

  constructor(def: GuestDef, visit: number) {
    super(def);
    this.speed = 0.55;
    this.turnRate = 1.6;
    this.gatherTime = 6;
    this.dissolveTime = 6;
    this.eatTime = 8;
    this.reactTime = 3.6;
    const body = this.mesh('mountain', mountain, this.hill);
    this.mesh('village', () => village(body.geometry), this.hill);
    this.setEyes = this.face(this.hill, 'eyes', 0.2, 0.062, [0, 1.235, 0.735], { color: '#ffb347', glow: 1.7, tall: 1.05, toe: 0.2, shine: 0.8, arc: '#ffc46a', arcGlow: 1.6 });
    this.mesh(
      'pupils',
      () => new Part().add(ball(0.03, 10), { color: '#3a1a10', pos: [0.2, 1.228, 0.77], scale: [1, 1.2, 0.4] }).add(ball(0.03, 10), { color: '#3a1a10', pos: [-0.2, 1.228, 0.77], scale: [1, 1.2, 0.4] }).build(),
      this.hill,
    );
    this.halo(this.hill, '#ff9a3a', 0.26, [0.2, 1.235, 0.8]);
    this.halo(this.hill, '#ff9a3a', 0.26, [-0.2, 1.235, 0.8]);
    this.glow = this.halo(this.hill, '#ff7a2a', 0.4, [0, 0.79, 0.88]);
    const windows = this.halo(this.hill, '#ffae50', 0.3, [0.75, 0.98, 0.42]);
    this.setHalo(windows, 0.4);
    this.mouth = this.mesh('mouth', () => mouthGeo(body.geometry), this.hill);
    // Eyebrows of ichu grass.
    this.brows = this.mesh(
      'brows',
      () => {
        const p = new Part();
        const r = rng(4);
        fringe(p, {
          count: 74,
          rand: r,
          width: 0.013,
          sway: 0.008,
          at: (i) => {
            const s = i % 2 ? 1 : -1;
            const t = (i >> 1) / 37;
            return { p: [s * (0.07 + t * 0.31), 1.43 - 0.085 * t * t + r() * 0.03, 0.735 - t * 0.12], dir: [s * 0.9, 0.35 - 0.9 * t, 0.6], len: 0.12 + r() * 0.06, color: ['#c9a94e', '#a8923c', '#e0c46a'][i % 3]! };
          },
        });
        return p.build();
      },
      this.hill,
    );
    if (visit >= 4) this.hat();
    this.hands = [1, -1].map((s) => {
      const g = this.group(this.root);
      this.mesh(`hand${s}`, () => hand(s), g);
      return g;
    }) as [THREE.Group, THREE.Group];
    for (let i = 0; i < 9; i++) {
      const g = this.group(this.root);
      const k = 0.045 + 0.035 * ((i * 37) % 10) * 0.1;
      this.mesh(`rubble${i % 3}`, () => stoneGeo([1, 0.75, 0.9], i + 3, ['#8a7f78', '#6f665f', '#5f8f3c']), g).scale.setScalar(k);
      this.rubble.push(g);
    }
    this.bowl = this.group(this.root);
    this.mesh('bowl', () => bowlGeo(0.15), this.bowl);
    this.filling = this.mesh('filling', () => fillingGeo(0.15, '#d9a441'), this.bowl);
    this.mist({
      count: 74,
      tint: '#b9c4ee',
      spread: 1.7,
      size: 0.62,
      band: 1.62,
      home: (r, i) => {
        const a = r() * 6.28;
        if (i % 4 === 0) return [Math.sin(a) * 0.62, 1.55 + r() * 0.14, Math.cos(a) * 0.55 - 0.12];
        const y = 0.1 + r() * 2.1;
        const R = lerp(1.15, 0.2, y / 2.3);
        return [Math.sin(a) * R, y, Math.cos(a) * R];
      },
    });
    this.voice.position.set(0, 2.65, 0.1);
  }

  /** The chullo a child in the valley knitted for him. It fits the very top. */
  private hat(): void {
    const h = this.group(this.hill, 0.065, 2.13, -0.13);
    h.rotation.set(-0.08, 0, -0.12);
    this.mesh(
      'chullo',
      () => {
        const p = new Part()
          .add(lathe([[0.215, -0.05], [0.21, 0.02], [0.17, 0.13], [0.09, 0.24], [0.02, 0.3], [0.001, 0.31]], { segs: 30 }), { strip: 'chullo', repeat: 1, grain: 'wool' })
          .add(new THREE.TorusGeometry(0.212, 0.022, 8, 30), { color: DYE.marigold, grain: 'wool', rot: [Math.PI / 2, 0, 0], pos: [0, -0.05, 0] })
          .add(ball(0.055, 10), { color: DYE.magenta, grain: 'wool', pos: [0, 0.34, 0] });
        for (const s of [-1, 1]) {
          p.add(ball(0.09, 12), { color: DYE.cochineal, grain: 'wool', scale: [0.25, 1.1, 0.8], pos: [s * 0.22, -0.13, 0] });
          p.add(tube([[s * 0.23, -0.2, 0], [s * 0.26, -0.3, 0.03], [s * 0.25, -0.4, 0.04]], 0.012), { color: DYE.cream, grain: 'wool', sway: 0.008 });
          p.add(ball(0.03, 8), { color: DYE.marigold, grain: 'wool', pos: [s * 0.25, -0.42, 0.04], sway: 0.008 });
        }
        return p.build();
      },
      h,
    );
  }

  protected override pose(p: Pose): void {
    const m = p.mood;
    const ph = (p.stride / 0.5) * Math.PI;
    const w = p.walk;
    // He walks the way a wardrobe does: weight onto one corner, swing, weight onto the other.
    const sway = Math.sin(ph) * w;
    const rumble = Math.max(m.delighted, m.surprised) * 0.012;
    const breath = Math.sin(p.t * 0.7);
    this.hill.rotation.set(
      0.05 * w + 0.05 * p.eat - 0.09 * m.surprised + 0.1 * m.moved + 0.012 * breath,
      0.16 * Math.sin(ph + 0.5) * w,
      -0.085 * sway + 0.12 * m.puzzled + 0.05 * m.happy * Math.sin(p.reactT * 3),
    );
    this.hill.position.set(
      rumble * Math.sin(p.t * 47),
      Math.abs(Math.cos(ph)) * -0.02 * w + 0.05 * Math.abs(sway) - 0.2 * smooth(0, 1, p.sit) + 0.06 * m.delighted * Math.abs(Math.sin(p.reactT * 6)) - 0.05 * p.leaving,
      rumble * Math.cos(p.t * 41),
    );
    const g = 1 + 0.008 * breath;
    this.hill.scale.set(1 + 0.03 * p.sit, g - 0.02 * p.sit + 0.05 * m.surprised, 1 + 0.03 * p.sit);
    this.brows.position.y = 0.05 * m.surprised + 0.025 * m.delighted - 0.02 * m.moved;
    this.setEyes(Math.max(m.happy, m.delighted, m.moved), p.blink, m.surprised);

    const bite = (p.eatT / 2.1) % 1;
    const up = smooth(0.15, 0.45, bite) * (1 - smooth(0.65, 0.92, bite));
    this.setHalo(this.glow, (0.25 + 0.75 * p.night) * (0.3 + 0.12 * Math.sin(p.t * 3) + 1.3 * p.eat * bump((bite - 0.35) / 0.6) + 0.6 * m.delighted));

    this.mouth.position.y = MOUTH;
    this.mouth.scale.set(1 - 0.35 * m.surprised, 1 + 1.3 * p.eat * bump((bite - 0.35) / 0.6) + 1.2 * m.delighted + 1.7 * m.surprised, 1);
    for (const i of [0, 1] as const) {
      const s = i === 0 ? 1 : -1;
      const h = this.hands[i];
      const drift = 0.03 * Math.sin(p.t * 1.1 + i * 2);
      const f = Math.sin(ph + (i ? Math.PI : 0)) * w;
      v.set(s * 1.12, 0.62 + drift - 0.15 * p.sit, 0.42 + 0.22 * f);
      v.lerp(tmpB.set(s * 0.2, lerp(0.56, 0.72, up), lerp(1.24, 1.14, up)), p.eat);
      v.lerp(tmpB.set(s * 0.98, 1.6 + 0.12 * Math.sin(p.reactT * 9 + i), 0.55), m.delighted);
      v.lerp(tmpB.set(s * 0.62, 1.1, 0.95), m.surprised);
      if (i === 1) v.lerp(tmpB.set(-0.24, 0.55, 1.12), m.puzzled);
      v.lerp(tmpB.set(s * 0.17, 0.5, 1.1), m.moved);
      if (i === 1) v.lerp(tmpB.set(-1.02 + 0.12 * Math.sin(p.t * 5), 1.55, 0.6), p.wave);
      h.position.copy(v);
      h.rotation.set(-0.15 - 0.9 * Math.max(m.delighted, i ? p.wave : 0) - 0.5 * m.surprised, -s * (0.2 + 0.9 * p.eat), s * (0.1 + 1.0 * p.eat));
    }
    this.bowl.visible = p.eat > 0.05;
    this.bowl.position.set(0, lerp(0.5, 0.71, up), lerp(1.26, 1.13, up));
    this.bowl.rotation.x = -0.75 * up;
    this.bowl.scale.setScalar(smooth(0.05, 0.5, p.eat));
    this.filling.position.y = lerp(0.04, 0.095, p.bowl);
    this.filling.scale.setScalar(lerp(0.5, 0.96, p.bowl));

    this.rubble.forEach((r, i) => {
      const a = i * 0.7 + 0.35;
      const hop = Math.abs(Math.sin(ph * 1.5 + i * 1.9)) * 0.13 * w + rumble * 9 * Math.abs(Math.sin(p.t * 13 + i));
      const R = 1.2 + 0.12 * Math.sin(i * 5);
      r.position.set(Math.sin(a) * R, 0.03 + hop, Math.cos(a) * R - 0.25 * w);
      r.rotation.set(ph * 0.8 + i, i, ph * 0.5);
    });
  }
}
const tmpB = new THREE.Vector3();
