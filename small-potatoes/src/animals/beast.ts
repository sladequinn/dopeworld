import * as THREE from 'three';
import type { Animal, AnimalEvent, AnimalKind, BehaviorOpts, WorldCtx } from './types';
import type { Paint, Shape } from './sculpt';
import { dress } from './sculpt';
import type { CoatLook } from './material';
import { coatDetail, coatMaterial, shellsFor } from './material';
import { Rig } from './rig';
import { Rng, clamp, ease, lerp, wrapAngle } from './util';

/** A behavior runs one step per frame until it returns. */
export type Script = Generator<void, void, void>;

export interface Species {
  kind: AnimalKind;
  near: Shape;
  far: Shape;
  look: CoatLook;
  transparent?: boolean;
  /** Rough body size in metres, for level of detail and culling. */
  size: number;
  centre: number;
  /** Body lengths at which the finer mesh takes over. */
  nearBy?: number;
}

/** Eased numbers that behaviors aim and poses read. */
export class Channels {
  readonly now: Record<string, number> = {};
  private readonly goal: Record<string, number> = {};
  private readonly rate: Record<string, number> = {};

  get(k: string): number {
    return this.now[k] ?? 0;
  }
  aim(k: string, v: number, rate = 5): void {
    this.goal[k] = v;
    this.rate[k] = rate;
    if (this.now[k] === undefined) this.now[k] = 0;
  }
  snap(k: string, v: number): void {
    this.now[k] = v;
    this.goal[k] = v;
    this.rate[k] = this.rate[k] ?? 5;
  }
  step(dt: number): void {
    for (const k in this.goal) this.now[k] = lerp(this.now[k]!, this.goal[k]!, ease(this.rate[k]!, dt));
  }
  /** Lets every channel drift home, apart from the ones named. */
  relax(rate: number, keep: readonly string[] = []): void {
    for (const k in this.goal)
      if (!keep.includes(k)) {
        this.goal[k] = 0;
        this.rate[k] = rate;
      }
  }
}

const v = new THREE.Vector3();
const sphere = new THREE.Vector3();
const shadowSkin = new THREE.MeshDepthMaterial();

export abstract class Beast implements Animal {
  readonly root = new THREE.Group();
  readonly kind: AnimalKind;
  readonly seed: number;
  abstract readonly behaviors: readonly string[];
  behavior = 'idle';
  onEvent: ((event: AnimalEvent) => void) | null = null;
  pathfinder: Animal['pathfinder'] = null;

  protected readonly rig: Rig;
  protected readonly mesh: THREE.SkinnedMesh;
  protected readonly rng: Rng;
  protected readonly ch = new Channels();
  protected readonly mat: ReturnType<typeof coatMaterial>;
  protected ctx: WorldCtx = {
    time: 0,
    hour: 12,
    night: 0,
    playerPos: new THREE.Vector3(0, 0, 1e4),
    groundAt: () => 0,
  };
  protected dt = 0;
  protected t: number;
  /** Per-animal scale. Leg reach and speeds follow it. */
  protected size = 1;

  /** Travel state. */
  protected goal: THREE.Vector3 | null = null;
  protected cruise = 1;
  protected speed = 0;
  protected turning = 0;
  protected readonly home = new THREE.Vector3();
  protected homeSet = false;
  /** Point the animal looks at, or null to look ahead. */
  protected gaze: THREE.Vector3 | null = null;
  private readonly gazeHold = new THREE.Vector3();

  protected opts: BehaviorOpts = {};
  private script: Script | null = null;
  private settle: (() => void) | null = null;
  private resume: { name: string; opts: BehaviorOpts } | null = null;
  private readonly geos: THREE.InstancedBufferGeometry[];
  private viewDist = 6;
  private readonly spec: Species;

  constructor(spec: Species, seed: number, paint: (v: Paint) => void) {
    this.spec = spec;
    this.kind = spec.kind;
    this.seed = seed;
    this.rng = new Rng(seed * 31 + 11);
    this.t = this.rng.range(0, 100);
    this.rig = new Rig(spec.near.bones);
    this.geos = [dress(spec.near, paint), dress(spec.far, paint)];
    this.mat = coatMaterial(spec.look, spec.transparent);
    this.mesh = new THREE.SkinnedMesh(this.geos[0]!, this.mat);
    this.mesh.name = spec.kind;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.customDepthMaterial = shadowSkin;
    this.mesh.add(this.rig.base);
    this.mesh.bind(this.rig.skeleton, new THREE.Matrix4());
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, spec.centre, 0), spec.size * 1.1);
    this.root.name = spec.kind;
    this.root.add(this.mesh);
    this.mesh.onBeforeRender = (_r, _s, camera) => {
      sphere.setFromMatrixPosition(this.mesh.matrixWorld);
      this.viewDist = v.setFromMatrixPosition(camera.matrixWorld).distanceTo(sphere);
      const n = this.fluffy ? shellsFor(this.viewDist, this.spec.size) : 1;
      this.mat.coat.uShells.value = n;
      this.geo.instanceCount = n;
    };
    // The bare skin is enough for a shadow.
    this.mesh.onBeforeShadow = () => {
      this.geo.instanceCount = 1;
    };
  }

  /** False for species drawn without fur layers. */
  protected fluffy = true;

  private get geo(): THREE.InstancedBufferGeometry {
    return this.mesh.geometry as THREE.InstancedBufferGeometry;
  }

  protected setSize(s: number): void {
    this.size = s;
    this.mesh.scale.setScalar(s);
  }

  // ---- public controls --------------------------------------------------

  setBehavior(name: string, opts: BehaviorOpts = {}): Promise<void> {
    const known = this.behaviors.includes(name) ? name : 'idle';
    if (opts.home) {
      this.home.copy(opts.home);
      this.homeSet = true;
    } else if (known === 'walk' || known === 'auto') this.homeSet = false;
    this.resume = null;
    return this.start(known, opts, this.make(known, opts));
  }

  goTo(point: THREE.Vector3): Promise<void> {
    this.resume = null;
    const to = point.clone();
    const self = this;
    return this.start(
      'goTo',
      {},
      (function* (): Script {
        self.stand();
        yield* self.travel(to);
      })(),
    );
  }

  pet(): void {
    if (this.behavior !== 'petted' && this.behavior !== 'goTo')
      this.resume = { name: this.behavior, opts: this.opts };
    const keep = this.resume;
    this.start('petted', { ...this.opts, duration: undefined }, this.make('petted', {}));
    this.resume = keep;
  }

  setLoad(_amount: number): void {}

  headPosition(out: THREE.Vector3): THREE.Vector3 {
    const head = this.rig.bones.get('head') ?? this.rig.base;
    head.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(head.matrixWorld);
  }

  update(dt: number, ctx: WorldCtx): void {
    this.dt = clamp(dt, 0, 0.1);
    this.ctx = ctx;
    this.t += this.dt;
    if (!this.homeSet) {
      this.home.copy(this.root.position);
      this.homeSet = true;
    }
    if (!this.script) this.script = this.make('idle', {});
    if (this.script.next().done) this.finish();
    this.locomote(this.dt);
    this.ch.step(this.dt);
    this.animate(this.dt);
    this.mesh.geometry = this.geos[this.viewDist > this.spec.size * (this.spec.nearBy ?? 5) * coatDetail.reach ? 1 : 0]!;
  }

  dispose(): void {
    this.settle?.();
    this.settle = null;
    this.onEvent = null;
    this.root.removeFromParent();
    // Buffers shared by the species stay cached for the next animal.
    for (const g of this.geos) {
      for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) g.deleteAttribute(name);
      g.setIndex(null);
      g.dispose();
    }
    this.mat.dispose();
    this.rig.skeleton.dispose();
  }

  // ---- script plumbing --------------------------------------------------

  protected abstract make(name: string, opts: BehaviorOpts): Script;
  protected abstract animate(dt: number): void;
  protected abstract locomote(dt: number): void;
  /** Gets up, or takes off, before travelling. */
  protected abstract stand(): void;
  protected abstract travel(to: THREE.Vector3, speed?: number): Script;

  private start(name: string, opts: BehaviorOpts, script: Script): Promise<void> {
    this.settle?.();
    this.settle = null;
    this.goal = null;
    this.behavior = name;
    this.opts = opts;
    this.script = script;
    return new Promise((done) => {
      this.settle = done;
    });
  }

  private finish(): void {
    const done = this.settle;
    this.settle = null;
    const back = this.resume;
    this.resume = null;
    const next = back?.name ?? 'idle';
    this.goal = null;
    this.behavior = next;
    this.opts = back?.opts ?? {};
    this.script = this.make(next, this.opts);
    done?.();
  }

  protected emit(type: AnimalEvent['type'], id: string, at?: THREE.Vector3): void {
    this.onEvent?.({ type, id, position: (at ?? this.root.position).clone() });
  }

  protected *hold(seconds: number, each?: (t: number) => void): Script {
    for (let t = 0; t < seconds; t += this.dt) {
      each?.(t);
      yield;
    }
  }

  /** Resting-state length: `duration` if given, otherwise forever. */
  protected span(o: BehaviorOpts): number {
    return o.duration ?? Infinity;
  }

  protected playerDistance(): number {
    return v.copy(this.ctx.playerPos).sub(this.root.position).setY(0).length();
  }

  protected look(at: THREE.Vector3 | null): void {
    this.gaze = at ? this.gazeHold.copy(at) : null;
  }

  protected lookAtPlayer(): void {
    this.look(v.copy(this.ctx.playerPos).setY(this.ctx.playerPos.y + 1.45));
  }

  /** Heading needed to face a point, relative to the current one. */
  protected bearing(at: THREE.Vector3): number {
    const p = this.root.position;
    return wrapAngle(Math.atan2(at.x - p.x, at.z - p.z) - this.root.rotation.y);
  }

  protected spot(radius: number, canStand?: (x: number, z: number) => boolean): THREE.Vector3 | null {
    const g = this.ctx.groundAt;
    for (let i = 0; i < 12; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const r = radius * Math.sqrt(this.rng.range(0.1, 1));
      const x = this.home.x + Math.cos(a) * r;
      const z = this.home.z + Math.sin(a) * r;
      if (canStand && !canStand(x, z)) continue;
      const p = this.root.position;
      let ok = true;
      let last = p.y;
      for (let s = 1; s <= 8 && ok; s++) {
        const px = lerp(p.x, x, s / 8);
        const pz = lerp(p.z, z, s / 8);
        const y = g(px, pz);
        // Wanderers stay on their own terrace. Only goTo crosses walls.
        if (Math.abs(y - last) > 0.3 || (canStand && !canStand(px, pz))) ok = false;
        last = y;
      }
      if (ok) return new THREE.Vector3(x, g(x, z), z);
    }
    return null;
  }
}
