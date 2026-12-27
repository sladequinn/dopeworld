import * as THREE from 'three';
import type { BoneDef } from './sculpt';

/** Bones that rest unrotated, so every joint angle reads as an offset from the sculpt. */
export class Rig {
  readonly bones = new Map<string, THREE.Bone>();
  readonly rest = new Map<string, THREE.Vector3>();
  readonly skeleton: THREE.Skeleton;
  readonly base: THREE.Bone;

  constructor(defs: BoneDef[]) {
    const list: THREE.Bone[] = [];
    const inverses: THREE.Matrix4[] = [];
    let base: THREE.Bone | null = null;
    for (const d of defs) {
      const b = new THREE.Bone();
      b.name = d.name;
      const at = new THREE.Vector3(...d.at);
      const parent = d.parent ? this.bones.get(d.parent) : undefined;
      if (parent && d.parent) {
        b.position.copy(at).sub(this.rest.get(d.parent)!);
        parent.add(b);
      } else {
        b.position.copy(at);
        base = b;
      }
      this.bones.set(d.name, b);
      this.rest.set(d.name, at);
      list.push(b);
      inverses.push(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
    }
    if (!base) throw new Error('A rig needs one bone without a parent');
    this.base = base;
    this.skeleton = new THREE.Skeleton(list, inverses);
  }

  get(name: string): THREE.Bone {
    const b = this.bones.get(name);
    if (!b) throw new Error(`Unknown bone ${name}`);
    return b;
  }

  /** Pose of a bone relative to the mesh, before the renderer updates matrices. */
  pose(bone: THREE.Bone, pos: THREE.Vector3, quat: THREE.Quaternion): void {
    pos.copy(bone.position);
    quat.copy(bone.quaternion);
    let p = bone.parent;
    while (p instanceof THREE.Bone) {
      pos.multiply(p.scale).applyQuaternion(p.quaternion).add(p.position);
      quat.premultiply(p.quaternion);
      p = p.parent;
    }
  }
}

const A = new THREE.Vector3();
const Q = new THREE.Quaternion();
const D = new THREE.Vector3();
const K = new THREE.Vector3();
const P = new THREE.Vector3();
const QU = new THREE.Quaternion();
const QL = new THREE.Quaternion();
const T = new THREE.Vector3();

export interface Limb {
  upper: THREE.Bone;
  lower: THREE.Bone;
  foot: THREE.Bone;
  restUpper: THREE.Vector3;
  restLower: THREE.Vector3;
  l1: number;
  l2: number;
  home: THREE.Vector3;
}

export function limb(rig: Rig, upper: string, lower: string, foot: string): Limb {
  const u = rig.rest.get(upper)!;
  const l = rig.rest.get(lower)!;
  const f = rig.rest.get(foot)!;
  const a = l.clone().sub(u);
  const b = f.clone().sub(l);
  return {
    upper: rig.get(upper),
    lower: rig.get(lower),
    foot: rig.get(foot),
    l1: a.length(),
    l2: b.length(),
    restUpper: a.normalize(),
    restLower: b.normalize(),
    home: f.clone(),
  };
}

/** Two-bone reach. `bend` points where the middle joint should stick out. */
export function reach(
  rig: Rig,
  l: Limb,
  target: THREE.Vector3,
  bend: THREE.Vector3,
  footQuat: THREE.Quaternion,
): void {
  rig.pose(l.upper, A, Q);
  const parent = l.upper.parent as THREE.Bone;
  rig.pose(parent, T, Q);
  D.copy(target).sub(A);
  const max = (l.l1 + l.l2) * 0.9995;
  const min = Math.abs(l.l1 - l.l2) * 1.05 + 0.01;
  const len = Math.min(max, Math.max(min, D.length()));
  D.normalize();
  const along = (l.l1 * l.l1 - l.l2 * l.l2 + len * len) / (2 * len);
  const out = Math.sqrt(Math.max(0, l.l1 * l.l1 - along * along));
  P.copy(bend).addScaledVector(D, -bend.dot(D)).normalize();
  K.copy(D).multiplyScalar(along).addScaledVector(P, out);
  T.copy(D).multiplyScalar(len).sub(K).normalize();
  QU.setFromUnitVectors(l.restUpper, K.normalize());
  QL.setFromUnitVectors(l.restLower, T);
  l.upper.quaternion.copy(Q.invert()).multiply(QU);
  l.lower.quaternion.copy(QU.invert()).multiply(QL);
  l.foot.quaternion.copy(QL.invert()).multiply(footQuat);
}
