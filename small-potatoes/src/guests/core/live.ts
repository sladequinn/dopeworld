import * as THREE from 'three';
import { Part, sheet, type PartOpts } from './geo';
import { smooth } from './noise';

const T = new THREE.Vector3();
const N = new THREE.Vector3();
const B = new THREE.Vector3();
const n = new THREE.Vector3();

/** A tube whose spine moves every frame: serpent bodies, trunks and loose thread. */
export class LiveTube {
  readonly geometry: THREE.BufferGeometry;
  readonly spine: THREE.Vector3[];
  /** Dorsal direction and tangent at each ring, for crests and heads. */
  readonly up: THREE.Vector3[];
  readonly dir: THREE.Vector3[];

  constructor(
    readonly rings: number,
    readonly segs: number,
    opts: PartOpts,
    /** Remaps uv: `v` runs 0 at the belly to 1 along the back when `dorsal` is set. */
    dorsal = false,
    repeat = 1,
  ) {
    const g = sheet(segs, rings, (u, v) => [u, v, 0], true);
    if (dorsal) {
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        uv.setXY(i, uv.getY(i) * repeat, Math.abs(2 * Math.abs(u - 0.5)));
      }
    }
    this.geometry = new Part().add(g, opts).build();
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.spine = Array.from({ length: rings + 1 }, () => new THREE.Vector3());
    this.up = this.spine.map(() => new THREE.Vector3(0, 1, 0));
    this.dir = this.spine.map(() => new THREE.Vector3(0, 0, 1));
  }

  update(radius: (t: number) => number): void {
    const { spine, rings, segs } = this;
    const pos = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.geometry.getAttribute('normal') as THREE.BufferAttribute;
    let k = 0;
    for (let i = 0; i <= rings; i++) {
      const p = spine[i]!;
      T.subVectors(spine[Math.min(rings, i + 1)]!, spine[Math.max(0, i - 1)]!).normalize();
      // Dorsal side is up, or the back of the neck where the spine stands upright.
      const a = smooth(0.45, 0.95, T.y);
      N.set(0, 1 - a + 0.001, -a);
      N.addScaledVector(T, -N.dot(T)).normalize();
      if (i > 0) N.lerp(this.up[i - 1]!, 0.35).addScaledVector(T, -N.dot(T)).normalize();
      B.crossVectors(T, N);
      this.up[i]!.copy(N);
      this.dir[i]!.copy(T);
      const r = radius(i / rings) * (i === 0 || i === rings ? 0.2 : 1);
      for (let j = 0; j <= segs; j++) {
        const an = (j / segs) * Math.PI * 2;
        n.copy(N).multiplyScalar(Math.cos(an)).addScaledVector(B, Math.sin(an));
        pos.setXYZ(k, p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
        nor.setXYZ(k, n.x, n.y, n.z);
        k++;
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }
}
