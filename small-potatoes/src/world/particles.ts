import * as THREE from 'three';
import { ATMO, ATMO_PARS } from './atmosphere';
import { noiseTex } from './materials';

const VS = /* glsl */ `
attribute vec4 aAt; attribute vec4 aLook; attribute vec3 aTint; varying vec2 vUv; varying vec4 vLook; varying vec3 vTint; varying vec3 vW; varying float vUp;
void main() {
  vUv = position.xy + 0.5; vLook = aLook; vTint = aTint; vW = aAt.xyz;
  vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0);
  float c = cos(aLook.y), s = sin(aLook.y);
  vec2 turned = mat2(c, s, -s, c) * position.xy; vUp = turned.y;
  mv.xy += turned * aAt.w;
  gl_Position = projectionMatrix * mv;
  // Vapour tests depth a little nearer, so a puff never shows a straight line where its card meets the table.
  if (aLook.z < 0.5) { vec4 n = projectionMatrix * vec4(mv.xy, min(mv.z + aAt.w * 0.6, -0.12), 1.0); gl_Position.z = n.z / n.w * gl_Position.w; }
}`;
const FS = /* glsl */ `
uniform sampler2D uNoise; uniform vec3 uLight; varying vec2 vUv; varying vec4 vLook; varying vec3 vTint; varying vec3 vW; varying float vUp;
${ATMO_PARS}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = 1.0 - dot(q, q);
  if (r <= 0.0) discard;
  float a;
  if (vLook.z < 0.5) { float n = texture2D(uNoise, vUv * 0.30 + vLook.w).r; a = smoothstep(0.25, 0.95, n * 0.7 + r * 0.55) * r; }
  else if (vLook.z < 1.5) { float n = texture2D(uNoise, vUv * 0.22 + vLook.w * 7.0).r; a = smoothstep(0.42, 0.5, r * 0.62 + n * 0.68); }
  else a = smoothstep(0.0, 0.5, r);
  vec3 c = vTint * (vLook.z > 1.5 ? vec3(1.0) : vLook.z > 0.5 ? uLight * (0.85 + vUp * 1.3) : uLight);
  if (vLook.z < 1.5) c = atmoApply(c, vW, cameraPosition);
  gl_FragColor = vec4(c, a * vLook.x);
}`;

interface P {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; max: number; size: number; grow: number; alpha: number; spin: number; rot: number; kind: number; g: number; drag: number;
  r: number; gr: number; b: number; seed: number; floor: number;
}
export interface Puff {
  pos: THREE.Vector3;
  vel?: THREE.Vector3;
  spread?: number;
  life?: number;
  size?: number;
  grow?: number;
  alpha?: number;
  color?: THREE.ColorRepresentation;
  /** 0 soft vapour, 1 crumb or petal lit by the scene, 2 glowing mote. */
  kind?: 0 | 1 | 2;
  gravity?: number;
  drag?: number;
  floor?: number;
}

const tc = new THREE.Color();

/** One draw call of camera-facing particles: steam, smoke, crumbs, petals and sparks. */
export class Particles {
  readonly mesh: THREE.InstancedMesh;
  /** Scene light on vapour, set from the daylight each frame. */
  readonly light = new THREE.Color(1, 1, 1);
  private list: P[] = [];
  private a: THREE.InstancedBufferAttribute;
  private l: THREE.InstancedBufferAttribute;
  private t: THREE.InstancedBufferAttribute;

  constructor(private cap = 700) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.l = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.t = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    for (const b of [this.a, this.l, this.t]) b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', this.a);
    g.setAttribute('aLook', this.l);
    g.setAttribute('aTint', this.t);
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, uniforms: { uNoise: { value: noiseTex }, uAtmo: { value: ATMO }, uLight: { value: this.light } } });
    this.mesh = new THREE.InstancedMesh(g, m, cap);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.count = 0;
  }

  emit(o: Puff) {
    if (this.list.length >= this.cap) return;
    const s = o.spread ?? 0;
    const j = () => (Math.random() - 0.5) * 2 * s;
    tc.set(o.color ?? 0xffffff);
    const life = (o.life ?? 2) * (0.75 + Math.random() * 0.5);
    this.list.push({
      x: o.pos.x + j(), y: o.pos.y + j() * 0.4, z: o.pos.z + j(), vx: o.vel?.x ?? 0, vy: o.vel?.y ?? 0.4, vz: o.vel?.z ?? 0, life, max: life,
      size: (o.size ?? 0.4) * (0.75 + Math.random() * 0.5), grow: o.grow ?? 0, alpha: o.alpha ?? 0.5, spin: (Math.random() - 0.5) * 0.8, rot: Math.random() * 6, kind: o.kind ?? 0, g: o.gravity ?? 0, drag: o.drag ?? 0,
      r: tc.r, gr: tc.g, b: tc.b, seed: Math.random(), floor: o.floor ?? -99,
    });
  }

  burst(n: number, make: (i: number) => Puff) {
    for (let i = 0; i < n; i++) this.emit(make(i));
  }

  update(dt: number, cam: THREE.Vector3) {
    let w = 0;
    for (const p of this.list) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.g * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy *= k;
      p.vz *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor) {
        p.y = p.floor;
        p.vx *= 0.4;
        p.vz *= 0.4;
        p.vy = Math.abs(p.vy) * 0.25;
      }
      p.size += p.grow * dt;
      p.rot += p.spin * dt;
      this.list[w++] = p;
    }
    this.list.length = w;
    this.list.sort((u, v) => (v.x - cam.x) ** 2 + (v.y - cam.y) ** 2 + (v.z - cam.z) ** 2 - ((u.x - cam.x) ** 2 + (u.y - cam.y) ** 2 + (u.z - cam.z) ** 2));
    for (let i = 0; i < w; i++) {
      const p = this.list[i]!;
      const u = 1 - p.life / p.max;
      const fade = p.kind === 1 ? Math.min(1, p.life * 3) : Math.min(1, u * 5) * (1 - u) ** (p.kind ? 0.6 : 1.1);
      this.a.setXYZW(i, p.x, p.y, p.z, p.size);
      this.l.setXYZW(i, p.alpha * fade, p.rot, p.kind, p.seed);
      this.t.setXYZ(i, p.r, p.gr, p.b);
    }
    this.mesh.count = w;
    this.a.needsUpdate = this.l.needsUpdate = this.t.needsUpdate = true;
  }
}
