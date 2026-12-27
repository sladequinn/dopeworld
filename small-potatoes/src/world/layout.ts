import { clamp, fbm, lerp, ridged, smooth } from '../core/math';

/**
 * The ridge is described in (x, s): s runs down the slope and follows the curve of the terraces.
 * +Z is downhill, toward the sea of clouds.
 */
export interface Level {
  front: number;
  back: number;
  h: number;
}
const FRONTS = [26, 19.5, 13.5, 7.5, -6, -12, -17.5, -23, -31];
const HEIGHTS = [0, 1.8, 3.6, 5.4, 7.4, 9.2, 11, 12.8];
export const LEVELS: Level[] = HEIGHTS.map((h, i) => ({ front: FRONTS[i]!, back: FRONTS[i + 1]!, h }));
export const TOP_S = -31;
export const BOTTOM_S = 26;
export const CLOUD_Y = -9;

export function contour(x: number, z: number): number {
  return 0.011 * x * x + 0.9 * Math.sin(0.13 * x + 1 + 0.05 * z) + 0.4 * Math.sin(0.29 * x + 2.1) - 1.1;
}
export const sAt = (x: number, z: number) => z + contour(x, z);
export function zAt(s: number, x: number): number {
  let z = s;
  for (let i = 0; i < 5; i++) z = s - contour(x, z);
  return z;
}
export const halfWidth = (s: number) => lerp(31, 14, clamp((26 - s) / 57));

export function levelIndex(s: number): number {
  for (let i = LEVELS.length - 1; i > 0; i--) if (s < LEVELS[i]!.front) return i;
  return 0;
}

export interface Stair {
  x: number;
  w: number;
  zTop: number;
  low: number;
  high: number;
  steps: number;
  rise: number;
  run: number;
  len: number;
}
const STAIR_X = [-1, 1.4, -0.6, -4.2, -3, -4.6, -2.6];
export const STAIRS: Stair[] = STAIR_X.map((x, i) => {
  const low = HEIGHTS[i]!;
  const high = HEIGHTS[i + 1]!;
  const steps = Math.round((high - low) / 0.215);
  const run = 0.34;
  return { x, w: 2.3, zTop: zAt(FRONTS[i + 1]!, x) + 0.05, low, high, steps, rise: (high - low) / steps, run, len: steps * run };
});
export const GATE: Stair = (() => {
  const steps = 38;
  const run = 0.42;
  const high = 0;
  const low = -7.6;
  return { x: 0, w: 2.8, zTop: zAt(26, 0) + 0.05, low, high, steps, rise: 0.2, run, len: steps * run };
})();
export const ALL_STAIRS = [GATE, ...STAIRS];

/** Cantilevered steps set into the wall face, as on real andenes. */
export interface FlyingSteps {
  boundary: number;
  x0: number;
  dir: 1 | -1;
  n: number;
  low: number;
  high: number;
}
export const FLYING: FlyingSteps[] = [
  { boundary: 1, x0: 15.2, dir: 1 },
  { boundary: 2, x0: -15.5, dir: -1 },
  { boundary: 4, x0: 9.5, dir: 1 },
  { boundary: 5, x0: 9.6, dir: 1 },
  { boundary: 6, x0: 8.8, dir: 1 },
].map((f) => {
  const low = HEIGHTS[f.boundary - 1]!;
  const high = HEIGHTS[f.boundary]!;
  return { ...f, dir: f.dir as 1 | -1, n: Math.round((high - low) / 0.3), low, high };
});
export const FLY_SPACING = 0.44;
export const FLY_DEPTH = 0.8;

export const SPRING = { x: -15.2, z: zAt(1.2, -15.2), rx: 3.7, rz: 2.7, depth: 0.55 };
export const SPRING_Y = 5.4 - 0.12;
export const CHANNEL_X = -12.4;
export const KITCHEN = { x: 8.4, z: zAt(0.4, 8.4), y: 5.4, w: 8.2, d: 6.2 };

export interface BedDef {
  id: string;
  level: number;
  x0: number;
  x1: number;
  s: number;
  crop: string[];
}
export const BEDS: BedDef[] = [
  { id: 'l0a', level: 0, x0: -12.5, x1: -4.6, s: 23, crop: ['camote'] },
  { id: 'l0b', level: 0, x0: 4.4, x1: 12.4, s: 23, crop: ['amarilla'] },
  { id: 'l1a', level: 1, x0: -11.4, x1: -4.4, s: 16.7, crop: ['amarilla', 'peruanita'] },
  { id: 'l1b', level: 1, x0: 5.4, x1: 13.2, s: 16.7, crop: ['peruanita'] },
  { id: 'l2a', level: 2, x0: -11, x1: -4.4, s: 10.7, crop: ['huayro'] },
  { id: 'l2b', level: 2, x0: 4.6, x1: 12.4, s: 10.7, crop: ['huayro', 'peruanita'] },
  { id: 'herbs', level: 3, x0: -8.6, x1: -3.4, s: 4.7, crop: ['muna', 'huacatay', 'hierba-luisa', 'manzanilla'] },
  { id: 'l4a', level: 4, x0: -12.6, x1: -7, s: -8.8, crop: ['olluco'] },
  { id: 'l4b', level: 4, x0: 0.6, x1: 8.2, s: -8.8, crop: ['puma-maki'] },
  { id: 'l5a', level: 5, x0: -12, x1: -7.6, s: -14.6, crop: ['oca'] },
  { id: 'l5b', level: 5, x0: -0.4, x1: 7.6, s: -14.6, crop: ['qachun-waqachi', 'puma-maki'] },
  { id: 'l6a', level: 6, x0: -11, x1: -6.4, s: -20.1, crop: ['mashua'] },
  { id: 'l6b', level: 6, x0: 0.4, x1: 7, s: -20.1, crop: ['queqorani'] },
];
export const BED_HALF = 1.12;
export const PLOT_STEP = 1.12;

export interface PlotPos {
  id: string;
  bed: BedDef;
  x: number;
  z: number;
  y: number;
  col: number;
  row: number;
}
export const PLOTS: PlotPos[] = BEDS.flatMap((bed) => {
  const n = Math.floor((bed.x1 - bed.x0) / PLOT_STEP);
  const pad = (bed.x1 - bed.x0 - (n - 1) * PLOT_STEP) / 2;
  const out: PlotPos[] = [];
  for (let col = 0; col < n; col++) for (let row = 0; row < 2; row++) {
    const x = bed.x0 + pad + col * PLOT_STEP;
    out.push({ id: `${bed.id}-${col}-${row}`, bed, x, z: zAt(bed.s + (row - 0.5) * 1.12, x), y: LEVELS[bed.level]!.h, col, row });
  }
  return out;
});

export function naturalHeight(x: number, z: number): number {
  const s = sAt(x, z);
  let h: number;
  if (s > BOTTOM_S) h = -1.1 - (s - BOTTOM_S) * 0.49 - ((s - BOTTOM_S) / 16) ** 2 * 2.2;
  else if (s > TOP_S) h = ((BOTTOM_S - s) / 57) * 12.8 - 0.6;
  else {
    const u = TOP_S - s;
    h = 12.4 + smooth(0, 22, u) * 11 - Math.max(0, u - 26) * 0.85;
  }
  const over = Math.max(0, Math.abs(x) - halfWidth(s));
  h -= over * 0.72 + (over / 9) ** 2 * 1.6;
  const rough = smooth(0, 7, over + Math.max(0, s - BOTTOM_S - 1) * 0.6 + Math.max(0, TOP_S - s) * 0.7);
  h += (fbm(x * 0.11 + 30, z * 0.11 + 30, 4, 3) - 0.5) * 6 * rough;
  const crag = smooth(1, 14, TOP_S - s) + smooth(4, 16, over) * 0.5;
  if (crag > 0) h += (ridged(x * 0.045 + 12.4, z * 0.045 + 5.2, 5, 8) - 0.28) * 15 * crag;
  return h;
}

/** 0 on the terraces, 1 on the wild slope. */
export function wildness(x: number, z: number): number {
  const s = sAt(x, z);
  const over = Math.abs(x) - halfWidth(s);
  return Math.max(smooth(0, 3.2, over), s < TOP_S ? smooth(0, 3, TOP_S - s) : 0, s > BOTTOM_S ? 1 : 0);
}

const springBowl = (x: number, z: number) => {
  const q = ((x - SPRING.x) / SPRING.rx) ** 2 + ((z - SPRING.z) / SPRING.rz) ** 2;
  return q < 1.25 ? -SPRING.depth * (1 - smooth(0.45, 1.15, q)) : 0;
};

export function groundAt(x: number, z: number): number {
  for (const st of ALL_STAIRS) {
    if (Math.abs(x - st.x) < st.w / 2 && z > st.zTop - 0.05 && z < st.zTop + st.len) {
      const t = (st.zTop + st.len - z) / st.len;
      return Math.min(st.high, st.low + t * (st.high - st.low) + st.rise * 0.45);
    }
  }
  const s = sAt(x, z);
  for (const f of FLYING) {
    const run = (x - f.x0) * f.dir;
    if (run < 0 || run > f.n * FLY_SPACING) continue;
    const zw = zAt(FRONTS[f.boundary]!, x);
    if (z > zw && z < zw + FLY_DEPTH) return Math.min(f.high, f.low + (run / (f.n * FLY_SPACING)) * (f.high - f.low) + 0.16);
  }
  const wild = wildness(x, z);
  if (wild >= 1) return naturalHeight(x, z);
  const terr = LEVELS[levelIndex(s)]!.h + springBowl(x, z);
  if (onDeck(x, z)) return KITCHEN.y + 0.2;
  return wild > 0 ? lerp(terr, naturalHeight(x, z), wild) : terr;
}

export const onDeck = (x: number, z: number) => Math.abs(x - KITCHEN.x) < KITCHEN.w / 2 && Math.abs(z - KITCHEN.z) < KITCHEN.d / 2;

/** Waypoints for walking between two points by the main stairs. */
export function route(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] {
  const li = (p: { x: number; z: number }) => (sAt(p.x, p.z) > BOTTOM_S + 0.3 ? -1 : levelIndex(sAt(p.x, p.z)));
  let a = li(from);
  const b = li(to);
  const out: { x: number; z: number }[] = [];
  while (a !== b) {
    const up = b > a;
    const st = ALL_STAIRS[up ? a + 1 : a]!;
    const top = { x: st.x, z: st.zTop - 0.7 };
    const bottom = { x: st.x, z: st.zTop + st.len + 0.5 };
    const onIt = Math.abs(from.x - st.x) < st.w / 2 && from.z > st.zTop - 1 && from.z < st.zTop + st.len + 0.6 && out.length === 0;
    if (up) out.push(...(onIt ? [top] : [bottom, top]));
    else out.push(...(onIt ? [bottom] : [top, bottom]));
    a += up ? 1 : -1;
  }
  out.push({ x: to.x, z: to.z });
  return out;
}

export interface Obstacle {
  x: number;
  z: number;
  r: number;
}
export const OBSTACLES: Obstacle[] = [];

/** Walkable stone path as a polyline up the slope, used to pave the ground and place lanterns. */
export const PATH: { x: number; z: number }[] = (() => {
  const p: { x: number; z: number }[] = [{ x: 0, z: GATE.zTop + GATE.len }, { x: 0, z: GATE.zTop }];
  for (const st of STAIRS) p.push({ x: st.x, z: st.zTop + st.len + 0.2 }, { x: st.x, z: st.zTop - 0.4 });
  p.push({ x: 0, z: zAt(-27, 0) });
  return p;
})();
const SPURS: { x: number; z: number }[][] = [
  [{ x: -0.6, z: zAt(6.6, -0.6) }, { x: 2.4, z: zAt(4.6, 2.4) }, { x: 5.4, z: KITCHEN.z + 3.9 }, { x: KITCHEN.x + 4.6, z: KITCHEN.z + 4 }],
  [{ x: 2.4, z: zAt(4.6, 2.4) }, { x: 0.4, z: zAt(0.6, 0.4) }, { x: -4.2, z: zAt(-1.6, -4.2) }],
  [{ x: 0.4, z: zAt(0.6, 0.4) }, { x: -6, z: zAt(1.2, -6) }, { x: SPRING.x + SPRING.rx + 0.8, z: SPRING.z }],
];

const segDist = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
};
export function pathDistance(x: number, z: number): number {
  let d = 99;
  for (let i = 0; i < PATH.length - 1; i++) d = Math.min(d, segDist(x, z, PATH[i]!, PATH[i + 1]!));
  for (const s of SPURS) for (let i = 0; i < s.length - 1; i++) d = Math.min(d, segDist(x, z, s[i]!, s[i + 1]!));
  return d;
}
export function bedMask(x: number, z: number): number {
  const s = sAt(x, z);
  let m = 0;
  for (const b of BEDS) {
    const e = Math.min(x - b.x0, b.x1 - x, BED_HALF - Math.abs(s - b.s));
    if (e > -0.4) m = Math.max(m, smooth(-0.15, 0.25, e));
  }
  return m;
}

export interface Box {
  x: number;
  z: number;
  hw: number;
  hd: number;
}
export const BOXES: Box[] = [];

/** Kitchen fittings in local coordinates (origin on the deck centre, +Z toward the guests). */
export const K = {
  deck: 0.2,
  counterZ: 1.3,
  counterY: 1.02,
  counterHalf: 2.5,
  boardX: -0.55,
  potX: 1.05,
  cupX: 1.95,
  stools: [-2.1, -0.7, 0.7, 2.1],
  stoolZ: 2.18,
  stoolY: 0.62,
  oven: { x: -2.55, z: -1.75 },
  bed: { x: 5.6, z: -0.6 },
  larder: { x: 3.15, z: -1.7 },
} as const;
export const kitchenPoint = (x: number, z: number) => ({ x: KITCHEN.x + x, z: KITCHEN.z + z });
