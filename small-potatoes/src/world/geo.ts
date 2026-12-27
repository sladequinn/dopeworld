import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise2, type Rng } from '../core/math';

const tmpC = new THREE.Color();

export function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, vary = 0, seed = 1): THREE.BufferGeometry {
  tmpC.set(color);
  const p = g.attributes.position!;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = vary ? 1 + (noise2(p.getX(i) * 3 + 40, p.getZ(i) * 3 + p.getY(i) * 2 + 40, seed) - 0.5) * vary : 1;
    c[i * 3] = tmpC.r * k;
    c[i * 3 + 1] = tmpC.g * k;
    c[i * 3 + 2] = tmpC.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Soft box: corners rounded and faces gently pillowed. `seg` 2 gives 48 triangles. */
export function softBox(w: number, h: number, d: number, round = 0.25, seg = 2, wobble = 0, seed = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(2);
    s.copy(v).normalize();
    const cube = v.clone();
    cube.x = Math.sign(v.x) * Math.abs(v.x) ** 0.8;
    cube.y = Math.sign(v.y) * Math.abs(v.y) ** 0.8;
    cube.z = Math.sign(v.z) * Math.abs(v.z) ** 0.8;
    const k = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
    cube.lerp(s.clone().multiplyScalar(k * 1.28), round);
    const nn = new THREE.Vector3(v.x ** 3, v.y ** 3, v.z ** 3).lerp(s, 0.35).normalize();
    if (wobble) {
      const q = noise2(v.x * 1.4 + seed * 9.1, v.y * 1.4 + v.z * 2.3 + seed * 3.3, seed) - 0.5;
      cube.addScaledVector(nn, q * wobble);
    }
    p.setXYZ(i, cube.x * w * 0.5, cube.y * h * 0.5, cube.z * d * 0.5);
    nn.set(nn.x / w, nn.y / h, nn.z / d).normalize();
    n.setXYZ(i, nn.x, nn.y, nn.z);
  }
  return g;
}

/** Tapered, slightly bowed timber from a to b. UVs are in metres so grain stays the same size. */
export function beam(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1 = r0, opts: { sides?: number; bow?: number; seed?: number; flat?: number } = {}): THREE.BufferGeometry {
  const { sides = 7, bow = 0.02, seed = 1, flat = 1 } = opts;
  const len = a.distanceTo(b);
  const segs = Math.max(2, Math.ceil(len / 0.6));
  const dir = b.clone().sub(a).normalize();
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const sx = new THREE.Vector3().crossVectors(up, dir).normalize();
  const sy = new THREE.Vector3().crossVectors(dir, sx).normalize();
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    c.lerpVectors(a, b, t);
    const bo = Math.sin(t * Math.PI) * bow * len;
    c.addScaledVector(sy, bo * (noise2(seed * 3.1, 1.5, 3) - 0.3)).addScaledVector(sx, bo * (noise2(seed * 5.7, 8.5, 4) - 0.5) * 2);
    for (let j = 0; j <= sides; j++) {
      const an = (j / sides) * Math.PI * 2;
      const r = (r0 + (r1 - r0) * t) * (1 + (noise2(Math.cos(an) * 1.3 + seed * 7, Math.sin(an) * 1.3 + t * len * 1.2, seed) - 0.5) * 0.24);
      n.set(0, 0, 0).addScaledVector(sx, Math.cos(an)).addScaledVector(sy, Math.sin(an) * flat);
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r);
      n.set(0, 0, 0).addScaledVector(sx, Math.cos(an) * flat).addScaledVector(sy, Math.sin(an)).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(t * len + seed * 0.7, (j / sides) * r0 * 6.3 + seed * 0.31);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < segs; i++) for (let j = 0; j < sides; j++) {
    const k = i * row + j;
    idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
  }
  for (const end of [0, segs]) {
    const base = pos.length / 3;
    c.lerpVectors(a, b, end / segs);
    pos.push(c.x, c.y, c.z);
    const s = end ? 1 : -1;
    nor.push(dir.x * s, dir.y * s, dir.z * s);
    uv.push(0, 0);
    for (let j = 0; j <= sides; j++) {
      const k = (end * row + j) * 3;
      pos.push(pos[k]!, pos[k + 1]!, pos[k + 2]!);
      nor.push(dir.x * s, dir.y * s, dir.z * s);
      uv.push(Math.cos((j / sides) * 6.28) * 0.02, Math.sin((j / sides) * 6.28) * r0 * 3);
    }
    for (let j = 0; j < sides; j++) {
      if (end) idx.push(base, base + 1 + j, base + 2 + j);
      else idx.push(base, base + 2 + j, base + 1 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Plank centred at the origin, long axis X, uv in metres. */
export function plank(l: number, t: number, w: number, seed = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(l, t, w, Math.max(1, Math.round(l / 0.7)), 1, 1);
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const uv = g.attributes.uv!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const q = (noise2(x * 1.1 + seed * 5, seed * 2.3, 2) - 0.5) * 2;
    uv.setXY(i, x + seed * 1.7, p.getZ(i) + p.getY(i) * 1.3 + seed * 0.37);
    p.setY(i, p.getY(i) + q * t * 0.18);
    p.setZ(i, p.getZ(i) * (1 + q * 0.05));
    const v = new THREE.Vector3(n.getX(i), n.getY(i) + Math.sign(p.getY(i)) * 0.15, n.getZ(i) + Math.sign(p.getZ(i)) * 0.25).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export function lathe(points: [number, number][], seg = 18, wobble = 0, seed = 0): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const pts = curve.getPoints(Math.max(6, points.length * 3));
  for (const q of pts) q.x = Math.max(0.0001, q.x);
  // LatheGeometry faces outward only when the profile climbs, so a profile written top-down is turned round.
  let climb = 0;
  for (let i = 1; i < pts.length; i++) climb += (pts[i]!.x + pts[i - 1]!.x) * (pts[i]!.y - pts[i - 1]!.y);
  if (climb < 0) pts.reverse();
  const g = new THREE.LatheGeometry(pts, seg);
  if (wobble) {
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const k = 1 + (noise2(Math.cos(a) + 5 + seed, Math.sin(a) + y * 2 + 5, seed) - 0.5) * wobble;
      p.setXYZ(i, x * k, y, z * k);
    }
    g.computeVertexNormals();
  }
  return g;
}

export function blob(r: number, detail = 2, wobble = 0.2, freq = 1.4, seed = 0): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(r, detail);
  const p = src.attributes.position!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const u = v.clone().normalize();
    const k = 1 + (noise2(u.x * freq + 20 + seed * 3, u.y * freq + u.z * freq * 1.7 + 20, seed) - 0.5) * 2 * wobble;
    v.multiplyScalar(k);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return smoothNormals(src);
}

/** Smooth shading for non-indexed geometry: average normals over shared positions. */
export function smoothNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeVertexNormals();
  const p = g.attributes.position!;
  const n = g.attributes.normal!;
  const map = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const v = map.get(k) ?? new THREE.Vector3();
    v.x += n.getX(i);
    v.y += n.getY(i);
    v.z += n.getZ(i);
    map.set(k, v);
  }
  for (const v of map.values()) v.normalize();
  for (let i = 0; i < p.count; i++) {
    const v = map.get(key(i))!;
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export function tube(points: THREE.Vector3[], r: number, seg = 16, sides = 6): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, r, sides);
}

export const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s: number | [number, number, number] = 1) => {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
  );
  return g.applyMatrix4(m);
};

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const anyColor = list.some((g) => g.attributes.color);
  const norm = list.map((g) => {
    const q = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) q.deleteAttribute(k);
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position!.count * 2), 2));
    if (anyColor && !q.attributes.color) paint(q, 0xffffff);
    return q;
  });
  const m = mergeGeometries(norm);
  if (!m) throw new Error('merge failed');
  return m;
}

/** Collects static geometry per material and emits one mesh for each. */
export class Builder {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(mat: THREE.Material, g: THREE.BufferGeometry, color?: THREE.ColorRepresentation, vary = 0.25): this {
    if (color !== undefined) paint(g, color, vary, this.parts.size + (this.parts.get(mat)?.length ?? 0));
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
    return this;
  }
  build(parent: THREE.Object3D, cast = true): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [mat, list] of this.parts) {
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      parent.add(mesh);
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

export const jitter = (r: Rng, a: number) => (r() - 0.5) * 2 * a;
