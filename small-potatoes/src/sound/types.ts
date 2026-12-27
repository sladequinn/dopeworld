import type * as THREE from 'three';

export interface WorldCtx {
  time: number;
  hour: number;
  night: number;
  playerPos: THREE.Vector3;
  groundAt(x: number, z: number): number;
}

/** Nearness values run from 0 (out of earshot) to 1 (right beside it). */
export interface SoundCtx extends WorldCtx {
  fireNear: number;
  potNear: number;
  springNear: number;
}

/** The only fields the mix reads, so previews need not fake a whole world. */
export type SoundState = Pick<SoundCtx, 'hour' | 'night' | 'fireNear' | 'potNear' | 'springNear'>;

export interface Soundscape {
  /** Call from a click or key press. Safe to call more than once. */
  start(): Promise<void>;
  update(dt: number, ctx: SoundCtx): void;
  /** Unknown events are ignored. `gain` is linear, `pan` runs from -1 to 1. */
  play(event: string, opts?: PlayOpts): void;
  /** 0..1 on a perceptual curve: 0.5 sounds about half as loud. */
  setVolume(v: number): void;
}

export interface PlayOpts {
  gain?: number;
  pan?: number;
}

export const SOUND_EVENTS = [
  'dig', 'pop', 'pluck', 'plant', 'step-stone', 'step-grass',
  'peel', 'chop', 'sizzle', 'stir', 'pour', 'serve',
  'lantern', 'bell', 'spirit-arrive', 'blessing', 'discover', 'ui',
  'alpaca-hum', 'llama-hum', 'vizcacha-chirp', 'capybara-purr', 'hummingbird',
] as const;

export type SoundEvent = (typeof SOUND_EVENTS)[number];

export function isSoundEvent(name: string): name is SoundEvent {
  return (SOUND_EVENTS as readonly string[]).includes(name);
}
