import * as THREE from 'three';
import { damp, rng, smooth } from '../core/math';
import { ATMO, bakeLightField, setSlot, setSlotW, Slot, type FieldLight } from './atmosphere';
import { at, beam, lathe, merge, paint } from './geo';
import { IN_THE_WAY, type Kitchen } from './kitchen';
import { ALL_STAIRS, BEDS, GATE, groundAt, KITCHEN, LEVELS, SPRING, zAt } from './layout';
import { noiseTex, surf } from './materials';

type Kind = 'gourd' | 'bowl' | 'lamp';
interface Lamp extends FieldLight {
  kind: Kind;
  base: number;
  lit: number;
  /** Hour of the evening when this one catches. */
  when: number;
  on: boolean;
  scale: number;
}

const FLAME_VS = /* glsl */ `
attribute vec4 aAt; attribute float aLit; attribute float aSeed;
uniform float uTime, uSize, uTall; varying vec2 vUv; varying float vLit; varying float vS; varying vec3 vAtmoP;
${IN_THE_WAY}
void main() {
  vUv = position.xy + 0.5; vS = aSeed;
  vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0);
  vLit = aLit * smoothstep(0.7, 1.8, -mv.z);
  if (uCut > 0.0) vLit *= 1.0 - inTheWay(aAt.xyz + vec3(0.0, 0.4, 0.0));
  float s = aAt.w * uSize * smoothstep(0.0, 0.5, aLit);
  mv.xy += vec2(position.x * s, (position.y + 0.5 * (uTall - 1.0)) * s * uTall);
  vAtmoP = aAt.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const FLAME_FS = /* glsl */ `
uniform sampler2D uNoise; uniform float uTime; varying vec2 vUv; varying float vLit; varying float vS;
void main() {
  vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
  float n = texture2D(uNoise, vec2(p.x * 0.16 + vS, p.y * 0.20 - uTime * 0.55 + vS * 3.0)).r - 0.5;
  float n2 = texture2D(uNoise, vec2(p.x * 0.3 - vS, p.y * 0.34 - uTime * 0.95)).b - 0.5;
  p.x += (n * 1.3 + n2 * 0.5) * p.y;
  float w = mix(0.62, 0.02, pow(p.y, 0.85)) * smoothstep(0.0, 0.14, p.y + 0.03);
  float d = 1.0 - abs(p.x) / max(w, 0.001);
  float a = smoothstep(0.0, 0.55, d) * smoothstep(1.0, 0.72, p.y + n * 0.3);
  vec3 c = mix(vec3(2.6, 0.55, 0.08), vec3(4.6, 2.3, 0.6), smoothstep(0.2, 0.9, d * (1.15 - p.y)));
  c = mix(c, vec3(0.6, 0.5, 1.4), smoothstep(0.16, 0.0, p.y) * 0.5);
  gl_FragColor = vec4(c * a * vLit, 1.0);
}`;
const HALO_FS = /* glsl */ `
uniform float uTime, uHalo; varying vec2 vUv; varying float vLit; varying float vS;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float f = 0.88 + 0.12 * sin(uTime * 7.0 + vS * 50.0) * sin(uTime * 3.1 + vS * 20.0);
  float a = pow(max(1.0 - r, 0.0), 2.6);
  gl_FragColor = vec4(vec3(1.0, 0.46, 0.13) * a * vLit * uHalo * f, 1.0);
}`;

function gourdTexture(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    return [c, c.getContext('2d', { willReadFrequently: true })!] as const;
  };
  const [ca, a] = mk();
  const [ce, e] = mk();
  a.fillStyle = '#b3702f';
  a.fillRect(0, 0, 256, 128);
  e.fillStyle = '#2a0f03';
  e.fillRect(0, 0, 256, 128);
  a.fillStyle = '#54270f';
  a.fillRect(0, 34, 256, 5);
  a.fillRect(0, 90, 256, 5);
  e.fillStyle = '#ffb255';
  const hole = (x: number, y: number, r: number) => {
    for (const g of [a, e]) {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  };
  for (let i = 0; i < 8; i++) {
    const x = 16 + i * 32;
    for (const g of [a, e]) {
      g.beginPath();
      g.moveTo(x, 46);
      g.lineTo(x + 10, 64);
      g.lineTo(x, 82);
      g.lineTo(x - 10, 64);
      g.fill();
    }
    hole(x + 16, 52, 3);
    hole(x + 16, 64, 4);
    hole(x + 16, 76, 3);
    for (let k = 0; k < 4; k++) {
      hole(i * 32 + k * 8 + 4, 28, 1.7);
      hole(i * 32 + k * 8 + 4, 101, 1.7);
    }
  }
  const out = [ca, ce].map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  return [out[0]!, out[1]!];
}

export class Lanterns {
  readonly root = new THREE.Group();
  readonly lamps: Lamp[] = [];
  onLight?: (p: THREE.Vector3) => void;
  /** Blessing strength: lanterns burn richer. */
  rich = 0;
  /** The hanging gourds, so the kitchen can clear them out of the camera's way. */
  gourdMat!: THREE.MeshStandardMaterial;
  /** Their cords and posts. */
  woodMat!: THREE.MeshStandardMaterial;
  private litAttr: THREE.InstancedBufferAttribute;
  private bodies: { mesh: THREE.InstancedMesh; attr: THREE.InstancedBufferAttribute; idx: number[] }[] = [];
  private flame: THREE.ShaderMaterial;
  private halo: THREE.ShaderMaterial;
  private dirty = true;
  private bakeIn = 0;

  constructor(kitchen: Kitchen) {
    this.place();
    const n = this.lamps.length;
    const atArr = new Float32Array(n * 4);
    const seeds = new Float32Array(n);
    this.lamps.forEach((l, i) => {
      atArr.set([l.x, l.y - (l.kind === 'gourd' ? 0.12 : 0.05), l.z, l.scale], i * 4);
      seeds[i] = (i * 0.618) % 1;
    });
    this.litAttr = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    this.litAttr.setUsage(THREE.DynamicDrawUsage);
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    quad.setAttribute('aAt', new THREE.InstancedBufferAttribute(atArr, 4));
    quad.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    quad.setAttribute('aLit', this.litAttr);
    const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: FLAME_VS };
    const time = { value: 0 };
    const cut = { uCut: kitchen.cut, uCook: kitchen.cook };
    this.flame = new THREE.ShaderMaterial({ ...common, fragmentShader: FLAME_FS, uniforms: { ...cut, uNoise: { value: noiseTex }, uTime: time, uSize: { value: 0.34 }, uTall: { value: 1.7 } } });
    this.halo = new THREE.ShaderMaterial({ ...common, fragmentShader: HALO_FS, uniforms: { ...cut, uTime: time, uSize: { value: 4.2 }, uTall: { value: 1 }, uHalo: { value: 0.4 } } });
    for (const [m, order] of [[this.halo, 6], [this.flame, 7]] as const) {
      const mesh = new THREE.InstancedMesh(quad, m, n);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.root.add(mesh);
    }
    this.buildBodies();
  }

  private place() {
    const push = (kind: Kind, x: number, y: number, z: number, radius: number, power: number, scale = 1) => {
      const dist = Math.hypot(x - KITCHEN.x, z - KITCHEN.z);
      this.lamps.push({ kind, x, y, z, radius, base: power, power: 0, lit: 0, when: dist, on: false, scale });
    };
    for (const st of ALL_STAIRS) {
      const n = st === GATE ? 7 : 2;
      for (let k = 0; k < n; k++) for (const side of [-1, 1]) {
        const t = (k + 0.35 + (side > 0 ? 0.25 : 0)) / n;
        const y = st.low + (1 - t) * (st.high - st.low);
        push('bowl', st.x + side * (st.w / 2 + 0.2), y + 0.62, st.zTop + t * st.len, 4.6, 1.5, 0.95);
      }
    }
    for (const x of [-3.4, -1.7, 0, 1.7, 3.4]) push('gourd', KITCHEN.x + x, KITCHEN.y + 2.12 - Math.abs(x) * 0.02, KITCHEN.z + 3.25, 4.6, 1.15);
    for (const [x, z] of [[-3.3, -2.2], [3.3, -1.2]] as const) push('gourd', KITCHEN.x + x, KITCHEN.y + 2.1, KITCHEN.z + z, 4, 0.8);
    const posts: [number, number][] = [[2.2, 5.6], [-9.4, 1.9], [-3.2, 17], [4.2, 16], [-3.4, 10.4], [3.6, 9.6], [-5, 22], [3.2, 22.4], [-5.8, -9], [-0.7, -8.6], [-6.4, -14.8], [-1.7, -14.4], [-5.4, -20.4], [-0.6, -20], [3.4, -26.5], [15.6, 3], [-19.6, 3.4]];
    for (const [x, s] of posts) push('gourd', x, groundAt(x, zAt(s, x)) + 1.72, zAt(s, x), 5.2, 1.7, 1.1);
    for (let li = 1; li < LEVELS.length; li++) {
      const L = LEVELS[li]!;
      for (const x of [-13.5, -8, 7, 13]) {
        if (Math.abs(x) > 12 && li > 4) continue;
        push('lamp', x + Math.sin(li * 5.1 + x) * 1.4, L.h + 0.32, zAt(L.front, x) - 0.2, 3.8, 0.95, 0.62);
      }
    }
    for (const a of [0.4, 1.7, 3.6, 5.2]) push('lamp', SPRING.x + Math.cos(a) * (SPRING.rx + 0.6), KITCHEN.y + 0.62, SPRING.z + Math.sin(a) * (SPRING.rz + 0.6), 4.2, 1.0, 0.7);
    for (const b of BEDS.slice(0, 6)) push('lamp', b.x1 + 0.7, LEVELS[b.level]!.h + 0.34, zAt(b.s + 0.9, b.x1 + 0.7), 3.4, 0.8, 0.6);
    const max = Math.max(...this.lamps.map((l) => l.when));
    for (const l of this.lamps) l.when = 18.12 + (l.when / max) ** 0.85 * 1.75;
  }

  private buildBodies() {
    const [map, emap] = gourdTexture();
    const lit = (m: THREE.MeshStandardMaterial, key: string) => {
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (s, r) => {
        prev.call(m, s, r);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLit; varying float vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vLit;');
      };
      m.customProgramCacheKey = () => `lit-${key}`;
      return m;
    };
    const gourd = lathe([[0.02, -0.2], [0.13, -0.17], [0.2, -0.06], [0.17, 0.06], [0.09, 0.13], [0.075, 0.2], [0.05, 0.25], [0.02, 0.27]], 20, 0.06, 2);
    const gourdMat = (this.gourdMat = lit(new THREE.MeshStandardMaterial({ map, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 3.4, roughness: 0.55 }), 'gourd'));
    const bowl = merge([
      paint(lathe([[0.07, 0], [0.13, 0.015], [0.09, 0.05], [0.2, 0.13], [0.27, 0.23], [0.25, 0.25], [0.2, 0.17], [0.02, 0.13]], 18, 0.08, 4), 0xa5532d, 0.2),
    ]);
    const bowlMat = lit(surf({ kind: 'clay', color: 0xffffff, vertexColors: true, emissive: 0xff5a14, emissiveIntensity: 0.16, scale: 2.5 }), 'bowl');
    const lamp = merge([
      paint(lathe([[0.09, 0], [0.1, 0.02], [0.03, 0.05], [0.03, 0.09], [0.12, 0.13], [0.13, 0.17], [0.06, 0.2], [0.03, 0.2]], 14, 0.04, 1), 0xb98a3c, 0.2),
      paint(at(beam(new THREE.Vector3(0.08, 0.16, 0), new THREE.Vector3(0.2, 0.2, 0), 0.03, 0.02), 0, 0, 0), 0xb98a3c),
    ]);
    const lampMat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.75, emissive: 0xff8a2a, emissiveIntensity: 0.12 }), 'lamp');
    const m = new THREE.Matrix4();
    const add = (kind: Kind, geo: THREE.BufferGeometry, mat: THREE.Material, dy: number) => {
      const idx = this.lamps.flatMap((l, i) => (l.kind === kind ? [i] : []));
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(idx.length), 1);
      geo.setAttribute('aLit', attr);
      const mesh = new THREE.InstancedMesh(geo, mat, idx.length);
      idx.forEach((i, k) => {
        const l = this.lamps[i]!;
        const s = kind === 'gourd' ? l.scale : 1;
        m.makeRotationY(i * 1.7).scale(new THREE.Vector3(s, s, s)).setPosition(l.x, l.y + dy, l.z);
        mesh.setMatrixAt(k, m);
      });
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.bodies.push({ mesh, attr, idx });
    };
    add('gourd', gourd, gourdMat, 0);
    add('bowl', bowl, bowlMat, -0.2);
    add('lamp', lamp, lampMat, -0.2);

    const r = rng(6);
    const parts: THREE.BufferGeometry[] = [];
    this.lamps.forEach((l, i) => {
      if (l.kind !== 'gourd') return;
      const top = new THREE.Vector3(l.x, l.y + 0.26, l.z);
      const under = Math.abs(l.x - KITCHEN.x) < 4.2 && Math.abs(l.z - KITCHEN.z) < 3.6;
      if (under) {
        parts.push(paint(beam(top, top.clone().add(new THREE.Vector3(0, 0.26, 0)), 0.012, 0.012, { sides: 4 }), 0xc9b28a));
        return;
      }
      const a = r() * 6.28;
      const px = l.x + Math.cos(a) * 0.38;
      const pz = l.z + Math.sin(a) * 0.38;
      const gy = groundAt(px, pz);
      const head = new THREE.Vector3(px, gy + 2.2, pz);
      parts.push(paint(beam(new THREE.Vector3(px + r() * 0.06, gy - 0.2, pz), head, 0.07, 0.05, { bow: 0.05, seed: i }), 0x8a6442, 0.3));
      parts.push(paint(beam(head.clone().add(new THREE.Vector3(-Math.cos(a) * -0.08, -0.05, -Math.sin(a) * -0.08)), new THREE.Vector3(l.x - Math.cos(a) * 0.05, l.y + 0.52, l.z - Math.sin(a) * 0.05), 0.04, 0.028, { bow: -0.1, seed: i + 2 }), 0x8a6442, 0.3));
      parts.push(paint(beam(top, top.clone().add(new THREE.Vector3(0, 0.27, 0)), 0.011, 0.011, { sides: 4 }), 0xc9b28a));
      parts.push(paint(beam(new THREE.Vector3(px, gy + 1.5, pz), new THREE.Vector3(px, gy + 1.68, pz), 0.078, 0.074, { sides: 8 }), [0xb01f3c, 0x1f8f96, 0xe9a01f][i % 3]!));
    });
    const wood = new THREE.Mesh(merge(parts), (this.woodMat = surf({ kind: 'wood', color: 0xffffff, vertexColors: true, bump: 1 })));
    wood.castShadow = wood.receiveShadow = true;
    this.root.add(wood);
  }

  get share(): number {
    return this.lamps.reduce((a, l) => a + l.lit, 0) / this.lamps.length;
  }

  update(dt: number, time: number, hour: number, night: number) {
    const p = new THREE.Vector3();
    let changed = false;
    for (const l of this.lamps) {
      const on = hour > 12 ? hour >= l.when : hour < 5.4 + (l.when - 18) * 0.6;
      if (on && !l.on && hour > 12) this.onLight?.(p.set(l.x, l.y, l.z));
      l.on = on;
      const next = damp(l.lit, on ? 1 : 0, on ? 2.4 : 1.2, dt);
      if (Math.abs(next - l.lit) > 0.0004) changed = true;
      l.lit = on && next > 0.995 ? 1 : !on && next < 0.004 ? 0 : next;
      const pop = on ? 1 + Math.sin(l.lit * Math.PI) * 0.5 : 1;
      l.power = l.base * l.lit * pop;
    }
    this.bakeIn -= dt;
    if ((changed || this.dirty) && this.bakeIn <= 0) {
      this.dirty = false;
      this.bakeIn = 0.05;
      bakeLightField(this.lamps);
      this.lamps.forEach((l, i) => this.litAttr.setX(i, l.lit));
      this.litAttr.needsUpdate = true;
      for (const b of this.bodies) {
        b.idx.forEach((i, k) => b.attr.setX(k, this.lamps[i]!.lit));
        b.attr.needsUpdate = true;
      }
    }
    const flick = 0.94 + 0.05 * Math.sin(time * 6.3) * Math.sin(time * 2.7) + 0.03 * Math.sin(time * 13.7);
    const k = (0.35 + smooth(0, 1, night) * 0.65) * flick * (1 + this.rich * 0.45);
    setSlot(Slot.Lamp, 1.0, 0.5 + this.rich * 0.03, 0.175 + this.rich * 0.03, 7.2 * k);
    this.flame.uniforms.uTime!.value = time;
    this.halo.uniforms.uHalo!.value = (0.08 + night * 0.15) * (1 + this.rich * 0.5);
  }

  /** Warm bloom in the fog around the kitchen and its oven. */
  setKitchenGlow(house: number, oven: number) {
    setSlot(Slot.GlowA, KITCHEN.x, KITCHEN.y + 1.9, KITCHEN.z + 1, house * 0.05);
    setSlot(Slot.GlowB, KITCHEN.x - 2.4, KITCHEN.y + 1.2, KITCHEN.z - 0.7, oven * 0.045);
    setSlot(Slot.GlowCol, 1, 0.42, 0.13, ATMO[Slot.GlowCol * 4 + 3]!);
    setSlotW(Slot.GlowCol, 1);
  }
}
