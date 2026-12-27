import * as THREE from 'three';
import { tuber, type StepKind, type Tuber } from '../content';
import { angleDelta, clamp, damp, easeInOut, rng, TAU } from '../core/math';
import { K, KITCHEN } from '../world/layout';
import { noiseTex, type Broth } from '../world/materials';
import { freshMat, skinMat, tuberGeo } from '../world/tubers';
import { chip, dishModel, knifeModel, showStages, slice, spoonModel, type Plated, type Recipe } from './dishes';
import type { Activity, Env } from './env';

const P = (x: number, y: number, z: number) => new THREE.Vector3(KITCHEN.x + x, KITCHEN.y + y, KITCHEN.z + z);
const BOARD = P(K.boardX, K.counterY + 0.045, K.counterZ - 0.08);
const PLATE = P(0.36, K.counterY, K.counterZ - 0.1);
const POT = P(K.potX, K.counterY + 0.37, K.counterZ - 0.05);
const CUP = P(K.cupX, K.counterY + 0.012, K.counterZ - 0.1);
const TRAY = P(K.oven.x, K.deck + 0.78, K.oven.z + 0.42);
const TITLES: Record<StepKind, [string, string]> = {
  peel: ['Peel', 'Rub along the skin, or tap E'],
  chop: ['Chop', 'Click where you want each cut, or tap E'],
  stir: ['Stir', 'Draw slow circles in the pot, or hold E'],
  oven: ['Into the oven', 'Push the tray in toward the fire, or tap E'],
  plate: ['Plate it', 'Click to add each part, or tap E'],
  pour: ['Pour', 'Hold to pour, let go when it looks right'],
};

interface Step {
  kind: StepKind;
  update(dt: number): boolean;
  dispose(): void;
}

/** Hands-on cooking at the counter. Every step waits for the player and none can go wrong. */
export class Cooking implements Activity {
  private i = -1;
  private step: Step | null = null;
  private ray = new THREE.Raycaster();
  private hold = 0;
  private root = new THREE.Group();
  private potBits: THREE.Mesh[] = [];
  private potSpin = 0;
  private potColor = new THREE.Color(0xc98a2e);
  private potMix = 0;
  private plated: Plated;
  /** Vapour catches the lamps over the counter, so it stays warm and visible after dark. */
  private steam = new THREE.Color();

  constructor(private env: Env, private recipe: Recipe, private done: () => void) {
    env.scene.add(this.root);
    env.cook.root.visible = false;
    this.plated = dishModel(recipe);
    this.plated.root.visible = false;
    this.root.add(this.plated.root);
    env.accent.color.set(0xffd9a4);
    this.next();
  }

  private get roots(): Tuber[] {
    const t = this.recipe.parts.map(tuber).filter((x): x is Tuber => !!x);
    return t.length ? t : [tuber('amarilla')!];
  }

  private aim(target: THREE.Vector3, back = 0.86, up = 0.72, tilt = 0.1, side = 0, fov = 38) {
    this.env.rig.to({ pos: target.clone().add(new THREE.Vector3(side, up, -back)), look: target.clone().add(new THREE.Vector3(0, 0.02, tilt)), fov }, 1.0);
  }

  private pointerRay() {
    const p = this.env.input.pointer;
    this.ray.setFromCamera(new THREE.Vector2((p.x / innerWidth) * 2 - 1, -(p.y / innerHeight) * 2 + 1), this.env.rig.camera);
    return this.ray;
  }
  private onPlane(y: number): THREE.Vector3 | null {
    return this.pointerRay().ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  }
  private get tap(): boolean {
    return this.env.input.use('KeyE', 'Space', 'Enter');
  }
  private get keyHeld(): boolean {
    const h = this.env.input.held;
    return h.has('KeyE') || h.has('Space');
  }
  private say(kind: StepKind, progress?: number, hint?: string, title?: string) {
    const [t, h] = TITLES[kind];
    this.env.ui.tool({ title: title ?? t, hint: hint ?? h, progress });
  }

  private next() {
    this.step?.dispose();
    this.i++;
    const kind = this.recipe.steps[this.i];
    this.hold = 0;
    if (!kind) {
      this.step = null;
      return;
    }
    this.step = { peel: () => this.peel(), chop: () => this.chop(), stir: () => this.stir(), oven: () => this.oven(), plate: () => this.plate(), pour: () => this.pour() }[kind]();
  }

  // Peel: the skin is a mask painted away where the hand passes.
  private peel(): Step {
    const env = this.env;
    const t = this.roots[0]!;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 128);
    const mask = new THREE.CanvasTexture(c);
    mask.wrapT = THREE.RepeatWrapping;
    const flesh = new THREE.Color(t.flesh);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uMask = { value: mask };
      s.uniforms.uFlesh = { value: flesh };
      s.uniforms.uNoise = { value: noiseTex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = uv;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vM; uniform sampler2D uMask, uNoise; uniform vec3 uFlesh; float pk;')
        .replace('#include <color_fragment>', `#include <color_fragment>\n float nn = texture2D(uNoise, vM * vec2(3.0, 2.0)).b; float mm = texture2D(uMask, vM).r; pk = smoothstep(0.35, 0.55, mm + (nn - 0.5) * 0.3);
          diffuseColor.rgb *= 0.8 + nn * 0.4; vec3 fl = uFlesh * (0.9 + nn * 0.18); fl *= 1.0 - smoothstep(0.30, 0.42, mm) * (1.0 - smoothstep(0.55, 0.8, mm)) * 0.12; diffuseColor.rgb = mix(diffuseColor.rgb, fl, pk);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.72, 0.36, pk);');
    };
    const mesh = new THREE.Mesh(tuberGeo(t, 0, 1, 1.4), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    const scale = Math.min(1.35, 0.27 / t.shape.len);
    mesh.scale.setScalar(scale);
    const at = BOARD.clone().add(new THREE.Vector3(0, t.shape.h * 0.5 * scale + 0.03, 0));
    mesh.position.copy(at);
    this.root.add(mesh);
    const others = this.roots.slice(1).map((o, k) => {
      const m = slice(o, 0, 1, 0.8);
      m.position.copy(BOARD).add(new THREE.Vector3(-0.25 + k * 0.5, 0.04, 0.22));
      m.rotation.y = 0.6 + k;
      this.root.add(m);
      return m;
    });
    this.aim(at, 0.6, 0.5, 0.12, 0.06, 36);
    const cells = new Uint8Array(24 * 12);
    let count = 0;
    let lastUv: THREE.Vector2 | null = null;
    let spin = 0;
    let spinTo = 0;
    let finish = 0;
    let key = 0;
    const strips: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = [];
    const stripMat = new THREE.MeshStandardMaterial({ color: t.skin, roughness: 0.8, side: THREE.DoubleSide });
    const paintAt = (u: number, v: number, w = 13) => {
      g.fillStyle = 'rgba(255,255,255,0.85)';
      for (const o of [-1, 0, 1]) {
        g.beginPath();
        g.ellipse(u * 256, (1 - v + o) * 128, w * 1.5, w, 0, 0, TAU);
        g.fill();
      }
      mask.needsUpdate = true;
      for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) {
        const cu = Math.floor(u * 24 + a * 0.8);
        const cv = (Math.floor(v * 12 + b * 0.9) + 12) % 12;
        if (cu < 0 || cu > 23) continue;
        const k = cv * 24 + cu;
        if (!cells[k]) {
          cells[k] = 1;
          count++;
        }
      }
    };
    const strip = (p: THREE.Vector3) => {
      const sg = new THREE.PlaneGeometry(0.075, 0.02, 10, 1);
      const sp = sg.attributes.position!;
      for (let i = 0; i < sp.count; i++) {
        const a = (sp.getX(i) / 0.075 + 0.5) * 4.2;
        sp.setXYZ(i, Math.sin(a) * 0.016, Math.cos(a) * 0.016, sp.getY(i) + a * 0.003);
      }
      sg.computeVertexNormals();
      const m = new THREE.Mesh(sg, stripMat);
      m.position.copy(p);
      m.castShadow = true;
      this.root.add(m);
      strips.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.55, -0.15 - Math.random() * 0.25), t: 0 });
      env.play('peel');
    };
    let since = 0;
    return {
      kind: 'peel',
      update: (dt) => {
        const inp = env.input;
        spin = damp(spin, spinTo, 7, dt);
        mesh.rotation.set(spin, 0.1, 0);
        mesh.position.y = at.y + Math.sin(env.time * 2) * 0.002;
        const n = count / cells.length;
        if (finish) {
          finish += dt;
          spinTo += dt * 3.2;
          if (finish > 0.75) return true;
        } else {
          if (inp.pointer.down) {
            const hit = this.pointerRay().intersectObject(mesh, false)[0];
            if (hit?.uv) {
              const uv = hit.uv;
              if (lastUv) {
                const dv = Math.abs(uv.y - lastUv.y) > 0.5 ? 0 : uv.y - lastUv.y;
                const len = Math.hypot(uv.x - lastUv.x, dv);
                const steps = Math.ceil(len / 0.03);
                for (let i = 1; i <= steps; i++) paintAt(lastUv.x + ((uv.x - lastUv.x) * i) / steps, lastUv.y + (dv * i) / steps);
                since += len;
                if (since > 0.16) {
                  since = 0;
                  strip(hit.point);
                }
              }
              lastUv = uv.clone();
            } else lastUv = null;
            spinTo += dt * 1.15;
          } else lastUv = null;
          if (this.tap || key > 0) {
            key = key > 0 ? key - dt : 0.32;
            const v = ((Math.PI / 2 - spin) / TAU + 40.07) % 1;
            const u = 1 - clamp(key / 0.32);
            paintAt(0.04 + u * 0.92, v, 17);
            if (Math.random() < dt * 9) strip(mesh.position.clone().add(new THREE.Vector3((u - 0.5) * 0.2, 0.06, 0)));
            if (key <= 0) spinTo += 0.62;
          }
          if (n > 0.8) {
            finish = 0.001;
            g.fillStyle = '#fff';
            g.fillRect(0, 0, 256, 128);
            mask.needsUpdate = true;
            env.play('pluck');
          }
        }
        for (const s of strips) {
          s.t += dt;
          s.v.y -= 3.2 * dt;
          s.m.position.addScaledVector(s.v, dt);
          s.m.rotation.x += dt * 5;
          s.m.rotation.z += dt * 3;
          if (s.m.position.y < BOARD.y + 0.012) {
            s.m.position.y = BOARD.y + 0.012;
            s.v.multiplyScalar(0);
          }
        }
        this.say('peel', n / 0.8, t.id === 'qachun-waqachi' ? 'All knuckles. Take your time; that is the test' : undefined, `Peel the ${t.name.toLowerCase()}`);
        return false;
      },
      dispose: () => {
        this.root.remove(mesh, ...others, ...strips.map((s) => s.m));
        mesh.geometry.dispose();
        mask.dispose();
      },
    };
  }

  // Chop: each cut splits the tuber where the knife falls and shows its cross-section.
  private chop(): Step {
    const env = this.env;
    const t = this.roots[0]!;
    const scale = Math.min(1.3, 0.3 / t.shape.len);
    const peeled = this.recipe.steps.includes('peel');
    const holder = new THREE.Group();
    holder.position.copy(BOARD).add(new THREE.Vector3(0, t.shape.h * 0.44 * scale, 0));
    holder.scale.setScalar(scale);
    this.root.add(holder);
    const fleshSkin = new THREE.MeshStandardMaterial({ color: t.flesh, roughness: 0.45 });
    let pieces: { u0: number; u1: number; m: THREE.Mesh; x: number; tx: number; tilt: number }[] = [];
    const make = (u0: number, u1: number) => {
      const m = slice(t, u0, u1, 1.1);
      m.material = [peeled ? fleshSkin : skinMat, freshMat(t)];
      holder.add(m);
      return { u0, u1, m, x: 0, tx: 0, tilt: 0 };
    };
    pieces.push(make(0, 1));
    const knife = knifeModel();
    knife.rotation.y = Math.PI / 2;
    this.root.add(knife);
    this.aim(BOARD.clone().setY(BOARD.y + 0.05), 0.56, 0.56, 0.1, 0.1, 36);
    const want = 6;
    let drop = 0;
    let cutU = 0.5;
    let hit = false;
    let x = 0;
    let end = 0;
    const layout = () => {
      pieces.sort((a, b) => a.u0 - b.u0);
      const mid = (pieces.length - 1) / 2;
      pieces.forEach((p, i) => {
        p.tx = (i - mid) * 0.021;
      });
    };
    return {
      kind: 'chop',
      update: (dt) => {
        const inp = env.input;
        const at = this.onPlane(BOARD.y + 0.05);
        if (at && drop <= 0) x = damp(x, clamp((at.x - BOARD.x) / scale, -t.shape.len * 0.47, t.shape.len * 0.47), 18, dt);
        const cuts = pieces.length - 1;
        if (drop <= 0 && !end) {
          let go = false;
          if (inp.pointer.pressed) go = true;
          if (this.tap) {
            const big = [...pieces].sort((a, b) => b.u1 - b.u0 - (a.u1 - a.u0))[0]!;
            x = ((big.u0 + big.u1) / 2 - 0.5) * t.shape.len + big.x;
            go = true;
          }
          if (go) {
            drop = 0.26;
            hit = false;
            const p = pieces.reduce((a, b) => (Math.abs((b.u0 + b.u1) / 2 - 0.5 + b.x / t.shape.len - x / t.shape.len) < Math.abs((a.u0 + a.u1) / 2 - 0.5 + a.x / t.shape.len - x / t.shape.len) ? b : a));
            const m = 0.035;
            cutU = clamp(0.5 + (x - p.x) / t.shape.len, p.u0 + m, p.u1 - m);
            if (p.u1 - p.u0 < m * 2.2) cutU = -1;
            x = cutU > 0 ? (cutU - 0.5) * t.shape.len + p.x : x;
          }
        }
        drop = Math.max(0, drop - dt);
        const fall = drop > 0 ? Math.sin(clamp((0.26 - drop) / 0.26) * Math.PI) ** 0.7 : 0;
        const hover = holder.position.y + t.shape.h * 0.5 * scale + 0.07;
        knife.position.set(BOARD.x + x * scale, hover + Math.sin(env.time * 2.2) * 0.004 + (BOARD.y + 0.003 - hover) * fall, BOARD.z + 0.12);
        knife.rotation.z = 0;
        knife.rotation.x = 0;
        if (drop > 0 && drop < 0.14 && !hit) {
          hit = true;
          env.play('chop');
          const p = pieces.find((q) => cutU > q.u0 && cutU < q.u1);
          if (p && cutU > 0) {
            holder.remove(p.m);
            p.m.geometry.dispose();
            const a = make(p.u0, cutU);
            const b = make(cutU, p.u1);
            a.x = p.x;
            b.x = p.x;
            pieces = pieces.filter((q) => q !== p).concat(a, b);
            layout();
            env.par.burst(4, () => ({ pos: knife.position.clone(), spread: 0.03, size: 0.01, kind: 1, alpha: 0.9, life: 0.4, gravity: 3, color: t.flesh2, vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35, (Math.random() - 0.5) * 0.4) }));
          }
        }
        pieces.forEach((p, i) => {
          p.x = damp(p.x, p.tx, 12, dt);
          const lean = pieces.length > 2 ? 0.16 + (i / pieces.length) * 0.12 : 0;
          p.tilt = damp(p.tilt, lean, 8, dt);
          p.m.position.x = p.x;
          p.m.rotation.z = -p.tilt * 0.6;
          p.m.rotation.y = p.tilt * 0.5;
        });
        if (cuts >= want && !end) end = 0.001;
        if (end) {
          end += dt;
          if (end > 0.9) return true;
        }
        this.say('chop', cuts / want, undefined, `Slice the ${t.name.toLowerCase()}`);
        return false;
      },
      dispose: () => {
        this.root.remove(holder, knife);
        for (const p of pieces) p.m.geometry.dispose();
      },
    };
  }

  // Stir: circular motion carries the pieces round and blends the colour.
  private stir(): Step {
    const env = this.env;
    const spoon = spoonModel();
    this.root.add(spoon);
    const r = rng(7);
    for (let i = 0; i < 15; i++) {
      const t = this.roots[i % this.roots.length]!;
      const m = chip(t, i);
      m.scale.multiplyScalar(0.62);
      const q = 0.03 + 0.135 * Math.sqrt((i + 0.5) / 15);
      m.userData = { a: i * 2.4 + r() * 0.3, q, d: -r() * 0.5, sp: 1.25 - q * 3 + r() * 0.12, r: r() * 6 };
      this.root.add(m);
      this.potBits.push(m);
    }
    this.aim(POT, 0.52, 0.62, 0.02, -0.1, 38);
    let ang = 0;
    let turn = 0;
    let last: number | null = null;
    let end = 0;
    let t0 = 0;
    const from = this.potColor.clone();
    const to = new THREE.Color(this.recipe.look.sauce);
    const total = TAU * 5;
    env.play('sizzle');
    let stirredAt = -9;
    let soundAt = 0;
    return {
      kind: 'stir',
      update: (dt) => {
        t0 += dt;
        const inp = env.input;
        let da = 0;
        if (inp.pointer.down) {
          const at = this.onPlane(POT.y);
          if (at) {
            const a = Math.atan2(at.z - POT.z, at.x - POT.x);
            if (last !== null) da = clamp(angleDelta(last, a), -0.35, 0.35);
            last = a;
          }
        } else last = null;
        if (this.keyHeld) da = dt * 5;
        ang += da;
        turn += Math.abs(da);
        this.potSpin = damp(this.potSpin, (da / Math.max(dt, 0.001)) * 0.55, 3, dt);
        if (turn - soundAt > 1.6 && env.time - stirredAt > 0.95) {
          soundAt = turn;
          stirredAt = env.time;
          env.play('stir');
        }
        const k = clamp(turn / total);
        this.potMix = k;
        this.potColor.lerpColors(from, to, easeInOut(k));
        const q = 0.115;
        spoon.position.set(POT.x + Math.cos(ang) * q, POT.y - 0.03, POT.z + Math.sin(ang) * q);
        spoon.rotation.set(Math.sin(ang) * 0.24 - 0.1, -ang, -Math.cos(ang) * 0.24);
        if (Math.random() < dt * (3 + k * 5)) env.par.emit({ pos: POT.clone(), spread: 0.15, size: 0.12, grow: 0.2, life: 2.2, alpha: 0.13 + k * 0.04, color: this.steam, vel: new THREE.Vector3(0, 0.34, 0.03) });
        if (k >= 1 && !end) {
          end = 0.001;
          env.play('pluck');
        }
        if (end) {
          end += dt;
          if (end > 0.6) return true;
        }
        const layers = this.recipe.look.style === 'layers';
        this.say('stir', k, undefined, t0 < 0.1 ? undefined : layers ? 'Mash and fold' : this.recipe.look.style === 'rings' ? 'Work the dough' : 'Stir the pot');
        return false;
      },
      dispose: () => {
        this.root.remove(spoon);
        for (const b of this.potBits) this.root.remove(b);
        this.potBits = [];
      },
    };
  }

  // Oven: slide the tray in, watch it glow, take it out whenever.
  private oven(): Step {
    const env = this.env;
    const tray = new THREE.Group();
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.035, 26), new THREE.MeshStandardMaterial({ color: 0x4b3428, roughness: 0.8 }));
    pan.castShadow = true;
    tray.add(pan);
    const items: THREE.Object3D[] = [];
    if (this.recipe.look.style === 'roast') {
      this.roots.concat(this.roots).slice(0, 5).forEach((t, i) => {
        const m = slice(t, 0, 1, 0.8);
        m.scale.setScalar(Math.min(1, 0.16 / t.shape.len));
        m.position.set(Math.cos(i * 1.3) * 0.09, 0.055, Math.sin(i * 1.3) * 0.09);
        m.rotation.y = i * 1.1;
        items.push(m);
      });
    } else {
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.019, 10, 22), new THREE.MeshStandardMaterial({ color: 0xf0b264, roughness: 0.6 }));
        m.rotation.x = Math.PI / 2;
        m.position.set(Math.cos(i * 1.57) * 0.085, 0.038, Math.sin(i * 1.57) * 0.085);
        m.castShadow = true;
        items.push(m);
      }
    }
    tray.add(...items);
    this.root.add(tray);
    const out = TRAY.clone().add(new THREE.Vector3(0.0, 0.05, 0.86));
    const inn = TRAY.clone();
    let k = 0;
    let to = 0;
    let bake = 0;
    let state: 'in' | 'bake' | 'out' = 'in';
    env.rig.to({ pos: P(K.oven.x + 0.62, 1.62, K.oven.z + 2.25), look: P(K.oven.x + 0.02, 0.98, K.oven.z + 0.6), fov: 38 }, 1.1);
    const heat0 = env.kitchen.heat;
    return {
      kind: 'oven',
      update: (dt) => {
        const inp = env.input;
        const drag = inp.pointer.down ? -inp.pointer.dy / (innerHeight * 0.26) : 0;
        env.kitchen.heat = Math.max(env.kitchen.heat, damp(env.kitchen.heat, 1, 2, dt), heat0);
        if (state === 'in') {
          to = clamp(to + drag);
          if (this.tap) to = 1;
          if (k > 0.94) {
            state = 'bake';
            env.play('sizzle');
          }
          this.say('oven', k);
        } else if (state === 'bake') {
          bake += dt;
          to = 1;
          const ready = bake > 3.6;
          this.say('oven', clamp(bake / 3.6), ready ? 'Click, or tap E. It will not burn; nothing here does' : 'Listen to it crackle', ready ? 'Take it out when you like' : 'Baking');
          if (Math.random() < dt * 7) env.par.emit({ pos: inn.clone().add(new THREE.Vector3(0, 0.28, 0.4)), spread: 0.12, size: 0.12, grow: 0.25, life: 1.7, alpha: 0.15, color: this.steam, vel: new THREE.Vector3(0, 0.36, 0.18) });
          if (Math.random() < dt * 5) env.par.emit({ pos: inn.clone().add(new THREE.Vector3(0, 0.1, 0.3)), spread: 0.15, size: 0.012, kind: 2, life: 1.1, alpha: 1, color: 0xffa040, vel: new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.5, 0.25) });
          if (ready && (this.tap || inp.pointer.pressed)) {
            state = 'out';
            to = 0;
            env.play('serve');
          }
        } else {
          to = 0;
          if (Math.random() < dt * 14) env.par.emit({ pos: tray.position.clone(), spread: 0.12, size: 0.13, grow: 0.24, life: 1.6, alpha: 0.2, color: this.steam, vel: new THREE.Vector3(0, 0.4, 0) });
          if (k < 0.04) return true;
          this.say('oven', undefined, 'Careful, it’s hot. Not really; you have good hands', 'There');
        }
        k = damp(k, to, state === 'out' ? 3.4 : 6, dt);
        tray.position.lerpVectors(out, inn, k);
        const brown = clamp(bake / 4) * 0.42;
        for (const m of items) {
          const mats = (m as THREE.Mesh).material;
          if (!Array.isArray(mats)) (mats as THREE.MeshStandardMaterial).color.setRGB(0.87 - brown * 0.55, 0.45 - brown * 0.55, 0.127 - brown * 0.2);
          m.scale.y = m.scale.x * (1 + Math.sin(env.time * 8 + m.position.x * 40) * 0.02 * Number(state === 'bake'));
        }
        return false;
      },
      dispose: () => {
        this.root.remove(tray);
      },
    };
  }

  private plate(): Step {
    const env = this.env;
    const p = this.plated;
    p.root.visible = true;
    p.root.position.copy(PLATE);
    p.root.scale.setScalar(1.08);
    showStages(p, 0, 9);
    this.aim(PLATE, 0.54, 0.46, 0.08, -0.08, 36);
    let n = 0;
    let t = 9;
    let end = 0;
    return {
      kind: 'plate',
      update: (dt) => {
        t += dt;
        const max = p.stages.length;
        if (!end && t > 0.3 && (env.input.pointer.pressed || this.tap)) {
          n++;
          t = 0;
          env.play(n === max ? 'pluck' : 'plant');
          if (n === max) end = 0.001;
        }
        showStages(p, n, t);
        if (n && Math.random() < dt * 7) env.par.emit({ pos: PLATE.clone().add(new THREE.Vector3(0, 0.12, 0.02)), spread: 0.09, size: 0.08, grow: 0.15, life: 2.0, alpha: 0.17, color: this.steam, vel: new THREE.Vector3(0, 0.24, 0) });
        if (end) {
          end += dt;
          p.root.rotation.y = damp(p.root.rotation.y, 0.5, 2, dt);
          env.ui.tool({ title: this.recipe.name, hint: 'Smells like someone should eat it' });
          return end > 2.1;
        }
        this.say('plate', n / max);
        return false;
      },
      dispose: () => {
        p.root.visible = false;
      },
    };
  }

  private pour(): Step {
    const env = this.env;
    const p = this.plated;
    p.root.visible = true;
    p.root.position.copy(CUP);
    p.root.scale.setScalar(1.15);
    const pot = new THREE.Group();
    const clay = new THREE.MeshStandardMaterial({ color: 0xa5532d, roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.12, 28, 20), clay);
    body.scale.y = 0.85;
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.05, 18, 10), clay);
    lid.position.y = 0.1;
    lid.scale.y = 0.5;
    const spout = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.09, -0.01, 0), new THREE.Vector3(-0.16, 0.03, 0), new THREE.Vector3(-0.2, 0.1, 0)]), 12, 0.017, 10), clay);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 24, Math.PI), new THREE.MeshStandardMaterial({ color: 0x6b3f22, roughness: 0.7 }));
    handle.position.y = 0.06;
    for (const m of [body, lid, spout, handle]) m.castShadow = true;
    pot.add(body, lid, spout, handle);
    this.root.add(pot);
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0055, 1, 10, 1, true), new THREE.MeshStandardMaterial({ color: this.recipe.look.sauce, roughness: 0.1, transparent: true, opacity: 0.88 }));
    this.root.add(stream);
    this.aim(CUP.clone().setY(CUP.y + 0.12), 0.66, 0.34, 0.0, -0.08, 38);
    let level = 0;
    let tilt = 0;
    let end = 0;
    let snd = 0;
    return {
      kind: 'pour',
      update: (dt) => {
        const holding = !end && (env.input.pointer.down || this.keyHeld);
        tilt = damp(tilt, holding ? 1 : 0, 5, dt);
        const flow = clamp((tilt - 0.55) / 0.4);
        level = clamp(level + flow * dt * 0.36);
        pot.position.set(CUP.x + 0.2 + (1 - tilt) * 0.05, CUP.y + 0.29 + (1 - tilt) * 0.03 + Math.sin(env.time * 2) * 0.003, CUP.z);
        pot.rotation.z = tilt * 0.72;
        const tip = new THREE.Vector3(-0.2, 0.1, 0).applyMatrix4(pot.matrixWorld.compose(pot.position, pot.quaternion, pot.scale));
        const liq = p.liquid!;
        liq.position.y = 0.03 + level * 0.075;
        liq.scale.setScalar(0.66 + level * 0.38);
        const bottom = CUP.y + liq.position.y * 1.15;
        stream.visible = flow > 0.02;
        stream.scale.set(0.4 + flow, Math.max(0.01, tip.y - bottom), 0.4 + flow);
        stream.position.set(tip.x - 0.006, (tip.y + bottom) / 2, tip.z);
        snd -= dt;
        if (flow > 0.1 && snd < 0) {
          snd = 0.55;
          env.play('pour');
        }
        if (Math.random() < dt * (2 + level * 9)) env.par.emit({ pos: CUP.clone().setY(bottom + 0.03), spread: 0.035, size: 0.07, grow: 0.15, life: 2, alpha: 0.2, color: this.steam, vel: new THREE.Vector3(0, 0.21, 0) });
        if (!end && (level >= 1 || (level > 0.62 && !holding && tilt < 0.1))) end = 0.001;
        if (end) {
          end += dt;
          env.ui.tool({ title: this.recipe.name, hint: level > 0.97 ? 'Generous' : 'Just enough' });
          return end > 1.7;
        }
        this.say('pour', level);
        return false;
      },
      dispose: () => {
        p.root.visible = false;
        this.root.remove(pot, stream);
      },
    };
  }

  update(dt: number): boolean {
    const env = this.env;
    const cam = env.rig.camera.position;
    this.steam.setRGB(1 + env.night * 5.5, 1 + env.night * 3.2, 1 + env.night * 0.5);
    env.accent.position.set(cam.x - 0.25, cam.y + 0.35, cam.z + 0.3);
    env.accent.intensity = damp(env.accent.intensity, 0.35 + env.night * 0.3, 4, dt);
    this.potSpin = damp(this.potSpin, 0, 0.8, dt);
    this.potBits.forEach((b, i) => {
      const u = b.userData as { a: number; q: number; d: number; sp: number; r: number };
      u.d = Math.min(0, u.d + dt * 0.8);
      u.a += this.potSpin * u.sp * dt;
      b.position.set(POT.x + Math.cos(u.a) * u.q, POT.y + (u.d < 0 ? -u.d * 0.9 : 0.003 + (i % 3) * 0.0025 + Math.sin(env.time * 2.2 + i * 1.7) * 0.002 - this.potMix * 0.003), POT.z + Math.sin(u.a) * u.q);
      b.rotation.set(Math.sin(env.time * 1.4 + i) * 0.07 + (i % 3 - 1) * 0.1, u.r - u.a, 0.08 + (u.d < 0 ? u.d * 6 : 0));
    });
    const broth = env.kitchen.potLiquid.material as Broth;
    broth.color.copy(this.potColor);
    broth.userData.spin.value -= this.potSpin * 0.9 * dt;
    if (this.hold > 0) this.hold -= dt;
    if (!this.step) {
      this.done();
      return true;
    }
    if (this.step.update(dt)) this.next();
    return false;
  }

  dispose() {
    this.step?.dispose();
    this.env.scene.remove(this.root);
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.env.accent.intensity = 0;
    this.env.cook.root.visible = true;
    this.env.ui.tool(null);
  }
}
