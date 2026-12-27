import * as THREE from 'three';
import { clamp, damp, lerp, noise2, TAU } from '../core/math';
import { at, beam, blob, lathe as turn, merge, paint, softBox } from '../world/geo';
import { surf, TEXTILE, textileTexture } from '../world/materials';

export type Pose = 'free' | 'kneel' | 'carry' | 'sit' | 'work' | 'cheer' | 'pet';

const SKIN = 0xbd7a4e;
/** Garment profiles read top to bottom; the lathe wants them the other way up. */
const lathe = (p: [number, number][], seg: number) => turn([...p].reverse(), seg);
const HAIR = 0x1d1416;

/** The player: a small, sturdy cook in a montera hat, with a carrying cloth that fills as you harvest. */
export class Cook {
  readonly root = new THREE.Group();
  readonly hand = new THREE.Group();
  pose: Pose = 'free';
  /** 0..1 fullness of the bundle on her back. */
  load = 0;
  private body = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private skirt: THREE.Mesh;
  private bundle: THREE.Mesh;
  private arms: { sh: THREE.Group; el: THREE.Group }[] = [];
  private legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  private braids: THREE.Group[] = [];
  private lids: THREE.Mesh[] = [];
  private phase = 0;
  private stride = 0;
  private hoe: THREE.Group;
  private k = { kneel: 0, carry: 0, sit: 0, work: 0, cheer: 0, pet: 0 };
  private blink = 2;
  digSwing = 0;

  constructor() {
    const cloth = (seed: number, sx = 1, sy = 1) => {
      const t = textileTexture(seed);
      t.repeat.set(sx, sy);
      return surf({ kind: 'cloth', color: 0xffffff, map: t, bump: 0.7, scale: 2, space: 'object', side: THREE.DoubleSide });
    };
    const plain = surf({ kind: 'plain', color: 0xffffff, vertexColors: true, roughness: 0.85 });
    const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.62 });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      parent.add(o);
      return o;
    };
    this.root.add(this.body);
    this.body.add(this.torso);
    this.torso.position.y = 0.62;

    const skirtG = lathe([[0.175, 0.22], [0.2, 0.12], [0.27, -0.05], [0.335, -0.27], [0.345, -0.33], [0.32, -0.32]], 32);
    const sp = skirtG.attributes.position!;
    for (let i = 0; i < sp.count; i++) {
      const a = Math.atan2(sp.getZ(i), sp.getX(i));
      const d = clamp((0.2 - sp.getY(i)) / 0.5);
      const k = 1 + Math.sin(a * 11) * 0.045 * d;
      sp.setXYZ(i, sp.getX(i) * k, sp.getY(i), sp.getZ(i) * k);
    }
    skirtG.computeVertexNormals();
    this.skirt = mesh(paint(skirtG, 0x7c1f35, 0.2), plain, this.torso);
    const hem = lathe([[0.302, -0.17], [0.338, -0.255], [0.351, -0.325]], 32);
    mesh(hem, cloth(15, 5, 0.35), this.torso);

    mesh(paint(lathe([[0.02, 0.6], [0.1, 0.585], [0.185, 0.5], [0.205, 0.34], [0.185, 0.2], [0.18, 0.14]], 24), 0x2b6f75, 0.15), plain, this.torso);
    const apron = new THREE.PlaneGeometry(0.34, 0.52, 10, 10);
    const ap = apron.attributes.position!;
    for (let i = 0; i < ap.count; i++) {
      const x = ap.getX(i);
      const y = ap.getY(i);
      const d = clamp(0.5 - y / 0.52);
      const r = lerp(0.192, 0.34, d) + 0.012;
      const a = x / 0.24;
      ap.setXYZ(i, Math.sin(a) * r, y + 0.02, Math.cos(a) * r);
    }
    apron.computeVertexNormals();
    mesh(paint(apron, 0xeadfc4, 0.12), surf({ kind: 'plain', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }), this.torso);
    mesh(at(new THREE.PlaneGeometry(0.19, 0.12, 6, 1), 0, 0, 0), cloth(37, 1, 0.4), this.torso).position.set(0, -0.02, 0.335);

    // Lliclla: shoulder cloth with a pin, and the bundle it carries.
    const shawl = lathe([[0.085, 0.605], [0.15, 0.585], [0.225, 0.5], [0.27, 0.36], [0.285, 0.29]], 30);
    const wp = shawl.attributes.position!;
    for (let i = 0; i < wp.count; i++) {
      const a = Math.atan2(wp.getX(i), wp.getZ(i));
      const front = Math.max(0, Math.cos(a));
      const low = clamp((0.6 - wp.getY(i)) / 0.3);
      wp.setY(i, wp.getY(i) + low * (front * 0.05 - (1 - front) * 0.06) + Math.sin(a * 9) * 0.008 * low);
    }
    shawl.computeVertexNormals();
    mesh(shawl, cloth(52, 3, 0.7), this.torso);
    mesh(paint(at(new THREE.SphereGeometry(0.024, 10, 8), 0, 0.535, 0.2), 0xe0a63a), new THREE.MeshStandardMaterial({ color: 0xe0a63a, metalness: 0.7, roughness: 0.3 }), this.torso);
    this.bundle = mesh(blob(0.2, 3, 0.12, 1.6, 4), cloth(11, 1.5, 1.5), this.torso);
    this.bundle.position.set(0, 0.4, -0.24);

    this.head.position.set(0, 0.6, 0);
    this.torso.add(this.head);
    mesh(at(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 12), 0, 0.02, 0), skin, this.head);
    const face = new THREE.SphereGeometry(0.185, 28, 22);
    const fp = face.attributes.position!;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i);
      const y = fp.getY(i);
      const z = fp.getZ(i);
      const cheek = Math.exp(-((y + 0.06) ** 2) * 180) * 0.014;
      fp.setXYZ(i, x * (1.02 + cheek * 3), y * 0.98, z * 0.95 + (z > 0 ? cheek : 0));
    }
    face.computeVertexNormals();
    const headY = 0.2;
    mesh(at(face, 0, headY, 0.01), skin, this.head);
    mesh(at(blob(0.026, 2, 0.04), 0, headY - 0.025, 0.192, 0, 0, 0, [0.95, 0.85, 0.8]), skin, this.head);
    const blush = new THREE.MeshStandardMaterial({ color: 0xd8563f, roughness: 0.8, transparent: true, opacity: 0.6 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x160d0e, roughness: 0.25 });
    for (const s of [-1, 1]) {
      mesh(at(new THREE.SphereGeometry(0.026, 16, 12), s * 0.07, headY + 0.008, 0.166, 0, 0, 0, [0.86, 1.28, 0.5]), ink, this.head).castShadow = false;
      mesh(at(new THREE.SphereGeometry(0.0075, 8, 8), s * 0.07 + 0.008, headY + 0.02, 0.1785), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x777777 }), this.head).castShadow = false;
      const lid = mesh(at(new THREE.SphereGeometry(0.03, 10, 8), 0, 0, 0, 0, 0, 0, [1, 1.2, 0.55]), skin, this.head);
      lid.position.set(s * 0.07, headY + 0.008, 0.169);
      lid.visible = false;
      lid.castShadow = false;
      this.lids.push(lid);
      mesh(at(new THREE.SphereGeometry(0.034, 10, 8), s * 0.108, headY - 0.045, 0.14, s * 0.6, 0, 0, [1, 0.75, 0.3]), blush, this.head).castShadow = false;
      mesh(paint(beam(new THREE.Vector3(s * 0.046, headY + 0.066, 0.174), new THREE.Vector3(s * 0.098, headY + 0.056, 0.155), 0.006, 0.0035, { sides: 5 }), HAIR), plain, this.head);
      mesh(at(new THREE.SphereGeometry(0.036, 10, 8), s * 0.186, headY - 0.01, 0.0, 0, 0, 0, [0.5, 1, 0.8]), skin, this.head);
    }
    const smile = new THREE.TorusGeometry(0.038, 0.0055, 6, 18, Math.PI * 0.72);
    mesh(at(smile, 0, headY - 0.05, 0.181, 0, 0.16, Math.PI + Math.PI * 0.14), new THREE.MeshStandardMaterial({ color: 0x7a2f2a, roughness: 0.6 }), this.head).castShadow = false;

    const hair = new THREE.SphereGeometry(0.196, 26, 18, 0, TAU, 0, Math.PI * 0.62);
    const hp = hair.attributes.position!;
    for (let i = 0; i < hp.count; i++) if (hp.getZ(i) > 0.05 && hp.getY(i) < 0.1) hp.setXYZ(i, hp.getX(i) * 0.97, Math.max(hp.getY(i), 0.075), hp.getZ(i) * 0.93);
    hair.computeVertexNormals();
    mesh(paint(at(hair, 0, headY + 0.004, -0.008, 0, -0.12), HAIR, 0.3), plain, this.head);
    for (const s of [-1, 1]) {
      const br = new THREE.Group();
      br.position.set(s * 0.13, headY - 0.06, -0.09);
      this.head.add(br);
      const parts: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 8; k++) parts.push(paint(at(new THREE.SphereGeometry(0.036 - k * 0.0018, 9, 7), (k % 2 ? 0.009 : -0.009) + s * 0.012 * Math.sin(k * 0.4), -k * 0.05, -0.015 - k * 0.004, 0, 0, (k % 2 ? 1 : -1) * 0.5, [1, 1.05, 0.85]), HAIR, 0.3));
      parts.push(paint(at(new THREE.CylinderGeometry(0.026, 0.022, 0.03, 8), 0, -0.405, -0.045), TEXTILE.magenta));
      parts.push(paint(at(new THREE.ConeGeometry(0.03, 0.08, 8), 0, -0.455, -0.045), HAIR));
      mesh(merge(parts), plain, br);
      this.braids.push(br);
    }
    // Montera: a shallow round hat with a fringed, woven brim.
    const hat = new THREE.Group();
    hat.position.set(0, headY + 0.135, -0.005);
    hat.rotation.x = -0.05;
    this.head.add(hat);
    const crown = lathe([[0.005, 0.12], [0.1, 0.115], [0.16, 0.075], [0.175, 0.01], [0.15, -0.01]], 30);
    mesh(paint(crown, 0x8f1b30, 0.2), plain, hat);
    const brim = lathe([[0.13, 0.012], [0.2, 0.02], [0.3, 0.052], [0.318, 0.06], [0.312, 0.048], [0.2, 0.004], [0.13, -0.002]], 36);
    mesh(paint(brim, 0x2b1a24, 0.1), plain, hat);
    const band = lathe([[0.214, 0.031], [0.255, 0.043], [0.302, 0.061]], 36);
    mesh(band, cloth(23, 6, 0.4), hat);
    const fringe: THREE.BufferGeometry[] = [];
    const pal = [TEXTILE.red, TEXTILE.marigold, TEXTILE.magenta, TEXTILE.turquoise, TEXTILE.cream];
    for (let i = 0; i < 54; i++) {
      const a = (i / 54) * TAU;
      fringe.push(paint(at(new THREE.ConeGeometry(0.0125, 0.055 + noise2(i, 3) * 0.02, 5), Math.cos(a) * 0.313, 0.03, Math.sin(a) * 0.313, 0, Math.PI), pal[i % 5]!, 0.1));
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      fringe.push(paint(at(new THREE.SphereGeometry(0.019, 7, 6), Math.cos(a) * 0.171, 0.036, Math.sin(a) * 0.171), pal[(i + 1) % 5]!));
    }
    for (let i = 0; i < 6; i++) fringe.push(paint(at(blob(0.024, 1, 0.1), 0.15 + Math.cos(i) * 0.024, 0.075 + (i % 2) * 0.02, 0.09 + Math.sin(i) * 0.024), i % 2 ? TEXTILE.marigold : '#ff7a59'));
    mesh(merge(fringe), plain, hat);

    for (const s of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(s * 0.195, 0.5, 0);
      this.torso.add(sh);
      mesh(paint(lathe([[0.005, 0.03], [0.055, 0.01], [0.062, -0.09], [0.056, -0.2], [0.005, -0.23]], 14), 0x2b6f75, 0.15), plain, sh);
      const el = new THREE.Group();
      el.position.set(0, -0.2, 0);
      sh.add(el);
      mesh(paint(lathe([[0.005, 0.03], [0.055, 0.01], [0.058, -0.1], [0.064, -0.135], [0.04, -0.14]], 14), 0x2b6f75, 0.15), plain, el);
      mesh(paint(lathe([[0.063, -0.105], [0.067, -0.12], [0.066, -0.14]], 14), TEXTILE.marigold), plain, el);
      mesh(at(blob(0.047, 2, 0.05), 0, -0.18, 0.004, 0, 0, 0, [0.85, 1.15, 0.95]), skin, el);
      mesh(at(new THREE.SphereGeometry(0.02, 8, 6), -s * 0.036, -0.165, 0.02, 0, 0, 0, [0.8, 1.4, 0.9]), skin, el);
      this.arms.push({ sh, el });
    }
    this.hand.position.set(0, -0.19, 0.02);
    this.arms[1]!.el.add(this.hand);

    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(s * 0.1, 0.52, 0);
      this.body.add(hip);
      mesh(paint(lathe([[0.005, 0.04], [0.07, 0], [0.062, -0.2], [0.005, -0.24]], 12), 0x2a2030), plain, hip);
      const knee = new THREE.Group();
      knee.position.y = -0.22;
      hip.add(knee);
      mesh(paint(lathe([[0.005, 0.03], [0.056, 0], [0.058, -0.1], [0.045, -0.24], [0.005, -0.26]], 12), 0x2a2030), plain, knee);
      mesh(paint(lathe([[0.058, -0.13], [0.057, -0.17], [0.052, -0.2]], 12), TEXTILE.turquoise), plain, knee);
      mesh(at(blob(0.058, 2, 0.04), 0, -0.255, 0.035, 0, 0, 0, [0.95, 0.65, 1.55]), skin, knee);
      mesh(paint(merge([at(softBox(0.125, 0.03, 0.22, 0.3, 3), 0, -0.287, 0.035), at(softBox(0.13, 0.02, 0.03, 0.4, 2), 0, -0.222, 0.075), at(softBox(0.12, 0.05, 0.025, 0.4, 2), 0, -0.235, -0.03)]), 0x4a2b1b), plain, knee);
      this.legs.push({ hip, knee });
    }

    this.hoe = new THREE.Group();
    mesh(paint(beam(new THREE.Vector3(0, -0.12, -0.1), new THREE.Vector3(0, 0.1, 0.62), 0.017, 0.015, { seed: 3 }), 0x9a6f45), plain, this.hoe);
    mesh(at(softBox(0.12, 0.17, 0.014, 0.25, 3), 0, 0.03, 0.64, 0, 0.35), new THREE.MeshStandardMaterial({ color: 0x5f6066, metalness: 0.75, roughness: 0.4 }), this.hoe);
    this.hoe.visible = false;
    this.hand.add(this.hoe);
  }

  update(dt: number, speed: number, time: number, onStairs: boolean) {
    for (const k of Object.keys(this.k) as (keyof typeof this.k)[]) this.k[k] = damp(this.k[k], this.pose === k ? 1 : 0, 8, dt);
    const { kneel, carry, sit, work, cheer, pet } = this.k;
    this.stride = damp(this.stride, clamp(speed / 3.4), 10, dt);
    this.phase += dt * speed * (onStairs ? 3.3 : 2.9);
    const w = this.stride;
    const p = this.phase;
    const sw = Math.sin(p);
    const breathe = Math.sin(time * 1.9) * 0.008;
    const down = kneel * 0.26 + sit * 0.12 + pet * 0.18;
    this.body.position.y = Math.abs(Math.cos(p)) * 0.045 * w - down;
    this.body.rotation.z = sw * 0.035 * w;
    this.torso.rotation.x = 0.07 * w + kneel * 0.45 + work * 0.16 + pet * 0.4 + breathe;
    this.torso.rotation.y = sw * 0.09 * w;
    this.torso.position.y = 0.62 + breathe;
    this.head.rotation.x = -this.torso.rotation.x * 0.55 + kneel * 0.1 + work * 0.28;
    this.head.rotation.y = (noise2(time * 0.35, 4) - 0.5) * 0.9 * (1 - w) * (1 - kneel) * (1 - work) - sw * 0.05 * w;
    this.head.rotation.z = Math.sin(time * 0.7) * 0.02;
    this.legs.forEach((l, i) => {
      const s = i ? -1 : 1;
      const q = Math.sin(p + (i ? Math.PI : 0));
      l.hip.rotation.x = -q * 0.62 * w - kneel * (i ? 1.35 : 0.2) - sit * 1.45 - pet * (i ? 1.2 : 0.2);
      l.knee.rotation.x = Math.max(0, Math.cos(p + (i ? Math.PI : 0))) * 0.85 * w + kneel * (i ? 1.5 : 1.5) + sit * 1.45 + pet * 1.3;
      void s;
    });
    this.skirt.scale.set(1 + w * 0.03, 1, 1 + Math.abs(sw) * 0.09 * w + sit * 0.15 + kneel * 0.1);
    const dig = kneel * (0.5 + 0.5 * Math.sin(this.digSwing));
    this.arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      const q = Math.sin(p + (i ? 0 : Math.PI));
      a.sh.rotation.x = -q * 0.55 * w * (1 - carry) - carry * 0.95 - kneel * (0.85 + dig * 0.55) - work * (0.95 + Math.sin(time * 5 + i) * 0.05) - cheer * 2.6 - pet * (i ? 1.2 + Math.sin(time * 5) * 0.15 : 0.2) - sit * 0.5;
      a.sh.rotation.z = s * (0.14 + w * 0.05 - carry * 0.22 - kneel * 0.1 + cheer * 0.35 - work * 0.2);
      a.el.rotation.x = -0.25 - 0.35 * w * (1 - carry) - carry * 0.75 - kneel * 0.55 - work * 0.7 - sit * 0.6;
      a.el.rotation.z = -s * (carry * 0.25 + kneel * 0.2);
    });
    this.braids.forEach((b, i) => {
      b.rotation.x = -0.05 + this.torso.rotation.x * 0.6 - Math.abs(sw) * 0.16 * w;
      b.rotation.z = (i ? -1 : 1) * -0.06 + Math.sin(time * 1.6 + i) * 0.02 + sw * 0.08 * w;
    });
    const f = 0.35 + this.load * 0.75;
    const sc = damp(this.bundle.scale.x, f, 6, dt);
    this.bundle.scale.set(sc, sc * 0.95, sc * 0.85);
    this.bundle.position.z = -0.15 - sc * 0.12;
    this.hoe.visible = kneel > 0.4;
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 1.6 + Math.random() * 3.5;
    for (const l of this.lids) l.visible = this.blink < 0;
  }
}
