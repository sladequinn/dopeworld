import * as THREE from 'three';
import type { V3 } from './util';
import { clamp, smooth } from './util';

export interface BoneDef {
  name: string;
  parent: string | null;
  at: V3;
}

/** How a vertex is shaded. Stored in `aFur.w`. */
export const MAT = { fur: 0, plain: 1, eye: 2, textile: 3, sheen: 4, blur: 5 } as const;

export interface Style {
  /** Names the part so a species can paint it per seed. */
  tag: string;
  color?: V3;
  rough?: number;
  mat?: number;
  fur?: number;
  soft?: number;
  alpha?: number;
}

/** A soft capsule with a radius at each end. Two bones share it along its length. */
interface Prim {
  a: V3;
  b: V3;
  ra: number;
  rb: number;
  k: number;
  bone: number;
  bone2: number;
  scale: V3;
  cut: boolean;
}

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/**
 * Builds one skinned geometry out of a blended body plus hand-placed parts.
 * The body is a signed distance field, which gives sculpted, seamless forms.
 */
export class Sculpt {
  readonly bones: BoneDef[];
  private readonly boneIndex = new Map<string, number>();
  private readonly prims: Prim[] = [];
  private bump: ((x: number, y: number, z: number) => number) | null = null;

  /** Thins out hand-placed parts for the distant version. */
  coarse = false;
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly fur: number[] = [];
  readonly tag: string[] = [];
  readonly si: number[] = [];
  readonly sw: number[] = [];
  readonly idx: number[] = [];

  constructor(bones: BoneDef[]) {
    this.bones = bones;
    bones.forEach((b, i) => this.boneIndex.set(b.name, i));
  }

  bone(name: string): number {
    const i = this.boneIndex.get(name);
    if (i === undefined) throw new Error(`Unknown bone ${name}`);
    return i;
  }

  at(name: string): V3 {
    return (this.bones[this.bone(name)] as BoneDef).at;
  }

  // ---- body field -------------------------------------------------------

  limb(
    bone: string,
    a: V3,
    b: V3,
    ra: number,
    rb: number,
    o: { k?: number; to?: string; scale?: V3; cut?: boolean } = {},
  ): this {
    const s = o.scale ?? [1, 1, 1];
    this.prims.push({
      a,
      b: [(b[0] - a[0]) / s[0], (b[1] - a[1]) / s[1], (b[2] - a[2]) / s[2]],
      ra,
      rb,
      k: o.k ?? 0.06,
      bone: this.bone(bone),
      bone2: this.bone(o.to ?? bone),
      scale: s,
      cut: o.cut ?? false,
    });
    return this;
  }

  blob(bone: string, at: V3, r: number, o: { k?: number; scale?: V3; cut?: boolean } = {}): this {
    return this.limb(bone, at, at, r, r, o);
  }

  /** Surface relief added to the whole body, in metres. */
  relief(fn: (x: number, y: number, z: number) => number): this {
    this.bump = fn;
    return this;
  }

  private primDist(p: Prim, x: number, y: number, z: number): number {
    const s = p.scale;
    const qx = (x - p.a[0]) / s[0];
    const qy = (y - p.a[1]) / s[1];
    const qz = (z - p.a[2]) / s[2];
    const [bx, by, bz] = p.b;
    const bb = bx * bx + by * by + bz * bz;
    const t = bb > 1e-9 ? clamp((qx * bx + qy * by + qz * bz) / bb, 0, 1) : 0;
    const dx = qx - bx * t;
    const dy = qy - by * t;
    const dz = qz - bz * t;
    return (
      (Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.ra + (p.rb - p.ra) * t)) *
      Math.min(s[0], s[1], s[2])
    );
  }

  sdf(x: number, y: number, z: number, detail = true): number {
    let d = 10;
    for (const p of this.prims) {
      const e = this.primDist(p, x, y, z);
      d = p.cut ? -smin(-d, e, p.k) : smin(d, e, p.k);
    }
    return detail && this.bump && Math.abs(d) < 0.1 ? d - this.bump(x, y, z) : d;
  }

  normalAt(x: number, y: number, z: number, e = 0.004): V3 {
    const dx = this.sdf(x + e, y, z) - this.sdf(x - e, y, z);
    const dy = this.sdf(x, y + e, z) - this.sdf(x, y - e, z);
    const dz = this.sdf(x, y, z + e) - this.sdf(x, y, z - e);
    const l = Math.hypot(dx, dy, dz) || 1;
    return [dx / l, dy / l, dz / l];
  }

  /** Walks out from `from` along `dir` to the body surface, then `lift` further. */
  project(from: V3, dir: V3, lift = 0): V3 {
    const l = Math.hypot(...dir) || 1;
    const d: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
    let t = 0;
    for (let i = 0; i < 60; i++) {
      const v = this.sdf(from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t) - lift;
      if (v > -0.0005) break;
      t += Math.max(-v * 0.8, 0.0008);
    }
    return [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
  }

  weightsAt(x: number, y: number, z: number, soft: number): [number[], number[]] {
    const acc = new Map<number, number>();
    const ds = this.prims.map((p) => (p.cut ? 9 : this.primDist(p, x, y, z)));
    const m = Math.min(...ds);
    this.prims.forEach((p, i) => {
      if (p.cut) return;
      const w = Math.exp(-((ds[i] as number) - m) / soft);
      if (w < 0.01) return;
      let t = 0;
      if (p.bone !== p.bone2) {
        const qx = (x - p.a[0]) / p.scale[0];
        const qy = (y - p.a[1]) / p.scale[1];
        const qz = (z - p.a[2]) / p.scale[2];
        const [bx, by, bz] = p.b;
        const raw = (qx * bx + qy * by + qz * bz) / (bx * bx + by * by + bz * bz);
        t = smooth(0, 1, raw);
      }
      acc.set(p.bone, (acc.get(p.bone) ?? 0) + w * (1 - t));
      if (t > 0) acc.set(p.bone2, (acc.get(p.bone2) ?? 0) + w * t);
    });
    const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    while (top.length < 4) top.push([0, 0]);
    const sum = top.reduce((n, e) => n + e[1], 0) || 1;
    return [top.map((e) => e[0]), top.map((e) => e[1] / sum)];
  }

  /**
   * Turns the field into triangles with surface nets. `step` gives the cell size
   * along each axis, so faces get small cells and flanks get large ones.
   */
  skin(
    min: V3,
    max: V3,
    step: { x: (x: number) => number; y: (y: number) => number; z: (z: number) => number },
    style: Style,
    soft = 0.03,
  ): this {
    const ys = axis(min[1], max[1], step.y);
    const zs = axis(min[2], max[2], step.z);
    const half = axis(0, max[0], step.x);
    const xs = [...half.slice(1).map((v) => -v).reverse(), ...half];
    const [nx, ny, nz] = [xs.length, ys.length, zs.length];
    const f = new Float32Array(nx * ny * nz);
    const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++)
          f[at(i, j, k)] = this.sdf(xs[i] as number, ys[j] as number, zs[k] as number, false);

    const vert = new Int32Array(nx * ny * nz).fill(-1);
    const edges: [number, number][] = [
      [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const v: number[] = [];
          let neg = 0;
          for (let c = 0; c < 8; c++) {
            const d = f[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] as number;
            v.push(d);
            if (d < 0) neg++;
          }
          if (neg === 0 || neg === 8) continue;
          let [sx, sy, sz, n] = [0, 0, 0, 0];
          for (const [a, b] of edges) {
            const da = v[a] as number;
            const db = v[b] as number;
            if (da < 0 === db < 0) continue;
            const t = da / (da - db);
            const lx = (c: number) => xs[i + (c & 1)] as number;
            const ly = (c: number) => ys[j + ((c >> 1) & 1)] as number;
            const lz = (c: number) => zs[k + (c >> 2)] as number;
            sx += lx(a) + (lx(b) - lx(a)) * t;
            sy += ly(a) + (ly(b) - ly(a)) * t;
            sz += lz(a) + (lz(b) - lz(a)) * t;
            n++;
          }
          let p: V3 = [sx / n, sy / n, sz / n];
          const start = p;
          const cell = 0.7 * Math.min(xs[i + 1]! - xs[i]!, ys[j + 1]! - ys[j]!, zs[k + 1]! - zs[k]!);
          let nrm = this.normalAt(...p);
          for (let r = 0; r < 3; r++) {
            const d = clamp(this.sdf(...p), -cell, cell);
            // Creases can throw a vertex far away, so none leaves its own cell.
            p = [p[0] - nrm[0] * d, p[1] - nrm[1] * d, p[2] - nrm[2] * d].map((c, a) =>
              clamp(c, start[a]! - cell, start[a]! + cell),
            ) as V3;
            nrm = this.normalAt(...p);
          }
          const [bi, bw] = this.weightsAt(...p, soft);
          vert[at(i, j, k)] = this.push(p, nrm, [0, 0], style, bi, bw);
        }

    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      const q = flip ? [a, d, c, b] : [a, b, c, d];
      if (this.gap(q[0] as number, q[2] as number) < this.gap(q[1] as number, q[3] as number))
        this.idx.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
      else this.idx.push(q[1]!, q[2]!, q[3]!, q[1]!, q[3]!, q[0]!);
    };
    const V = (i: number, j: number, k: number) => vert[at(i, j, k)] as number;
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const s = (f[at(i, j, k)] as number) < 0;
          if (s !== (f[at(i + 1, j, k)] as number) < 0)
            quad(V(i, j - 1, k - 1), V(i, j, k - 1), V(i, j, k), V(i, j - 1, k), !s);
          if (s !== (f[at(i, j + 1, k)] as number) < 0)
            quad(V(i - 1, j, k - 1), V(i - 1, j, k), V(i, j, k), V(i, j, k - 1), !s);
          if (s !== (f[at(i, j, k + 1)] as number) < 0)
            quad(V(i - 1, j - 1, k), V(i, j - 1, k), V(i, j, k), V(i - 1, j, k), !s);
        }
    return this;
  }

  private gap(a: number, b: number): number {
    return Math.hypot(
      this.pos[a * 3]! - this.pos[b * 3]!,
      this.pos[a * 3 + 1]! - this.pos[b * 3 + 1]!,
      this.pos[a * 3 + 2]! - this.pos[b * 3 + 2]!,
    );
  }

  push(p: V3, n: V3, uv: [number, number], s: Style, bi: number[], bw: number[]): number {
    const id = this.tag.length;
    this.pos.push(...p);
    this.nor.push(...n);
    this.uv.push(...uv);
    const c = s.color ?? [1, 1, 1];
    this.col.push(c[0], c[1], c[2], s.alpha ?? 1);
    this.fur.push(s.fur ?? 0, s.rough ?? 0.85, s.soft ?? 0, s.mat ?? MAT.plain);
    this.tag.push(s.tag);
    this.si.push(...bi);
    this.sw.push(...bw);
    return id;
  }

  // ---- hand-placed parts ------------------------------------------------

  /** A parametric surface over u,v in 0..1. `bind` names the bones for a vertex. */
  sheet(
    nu: number,
    nv: number,
    at: (u: number, v: number) => V3,
    style: Style | ((u: number, v: number) => Style),
    bind: string | ((u: number, v: number, p: V3) => [number[], number[]]),
    o: { uv?: (u: number, v: number) => [number, number]; flip?: boolean; double?: number } = {},
  ): this {
    if (this.coarse) {
      nu = nu < 4 ? nu : Math.max(4, Math.round(nu * 0.6));
      nv = nv < 3 ? nv : Math.max(2, Math.round(nv * 0.6));
    }
    const e = 0.002;
    const sides = o.double !== undefined ? [1, -1] : [1];
    for (const side of sides) {
      const ids: number[] = [];
      const flip = (o.flip ?? false) !== side < 0;
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const u = i / nu;
          const v = j / nv;
          const p = at(u, v);
          const u0 = Math.max(0, u - e);
          const u1 = Math.min(1, u + e);
          const v0 = clamp(v, 0.004, 0.996) - e;
          const v1 = v0 + 2 * e;
          const vc = clamp(v, 0.004, 0.996);
          const uc = clamp(u, 0.004, 0.996);
          const a = at(u0, vc);
          const b = at(u1, vc);
          const c = at(uc, v0);
          const d = at(uc, v1);
          const tu: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
          const tv: V3 = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
          let n: V3 = [
            tu[1] * tv[2] - tu[2] * tv[1],
            tu[2] * tv[0] - tu[0] * tv[2],
            tu[0] * tv[1] - tu[1] * tv[0],
          ];
          const l = Math.hypot(...n) * (flip ? -1 : 1);
          n = Math.abs(l) > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0];
          const off = o.double ?? 0;
          const q: V3 = [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off];
          const s = typeof style === 'function' ? style(u, v) : style;
          const [bi, bw] =
            typeof bind === 'string' ? [[this.bone(bind), 0, 0, 0], [1, 0, 0, 0]] : bind(u, v, p);
          ids.push(this.push(q, n, o.uv ? o.uv(u, v) : [u, v], s, bi, bw));
        }
      const w = nu + 1;
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = ids[j * w + i]!;
          const b = ids[j * w + i + 1]!;
          const c = ids[(j + 1) * w + i + 1]!;
          const d = ids[(j + 1) * w + i]!;
          if (flip) this.idx.push(a, c, b, a, d, c);
          else this.idx.push(a, b, c, a, c, d);
        }
    }
    return this;
  }

  /** Ellipsoid, squared off when `box` is below 1. */
  ball(
    bone: string,
    c: V3,
    r: V3,
    style: Style | ((u: number, v: number) => Style),
    o: {
      seg?: [number, number];
      box?: number;
      rot?: THREE.Quaternion;
      uv?: (u: number, v: number) => [number, number];
      /** Fraction of the sphere to keep, measured from the +Y pole. */
      arc?: number;
    } = {},
  ): this {
    const [nu, nv] = o.seg ?? [10, 7];
    const e = o.box ?? 1;
    const pw = (x: number) => Math.sign(x) * Math.abs(x) ** e;
    const q = new THREE.Vector3();
    return this.sheet(
      nu,
      nv,
      (u, v) => {
        const a = u * Math.PI * 2;
        const b = v * Math.PI * (o.arc ?? 1);
        q.set(
          r[0] * pw(Math.sin(b)) * pw(Math.sin(a)),
          r[1] * pw(Math.cos(b)),
          r[2] * pw(Math.sin(b)) * pw(Math.cos(a)),
        );
        if (o.rot) q.applyQuaternion(o.rot);
        return [c[0] + q.x, c[1] + q.y, c[2] + q.z];
      },
      style,
      bone,
      { uv: o.uv, flip: true },
    );
  }

  /** Tapered tube through points, for whiskers, legs, straps and tail wires. */
  tube(
    bone: string | string[],
    pts: V3[],
    r: (t: number) => number,
    style: Style | ((t: number) => Style),
    sides = 5,
    flat = 1,
  ): this {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const n = pts.length > 2 ? (pts.length - 1) * (this.coarse ? 2 : 4) : 1;
    const frames = curve.computeFrenetFrames(n);
    const names = typeof bone === 'string' ? [bone] : bone;
    const p = new THREE.Vector3();
    const s = (u: number, v: number) => {
      void u;
      return typeof style === 'function' ? style(v) : style;
    };
    const N = new THREE.Vector3();
    const B = new THREE.Vector3();
    return this.sheet(
      sides,
      n,
      (u, v) => {
        const i = Math.min(n - 1, Math.floor(v * n));
        const f = v * n - i;
        curve.getPointAt(v, p);
        N.lerpVectors(frames.normals[i]!, frames.normals[i + 1]!, f).normalize();
        B.lerpVectors(frames.binormals[i]!, frames.binormals[i + 1]!, f).normalize();
        const a = u * Math.PI * 2;
        const R = Math.max(r(v), 0.0002);
        p.addScaledVector(N, Math.cos(a) * R * flat).addScaledVector(B, Math.sin(a) * R);
        return [p.x, p.y, p.z];
      },
      s,
      (_u, v) => {
        const g = v * (names.length - 1);
        const i = Math.min(names.length - 1, Math.floor(g));
        const j = Math.min(names.length - 1, i + 1);
        return [
          [this.bone(names[i]!), this.bone(names[j]!), 0, 0],
          [1 - (g - i), g - i, 0, 0],
        ];
      },
      { flip: false },
    );
  }

  /** Shared buffers. Colour and fur are added per animal, see `Coat`. */
  build(): Shape {
    const vec = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    const pos = vec(this.pos, 3);
    const nor = new THREE.BufferAttribute(new Int16Array(this.nor.map((v) => Math.round(v * 32767))), 3, true);
    return {
      bones: this.bones,
      position: pos,
      normal: nor,
      uv: vec(this.uv, 2),
      skinIndex: new THREE.BufferAttribute(new Uint8Array(this.si), 4),
      skinWeight: new THREE.BufferAttribute(new Uint8Array(fixWeights(this.sw)), 4, true),
      index: new THREE.BufferAttribute(new Uint16Array(this.idx), 1),
      baseColor: this.col,
      baseFur: this.fur,
      tags: this.tag,
    };
  }
}

export interface Shape {
  bones: BoneDef[];
  position: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
  uv: THREE.BufferAttribute;
  skinIndex: THREE.BufferAttribute;
  skinWeight: THREE.BufferAttribute;
  index: THREE.BufferAttribute;
  baseColor: number[];
  baseFur: number[];
  tags: string[];
}

/** One vertex handed to a species' painter, which edits it in place. */
export interface Paint {
  tag: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  color: V3;
  alpha: number;
  fur: number;
  rough: number;
  soft: number;
  mat: number;
}

/** Joins the shared shape with one animal's own colours and fur lengths. */
export function dress(shape: Shape, paint: (v: Paint) => void): THREE.InstancedBufferGeometry {
  const n = shape.tags.length;
  const col = new Float32Array(n * 4);
  const fur = new Float32Array(n * 4);
  const p = shape.position.array;
  const m = shape.normal;
  for (let i = 0; i < n; i++) {
    const c = shape.baseColor;
    const f = shape.baseFur;
    const v: Paint = {
      tag: shape.tags[i]!,
      x: p[i * 3]!,
      y: p[i * 3 + 1]!,
      z: p[i * 3 + 2]!,
      nx: m.getX(i),
      ny: m.getY(i),
      nz: m.getZ(i),
      color: [c[i * 4]!, c[i * 4 + 1]!, c[i * 4 + 2]!],
      alpha: c[i * 4 + 3]!,
      fur: f[i * 4]!,
      rough: f[i * 4 + 1]!,
      soft: f[i * 4 + 2]!,
      mat: f[i * 4 + 3]!,
    };
    paint(v);
    col.set([v.color[0], v.color[1], v.color[2], v.alpha], i * 4);
    fur.set([v.fur, v.rough, v.soft, v.mat], i * 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', shape.position);
  g.setAttribute('normal', shape.normal);
  g.setAttribute('uv', shape.uv);
  g.setAttribute('skinIndex', shape.skinIndex);
  g.setAttribute('skinWeight', shape.skinWeight);
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setAttribute('aFur', new THREE.BufferAttribute(fur, 4));
  g.setIndex(shape.index);
  g.instanceCount = 1;
  return g;
}

function axis(min: number, max: number, step: (v: number) => number): number[] {
  const out = [min];
  let v = min;
  while (v < max) {
    v += step(v);
    out.push(v);
  }
  return out;
}

function fixWeights(w: number[]): number[] {
  const out = new Array<number>(w.length);
  for (let i = 0; i < w.length; i += 4) {
    let sum = 0;
    let top = 0;
    for (let j = 0; j < 4; j++) {
      out[i + j] = Math.round(w[i + j]! * 255);
      sum += out[i + j]!;
      if (out[i + j]! > out[i + top]!) top = j;
    }
    out[i + top]! += 255 - sum;
  }
  return out;
}
