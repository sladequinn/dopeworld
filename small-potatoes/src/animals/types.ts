import type * as THREE from 'three';

export interface WorldCtx {
  time: number;
  hour: number;
  night: number;
  playerPos: THREE.Vector3;
  groundAt(x: number, z: number): number;
}

export interface Creature {
  root: THREE.Object3D;
  update(dt: number, ctx: WorldCtx): void;
  dispose(): void;
}

export type AnimalKind =
  | 'capybara'
  | 'alpaca'
  | 'llama'
  | 'vizcacha'
  | 'condor'
  | 'hummingbird';

/** Things a capybara will patiently carry on its head. */
export type Balanced = 'none' | 'potato' | 'lime' | 'flower';

export interface BehaviorOpts {
  /** Where a helpful behavior happens: the buried tuber, the weedy bed, the arriving guest. */
  target?: THREE.Vector3;
  /** Second stop, used by the llama's `haul`. */
  to?: THREE.Vector3;
  /** Flowers to visit, used by the hummingbird's `pollinate`. */
  targets?: THREE.Vector3[];
  /** The way those flowers open, so the bird feeds from the front. Defaults to its side of arrival. */
  facing?: THREE.Vector3;
  /** Centre of the patch the animal roams. Defaults to where it stands. */
  home?: THREE.Vector3;
  /** How far it roams from `home`, or the radius of a flying circle. */
  radius?: number;
  /** Seconds before an open-ended behavior finishes and the animal goes idle. */
  duration?: number;
  /** World height of the spring's surface, used by `soak`. */
  waterY?: number;
  /** What sits on a capybara's head. */
  balance?: Balanced;
  /** Flight height above ground for the condor. */
  altitude?: number;
  /** Return false for spots a roaming animal must not walk to. */
  canStand?: (x: number, z: number) => boolean;
}

/**
 * `sound` ids are the event names of the Sound area. `help` fires at the moment a
 * helpful behavior pays off, with `position` at the spot that matters.
 */
export interface AnimalEvent {
  type: 'sound' | 'help';
  id: string;
  position: THREE.Vector3;
}

export interface Animal extends Creature {
  readonly kind: AnimalKind;
  readonly seed: number;
  /** Every name `setBehavior` accepts for this kind. */
  readonly behaviors: readonly string[];
  /** The behavior running now. */
  readonly behavior: string;
  /**
   * Starts a behavior. The promise settles when it finishes or something else
   * replaces it, so it never hangs. Unknown names fall back to `idle`.
   */
  setBehavior(name: string, opts?: BehaviorOpts): Promise<void>;
  /** Travels over `groundAt`. Settles on arrival, or when interrupted. */
  goTo(point: THREE.Vector3): Promise<void>;
  /** A stroke of the player's hand. Resumes the earlier behavior afterwards. */
  pet(): void;
  /** Llama saddlebags, 0 empty to 1 full. Other kinds ignore it. */
  setLoad(amount: number): void;
  /** World position of the head, for hearts, speech or a camera target. */
  headPosition(out: THREE.Vector3): THREE.Vector3;
  onEvent: ((event: AnimalEvent) => void) | null;
  /** Plans walks around walls and props. Without it, animals walk in a straight line. */
  pathfinder: ((from: THREE.Vector3, to: THREE.Vector3) => THREE.Vector3[]) | null;
}
