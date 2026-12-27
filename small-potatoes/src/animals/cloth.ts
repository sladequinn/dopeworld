import * as THREE from 'three';
import type { Sculpt, Style } from './sculpt';
import { MAT } from './sculpt';
import type { V3 } from './util';
import { YARN, lerp, mixC, mulC, noise3, rgb } from './util';

const WOVEN: Style = { tag: 'cloth', mat: MAT.textile, rough: 0.92 };

/** A yarn pompom with a loose tail under it. */
export function tassel(s: Sculpt, bone: string, at: V3, size: number, colors: V3[]): void {
  const [head, tail] = [colors[0]!, colors[1] ?? colors[0]!];
  s.ball(bone, [at[0], at[1] - size * 0.22, at[2]], [size * 0.27, size * 0.25, size * 0.27], { tag: 'yarn', color: head, fur: size * 0.09, mat: MAT.fur, rough: 0.95 }, { seg: [8, 6] });
  s.sheet(
    8,
    3,
    (u, v) => {
      const a = u * Math.PI * 2;
      const r = size * lerp(0.13, 0.25, v) * (1 + 0.16 * Math.cos(a * 4) * v);
      return [at[0] + Math.sin(a) * r, at[1] - size * lerp(0.38, 1, v), at[2] + Math.cos(a) * r];
    },
    (u, v) => ({ tag: 'yarn', color: v < 0.1 ? YARN.cream : mulC(tail, 0.8 + 0.3 * Math.abs(Math.sin(u * 25))), fur: v < 0.1 ? 0 : size * 0.07, mat: MAT.fur, rough: 0.95 }),
    bone,
    { flip: true },
  );
}

/** A woven strap around a limb of the body, laid over its fur. */
export function band(
  s: Sculpt,
  bone: string,
  centre: V3,
  axis: V3,
  width: number,
  lift: number,
  o: { rows?: [number, number]; around?: number; seg?: number; bones?: boolean } = {},
): void {
  const n = new THREE.Vector3(...axis).normalize();
  const x = new THREE.Vector3(1, 0, 0);
  x.addScaledVector(n, -x.dot(n)).normalize();
  const y = new THREE.Vector3().crossVectors(n, x);
  const [r0, r1] = o.rows ?? [0, 0.17];
  s.sheet(
    o.seg ?? 16,
    2,
    (u, v) => {
      const a = u * Math.PI * 2;
      const c: V3 = [
        centre[0] + n.x * (v - 0.5) * width,
        centre[1] + n.y * (v - 0.5) * width,
        centre[2] + n.z * (v - 0.5) * width,
      ];
      const d: V3 = [
        x.x * Math.cos(a) + y.x * Math.sin(a),
        x.y * Math.cos(a) + y.y * Math.sin(a),
        x.z * Math.cos(a) + y.z * Math.sin(a),
      ];
      return s.project(c, d, lift + Math.sin(v * Math.PI) * 0.004);
    },
    WOVEN,
    o.bones ? (_u, _v, p) => s.weightsAt(...p, 0.03) : bone,
    { uv: (u, v) => [u * (o.around ?? 2), lerp(r0, r1, v)], double: 0.003 },
  );
}

/** A blanket draped over the back, following the body underneath. */
export function blanket(s: Sculpt, y: number, z0: number, z1: number, spread: number, lift: number): void {
  const at = (u: number, v: number): V3 => {
    const a = (u - 0.5) * 2 * spread;
    const z = lerp(z0, z1, v);
    const p = s.project([0, y, z], [Math.sin(a), Math.cos(a), 0], lift);
    return [p[0], p[1] + Math.sin(v * 19) * 0.003 * Math.abs(a), p[2]];
  };
  s.sheet(16, 8, at, WOVEN, (_u, _v, p) => s.weightsAt(...p, 0.05), {
    uv: (u, v) => [v * 1.6, u * 2],
    double: 0.005,
    flip: true,
  });
  for (const side of [0, 1])
    for (let i = 0; i <= 8; i++) {
      const p = at(side, i / 8);
      const c = [YARN.cochineal, YARN.marigold, YARN.magenta, YARN.turquoise][i % 4]!;
      s.tube('body', [p, [p[0] * 1.02, p[1] - 0.05, p[2]]], (t) => lerp(0.005, 0.009, t), { tag: 'yarn', color: c, rough: 0.95 }, 4);
    }
}

const SPUDS = [0x5b2a63, 0xd9a441, 0xa8433a, 0x3f2447, 0xe0bd72, 0xc06a72].map(rgb);

/** A woven sack with potatoes heaped at its mouth, hung from `bag` and `spud` bones. */
export function saddlebag(s: Sculpt, bag: string, spud: string, c: V3, r: V3): void {
  s.ball(bag, c, r, WOVEN, {
    seg: [16, 10],
    box: 0.62,
    uv: (u, v) => [u * 3, v * 1.25 + 0.03],
  });
  s.sheet(
    14,
    1,
    (u, v) => {
      const a = u * Math.PI * 2;
      const k = 0.72 + v * 0.1;
      const q = (t: number) => Math.sign(t) * Math.abs(t) ** 0.7;
      return [c[0] + q(Math.sin(a)) * r[0] * k, c[1] + r[1] * (0.88 + v * 0.2), c[2] + q(Math.cos(a)) * r[2] * k];
    },
    { tag: 'yarn', color: YARN.cream, rough: 0.95 },
    bag,
    { double: 0.006 },
  );
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const d = i === 0 ? 0 : 0.5;
    s.ball(
      spud,
      [c[0] + Math.sin(a) * r[0] * d, c[1] + r[1] * (i === 0 ? 1.16 : 1.03), c[2] + Math.cos(a) * r[2] * d * 1.1],
      [0.05, 0.038, 0.04],
      (u, v) => ({ tag: 'spud', color: mixC(SPUDS[i % SPUDS.length]!, rgb(0x6e4a2f), noise3(u * 7 + i, v * 6, 1) * 0.6), rough: 0.8 }),
      { seg: [7, 5], rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2, i * 0.7)) },
    );
  }
  for (const k of [-0.6, 0, 0.6])
    tassel(s, bag, [c[0] + Math.sign(c[0]) * 0.015, c[1] - r[1] * 0.9, c[2] + r[2] * k], 0.085, k === 0 ? [YARN.marigold, YARN.cochineal] : [YARN.turquoise, YARN.magenta]);
}
