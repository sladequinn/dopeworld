import * as THREE from 'three';
import { clamp, damp, easeOutBack, noise2, rng, smooth, TAU } from '../core/math';
import { tuber, type Tuber } from '../content';
import { PLOTS, type PlotPos, sAt } from '../world/layout';
import { blob, paint } from '../world/geo';
import { surf } from '../world/materials';
import { leafMat } from '../world/plants';
import { bedSurface, digHole } from '../world/terrain';
import { faceMat, skinMat, tuberGeo, tuberMesh } from '../world/tubers';
import type { Activity, Env } from './env';
import { add, save } from './state';
import { levelNames } from '../ui/ui';

const RINGS = 30;
const SEGS = 60;
const R = 0.62;
const soilMat = surf({ kind: 'soil', color: 0xffffff, vertexColors: true, scale: 2.6, bump: 0.55 });
const CLODS = 420;

interface Buried {
  mesh: THREE.Mesh;
  home: THREE.Vector3;
  top: number;
  bare: number;
  pull: number;
  state: 'buried' | 'air' | 'show' | 'done';
  vel: THREE.Vector3;
  t: number;
  jig: number;
}

/** Loosen the soil, work a tuber free, feel it pop, see what is inside. */
export class Dig implements Activity {
  private root = new THREE.Group();
  private soil: THREE.Mesh;
  private base: Float32Array;
  private hgt: Float32Array;
  private px: Float32Array;
  private pz: Float32Array;
  private fresh: Float32Array;
  private plant: THREE.Mesh;
  private plantTilt = 0;
  private plantGone = 0;
  private tubers: Buried[] = [];
  private held: Buried | null = null;
  private heldY = 0;
  private heldX = 0;
  private strokeLen = 0;
  private last: THREE.Vector3 | null = null;
  private ray = new THREE.Raycaster();
  private plane: THREE.Plane;
  private reveal: { t: number; halves: THREE.Mesh[]; cut: boolean; spin: number; from: THREE.Vector3; ready: boolean } | null = null;
  private current: Buried | null = null;
  private leaving = -1;
  private firstFind: boolean;
  private def: Tuber;
  private c = new THREE.Vector3();
  private strokes = 0;
  private shot: { pos: THREE.Vector3; look: THREE.Vector3; fov: number };
  private clods: THREE.InstancedMesh;
  private bits: { x: number; z: number; s: number; h: number; v: number; vx: number; vz: number; r: number }[] = [];
  private tug: Buried | null = null;
  private keyStroke: { t: number; a: number; at: THREE.Vector3 } | null = null;

  constructor(private env: Env, private plot: PlotPos, private done: (got: number, id: string) => void) {
    const st = env.state.plots[plot.id]!;
    const def = (this.def = tuber(st.crop!)!);
    this.firstFind = !env.state.found.includes(def.id);
    const happy = plot.bed.level >= def.home[0] && plot.bed.level <= def.home[1];
    const n = st.giant ? 6 : happy ? 3 : 2;
    const r = rng(plot.col * 31 + plot.row * 7 + env.state.day * 101 + plot.bed.level);
    this.c.set(plot.x, plot.y, plot.z);
    digHole.value.set(plot.x, plot.z, R - 0.03);
    env.refreshCrops(plot.id);

    const count = RINGS * (SEGS + 1) + 1;
    this.base = new Float32Array(count);
    this.hgt = new Float32Array(count);
    this.px = new Float32Array(count);
    this.pz = new Float32Array(count);
    this.fresh = new Float32Array(count);
    const idx: number[] = [];
    for (let j = 0; j < RINGS; j++) for (let i = 0; i <= SEGS; i++) {
      const k = 1 + j * (SEGS + 1) + i;
      const q = ((j + 1) / RINGS) * R;
      const a = (i / SEGS) * TAU;
      this.px[k] = Math.cos(a) * q;
      this.pz[k] = Math.sin(a) * q;
      const nx = 1 + (j - 1) * (SEGS + 1) + i;
      if (i < SEGS) {
        if (j === 0) idx.push(0, k + 1, k);
        else idx.push(nx, nx + 1, k, nx + 1, k + 1, k);
      }
    }
    for (let k = 0; k < count; k++) {
      const x = plot.x + this.px[k]!;
      const z = plot.z + this.pz[k]!;
      const d = Math.hypot(this.px[k]!, this.pz[k]!);
      this.base[k] = bedSurface(plot.bed, x, sAt(x, z));
      const mound = Math.exp(-((d / 0.33) ** 2)) * 0.13 + (noise2(x * 9, z * 9, 4) - 0.5) * 0.045 * smooth(R, R * 0.7, d);
      this.hgt[k] = this.base[k]! + mound + smooth(R, R - 0.06, d) * 0.006;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setIndex(idx);
    this.soil = new THREE.Mesh(g, soilMat);
    this.soil.receiveShadow = this.soil.castShadow = true;
    this.root.position.copy(this.c);
    this.root.add(this.soil);
    this.clods = new THREE.InstancedMesh(paint(blob(1, 1, 0.5, 1.1, 5), 0xffffff, 0), soilMat, CLODS);
    this.clods.castShadow = this.clods.receiveShadow = true;
    this.clods.frustumCulled = false;
    const tint = new THREE.Color();
    for (let i = 0; i < CLODS; i++) {
      const a = r() * TAU;
      const q = Math.sqrt(r()) * (R - 0.05);
      this.bits.push({ x: Math.cos(a) * q, z: Math.sin(a) * q, s: 0.006 + r() ** 3 * 0.026, h: 0, v: 0, vx: 0, vz: 0, r: r() * 6 });
      this.clods.setColorAt(i, tint.setRGB(0.21, 0.112, 0.058).multiplyScalar(0.55 + r() * 0.75));
    }
    this.root.add(this.clods);
    this.writeSoil();

    const around = PLOTS.filter((p) => Math.hypot(p.x - plot.x, p.z - plot.z) < 2.6).flatMap((p) => env.state.plots[p.id]?.crop ?? []);
    env.crops.closeUp(around);
    this.plant = new THREE.Mesh(env.crops.fine(def.id), leafMat);
    this.plant.position.set(0, 0.24, -0.06);
    this.plant.castShadow = true;
    this.root.add(this.plant);

    for (let i = 0; i < n; i++) {
      const giant = st.giant && i === 0;
      const m = tuberMesh(def, 1);
      const a = (i / n) * TAU + r() * 0.8 + 0.5;
      const q = giant ? 0.02 : 0.1 + r() * 0.12;
      const s = giant ? 1.4 + st.giant! : 0.86 + r() * 0.34;
      m.scale.setScalar(s);
      m.rotation.set(r() * 0.8 - 0.4, r() * TAU, r() * 0.5 - 0.25);
      const top = 0.125 - r() * 0.03;
      m.position.set(Math.cos(a) * q, top - def.shape.h * 0.5 * s, Math.sin(a) * q * 0.9 + 0.03);
      this.root.add(m);
      this.tubers.push({ mesh: m, home: m.position.clone(), top, bare: 0, pull: 0, state: 'buried', vel: new THREE.Vector3(), t: 0, jig: 0 });
    }
    env.scene.add(this.root);
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(plot.y + 0.16));

    this.shot = { pos: this.c.clone().add(new THREE.Vector3(0.16, 1.66, 1.16)), look: this.c.clone().add(new THREE.Vector3(-0.03, 0.1, -0.03)), fov: 40 };
    env.rig.to(this.shot, 1.15);
    env.cook.root.position.set(plot.x - 0.9, plot.y + 0.06, plot.z - 0.24);
    env.cook.root.rotation.y = Math.PI / 2 - 0.25;
    env.cook.pose = 'kneel';
  }

  private writeSoil() {
    const p = this.soil.geometry.attributes.position as THREE.BufferAttribute;
    const c = this.soil.geometry.attributes.color as THREE.BufferAttribute;
    for (let k = 0; k < this.hgt.length; k++) {
      let y = this.hgt[k]!;
      const t = this.tug ?? this.held;
      if (t && t.pull > 0) {
        const d = Math.hypot(this.px[k]! - t.home.x, this.pz[k]! - t.home.z);
        y += Math.exp(-((d / 0.13) ** 2)) * t.pull * 0.035;
      }
      p.setXYZ(k, this.px[k]!, y, this.pz[k]!);
      const f = this.fresh[k]!;
      const v = 0.92 + noise2(this.px[k]! * 22 + 9, this.pz[k]! * 22 + 9, 3) * 0.3;
      c.setXYZ(k, (0.215 - f * 0.085) * v, (0.115 - f * 0.052) * v, (0.06 - f * 0.028) * v);
    }
    p.needsUpdate = c.needsUpdate = true;
    this.soil.geometry.computeVertexNormals();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    this.bits.forEach((b, i) => {
      m.compose(new THREE.Vector3(b.x, this.soilAt(b.x, b.z) + b.h + b.s * 0.25, b.z), q.setFromEuler(e.set(b.r + b.h * 9, b.r * 2, b.h * 7)), new THREE.Vector3(b.s, b.s * 0.75, b.s));
      this.clods.setMatrixAt(i, m);
    });
    this.clods.instanceMatrix.needsUpdate = true;
  }

  private moveBits(dt: number) {
    for (const b of this.bits) {
      if (!b.v && !b.h) continue;
      b.v -= 5.5 * dt;
      b.h += b.v * dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      const d = Math.hypot(b.x, b.z);
      if (d > R - 0.03) {
        b.x *= (R - 0.03) / d;
        b.z *= (R - 0.03) / d;
      }
      if (b.h <= 0) {
        b.h = 0;
        b.v = b.v < -0.5 ? -b.v * 0.25 : 0;
        b.vx *= 0.4;
        b.vz *= 0.4;
      }
    }
  }

  /** One hand-width of loosened earth at (x, z), thrown along (dx, dz). */
  private stroke(x: number, z: number, dx: number, dz: number, power: number) {
    const d = Math.hypot(dx, dz) || 1;
    const ux = dx / d;
    const uz = dz / d;
    for (let k = 0; k < this.hgt.length; k++) {
      const ex = this.px[k]! - x;
      const ez = this.pz[k]! - z;
      const edge = smooth(R, R - 0.12, Math.hypot(this.px[k]!, this.pz[k]!));
      const near = Math.exp(-(ex * ex + ez * ez) / 0.0135) * edge;
      const floor = this.base[k]! - 0.17;
      const cut = Math.min(Math.max(0, this.hgt[k]! - floor), near * power * 0.062);
      this.hgt[k]! -= cut * (0.75 + noise2(this.px[k]! * 30, this.pz[k]! * 30, this.strokes) * 0.5);
      this.fresh[k] = Math.min(1, this.fresh[k]! + near * power * 0.75);
      const ax = ex - ux * 0.17;
      const az = ez - uz * 0.17;
      const pile = Math.exp(-(ax * ax + az * az) / 0.011) * edge;
      if (this.hgt[k]! < this.base[k]! + 0.2) this.hgt[k]! += pile * power * 0.02;
    }
    this.strokes++;
    for (const b of this.bits) {
      if (Math.hypot(b.x - x, b.z - z) > 0.13) continue;
      const f = 0.3 + Math.random() * 0.9;
      b.v = 0.35 + Math.random() * 0.9 * power;
      b.h = Math.max(b.h, 0.001);
      b.vx = ux * f * 0.55 + (Math.random() - 0.5) * 0.35;
      b.vz = uz * f * 0.55 + (Math.random() - 0.5) * 0.35;
    }
    const at = new THREE.Vector3(this.c.x + x, this.c.y + 0.2, this.c.z + z);
    this.env.par.burst(Math.round(5 + power * 6), () => ({
      pos: at, spread: 0.06, size: 0.012 + Math.random() * 0.022, life: 1.1, kind: 1, alpha: 1, gravity: 5.2, floor: this.c.y + 0.12, color: Math.random() < 0.5 ? 0x7a5236 : 0x573722,
      vel: new THREE.Vector3(ux * (0.35 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.4, 0.7 + Math.random() * 1.0, uz * (0.35 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.4),
    }));
    this.env.par.emit({ pos: at, spread: 0.08, size: 0.22, grow: 0.25, life: 0.9, alpha: 0.13, color: 0xb08a63, vel: new THREE.Vector3(ux * 0.2, 0.2, uz * 0.2) });
    this.env.play('dig', { gain: 0.6 + power * 0.4, pan: clamp(x * 2, -0.6, 0.6) });
    this.env.cook.digSwing += 1.3;
    this.plantTilt += (Math.random() - 0.5) * 0.35;
    for (const t of this.tubers) if (Math.hypot(t.home.x - x, t.home.z - z) < 0.16) t.jig = 1;
  }

  private soilAt(x: number, z: number): number {
    const q = Math.hypot(x, z);
    const j = clamp(Math.round((q / R) * RINGS) - 1, 0, RINGS - 1);
    const i = Math.round((((Math.atan2(z, x) + TAU) % TAU) / TAU) * SEGS);
    return this.hgt[1 + j * (SEGS + 1) + i]!;
  }

  private setRay() {
    const p = this.env.input.pointer;
    this.ray.setFromCamera(new THREE.Vector2((p.x / innerWidth) * 2 - 1, -(p.y / innerHeight) * 2 + 1), this.env.rig.camera);
  }

  private popOut(t: Buried) {
    const env = this.env;
    t.state = 'air';
    t.t = 0;
    t.pull = 0;
    this.current = t;
    this.held = null;
    t.vel.set((Math.random() - 0.5) * 0.4, 2.1, 0.25);
    const at = this.c.clone().add(t.home).setY(this.c.y + 0.16);
    env.par.burst(26, () => ({ pos: at, spread: 0.08, size: 0.012 + Math.random() * 0.026, life: 1.3, kind: 1, alpha: 1, gravity: 5.6, floor: this.c.y + 0.13, color: Math.random() < 0.5 ? 0x7a5236 : 0x573722, vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 1.5) }));
    env.par.burst(3, () => ({ pos: at, spread: 0.1, size: 0.35, grow: 0.5, life: 1.0, alpha: 0.16, color: 0xb08a63 }));
    env.play('pop');
    for (const b of this.bits) {
      const dx = b.x - t.home.x;
      const dz = b.z - t.home.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d > 0.24) continue;
      b.h = 0.001;
      b.v = 0.8 + Math.random() * 1.2;
      b.vx = (dx / d) * (0.2 + Math.random() * 0.8);
      b.vz = (dz / d) * (0.2 + Math.random() * 0.8);
    }
    for (let k = 0; k < this.hgt.length; k++) {
      const d = Math.hypot(this.px[k]! - t.home.x, this.pz[k]! - t.home.z);
      this.hgt[k]! = Math.max(this.base[k]! - 0.18, this.hgt[k]! - Math.exp(-((d / 0.09) ** 2)) * 0.06);
      this.hgt[k]! += Math.exp(-(((d - 0.16) / 0.05) ** 2)) * 0.016;
    }
  }

  private startReveal(t: Buried) {
    const halves = [tuberGeo(this.def, 0, 0.5, 1.3), tuberGeo(this.def, 0.5, 1, 1.3)].map((g) => {
      const m = new THREE.Mesh(g, [skinMat, faceMat(this.def)]);
      m.castShadow = false;
      m.scale.copy(t.mesh.scale);
      return m;
    });
    const from = new THREE.Vector3();
    t.mesh.getWorldPosition(from);
    const s = Math.min(1, 0.2 / this.def.shape.len / t.mesh.scale.x);
    for (const m of halves) {
      m.scale.multiplyScalar(s);
      m.visible = false;
      this.env.scene.add(m);
    }
    this.env.scene.attach(t.mesh);
    t.state = 'show';
    t.t = 0;
    this.reveal = { t: 0, halves, cut: false, spin: 0, from, ready: false };
  }

  private updateReveal(dt: number) {
    const rv = this.reveal!;
    const env = this.env;
    const t = this.current!;
    rv.t += dt;
    const cam = env.rig.camera;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const wide = innerWidth > 860 ? -0.075 : 0;
    const hold = cam.position.clone().addScaledVector(f, 0.56).addScaledVector(right, wide).addScaledVector(up, 0.015 + Math.sin(env.time * 1.4) * 0.004);
    const inT = easeOutBack(clamp(rv.t / 0.75));
    env.accent.position.copy(hold).addScaledVector(up, 0.55).addScaledVector(right, -0.25).addScaledVector(f, -0.6);
    env.accent.intensity = damp(env.accent.intensity, 0.5, 5, dt);
    env.accent.color.set(0xfff0d8);
    if (!rv.cut) {
      rv.spin += dt * (6.5 * Math.exp(-rv.t * 1.6) + 0.9);
      t.mesh.position.lerpVectors(rv.from, hold, inT);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, rv.spin, 0.18));
      t.mesh.quaternion.copy(cam.quaternion).multiply(q);
      t.mesh.scale.setScalar(damp(t.mesh.scale.x, rv.halves[0]!.scale.x, 6, dt));
      if (rv.t > 1.75) {
        rv.cut = true;
        rv.t = 0;
        t.mesh.visible = false;
        for (const h of rv.halves) h.visible = true;
        env.play('chop');
        env.par.burst(5, () => ({ pos: hold, spread: 0.03, size: 0.012, kind: 2, life: 0.6, alpha: 0.9, color: this.def.flesh, vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4) }));
        rv.from.copy(hold);
        rv.halves.forEach((h) => h.quaternion.copy(cam.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0, 0))));
      }
      return;
    }
    const e = easeOutBack(clamp(rv.t / 0.8));
    rv.halves.forEach((h, i) => {
      const side = i ? 1 : -1;
      const face = i ? Math.PI / 2 : -Math.PI / 2;
      const wob = Math.sin(env.time * 1.3 + i) * 0.05;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3 * (1 - e) - 0.22 * e, (face - side * 0.42) * e + wob, side * 0.08 * e, 'YXZ'));
      h.quaternion.copy(cam.quaternion).multiply(q);
      h.position.copy(hold).addScaledVector(right, side * 0.071 * e).addScaledVector(up, (i ? -0.02 : 0.012) * e);
    });
    if (rv.t > 0.7 && !rv.ready) {
      rv.ready = true;
      env.play('discover');
      const d = this.def;
      env.ui.card(
        { flag: 'New in your journal', title: d.name, mean: d.meaning, note: d.note, taste: d.taste, chips: [...d.tags, `loves ${levelNames[d.home[0]]}`], cta: 'Keep it' },
        () => this.endReveal(),
      );
    }
  }

  private endReveal() {
    const rv = this.reveal;
    if (!rv) return;
    this.env.state.found.push(this.def.id);
    for (const h of rv.halves) {
      this.env.scene.remove(h);
      h.geometry.dispose();
    }
    this.current!.mesh.visible = false;
    this.collect(this.current!);
    this.reveal = null;
  }

  private collect(t: Buried) {
    t.state = 'done';
    t.mesh.visible = false;
    const giant = t.mesh.scale.x > 1.6 && this.tubers[0] === t && this.env.state.plots[this.plot.id]!.giant;
    add(this.env.state.basket, this.def.id, giant ? 4 : this.tubers[0] === t && this.env.state.plots[this.plot.id]!.sweet ? 2 : 1);
    if (giant) this.env.ui.toast('It takes both arms. It counts as four.');
    this.env.play('pluck');
    this.current = null;
    if (this.tubers.every((q) => q.state === 'done')) this.finish();
  }

  private finish() {
    if (this.leaving >= 0) return;
    this.leaving = 0;
    this.env.ui.tool(null);
  }

  update(dt: number): boolean {
    const env = this.env;
    const inp = env.input;
    const left = this.tubers.filter((t) => t.state === 'buried');
    if (this.leaving < 0 && !this.reveal) {
      if (inp.use('Escape')) {
        if (left.length === this.tubers.length) {
          this.leaving = 0;
          env.ui.tool(null);
          return true;
        }
      }
    }
    if (!this.reveal) env.accent.intensity = damp(env.accent.intensity, 0.9 + env.night * 0.5, 5, dt);
    if (!this.reveal) env.accent.position.copy(this.c).add(new THREE.Vector3(-0.5, 1.1, 0.5));

    for (const t of this.tubers) {
      if (t.state === 'buried') {
        const cover = this.soilAt(t.home.x, t.home.z) - t.top;
        t.bare = clamp(1 - (cover + 0.095) / 0.16);
        t.jig = Math.max(0, t.jig - dt * 2.5);
        const w = t.jig * 0.07 + t.pull * 0.11;
        t.mesh.position.set(t.home.x + Math.sin(env.time * 38) * 0.004 * t.pull + (this.held === t ? this.heldX * 0.02 : 0), t.home.y + t.pull * 0.055, t.home.z);
        t.mesh.rotation.z += (Math.sin(env.time * 31) * w - t.mesh.rotation.z * 0.12) * 0.25;
        if (this.held !== t && this.tug !== t) t.pull = Math.max(0, t.pull - dt * 0.9);
      } else if (t.state === 'air') {
        t.t += dt;
        t.vel.y -= 5.6 * dt;
        t.mesh.position.addScaledVector(t.vel, dt);
        t.mesh.rotation.x += dt * 7;
        t.mesh.rotation.z += dt * 4;
        const k = 1 + Math.sin(Math.min(1, t.t * 4) * Math.PI) * 0.2;
        if (t.t < 0.25) t.mesh.scale.y = t.mesh.scale.x * k;
        if (t.vel.y < 0.25 && this.firstFind) {
          this.firstFind = false;
          this.startReveal(t);
        } else if (t.vel.y < -0.2) {
          t.mesh.scale.multiplyScalar(Math.exp(-dt * 7));
          const to = env.cook.root.position.clone().sub(this.root.position).add(new THREE.Vector3(0, 0.7, 0));
          t.mesh.position.lerp(to, 1 - Math.exp(-dt * 8));
          if (t.t > 0.95) {
            env.ui.toast(`${this.def.name}, tucked away`, 1.6);
            this.collect(t);
          }
        }
      }
    }
    if (this.reveal) {
      env.ui.tool(null);
      this.updateReveal(dt);
    } else if (this.leaving < 0 && !this.current) {
      this.setRay();
      const p = inp.pointer;
      const bare = left.filter((t) => t.bare > 0.62);
      const loose = left.reduce((a, t) => a + Math.min(1, t.bare / 0.62), 0) / Math.max(1, left.length);
      if (p.pressed) {
        const hit = this.ray.intersectObjects(bare.map((t) => t.mesh), false)[0];
        const near = bare.map((t) => ({ t, d: this.ray.ray.distanceToPoint(t.mesh.getWorldPosition(new THREE.Vector3())) })).sort((a, b) => a.d - b.d)[0];
        const t = hit ? bare.find((q) => q.mesh === hit.object) : near && near.d < 0.075 ? near.t : undefined;
        if (t) {
          this.held = t;
          this.heldY = p.y;
          this.heldX = 0;
        }
        this.last = null;
      }
      if (!p.down) {
        this.held = null;
        this.last = null;
      }
      if (this.held) {
        const t = this.held;
        const want = clamp((this.heldY - p.y) / (innerHeight * 0.2));
        this.heldX = clamp(p.dx * 0.2, -1, 1);
        if (Math.abs(p.dx) > 6) t.jig = 1;
        t.pull = damp(t.pull, want, 9, dt);
        if (Math.random() < t.pull * dt * 26) env.par.emit({ pos: this.c.clone().add(t.home).setY(this.c.y + 0.16), spread: 0.07, size: 0.022, kind: 1, alpha: 1, life: 0.6, gravity: 4, color: 0x7a4c30, vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.7, (Math.random() - 0.5) * 0.5) });
        if (t.pull > 0.9) this.popOut(t);
      } else if (p.down) {
        const at = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
        if (at) {
          at.sub(this.c);
          if (this.last) {
            const dx = at.x - this.last.x;
            const dz = at.z - this.last.z;
            this.strokeLen += Math.hypot(dx, dz);
            if (this.strokeLen > 0.055 && Math.hypot(at.x, at.z) < R) {
              this.stroke(at.x, at.z, dx, dz, clamp(this.strokeLen * 9, 0.6, 1.25));
              this.strokeLen = 0;
              this.last = at;
            }
          } else {
            if (Math.hypot(at.x, at.z) < R) this.stroke(at.x, at.z, Math.random() - 0.5, 0.6, 0.6);
            this.last = at;
          }
        }
      }
      if (this.tug) {
        const t = this.tug;
        t.jig = 1;
        t.pull = Math.min(1, t.pull + dt * 1.25);
        if (Math.random() < dt * 14) env.par.emit({ pos: this.c.clone().add(t.home).setY(this.c.y + 0.16), spread: 0.07, size: 0.02, kind: 1, alpha: 1, life: 0.6, gravity: 4, color: 0x7a4c30, vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.7, (Math.random() - 0.5) * 0.5) });
        if (t.pull > 0.95) {
          this.tug = null;
          this.popOut(t);
        }
      } else if (inp.use('KeyE', 'Space', 'Enter') && !this.keyStroke) {
        const target = left.some((t) => t.bare > 0.62) ? undefined : left.reduce<Buried | undefined>((a, t) => (!a || t.bare > a.bare ? t : a), undefined);
        if (target) this.keyStroke = { t: 0, a: Math.random() * TAU, at: target.home };
        else if (left[0]) {
          this.tug = left.reduce((a, t) => (t.bare > a.bare ? t : a));
          env.play('dig', { gain: 0.5 });
        }
      }
      if (this.keyStroke) {
        const k = this.keyStroke;
        const was = k.t;
        k.t += dt * 3.4;
        for (let i = 0; i < 4; i++) if (was < i / 4 && k.t >= i / 4) this.stroke(k.at.x + (i / 4 - 0.4) * 0.16 * Math.cos(k.a), k.at.z + (i / 4 - 0.4) * 0.16 * Math.sin(k.a), Math.cos(k.a), Math.sin(k.a), 0.95);
        if (k.t === 0 || was === 0) this.stroke(k.at.x, k.at.z, Math.cos(k.a), Math.sin(k.a), 0.9);
        if (k.t >= 1) this.keyStroke = null;
      }
      const allBare = left.length && bare.length === left.length;
      if (bare.length) env.ui.tool({ title: this.held || this.tug ? 'Almost…' : allBare ? 'Ease it free' : 'There’s something there', hint: 'Hold the tuber and pull up, or tap E', progress: this.held?.pull ?? this.tug?.pull ?? loose });
      else env.ui.tool({ title: 'Loosen the soil', hint: 'Rub back and forth over the earth, or tap E', progress: loose });
    }
    this.plantTilt = damp(this.plantTilt, 0, 4, dt);
    const lean = left.length < this.tubers.length || this.tubers.some((t) => t.bare > 0.72) ? 1 : 0;
    this.plantGone = damp(this.plantGone, lean, 3.4, dt);
    this.plant.rotation.set(-this.plantGone * 1.35, 0.4, this.plantTilt);
    this.plant.position.set(this.plantTilt * 0.05 + this.plantGone * 0.16, 0.24 - this.plantGone * 0.02, -0.06 - this.plantGone * 0.34);
    this.moveBits(dt);
    this.writeSoil();
    if (this.leaving >= 0) {
      this.leaving += dt;
      if (this.leaving > 0.45) {
        const got = this.tubers.filter((t) => t.state === 'done').length;
        if (got) env.state.plots[this.plot.id] = { crop: null, growth: 0 };
        save(env.state);
        this.done(got, this.def.id);
        return true;
      }
    }
    return false;
  }

  dispose() {
    digHole.value.z = 0;
    this.env.crops.closeUp([]);
    for (const t of this.tubers) t.mesh.removeFromParent();
    for (const h of this.reveal?.halves ?? []) this.env.scene.remove(h);
    this.env.scene.remove(this.root);
    this.soil.geometry.dispose();
    this.env.accent.intensity = 0;
    this.env.ui.tool(null);
    this.env.cook.pose = 'free';
    this.env.refreshCrops();
  }
}

/** Set a seed potato in the ground and pat the earth down over it. */
export class Plant implements Activity {
  private root = new THREE.Group();
  private seed: THREE.Mesh;
  private heap: THREE.Mesh;
  private t = 0;
  private pats = 0;
  private patAt = -9;
  private end = -1;

  constructor(private env: Env, private plot: PlotPos, id: string, private done: () => void) {
    const def = tuber(id)!;
    this.root.position.set(plot.x, plot.y, plot.z);
    const s = bedSurface(plot.bed, plot.x, sAt(plot.x, plot.z));
    this.seed = tuberMesh(def, 0.8);
    this.seed.scale.setScalar(0.8);
    const g = new THREE.SphereGeometry(0.24, 24, 12, 0, TAU, 0, Math.PI / 2);
    const col = new Float32Array(g.attributes.position!.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([0.22, 0.12, 0.062], i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.heap = new THREE.Mesh(g, soilMat);
    this.heap.receiveShadow = true;
    this.heap.position.y = s - 0.05;
    this.heap.scale.set(1.35, 0.12, 1.35);
    this.root.add(this.seed, this.heap);
    env.scene.add(this.root);
    env.rig.to({ pos: new THREE.Vector3(plot.x + 0.3, plot.y + 1.6, plot.z + 1.75), look: new THREE.Vector3(plot.x - 0.16, plot.y + 0.3, plot.z - 0.05), fov: 42 }, 0.9);
    env.cook.root.position.set(plot.x - 0.72, plot.y + 0.06, plot.z - 0.16);
    env.cook.root.rotation.y = Math.PI / 2;
    env.cook.pose = 'pet';
    this.surface = s;
  }
  private surface: number;

  update(dt: number): boolean {
    const env = this.env;
    this.t += dt;
    const drop = clamp((this.t - 0.5) / 0.7);
    this.seed.position.y = this.surface + 0.42 * (1 - drop * drop) - 0.02;
    this.seed.rotation.y = this.t * 1.4;
    this.seed.visible = this.pats < 2;
    if (this.end < 0 && drop >= 1) {
      env.ui.tool({ title: 'Tuck it in', hint: 'Pat the soil three times: click, or tap E', progress: this.pats / 3 });
      const auto = this.t - Math.max(1.2, this.patAt) > 2.6;
      if (env.input.pointer.pressed || env.input.use('KeyE', 'Space', 'Enter') || auto) {
        this.pats++;
        this.patAt = this.t;
        env.play('plant');
        env.par.burst(9, () => ({ pos: this.root.position.clone().setY(this.plot.y + this.surface + 0.08), spread: 0.16, size: 0.02, kind: 1, alpha: 1, life: 0.6, gravity: 4, color: 0x7a4c30, vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.6, (Math.random() - 0.5) * 0.8) }));
        if (this.pats >= 3) {
          this.end = 0;
          env.ui.tool(null);
        }
      }
    }
    const goal = [0.12, 0.42, 0.62, 0.52][this.pats]!;
    const press = Math.exp(-(this.t - this.patAt) * 7) * 0.22;
    this.heap.scale.y = damp(this.heap.scale.y, goal - press, 12, dt);
    this.heap.scale.x = this.heap.scale.z = 1.35 + press * 0.7;
    if (this.end >= 0) {
      this.end += dt;
      if (this.end > 0.6) {
        this.done();
        return true;
      }
    }
    return false;
  }
  dispose() {
    this.env.scene.remove(this.root);
    this.heap.geometry.dispose();
    this.env.cook.pose = 'free';
    this.env.ui.tool(null);
  }
}
