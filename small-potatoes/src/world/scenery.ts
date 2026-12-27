import * as THREE from 'three';
import { fbm, noise2, pick, rng, TAU } from '../core/math';
import { at, beam, blob, Builder, merge, paint, softBox } from './geo';
import { bedMask, CHANNEL_X, groundAt, halfWidth, KITCHEN, LEVELS, OBSTACLES, onDeck, pathDistance, sAt, SPRING, SPRING_Y, wildness, zAt } from './layout';
import { noiseTex, surf, TEXTILE, textileTexture } from './materials';
import { flowerClump, grassTuft, leaf, plantGeo, quenua, stillLeaf } from './plants';

/** Grass, trees, wildflowers and shrines. */
export class Scenery {
  readonly root = new THREE.Group();
  private grass: THREE.InstancedMesh[] = [];
  private grassFull: number[] = [];
  private bloomMesh: THREE.InstancedMesh;
  private bloomAmt = 0;

  constructor() {
    this.buildGrass();
    this.buildTrees();
    this.bloomMesh = this.buildWildflowers();
    this.buildApacheta();
    this.buildProps();
  }

  private open(x: number, z: number): boolean {
    if (onDeck(x, z)) return false;
    if (Math.abs(x - KITCHEN.x) < 5 && Math.abs(z - KITCHEN.z) < 3.6) return false;
    const q = ((x - SPRING.x) / (SPRING.rx + 0.5)) ** 2 + ((z - SPRING.z) / (SPRING.rz + 0.5)) ** 2;
    return q > 1 && bedMask(x, z) < 0.05;
  }

  private buildGrass() {
    const r = rng(12);
    const c = new THREE.Color();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const mat = surf({ kind: 'leaf', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, wind: 0.55, thin: true, roughness: 0.9, scale: 0.7 });
    for (const [tall, count] of [[false, 21000], [true, 1700]] as const) {
      const geo = grassTuft(tall ? 5 : 3, tall);
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      let n = 0;
      let guard = 0;
      while (n < count && guard++ < count * 12) {
        const L = pick(r, LEVELS);
        const s = L.back + r() * (L.front - L.back - 0.3);
        const x = (r() * 2 - 1) * (halfWidth(s) + 1.5);
        const z = zAt(s, x);
        if (!this.open(x, z)) continue;
        const pd = pathDistance(x, z);
        if (pd < 1.15 + r() * 0.5) continue;
        const patch = fbm(x * 0.16 + 5, z * 0.16 + 5, 3, 61);
        const wallNear = s - L.back < 0.55;
        if (tall ? patch < 0.52 && !wallNear && r() > 0.12 : patch < 0.4 && r() > 0.45 && !wallNear) continue;
        const k = 0.75 + r() * 0.6;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * TAU);
        m.compose(new THREE.Vector3(x, groundAt(x, z) - 0.015, z), q, new THREE.Vector3(k * 1.15, k * (tall ? 1 : 1.15), k * 1.15));
        mesh.setMatrixAt(n, m);
        if (tall) c.set(0xb5a052).lerp(new THREE.Color(0x8e9a48), r());
        else c.set(0x5d8f2e).lerp(new THREE.Color(0xa3b04a), noise2(x * 0.3, z * 0.3, 8) * 0.9 * r() + 0.1);
        c.multiplyScalar(0.8 + r() * 0.35);
        mesh.setColorAt(n, c);
        n++;
      }
      mesh.count = n;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.grass.push(mesh);
      this.grassFull.push(n);
    }
  }

  setDensity(k: number) {
    this.grass.forEach((g, i) => (g.count = Math.floor(this.grassFull[i]! * k)));
  }

  private buildTrees() {
    const bark = surf({ kind: 'wood', color: 0xffffff, vertexColors: true, bump: 1.8, roughness: 0.8 });
    const spots: [number, number, number, number][] = [
      [17.6, 1.6, 1.5, 3], [-22.6, 4.6, 1.35, 9], [-21.6, -3, 1.1, 14], [15.2, -8.8, 1.05, 21], [-26.4, 15, 1.2, 5], [25.4, 16.2, 1.25, 33], [-10.8, -25.6, 0.95, 17], [27.4, 23.4, 1.0, 41],
    ];
    const wood: THREE.BufferGeometry[] = [];
    const leaves: THREE.BufferGeometry[] = [];
    for (const [x, s, k, seed] of spots) {
      const z = zAt(s, x);
      const y = groundAt(x, z);
      const t = quenua(seed);
      wood.push(at(t.wood, x, y, z, seed, 0, 0, k));
      leaves.push(at(t.leaves, x, y, z, seed, 0, 0, k));
      OBSTACLES.push({ x, z, r: 0.35 * k });
    }
    const w = new THREE.Mesh(merge(wood), bark);
    const l = new THREE.Mesh(merge(leaves), surf({ kind: 'leaf', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, thin: true, roughness: 0.8, scale: 0.8 }));
    for (const m of [w, l]) {
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
    }
    // Cantuta bushes, the bell flower on every other Andean textile.
    const r = rng(55);
    const bushes: THREE.BufferGeometry[] = [];
    for (const [bx, bs] of [[4.0, -4.9], [13.9, -4.6], [14.4, 4.2], [-9.6, -4.9], [-19.8, 0.6], [2.6, 25], [-3.4, 25.1], [-14.8, 16.2], [14.6, 10.4], [9.4, -21.4]] as const) {
      const bz = zAt(bs, bx);
      const by = groundAt(bx, bz);
      const parts: THREE.BufferGeometry[] = [];
      parts.push(paint(at(blob(0.5, 2, 0.2, 2.2, bx), 0, 0.4, 0, 0, 0, 0, [1, 0.95, 1]), 0x24401f));
      for (let i = 0; i < 230; i++) {
        const u = r();
        const a = r() * TAU;
        const q = Math.sqrt(1 - u * u) * 0.62;
        const d = new THREE.Vector3(Math.cos(a) * q, u * 0.95 + 0.05, Math.sin(a) * q);
        const g = at(leaf(0.21, 0.12, 0.3), d.x, d.y, d.z, -a + Math.PI / 2, -u * 0.7 + (r() - 0.5));
        const n = g.attributes.normal!;
        const v = d.clone().setY(d.y * 0.8 + 0.1).normalize();
        for (let k = 0; k < n.count; k++) n.setXYZ(k, v.x, v.y, v.z);
        parts.push(paint(g, new THREE.Color(0x3f6a32).lerp(new THREE.Color(0x7c9a48), r()).multiplyScalar(0.55 + u * 0.6)));
        if (i % 5 === 0) {
          const f = at(new THREE.CylinderGeometry(0.012, 0.036, 0.13, 7, 1, true), d.x * 1.1, d.y * 1.02 - 0.04, d.z * 1.1, a, 0.35);
          parts.push(paint(f, i % 10 ? 0xd9215a : 0xf07a2e, 0.35));
        }
      }
      bushes.push(at(merge(parts), bx, by - 0.05, bz, r() * 6, 0, 0, 0.85 + r() * 0.5));
      OBSTACLES.push({ x: bx, z: bz, r: 0.45 });
    }
    const b = new THREE.Mesh(merge(bushes), stillLeaf);
    b.castShadow = b.receiveShadow = true;
    this.root.add(b);
  }

  private buildWildflowers(): THREE.InstancedMesh {
    const r = rng(71);
    const g = flowerClump(8);
    const mat = surf({ kind: 'leaf', color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, wind: 0.3, thin: true });
    const n = 900;
    const m = new THREE.InstancedMesh(g, mat, n);
    const q = new THREE.Quaternion();
    const pal = [0xff7fb4, 0xffd35a, 0xffffff, 0xb58cff, 0xff9a6a].map((c) => new THREE.Color(c));
    let i = 0;
    while (i < n) {
      const L = pick(r, LEVELS);
      const s = L.back + 0.3 + r() * (L.front - L.back - 0.8);
      const x = (r() * 2 - 1) * halfWidth(s);
      const z = zAt(s, x);
      if (!this.open(x, z) || pathDistance(x, z) < 1.4) continue;
      const k = 0.55 + r() * 0.5;
      m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, groundAt(x, z) - 0.02, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * TAU), new THREE.Vector3(k, k, k)));
      m.setColorAt(i, pick(r, pal));
      i++;
    }
    m.count = 120;
    m.receiveShadow = true;
    m.frustumCulled = false;
    this.root.add(m);
    return m;
  }

  /** 0 = a few wildflowers, 1 = every terrace in flower. */
  setBloom(v: number) {
    this.bloomAmt = v;
    this.bloomMesh.count = Math.round(120 + this.bloomAmt * 780);
  }

  /** Stone offering cairn at the top of the ridge, with weavings tied to a pole. */
  private buildApacheta() {
    const r = rng(17);
    const b = new Builder();
    const stone = surf({ kind: 'stone', color: 0xffffff, vertexColors: true, moss: 0.35, scale: 0.6, bump: 1.4 });
    const x = 5.2;
    const z = zAt(-27.4, x);
    const y = LEVELS[7]!.h;
    for (let ring = 0; ring < 8; ring++) {
      const rad = 0.95 * (1 - ring / 8.6);
      const n = Math.max(1, Math.round(rad * 9));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + ring;
        b.add(stone, at(blob(0.24 - ring * 0.012, 2, 0.24, 1.5, ring * 9 + i), x + Math.cos(a) * rad, y + 0.12 + ring * 0.2, z + Math.sin(a) * rad, r() * 6, 0, 0, [1.15, 0.62, 1]), new THREE.Color(0xa3967f).multiplyScalar(0.7 + r() * 0.4), 0.2);
      }
    }
    b.add(surf({ kind: 'wood', color: 0xffffff, vertexColors: true }), beam(new THREE.Vector3(x, y, z), new THREE.Vector3(x + 0.15, y + 3.6, z), 0.06, 0.035, { seed: 4, bow: 0.03 }), 0x7a5233, 0.3);
    const cloth = surf({ kind: 'cloth', color: 0xffffff, map: textileTexture(77), side: THREE.DoubleSide, wind: 0.02 });
    for (let k = 0; k < 4; k++) {
      const g = new THREE.PlaneGeometry(0.9, 0.42, 14, 3);
      const p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 7 + k * 2) * 0.09 * (p.getX(i) + 0.5));
      g.computeVertexNormals();
      b.add(cloth, at(g.translate(0.45, 0, 0), x + 0.14, y + 3.35 - k * 0.46, z, 0.5 + k * 0.5));
    }
    b.build(this.root);
    OBSTACLES.push({ x, z, r: 1.15 });
    const bench = new Builder();
    const sb = surf({ kind: 'stone', color: 0xffffff, vertexColors: true, moss: 0.4, scale: 0.45, bump: 1.3 });
    const bx = -4.4;
    const bz = zAt(-26.2, bx);
    bench.add(sb, at(softBox(1.8, 0.16, 0.55, 0.12, 3, 0.1, 3), bx, y + 0.46, bz), 0xa99b86);
    for (const s of [-0.6, 0.6]) bench.add(sb, at(softBox(0.34, 0.5, 0.48, 0.16, 2, 0.2, 5 + s), bx + s, y + 0.18, bz), 0x8f8470);
    bench.add(surf({ kind: 'cloth', color: 0xffffff, map: textileTexture(31), side: THREE.DoubleSide }), at(softBox(1.2, 0.05, 0.6, 0.1, 5, 0.1, 5), bx, y + 0.56, bz));
    bench.build(this.root);
    OBSTACLES.push({ x: bx, z: bz, r: 0.6 });
  }

  private buildProps() {
    const b = new Builder();
    const r = rng(29);
    const wood = surf({ kind: 'wood', color: 0xffffff, vertexColors: true, bump: 1.2 });
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    // Poles the kitchen bunting is strung from.
    for (const [lx, h, lz] of [[-10.6, 1.8, 5.2], [-9.6, 2.95, -5.6], [KITCHEN.w / 2 + 4.2, 1.65, 4.2]] as const) {
      const x = KITCHEN.x + lx;
      const z = KITCHEN.z + lz;
      const y = groundAt(x, z);
      b.add(wood, beam(new THREE.Vector3(x, y - 0.1, z), new THREE.Vector3(x, KITCHEN.y + h, z), 0.06, 0.045, { seed: lx, bow: 0.02 }), 0x7a5233, 0.3);
      b.add(plain, at(blob(0.08, 1, 0.05), x, KITCHEN.y + h + 0.03, z), TEXTILE.red);
    }
    // Chakitaqlla, the Andean foot plough, leaning by the first terrace wall, and hay bundles.
    const x = 3.6;
    const z = zAt(20.3, x);
    b.add(wood, beam(new THREE.Vector3(x, 0, z + 0.5), new THREE.Vector3(x + 0.12, 1.7, z), 0.035, 0.03, { seed: 2, bow: 0.05 }), 0x8d6240);
    b.add(wood, beam(new THREE.Vector3(x - 0.16, 0.42, z + 0.42), new THREE.Vector3(x + 0.2, 0.42, z + 0.42), 0.025), 0x6f4a2d);
    for (const [hx, hs] of [[-14.6, -4.7], [-13.6, -5.0], [16.4, 9.2], [12.4, -9.8]] as const) {
      const hz = zAt(hs, hx);
      const y = groundAt(hx, hz);
      for (let k = 0; k < 26; k++) {
        const a = r() * TAU;
        const q = r() * 0.3;
        b.add(plain, beam(new THREE.Vector3(hx + Math.cos(a) * q * 1.4, y, hz + Math.sin(a) * q * 1.4), new THREE.Vector3(hx + Math.cos(a) * q * 0.7, y + 0.9 + r() * 0.3, hz + Math.sin(a) * q * 0.7), 0.05, 0.02, { sides: 5, seed: k }), new THREE.Color(0xc7a457).multiplyScalar(0.7 + r() * 0.4), 0.3);
      }
      b.add(plain, at(new THREE.TorusGeometry(0.27, 0.035, 6, 16), hx, y + 0.62, hz, 0, Math.PI / 2), TEXTILE.magenta);
      OBSTACLES.push({ x: hx, z: hz, r: 0.4 });
    }
    b.build(this.root);
  }
}

const WATER_FS = /* glsl */ `
{
  vec2 p = vWp.xz;
  float t = uT;
  float a = texture2D(uNoise, p * 0.16 + vec2(t * 0.012, t * 0.008)).r;
  float b = texture2D(uNoise, p * 0.31 - vec2(t * 0.017, -t * 0.011)).r;
  float c = texture2D(uNoise, p * 0.09 + (a - 0.5) * 0.1 + t * 0.004).g;
  wH = a + b * 0.6;
  float edge = smoothstep(0.55, 1.0, vEdge);
  vec3 deep = mix(vec3(0.03, 0.20, 0.22), vec3(0.02, 0.36, 0.38), uWarm);
  vec3 shal = mix(vec3(0.20, 0.50, 0.44), vec3(0.24, 0.74, 0.66), uWarm);
  diffuseColor.rgb = mix(deep, shal, edge * 0.85 + (a - 0.5) * 0.5);
  float caustic = smoothstep(0.16, 0.02, c);
  diffuseColor.rgb += vec3(0.20, 0.34, 0.28) * caustic * 0.6;
  float foam = smoothstep(0.90, 1.0, vEdge + (b - 0.5) * 0.12);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.84, 0.78), foam * 0.6);
}`;

export class Spring {
  readonly root = new THREE.Group();
  private mat: THREE.MeshStandardMaterial;
  private t = { value: 0 };
  private warm = { value: 0 };
  private falls: THREE.ShaderMaterial;
  private fallLight = { value: new THREE.Color() };

  constructor() {
    const g = new THREE.CircleGeometry(1, 56, 0, TAU);
    const rings: number[] = [];
    const idx: number[] = [];
    const edge: number[] = [];
    const nR = 10;
    const nA = 56;
    for (let j = 0; j <= nR; j++) for (let i = 0; i <= nA; i++) {
      const a = (i / nA) * TAU;
      const q = (j / nR) * 1.02;
      rings.push(Math.cos(a) * q * SPRING.rx, 0, Math.sin(a) * q * SPRING.rz);
      edge.push(j / nR);
      if (j < nR && i < nA) {
        const k = j * (nA + 1) + i;
        idx.push(k, k + 1, k + nA + 1, k + 1, k + nA + 2, k + nA + 1);
      }
    }
    g.dispose();
    const w = new THREE.BufferGeometry();
    w.setAttribute('position', new THREE.Float32BufferAttribute(rings, 3));
    w.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
    w.setIndex(idx);
    w.computeVertexNormals();
    this.mat = new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.9, color: 0xffffff });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: noiseTex };
      s.uniforms.uT = this.t;
      s.uniforms.uWarm = this.warm;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEdge; varying float vEdge; varying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = aEdge; vWp = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vEdge; varying vec3 vWp; uniform sampler2D uNoise; uniform float uT, uWarm; float wH;')
        .replace('#include <color_fragment>', WATER_FS)
        .replace(
          '#include <normal_fragment_maps>',
          `{ vec2 p = vWp.xz; float t = uT; vec2 e = vec2(0.03, 0.0);
            #define WH(q) (texture2D(uNoise, (q) * 0.16 + vec2(t * 0.012, t * 0.008)).r + texture2D(uNoise, (q) * 0.31 - vec2(t * 0.017, -t * 0.011)).r * 0.6)
            float h0 = WH(p); vec3 wn = normalize(vec3((h0 - WH(p + e.xy)) * 2.2, 1.0, (h0 - WH(p + e.yx)) * 2.2)); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{ float fr = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 4.0); outgoingLight = mix(outgoingLight, uAtmo[0].rgb * 1.1, fr * 0.55); }
          #include <opaque_fragment>`,
        );
    };
    const water = new THREE.Mesh(w, this.mat);
    water.position.set(SPRING.x, SPRING_Y, SPRING.z);
    water.receiveShadow = true;
    this.root.add(water);

    // Overflow: a stone channel that drops a thin fall down each terrace wall, Inca style.
    const stone = surf({ kind: 'stone', color: 0xffffff, vertexColors: true, moss: 0.62, scale: 0.42 });
    const b = new Builder();
    const r = rng(41);
    const strips: THREE.BufferGeometry[] = [];
    const sheet = (pts: THREE.Vector3[], wd: number) => {
      const pos: number[] = [];
      const uv: number[] = [];
      const id: number[] = [];
      let l = 0;
      pts.forEach((p, i) => {
        if (i) l += p.distanceTo(pts[i - 1]!);
        pos.push(p.x - wd / 2, p.y, p.z, p.x + wd / 2, p.y, p.z);
        uv.push(0, l, 1, l);
        if (i) {
          const k = (i - 1) * 2;
          id.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
        }
      });
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      q.setIndex(id);
      q.computeVertexNormals();
      strips.push(q);
    };
    let z0 = SPRING.z + SPRING.rz * 0.62;
    for (let li = 3; li >= 0; li--) {
      const y = LEVELS[li]!.h + 0.07;
      const zEdge = zAt(LEVELS[li]!.front, CHANNEL_X) + 0.14;
      const pts: THREE.Vector3[] = [];
      const n = Math.ceil((zEdge - z0) / 0.5);
      for (let i = 0; i <= n; i++) pts.push(new THREE.Vector3(CHANNEL_X, y, z0 + ((zEdge - z0) * i) / n));
      const low = li ? LEVELS[li - 1]!.h + 0.08 : -2.4;
      for (let i = 1; i <= 6; i++) {
        const t = i / 6;
        pts.push(new THREE.Vector3(CHANNEL_X, y + (low - y) * t * t, zEdge + 0.26 * Math.sqrt(t)));
      }
      sheet(pts, 0.36);
      for (let zz = z0; zz < zEdge; zz += 0.45) for (const s of [-1, 1]) b.add(stone, at(softBox(0.22, 0.24, 0.47, 0.2, 2, 0.25, Math.floor(r() * 50)), CHANNEL_X + s * 0.3, y, zz + 0.2, (r() - 0.5) * 0.15), new THREE.Color(0x958873).multiplyScalar(0.72 + r() * 0.35), 0.2);
      z0 = zEdge + 0.2;
    }
    b.build(this.root);
    this.falls = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uNoise: { value: noiseTex }, t: this.t, uL: this.fallLight },
      vertexShader: `varying vec2 v; varying float vV; void main(){ v = uv; vV = abs(normal.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 v; varying float vV; uniform sampler2D uNoise; uniform float t; uniform vec3 uL;
        void main(){ float n = texture2D(uNoise, vec2(v.x * 0.35, v.y * 0.10 - t * 0.22)).b; float m = texture2D(uNoise, vec2(v.x * 0.8, v.y * 0.3 - t * 0.5)).b;
        float w = smoothstep(0.35, 0.75, n * 0.6 + m * 0.5); float e = smoothstep(0.0, 0.18, v.x) * smoothstep(1.0, 0.82, v.x);
        vec3 c = mix(vec3(0.16,0.36,0.36), vec3(0.85,0.95,0.95), w * mix(0.95, 0.35, vV)) * uL; gl_FragColor = vec4(c, e * mix(0.45 + w * 0.5, 0.8, vV)); }`,
    });
    const f = new THREE.Mesh(merge(strips), this.falls);
    f.renderOrder = 3;
    this.root.add(f);
    // Lily-like rosettes and wet pebbles at the rim.
    const petals: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 11; i++) {
      const a = r() * TAU;
      const x = SPRING.x + Math.cos(a) * (SPRING.rx + 0.8);
      const z = SPRING.z + Math.sin(a) * (SPRING.rz + 0.8);
      if (wildness(x, z) > 0.5 || sAt(x, z) > 7) continue;
      petals.push(at(plantGeo(i % 2 ? 'succulent' : 'fern', '#4a8a44', '#ff9fc4', i, true), x, KITCHEN.y, z, a, 0, 0, 0.9));
    }
    const pm = new THREE.Mesh(merge(petals), stillLeaf);
    pm.castShadow = true;
    this.root.add(pm);
  }

  update(dt: number, warm: number, light: THREE.Color) {
    this.t.value += dt * 1.6;
    this.warm.value += (warm - this.warm.value) * Math.min(1, dt);
    this.fallLight.value.copy(light);
  }
}
