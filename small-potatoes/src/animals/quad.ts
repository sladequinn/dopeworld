import * as THREE from 'three';
import type { Limb } from './rig';
import { limb, reach } from './rig';
import type { Script, Species } from './beast';
import { Beast } from './beast';
import type { Paint, Sculpt } from './sculpt';
import { MAT } from './sculpt';
import type { BehaviorOpts } from './types';
import type { V3 } from './util';
import { Spring, clamp, ease, lerp, sat, wrapAngle } from './util';

export interface LegPlan {
  bones: [string, string, string];
  fore: boolean;
  /** Where the middle joint points: 1 forward, -1 back. */
  bend: 1 | -1;
  phase: number;
  /** Foot position when lying down, and when sitting on the haunches. */
  lie: V3;
  sit?: V3;
}

export interface QuadPlan {
  legs: LegPlan[];
  /** Neck joints from base to top, with the share of the bend each takes. */
  neck: [string, number][];
  speed: number;
  stride: number;
  /** Share of a step each foot spends on the ground. */
  duty: number;
  lift: number;
  bob: number;
  sway: number;
  nod: number;
  /** Height of a bounding hop, 0 for walkers. */
  hop: number;
  turnRate: number;
  lieDrop: number;
  sitDrop: number;
  sitPitch: number;
  /** Upright stance: how far the body rises, and where the forepaws hang. */
  riseUp?: number;
  paws?: V3;
  yawMax: number;
  /** Lid angle that shows the whole eye. */
  lidOpen: number;
}

/** A shut lid stops short, leaving a dark curved line. */
export const SHUT = 0.68;
export const EYE_BONES = ['lidL', 'lidR'] as const;

/** Adds a glossy eye with a lid that closes over it. */
export function eye(
  s: Sculpt,
  side: 1 | -1,
  at: V3,
  dir: V3,
  r: number,
  lid: V3,
  iris: V3,
  lashes = 0,
): void {
  const e = new THREE.Vector3(dir[0] * side, dir[1], dir[2]).normalize();
  const c: V3 = [at[0] * side, at[1], at[2]];
  const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), e);
  const lidBone = side > 0 ? 'lidL' : 'lidR';
  s.ball(
    'head',
    c,
    [r, r, r],
    (_u, v) => ({
      tag: 'eye',
      color: v < 0.17 ? [0.004, 0.003, 0.003] : iris,
      rough: 0.12,
      mat: MAT.eye,
    }),
    { seg: [12, 7], rot },
  );
  const hinge = new THREE.Vector3().crossVectors(e, new THREE.Vector3(0, 1, 0)).normalize();
  const down = new THREE.Vector3().crossVectors(e, hinge).normalize();
  if (down.y > 0) down.negate();
  const d = new THREE.Vector3();
  s.ball(
    lidBone,
    c,
    [r * 1.07, r * 1.07, r * 1.07],
    (u, v) => {
      d.set(Math.sin(u * Math.PI * 2), 0, Math.cos(u * Math.PI * 2)).applyQuaternion(rot);
      // The lash line runs along the edge that meets the cheek.
      return v > 0.8 && d.dot(down) > 0.1
        ? { tag: 'lash', color: [0.012, 0.009, 0.008], rough: 0.7, fur: 0, mat: MAT.fur }
        : { tag: 'lid', color: lid, rough: 0.85, fur: r * 0.12, mat: MAT.fur };
    },
    { seg: [14, 6], rot, arc: 0.5 },
  );
  if (lashes > 0 && !s.coarse) {
    // Lashes grow along the lower rim of the closed lid.
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.3;
      const root = down
        .clone()
        .multiplyScalar(Math.cos(a))
        .addScaledVector(hinge, Math.sin(a))
        .multiplyScalar(r * 1.1);
      const tip = root
        .clone()
        .multiplyScalar(1.15)
        .addScaledVector(e, lashes)
        .addScaledVector(hinge, Math.sin(a) * lashes * 0.5);
      const p0: V3 = [c[0] + root.x, c[1] + root.y, c[2] + root.z];
      const p1: V3 = [c[0] + tip.x, c[1] + tip.y, c[2] + tip.z];
      s.tube(lidBone, [p0, p1], (t) => lerp(0.0028, 0.0006, t), { tag: 'lash', color: [0.01, 0.008, 0.007] }, 3);
    }
  }
}

/** A cupped leaf-shaped ear. `w` is the half width along its length. */
export function ear(
  s: Sculpt,
  bone: string,
  side: 1 | -1,
  base: V3,
  tip: V3,
  face: V3,
  w: (t: number) => number,
  o: { arc?: V3; cup?: number; outer?: V3; inner?: V3; fur?: number; seg?: [number, number] } = {},
): void {
  const b = new THREE.Vector3(...base);
  const axis = new THREE.Vector3(...tip).sub(b);
  const len = axis.length();
  const up = axis.clone().divideScalar(len);
  const front = new THREE.Vector3(...face).addScaledVector(up, -up.dot(new THREE.Vector3(...face))).normalize();
  const across = new THREE.Vector3().crossVectors(up, front).normalize();
  const arc = new THREE.Vector3(...(o.arc ?? [0, 0, 0]));
  const at = (u: number, t: number, off: number): V3 => {
    const a = (u - 0.5) * 2;
    const p = b
      .clone()
      .addScaledVector(axis, t)
      .addScaledVector(arc, Math.sin(t * Math.PI))
      .addScaledVector(across, a * w(t))
      .addScaledVector(front, -(1 - a * a) * w(t) * (o.cup ?? 0.7) + off * Math.sqrt(Math.max(0, 1 - a * a)));
    return [p.x * side, p.y, p.z];
  };
  const [nu, nv] = o.seg ?? [6, 8];
  const flip = side < 0;
  s.sheet(nu, nv, (u, v) => at(u, v, 0.002), { tag: 'earIn', color: o.inner, fur: 0 }, bone, { flip });
  s.sheet(nu, nv, (u, v) => at(u, v, -0.006), { tag: 'earOut', color: o.outer, fur: o.fur ?? 0.004, mat: MAT.fur }, bone, {
    flip: !flip,
  });
}

const target = new THREE.Vector3();
const lying = new THREE.Vector3();
const bend = new THREE.Vector3();
const fq = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const p1 = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const ax = new THREE.Vector3();

/** Shared walking, lying, looking and blinking for the four-legged species. */
export abstract class Quad extends Beast {
  protected readonly plan: QuadPlan;
  private readonly legs: { plan: LegPlan; limb: Limb }[];
  private readonly body: THREE.Bone;
  private readonly bodyRest: THREE.Vector3;
  protected phase = 0;
  protected gait = 0;
  protected turnTo: number | null = null;
  /** Set on the way through a corner, where there is no need to stop. */
  private passing = false;
  private groundF = 0;
  private groundB = 0;
  private slope = 0;
  private readonly lastPos = new THREE.Vector3(1e9, 0, 0);
  private hopT = -1;
  private readonly hopFrom = new THREE.Vector3();
  private readonly hopTo = new THREE.Vector3();
  private blinkT = 2;
  private flickT = 3;
  private flickSide = 1;
  private readonly lidAxis: [THREE.Vector3, THREE.Vector3];
  private readonly earSpring = [new Spring(3.4, 0.28), new Spring(3.4, 0.28)] as const;
  private readonly bodySpring = new Spring(2.6, 0.3);
  private readonly swaySpring = new Spring(2.4, 0.35);
  private lastYaw = 0;
  private lastPitch = 0;
  private lastSpeed = 0;
  /** Rest pitch of the whole neck chain, and of each ear. */
  protected earRest = { out: 0, back: 0 };
  protected legScale = 1;

  constructor(spec: Species, plan: QuadPlan, eyeDir: V3, seed: number, paint: (v: Paint) => void) {
    super(spec, seed, paint);
    this.plan = plan;
    this.legs = plan.legs.map((l) => ({ plan: l, limb: limb(this.rig, ...l.bones) }));
    this.body = this.rig.get('body');
    this.bodyRest = this.body.position.clone();
    this.phase = this.rng.next();
    this.lidAxis = [1, -1].map((s) =>
      new THREE.Vector3(eyeDir[0] * s, eyeDir[1], eyeDir[2]).normalize().cross(new THREE.Vector3(0, 1, 0)).normalize(),
    ) as [THREE.Vector3, THREE.Vector3];
    for (const k of ['lie', 'sit', 'rise', 'pitch', 'roll', 'twist', 'neck', 'nose', 'tilt', 'lid', 'earBack', 'earOut', 'float', 'yaw', 'look', 'paw', 'shake'])
      this.ch.aim(k, 0);
  }

  // ---- travel -----------------------------------------------------------

  protected stand(): void {
    this.calm(4);
    this.look(null);
  }

  /** Lets the pose drift back to neutral, keeping the feel of the ground. */
  protected calm(rate = 4, keep: readonly string[] = []): void {
    this.ch.relax(rate, ['gf', 'gb', ...keep]);
  }

  protected *travel(to: THREE.Vector3, speed = this.plan.speed): Script {
    this.turnTo = null;
    while (this.ch.get('lie') > 0.25 || this.ch.get('sit') > 0.3 || this.ch.get('rise') > 0.3) yield;
    this.cruise = speed;
    const legs = this.pathfinder?.(this.root.position, to) ?? [to];
    for (const [i, leg] of legs.entries()) {
      this.passing = i < legs.length - 1;
      this.goal = leg;
      // Someone may be standing in the way. Nobody waits for ever.
      let spare = 3 + (this.root.position.distanceTo(leg) / speed) * 2.5;
      while (this.goal && (spare -= this.dt) > 0) yield;
    }
    this.goal = null;
    this.passing = false;
  }

  protected *face(at: THREE.Vector3, tolerance = 0.25): Script {
    const p = this.root.position;
    this.turnTo = Math.atan2(at.x - p.x, at.z - p.z);
    for (let t = 0; t < 3 && Math.abs(wrapAngle(this.turnTo - this.root.rotation.y)) > tolerance; t += this.dt) yield;
    this.turnTo = null;
  }

  protected locomote(dt: number): void {
    if (dt <= 0) return;
    const r = this.root;
    const p = r.position;
    let want = 0;
    let turn = 0;
    if (this.hopT >= 0) {
      this.hopT += dt / 0.62;
      const t = Math.min(1, this.hopT);
      p.lerpVectors(this.hopFrom, this.hopTo, t);
      const up = Math.max(0.12, Math.abs(this.hopTo.y - this.hopFrom.y) * 0.35);
      p.y += Math.sin(t * Math.PI) * up;
      this.ch.snap('leap', Math.sin(t * Math.PI));
      if (t >= 1) {
        this.hopT = -1;
        this.bodySpring.kick(-1.6);
        this.ch.snap('leap', 0);
      }
      return;
    }
    if (this.goal) {
      const dx = this.goal.x - p.x;
      const dz = this.goal.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < (this.passing ? 0.3 : 0.05 * this.size) + this.speed * dt) {
        this.goal = null;
      } else {
        const off = wrapAngle(Math.atan2(dx, dz) - r.rotation.y);
        turn = clamp(off * 4, -this.plan.turnRate, this.plan.turnRate);
        const align = Math.max(0, Math.cos(Math.min(Math.abs(off) * 1.4, Math.PI / 2)));
        want = this.cruise * align * (this.passing ? 1 : clamp(dist / (0.45 * this.size), 0.25, 1));
      }
    } else if (this.turnTo !== null) {
      turn = clamp(wrapAngle(this.turnTo - r.rotation.y) * 4, -this.plan.turnRate, this.plan.turnRate);
    }
    this.speed = lerp(this.speed, want, ease(5, dt));
    this.turning = lerp(this.turning, turn, ease(8, dt));
    r.rotation.y += this.turning * dt;
    if (this.goal || this.speed > 0.02) {
      const s = this.speed * dt;
      const fx = Math.sin(r.rotation.y);
      const fz = Math.cos(r.rotation.y);
      if (this.goal && this.speed > 0.1) {
        // A terrace wall ahead is taken in one unhurried jump.
        const near = 0.35 * this.size;
        const step = this.ctx.groundAt(p.x + fx * near, p.z + fz * near) - p.y;
        if (Math.abs(step) > 0.32 * this.size) {
          const far = Math.min(0.85 * this.size + 0.15, p.distanceTo(this.goal) + 0.05);
          this.hopFrom.copy(p);
          this.hopTo.set(p.x + fx * far, 0, p.z + fz * far);
          this.hopTo.y = this.ctx.groundAt(this.hopTo.x, this.hopTo.z);
          this.hopT = 0;
          return;
        }
      }
      p.x += fx * s;
      p.z += fz * s;
      p.y = lerp(p.y, this.ctx.groundAt(p.x, p.z), ease(14, dt));
    }
  }

  // ---- pose -------------------------------------------------------------

  protected animate(dt: number): void {
    const { ch, plan, rig } = this;
    const c = (k: string) => ch.get(k);
    const local = this.speed / this.size;
    const lie = c('lie');
    const sit = c('sit');
    const rise = c('rise');
    const leap = c('leap');
    const still = Math.max(lie, sit, rise);

    const moving = sat(local / (plan.speed * 0.4) + Math.abs(this.turning) * 0.35) * (1 - sat(still * 1.6));
    this.gait = lerp(this.gait, moving, ease(7, dt));
    const g = this.gait;
    const stride = plan.stride * lerp(0.55, 1, sat(local / plan.speed)) * Math.max(1, Math.sqrt(local / plan.speed));
    const cadence = Math.max(local / stride, Math.abs(this.turning) * 0.7 * moving);
    this.phase = (this.phase + cadence * dt) % 1;
    const ph = this.phase * Math.PI * 2;

    this.feelGround(dt);
    const hop = plan.hop > 0 ? Math.max(0, Math.sin(ph)) * plan.hop * g : 0;
    const bounce = this.bodySpring.step(0, dt);
    if (dt > 0) {
      this.bodySpring.kick((this.lastSpeed - this.speed) * 0.4);
      this.lastSpeed = this.speed;
    }
    const breath = Math.sin(this.t * (lie > 0.5 ? 1.5 : 2.1));

    const b = this.body;
    b.position.copy(this.bodyRest);
    b.position.y +=
      Math.cos(ph * 2) * plan.bob * g + hop + bounce * 0.02 + c('float') + c('bounce')
      - lie * plan.lieDrop - sit * plan.sitDrop + rise * (plan.riseUp ?? 0)
      + (this.groundF + this.groundB) * 0.5;
    b.position.x += Math.sin(ph) * plan.sway * g * 0.4 + c('shift');
    const pitch = this.slope + c('pitch') - sit * plan.sitPitch - rise * 1.02
      + (plan.hop > 0 ? -Math.cos(ph) * 0.22 * g : Math.sin(ph * 2 + 0.7) * 0.012 * g) - leap * 0.12;
    const shake = c('shake') * Math.sin(this.t * 34);
    const roll = c('roll') + Math.sin(ph) * plan.sway * g + shake * 0.16;
    const flop = c('flop');
    b.position.y += flop * (0.24 - this.bodyRest.y + plan.lieDrop) * 0.2;
    b.rotation.set(pitch, 0, roll + flop * 1.25);
    rig.get('pelvis').rotation.set(sit * 0.25 + rise * 0.2, -Math.sin(ph) * 0.07 * g + c('twist'), 0);
    rig.get('chest').rotation.set(sit * 0.12 - rise * 0.1, Math.sin(ph) * 0.05 * g - c('twist') * 0.5, 0);

    for (const { plan: lp, limb: l } of this.legs) {
      const p = (this.phase + lp.phase) % 1;
      const reachZ = stride * plan.duty * g;
      let z: number;
      let y = 0;
      let droop = 0;
      if (p < plan.duty) z = lerp(0.5, -0.5, p / plan.duty) * reachZ;
      else {
        const s = (p - plan.duty) / (1 - plan.duty);
        z = lerp(-0.5, 0.5, s * s * (3 - 2 * s)) * reachZ;
        y = Math.sin(s * Math.PI) * plan.lift * g;
        droop = Math.sin(s * Math.PI) * 0.7 * g;
      }
      if (leap > 0) {
        z = lerp(z, lp.fore ? 0.12 : -0.14, leap);
        y = lerp(y, 0.1, leap);
        droop = lerp(droop, 0.8, leap);
      }
      const ground = lp.fore ? this.groundF : this.groundB;
      target.set(l.home.x + c('shift') * 0.2, l.home.y + y + ground, l.home.z + z);
      if (lie > 0.001) {
        lying.set(lp.lie[0], lp.lie[1] + ground, lp.lie[2]);
        target.lerp(lying, lie);
        droop = lerp(droop, lp.fore ? 1.3 : 0.2, lie);
      }
      if (sit > 0.001 && lp.sit) target.lerp(lying.set(lp.sit[0], lp.sit[1] + ground, lp.sit[2]), sit);
      if (rise > 0.001) {
        if (lp.fore) {
          // Forepaws hang in front of the chest.
          rig.pose(rig.get('chest'), p1, q1);
          const hang = plan.paws ?? [0.1, -0.1, 0.14];
          lying.set(hang[0] * Math.sign(l.home.x), hang[1], hang[2]).applyQuaternion(q1).add(p1);
          target.lerp(lying, rise);
          droop = lerp(droop, 1.1, rise);
        } else if (lp.sit) target.lerp(lying.set(lp.sit[0], lp.sit[1] + ground, lp.sit[2]), rise);
      }
      const dig = lp.fore ? c('paw') * Math.max(0, Math.sin(this.t * 13 + (l.home.x > 0 ? 0 : Math.PI))) : 0;
      target.y += dig * plan.lift * 1.2;
      target.z += dig * 0.1;
      if (flop > 0.001) {
        // Tipped over, the legs simply stick out.
        lying.copy(l.home).sub(this.bodyRest).multiplyScalar(0.92);
        lying.z += Math.sin(this.t * 2.3 + lp.phase * 5) * 0.02;
        target.lerp(lying.applyQuaternion(b.quaternion).add(b.position), flop);
        droop = lerp(droop, 0.5, flop);
      }
      const splay = c('splay');
      target.x *= 1 + splay * 0.9;
      target.z += splay * (lp.fore ? 0.5 : -0.5) * plan.stride * 0.35;
      target.y += c('bounce') * 0.92;
      const swim = c('swim');
      if (swim > 0.001) {
        const a = this.t * 1.7 + lp.phase * Math.PI * 2;
        target.y += (0.05 + Math.sin(a) * 0.02) * swim;
        target.z += Math.cos(a) * 0.05 * swim;
      }
      bend.set(l.home.x * 0.12, 0, lp.bend);
      reach(rig, l, target, bend, fq.setFromAxisAngle(X, droop + dig * 0.8));
    }

    this.poseHead(dt, ph, pitch, shake);
    this.mat.coat.uBreath.value = breath * 0.006 * (1 + lie * 0.8);
    this.mat.coat.uSway.value.set(
      -this.turning * 0.05 + Math.sin(this.t * 1.3) * 0.05 + shake * 0.8,
      bounce * 0.12 - 0.05,
      -this.speed * 0.15 + Math.sin(this.t * 0.9 + 1) * 0.05,
    );
    this.details(dt, { ph, g, pitch, roll, breath, shake });
  }

  /** Species extras: tail, tassels, bags, jaw. */
  protected abstract details(
    dt: number,
    s: { ph: number; g: number; pitch: number; roll: number; breath: number; shake: number },
  ): void;

  private poseHead(dt: number, ph: number, pitch: number, shake: number): void {
    const { ch, plan, rig } = this;
    let yaw = 0;
    let up = 0;
    if (this.gaze) {
      const off = this.bearing(this.gaze);
      yaw = Math.abs(off) > 2.4 ? 0 : clamp(off, -plan.yawMax, plan.yawMax);
      const p = this.root.position;
      const headY = p.y + (this.rig.rest.get('head')!.y - ch.get('lie') * plan.lieDrop) * this.size;
      const d = Math.hypot(this.gaze.x - p.x, this.gaze.z - p.z);
      up = clamp(Math.atan2(this.gaze.y - headY, Math.max(d, 0.3)), -0.6, 0.75);
    }
    ch.aim('gy', yaw, ch.get('quick') > 0.5 ? 16 : 4.5);
    ch.aim('gp', up, ch.get('quick') > 0.5 ? 16 : 4.5);
    const turn = ch.get('gy') + ch.get('yaw') + clamp(this.turning * 0.18, -0.4, 0.4);
    const neck = ch.get('neck') + Math.sin(ph * 2 + 1.2) * plan.nod * this.gait;
    let sum = 0;
    for (const [name, share] of plan.neck) {
      const x = neck * share - pitch * (share * 0.7) - ch.get('gp') * share * 0.25;
      sum += x;
      rig.get(name).rotation.set(x, turn * share * 0.6, ch.get('tilt') * share * 0.4 + shake * 0.08);
    }
    const nose = ch.get('nose') - ch.get('gp') * 0.85 + Math.sin(this.t * 1.1) * 0.012;
    rig.get('head').rotation.set(nose - sum - pitch, turn * 0.4, ch.get('tilt') * 0.7 + shake * 0.35, 'YXZ');

    this.blinkT -= dt;
    if (this.blinkT < -0.16) this.blinkT = this.rng.range(1.6, 5.5);
    const blink = this.blinkT < 0 ? Math.sin((-this.blinkT / 0.16) * Math.PI) : 0;
    const lid = Math.max(ch.get('lid'), blink);
    for (let i = 0; i < 2; i++)
      rig
        .get(EYE_BONES[i]!)
        .quaternion.setFromAxisAngle(ax.copy(this.lidAxis[i]!), lerp(plan.lidOpen, SHUT, clamp(lid, -0.15, 1)));

    this.flickT -= dt;
    if (this.flickT < 0) {
      this.flickT = this.rng.range(1.5, 6);
      this.flickSide = this.rng.chance(0.5) ? 0 : 1;
      this.earSpring[this.flickSide as 0 | 1].kick(this.rng.range(3, 7) * (1 - ch.get('lid') * 0.6));
    }
    if (dt > 0) {
      const w = (turn - this.lastYaw) / dt;
      const wp = (nose - this.lastPitch) / dt;
      this.lastYaw = turn;
      this.lastPitch = nose;
      this.swaySpring.step(-w * 0.05, dt);
      for (const s of this.earSpring) s.kick(clamp(wp, -3, 3) * -0.25);
    }
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const s = this.earSpring[i as 0 | 1].step(Math.sin(ph * 2) * 0.1 * this.gait, dt);
      const twist = ch.get(i === 0 ? 'earTwL' : 'earTwR');
      rig
        .get(i === 0 ? 'earL' : 'earR')
        .rotation.set(
          -(this.earRest.back + ch.get('earBack')) - s * 0.5,
          twist * side,
          -side * (this.earRest.out + ch.get('earOut') + s * 0.45) + this.swaySpring.x + shake * 0.6,
        );
    }
  }

  private feelGround(dt: number): void {
    const p = this.root.position;
    if (this.hopT >= 0) return;
    if (p.distanceToSquared(this.lastPos) > 1e-6 || Math.abs(this.turning) > 0.05) {
      this.lastPos.copy(p);
      const h = Math.abs(this.legs[0]!.limb.home.z) * this.size;
      const sx = Math.sin(this.root.rotation.y) * h;
      const sz = Math.cos(this.root.rotation.y) * h;
      const lim = (y: number) => (Math.abs(y - p.y) > 0.26 * this.size ? 0 : (y - p.y) / this.size);
      const base = lim(this.ctx.groundAt(p.x, p.z));
      const f = lim(this.ctx.groundAt(p.x + sx, p.z + sz)) - base;
      const b = lim(this.ctx.groundAt(p.x - sx, p.z - sz)) - base;
      this.ch.aim('gf', f, 9);
      this.ch.aim('gb', b, 9);
      this.ch.step(0);
    }
    void dt;
    this.groundF = this.ch.get('gf');
    this.groundB = this.ch.get('gb');
    const span = this.legs[0]!.limb.home.z * 2;
    this.slope = -Math.atan2(this.groundF - this.groundB, Math.abs(span)) * 0.85;
  }

  // ---- shared scripts ---------------------------------------------------

  /** Potters about near home, pausing between strolls. */
  protected *wander(o: BehaviorOpts, pause: () => Script): Script {
    const end = this.t + this.span(o);
    while (this.t < end) {
      const to = this.spot(o.radius ?? 3, o.canStand);
      if (to) {
        this.stand();
        yield* this.travel(to);
      }
      yield* pause();
    }
  }

  /** Looks here and there for a while. */
  protected *lookAround(seconds: number): Script {
    const end = this.t + seconds;
    while (this.t < end) {
      const a = this.root.rotation.y + this.rng.range(-0.9, 0.9);
      const p = this.root.position;
      p1.set(p.x + Math.sin(a) * 4, p.y + this.rng.range(0.1, 1.4), p.z + Math.cos(a) * 4);
      this.look(this.rng.chance(0.3) ? null : p1);
      yield* this.hold(Math.min(this.rng.range(1.2, 3.2), Math.max(0.1, end - this.t)));
    }
    this.look(null);
  }
}
