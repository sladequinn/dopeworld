import * as THREE from 'three';
import { GRAIN, type ColorIn, type Surf, type V3 } from './geo';
import { WHITE_UV } from './textiles';

/**
 * Clay-style modelling: rounded primitives melted together as a distance field, then skinned with
 * naive surface nets. Gives soft joins (nose into cheek, ridge into slope) that stacked meshes cannot.
 */
export interface PrimOpts extends Surf {
  color?: ColorIn;
  /** Blend width in metres. */
  k?: number;
  rot?: V3;
  /** Mirror across x = 0. */
  mirror?: boolean;
  /** `paint` recolors the surface near the shape without changing it. */
  op?: 'add' | 'cut' | 'paint';
}

interface Prim {
  d: (x: number, y: number, z: number) => number;
  c: THREE.Color;
  s: [number, number, number, number];
  k: number;
  op: 'add' | 'cut' | 'paint';
}

export interface SculptOpts {
  min: V3;
  max: V3;
  cell: number;
  /** Added to the distance, for lumps and chisel marks. */
  displace?: (x: number, y: number, z: number) => number;
  tint?: (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, surf: Float32Array) => void;
}

export class Sculpt {
  private prims: Prim[] = [];

  private push(d: Prim['d'], at: V3, o: PrimOpts): this {
    let f = d;
    const m = new THREE.Matrix4()
      .compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))),
        new THREE.Vector3(1, 1, 1),
      )
      .invert().elements as unknown as number[];
    const [a, b, c, , e, g, h, , i, j, k, , t0, t1, t2] = m as [
      number, number, number, number, number, number, number, number,
      number, number, number, number, number, number, number,
    ];
    f = (x, y, z) => {
      const q = o.mirror ? Math.abs(x) : x;
      return d(a * q + e * y + i * z + t0, b * q + g * y + j * z + t1, c * q + h * y + k * z + t2);
    };
    this.prims.push({
      d: f,
      c: new THREE.Color(o.color ?? 0xffffff),
      s: [GRAIN[o.grain ?? 'smooth'], o.rough ?? 0.85, o.glow ?? 0, o.sway ?? 0],
      k: o.k ?? 0.03,
      op: o.op ?? 'add',
    });
    return this;
  }

  ell(at: V3, r: V3 | number, o: PrimOpts = {}): this {
    const [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r;
    if (rx === ry && ry === rz) return this.push((x, y, z) => Math.hypot(x, y, z) - rx, at, o);
    return this.push(
      (x, y, z) => {
        const k0 = Math.hypot(x / rx, y / ry, z / rz);
        const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
        return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
      },
      at,
      o,
    );
  }

  /** Round cone from a to b. */
  cone(a: V3, b: V3, ra: number, rb: number, o: PrimOpts = {}): this {
    const bx = b[0] - a[0];
    const by = b[1] - a[1];
    const bz = b[2] - a[2];
    const l2 = bx * bx + by * by + bz * bz;
    return this.push(
      (x, y, z) => {
        const t = Math.max(0, Math.min(1, (x * bx + y * by + z * bz) / l2));
        return Math.hypot(x - bx * t, y - by * t, z - bz * t) - (ra + (rb - ra) * t);
      },
      a,
      { ...o, rot: undefined },
    );
  }

  box(at: V3, half: V3, round: number, o: PrimOpts = {}): this {
    return this.push(
      (x, y, z) => {
        const qx = Math.abs(x) - half[0] + round;
        const qy = Math.abs(y) - half[1] + round;
        const qz = Math.abs(z) - half[2] + round;
        return (
          Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) +
          Math.min(Math.max(qx, qy, qz), 0) -
          round
        );
      },
      at,
      o,
    );
  }

  /** Any distance function, for shapes the primitives do not cover. */
  field(d: Prim['d'], o: PrimOpts = {}): this {
    return this.push(d, [0, 0, 0], o);
  }

  private eval(x: number, y: number, z: number, col?: THREE.Color, surf?: Float32Array): number {
    let d = 1e3;
    let first = true;
    for (const p of this.prims) {
      const q = p.d(x, y, z);
      if (p.op === 'add') {
        if (first) {
          d = q;
          first = false;
          if (col && surf) {
            col.copy(p.c);
            surf.set(p.s);
          }
          continue;
        }
        const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (d - q)) / p.k));
        d = d + (q - d) * h - p.k * h * (1 - h);
        if (col && surf && h > 0) {
          const w = Math.max(0, Math.min(1, (h - 0.5) * 2.2 + 0.5));
          col.lerp(p.c, w);
          if (w > 0.5) surf.set(p.s);
        }
      } else if (p.op === 'cut') {
        const h = Math.max(0, Math.min(1, 0.5 - (0.5 * (d + q)) / p.k));
        d = d + (-q - d) * h + p.k * h * (1 - h);
        if (col && surf && h > 0.5) {
          col.lerp(p.c, Math.min(1, (h - 0.5) * 3));
          surf.set(p.s);
        }
      } else if (col && surf) {
        const w = Math.max(0, Math.min(1, 0.5 - q / (2 * p.k)));
        if (w > 0) {
          col.lerp(p.c, w);
          if (w > 0.5) surf.set(p.s);
        }
      }
    }
    return d;
  }

  build(o: SculptOpts): THREE.BufferGeometry {
    const { min, cell } = o;
    const n = [0, 1, 2].map((i) => Math.ceil((o.max[i]! - min[i]!) / cell) + 1) as V3;
    const [nx, ny, nz] = n;
    const f = (x: number, y: number, z: number) =>
      this.eval(x, y, z) + (o.displace ? o.displace(x, y, z) : 0);
    const grid = new Float32Array(nx * ny * nz);
    for (let k = 0, i = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let a = 0; a < nx; a++, i++)
          grid[i] = f(min[0] + a * cell, min[1] + j * cell, min[2] + k * cell);

    const id = new Int32Array(nx * ny * nz).fill(-1);
    const pos: number[] = [];
    const at = (a: number, b: number, c: number) => a + nx * (b + ny * c);
    const EDGES: [V3, V3][] = [];
    for (let e = 0; e < 8; e++)
      for (let ax = 0; ax < 3; ax++)
        if (!(e & (1 << ax))) {
          const p: V3 = [e & 1, (e >> 1) & 1, (e >> 2) & 1];
          const q: V3 = [...p];
          q[ax] = 1;
          EDGES.push([p, q]);
        }
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let m = 0;
          for (const [p, q] of EDGES) {
            const g0 = grid[at(i + p[0], j + p[1], k + p[2])]!;
            const g1 = grid[at(i + q[0], j + q[1], k + q[2])]!;
            if (g0 < 0 === g1 < 0) continue;
            const t = g0 / (g0 - g1);
            sx += p[0] + (q[0] - p[0]) * t;
            sy += p[1] + (q[1] - p[1]) * t;
            sz += p[2] + (q[2] - p[2]) * t;
            m++;
          }
          if (!m) continue;
          id[at(i, j, k)] = pos.length / 3;
          pos.push(min[0] + (i + sx / m) * cell, min[1] + (j + sy / m) * cell, min[2] + (k + sz / m) * cell);
        }

    const count = pos.length / 3;
    const nor = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const srf = new Float32Array(count * 4);
    const uv = new Float32Array(count * 2);
    const c = new THREE.Color();
    const s = new Float32Array(4);
    const e = cell * 0.35;
    const P = new THREE.Vector3();
    const N = new THREE.Vector3();
    for (let v = 0; v < count; v++) {
      let x = pos[v * 3]!;
      let y = pos[v * 3 + 1]!;
      let z = pos[v * 3 + 2]!;
      const grad = () =>
        N.set(
          f(x + e, y, z) - f(x - e, y, z),
          f(x, y + e, z) - f(x, y - e, z),
          f(x, y, z + e) - f(x, y, z - e),
        );
      grad();
      const len = N.length() || 1;
      const step = Math.max(-cell * 0.5, Math.min(cell * 0.5, (f(x, y, z) * 2 * e) / len));
      x -= (N.x / len) * step;
      y -= (N.y / len) * step;
      z -= (N.z / len) * step;
      pos[v * 3] = x;
      pos[v * 3 + 1] = y;
      pos[v * 3 + 2] = z;
      grad().normalize().toArray(nor, v * 3);
      this.eval(x, y, z, c, s);
      if (o.tint) o.tint(P.set(x, y, z), N, c, s);
      c.toArray(col, v * 3);
      srf.set(s, v * 4);
      uv.set(WHITE_UV, v * 2);
    }

    const idx: number[] = [];
    const quad = (a: number, b: number, cc: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || cc < 0 || d < 0) return;
      if (flip) idx.push(a, cc, b, b, cc, d);
      else idx.push(a, b, cc, b, d, cc);
    };
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const g0 = grid[at(i, j, k)]! < 0;
          if (g0 !== grid[at(i + 1, j, k)]! < 0)
            quad(id[at(i, j - 1, k - 1)]!, id[at(i, j, k - 1)]!, id[at(i, j - 1, k)]!, id[at(i, j, k)]!, !g0);
          if (g0 !== grid[at(i, j + 1, k)]! < 0)
            quad(id[at(i - 1, j, k - 1)]!, id[at(i, j, k - 1)]!, id[at(i - 1, j, k)]!, id[at(i, j, k)]!, g0);
          if (g0 !== grid[at(i, j, k + 1)]! < 0)
            quad(id[at(i - 1, j - 1, k)]!, id[at(i, j - 1, k)]!, id[at(i - 1, j, k)]!, id[at(i, j, k)]!, !g0);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(srf, 4));
    g.setIndex(idx);
    return g;
  }
}
