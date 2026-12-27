import type { Guest, GuestDef, GuestId } from './types';
import { Hiker, Muleteer, Tourist, Weaver } from './people/travelers';
import { Amaru } from './spirits/amaru';
import { Apacheta } from './spirits/apacheta';
import { Chicotillos } from './spirits/chicotillos';
import { Huchuy } from './spirits/huchuy';
import { Muki } from './spirits/muki';
import { Phuska } from './spirits/phuska';
import { Phuyu } from './spirits/phuyu';
import { Ukuku } from './spirits/ukuku';
import { SPIRITS } from './writing/spirits';
import { TRAVELERS } from './writing/travelers';

export * from './types';

export const GUESTS: GuestDef[] = [...TRAVELERS, ...SPIRITS];

const BUILD: Record<GuestId, (def: GuestDef, visit: number) => Guest> = {
  hiker: (d) => new Hiker(d),
  weaver: (d) => new Weaver(d),
  muleteer: (d) => new Muleteer(d),
  tourist: (d, v) => new Tourist(d, v),
  huchuy: (d, v) => new Huchuy(d, v),
  ukuku: (d, v) => new Ukuku(d, v),
  muki: (d) => new Muki(d),
  amaru: (d) => new Amaru(d),
  apacheta: (d, v) => new Apacheta(d, v),
  phuska: (d) => new Phuska(d),
  phuyu: (d) => new Phuyu(d),
  chicotillos: (d) => new Chicotillos(d),
};

/**
 * Place the root, add it to the scene and call `update` every frame: arrival plays by itself.
 * `visit` (from 1) dresses the guest for that point in their story.
 */
export function createGuest(id: GuestId, opts: { visit?: number } = {}): Guest {
  const def = GUESTS.find((g) => g.id === id);
  if (!def) throw new Error(`guests: no guest called "${id}"`);
  return BUILD[id](def, opts.visit ?? 1);
}
