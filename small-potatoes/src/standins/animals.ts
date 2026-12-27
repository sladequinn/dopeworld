import * as THREE from 'three';
import type { Creature, WorldCtx } from '../types';
import { angleDelta } from '../core/math';
import { at, blob, merge, paint } from '../world/geo';

export type AnimalKind = 'capybara' | 'alpaca' | 'llama' | 'vizcacha' | 'condor' | 'hummingbird';
export interface Animal extends Creature {
  kind: AnimalKind;
  setBehavior(name: string, opts?: Record<string, unknown>): void;
  goTo(p: THREE.Vector3): Promise<void>;
  pet(): void;
  setLoad(v: number): void;
}
const LOOK: Record<AnimalKind, { c: number; s: number; neck: number; leg: number }> = {
  capybara: { c: 0x8d6238, s: 0.36, neck: 0.1, leg: 0.12 },
  alpaca: { c: 0xf0e2c8, s: 0.36, neck: 0.55, leg: 0.4 },
  llama: { c: 0xb98a5c, s: 0.4, neck: 0.72, leg: 0.52 },
  vizcacha: { c: 0x9a8f80, s: 0.15, neck: 0.03, leg: 0.05 },
  condor: { c: 0x1b1a20, s: 0.3, neck: 0.1, leg: 0 },
  hummingbird: { c: 0x1f8f76, s: 0.04, neck: 0.01, leg: 0 },
};

/** Simple rounded animals that hold places until the real herd arrives. */
export function createAnimal(kind: AnimalKind, opts: { seed?: number } = {}): Animal {
  const root = new THREE.Group();
  const l = LOOK[kind];
  const g: THREE.BufferGeometry[] = [paint(at(blob(l.s, 2, 0.08, 1.5, opts.seed ?? 1), 0, l.leg + l.s * 0.8, 0, 0, 0, 0, [0.85, 0.85, 1.3]), l.c, 0.2)];
  const hy = l.leg + l.s + l.neck;
  g.push(paint(at(blob(l.s * 0.45, 2, 0.06), 0, hy, l.s * 1.25, 0, 0, 0, [0.85, 0.85, 1.25]), l.c, 0.2));
  if (l.neck > 0.3) g.push(paint(at(new THREE.CylinderGeometry(l.s * 0.32, l.s * 0.46, l.neck, 10), 0, hy - l.neck * 0.5, l.s * 1.05, 0, 0.1), l.c, 0.2));
  for (const s of [-1, 1]) {
    g.push(paint(at(new THREE.SphereGeometry(l.s * 0.06, 6, 6), s * l.s * 0.3, hy + l.s * 0.1, l.s * 1.6), 0x120c0c));
    g.push(paint(at(new THREE.ConeGeometry(l.s * 0.12, l.s * (kind === 'vizcacha' ? 1.1 : 0.45), 6), s * l.s * 0.22, hy + l.s * 0.5, l.s * 1.1), l.c));
    for (const f of [-1, 1]) if (l.leg) g.push(paint(at(new THREE.CylinderGeometry(l.s * 0.15, l.s * 0.13, l.leg + 0.1, 7), s * l.s * 0.45, l.leg / 2, f * l.s * 0.7), l.c));
    if (kind === 'condor') g.push(paint(at(new THREE.BoxGeometry(1.3, 0.03, 0.45), s * 0.8, l.s, 0, 0, 0, s * 0.12), l.c));
  }
  const body = new THREE.Mesh(merge(g), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  body.castShadow = true;
  root.add(body);
  const bag = new THREE.Mesh(blob(0.24, 2, 0.1), new THREE.MeshStandardMaterial({ color: 0xa3182f, roughness: 1 }));
  bag.position.y = 0.95;
  bag.visible = false;
  root.add(bag);
  let target: THREE.Vector3 | null = null;
  let done: (() => void) | null = null;
  let hop = 0;
  return {
    kind,
    root,
    setBehavior() {},
    goTo(p) {
      target = p.clone();
      return new Promise((r) => (done = r));
    },
    pet() {
      hop = 1;
    },
    setLoad(v) {
      bag.visible = kind === 'llama' && v > 0.02;
      bag.scale.set(1.5 + v * 0.5, 0.5 + v * 0.6, 1);
    },
    update(dt: number, ctx: WorldCtx) {
      hop = Math.max(0, hop - dt);
      body.scale.y = 1 + Math.sin(ctx.time * 1.8 + (opts.seed ?? 0)) * 0.012 + Math.sin(hop * 12) * 0.06 * hop;
      if (!target) return;
      const dx = target.x - root.position.x;
      const dz = target.z - root.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.1) {
        target = null;
        const r = done;
        done = null;
        r?.();
        return;
      }
      const s = Math.min(d, dt * 1.6);
      root.position.x += (dx / d) * s;
      root.position.z += (dz / d) * s;
      root.position.y = ctx.groundAt(root.position.x, root.position.z) + Math.abs(Math.sin(ctx.time * 7)) * 0.03;
      root.rotation.y += angleDelta(root.rotation.y, Math.atan2(dx, dz)) * Math.min(1, dt * 5);
    },
    dispose() {
      body.geometry.dispose();
    },
  };
}
