import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STRIPS, WHITE_UV, type StripName } from './textiles';

export type V3 = [number, number, number];
export type ColorIn = THREE.ColorRepresentation;

export const GRAIN = {
  smooth: 0,
  stone: 1,
  wool: 2,
  wood: 3,
  cloth: 4,
  skin: 5,
  ice: 6,
  metal: 7,
  cloud: 8,
} as const;

/** Per-vertex surface: everything a guest is made of shares one material and differs only here. */
export interface Surf {
  grain?: keyof typeof GRAIN;
  rough?: number;
  glow?: number;
  sway?: number;
}

export interface PartOpts extends Surf {
  color?: ColorIn;
  /** Overrides `color` per vertex, in part space. */
  tint?: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void;
  strip?: StripName;
  repeat?: number;
  pos?: V3;
  rot?: V3;
  scale?: V3 | number;
  /** Offset added when the guest is fully seated. */
  morph?: (p: THREE.Vector3) => V3;
  /** Sway per vertex, for cloth that is pinned at one end. */
  swayFn?: (p: THREE.Vector3) => number;
}

const ATTRS = ['position', 'normal', 'uv', 'color', 'aSurf', 'aMorph'];

export class Part {
  private geos: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, o: PartOpts = {}): this {
    const g = geo.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.pos ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))),
      typeof o.scale === 'number'
        ? new THREE.Vector3(o.scale, o.scale, o.scale)
        : new THREE.Vector3(...(o.scale ?? [1, 1, 1])),
    );
    g.applyMatrix4(m);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const n = pos.count;
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));

    const uv = new Float32Array(n * 2);
    const src = g.getAttribute('uv');
    const strip = o.strip ? STRIPS[o.strip] : undefined;
    for (let i = 0; i < n; i++) {
      if (strip && src) {
        uv[i * 2] = src.getX(i) * (o.repeat ?? 1);
        uv[i * 2 + 1] = strip[0] + src.getY(i) * (strip[1] - strip[0]);
      } else {
        uv[i * 2] = WHITE_UV[0];
        uv[i * 2 + 1] = WHITE_UV[1];
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

    const p = new THREE.Vector3();
    const nn = new THREE.Vector3();
    if (!g.getAttribute('color') || o.color !== undefined || o.tint) {
      const col = new Float32Array(n * 3);
      const base = new THREE.Color(o.color ?? 0xffffff);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        c.copy(base);
        if (o.tint) o.tint(p.fromBufferAttribute(pos, i), nn.fromBufferAttribute(nor, i), c);
        c.toArray(col, i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    if (!g.getAttribute('aSurf')) {
      const s = new Float32Array(n * 4);
      const grain = GRAIN[o.grain ?? 'smooth'];
      for (let i = 0; i < n; i++) {
        s[i * 4] = grain;
        s[i * 4 + 1] = o.rough ?? 0.85;
        s[i * 4 + 2] = o.glow ?? 0;
        s[i * 4 + 3] = o.swayFn ? o.swayFn(p.fromBufferAttribute(pos, i)) : (o.sway ?? 0);
      }
      g.setAttribute('aSurf', new THREE.BufferAttribute(s, 4));
    }
    const mo = new Float32Array(n * 3);
    if (o.morph) {
      for (let i = 0; i < n; i++) mo.set(o.morph(p.fromBufferAttribute(pos, i)), i * 3);
    }
    g.setAttribute('aMorph', new THREE.BufferAttribute(mo, 3));
    for (const name of Object.keys(g.attributes)) if (!ATTRS.includes(name)) g.deleteAttribute(name);
    this.geos.push(g);
    return this;
  }

  build(): THREE.BufferGeometry {
    const out = mergeGeometries(this.geos, false);
    if (!out) throw new Error('guests: parts could not be merged');
    for (const g of this.geos) g.dispose();
    this.geos = [];
    return out;
  }
}

/** A parametric sheet with smooth normals. `closeU` welds the seam. */
export function sheet(
  nu: number,
  nv: number,
  fn: (u: number, v: number) => V3,
  closeU = false,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      pos.push(...fn(i / nu, j / nv));
      uv.push(i / nu, j / nv);
    }
  const w = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * w + i;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (closeU) {
    const n = g.getAttribute('normal');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      a.fromBufferAttribute(n, j * w);
      b.fromBufferAttribute(n, j * w + nu);
      a.add(b).normalize();
      n.setXYZ(j * w, a.x, a.y, a.z);
      n.setXYZ(j * w + nu, a.x, a.y, a.z);
    }
  }
  return g;
}

/** Revolved profile of [radius, y], bottom to top, with optional squash and lumpiness. */
export function lathe(
  profile: [number, number][],
  o: { segs?: number; rows?: number; sx?: number; sz?: number; warp?: (a: number, v: number) => number } = {},
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    profile.map(([r, y]) => new THREE.Vector3(r, y, 0)),
    false,
    'catmullrom',
    0.35,
  );
  const p = new THREE.Vector3();
  return sheet(
    o.segs ?? 24,
    o.rows ?? Math.max(6, profile.length * 3),
    (u, v) => {
      curve.getPoint(v, p);
      const a = -u * Math.PI * 2;
      const r = Math.max(0, p.x) * (1 + (o.warp ? o.warp(a, v) : 0));
      return [Math.sin(a) * r * (o.sx ?? 1), p.y, Math.cos(a) * r * (o.sz ?? 1)];
    },
    true,
  );
}

/** Tapered tube through points, with closed rounded ends. */
export function tube(
  points: V3[],
  radius: number | ((t: number) => number),
  o: { segs?: number; rows?: number; flat?: number } = {},
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const rows = o.rows ?? points.length * 4;
  const frames = curve.computeFrenetFrames(rows, false);
  const rad = typeof radius === 'number' ? () => radius : radius;
  const p = new THREE.Vector3();
  const g = sheet(
    o.segs ?? 8,
    rows,
    (u, v) => {
      const k = Math.round(v * rows);
      curve.getPointAt(v, p);
      const a = -u * Math.PI * 2;
      const r = rad(v) * (k === 0 || k === rows ? 0.25 : 1);
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r * (o.flat ?? 1);
      const N = frames.normals[k]!;
      const B = frames.binormals[k]!;
      return [p.x + N.x * c + B.x * s, p.y + N.y * c + B.y * s, p.z + N.z * c + B.z * s];
    },
    true,
  );
  return g;
}

export function ball(r = 1, detail = 14): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, detail, Math.max(6, Math.round(detail * 0.7)));
}
