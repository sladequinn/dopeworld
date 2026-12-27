import * as THREE from 'three';

const d = new THREE.Vector3();
const p = new THREE.Vector3();
const n = new THREE.Vector3();
const u = new THREE.Vector3();
const w = new THREE.Vector3();
const z = new THREE.Vector3();
const m = new THREE.Matrix4();
const qu = new THREE.Quaternion();
const ql = new THREE.Quaternion();
const inv = new THREE.Quaternion();

export interface Limb {
  upper: THREE.Object3D;
  lower: THREE.Object3D;
  end: THREE.Object3D;
  l1: number;
  l2: number;
  /** +1 when the joint bends backward (elbow), -1 when it bends forward (knee). */
  bend: 1 | -1;
}

function basis(yNeg: THREE.Vector3, x: THREE.Vector3, out: THREE.Quaternion): void {
  yNeg.negate();
  z.crossVectors(x, yNeg).normalize();
  m.makeBasis(x, yNeg, z);
  out.setFromRotationMatrix(m);
}

/**
 * Two-bone reach. Segments hang along -Y. `target` and `pole` are in the space of the upper bone's
 * parent. `endQ`, if given, is the orientation the hand or foot should keep in that same space.
 */
export function reach(
  limb: Limb,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  endQ?: THREE.Quaternion,
): void {
  const { upper, lower, end, l1, l2, bend } = limb;
  d.subVectors(target, upper.position);
  const raw = d.length() || 1e-4;
  const dist = Math.min(Math.max(raw, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.002);
  d.divideScalar(raw);
  p.copy(pole).addScaledVector(d, -pole.dot(d));
  if (p.lengthSq() < 1e-6) p.set(0, 0, bend > 0 ? -1 : 1).addScaledVector(d, d.z * bend);
  p.normalize();
  const c = Math.min(1, Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)));
  const s = Math.sqrt(1 - c * c);
  u.copy(d).multiplyScalar(c).addScaledVector(p, s);
  w.copy(d).multiplyScalar(dist).addScaledVector(u, -l1).normalize();
  n.crossVectors(d, p).normalize().multiplyScalar(bend);
  basis(u, n, qu);
  basis(w, n, ql);
  upper.quaternion.copy(qu);
  lower.quaternion.copy(inv.copy(qu).invert()).multiply(ql);
  if (endQ) end.quaternion.copy(inv.copy(ql).invert()).multiply(endQ);
}
