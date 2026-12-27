import * as THREE from 'three';
import { TUBERS, tuber } from '../content';
import { clamp, noise2 } from '../core/math';
import { blob } from './geo';
import { PLOTS, type PlotPos } from './layout';
import { surf } from './materials';
import { CROP_PLANTS, leafMat, plantGeo } from './plants';
import { skinMat, tuberGeo } from './tubers';

export interface PlotView {
  crop: string | null;
  /** 0 just sown .. 1 ready. */
  growth: number;
  giant?: number;
}
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

const seedOf = (id: string) => id.length * 7 + id.charCodeAt(1);

/** Every plant and soil mound on the farm, instanced per species. */
export class Crops {
  readonly root = new THREE.Group();
  private young = new Map<string, THREE.InstancedMesh>();
  private grown = new Map<string, THREE.InstancedMesh>();
  private mounds: THREE.InstancedMesh;
  private giant: THREE.Mesh;
  /** Per-plot squash used while a plant is being dug or picked. */
  readonly shake = new Map<string, number>();

  private far = new Map<string, THREE.BufferGeometry>();
  private near = new Map<string, THREE.BufferGeometry>();

  /** A grown plant with finely cut leaves, kept once built. */
  fine(id: string): THREE.BufferGeometry {
    let g = this.near.get(id);
    if (!g) {
      const c = CROP_PLANTS.find((q) => q.id === id)!;
      this.near.set(id, (g = plantGeo(c.style, c.leaf, c.flower, seedOf(id), true, true)));
    }
    return g;
  }
  /** Shows these species with fine leaves while the camera is down at the soil, and the rest as usual. */
  closeUp(ids: readonly string[]) {
    for (const [id, m] of this.grown) m.geometry = ids.includes(id) ? this.fine(id) : this.far.get(id)!;
  }

  constructor() {
    for (const c of CROP_PLANTS) {
      const seed = seedOf(c.id);
      for (const [map, mature] of [[this.young, false], [this.grown, true]] as const) {
        const m = new THREE.InstancedMesh(plantGeo(c.style, c.leaf, c.flower, seed, mature), leafMat, PLOTS.length);
        m.castShadow = mature;
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.count = 0;
        map.set(c.id, m);
        if (mature) this.far.set(c.id, m.geometry);
        this.root.add(m);
      }
    }
    const soil = surf({ kind: 'soil', color: 0x6d4028, scale: 1.7, bump: 2 });
    this.mounds = new THREE.InstancedMesh(blob(0.42, 2, 0.16, 1.7, 3), soil, PLOTS.length);
    this.mounds.receiveShadow = true;
    this.mounds.frustumCulled = false;
    this.root.add(this.mounds);
    this.giant = new THREE.Mesh(tuberGeo(tuber('amarilla')!, 0, 1, 1.4), skinMat);
    this.giant.castShadow = this.giant.receiveShadow = true;
    this.giant.visible = false;
    this.root.add(this.giant);
  }

  sync(view: (p: PlotPos) => PlotView, hidden?: string) {
    const n = new Map<THREE.InstancedMesh, number>();
    this.giant.visible = false;
    PLOTS.forEach((p, i) => {
      const v = view(p);
      const jx = (noise2(i * 3.1, 1.7) - 0.5) * 0.14;
      const jz = (noise2(i * 5.3, 9.7) - 0.5) * 0.1;
      const hide = p.id === hidden;
      if (v.crop && !hide) {
        const k = v.giant ? 1.2 + v.giant * 0.9 : 0.72 + v.growth * 0.28;
        this.mounds.setMatrixAt(i, M.compose(new THREE.Vector3(p.x + jx, p.y + 0.01, p.z + jz), Q.setFromAxisAngle(Y, i * 1.9), new THREE.Vector3(k, k * 0.42, k)));
      } else this.mounds.setMatrixAt(i, ZERO);
      if (!v.crop || hide) return;
      const mature = v.growth >= 1;
      const mesh = (mature ? this.grown : this.young).get(v.crop)!;
      const s = (mature ? 1.08 : 0.24 + v.growth * 0.7) * (0.9 + noise2(i * 2.7, 4.4) * 0.3) * (v.giant ? 1.45 : 1);
      const c = n.get(mesh) ?? 0;
      const lean = this.shake.get(p.id) ?? 0;
      Q.setFromAxisAngle(Y, i * 2.4);
      if (lean) Q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), lean));
      mesh.setMatrixAt(c, M.compose(new THREE.Vector3(p.x + jx, p.y + (v.giant ? 0.3 : 0.13), p.z + jz), Q, new THREE.Vector3(s, s, s)));
      n.set(mesh, c + 1);
      if (v.giant) {
        this.giant.visible = true;
        this.giant.position.set(p.x + 0.12, p.y + 0.18, p.z + 0.42);
        this.giant.rotation.set(0.3, 0.7, 0.2);
        this.giant.scale.setScalar(1 + v.giant * 3.6);
      }
    });
    for (const m of [...this.young.values(), ...this.grown.values()]) {
      m.count = n.get(m) ?? 0;
      m.instanceMatrix.needsUpdate = true;
    }
    this.mounds.instanceMatrix.needsUpdate = true;
  }
}

/** Heaps of tubers shown in the kitchen larder baskets. */
export class LarderView {
  private meshes = new Map<string, THREE.InstancedMesh>();
  constructor(private parent: THREE.Object3D) {
    for (const t of TUBERS) {
      const m = new THREE.InstancedMesh(tuberGeo(t, 0, 1, 0.38), skinMat, 24);
      m.count = 0;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      this.meshes.set(t.id, m);
      parent.add(m);
    }
  }
  sync(counts: Record<string, number>) {
    for (const m of this.meshes.values()) m.count = 0;
    const shown = TUBERS.filter((t) => (counts[t.id] ?? 0) > 0).slice(0, 10);
    shown.forEach((t, k) => {
      const b = k % 5;
      const half = shown.length > 5 ? (k >= 5 ? 0.07 : -0.07) : 0;
      const bx = (b % 2 ? 0.28 : -0.32) + half;
      const bz = 0.05 + b * 0.44;
      const m = this.meshes.get(t.id)!;
      const n = clamp(counts[t.id]!, 0, shown.length > 5 ? 9 : 14);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + k;
        const layer = Math.floor(i / 6);
        const q = (0.15 - layer * 0.045) * Math.sqrt(((i % 6) + 0.6) / 6);
        Q.setFromEuler(new THREE.Euler(a * 1.3, a, i));
        M.compose(new THREE.Vector3(bx + Math.cos(a) * q, 0.17 + layer * 0.075, bz + Math.sin(a) * q), Q, new THREE.Vector3(0.85, 0.85, 0.85));
        m.setMatrixAt(i, M);
      }
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    });
    void this.parent;
  }
}
