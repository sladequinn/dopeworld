import * as THREE from 'three';
import { angleDelta, clamp, damp, easeInOut } from '../core/math';
import { type Input } from '../core/input';
import { groundAt, KITCHEN, onDeck } from '../world/layout';

export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov?: number;
}

/** Third-person follow camera with smooth hand-overs to authored shots. */
export class Rig {
  yaw = 0.25;
  pitch = 0.36;
  dist = 7;
  readonly camera = new THREE.PerspectiveCamera(44, 1, 0.08, 900);
  private focus = new THREE.Vector3();
  private shot: Shot | null = null;
  private from: Shot | null = null;
  private t = 1;
  private len = 1;
  private idle = 9;
  private shownDist = 7;
  private lookNow = new THREE.Vector3();
  private sway = 0;

  snap(p: THREE.Vector3) {
    this.focus.copy(p);
    this.shownDist = this.dist;
    this.t = 1;
  }
  to(shot: Shot | null, seconds = 1.1) {
    this.from = { pos: this.camera.position.clone(), look: this.lookNow.clone(), fov: this.camera.fov };
    this.shot = shot;
    this.t = seconds > 0 ? 0 : 1;
    this.len = Math.max(0.001, seconds);
  }
  /** Moves the current shot without restarting its hand-over. */
  steer(shot: Shot) {
    this.shot = shot;
  }
  get inShot() {
    return this.shot !== null;
  }

  update(dt: number, player: THREE.Vector3, heading: number, speed: number, input: Input | null, time: number) {
    if (input && !this.shot) {
      const p = input.pointer;
      if (p.down && p.moved > 3) {
        this.yaw -= p.dx * 0.0046;
        this.pitch = clamp(this.pitch + p.dy * 0.0036, -0.12, 1.15);
        this.idle = 0;
      }
      const q = (input.held.has('KeyQ') ? 1 : 0) - (input.held.has('KeyR') ? 1 : 0);
      if (q) {
        this.yaw += q * dt * 1.7;
        this.idle = 0;
      }
      if (input.wheel) this.dist = clamp(this.dist * (1 + input.wheel * 0.1), 3, 13);
    }
    this.idle += dt;
    if (speed > 0.5 && this.idle > 1.4) {
      const d = angleDelta(this.yaw, heading + Math.PI);
      if (Math.abs(d) < 2.5) this.yaw += d * (1 - Math.exp(-dt * 0.55 * Math.min(1, (this.idle - 1.4) * 0.6)));
    }
    const aim = new THREE.Vector3(player.x, player.y + 1.25, player.z);
    this.focus.x = damp(this.focus.x, aim.x, 9, dt);
    this.focus.z = damp(this.focus.z, aim.z, 9, dt);
    this.focus.y = damp(this.focus.y, aim.y, 5, dt);
    const inside = onDeck(player.x, player.z);
    const want = inside ? Math.min(this.dist, 4.6) : this.dist;
    this.shownDist = damp(this.shownDist, want, 4, dt);
    const cp = Math.cos(this.pitch);
    const pos = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.shownDist).add(this.focus);
    if (inside && pos.z < player.z) {
      // Behind the counter: stay inside the back wall and look down past the open roof.
      const z = Math.max(pos.z, KITCHEN.z - KITCHEN.d / 2 + 0.35);
      pos.y += (z - pos.z) * 0.62;
      pos.z = z;
      pos.x = clamp(pos.x, KITCHEN.x - KITCHEN.w / 2 + 0.4, KITCHEN.x + KITCHEN.w / 2 - 0.4);
    }
    let lift = 0;
    for (const k of [0.45, 0.7, 1]) {
      const x = this.focus.x + (pos.x - this.focus.x) * k;
      const z = this.focus.z + (pos.z - this.focus.z) * k;
      const y = this.focus.y + (pos.y - this.focus.y) * k;
      lift = Math.max(lift, (groundAt(x, z) + 0.45 - y) / k);
    }
    pos.y += Math.max(0, lift);
    const follow: Shot = { pos, look: this.focus.clone(), fov: 44 };
    const goal = this.shot ?? follow;
    this.t = Math.min(1, this.t + dt / this.len);
    const e = easeInOut(this.t);
    const cam = this.camera;
    if (this.t < 1 && this.from) {
      cam.position.lerpVectors(this.from.pos, goal.pos, e);
      this.lookNow.lerpVectors(this.from.look, goal.look, e);
      cam.fov = this.from.fov! + ((goal.fov ?? 44) - this.from.fov!) * e;
      const g = groundAt(cam.position.x, cam.position.z) + 0.35;
      if (cam.position.y < g) cam.position.y = g;
    } else {
      cam.position.copy(goal.pos);
      this.lookNow.copy(goal.look);
      cam.fov = goal.fov ?? 44;
    }
    this.sway = this.shot ? 1 : 0.4;
    cam.position.x += Math.sin(time * 0.43) * 0.012 * this.sway;
    cam.position.y += Math.sin(time * 0.61) * 0.01 * this.sway;
    cam.lookAt(this.lookNow);
    cam.aspect = innerWidth / Math.max(1, innerHeight);
    // Tall windows open the lens instead of cropping the sides away. `goal.fov` stays the landscape value.
    const lens = cam.fov;
    if (cam.aspect < 1.25) cam.fov = 2 * Math.atan(Math.tan((lens * Math.PI) / 360) * (1.25 / cam.aspect)) * (180 / Math.PI);
    cam.updateProjectionMatrix();
    cam.fov = lens;
    cam.updateMatrixWorld();
  }

  /** True only while following the cook on the kitchen floor with roof, rafters or sign in the way. */
  roofBlocks(player: THREE.Vector3): boolean {
    if (this.shot || !onDeck(player.x, player.z)) return false;
    const c = this.camera.position;
    const run = KITCHEN.d / 2 + 0.95;
    for (let i = 0; i < 12; i++) {
      const k = i / 12;
      const x = c.x + (player.x - c.x) * k - KITCHEN.x;
      const y = c.y + (player.y + 1.2 - c.y) * k - KITCHEN.y;
      const z = Math.abs(c.z + (player.z - c.z) * k - KITCHEN.z);
      if (Math.abs(x) < KITCHEN.w / 2 + 0.6 && z < run && y > Math.min(1.75, 3.7 - (z / run) * 1.66)) return true;
    }
    return false;
  }
}
