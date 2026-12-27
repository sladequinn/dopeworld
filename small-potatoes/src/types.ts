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
