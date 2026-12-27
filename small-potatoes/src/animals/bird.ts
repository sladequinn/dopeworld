import * as THREE from 'three';
import type { Script, Species } from './beast';
import { Beast } from './beast';
import type { Paint, Sculpt, Style } from './sculpt';
import type { V3 } from './util';
import { clamp, ease, lerp, wrapAngle } from './util';

/** One tapered feather, slightly cupped, seen from both sides. */
export function feather(
  s: Sculpt,
  bind: string | [string, string, number],
  root: V3,
  dir: V3,
  up: V3,
  len: number,
  width: number,
  style: (v: number) => Style,
  bendDown = 0.08,
): void {
  const d = new THREE.Vector3(...dir).normalize();
  const n = new THREE.Vector3(...up);
  n.addScaledVector(d, -n.dot(d)).normalize();
  const w = new THREE.Vector3().crossVectors(n, d);
  s.sheet(
    2,
    4,
    (u, v) => {
      const a = (u - 0.5) * 2;
      const wide = width * 0.5 * Math.min(1, 0.45 + v * 2.2) * Math.sqrt(Math.max(0.02, 1 - Math.max(0, (v - 0.72) / 0.28) ** 2));
      const p = new THREE.Vector3(...root)
        .addScaledVector(d, len * v)
        .addScaledVector(w, a * wide)
        .addScaledVector(n, -len * bendDown * v * v - Math.abs(a) * wide * 0.12);
      return [p.x, p.y, p.z];
    },
    (_u, v) => style(v),
    typeof bind === 'string'
      ? bind
      : () => [
          [s.bone(bind[0]), s.bone(bind[1]), 0, 0],
          [1 - bind[2], bind[2], 0, 0],
        ],
    { double: 0.0015 },
  );
}

const to = new THREE.Vector3();

/** Flight, gaze and blinking shared by the two birds. */
export abstract class Bird extends Beast {
  /** Where the bird is flying, or null when it is not steering. */
  protected dest: THREE.Vector3 | null = null;
  protected readonly vel = new THREE.Vector3();
  protected bank = 0;
  protected topSpeed = 3;
  protected accel = 3;
  protected yawRate = 2;
  protected turnTo: number | null = null;
  private blinkT = 1.5;
  protected lidOpen = 2;
  private readonly lidAxis: [THREE.Vector3, THREE.Vector3];

  constructor(spec: Species, eyeDir: V3, seed: number, paint: (v: Paint) => void) {
    super(spec, seed, paint);
    this.lidAxis = [1, -1].map((s) =>
      new THREE.Vector3(eyeDir[0] * s, eyeDir[1], eyeDir[2]).normalize().cross(new THREE.Vector3(0, 1, 0)).normalize(),
    ) as [THREE.Vector3, THREE.Vector3];
  }

  protected blink(dt: number): void {
    this.blinkT -= dt;
    if (this.blinkT < -0.14) this.blinkT = this.rng.range(1.5, 5);
    const b = this.blinkT < 0 ? Math.sin((-this.blinkT / 0.14) * Math.PI) : 0;
    const lid = Math.max(this.ch.get('lid'), b);
    (['lidL', 'lidR'] as const).forEach((n, i) =>
      this.rig.get(n).quaternion.setFromAxisAngle(this.lidAxis[i]!, lerp(this.lidOpen, 0.35, clamp(lid, -0.1, 1))),
    );
  }

  /** Eases gaze channels toward the point being watched. */
  protected watch(maxYaw: number, eyeHeight: number): void {
    let yaw = 0;
    let up = 0;
    if (this.gaze) {
      const b = this.bearing(this.gaze);
      yaw = Math.abs(b) > 2.6 ? 0 : clamp(b, -maxYaw, maxYaw);
      const p = this.root.position;
      up = clamp(Math.atan2(this.gaze.y - p.y - eyeHeight, Math.max(0.2, Math.hypot(this.gaze.x - p.x, this.gaze.z - p.z))), -0.9, 0.7);
    }
    this.ch.aim('gy', yaw, 9);
    this.ch.aim('gp', up, 9);
  }

  protected *flyTo(at: THREE.Vector3, near = 0.15): Script {
    this.dest = at.clone();
    let best = Infinity;
    let stale = 0;
    while (this.dest) {
      const d = this.dest.distanceTo(this.root.position);
      if (d < near) break;
      // A wide turn can circle a close target. Give up gracefully once it stops helping.
      if (d < best - 0.01) {
        best = d;
        stale = 0;
      } else if ((stale += this.dt) > 6) break;
      yield;
    }
    this.dest = null;
  }

  /** Steers toward `dest`, or coasts to a stop. */
  protected steer(dt: number, hover: boolean): void {
    if (dt <= 0) return;
    const p = this.root.position;
    if (this.dest) {
      to.copy(this.dest).sub(p);
      const d = to.length();
      to.setLength(Math.min(this.topSpeed, d * (hover ? 5 : 1.6) + 0.05));
    } else to.set(0, 0, 0);
    this.vel.lerp(to, ease(this.accel, dt));
    p.addScaledVector(this.vel, dt);
    const flat = Math.hypot(this.vel.x, this.vel.z);
    let turn = 0;
    if (this.turnTo !== null) turn = wrapAngle(this.turnTo - this.root.rotation.y);
    else if (flat > 0.25) turn = wrapAngle(Math.atan2(this.vel.x, this.vel.z) - this.root.rotation.y);
    const rate = clamp(turn * 6, -this.yawRate, this.yawRate);
    this.root.rotation.y += rate * dt;
    this.turning = lerp(this.turning, rate, ease(6, dt));
    this.bank = lerp(this.bank, clamp(-rate * 0.35, -0.6, 0.6), ease(3, dt));
    this.speed = this.vel.length();
  }

  protected facePoint(at: THREE.Vector3): void {
    const p = this.root.position;
    this.turnTo = Math.atan2(at.x - p.x, at.z - p.z);
  }

  /** Never sinks through a terrace. */
  protected floor(gap: number): void {
    const p = this.root.position;
    const y = this.ctx.groundAt(p.x, p.z) + gap;
    if (p.y < y) p.y = lerp(p.y, y, 0.2);
  }
}
