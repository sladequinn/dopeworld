import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math';
import { setSlot, Slot } from './atmosphere';

interface Key {
  h: number;
  top: number;
  mid: number;
  hor: number;
  sun: number;
  sunI: number;
  sky: number;
  gnd: number;
  hemi: number;
  far: number;
  farD: number;
  mist: number;
  mistD: number;
  mistTop: number;
  fall: number;
  roll: number;
  glowI: number;
  exp: number;
  cloudLit: number;
  cloudShade: number;
}

const NIGHT: Omit<Key, 'h'> = {
  top: 0x070a24, mid: 0x141a4a, hor: 0x2b3170, sun: 0x8fa4ff, sunI: 0.95, sky: 0x3d4b9e, gnd: 0x1a1838, hemi: 1.15,
  far: 0x232a66, farD: 0.0062, mist: 0x2c3377, mistD: 0.036, mistTop: 1.6, fall: 3.6, roll: 1.5, glowI: 0.05, exp: 1.18,
  cloudLit: 0x5560ac, cloudShade: 0x1b2054,
};
const DAY: Omit<Key, 'h'> = {
  top: 0x2f7fc4, mid: 0x74bcd9, hor: 0xd3ebe8, sun: 0xfff0d2, sunI: 4.3, sky: 0xb4d9f2, gnd: 0x75663f, hemi: 1.75,
  far: 0xb2d3dd, farD: 0.0016, mist: 0xdfecee, mistD: 0.03, mistTop: -9.5, fall: 1.7, roll: 0.5, glowI: 0.2, exp: 1.12,
  cloudLit: 0xffffff, cloudShade: 0x9dbdd4,
};
const KEYS: Key[] = [
  { h: 0, ...NIGHT },
  { h: 4.6, ...NIGHT },
  { h: 5.7, top: 0x2a3f86, mid: 0x7f7fb4, hor: 0xf0b48c, sun: 0xff9f6a, sunI: 0.9, sky: 0x8d93cc, gnd: 0x4d3c44, hemi: 0.85, far: 0xb99db0, farD: 0.004, mist: 0xc7b0c0, mistD: 0.03, mistTop: -2.5, fall: 2.8, roll: 1.2, glowI: 0.6, exp: 1.05, cloudLit: 0xffcdb0, cloudShade: 0x7d7eae },
  { h: 6.9, top: 0x3b86c9, mid: 0x8cc6dc, hor: 0xffe2b8, sun: 0xffd29a, sunI: 3.9, sky: 0xa9cdee, gnd: 0x7a6440, hemi: 1.6, far: 0xc4d3d8, farD: 0.0024, mist: 0xf0e6da, mistD: 0.03, mistTop: -7.6, fall: 2.2, roll: 0.9, glowI: 0.4, exp: 1.12, cloudLit: 0xfff1dc, cloudShade: 0x9cb4d2 },
  { h: 9, ...DAY },
  { h: 14.5, ...DAY },
  { h: 16.8, top: 0x3a76b4, mid: 0x9cc0c8, hor: 0xffdfa6, sun: 0xffc983, sunI: 4.2, sky: 0xaac0da, gnd: 0x86663c, hemi: 1.55, far: 0xd6c7ac, farD: 0.0024, mist: 0xf2dcc0, mistD: 0.03, mistTop: -8.8, fall: 1.9, roll: 0.7, glowI: 0.45, exp: 1.12, cloudLit: 0xffecc6, cloudShade: 0xa6a9c6 },
  { h: 17.9, top: 0x35508f, mid: 0xc08f98, hor: 0xffb060, sun: 0xff9b4c, sunI: 4.2, sky: 0x9a92c2, gnd: 0x72493a, hemi: 1.6, far: 0xd99a78, farD: 0.0034, mist: 0xd9a08c, mistD: 0.03, mistTop: -7, fall: 2.3, roll: 1.1, glowI: 0.6, exp: 1.15, cloudLit: 0xffbd82, cloudShade: 0x7f6f9c },
  { h: 18.5, top: 0x20306e, mid: 0x7d5f92, hor: 0xf4805a, sun: 0xff6a3c, sunI: 1.7, sky: 0x7470b4, gnd: 0x4d3344, hemi: 1.5, far: 0x8f6690, farD: 0.0046, mist: 0x7d68a0, mistD: 0.032, mistTop: -4.4, fall: 2.8, roll: 1.4, glowI: 0.7, exp: 1.08, cloudLit: 0xd98a8c, cloudShade: 0x4c4682 },
  { h: 19.2, top: 0x101a4a, mid: 0x39397c, hor: 0x82568a, sun: 0x8f8fe0, sunI: 0.16, sky: 0x4e53a4, gnd: 0x2a2145, hemi: 1.3, far: 0x3b3a7e, farD: 0.0056, mist: 0x3f3f86, mistD: 0.035, mistTop: -1, fall: 3.3, roll: 1.6, glowI: 0.2, exp: 1.14, cloudLit: 0x7a68a6, cloudShade: 0x2b2c68 },
  { h: 20.4, ...NIGHT },
  { h: 24, ...NIGHT },
];

const cA = new THREE.Color();
const cB = new THREE.Color();
const col = (a: number, b: number, t: number, out: THREE.Color) => out.copy(cA.set(a)).lerp(cB.set(b), t);

export class Daylight {
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  readonly sunDir = new THREE.Vector3();
  readonly moonDir = new THREE.Vector3(-0.42, 0.62, 0.5).normalize();
  readonly top = new THREE.Color();
  readonly mid = new THREE.Color();
  readonly hor = new THREE.Color();
  readonly far = new THREE.Color();
  readonly mist = new THREE.Color();
  readonly glow = new THREE.Color();
  readonly cloudLit = new THREE.Color();
  readonly cloudShade = new THREE.Color();
  exposure = 1;
  night = 0;
  stars = 0;
  /** Extra star brilliance from the clear-stars blessing, thinner fog included. */
  clarity = 0;
  private lightDir = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene) {
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xffffff, 0.001);
    this.sun.castShadow = true;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -34;
    c.right = c.top = 34;
    c.near = 10;
    c.far = 150;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 2.4;
    this.setShadowSize(2048);
  }

  setShadowSize(n: number) {
    this.sun.castShadow = n > 0;
    if (!n) return;
    this.sun.shadow.mapSize.set(n, n);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null as never;
  }

  apply(hour: number, time: number, focus: THREE.Vector3) {
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1]!.h <= hour) i++;
    const a = KEYS[i]!;
    const b = KEYS[i + 1]!;
    const t = clamp((hour - a.h) / (b.h - a.h));
    const n = (k: 'sunI' | 'hemi' | 'farD' | 'mistD' | 'mistTop' | 'fall' | 'roll' | 'glowI' | 'exp') => lerp(a[k], b[k], t);
    col(a.top, b.top, t, this.top);
    col(a.mid, b.mid, t, this.mid);
    col(a.hor, b.hor, t, this.hor);
    col(a.far, b.far, t, this.far);
    col(a.mist, b.mist, t, this.mist);
    col(a.cloudLit, b.cloudLit, t, this.cloudLit);
    col(a.cloudShade, b.cloudShade, t, this.cloudShade);
    col(a.sun, b.sun, t, this.sun.color);
    col(a.sky, b.sky, t, this.hemi.color);
    col(a.gnd, b.gnd, t, this.hemi.groundColor);
    this.hemi.intensity = n('hemi');
    this.exposure = n('exp');
    this.night = hour < 12 ? 1 - smooth(4.8, 6.6, hour) : smooth(17.9, 19.9, hour);
    this.stars = hour < 12 ? 1 - smooth(4.6, 5.9, hour) : smooth(18.5, 20, hour);

    const arc = ((hour - 5.6) / 13.1) * Math.PI;
    const el = Math.sin(arc);
    this.sunDir.set(-Math.cos(arc) * 0.92, Math.max(-0.4, el * 0.86 + 0.02), 0.34 + el * 0.34).normalize();
    const moonUp = hour > 19 || hour < 5;
    const cross = smooth(0, 0.35, Math.min(Math.abs(hour - 19), Math.abs(hour - 5)));
    this.sun.intensity = n('sunI') * cross;
    this.lightDir.copy(moonUp ? this.moonDir : this.sunDir);
    if (this.lightDir.y < 0.1) this.lightDir.setY(0.1).normalize();

    const texel = 68 / (this.sun.shadow.mapSize.x || 2048);
    const right = new THREE.Vector3(0, 1, 0).cross(this.lightDir).normalize();
    const up = this.lightDir.clone().cross(right);
    const snap = (v: number) => Math.round(v / (texel * 4)) * texel * 4;
    const f = this.sun.target.position;
    const r0 = snap(focus.dot(right));
    const u0 = snap(focus.dot(up));
    f.copy(right).multiplyScalar(r0).addScaledVector(up, u0).addScaledVector(this.lightDir, focus.dot(this.lightDir));
    this.sun.position.copy(f).addScaledVector(this.lightDir, 75);

    this.glow.copy(this.sun.color);
    const clear = 1 - this.clarity * 0.35 * this.night;
    setSlot(Slot.Far, this.far.r, this.far.g, this.far.b, n('farD') * clear);
    setSlot(Slot.Mist, this.mist.r, this.mist.g, this.mist.b, n('mistD') * clear);
    setSlot(Slot.Shape, n('mistTop') - this.clarity * this.night * 1.6, n('fall'), time, n('roll'));
    setSlot(Slot.SunDir, this.sunDir.x, this.sunDir.y, this.sunDir.z, moonUp ? 0 : n('glowI') * cross);
    setSlot(Slot.SunCol, this.sun.color.r, this.sun.color.g, this.sun.color.b, 0);
  }
}
