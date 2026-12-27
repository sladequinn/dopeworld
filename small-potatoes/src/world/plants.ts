import * as THREE from 'three';
import { rng, TAU, type Rng } from '../core/math';
import { HERBS, TUBERS, type PlantStyle } from '../content';
import { at, beam, merge, paint } from './geo';
import { surf } from './materials';

export const leafMat = surf({ kind: 'leaf', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, wind: 0.09, thin: true, roughness: 0.75, scale: 1.4 });
/** For foliage merged in world space, where height above the origin says nothing about how far a stem can bend. */
export const stillLeaf = surf({ kind: 'leaf', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, thin: true, roughness: 0.78, scale: 1.2 });
const UP = new THREE.Vector3(0, 1, 0);

/** Folded, arching leaf lying along +Z from the origin. */
export function leaf(len: number, w: number, curl = 0.35, fold = 0.25): THREE.BufferGeometry {
  const rows = [0, 0.28, 0.62, 1];
  const wide = [0.05, 0.92, 0.8, 0];
  const pos: number[] = [];
  const idx: number[] = [];
  rows.forEach((t, i) => {
    const y = Math.sin(t * 1.9) * curl * len * 0.55 - t * t * curl * len * 0.5;
    const hw = wide[i]! * w * 0.5;
    pos.push(-hw, y + hw * fold, t * len, 0, y, t * len, hw, y + hw * fold, t * len);
    if (i < 3) {
      const a = i * 3;
      idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The same leaf for close-ups: a rounded outline, a slight ripple, and uv.x running edge to edge. */
function fineLeaf(len: number, w: number, curl = 0.35, fold = 0.25): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 6, 10);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) * 2;
    const t = 0.5 - p.getY(i);
    const hw = Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.015) ** 0.72) ** 0.7 * w * 0.5;
    const y = Math.sin(t * 1.9) * curl * len * 0.55 - t * t * curl * len * 0.5;
    p.setXYZ(i, s * hw, y + Math.abs(s) ** 1.5 * hw * fold + Math.sin(t * 17 + s * 2) * s * s * len * 0.02, t * len);
  }
  g.computeVertexNormals();
  return g;
}

function flower(petals: number, r: number, color: string, eye: string, petal = leaf): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < petals; i++) out.push(paint(at(petal(r, r * 0.95, 0.3), 0, 0, 0, (i / petals) * TAU, -0.35), color, 0.1));
  out.push(paint(at(new THREE.SphereGeometry(r * 0.27, 6, 4), 0, r * 0.12, 0), eye));
  return merge(out);
}

/** Normals leaned toward the sky and outward, so a clump shades as one soft volume. */
function soften(g: THREE.BufferGeometry, cy: number, k = 0.65): THREE.BufferGeometry {
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const v = new THREE.Vector3();
  const o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    o.set(p.getX(i), (p.getY(i) - cy) * 0.8 + 0.12, p.getZ(i)).normalize();
    v.fromBufferAttribute(n, i);
    if (v.dot(o) < 0) v.negate();
    v.lerp(o, k).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function shade(g: THREE.BufferGeometry, h: number): THREE.BufferGeometry {
  const p = g.attributes.position!;
  const c = g.attributes.color!;
  for (let i = 0; i < p.count; i++) {
    const k = 0.5 + 0.62 * Math.min(1, Math.max(0, p.getY(i) / h));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

export function plantGeo(style: PlantStyle, leafC: string, flowerC: string, seed: number, mature: boolean, close = false): THREE.BufferGeometry {
  const r: Rng = rng(seed);
  const g: THREE.BufferGeometry[] = [];
  const tint = (v = 0.3) => new THREE.Color(leafC).multiplyScalar(1 - v / 2 + r() * v).lerp(new THREE.Color(0xb9c25a), r() * 0.16);
  const put = (geo: THREE.BufferGeometry, x: number, y: number, z: number, ry: number, rx: number, c: THREE.ColorRepresentation) => {
    const m = paint(at(geo, x, y, z, ry, rx), c, 0.12);
    if (close && geo.type === 'PlaneGeometry') {
      const col = m.attributes.color!;
      const uv = m.attributes.uv!;
      for (let i = 0; i < col.count; i++) {
        const d = Math.abs(uv.getX(i) - 0.5) * 2;
        const v = d < 0.05 ? 1.45 : 1.02 - d * 0.16;
        col.setXYZ(i, col.getX(i) * v, col.getY(i) * v, col.getZ(i) * v);
      }
    }
    g.push(m);
  };
  const blade = close ? fineLeaf : leaf;
  let H = 0.45;
  if (style === 'potato') {
    H = 0.5;
    const stems = 6;
    for (let s = 0; s < stems; s++) {
      const a = (s / stems) * TAU + r() * 0.5;
      const lean = 0.10 + r() * 0.12;
      const h = 0.32 + r() * 0.16;
      const tip = new THREE.Vector3(Math.cos(a) * lean * 1.6, h, Math.sin(a) * lean * 1.6);
      g.push(paint(beam(new THREE.Vector3(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03), tip, 0.012, 0.007, { sides: 4, bow: 0.1, seed: s }), 0x5f7a3a));
      for (let k = 0; k < 6; k++) {
        const t = 0.3 + (k / 6) * 0.7;
        const la = a + k * 2.2 + r();
        put(blade(0.15 + r() * 0.06, 0.095 + r() * 0.03, 0.5), tip.x * t, h * t, tip.z * t, la, -0.15 - r() * 0.35, tint());
      }
      if (mature && s % 2 === 0) {
        for (let k = 0; k < 3; k++) g.push(at(flower(5, 0.05, flowerC, '#f0b52e', blade), tip.x + (r() - 0.5) * 0.1, h + 0.05 + r() * 0.05, tip.z + (r() - 0.5) * 0.1, r() * 6, r() * 0.6));
      }
    }
  } else if (style === 'vine') {
    H = 0.22;
    for (let s = 0; s < 7; s++) {
      const a = (s / 7) * TAU + r() * 0.5;
      const l = 0.3 + r() * 0.2;
      for (let k = 0; k < 5; k++) {
        const t = (k + 0.6) / 5;
        put(blade(0.15, 0.17, 0.35), Math.cos(a) * l * t, 0.07 + Math.sin(t * 2.6) * 0.09, Math.sin(a) * l * t, -a + Math.PI / 2 + (r() - 0.5) * 1.6, -0.2 - r() * 0.3, tint());
      }
      if (mature && s % 3 === 0) g.push(at(flower(5, 0.06, flowerC, '#7a3f8f', blade), Math.cos(a) * l * 0.7, 0.19, Math.sin(a) * l * 0.7, 0, 0.5));
    }
  } else if (style === 'clover') {
    H = 0.3;
    for (let s = 0; s < 22; s++) {
      const a = s * 2.4;
      const q = Math.sqrt(s / 22) * 0.27;
      const h = 0.13 + (1 - q * 2.4) * 0.17 + r() * 0.05;
      const x = Math.cos(a) * q;
      const z = Math.sin(a) * q;
      g.push(paint(beam(new THREE.Vector3(x * 0.3, 0, z * 0.3), new THREE.Vector3(x, h, z), 0.006, 0.005, { sides: 3 }), 0xb0605a));
      const c = tint();
      for (let k = 0; k < 3; k++) put(blade(0.065, 0.075, 0.3), x, h, z, (k / 3) * TAU + a, 0.05, c);
      if (mature && s % 5 === 0) g.push(at(flower(5, 0.04, flowerC, '#d98a1f', blade), x, h + 0.06, z));
    }
  } else if (style === 'succulent') {
    H = 0.3;
    for (let s = 0; s < 30; s++) {
      const a = s * 2.4;
      const q = Math.sqrt(s / 30) * 0.25;
      const h = 0.09 + (1 - q * 2.6) * 0.2 + r() * 0.03;
      put(blade(0.12, 0.12, 0.15, 0.1), Math.cos(a) * q, h, Math.sin(a) * q, -a + Math.PI / 2, -0.25 - r() * 0.3, tint(0.2));
      if (mature && s % 7 === 2) g.push(at(flower(5, 0.028, flowerC, '#c07a1f', blade), Math.cos(a) * q, h + 0.08, Math.sin(a) * q));
    }
  } else if (style === 'climber') {
    H = 0.75;
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * TAU;
      g.push(paint(beam(new THREE.Vector3(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17), new THREE.Vector3(0, 0.82, 0), 0.013, 0.01, { sides: 5, seed: s }), 0x8d6a42));
    }
    for (let s = 0; s < 42; s++) {
      const a = s * 2.4;
      const h = 0.05 + (s / 42) * 0.7;
      const q = 0.18 * (1 - h) + 0.03 + r() * 0.03;
      put(blade(0.085, 0.105, 0.2), Math.cos(a) * q, h, Math.sin(a) * q, -a + Math.PI / 2, 0.35 + r() * 0.4, tint());
      if (mature && s % 5 === 1) {
        g.push(paint(at(new THREE.ConeGeometry(0.022, 0.09, 6), Math.cos(a) * (q + 0.05), h, Math.sin(a) * (q + 0.05), -a + Math.PI / 2, -1.9), flowerC, 0.2));
      }
    }
  } else if (style === 'mint') {
    H = 0.42;
    for (let s = 0; s < 11; s++) {
      const a = s * 2.4;
      const q = 0.03 + (s / 11) * 0.13;
      const h = 0.26 + r() * 0.16;
      const x = Math.cos(a) * q;
      const z = Math.sin(a) * q;
      g.push(paint(beam(new THREE.Vector3(x * 0.4, 0, z * 0.4), new THREE.Vector3(x, h, z), 0.007, 0.004, { sides: 3 }), 0x7b7048));
      for (let k = 0; k < 7; k++) for (const o of [0, Math.PI]) put(blade(0.055, 0.034, 0.25), x * (0.4 + (k / 7) * 0.6), h * ((k + 1) / 7), z * (0.4 + (k / 7) * 0.6), k * 1.57 + o + a, -0.35, tint());
      if (mature) g.push(paint(at(new THREE.SphereGeometry(0.018, 5, 4), x, h + 0.015, z, 0, 0, 0, [1, 1.6, 1]), flowerC));
    }
  } else if (style === 'fern') {
    H = 0.6;
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * TAU + r();
      const h = 0.4 + r() * 0.2;
      const x = Math.cos(a) * 0.12;
      const z = Math.sin(a) * 0.12;
      g.push(paint(beam(new THREE.Vector3(0, 0, 0), new THREE.Vector3(x, h, z), 0.01, 0.005, { sides: 4 }), 0x5f7a3a));
      for (let k = 0; k < 9; k++) {
        const t = 0.25 + (k / 9) * 0.75;
        for (const o of [-1, 1]) put(blade(0.15 * (1.2 - t * 0.6), 0.026, 0.4), x * t, h * t, z * t, a + o * 1.15 + k * 0.5, -0.45, tint());
      }
      if (mature && s % 2 === 0) g.push(paint(at(new THREE.ConeGeometry(0.02, 0.05, 6), x, h + 0.03, z, 0, Math.PI), flowerC));
    }
  } else if (style === 'grass') {
    H = 0.6;
    for (let s = 0; s < 40; s++) {
      const a = s * 2.4;
      put(blade(0.5 + r() * 0.2, 0.022, 0.75, 0.6), Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05, -a + Math.PI / 2, -0.95 - r() * 0.35, tint(0.4));
    }
  } else {
    H = 0.32;
    for (let s = 0; s < 20; s++) {
      const a = s * 2.4;
      const q = Math.sqrt(s / 20) * 0.2;
      const h = 0.17 + r() * 0.13;
      const x = Math.cos(a) * q;
      const z = Math.sin(a) * q;
      g.push(paint(beam(new THREE.Vector3(x * 0.4, 0, z * 0.4), new THREE.Vector3(x, h, z), 0.005, 0.004, { sides: 3 }), 0x6f9a4a));
      for (let k = 0; k < 5; k++) put(blade(0.07, 0.014, 0.4), x * (0.4 + (k / 5) * 0.5), h * (0.2 + k * 0.14), z * (0.4 + (k / 5) * 0.5), k * 2.1 + a, -0.5, tint());
      if (mature) g.push(at(flower(8, 0.034, flowerC, '#f0b52e', blade), x, h + 0.005, z, r() * 6, (r() - 0.5) * 0.4));
    }
  }
  const m = merge(g);
  soften(m, H * 0.35);
  return shade(m, H);
}

export const CROP_PLANTS = [...TUBERS, ...HERBS].map((c) => ({ id: c.id, style: c.plant, leaf: c.leaf, flower: c.flower }));

/** A twisted queñua (Polylepis) with papery red bark, the tree that lives higher than any other. */
export function quenua(seed: number): { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry } {
  const r = rng(seed);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const tips: { p: THREE.Vector3; s: number }[] = [];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
    const to = from.clone().addScaledVector(dir, len);
    wood.push(paint(beam(from, to, rad, rad * 0.68, { bow: 0.12, seed: Math.floor(r() * 99), sides: depth > 1 ? 9 : 6 }), depth % 2 ? 0x9a5136 : 0xb0694a, 0.5, seed));
    if (depth === 0) {
      tips.push({ p: to, s: 0.55 + r() * 0.35 });
      return;
    }
    const n = depth === 3 ? 2 : 2 + (r() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r() * 1.5;
      const d = dir.clone().multiplyScalar(0.7).add(new THREE.Vector3(Math.cos(a) * 0.75, 0.28 + r() * 0.3, Math.sin(a) * 0.75)).normalize();
      grow(to, d, len * (0.66 + r() * 0.2), rad * 0.66, depth - 1);
    }
  };
  grow(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).normalize(), 1.15, 0.2, 3);
  for (const t of tips) {
    const n = 85;
    const clump: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1;
      const a = r() * TAU;
      const q = Math.sqrt(1 - u * u);
      const d = new THREE.Vector3(Math.cos(a) * q, u * 0.62, Math.sin(a) * q);
      const c = new THREE.Color(0x4f6b34).lerp(new THREE.Color(0x92a350), r() * 0.8).multiplyScalar(0.62 + (u * 0.5 + 0.5) * 0.5);
      clump.push(paint(at(leaf(0.17 + r() * 0.06, 0.085, 0.4), d.x * t.s, d.y * t.s, d.z * t.s, a, -u * 0.8 + (r() - 0.5)), c));
    }
    const g = merge(clump);
    const p = g.attributes.position!;
    const nn = g.attributes.normal!;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i) * 1.3 + 0.1, p.getZ(i)).normalize();
      nn.setXYZ(i, v.x, v.y, v.z);
    }
    leaves.push(g.translate(t.p.x, t.p.y, t.p.z));
  }
  return { wood: merge(wood), leaves: merge(leaves) };
}

export function grassTuft(seed: number, tall: boolean): THREE.BufferGeometry {
  const r = rng(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const n = tall ? 11 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r();
    const h = tall ? 0.24 + r() * 0.2 : 0.055 + r() * 0.085;
    const lean = tall ? 0.11 + r() * 0.13 : 0.03 + r() * 0.05;
    const w = tall ? 0.0075 : 0.008;
    const bx = Math.cos(a) * (tall ? 0.05 : 0.07) * r();
    const bz = Math.sin(a) * (tall ? 0.05 : 0.07) * r();
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz * w;
    const pz = dx * w;
    const mid = [bx + dx * lean * 0.35, h * 0.62, bz + dz * lean * 0.35] as const;
    const tip = [bx + dx * lean, h, bz + dz * lean] as const;
    const v = [[bx - px, 0, bz - pz], [bx + px, 0, bz + pz], [mid[0] - px * 0.8, mid[1], mid[2] - pz * 0.8], [mid[0] + px * 0.8, mid[1], mid[2] + pz * 0.8], [...tip]] as number[][];
    for (const t of [0, 1, 2, 1, 3, 2, 2, 3, 4]) {
      pos.push(...v[t]!);
      const k = t < 2 ? 0.55 : t < 4 ? 0.95 : 1.25;
      col.push(k, k, k);
      const q = new THREE.Vector3(dx * 0.35, 1, dz * 0.35).normalize().lerp(UP, 0.3);
      nor.push(q.x, q.y, q.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A small clump of open five-petalled flowers, cheap enough to cover every terrace. */
export function flowerClump(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [grassTuft(seed, false).scale(1.2, 1.3, 1.2)];
  const green = new THREE.Color(0x5d8a34);
  {
    const c = parts[0]!.attributes.color!;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * green.r, c.getY(i) * green.g, c.getZ(i) * green.b);
  }
  for (let k = 0; k < 5; k++) {
    const a = r() * TAU;
    const q = r() * 0.13;
    const h = 0.14 + r() * 0.13;
    const x = Math.cos(a) * q;
    const z = Math.sin(a) * q;
    const pos: number[] = [];
    const col: number[] = [];
    const tri = (p: number[][], c: number[]) => p.forEach((v) => { pos.push(...v); col.push(...c); });
    tri([[x - 0.004, 0, z], [x + 0.004, 0, z], [x, h, z]], [0.1, 0.2, 0.04]);
    const R = 0.026 + r() * 0.012;
    const t = r() * TAU;
    for (let i = 0; i < 5; i++) {
      const b = t + (i / 5) * TAU;
      const p = (d: number, o: number, y: number) => [x + Math.cos(b + o) * d, h + y, z + Math.sin(b + o) * d];
      tri([[x, h, z], p(R * 0.8, 0.5, R * 0.3), p(R * 1.25, 0, R * 0.25)], [1, 1, 1]);
      tri([[x, h, z], p(R * 1.25, 0, R * 0.25), p(R * 0.8, -0.5, R * 0.3)], [0.86, 0.86, 0.86]);
    }
    for (let i = 0; i < 4; i++) tri([[x, h + 0.008, z], [x + Math.cos(i * 1.57 + 1.57) * R * 0.32, h + 0.006, z + Math.sin(i * 1.57 + 1.57) * R * 0.32], [x + Math.cos(i * 1.57) * R * 0.32, h + 0.006, z + Math.sin(i * 1.57) * R * 0.32]], [0.9, 0.5, 0.05]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    parts.push(g);
  }
  return merge(parts);
}
