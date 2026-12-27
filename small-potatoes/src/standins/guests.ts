import * as THREE from 'three';
import type { Creature, WorldCtx } from '../types';
import { angleDelta } from '../core/math';
import { at, blob, lathe, merge, paint } from '../world/geo';
import { surf, textileTexture } from '../world/materials';

export interface GuestDef {
  id: string;
  name: string;
  kind: 'traveler' | 'spirit';
  intro: string;
  appetite: string[];
  orderLines: string[];
  thanksLines: string[];
  story: string[];
  blessing?: { id: string; description: string };
}
export interface Guest extends Creature {
  def: GuestDef;
  goTo(p: THREE.Vector3): Promise<void>;
  sit(): void;
  eat(): Promise<void>;
  react(mood: string): void;
  leave(): Promise<void>;
}

export const GUESTS: GuestDef[] = [
  { id: 'gary', name: 'Gary from Ohio', kind: 'traveler', intro: 'Has hiked nine hours to ask about yams.', appetite: ['picarones', 'sweet', 'warm'], orderLines: ['One yam, please. The orange kind. At home the can says yam.'], thanksLines: ['So that was a sweet potato. And that purple one is a potato. And I have been lied to by a can.'], story: ['Gary learned that yams are from somewhere else entirely.'] },
  { id: 'walker', name: 'Doña Eulalia', kind: 'traveler', intro: 'Walks the ridge selling thread, mostly for the views.', appetite: ['locro', 'hearty', 'creamy'], orderLines: ['Something with some weight to it. It is a long way down.'], thanksLines: ['That will carry me to the next valley. Maybe the one after.'], story: ['Eulalia has crossed this pass four hundred times and still stops for the view.'], blessing: { id: 'rare-seed', description: 'Leaves a folded packet of seed potatoes.' } },
  { id: 'mist', name: 'The One Who Folds Fog', kind: 'spirit', intro: 'Arrives already sitting down.', appetite: ['mate-de-muna', 'calm', 'earthy'], orderLines: ['Something quiet, in a bowl or a cup.'], thanksLines: ['I will be a small rain, over there, by your terraces.'], story: ['It folds the fog each morning and puts it away.'], blessing: { id: 'rain', description: 'Soft rain on the terraces.' } },
  { id: 'lampkeeper', name: 'Old Wick', kind: 'spirit', intro: 'Smells faintly of a candle just blown out.', appetite: ['huatia', 'smoky', 'warm'], orderLines: ['Anything that has been near a fire.'], thanksLines: ['Your lamps are good lamps. I have had a word with them.'], story: ['Wick remembers every lamp on this road by name.'], blessing: { id: 'glow', description: 'Lanterns burn richer.' } },
];

/** Plain cloaked figures that hold the guests' places until the real cast arrives. */
export function createGuest(id: string): Guest {
  const def = GUESTS.find((g) => g.id === id)!;
  const root = new THREE.Group();
  const i = GUESTS.indexOf(def);
  const t = textileTexture(60 + i);
  t.repeat.set(3, 1);
  const cloak = new THREE.Mesh(lathe([[0.02, 1.2], [0.14, 1.15], [0.25, 0.8], [0.3, 0.35], [0.36, 0.02], [0.3, 0.02]], 26, 0.06, i), surf({ kind: 'cloth', color: 0xffffff, map: t, space: 'object', scale: 2 }));
  const spirit = def.kind === 'spirit';
  const head = new THREE.Mesh(merge([paint(at(blob(0.2, 3, 0.05), 0, 1.33, 0), spirit ? 0xdfe6ff : 0xb5734a), ...[-1, 1].map((s) => paint(at(new THREE.SphereGeometry(0.022, 8, 8), s * 0.07, 1.35, 0.185), 0x1a1016)), paint(at(lathe([[0.02, 0.16], [0.12, 0.14], [0.15, 0.02], [0.3, 0.0], [0.29, -0.01]], 24), 0, 1.44, -0.01), [0xd9b36a, 0x7c1f35, 0x4a5aa8, 0xc9752f][i]!)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: spirit ? 0x222a55 : 0 }));
  for (const m of [cloak, head]) {
    m.castShadow = true;
    root.add(m);
  }
  let target: THREE.Vector3 | null = null;
  let done: (() => void) | null = null;
  let eating = 0;
  let fade = 1;
  let leaving = false;
  let hop = 0;
  let seated = false;
  return {
    def,
    root,
    goTo(p) {
      seated = false;
      target = p.clone();
      return new Promise((r) => (done = r));
    },
    sit() {
      seated = true;
    },
    eat() {
      eating = 5;
      return new Promise((r) => setTimeout(r, 5000));
    },
    react() {
      hop = 1;
    },
    leave() {
      leaving = true;
      return new Promise((r) => setTimeout(r, 1800));
    },
    update(dt: number, ctx: WorldCtx) {
      hop = Math.max(0, hop - dt);
      eating = Math.max(0, eating - dt);
      if (target) {
        const dx = target.x - root.position.x;
        const dz = target.z - root.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.08) {
          target = null;
          const r = done;
          done = null;
          r?.();
        } else {
          const s = Math.min(d, dt * 1.9);
          root.position.x += (dx / d) * s;
          root.position.z += (dz / d) * s;
          root.rotation.y += angleDelta(root.rotation.y, Math.atan2(dx, dz)) * Math.min(1, dt * 7);
          root.position.y = ctx.groundAt(root.position.x, root.position.z) + Math.abs(Math.sin(ctx.time * 6)) * 0.05;
        }
      }
      head.position.y = Math.sin(ctx.time * (eating ? 9 : 1.6)) * (eating ? 0.03 : 0.008) + Math.sin(hop * 9) * 0.06 * hop;
      cloak.scale.y = seated ? 0.86 : 1;
      if (seated) head.position.y -= 0.17;
      if (leaving) {
        fade = Math.max(0, fade - dt * 0.7);
        root.scale.set(1, fade, 1);
      }
    },
    dispose() {
      cloak.geometry.dispose();
      head.geometry.dispose();
    },
  };
}
