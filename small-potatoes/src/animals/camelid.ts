import * as THREE from 'three';
import type { Script, Species } from './beast';
import { band, blanket, saddlebag, tassel } from './cloth';
import type { LegPlan, QuadPlan } from './quad';
import { Quad, ear, eye } from './quad';
import type { BoneDef, Paint, Shape } from './sculpt';
import { MAT, Sculpt } from './sculpt';
import type { BehaviorOpts } from './types';
import type { V3 } from './util';
import { Rng, Spring, YARN, clamp, lerp, lumps3, mixC, mulC, noise3, rgb, sat, smooth } from './util';

/** Proportions that separate the two cousins. */
interface Build {
  back: number;
  barrel: number;
  rump: number;
  chest: number;
  neck0: V3;
  neck1: V3;
  neckR: [number, number];
  head: V3;
  eye: V3;
  eyeR: number;
  hipY: number;
  legX: number;
  legR: [number, number, number];
}

const ALPACA: Build = {
  back: 0.76,
  barrel: 0.232,
  rump: -0.23,
  chest: 0.19,
  neck0: [0, 0.86, 0.27],
  neck1: [0, 1.25, 0.4],
  neckR: [0.15, 0.108],
  head: [0, 1.345, 0.425],
  eye: [0.0735, 1.372, 0.492],
  eyeR: 0.0245,
  hipY: 0.58,
  legX: 0.125,
  legR: [0.115, 0.074, 0.05],
};

const LLAMA: Build = {
  back: 1.0,
  barrel: 0.215,
  rump: -0.33,
  chest: 0.25,
  neck0: [0, 1.1, 0.34],
  neck1: [0, 1.64, 0.47],
  neckR: [0.125, 0.074],
  head: [0, 1.73, 0.5],
  eye: [0.0665, 1.752, 0.558],
  eyeR: 0.0215,
  hipY: 0.82,
  legX: 0.12,
  legR: [0.1, 0.05, 0.034],
};

const EYE_DIR: V3 = [0.86, 0.06, 0.5];

function bones(b: Build, llama: boolean): BoneDef[] {
  const [n0, n1, h] = [b.neck0, b.neck1, b.head];
  const mid = (t: number): V3 => [0, lerp(n0[1], n1[1], t), lerp(n0[2], n1[2], t)];
  const earY = llama ? 0.07 : 0.085;
  const list: BoneDef[] = [
    { name: 'body', parent: null, at: [0, b.back, 0] },
    { name: 'pelvis', parent: 'body', at: [0, b.back, b.rump * 0.5] },
    { name: 'chest', parent: 'body', at: [0, b.back, b.chest * 0.6] },
    { name: 'neck1', parent: 'chest', at: n0 },
    { name: 'neck2', parent: 'neck1', at: mid(0.36) },
    { name: 'neck3', parent: 'neck2', at: mid(0.7) },
    { name: 'head', parent: 'neck3', at: [0, h[1] - 0.03, h[2]] },
    { name: 'jaw', parent: 'head', at: [0, h[1] - 0.04, h[2] + 0.05] },
    { name: 'tail1', parent: 'pelvis', at: [0, b.back + 0.1, b.rump - 0.18] },
    { name: 'tail2', parent: 'tail1', at: [0, b.back + 0.06, b.rump - 0.25] },
  ];
  for (const x of [1, -1]) {
    const n = x > 0 ? 'L' : 'R';
    list.push(
      { name: `ear${n}`, parent: 'head', at: [0.055 * x, h[1] + earY, h[2] - 0.025] },
      { name: `lid${n}`, parent: 'head', at: [b.eye[0] * x, b.eye[1], b.eye[2]] },
      { name: `fu${n}`, parent: 'chest', at: [b.legX * x, b.hipY, b.chest + 0.02] },
      { name: `fl${n}`, parent: `fu${n}`, at: [b.legX * x, b.hipY * 0.51, b.chest + 0.035] },
      { name: `ff${n}`, parent: `fl${n}`, at: [b.legX * x, 0.05, b.chest + 0.03] },
      { name: `hu${n}`, parent: 'pelvis', at: [b.legX * x, b.hipY, b.rump] },
      { name: `hl${n}`, parent: `hu${n}`, at: [b.legX * x, b.hipY * 0.53, b.rump - 0.09] },
      { name: `hf${n}`, parent: `hl${n}`, at: [b.legX * x, 0.05, b.rump - 0.05] },
    );
    if (llama)
      list.push(
        { name: `bag${n}`, parent: 'body', at: [0.2 * x, b.back + 0.17, -0.02] },
        { name: `spud${n}`, parent: `bag${n}`, at: [0.31 * x, b.back + 0.1, -0.02] },
        { name: `tass${n}`, parent: `ear${n}`, at: [0.083 * x, h[1] + 0.115, h[2] - 0.022] },
      );
    else list.push({ name: `tass${n}`, parent: `ear${n}`, at: [0.118 * x, h[1] + 0.16, h[2] - 0.025] });
  }
  return list;
}

function sculpt(b: Build, llama: boolean, coarse: boolean): Shape {
  const s = new Sculpt(bones(b, llama));
  s.coarse = coarse;
  const [hx, hy, hz] = b.head;
  void hx;
  s.limb('pelvis', [0, b.back + 0.005, b.rump], [0, b.back + 0.005, b.chest], b.barrel, b.barrel * 0.97, { to: 'chest', k: 0.1, scale: [0.95, 1, 1] });
  s.blob('body', [0, b.back - 0.05, 0], b.barrel * 0.96, { k: 0.12 });
  s.blob('pelvis', [0, b.back - 0.01, b.rump - 0.03], b.barrel * 0.86, { k: 0.12 });
  s.blob('chest', [0, b.back + 0.01, b.chest + 0.05], b.barrel * 0.82, { k: 0.12 });
  const N = (t: number): V3 => [0, lerp(b.neck0[1], b.neck1[1], t), lerp(b.neck0[2], b.neck1[2], t) + Math.sin(t * Math.PI) * (llama ? 0.035 : 0.02)];
  const R = (t: number) => lerp(b.neckR[0], b.neckR[1], t ** 0.7);
  s.limb('chest', [0, b.back + 0.04, b.chest], N(0.18), b.barrel * 0.75, R(0.1), { to: 'neck1', k: 0.12 });
  s.limb('neck1', N(0), N(0.36), R(0), R(0.36), { to: 'neck2', k: 0.08 });
  s.limb('neck2', N(0.36), N(0.7), R(0.36), R(0.7), { to: 'neck3', k: 0.05 });
  s.limb('neck3', N(0.7), [0, hy - 0.03, hz - 0.02], R(0.7), R(1), { to: 'head', k: 0.05 });

  if (llama) {
    // Long, level and faintly disappointed.
    s.limb('head', [0, hy + 0.012, hz - 0.01], [0, hy + 0.005, hz + 0.08], 0.079, 0.066, { k: 0.05 });
    s.limb('head', [0, hy + 0.008, hz + 0.07], [0, hy - 0.02, hz + 0.215], 0.058, 0.041, { k: 0.045 });
    for (const x of [1, -1]) {
      s.blob('head', [0.016 * x, hy - 0.026, hz + 0.238], 0.034, { k: 0.025 });
      s.blob('head', [0.05 * x, hy + 0.045, hz + 0.045], 0.026, { k: 0.035 });
      s.blob('head', [0.033 * x, hy - 0.03, hz + 0.06], 0.045, { k: 0.05 });
    }
    s.limb('jaw', [0, hy - 0.045, hz + 0.04], [0, hy - 0.052, hz + 0.21], 0.036, 0.024, { k: 0.02 });
  } else {
    s.limb('head', [0, hy + 0.015, hz - 0.015], [0, hy, hz + 0.06], 0.088, 0.074, { k: 0.05 });
    s.limb('head', [0, hy + 0.002, hz + 0.06], [0, hy - 0.022, hz + 0.155], 0.06, 0.044, { k: 0.045 });
    for (const x of [1, -1]) {
      s.blob('head', [0.018 * x, hy - 0.028, hz + 0.172], 0.036, { k: 0.025 });
      // Fluffy cheeks.
      s.blob('head', [0.062 * x, hy - 0.035, hz + 0.0], 0.06, { k: 0.05 });
    }
    s.limb('jaw', [0, hy - 0.05, hz + 0.04], [0, hy - 0.056, hz + 0.148], 0.038, 0.027, { k: 0.02 });
    // The topknot.
    s.blob('head', [0, hy + 0.108, hz + 0.0], 0.079, { k: 0.045, scale: [1.05, 0.95, 1] });
    s.blob('head', [0, hy + 0.095, hz + 0.055], 0.05, { k: 0.05 });
  }

  for (const x of [1, -1]) {
    const n = x > 0 ? 'L' : 'R';
    const [a, c, d] = b.legR;
    const lx = b.legX * x;
    s.limb('chest', [lx * 0.75, b.back - 0.04, b.chest], [lx, b.hipY, b.chest + 0.02], b.barrel * 0.6, a, { k: 0.09, to: `fu${n}` });
    s.limb(`fu${n}`, [lx, b.hipY, b.chest + 0.02], [lx, b.hipY * 0.53, b.chest + 0.035], a, c, { k: 0.05 });
    s.limb(`fl${n}`, [lx, b.hipY * 0.51, b.chest + 0.035], [lx, 0.075, b.chest + 0.03], c * 0.96, d, { k: 0.03 });
    s.limb('pelvis', [lx * 0.75, b.back - 0.03, b.rump], [lx, b.hipY, b.rump - 0.005], b.barrel * 0.68, a * 1.2, { k: 0.09, to: `hu${n}` });
    s.limb(`hu${n}`, [lx, b.hipY, b.rump - 0.005], [lx, b.hipY * 0.55, b.rump - 0.085], a * 1.2, c, { k: 0.05 });
    s.limb(`hl${n}`, [lx, b.hipY * 0.53, b.rump - 0.09], [lx, 0.075, b.rump - 0.05], c * 0.96, d, { k: 0.03 });
    for (const [foot, z] of [[`ff${n}`, b.chest + 0.03], [`hf${n}`, b.rump - 0.05]] as const)
      for (const t of [1, -1]) s.limb(foot, [lx + t * 0.015, 0.045, z], [lx + t * 0.021, 0.021, z + 0.062], 0.028, 0.019, { k: 0.014 });
  }
  const tail: V3 = [0, b.back + 0.1, b.rump - 0.17];
  if (llama) {
    s.limb('tail1', tail, [0, b.back + 0.13, b.rump - 0.26], 0.045, 0.05, { k: 0.05, to: 'tail2' });
    s.limb('tail2', [0, b.back + 0.13, b.rump - 0.26], [0, b.back - 0.02, b.rump - 0.32], 0.052, 0.026, { k: 0.04 });
  } else s.limb('tail1', tail, [0, b.back - 0.02, b.rump - 0.27], 0.062, 0.042, { k: 0.05, to: 'tail2' });

  // The fleece grows in soft lumps, everywhere but the face and shins.
  s.relief((x, y, z) => {
    const face = smooth(hz + 0.02, hz + 0.07, z) * smooth(hy - 0.12, hy - 0.06, y);
    const shin = smooth(b.hipY * (llama ? 0.85 : 0.35), b.hipY * (llama ? 0.6 : 0.15), y);
    const amp = (llama ? 0.012 : 0.022) * (1 - face) * (1 - shin);
    return amp > 0.0005 ? (lumps3(x * 13, y * 12, z * 13) - 0.45) * amp : 0;
  });

  const q = coarse ? 1.6 : 1;
  s.skin(
    [-0.34, -0.02, b.rump - 0.46],
    [0.34, hy + 0.26, hz + 0.36],
    {
      x: (x) => q * (x < 0.09 ? 0.022 : 0.037),
      y: (y) => q * (y < 0.075 ? 0.022 : y > hy - 0.12 ? 0.0215 : y < b.hipY * 0.85 ? 0.066 : 0.05),
      z: (z) => q * (z > hz - 0.06 ? 0.022 : z < b.chest + 0.12 && z > b.chest - 0.04 ? 0.037 : z > b.rump + 0.08 && z < b.chest - 0.06 ? 0.066 : 0.042),
    },
    { tag: 'skin', mat: MAT.fur },
    0.026,
  );

  for (const x of [1, -1] as const) {
    const n = x > 0 ? 'L' : 'R';
    eye(s, x, b.eye, EYE_DIR, b.eyeR, [1, 1, 1], llama ? rgb(0x2a170d) : rgb(0x140b09), 0.017);
    if (llama) {
      // Banana ears that lean toward each other at the tips.
      ear(s, `ear${n}`, x, [0.047, hy + 0.055, hz - 0.03], [0.05, hy + 0.245, hz - 0.02], [0.35, 0, 0.94], (t) => 0.031 * Math.sin(Math.PI * (0.16 + 0.82 * t)) ** 0.8, { arc: [0.037, 0, 0], cup: 0.8, fur: 0.006, seg: [6, 8] });
      tassel(s, `tass${n}`, [0.09 * x, hy + 0.11, hz - 0.015], 0.085, x > 0 ? [YARN.marigold, YARN.cochineal] : [YARN.turquoise, YARN.cochineal]);
    } else {
      ear(s, `ear${n}`, x, [0.06, hy + 0.075, hz - 0.03], [0.128, hy + 0.23, hz - 0.03], [0.3, 0, 0.95], (t) => 0.033 * Math.sin(Math.PI * (0.18 + 0.8 * t)) ** 0.75, { arc: [0.008, 0, 0], cup: 0.7, fur: 0.012, seg: [6, 7] });
      // Bright ear tassels, three to a side.
      const c = x > 0 ? [YARN.magenta, YARN.marigold, YARN.turquoise] : [YARN.turquoise, YARN.cochineal, YARN.marigold];
      const e: V3 = [0.13 * x, hy + 0.165, hz - 0.022];
      tassel(s, `tass${n}`, [e[0] - 0.012 * x, e[1] + 0.012, e[2] + 0.018], 0.115, [c[0]!, c[1]!]);
      tassel(s, `tass${n}`, [e[0] + 0.012 * x, e[1] - 0.02, e[2] - 0.012], 0.125, [c[2]!, c[0]!]);
      tassel(s, `tass${n}`, [e[0] - 0.018 * x, e[1] - 0.045, e[2] - 0.004], 0.1, [c[1]!, c[2]!]);
    }
    const nose = llama ? 0.215 : 0.15;
    const nostril = s.project([0.014 * x, hy - 0.012, hz + nose], [0.28 * x, 0.25, 1], 0.0005);
    s.ball('head', nostril, [0.0085, 0.0042, 0.004], { tag: 'dark', color: rgb(0x120a09), rough: 0.6 }, {
      seg: [6, 4], rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.4 * x, 0.75 * x)),
    });
  }
  const mz = hz + (llama ? 0.18 : 0.12);
  const my = hy - (llama ? 0.05 : 0.05);
  s.tube('head', [s.project([0, hy - 0.02, mz], [0, 0.05, 1], 0.0005), s.project([0, my + 0.012, mz], [0, -0.05, 1], 0.001)], () => 0.0022, { tag: 'dark', color: rgb(0x1a0d0a) }, 3);
  s.tube('head', [-1, -0.5, 0, 0.5, 1].map((u) => s.project([0.012 * u, my + 0.008 + Math.abs(u) * 0.006, mz - Math.abs(u) * 0.02], [u * 0.75, 0, 1 - Math.abs(u) * 0.5], 0.0015)), () => 0.0022, { tag: 'dark', color: rgb(0x1a0d0a) }, 3);

  if (llama) {
    blanket(s, b.back, -0.25, 0.17, 1.55, 0.03);
    for (const x of [1, -1]) saddlebag(s, x > 0 ? 'bagL' : 'bagR', x > 0 ? 'spudL' : 'spudR', [0.335 * x, b.back - 0.055, -0.03], [0.105, 0.165, 0.185]);
    // Halter and breast collar.
    band(s, 'head', [0, hy - 0.022, hz + 0.115], [0, -0.1, 1], 0.026, 0.0075, { rows: [0.02, 0.16], around: 1.5 });
    band(s, 'neck3', [0, hy - 0.075, hz - 0.03], [0, 1, 0.25], 0.03, 0.02, { rows: [0.27, 0.39], around: 2, bones: true });
    for (const x of [1, -1]) tassel(s, 'head', [0.066 * x, hy - 0.03, hz + 0.105], 0.05, [YARN.magenta, YARN.marigold]);
  } else {
    const c: V3 = [0, b.neck1[1] - 0.1, b.neck1[2] - 0.02];
    band(s, 'neck3', c, [0, 1, 0.35], 0.034, 0.034, { rows: [0.02, 0.16], around: 3, bones: true });
    const p = s.project([0, c[1] - 0.01, c[2]], [0, -0.1, 1], 0.04);
    tassel(s, 'neck3', p, 0.085, [YARN.cochineal, YARN.marigold]);
  }
  return s.build();
}

function plan(b: Build, llama: boolean): QuadPlan {
  const legs: LegPlan[] = [1, -1].flatMap((x) => {
    const n = x > 0 ? 'L' : 'R';
    const at = x > 0 ? 0 : 0.5;
    return [
      { bones: [`hu${n}`, `hl${n}`, `hf${n}`] as [string, string, string], fore: false, bend: -1 as const, phase: at, lie: [0.16 * x, 0.045, b.rump + 0.2] as V3 },
      // Near-side legs swing almost together: the rolling camelid pace.
      { bones: [`fu${n}`, `fl${n}`, `ff${n}`] as [string, string, string], fore: true, bend: 1 as const, phase: at + (llama ? 0.13 : 0.19), lie: [0.11 * x, 0.045, b.chest - 0.03] as V3 },
    ];
  });
  return {
    legs,
    neck: [['neck1', 0.42], ['neck2', 0.33], ['neck3', 0.25]],
    speed: llama ? 0.85 : 0.68,
    stride: llama ? 0.74 : 0.52,
    duty: 0.62,
    lift: llama ? 0.1 : 0.085,
    bob: llama ? 0.014 : 0.012,
    sway: llama ? 0.03 : 0.024,
    nod: llama ? 0.03 : 0.055,
    hop: 0,
    turnRate: llama ? 1.3 : 1.8,
    lieDrop: b.back - b.barrel - 0.03,
    sitDrop: 0,
    sitPitch: 0,
    yawMax: 1.5,
    lidOpen: 2.05,
  };
}

// ---- coats ---------------------------------------------------------------

const ALPACA_COATS: { wool: number; face: number; pinto?: number }[] = [
  { wool: 0xf0e4cc, face: 0xf3e2c6 },
  { wool: 0xc99763, face: 0xdcb386 },
  { wool: 0x7a4a30, face: 0x5a3524 },
  { wool: 0xa59c96, face: 0xd8d0c6 },
  { wool: 0xe6c49a, face: 0xf2dcb8 },
  { wool: 0x3a2d2b, face: 0x2c2220 },
  { wool: 0xead9bd, face: 0x9a6340, pinto: 0xa86c43 },
];
const LLAMA_COATS: { wool: number; face: number; pinto?: number }[] = [
  { wool: 0xefe3cd, face: 0xf1e3cb, pinto: 0x8c5534 },
  { wool: 0x94613d, face: 0x6b4029, pinto: 0xf0e4d0 },
  { wool: 0xe9dcc6, face: 0xefe0c6 },
  { wool: 0x55392d, face: 0x3a2822, pinto: 0xeadcc6 },
  { wool: 0xc79a6a, face: 0xe3c49a },
];

function painter(b: Build, llama: boolean, seed: number): (v: Paint) => void {
  const rng = new Rng(seed + (llama ? 500 : 0));
  const pool = llama ? LLAMA_COATS : ALPACA_COATS;
  const coat = pool[(Math.abs(seed) + 5) % pool.length]!;
  const wool = rgb(coat.wool);
  const face = rgb(coat.face);
  const pinto = coat.pinto === undefined ? null : rgb(coat.pinto);
  const muzzle = mixC(face, rgb(0x2a1c18), rng.range(0.25, 0.75));
  const off = rng.range(0, 90);
  const [, hy, hz] = b.head;
  const muzzleZ = hz + (llama ? 0.2 : 0.14);
  return (v) => {
    if (v.tag === 'lid') v.color = mixC(face, rgb(0x33211b), 0.12);
    if (v.tag === 'earOut') v.color = mixC(face, wool, 0.5);
    if (v.tag === 'earIn') v.color = mixC(face, rgb(0xb77f70), 0.55);
    if (v.tag !== 'skin') return;
    const f = smooth(hz + 0.01, hz + 0.065, v.z) * smooth(hy - 0.12, hy - 0.05, v.y) * (llama ? 1 : smooth(hy + 0.085, hy + 0.045, v.y));
    const shin = llama ? smooth(b.hipY * 0.85, b.hipY * 0.6, v.y) : smooth(b.hipY * 0.4, b.hipY * 0.16, v.y);
    let c = wool;
    if (pinto) c = mixC(c, pinto, smooth(0.5, 0.56, noise3(v.x * 3.2 + off, v.y * 3 + (v.x > 0 ? 7 : 0), v.z * 3)));
    c = mixC(c, mulC(c, 0.8), noise3(v.x * 9, v.y * 9 + off, v.z * 9) * 0.5);
    // Dust settles in the low wool.
    c = mixC(c, rgb(0xa98459), smooth(0.45, 0.05, v.y) * 0.25);
    c = mixC(c, face, Math.max(f, shin * 0.55));
    c = mixC(c, muzzle, smooth(muzzleZ - 0.05, muzzleZ + 0.02, v.z) * f);
    const hoof = smooth(0.06, 0.035, v.y);
    c = mixC(c, rgb(0x2b211d), hoof);
    v.color = c;
    const neck = smooth(b.neck0[1] - 0.05, b.neck0[1] + 0.2, v.y);
    let len = llama ? lerp(0.058, 0.03, neck) : lerp(0.05, 0.044, neck);
    if (llama) {
      len = lerp(len, 0.007, shin);
      const under = smooth(-0.3, -0.24, v.z) * smooth(0.24, 0.16, v.z) * smooth(b.back - 0.09, b.back - 0.03, v.y);
      len *= 1 - 0.8 * under;
      len = lerp(len, 0.012, smooth(hy - 0.06, hy + 0.02, v.y));
    } else len = lerp(len, 0.01, shin);
    len = lerp(len, 0.0035, f);
    v.fur = len * (1 - hoof);
    const socket = Math.hypot(Math.abs(v.x) - b.eye[0], v.y - b.eye[1], v.z - b.eye[2]);
    if (socket < 0.055) {
      v.fur *= smooth(0.026, 0.055, socket);
      v.color = mixC(mixC(face, rgb(0x33211b), 0.4), v.color, smooth(0.022, 0.034, socket));
    }
    v.rough = 0.9;
    v.soft = smooth(0.4, 0.1, Math.abs(v.z)) * smooth(b.hipY - 0.05, b.hipY + 0.1, v.y);
  };
}

// ---- motion --------------------------------------------------------------

const cache: Partial<Record<'alpaca' | 'llama', Species>> = {};
function species(kind: 'alpaca' | 'llama'): Species {
  const llama = kind === 'llama';
  const b = llama ? LLAMA : ALPACA;
  return (cache[kind] ??= {
    kind,
    near: sculpt(b, llama, false),
    far: sculpt(b, llama, true),
    look: llama
      ? { fine: 85, short: 260, clump: 30, clumpMix: 0.55, stretch: 0.6, comb: [0, -1.1, -0.35], root: 0.55, tone: 0.22, rim: 0.5 }
      : { fine: 120, short: 280, clump: 34, clumpMix: 0.85, stretch: 1, comb: [0, -0.45, -0.1], root: 0.6, tone: 0.16, rim: 0.6 },
    size: llama ? 1.25 : 1,
    centre: llama ? 0.95 : 0.75,
  });
}

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const pa = new THREE.Vector3();
const eul = new THREE.Euler();

abstract class Camelid extends Quad {
  private readonly swing = [new Spring(1.9, 0.12), new Spring(1.9, 0.12)] as const;
  private readonly swingZ = [new Spring(1.8, 0.12), new Spring(1.8, 0.12)] as const;
  private readonly wag = new Spring(2.2, 0.2);
  private readonly neckRest: { bone: THREE.Bone; at: THREE.Vector3 }[];
  private lastTurn = 0;
  private lastSpeed2 = 0;

  constructor(kind: 'alpaca' | 'llama', seed: number) {
    const llama = kind === 'llama';
    const b = llama ? LLAMA : ALPACA;
    super(species(kind), plan(b, llama), EYE_DIR, seed, painter(b, llama, seed));
    this.setSize(this.rng.range(0.92, 1.08));
    this.mat.coat.uFurLen.value = this.rng.range(0.8, 1.25);
    this.mat.coat.uPlump.value = this.rng.range(-0.2, 0.7);
    this.rig.get('head').scale.setScalar(this.rng.range(0.97, 1.07));
    this.neckRest = ['neck2', 'neck3', 'head'].map((n) => ({ bone: this.rig.get(n), at: this.rig.get(n).position.clone() }));
  }

  /** Lowers the muzzle to the ground and crops. */
  protected *graze(seconds: number, sound = false): Script {
    this.look(null);
    this.ch.aim('graze', 1, 2.2);
    this.ch.aim('pitch', 0.13, 2.2);
    this.ch.aim('float', -0.05, 2.2);
    this.ch.aim('lid', 0.35, 2);
    yield* this.hold(1.1);
    const end = this.t + seconds;
    while (this.t < end) {
      this.ch.aim('crop', 1, 9);
      if (sound) this.emit('sound', 'pluck');
      yield* this.hold(0.28);
      this.ch.aim('crop', 0, 6);
      this.ch.aim('chew', 1, 6);
      this.ch.aim('yaw', this.rng.range(-0.22, 0.22), 2.5);
      yield* this.hold(this.rng.range(0.7, 1.3));
    }
    this.ch.aim('graze', 0, 2.4);
    this.ch.aim('pitch', 0, 2.4);
    this.ch.aim('float', 0, 2.4);
    this.ch.aim('yaw', 0, 2);
    yield* this.hold(1.2);
  }

  protected kneel(): void {
    this.calm(2, ['graze', 'chew']);
    this.ch.aim('lie', 1, 1.9);
    // The front goes down first, then the rest remembers to follow.
    this.ch.snap('pitch', this.ch.get('pitch') + 0.02);
    this.ch.aim('pitch', 0, 1.6);
  }

  protected details(dt: number, s: { ph: number; g: number; pitch: number; roll: number; shake: number }): void {
    const c = (k: string) => this.ch.get(k);
    const graze = c('graze');
    if (graze > 0.001) {
      const crop = c('crop');
      const bend = graze * this.reachDown;
      const names = ['neck1', 'neck2', 'neck3'] as const;
      const share = [0.6, 0.28, 0.12];
      names.forEach((n, i) => (this.rig.get(n).rotation.x += bend * share[i]!));
      this.rig.get('head').rotation.x += -bend + graze * (this.noseDown + crop * 0.12);
      this.rig.get('head').rotation.y += crop * 0.12;
    }
    const stretch = 1 + graze * this.neckGive + c('tall') * 0.1;
    for (const n of this.neckRest) n.bone.position.copy(n.at).multiplyScalar(stretch);

    const chew = c('chew');
    const jaw = this.rig.get('jaw');
    const beat = this.t * 7.5;
    jaw.rotation.set(Math.max(0, Math.sin(beat)) * 0.1 * chew, Math.cos(beat) * 0.09 * chew, 0);
    jaw.position.x = Math.cos(beat) * 0.006 * chew;

    const tail = this.wag.step(Math.sin(this.t * 0.8) * 0.12 + s.shake * 0.5, dt);
    this.rig.get('tail1').rotation.set(-0.12 * s.g + c('tail') * 0.9, tail, tail * 0.4);
    this.rig.get('tail2').rotation.set(c('tail') * 0.5, tail * 1.4, 0);

    // Yarn hangs straight down whatever the ears are doing, then swings.
    if (dt > 0) {
      const spin = (this.turning - this.lastTurn) / dt;
      const push = (this.speed - this.lastSpeed2) / dt;
      this.lastTurn = this.turning;
      this.lastSpeed2 = this.speed;
      for (const i of [0, 1] as const) {
        this.swing[i].kick(clamp(spin, -8, 8) * dt * 0.6 + s.shake * 0.9);
        this.swingZ[i].kick(clamp(push, -6, 6) * dt * 0.7);
      }
    }
    for (const i of [0, 1] as const) {
      const x = this.swing[i].step(Math.sin(s.ph * 1 + i) * 0.16 * s.g + Math.sin(this.t * 1.4 + i) * 0.03, dt);
      const z = this.swingZ[i].step(Math.sin(s.ph * 2 + 0.6) * 0.18 * s.g, dt);
      const n = i ? 'R' : 'L';
      const bone = this.rig.get(`tass${n}`);
      bone.quaternion.identity();
      this.rig.pose(bone, pa, qa);
      bone.quaternion.copy(qa.invert()).multiply(qb.setFromEuler(eul.set(z, 0, x + (i ? -0.1 : 0.1))));
    }
    this.cargo(dt, s);
  }

  protected reachDown = 2.25;
  protected noseDown = 1.1;
  protected neckGive = 0.45;
  protected cargo(_dt: number, _s: { ph: number; g: number; roll: number }): void {}

  protected ahead(d: number): THREE.Vector3 {
    const p = this.root.position;
    const a = this.root.rotation.y;
    const x = p.x + Math.sin(a) * d;
    const z = p.z + Math.cos(a) * d;
    return new THREE.Vector3(x, this.ctx.groundAt(x, z), z);
  }

  protected *kush(o: BehaviorOpts): Script {
    this.kneel();
    this.look(null);
    const end = this.t + this.span(o);
    yield* this.hold(1.6);
    while (this.t < end) {
      this.ch.aim('chew', this.rng.chance(0.6) ? 0.7 : 0, 2);
      this.ch.aim('lid', this.rng.range(0.5, 1), 1);
      this.ch.aim('yaw', this.rng.range(-0.5, 0.5), 0.8);
      this.ch.aim('neck', this.rng.range(-0.05, 0.12), 0.8);
      this.ch.aim('earBack', this.rng.range(0, 0.4), 1);
      yield* this.hold(this.rng.range(3, 7));
    }
  }
}

export class Alpaca extends Camelid {
  readonly behaviors = ['idle', 'walk', 'rest', 'react', 'petted', 'graze', 'pronk', 'weed', 'auto'] as const;

  constructor(seed: number) {
    super('alpaca', seed);
    this.earRest = { out: 0, back: 0 };
  }

  protected make(name: string, o: BehaviorOpts): Script {
    switch (name) {
      case 'walk':
        return this.wander(o, () => (this.rng.chance(0.6) ? this.graze(this.rng.range(2, 5)) : this.lookAround(3)));
      case 'rest':
        return this.kush(o);
      case 'react':
        return this.stare();
      case 'petted':
        return this.swoon();
      case 'graze':
        return this.meal(o);
      case 'pronk':
        return this.pronk();
      case 'weed':
        return this.weed(o);
      case 'auto':
        return this.live(o);
      default:
        return this.idle(o);
    }
  }

  private *idle(o: BehaviorOpts): Script {
    this.stand();
    const end = this.t + this.span(o);
    while (this.t < end) {
      this.ch.aim('chew', 1, 4);
      this.ch.aim('shift', this.rng.range(-0.015, 0.015), 1.5);
      yield* this.lookAround(this.rng.range(3, 6));
      if (this.playerDistance() < 4 && this.rng.chance(0.4)) yield* this.stare();
      if (this.rng.chance(0.25)) {
        this.emit('sound', 'alpaca-hum');
        this.ch.aim('nose', -0.14, 4);
        yield* this.hold(0.9);
        this.ch.aim('nose', 0, 3);
      }
    }
  }

  private *meal(o: BehaviorOpts): Script {
    this.stand();
    const end = this.t + this.span(o);
    while (this.t < end) {
      yield* this.graze(this.rng.range(4, 8));
      yield* this.lookAround(2);
    }
  }

  /** The chewing stops. The alpaca looks at you. It goes on looking at you. */
  private *stare(): Script {
    const lying = this.ch.get('lie') > 0.4;
    this.calm(6, ['lie']);
    this.ch.aim('chew', 1, 20);
    this.ch.snap('quick', 1);
    this.lookAtPlayer();
    yield* this.hold(0.35);
    this.ch.aim('chew', 0, 30);
    this.ch.aim('lid', -0.12, 12);
    this.ch.aim('earBack', -0.12, 14);
    this.ch.aim('earOut', -0.18, 14);
    this.ch.aim('tall', 1, 6);
    if (!lying) yield* this.face(this.ctx.playerPos, 0.5);
    this.ch.aim('quick', 0, 3);
    yield* this.hold(3.1, () => this.lookAtPlayer());
    // A beat too long.
    this.ch.aim('tilt', this.rng.chance(0.5) ? 0.34 : -0.34, 2.2);
    this.ch.aim(this.rng.chance(0.5) ? 'earTwL' : 'earTwR', 1.1, 5);
    yield* this.hold(2.3, () => this.lookAtPlayer());
    this.emit('sound', 'alpaca-hum');
    this.calm(3, ['lie']);
    this.ch.aim('chew', 1, 2);
    yield* this.hold(1.4);
    this.look(null);
  }

  private *swoon(): Script {
    const lying = this.ch.get('lie') > 0.4;
    this.calm(5, ['lie']);
    // First: outrage.
    this.ch.aim('tall', 1.6, 14);
    this.ch.aim('lid', -0.15, 18);
    this.ch.aim('earOut', 0.5, 14);
    this.ch.aim('nose', -0.15, 10);
    yield* this.hold(0.8);
    // Then: this is actually fine.
    this.emit('sound', 'alpaca-hum');
    this.ch.aim('tall', -0.4, 1.6);
    this.ch.aim('lid', 1, 1.8);
    this.ch.aim('earOut', 0.25, 2);
    this.ch.aim('earBack', 0.5, 2);
    this.ch.aim('neck', 0.28, 1.4);
    this.ch.aim('tilt', 0.35, 1.4);
    if (!lying) this.ch.aim('roll', 0.05, 1.5);
    yield* this.hold(3.4);
    this.calm(2.4, ['lie']);
    yield* this.hold(0.4);
    this.ch.snap('shake', 1);
    this.ch.aim('shake', 0, 2.6);
    yield* this.hold(1.1);
  }

  /** Stiff-legged evening bounces, for no reason at all. */
  private *pronk(): Script {
    this.stand();
    yield* this.hold(0.4);
    const heading = this.root.rotation.y;
    for (let i = 0; i < 6; i++) {
      this.ch.aim('tail', -1, 9);
      this.ch.aim('earBack', 0.5, 9);
      const turn = this.rng.range(-0.35, 0.35);
      yield* this.hold(0.5, (t) => {
        const up = Math.sin((t / 0.5) * Math.PI);
        this.ch.snap('bounce', up * 0.26);
        const p = this.root.position;
        const a = this.root.rotation.y;
        const s = 1.5 * this.size * this.dt;
        const [x, z] = [p.x + Math.sin(a) * s, p.z + Math.cos(a) * s];
        const y = this.ctx.groundAt(x, z);
        if (Math.abs(y - p.y) < 0.2) p.set(x, y, z);
        this.root.rotation.y += (turn + Math.sin(heading) * 0) * this.dt * 2;
      });
      this.ch.snap('bounce', 0);
      yield* this.hold(0.12);
    }
    this.calm(3);
    yield* this.stare();
  }

  /** Clears weeds from a bed, stepping around it between mouthfuls. */
  private *weed(o: BehaviorOpts): Script {
    const bed = (o.target ?? this.ahead(1.5)).clone();
    this.stand();
    this.look(bed);
    yield* this.hold(0.5);
    const p = this.root.position;
    const base = Math.atan2(p.x - bed.x, p.z - bed.z);
    const reach = 0.72 * this.size;
    for (const a of [0, 0.8, -0.7]) {
      const x = bed.x + Math.sin(base + a) * reach;
      const z = bed.z + Math.cos(base + a) * reach;
      yield* this.travel(new THREE.Vector3(x, this.ctx.groundAt(x, z), z));
      yield* this.face(bed, 0.06);
      yield* this.graze(1.8, true);
    }
    this.emit('help', 'weed', bed);
    this.ch.aim('chew', 1, 4);
    yield* this.hold(2, () => this.lookAtPlayer());
    this.look(null);
  }

  private *live(o: BehaviorOpts): Script {
    let seen = -20;
    for (;;) {
      const r = this.rng.next();
      const dusk = this.ctx.night > 0.25 && this.ctx.night < 0.75;
      if (this.playerDistance() < 3.5 && this.t - seen > 20) {
        seen = this.t;
        yield* this.stare();
      } else if (dusk && r < 0.12 && this.spot(1.5, o.canStand)) yield* this.pronk();
      else if (r < 0.55) yield* this.wander({ ...o, duration: this.rng.range(10, 20) }, () => this.graze(this.rng.range(2, 5)));
      else if (r < 0.8) yield* this.idle({ duration: this.rng.range(5, 10) });
      else {
        yield* this.kush({ duration: this.rng.range(14, 26) });
        this.stand();
        yield* this.hold(1.4);
      }
    }
  }
}

export class Llama extends Camelid {
  readonly behaviors = ['idle', 'walk', 'rest', 'react', 'petted', 'haul', 'auto'] as const;
  private load = 1;
  private loadGoal = 1;
  private readonly bagSwing = new Spring(1.5, 0.16);
  private readonly bagLift = new Spring(2.4, 0.2);

  constructor(seed: number) {
    super('llama', seed);
    this.reachDown = 2.4;
    this.neckGive = 0.4;
  }

  override setLoad(amount: number): void {
    this.loadGoal = sat(amount);
  }

  protected make(name: string, o: BehaviorOpts): Script {
    switch (name) {
      case 'walk':
        return this.parade(o);
      case 'rest':
        return this.kush(o);
      case 'react':
        return this.appraise();
      case 'petted':
        return this.permit();
      case 'haul':
        return this.haul(o);
      case 'auto':
        return this.live(o);
      default:
        return this.idle(o);
    }
  }

  private proud(): void {
    this.ch.aim('nose', -0.13, 2);
    this.ch.aim('neck', -0.08, 2);
    this.ch.aim('lid', 0.36, 2);
  }

  protected override *travel(to: THREE.Vector3, speed?: number): Script {
    this.proud();
    yield* super.travel(to, speed);
  }

  private *idle(o: BehaviorOpts): Script {
    this.stand();
    const end = this.t + this.span(o);
    while (this.t < end) {
      this.proud();
      this.ch.aim('chew', this.rng.chance(0.6) ? 0.8 : 0, 3);
      yield* this.lookAround(this.rng.range(4, 8));
      if (this.playerDistance() < 3.2 && this.rng.chance(0.4)) yield* this.appraise();
    }
  }

  private *parade(o: BehaviorOpts): Script {
    const self = this;
    yield* this.wander(o, function* () {
      self.proud();
      yield* self.lookAround(self.rng.range(2, 4));
      if (self.rng.chance(0.35)) yield* self.graze(3);
    });
  }

  /** Looks down its nose, looks away, then checks whether you are still there. */
  private *appraise(): Script {
    this.calm(4, ['lie']);
    this.ch.aim('chew', 0, 10);
    this.lookAtPlayer();
    this.ch.aim('nose', -0.3, 3);
    this.ch.aim('neck', -0.16, 3);
    this.ch.aim('lid', 0.5, 3);
    yield* this.hold(1.7, () => this.lookAtPlayer());
    this.emit('sound', 'llama-hum');
    const away = this.bearing(this.ctx.playerPos) > 0 ? -1.2 : 1.2;
    this.look(null);
    this.ch.aim('yaw', away, 3);
    this.ch.aim('lid', 0.85, 3);
    this.ch.aim('nose', -0.36, 3);
    yield* this.hold(2);
    this.ch.aim('lid', 0.1, 6);
    this.ch.aim(away > 0 ? 'earTwR' : 'earTwL', 1.2, 6);
    this.ch.aim('yaw', away * 0.25, 1.3);
    yield* this.hold(1.4);
    // A nod. You may stay.
    this.ch.aim('yaw', 0, 4);
    this.lookAtPlayer();
    this.ch.aim('nose', 0.28, 4);
    this.ch.aim('neck', 0.16, 4);
    yield* this.hold(0.6);
    this.calm(3, ['lie']);
    this.proud();
    yield* this.hold(0.9);
    this.look(null);
  }

  private *permit(): Script {
    this.calm(3, ['lie']);
    this.look(null);
    this.ch.aim('chew', 0, 10);
    this.ch.aim('nose', -0.42, 2.6);
    this.ch.aim('neck', -0.14, 2.6);
    this.ch.aim('lid', 0.7, 3);
    this.ch.aim('earBack', 0.45, 5);
    yield* this.hold(1.5);
    this.emit('sound', 'llama-hum');
    // Leans in by a few centimetres and admits nothing.
    this.ch.aim('lid', 1, 1.4);
    this.ch.aim('earBack', 0, 2);
    this.ch.aim('earOut', 0.35, 2);
    this.ch.aim('tilt', 0.24, 1.2);
    if (this.ch.get('lie') < 0.4) this.ch.aim('roll', 0.06, 1.2);
    yield* this.hold(3);
    this.calm(2.5, ['lie']);
    this.ch.aim('tall', 0.8, 5);
    this.ch.aim('lid', 0.1, 8);
    yield* this.hold(0.7);
    this.calm(3, ['lie']);
  }

  /** Kneels to be loaded at `target`, carries the harvest to `to`, kneels again. */
  private *haul(o: BehaviorOpts): Script {
    const from = (o.target ?? this.root.position).clone();
    const to = (o.to ?? this.ahead(3)).clone();
    this.stand();
    yield* this.travel(from);
    this.kneel();
    yield* this.hold(1.7);
    const start = this.loadGoal > 0.95 ? 0 : this.loadGoal;
    this.load = Math.min(this.load, start);
    yield* this.hold(1.8, (t) => (this.loadGoal = lerp(start, 1, sat(t / 1.6))));
    this.emit('help', 'haul-loaded', from);
    this.stand();
    yield* this.hold(1.3);
    yield* this.travel(to);
    this.kneel();
    yield* this.hold(1.7);
    yield* this.hold(1.5, (t) => (this.loadGoal = 1 - sat(t / 1.3)));
    this.loadGoal = 0;
    this.emit('help', 'haul', to);
    this.stand();
    yield* this.hold(1.4);
    yield* this.appraise();
  }

  private *live(o: BehaviorOpts): Script {
    let seen = -20;
    for (;;) {
      const r = this.rng.next();
      if (this.playerDistance() < 3 && this.t - seen > 24) {
        seen = this.t;
        yield* this.appraise();
      } else if (r < 0.5) yield* this.parade({ ...o, duration: this.rng.range(12, 22) });
      else if (r < 0.8) yield* this.idle({ duration: this.rng.range(6, 12) });
      else {
        yield* this.kush({ duration: this.rng.range(14, 24) });
        this.stand();
        yield* this.hold(1.5);
      }
    }
  }

  protected override cargo(dt: number, s: { ph: number; g: number; roll: number }): void {
    this.load = lerp(this.load, this.loadGoal, 1 - Math.exp(-5 * dt));
    const w = this.load;
    const sway = this.bagSwing.step(-s.roll * 1.6, dt);
    const bump = this.bagLift.step(Math.cos(s.ph * 2 + 0.9) * 0.05 * s.g, dt);
    const lie = this.ch.get('lie');
    for (const x of [1, -1]) {
      const n = x > 0 ? 'L' : 'R';
      const bag = this.rig.get(`bag${n}`);
      // Kneeling pushes the bags up and out along the ground.
      bag.rotation.set(bump * 0.6, 0, sway + x * (0.05 + 0.1 * bump + lie * 0.34 * w));
      bag.scale.set(lerp(0.5, 1, w), lerp(0.86, 1, w) + bump * 0.2, lerp(0.9, 1, w));
      this.rig.get(`spud${n}`).scale.setScalar(Math.max(0.0001, smooth(0.25, 0.85, w)));
    }
  }
}
