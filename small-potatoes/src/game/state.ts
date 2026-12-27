import { PLOTS } from '../world/layout';
import { isTuber } from '../content';
import { noise2 } from '../core/math';

export interface PlotState {
  crop: string | null;
  growth: number;
  /** 1 enormous, 0.5 merely ambitious. */
  giant?: number;
  /** Marked by a bird: gives a little extra. */
  sweet?: boolean;
}
export type Quality = 'auto' | 'low' | 'medium' | 'high';
export interface Settings {
  volume: number;
  quality: Quality;
}
export interface Carry {
  dish: string;
  name: string;
  tags: string[];
  parts: string[];
}
export interface GameState {
  v: 3;
  day: number;
  hour: number;
  phase: 'day' | 'dusk' | 'night';
  plots: Record<string, PlotState>;
  basket: Record<string, number>;
  larder: Record<string, number>;
  found: string[];
  dishes: string[];
  met: Record<string, number>;
  /** Day of each guest's last visit. */
  lastSeen: Record<string, number>;
  blessingsSeen: string[];
  /** Working today. */
  active: string[];
  /** Left last night, arriving at dawn. A trailing `~` marks the smaller, first-visits form. */
  pending: string[];
  rich: number;
  servedTonight: string[];
  /** Who will come this evening, settled each morning so they can be built in time. */
  cast: string[];
  carrying: Carry | null;
  hints: string[];
  /** Beds with weeds in them this morning. */
  weeds: string[];
  /** What the capybara dug up and left out. */
  finds: { key: string; id: string; x: number; z: number }[];
  /** The plot the condor circled today. */
  scouted: string;
  /** Animal jobs already done today. */
  chores: Record<string, number>;
  pos: [number, number];
}

const KEY = 'small-potatoes-save';
const SET = 'small-potatoes-settings';

export function fresh(): GameState {
  const plots: Record<string, PlotState> = {};
  PLOTS.forEach((p, i) => {
    const crop = p.bed.crop[p.bed.id === 'herbs' ? p.col % 4 : Math.floor(noise2(p.col * 0.6 + 3, p.bed.level * 7.1) * 1.999 * (p.bed.crop.length - 1) + 0.25)] ?? p.bed.crop[0]!;
    const n = noise2(i * 1.37, 5.5);
    const empty = p.bed.id !== 'herbs' && n < 0.24;
    plots[p.id] = { crop: empty ? null : crop, growth: empty ? 0 : n > 0.62 ? 0.35 + n * 0.4 : 1 };
  });
  return {
    v: 3, day: 1, hour: 7.6, phase: 'day', plots, basket: {}, larder: { amarilla: 4, huayro: 2, 'puma-maki': 1, muna: 2, huacatay: 1 }, found: ['muna', 'huacatay'], dishes: [], met: {}, lastSeen: {}, blessingsSeen: [], active: [], pending: [], rich: 0,
    servedTonight: [], cast: [], carrying: null, hints: [], weeds: ['l0a', 'l2a', 'l4b'], finds: [], scouted: '', chores: {}, pos: [1.6, 24.6],
  };
}

export function load(): GameState | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as GameState | null;
    if (!s || s.v !== 3) return null;
    return { ...fresh(), ...s, plots: { ...fresh().plots, ...s.plots } };
  } catch {
    return null;
  }
}
export function save(s: GameState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private browsing: the farm simply is not remembered */
  }
}
export const loadSettings = (): Settings => {
  try {
    return { volume: 0.7, quality: 'auto', ...(JSON.parse(localStorage.getItem(SET) ?? '{}') as Partial<Settings>) };
  } catch {
    return { volume: 0.7, quality: 'auto' };
  }
};
export const saveSettings = (s: Settings) => {
  try {
    localStorage.setItem(SET, JSON.stringify(s));
  } catch {
    /* settings last for this visit only */
  }
};

export const total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
export const add = (r: Record<string, number>, id: string, n = 1) => {
  r[id] = (r[id] ?? 0) + n;
  if (r[id]! <= 0) delete r[id];
};
export const owned = (s: GameState, id: string) => (s.basket[id] ?? 0) + (s.larder[id] ?? 0);
export const take = (s: GameState, id: string) => {
  if (s.larder[id]) add(s.larder, id, -1);
  else if (s.basket[id]) add(s.basket, id, -1);
};
export const pantry = (s: GameState): [string, number][] => {
  const ids = new Set([...Object.keys(s.larder), ...Object.keys(s.basket)]);
  return [...ids].map((id) => [id, owned(s, id)] as [string, number]).sort((a, b) => Number(isTuber(b[0])) - Number(isTuber(a[0])) || b[1] - a[1]);
};
