import type * as THREE from 'three';

export interface WorldCtx {
  time: number; // seconds since start
  hour: number; // 0..24
  night: number; // 0 full day .. 1 full night
  playerPos: THREE.Vector3;
  groundAt(x: number, z: number): number;
}

export interface Creature {
  root: THREE.Object3D;
  update(dt: number, ctx: WorldCtx): void;
  dispose(): void;
}

export type SpiritId =
  | 'huchuy'
  | 'ukuku'
  | 'muki'
  | 'amaru'
  | 'apacheta'
  | 'phuska'
  | 'phuyu'
  | 'chicotillos';
export type TravelerId = 'hiker' | 'weaver' | 'muleteer' | 'tourist';
export type GuestId = SpiritId | TravelerId;

export type Mood = 'happy' | 'delighted' | 'surprised' | 'puzzled' | 'moved';

export type GuestState =
  | 'arriving'
  | 'idle'
  | 'walking'
  | 'sitting'
  | 'eating'
  | 'reacting'
  | 'leaving'
  | 'gone';

export interface Appetite {
  /** Dish and tea ids, favourite first. */
  dishes: string[];
  /** Loose flavor tags, for matching dishes the list does not name. */
  flavors: string[];
}

export interface StoryBeat {
  /** 1 for the first visit. After the last beat, keep using `orderLines`. */
  visit: number;
  title: string;
  /** Spoken on arrival, before the order. */
  lines: string[];
  /** Spoken after eating, in place of `thanksLines`. */
  after?: string[];
  /** Dish or crop ids that this beat talks about, if the kitchen wants to set them out. */
  features?: string[];
}

export interface Blessing {
  id: string;
  description: string;
}

export interface GuestDef {
  id: GuestId;
  name: string;
  kind: 'traveler' | 'spirit';
  /** One line for a guest book or a first meeting. */
  intro: string;
  appetite: Appetite;
  orderLines: string[];
  thanksLines: string[];
  /** Said when served something outside the appetite. Never a complaint. */
  oddDishLines: string[];
  story: StoryBeat[];
  blessing?: Blessing;
  /** The visit on which the blessing is first given. */
  blessingVisit?: number;
  /** `stool` guests sit at `sit({ height })`; `floor` guests settle on open ground. */
  seat: 'stool' | 'floor';
  /** Standing height and the clear radius needed around the seat, in metres. */
  height: number;
  radius: number;
  /** How to say a Quechua name, and what it means. */
  note?: string;
}

export interface SitOptions {
  /** Seat height above the ground. Defaults to 0.46. */
  height?: number;
  /** World-space point to face once seated, usually the table. */
  face?: THREE.Vector3;
}

export interface Guest extends Creature {
  readonly def: GuestDef;
  readonly state: GuestState;
  /** Resolves on arrival. Starts by itself on the first `update`; call it only to wait for it. */
  arrive(): Promise<void>;
  goTo(point: THREE.Vector3): Promise<void>;
  sit(opts?: SitOptions): Promise<void>;
  stand(): Promise<void>;
  eat(): Promise<void>;
  react(mood: Mood | string): Promise<void>;
  /** Resolves when nothing is left to see; remove and `dispose` it then. */
  leave(): Promise<void>;
  /** World position for a speech bubble. */
  speechPoint(out: THREE.Vector3): THREE.Vector3;
  /** Set for guests that carry their own light. Attach a pooled light here if one is free. */
  lamp?: { anchor: THREE.Object3D; color: number };
}
