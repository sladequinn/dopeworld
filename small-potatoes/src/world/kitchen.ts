import * as THREE from 'three';
import { noise2, pick, rng, TAU } from '../core/math';
import { at, beam, blob, Builder, lathe, merge, paint, plank, softBox, tube } from './geo';
import { BOXES, K, KITCHEN, OBSTACLES } from './layout';
import { brothMat, glowMat, surf, TEXTILE, textileTexture } from './materials';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Cloth panel hanging from its top edge, with folds and a fringe. */
function hanging(w: number, h: number, seed: number, folds = 3, depth = 0.05): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 24, 8);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const d = 0.5 - p.getY(i) / h;
    p.setZ(i, Math.sin((x / w) * Math.PI * folds * 2 + seed) * depth * (0.3 + d) + noise2(x * 3 + seed, d * 2, 3) * 0.03);
    p.setY(i, p.getY(i) - Math.sin((x / w + 0.5) * Math.PI) * 0.04 * (1 - d));
  }
  g.translate(0, -h / 2, 0);
  g.computeVertexNormals();
  return g;
}

/** Cloth draped over a box top and down its front. */
function runner(w: number, top: number, drop: number, seed: number): THREE.BufferGeometry {
  const total = top + drop;
  const g = new THREE.PlaneGeometry(w, total, 10, 18);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const t = (0.5 - p.getY(i) / total) * total;
    const x = p.getX(i);
    const n = noise2(x * 4 + seed, t * 3, 5) * 0.012;
    if (t < top) p.setXYZ(i, x, 0.008 + n, -top + t);
    else p.setXYZ(i, x * (1 - (t - top) * 0.03), -(t - top) + 0.005, 0.02 + n + Math.sin(x * 9 + seed) * 0.012 * (t - top) * 3);
  }
  g.computeVertexNormals();
  return g;
}

export function basket(r = 0.26, h = 0.26, seed = 1): THREE.BufferGeometry {
  const g = lathe([[0.02, 0.01], [r * 0.78, 0], [r * 0.95, h * 0.5], [r, h * 0.95], [r * 1.05, h], [r * 0.93, h * 0.97], [r * 0.82, h * 0.45], [0.02, h * 0.32]], 28, 0.05, seed);
  const p = g.attributes.position!;
  const c = new Float32Array(p.count * 3);
  const a = new THREE.Color(0xb98b4d);
  const b = new THREE.Color(0x7d5327);
  const red = new THREE.Color(0xa52236);
  const t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const an = Math.atan2(p.getZ(i), p.getX(i));
    const y = p.getY(i);
    t.copy(a).lerp(b, (Math.round((an / TAU) * 28) + Math.round((y / h) * 9)) % 2 ? 0.75 : 0.1);
    if (y > h * 0.55 && y < h * 0.78) t.lerp(red, 0.75);
    c.set([t.r, t.g, t.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function signTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.scale(2, 2);
  g.fillStyle = '#6e4526';
  g.fillRect(0, 0, 512, 160);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${i % 2 ? '40,20,8' : '190,130,80'},0.10)`;
    g.fillRect(Math.random() * 512, Math.random() * 160, 60 + Math.random() * 160, 1.5);
  }
  g.textAlign = 'center';
  g.fillStyle = '#f7e6bf';
  g.font = 'italic 700 62px Georgia, "Palatino Linotype", "DejaVu Serif", serif';
  g.fillText('Small Potatoes', 256, 82, 432);
  g.font = '600 25px Georgia, "DejaVu Serif", serif';
  g.fillStyle = '#f0b545';
  g.fillText('CLOUD  KITCHEN', 256, 122);
  g.strokeStyle = '#d9a441';
  g.lineWidth = 3;
  g.strokeRect(12, 12, 488, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** How far a point under the roof should fade so the cook stays in view, 0 to 1. */
export const IN_THE_WAY = /* glsl */ `
uniform float uCut; uniform vec3 uCook;
float inTheWay(vec3 w) {
  vec3 ray = uCook - cameraPosition; float len = length(ray); ray /= len;
  vec3 rel = w - cameraPosition; float along = dot(rel, ray);
  float line = (1.0 - smoothstep(0.55, 0.95, length(rel - ray * along))) * step(along, len - 0.35);
  float above = smoothstep(${(KITCHEN.y + 1.95).toFixed(2)}, ${(KITCHEN.y + 2.2).toFixed(2)}, w.y) * step(along, len + 0.6);
  return uCut * max(line, above) * step(${(KITCHEN.y + 1.45).toFixed(2)}, w.y);
}`;

export class Kitchen {
  readonly root = new THREE.Group();
  readonly house = new THREE.PointLight(0xffc792, 0, 11, 1.4);
  readonly fire = new THREE.PointLight(0xff7c38, 0, 8, 1.7);
  readonly bunting: THREE.Mesh;
  /** World positions other systems need. */
  readonly chimney = V(0, 0, 0);
  readonly ovenMouth = V(0, 0, 0);
  readonly pot = V(0, 0, 0);
  readonly potLiquid: THREE.Mesh;
  readonly larder = new THREE.Group();
  heat = 0;
  private embers = glowMat(0xff4a10, 0);
  private inner = glowMat(0xff5a18, 0);
  /** Lit by its own small lamp after dark so the name always reads. */
  private board = new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: 0xffd9a0, emissiveIntensity: 0 });
  readonly cut = { value: 0 };
  readonly cook = { value: V(0, 0, 0) };
  private flames: THREE.Mesh;
  private flameMat: THREE.ShaderMaterial;
  private stove: THREE.Mesh;

  constructor() {
    const root = this.root;
    root.position.set(KITCHEN.x, KITCHEN.y, KITCHEN.z);
    const r = rng(90);
    const wood = surf({ kind: 'wood', color: 0xffffff, vertexColors: true, bump: 1.4, roughness: 0.82 });
    const stone = surf({ kind: 'stone', color: 0xffffff, vertexColors: true, moss: 0.22, scale: 0.45, bump: 1.3 });
    const clay = surf({ kind: 'clay', color: 0xffffff, vertexColors: true, scale: 1.1, bump: 1.6 });
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const weave = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.7 });
    const cloth = [11, 23, 37, 52].map((s) => surf({ kind: 'cloth', color: 0xffffff, map: textileTexture(s), side: THREE.DoubleSide, bump: 0.8, scale: 1.2 }));
    for (const m of [wood, plain, weave, clay, ...cloth]) this.cutaway(m);
    const b = new Builder();
    const woods = [0xa07a55, 0x8d6846, 0xad8560, 0x7f5c3f];
    const hw = KITCHEN.w / 2;
    const hd = KITCHEN.d / 2;

    for (let i = 0; i < 20; i++) {
      const z = -hd + 0.16 + i * ((KITCHEN.d - 0.3) / 19);
      let x = -hw;
      while (x < hw - 0.1) {
        const l = Math.min(1.8 + r() * 2.4, hw - x);
        b.add(wood, at(plank(l - 0.015, 0.06, 0.3, i + x), x + l / 2, K.deck - 0.03 + (r() - 0.5) * 0.008, z), pick(r, woods), 0.2);
        x += l;
      }
    }
    for (const side of [-1, 1]) {
      for (let x = -hw; x < hw; x += 0.55) b.add(stone, at(softBox(0.56, 0.34, 0.4, 0.16, 2, 0.2, Math.floor(r() * 60)), x + 0.27, 0.0, side * (hd + 0.02), (r() - 0.5) * 0.1), new THREE.Color(0x9c8f7b).multiplyScalar(0.75 + r() * 0.3), 0.15);
      for (let z = -hd; z < hd; z += 0.55) b.add(stone, at(softBox(0.4, 0.34, 0.56, 0.16, 2, 0.2, Math.floor(r() * 60)), side * (hw + 0.02), 0.0, z + 0.27, (r() - 0.5) * 0.1), new THREE.Color(0x9c8f7b).multiplyScalar(0.75 + r() * 0.3), 0.15);
    }
    b.add(stone, at(softBox(2.4, 0.2, 0.6, 0.1, 2, 0.1), 0, 0.0, hd + 0.42), 0x9c8f7b);

    const px = hw - 0.35;
    const pz = hd - 0.3;
    const posts: [number, number, number][] = [[-px, pz, 2.55], [px, pz, 2.55], [-px, -pz, 2.55], [px, -pz, 2.55], [-px, 0, 3.6], [px, 0, 3.6]];
    posts.forEach(([x, z, h], i) => {
      b.add(wood, beam(V(x + (r() - 0.5) * 0.12, -0.05, z), V(x, h, z), 0.135, 0.1, { bow: 0.035, seed: i + 4, sides: 9 }), 0x7c5637, 0.35);
      b.add(stone, at(blob(0.24, 2, 0.15, 1.5, i), x, K.deck, z, 0, 0, 0, [1, 0.55, 1]), 0x9a8d7a);
      b.add(plain, at(new THREE.CylinderGeometry(0.128, 0.128, 0.16, 10), x, 1.62, z), [TEXTILE.red, TEXTILE.turquoise, TEXTILE.marigold][i % 3]);
      b.add(plain, at(new THREE.CylinderGeometry(0.126, 0.126, 0.05, 10), x, 1.75, z), TEXTILE.cream);
    });
    const y1 = 2.5;
    for (const z of [-pz, pz]) b.add(wood, beam(V(-hw - 0.25, y1, z), V(hw + 0.25, y1 + 0.02, z), 0.1, 0.09, { bow: 0.012, seed: z + 9 }), 0x7a5435, 0.3);
    for (const x of [-px, px]) b.add(wood, beam(V(x, y1 + 0.1, -hd - 0.2), V(x, y1 + 0.1, hd + 0.2), 0.09, 0.08, { bow: 0.012, seed: x + 7 }), 0x7a5435, 0.3);
    b.add(wood, beam(V(-hw - 0.45, 3.68, 0), V(hw + 0.45, 3.7, 0), 0.1, 0.09, { bow: 0.012, seed: 3 }), 0x7a5435, 0.3);
    for (let i = 0; i <= 8; i++) {
      const x = -hw - 0.1 + (i / 8) * (KITCHEN.w + 0.2);
      for (const s of [-1, 1]) b.add(wood, beam(V(x, 3.74, 0), V(x + (r() - 0.5) * 0.1, 2.36, s * (hd + 0.55)), 0.05, 0.045, { bow: 0.02, seed: i * 2 + s, sides: 6 }), pick(r, woods), 0.2);
    }
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) b.add(wood, beam(V(sx * px, 1.95, sz * pz), V(sx * (px - 0.6), y1, sz * pz), 0.05, 0.045, { bow: 0.05, seed: sx + sz }), 0x6f4a2d, 0.2);

    // Counter: stone plinth, thick hewn slab, textile runner.
    const cz = K.counterZ;
    for (let x = -K.counterHalf + 0.1; x < K.counterHalf - 0.1; ) {
      const w = 0.38 + r() * 0.36;
      for (let row = 0; row < 2; row++) b.add(stone, at(softBox(w * 1.02, 0.41, 0.6, 0.14, 2, 0.22, Math.floor(r() * 60)), x + w / 2 + (row ? 0.05 : 0), K.deck + 0.18 + row * 0.37, cz, (r() - 0.5) * 0.06), new THREE.Color(0xa5977f).lerp(new THREE.Color(0x7b7d7e), r()).multiplyScalar(0.75 + r() * 0.3), 0.15);
      x += w;
    }
    for (const [z, w] of [[-0.21, 0.4], [0.22, 0.43]] as const) b.add(wood, at(plank(K.counterHalf * 2 + 0.3, 0.1, w, 5 + z), 0, K.counterY - 0.05, cz + z), 0xa8794c, 0.12);
    const run = at(runner(1.15, 0.16, 0.62, 2), -1.55, K.counterY + 0.004, cz + 0.445);
    b.add(cloth[0]!, run);
    b.add(cloth[1]!, at(runner(1.15, 0.16, 0.62, 5), 1.55, K.counterY + 0.004, cz + 0.445));
    BOXES.push({ x: KITCHEN.x, z: KITCHEN.z + cz, hw: K.counterHalf + 0.15, hd: 0.42 });

    K.stools.forEach((x, i) => {
      const y = K.stoolY;
      b.add(wood, at(new THREE.CylinderGeometry(0.21, 0.19, 0.07, 14), x, y - 0.06, K.stoolZ), 0x94683f, 0.2);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + i;
        b.add(wood, beam(V(x + Math.cos(a) * 0.2, K.deck, K.stoolZ + Math.sin(a) * 0.2), V(x + Math.cos(a) * 0.12, y - 0.08, K.stoolZ + Math.sin(a) * 0.12), 0.032, 0.028, { seed: k, sides: 6 }), 0x6f4a2d);
      }
      const cushion = lathe([[0.01, 0.075], [0.12, 0.08], [0.2, 0.055], [0.215, 0.02], [0.19, -0.02]], 20, 0.05, i);
      const uv = cushion.attributes.uv!;
      const p = cushion.attributes.position!;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getX(k) * 1.6 + i * 0.3, p.getZ(k) * 1.6 + i * 0.21);
      b.add(cloth[(i + 1) % 4]!, at(cushion, x, y - 0.01, K.stoolZ));
      OBSTACLES.push({ x: KITCHEN.x + x, z: KITCHEN.z + K.stoolZ, r: 0.2 });
    });

    // Clay oven.
    const o = K.oven;
    for (let i = 0; i < 14; i++) for (let row = 0; row < 2; row++) {
      const a = (i / 14) * TAU + row * 0.2;
      b.add(stone, at(softBox(0.46, 0.33, 0.4, 0.16, 2, 0.24, i + row * 20), o.x + Math.cos(a) * 0.86, K.deck + 0.15 + row * 0.3, o.z + Math.sin(a) * 0.8, -a + Math.PI / 2), new THREE.Color(0x9f917b).lerp(new THREE.Color(0x77797a), r()).multiplyScalar(0.72 + r() * 0.3), 0.15);
    }
    b.add(clay, at(new THREE.CylinderGeometry(0.98, 1.0, 0.1, 26), o.x, K.deck + 0.65, o.z, 0, 0, 0, [1, 1, 0.94]), 0xa9744b, 0.2);
    const dome = lathe([[0.9, 0], [0.93, 0.2], [0.86, 0.46], [0.66, 0.72], [0.38, 0.87], [0.02, 0.92]], 36, 0.05, 3);
    const dp = dome.attributes.position!;
    for (let i = 0; i < dp.count; i++) {
      const x = dp.getX(i);
      const y = dp.getY(i);
      const z = dp.getZ(i);
      if (z > 0.35 && Math.abs(x) < 0.36 && y < 0.5 * Math.sqrt(Math.max(0, 1 - (x / 0.36) ** 2)) + 0.03) dp.setZ(i, 0.3 + z * 0.1);
    }
    dome.computeVertexNormals();
    b.add(clay, at(dome, o.x, K.deck + 0.7, o.z), 0xc08a5c, 0.25);
    const arch: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      arch.push(V(o.x + Math.cos(a) * 0.4, K.deck + 0.72 + Math.sin(a) * 0.48, o.z + 0.86 - Math.sin(a) * 0.1));
    }
    b.add(clay, tube(arch, 0.075, 24, 8), 0x9c6238, 0.3);
    b.add(clay, at(softBox(0.95, 0.07, 0.36, 0.1), o.x, K.deck + 0.72, o.z + 0.98), 0x8d6a4e);
    b.add(clay, beam(V(o.x, K.deck + 1.5, o.z - 0.2), V(o.x - 0.05, 3.72, o.z - 0.3), 0.17, 0.13, { sides: 12, seed: 4, bow: 0.02 }), 0xa9744b, 0.3);
    b.add(clay, at(lathe([[0.13, 0], [0.2, 0.05], [0.19, 0.12], [0.1, 0.14]], 14, 0.06), o.x - 0.05, 3.7, o.z - 0.3), 0x9c6238);
    for (let i = 0; i < 9; i++) b.add(stone, at(softBox(0.12, 0.05, 0.05, 0.3, 1), o.x + Math.cos((i / 9) * TAU) * 0.55, K.deck + 1.37, o.z + Math.sin((i / 9) * TAU) * 0.55), 0x4c3a30);
    const cave = new THREE.Mesh(at(new THREE.SphereGeometry(0.52, 18, 12), 0, 0, 0, 0, 0, 0, [0.8, 0.88, 1]), this.inner);
    (this.inner as THREE.MeshStandardMaterial).side = THREE.BackSide;
    cave.position.set(o.x, K.deck + 0.74, o.z + 0.32);
    root.add(cave);
    const emberGeo: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) emberGeo.push(at(blob(0.05 + r() * 0.05, 1, 0.3, 2, i), o.x + (r() - 0.5) * 0.5, K.deck + 0.77, o.z + 0.15 + r() * 0.35));
    root.add(new THREE.Mesh(merge(emberGeo), this.embers));
    for (let i = 0; i < 3; i++) b.add(wood, beam(V(o.x - 0.25 + i * 0.2, K.deck + 0.79, o.z + 0.0), V(o.x - 0.12 + i * 0.12, K.deck + 0.88, o.z + 0.5), 0.045, 0.04, { sides: 6, seed: i }), 0x2c1a10);
    OBSTACLES.push({ x: KITCHEN.x + o.x, z: KITCHEN.z + o.z, r: 1.0 });
    this.ovenMouth.set(KITCHEN.x + o.x, KITCHEN.y + K.deck + 0.95, KITCHEN.z + o.z + 0.75);
    this.chimney.set(KITCHEN.x + o.x - 0.05, KITCHEN.y + 3.9, KITCHEN.z + o.z - 0.3);

    // Firewood, stacked beside the oven.
    for (let i = 0; i < 15; i++) {
      const row = i < 6 ? 0 : i < 11 ? 1 : 2;
      const c = i - [0, 6, 11][row]!;
      b.add(wood, beam(V(-1.32 + c * 0.17 + row * 0.085, K.deck + 0.09 + row * 0.15, -2.72), V(-1.32 + c * 0.17 + row * 0.085, K.deck + 0.09 + row * 0.15, -2.2), 0.078, 0.074, { sides: 7, seed: i, bow: 0.03 }), pick(r, [0x9a7048, 0x7a5233, 0x5f3f28]), 0.3);
    }
    OBSTACLES.push({ x: KITCHEN.x - 0.9, z: KITCHEN.z - 2.45, r: 0.45 });

    // Brazier and simmering pot on the counter, beside the chopping board.
    b.add(clay, at(lathe([[0.17, 0], [0.24, 0.03], [0.26, 0.12], [0.24, 0.17], [0.2, 0.17], [0.17, 0.08], [0.02, 0.06]], 22, 0.04), K.potX, K.counterY, cz - 0.05), 0x9c5a35);
    const glazed = surf({ kind: 'clay', color: 0xffffff, vertexColors: true, scale: 3.2, bump: 0.7, roughness: 0.58 });
    const pot = lathe([[0.02, 0.02], [0.17, 0.0], [0.26, 0.09], [0.27, 0.19], [0.225, 0.27], [0.25, 0.3], [0.235, 0.31], [0.2, 0.26], [0.235, 0.18], [0.15, 0.05], [0.02, 0.05]], 56, 0.02);
    b.add(glazed, at(pot, K.potX, K.counterY + 0.15, cz - 0.05), 0x7a3d24, 0.2);
    for (const s of [-1, 1]) b.add(glazed, at(new THREE.TorusGeometry(0.06, 0.018, 8, 14), K.potX + s * 0.305, K.counterY + 0.36, cz - 0.05, 0, 0, Math.PI / 2), 0x7a3d24);
    this.pot.set(KITCHEN.x + K.potX, KITCHEN.y + K.counterY + 0.42, KITCHEN.z + cz - 0.05);
    this.potLiquid = new THREE.Mesh(new THREE.CircleGeometry(0.218, 56).rotateX(-Math.PI / 2), brothMat(0xc98a2e, 0.218));
    this.potLiquid.receiveShadow = true;
    this.potLiquid.position.set(K.potX, K.counterY + 0.37, cz - 0.05);
    root.add(this.potLiquid);

    // Back wall: low adobe with a shelf of crocks, herbs and strings of corn and chilli.
    for (let x = -1.7; x < 3.6; x += 0.62) for (let row = 0; row < 3; row++) b.add(clay, at(softBox(0.63, 0.29, 0.26, 0.1, 2, 0.08, Math.floor(r() * 40)), x + 0.3 + (row % 2) * 0.15, K.deck + 0.14 + row * 0.28, -2.86), new THREE.Color(0xb58860).multiplyScalar(0.8 + r() * 0.25), 0.15);
    b.add(wood, at(plank(5.4, 0.06, 0.42, 8), 1.0, K.deck + 0.9, -2.8), 0x9a7048);
    BOXES.push({ x: KITCHEN.x + 1.0, z: KITCHEN.z - 2.8, hw: 2.8, hd: 0.25 });
    const glaze = [0x2f7d7a, 0xa5532d, 0xd9a441, 0x7a3d24, 0xe8d8b4, 0x35507a];
    for (let i = 0; i < 9; i++) {
      const s = 0.75 + r() * 0.6;
      const crock = r() < 0.5 ? lathe([[0.02, 0], [0.09, 0], [0.13, 0.1], [0.11, 0.2], [0.06, 0.25], [0.075, 0.29], [0.02, 0.28]], 18, 0.04, i) : lathe([[0.02, 0], [0.08, 0], [0.11, 0.06], [0.11, 0.18], [0.12, 0.2], [0.1, 0.19], [0.02, 0.15]], 18, 0.04, i);
      b.add(clay, at(crock, -0.6 + i * 0.42 + r() * 0.1, K.deck + 0.93, -2.8 + (r() - 0.5) * 0.1, r() * 6, 0, 0, s), pick(r, glaze), 0.15);
    }
    b.add(wood, at(plank(4.6, 0.05, 0.28, 9), 1.0, 1.92, -2.72), 0x8d6240);
    for (let i = 0; i < 12; i++) {
      const s = 0.55 + r() * 0.35;
      b.add(i % 3 ? clay : metal, at(lathe([[0.02, 0], [0.06, 0], [0.12, 0.07], [0.13, 0.09], [0.115, 0.08], [0.02, 0.03]], 16, 0.03, i), -1.0 + i * 0.35, 1.945, -2.72, 0, 0, 0, s * 1.2), i % 3 ? pick(r, glaze) : 0xb98a3c, 0.1);
    }
    for (let i = 0; i < 9; i++) {
      const x = -1.5 + i * 0.62;
      const top = V(x, y1 - 0.06, -2.55);
      if (i % 3 === 0) {
        for (let k = 0; k < 9; k++) b.add(plain, at(lathe([[0.004, 0], [0.026, 0.025], [0.024, 0.08], [0.004, 0.15]], 7), x + Math.cos(k * 2.4) * 0.04, 2.3 - k * 0.055, -2.55 + Math.sin(k * 2.4) * 0.04, k, Math.PI + 0.45, 0), k % 4 ? 0xc22a16 : 0xe58a1c, 0.2);
      } else if (i % 3 === 1) {
        for (let k = 0; k < 5; k++) {
          const cob = lathe([[0.004, 0], [0.035, 0.03], [0.036, 0.11], [0.008, 0.18]], 9);
          b.add(plain, at(cob, x + Math.cos(k * 2.4) * 0.05, 2.18 - k * 0.09, -2.55 + Math.sin(k * 2.4) * 0.05, k, Math.PI + 0.3, 0), pick(r, [0xe9b23a, 0x5b2246, 0xd9d0b0, 0xb5472a]), 0.35);
        }
      } else {
        for (let k = 0; k < 16; k++) {
          const a = r() * TAU;
          b.add(weave, at(new THREE.SphereGeometry(0.028, 5, 3), x + Math.cos(a) * 0.055, 2.14 - r() * 0.2, -2.55 + Math.sin(a) * 0.055, a, 0, 0, [0.8, 1.7, 0.4]), pick(r, [0x4d6b34, 0x5f7a3a, 0x6d7a4a, 0x8a7f9f]));
        }
      }
      b.add(plain, beam(top, V(x, 2.3, -2.55), 0.008, 0.008, { sides: 4 }), 0xcdb78c);
    }

    // Larder baskets that fill as the harvest comes in.
    for (let i = 0; i < 5; i++) {
      const x = K.larder.x + (i % 2 ? 0.28 : -0.32);
      const z = K.larder.z + 0.05 + i * 0.44;
      b.add(plain, at(basket(0.28, 0.27, i), x, K.deck, z));
    }
    BOXES.push({ x: KITCHEN.x + K.larder.x, z: KITCHEN.z + K.larder.z + 0.9, hw: 0.62, hd: 1.1 });
    this.larder.position.set(K.larder.x, K.deck, K.larder.z);
    root.add(this.larder);

    // Chopping board, tea things and small comforts on the counter.
    b.add(wood, at(plank(0.72, 0.045, 0.44, 12), K.boardX, K.counterY + 0.022, cz - 0.08), 0xc9995f, 0.1);
    b.add(clay, at(lathe([[0.02, 0], [0.09, 0], [0.13, 0.07], [0.11, 0.16], [0.05, 0.2], [0.055, 0.22], [0.015, 0.225], [0.02, 0.25], [0.002, 0.26]], 20, 0.02), 2.3, K.counterY, cz - 0.18), 0x35706c);
    b.add(clay, beam(V(2.19, K.counterY + 0.08, cz - 0.18), V(2.06, K.counterY + 0.19, cz - 0.18), 0.026, 0.014, { sides: 8 }), 0x35706c);
    b.add(clay, at(new THREE.TorusGeometry(0.075, 0.013, 8, 16, Math.PI), 2.3, K.counterY + 0.2, cz - 0.18), 0x7b4a24);
    for (let i = 0; i < 3; i++) b.add(clay, at(lathe([[0.02, 0], [0.04, 0], [0.052, 0.05], [0.05, 0.08], [0.044, 0.075], [0.02, 0.02]], 14), -2.25 + i * 0.13, K.counterY, cz - 0.25 + (i % 2) * 0.09), glaze[i]);
    b.add(clay, at(lathe([[0.02, 0], [0.06, 0], [0.08, 0.09], [0.05, 0.17], [0.06, 0.2], [0.05, 0.19], [0.02, 0.1]], 16), -1.62, K.counterY, cz - 0.24), 0xe8d8b4);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const tip = V(-1.62 + Math.cos(a) * 0.12, K.counterY + 0.38 + (i % 3) * 0.05, cz - 0.24 + Math.sin(a) * 0.12);
      b.add(weave, beam(V(-1.62, K.counterY + 0.16, cz - 0.24), tip, 0.006, 0.004, { sides: 4 }), 0x4d6b34);
      b.add(weave, at(lathe([[0.006, 0], [0.02, -0.03], [0.03, -0.075], [0.022, -0.08], [0.004, -0.02]], 8), tip.x, tip.y + 0.01, tip.z, 0, Math.sin(a) * 0.5, -Math.cos(a) * 0.5), 0xd3265b);
    }

    // Daybed for resting, piled with blankets.
    const bx = K.bed.x;
    const bz = K.bed.z;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.add(wood, beam(V(bx + sx * 0.5, -0.05, bz + sz * 0.98), V(bx + sx * 0.5, sz < 0 ? 0.95 : 0.55, bz + sz * 0.98), 0.055, 0.045, { seed: sx + sz * 2 }), 0x7a5233);
    b.add(wood, at(plank(2.0, 0.1, 1.05, 3), bx, 0.36, bz, Math.PI / 2), 0x8d6240);
    b.add(wood, beam(V(bx - 0.5, 0.85, bz - 0.98), V(bx + 0.5, 0.85, bz - 0.98), 0.045), 0x7a5233);
    const mattress = softBox(1.0, 0.2, 1.95, 0.12, 6, 0.08, 4);
    b.add(cloth[2]!, at(mattress, bx, 0.5, bz));
    const quilt = softBox(1.12, 0.2, 1.2, 0.12, 7, 0.16, 9);
    b.add(cloth[3]!, at(quilt, bx, 0.53, bz + 0.34));
    b.add(cloth[0]!, at(softBox(0.7, 0.2, 0.36, 0.5, 5, 0.1, 2), bx, 0.68, bz - 0.7));
    BOXES.push({ x: KITCHEN.x + bx, z: KITCHEN.z + bz, hw: 0.6, hd: 1.1 });

    // Sign, hanging cloths and roofline.
    const board = this.board;
    board.map = board.emissiveMap = signTexture();
    this.cutaway(board);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.62, 0.06), [
      wood, wood, wood, wood,
      board, wood,
    ]);
    paint(sign.geometry, 0x8d6240);
    sign.position.set(0, 2.86, hd + 0.66);
    sign.rotation.x = 0.06;
    sign.castShadow = true;
    root.add(sign);
    for (const x of [-0.8, 0.8]) b.add(plain, beam(V(x, 3.13, hd + 0.62), V(x, 3.32, hd + 0.3), 0.012, 0.012, { sides: 4 }), 0xcdb78c);
    b.add(cloth[1]!, at(hanging(0.8, 1.35, 1), -px - 0.05, 2.42, 1.55, Math.PI / 2));
    b.add(cloth[2]!, at(hanging(0.95, 1.5, 4), px + 0.05, 2.42, -1.2, Math.PI / 2));
    b.add(cloth[3]!, at(hanging(0.8, 1.2, 7), px + 0.05, 2.42, 1.5, Math.PI / 2));

    // Toritos de Pucará on the ridge, a pair of ceramic bulls that look after a house.
    for (const s of [-1, 1]) {
      const X = s * 0.24;
      const Y = 4.05;
      b.add(clay, at(blob(0.13, 2, 0.06), X, Y + 0.12, 0, 0, 0, 0, [1.35, 0.9, 0.85]), 0xc65a2c);
      b.add(clay, at(blob(0.085, 2, 0.05), X + s * 0.17, Y + 0.2, 0), 0xc65a2c);
      for (const q of [-1, 1]) {
        b.add(clay, beam(V(X + s * 0.17, Y + 0.25, q * 0.05), V(X + s * 0.2, Y + 0.35, q * 0.12), 0.018, 0.006, { sides: 5, bow: 0.1 }), 0xf2e3c2);
        for (const e of [-1, 1]) b.add(clay, beam(V(X + e * 0.1, Y + 0.08, q * 0.06), V(X + e * 0.11, Y - 0.06, q * 0.07), 0.035, 0.028, { sides: 6 }), 0xc65a2c);
      }
      b.add(plain, at(new THREE.TorusGeometry(0.1, 0.014, 6, 16), X, Y + 0.14, 0, Math.PI / 2, 0, 0), TEXTILE.cream);
    }
    b.build(root);

    this.buildRoof(r);
    this.bunting = this.buildBunting();
    root.add(this.bunting);

    this.flameMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, k: { value: 0 } },
      vertexShader: `varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 v; uniform float t, k;
        void main(){ float x = (v.x - 0.5) * 2.0; float y = v.y; float s = 0.0;
        for (int i = 0; i < 4; i++) { float f = float(i); float cx = -0.6 + f * 0.4 + sin(t * (2.0 + f) + f * 2.1 + y * 4.0) * 0.10 * y; float h = 0.5 + 0.35 * sin(t * (3.1 + f * 0.7) + f * 4.0);
          float w = 0.30 * (1.0 - y / max(h, 0.1)); s = max(s, smoothstep(0.0, 0.6, 1.0 - abs(x - cx) / max(w, 0.001)) * step(y, h)); }
        gl_FragColor = vec4(mix(vec3(3.0,0.55,0.06), vec3(5.0,2.4,0.5), s * (1.0 - y)) * s * k, 1.0); }`,
    });
    this.flames = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.42), this.flameMat);
    this.flames.position.set(o.x, K.deck + 0.96, o.z + 0.42);
    this.flames.renderOrder = 7;
    this.stove = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.03, 16), this.embers);
    this.stove.position.set(K.potX, K.counterY + 0.1, cz - 0.05);
    root.add(this.flames, this.stove);

    this.house.position.set(0.2, 2.75, 1.45);
    this.fire.position.set(o.x, K.deck + 1.0, o.z + 1.35);
    root.add(this.house, this.fire);
  }

  /** Dissolves whatever stands between the camera and the cook while she is under the roof. Lift makes small hanging things go whole. */
  cutaway(m: THREE.MeshStandardMaterial, all = false, lift = 0) {
    const prev = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, gl) => {
      prev.call(m, s, gl);
      s.uniforms.uCut = this.cut;
      s.uniforms.uCook = this.cook;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${IN_THE_WAY}`).replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uCut > 0.0) {
          float gone = ${all ? 'uCut' : `inTheWay(vAtmoW + vec3(0.0, ${lift.toFixed(2)}, 0.0))`};
          float d = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
          if (d < gone * 1.02) discard;
        }`,
      );
    };
    m.customProgramCacheKey = () => `${key}|cut${all}${lift}`;
  }

  private buildRoof(r: () => number) {
    const thatch = surf({ kind: 'thatch', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, bump: 1.6, moss: 0.16, scale: 0.4 });
    this.cutaway(thatch, true);
    const list: THREE.BufferGeometry[] = [];
    const hw = KITCHEN.w / 2 + 0.55;
    const run = KITCHEN.d / 2 + 0.95;
    for (const side of [-1, 1]) for (let layer = 0; layer < 5; layer++) {
      const t0 = Math.max(0, layer * 0.2 - 0.05);
      const t1 = Math.min(1, layer * 0.2 + 0.24);
      const nx = 64;
      const nz = 5;
      const top = new THREE.PlaneGeometry(hw * 2, 1, nx, nz);
      const p = top.attributes.position!;
      const uv = top.attributes.uv!;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const v = 0.5 - p.getY(i);
        const rag = v > 0.9 ? (noise2(x * 7 + layer * 9, side * 3 + 5, 6) - 0.4) * 0.11 : 0;
        const t = t0 + (t1 - t0) * v + rag;
        const sag = Math.sin((x / hw) * 1.57) ** 2 * 0.06 - Math.sin(t * Math.PI) * 0.07;
        const lift = 0.10 + v * 0.06 + (noise2(x * 1.6, t * 4 + layer, 8) - 0.5) * 0.09;
        p.setXYZ(i, x + (noise2(t * 5, side + 4, 2) - 0.5) * 0.1, 3.86 - t * 1.66 + lift + sag, side * t * run);
        uv.setXY(i, x * 1.0 + layer * 0.37, t * run);
        const k = (0.62 + v * 0.45) * (0.85 + noise2(x * 2.2, layer + side, 4) * 0.35);
        const c = new THREE.Color(0xc09a55).lerp(new THREE.Color(0x8d7a50), noise2(x * 0.7, t * 3, 12)).multiplyScalar(k);
        col.set([c.r, c.g, c.b], i * 3);
      }
      top.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (side < 0) {
        const id = top.index!;
        for (let i = 0; i < id.count; i += 3) {
          const a = id.getX(i);
          id.setX(i, id.getX(i + 1));
          id.setX(i + 1, a);
        }
      }
      top.computeVertexNormals();
      list.push(top);
      if (layer === 4) {
        const under = top.clone();
        const q = under.attributes.position!;
        for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) - 0.13);
        list.push(under);
      }
    }
    for (let i = 0; i < 26; i++) {
      const x = -hw + (i / 25) * hw * 2;
      const g = at(softBox(0.42, 0.24, 0.62, 0.35, 3, 0.2, i), x, 4.0 + (r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.15);
      paint(g, new THREE.Color(0xa88548).multiplyScalar(0.75 + r() * 0.3), 0.3);
      list.push(g);
    }
    const m = new THREE.Mesh(merge(list), thatch);
    m.castShadow = m.receiveShadow = true;
    this.root.add(m);
  }

  private buildBunting(): THREE.Mesh {
    const g: THREE.BufferGeometry[] = [];
    const pal = Object.values(TEXTILE).slice(0, 7);
    const strand = (a: THREE.Vector3, b: THREE.Vector3, n: number, sag: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push(a.clone().lerp(b, t).add(V(0, -Math.sin(t * Math.PI) * sag, 0)));
      }
      g.push(paint(tube(pts, 0.008, n * 2, 4), 0xcdb78c));
      const dir = b.clone().sub(a).normalize();
      for (let i = 1; i < n; i++) {
        const p = pts[i]!;
        const w = 0.13;
        const h = 0.24;
        const f = new THREE.BufferGeometry();
        const l = p.clone().addScaledVector(dir, -w);
        const q = p.clone().addScaledVector(dir, w);
        f.setAttribute('position', new THREE.Float32BufferAttribute([l.x, l.y, l.z, q.x, q.y, q.z, l.x, l.y - h * 0.7, l.z, q.x, q.y - h * 0.7, q.z, p.x, p.y - h, p.z], 3));
        f.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3]);
        f.computeVertexNormals();
        g.push(paint(f, pal[i % pal.length]!));
      }
    };
    const hw = KITCHEN.w / 2;
    strand(V(-hw - 0.2, 2.75, 3.6), V(-10.6, 1.75, 5.2), 15, 0.7);
    strand(V(-hw - 0.3, 2.75, -3.2), V(-9.6, 2.9, -5.6), 14, 0.7);
    strand(V(hw + 0.2, 2.75, 3.5), V(hw + 4.2, 1.6, 4.2), 11, 0.5);
    const mat = surf({ kind: 'plain', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 });
    const m = new THREE.Mesh(merge(g), mat);
    m.castShadow = true;
    return m;
  }

  update(dt: number, time: number, night: number, blocked: boolean, cook: THREE.Vector3) {
    const f = this.cut;
    f.value += ((blocked ? 1 : 0) - f.value) * (1 - Math.exp(-dt * 8));
    if (!blocked && f.value < 0.03) f.value = 0;
    this.board.emissiveIntensity = night * 0.55;
    this.cook.value.set(cook.x, cook.y + 1.2, cook.z);
    const flick = 0.9 + 0.1 * Math.sin(time * 9.1) * Math.sin(time * 5.3) + 0.05 * Math.sin(time * 17);
    this.house.intensity = (4.4 - night * 1.4) * (0.97 + flick * 0.03);
    this.fire.intensity = this.heat * (5 - night * 1.2) * flick;
    this.embers.emissiveIntensity = this.heat * 3.2 * flick;
    this.inner.emissiveIntensity = this.heat * 1.5 * flick;
    this.flameMat.uniforms.t!.value = time;
    this.flameMat.uniforms.k!.value = this.heat;
    this.flames.visible = this.heat > 0.02;
  }
}
