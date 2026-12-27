import * as THREE from 'three';
import { guestMaterial, haloMaterial, mistMaterial, type GuestUniforms, type MistUniforms } from './material';
import { clamp, damp, rng, smooth } from './noise';
import type { ColorIn, V3 } from './geo';
import { arcEyes, beadEyes } from './parts';
import type { Guest, GuestDef, GuestState, Mood, SitOptions, WorldCtx } from '../types';

export interface Pose {
  t: number;
  dt: number;
  night: number;
  /** 0 mist .. 1 whole. */
  gather: number;
  leaving: number;
  /** 0 still .. 1 travelling, and the distance covered so far in metres. */
  walk: number;
  stride: number;
  turn: number;
  sit: number;
  seatH: number;
  eat: number;
  eatT: number;
  /** 1 full bowl .. 0 empty. */
  bowl: number;
  mood: Record<Mood, number>;
  reactT: number;
  wave: number;
  blink: number;
}

export interface MistOpts {
  count: number;
  tint: THREE.ColorRepresentation;
  spread: number;
  size: number;
  /** Height of a second band of mist that stays with the guest. */
  band?: number;
  home: (r: () => number, i: number) => V3;
}

const MOODS: Mood[] = ['happy', 'delighted', 'surprised', 'puzzled', 'moved'];
const ALIAS: Record<string, Mood> = {
  love: 'delighted',
  joy: 'delighted',
  excited: 'delighted',
  mindblown: 'surprised',
  shocked: 'surprised',
  confused: 'puzzled',
  odd: 'puzzled',
  neutral: 'happy',
  touched: 'moved',
  sad: 'moved',
};

const cache = new Map<string, THREE.BufferGeometry>();
const haloGeo = new THREE.PlaneGeometry(2, 2);
const tmp = new THREE.Vector3();

interface Pending {
  done: () => boolean;
  resolve: () => void;
}

export abstract class GuestBase implements Guest {
  readonly root = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  protected readonly uniforms: GuestUniforms;
  /** Speech anchors here; subclasses move it with the head. */
  protected readonly voice = new THREE.Object3D();
  lamp?: { anchor: THREE.Object3D; color: number };

  protected speed = 1;
  protected turnRate = 4;
  protected gatherTime = 4.2;
  protected dissolveTime = 4.6;
  protected eatTime = 7;
  protected reactTime = 3;

  private started = false;
  private phase: GuestState = 'arriving';
  private gatherT = 0;
  private leaveT = -1;
  private leaveTo?: THREE.Vector3;
  private target?: THREE.Vector3;
  private faceTo?: THREE.Vector3;
  private yaw = 0;
  private vel = 0;
  private sitGoal = 0;
  private eatT = -1;
  private reactT = -1;
  private mood: Mood = 'happy';
  private nextBlink = 2;
  private blinkT = 1;
  private pending: Pending[] = [];
  private mists: { mesh: THREE.InstancedMesh; u: MistUniforms; m: THREE.Material }[] = [];
  private owned: { dispose(): void }[] = [];
  private meshes: THREE.Mesh[] = [];
  private readonly rand: () => number;
  private readonly p: Pose = {
    t: 0,
    dt: 0,
    night: 0,
    gather: 0,
    leaving: 0,
    walk: 0,
    stride: 0,
    turn: 0,
    sit: 0,
    seatH: 0.46,
    eat: 0,
    eatT: 0,
    bowl: 1,
    mood: { happy: 0, delighted: 0, surprised: 0, puzzled: 0, moved: 0 },
    reactT: 0,
    wave: 0,
    blink: 0,
  };

  constructor(readonly def: GuestDef) {
    this.root.name = `guest-${def.id}`;
    const { material, uniforms } = guestMaterial(def.kind === 'spirit');
    this.material = material;
    this.uniforms = uniforms;
    this.owned.push(material);
    this.rand = rng(def.id.length * 131 + def.id.charCodeAt(0));
    this.root.add(this.voice);
    this.voice.position.y = def.height;
    if (def.kind === 'traveler') this.gatherTime = 1.6;
  }

  protected abstract pose(p: Pose): void;

  // ---- building ----

  protected mesh(key: string, build: () => THREE.BufferGeometry, parent: THREE.Object3D): THREE.Mesh {
    const id = `${this.def.id}/${key}`;
    let g = cache.get(id);
    if (!g) cache.set(id, (g = build()));
    const mesh = new THREE.Mesh(g, this.material);
    mesh.name = key;
    mesh.receiveShadow = true;
    this.meshes.push(mesh);
    parent.add(mesh);
    return mesh;
  }

  /** A mesh whose geometry changes every frame, so it cannot be shared between instances. */
  protected liveMesh(g: THREE.BufferGeometry, parent: THREE.Object3D): THREE.Mesh {
    const mesh = new THREE.Mesh(g, this.material);
    mesh.frustumCulled = false;
    this.owned.push(g);
    this.meshes.push(mesh);
    parent.add(mesh);
    return mesh;
  }

  protected group(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  protected halo(parent: THREE.Object3D, color: THREE.ColorRepresentation, size: number, at: V3 = [0, 0, 0]): THREE.Mesh {
    const m = haloMaterial(color);
    this.owned.push(m);
    const h = new THREE.Mesh(haloGeo, m);
    h.scale.setScalar(size);
    h.position.set(...at);
    h.renderOrder = 3;
    h.userData.base = m.emissive.clone();
    parent.add(h);
    return h;
  }

  protected setHalo(h: THREE.Mesh, strength: number): void {
    const m = h.material as THREE.MeshStandardMaterial;
    m.emissive.copy(h.userData.base as THREE.Color).multiplyScalar(strength);
    h.visible = strength > 0.01;
  }

  /** Mist that the body condenses from, plus a few motes and a thin wisp that lingers at the feet. */
  protected mist(o: MistOpts): THREE.InstancedMesh {
    const r = rng(o.count + this.def.id.length * 17);
    const { material, uniforms } = mistMaterial(o.tint);
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    g.setIndex(quad.index);
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, quad.getAttribute(k));
    const from = new Float32Array(o.count * 4);
    const home = new Float32Array(o.count * 4);
    for (let i = 0; i < o.count; i++) {
      const h = o.home(r, i);
      const a = r() * Math.PI * 2;
      const R = o.spread * (0.6 + r() * 0.8);
      from.set([h[0] + Math.cos(a) * R, Math.max(0.05, h[1] * (0.3 + r() * 0.9)), h[2] + Math.sin(a) * R, o.size * (0.65 + r() * 0.7)], i * 4);
      home.set([...h, (i + 0.5) / o.count], i * 4);
    }
    g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 4));
    g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 4));
    const mesh = new THREE.InstancedMesh(g, material, o.count);
    uniforms.uBand.value = o.band ?? -9;
    const I = new THREE.Matrix4();
    for (let i = 0; i < o.count; i++) mesh.setMatrixAt(i, I);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.root.add(mesh);
    this.mists.push({ mesh, u: uniforms, m: material });
    this.owned.push(material, g, mesh);
    return mesh;
  }

  /** A pair of eyes that blink, widen, and close into happy arcs. */
  protected face(
    parent: THREE.Object3D,
    key: string,
    sep: number,
    r: number,
    at: V3,
    o: Parameters<typeof beadEyes>[2] & { arc?: ColorIn; arcGlow?: number } = {},
  ): (joy: number, blink: number, wide: number) => void {
    const open = this.mesh(`${key}-open`, () => beadEyes(sep, r, o), parent);
    const arcs = this.mesh(`${key}-arc`, () => arcEyes(sep, r, o.arc, o.arcGlow ?? 0), parent);
    open.position.set(...at);
    arcs.position.set(...at);
    return (joy, blink, wide) => {
      const shut = joy > 0.5 && wide < 0.4;
      arcs.visible = shut;
      open.visible = !shut;
      open.scale.set(1 + 0.12 * wide, Math.max(0.07, 1 - blink * 0.95) * (1 + 0.35 * wide), 1);
    };
  }

  // ---- behaviour ----

  get state(): GuestState {
    return this.phase;
  }

  private wait(done: () => boolean): Promise<void> {
    return new Promise((resolve) => this.pending.push({ done, resolve }));
  }

  arrive(): Promise<void> {
    return this.wait(() => this.p.gather >= 1);
  }

  goTo(point: THREE.Vector3): Promise<void> {
    const mine = point.clone();
    this.target = mine;
    this.faceTo = undefined;
    this.sitGoal = 0;
    return this.wait(() => this.target !== mine);
  }

  sit(opts: SitOptions = {}): Promise<void> {
    this.target = undefined;
    this.sitGoal = 1;
    this.p.seatH = opts.height ?? 0.46;
    if (opts.face) this.faceTo = opts.face.clone();
    return this.wait(() => this.sitGoal === 0 || this.p.sit > 0.985);
  }

  stand(): Promise<void> {
    this.sitGoal = 0;
    return this.wait(() => this.sitGoal === 1 || this.p.sit < 0.02);
  }

  eat(): Promise<void> {
    this.eatT = 0;
    return this.wait(() => this.eatT < 0);
  }

  react(mood: Mood | string): Promise<void> {
    this.mood = (MOODS as string[]).includes(mood) ? (mood as Mood) : (ALIAS[mood] ?? 'happy');
    this.reactT = 0;
    return this.wait(() => this.reactT < 0);
  }

  leave(to?: THREE.Vector3): Promise<void> {
    if (this.leaveT < 0) {
      this.leaveT = 0;
      this.leaveTo = to?.clone();
      this.target = undefined;
      this.eatT = -1;
      this.sitGoal = 0;
    }
    return this.wait(() => this.phase === 'gone');
  }

  speechPoint(out: THREE.Vector3): THREE.Vector3 {
    return this.voice.getWorldPosition(out);
  }

  update(dtIn: number, ctx: WorldCtx): void {
    if (this.phase === 'gone') {
      this.settle();
      return;
    }
    const dt = Math.min(dtIn, 0.1);
    const p = this.p;
    const spirit = this.def.kind === 'spirit';
    if (!this.started) {
      this.started = true;
      this.yaw = this.root.rotation.y;
      this.root.position.y = ctx.groundAt(this.root.position.x, this.root.position.z);
    }
    p.t += dt;
    p.dt = dt;
    p.night = ctx.night;

    // Leaving: get up, say goodbye, then dissolve (spirits) or walk into the fog (travelers).
    let gatherOut = 1;
    if (this.leaveT >= 0) {
      this.leaveT += dt;
      const up = 1.5;
      if (spirit) {
        if (this.leaveTo && !this.target && this.leaveT < up + dt * 2 && this.leaveT > up) this.target = this.leaveTo;
        gatherOut = 1 - clamp((this.leaveT - up) / this.dissolveTime);
      } else {
        if (this.leaveT > up && !this.target && gatherOut > 0) {
          this.target =
            this.leaveTo ??
            new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
              .multiplyScalar(9)
              .add(this.root.position);
          this.leaveTo = this.target;
        }
        const walked = Math.max(0, this.leaveT - up);
        gatherOut = 1 - smooth(3.6, 6.2, walked);
      }
      p.leaving = clamp(this.leaveT / up);
      if (gatherOut <= 0) this.phase = 'gone';
    }
    this.gatherT = Math.min(1, this.gatherT + dt / this.gatherTime);
    p.gather = Math.min(this.gatherT, gatherOut);

    this.travel(dt, ctx);

    p.sit = this.sitGoal
      ? Math.min(1, damp(p.sit, 1.03, 4.2, dt))
      : Math.max(0, damp(p.sit, -0.03, 4.8, dt));

    if (this.eatT >= 0) {
      this.eatT += dt;
      if (this.eatT > this.eatTime) this.eatT = -1;
    }
    p.eatT = Math.max(0, this.eatT);
    const eating = this.eatT >= 0 && this.eatT < this.eatTime - 0.7;
    p.eat = damp(p.eat, eating ? 1 : 0, 5, dt);
    p.bowl = this.eatT >= 0 ? 1 - smooth(1.2, this.eatTime - 1.4, this.eatT) : p.eat < 0.02 ? 1 : p.bowl;

    if (this.reactT >= 0) {
      this.reactT += dt;
      if (this.reactT > this.reactTime) this.reactT = -1;
    }
    p.reactT = Math.max(0, this.reactT);
    for (const m of MOODS) {
      const on = this.reactT >= 0 && this.reactT < this.reactTime - 0.5 && m === this.mood;
      p.mood[m] = damp(p.mood[m], on ? 1 : 0, 7, dt);
    }
    p.wave = damp(p.wave, this.leaveT >= 0 && this.leaveT < 1.6 ? 1 : 0, 7, dt);

    this.nextBlink -= dt;
    if (this.nextBlink < 0) {
      this.nextBlink = 2 + this.rand() * 4;
      this.blinkT = 0;
    }
    this.blinkT = Math.min(1, this.blinkT + dt * 6);
    p.blink = Math.sin(this.blinkT * Math.PI);

    if (this.phase !== 'gone')
      this.phase =
        this.leaveT >= 0
          ? 'leaving'
          : p.gather < 1
            ? 'arriving'
            : this.target
              ? 'walking'
              : this.reactT >= 0
                ? 'reacting'
                : this.eatT >= 0
                  ? 'eating'
                  : this.sitGoal
                    ? 'sitting'
                    : 'idle';

    const u = this.uniforms;
    u.uTime.value = p.t;
    u.uGather.value = p.gather;
    u.uMorph.value = p.sit;
    u.uNight.value = ctx.night;
    for (const m of this.mists) {
      m.u.uTime.value = p.t;
      m.u.uGather.value = p.gather;
      m.u.uLeaving.value = p.leaving;
      m.u.uNight.value = ctx.night;
      m.u.uWisp.value = smooth(0.7, 1, p.gather) * (0.25 + 0.75 * ctx.night);
    }
    const solid = p.gather > 0.8;
    if (this.meshes[0] && this.meshes[0].castShadow !== solid)
      for (const m of this.meshes) m.castShadow = solid;

    this.pose(p);
    this.settle();
  }

  private settle(): void {
    const ready = this.pending.filter((q) => q.done());
    if (!ready.length) return;
    this.pending = this.pending.filter((q) => !ready.includes(q));
    for (const q of ready) q.resolve();
  }

  private travel(dt: number, ctx: WorldCtx): void {
    const p = this.p;
    const pos = this.root.position;
    let want = this.yaw;
    let goal = 0;
    if (this.target && p.sit < 0.25) {
      tmp.subVectors(this.target, pos).setY(0);
      const dist = tmp.length();
      if (dist < 0.06) this.target = undefined;
      else {
        want = Math.atan2(tmp.x, tmp.z);
        goal = this.speed * clamp(dist / 0.7, 0.18, 1);
      }
    } else if (this.faceTo) {
      tmp.subVectors(this.faceTo, pos).setY(0);
      if (tmp.lengthSq() > 1e-4) want = Math.atan2(tmp.x, tmp.z);
    }
    let diff = (want - this.yaw) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    const turn = clamp(diff * 5, -this.turnRate, this.turnRate);
    this.yaw += turn * dt;
    p.turn = damp(p.turn, turn, 6, dt);
    this.root.rotation.y = this.yaw;

    goal *= clamp(1.25 - Math.abs(diff) * 1.1, 0, 1);
    this.vel = damp(this.vel, goal, goal > this.vel ? 3.5 : 7, dt);
    if (this.target && this.vel > 0.001) {
      tmp.subVectors(this.target, pos).setY(0);
      const step = Math.min(tmp.length(), this.vel * dt);
      pos.addScaledVector(tmp.normalize(), step);
      p.stride += step;
    }
    p.walk = damp(p.walk, clamp(this.vel / (this.speed * 0.6)), 8, dt);
    const y = ctx.groundAt(pos.x, pos.z);
    pos.y = Math.abs(y - pos.y) > 3 ? y : damp(pos.y, y, 12, dt);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.owned = [];
    for (const q of this.pending) q.resolve();
    this.pending = [];
  }
}
