import type * as THREE from 'three';
import type { Input } from '../core/input';
import type { UI } from '../ui/ui';
import type { Particles } from '../world/particles';
import type { Crops } from '../world/crops';
import type { Kitchen } from '../world/kitchen';
import type { Cook } from './cook';
import type { Rig } from './rig';
import type { GameState } from './state';

/** What every hands-on activity needs from the game around it. */
export interface Env {
  scene: THREE.Scene;
  rig: Rig;
  input: Input;
  ui: UI;
  par: Particles;
  crops: Crops;
  kitchen: Kitchen;
  cook: Cook;
  state: GameState;
  /** One reusable light, always in the scene so shaders never recompile. */
  accent: THREE.PointLight;
  time: number;
  night: number;
  play(event: string, opts?: { gain?: number; pan?: number }): void;
  refreshCrops(hidden?: string): void;
}

/** A focused, hands-on moment that owns the camera until it is done. */
export interface Activity {
  update(dt: number): boolean;
  dispose(): void;
}
