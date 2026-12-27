import * as THREE from 'three';
import type { V3 } from './util';
import { Rng, YARN, sat } from './util';

/**
 * Tiling 3D strand field, sampled by rest position so fur needs no UV unwrap.
 * R strand height, GB strand tilt, A tone.
 */
let strands: THREE.Data3DTexture | null = null;
function strandField(): THREE.Data3DTexture {
  if (strands) return strands;
  const N = 64;
  const C = 14;
  const rng = new Rng(7);
  const cells = Array.from({ length: C * C * C }, () => ({
    x: rng.next(),
    y: rng.next(),
    z: rng.next(),
    h: rng.range(0.55, 1),
    tx: rng.next(),
    ty: rng.next(),
    tone: rng.next(),
  }));
  const data = new Uint8Array(N * N * N * 4);
  const w = (i: number) => ((i % C) + C) % C;
  let o = 0;
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [px, py, pz] = [(x / N) * C, (y / N) * C, (z / N) * C];
        const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
        let best = 9;
        let cell = cells[0]!;
        for (let k = -1; k <= 1; k++)
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const c = cells[w(ix + i) + C * (w(iy + j) + C * w(iz + k))]!;
              const d =
                (ix + i + c.x - px) ** 2 + (iy + j + c.y - py) ** 2 + (iz + k + c.z - pz) ** 2;
              if (d < best) {
                best = d;
                cell = c;
              }
            }
        const cone = Math.max(0, 1 - Math.sqrt(best) * 0.95);
        data[o++] = Math.min(255, 255 * cone * cell.h * 1.25);
        data[o++] = 255 * cell.tx;
        data[o++] = 255 * cell.ty;
        data[o++] = 255 * cell.tone;
      }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  strands = t;
  return t;
}

/** Banded Andean weave: stripes, stepped diamonds, zigzags and little eyes. */
let weave: THREE.DataTexture | null = null;
function weaveTexture(): THREE.DataTexture {
  if (weave) return weave;
  const W = 64;
  const H = 128;
  const Y = YARN;
  type Band = [number, V3, V3, (x: number, y: number, h: number) => boolean];
  const plain = () => false;
  const diamond = (x: number, y: number, h: number) => {
    const dx = Math.abs(((x + 8) % 16) - 8) >> 1;
    const dy = Math.abs(y - (h - 1) / 2) / 2;
    const d = Math.floor(dx + dy);
    return d < h / 4 && d !== 1;
  };
  const zig = (x: number, y: number, h: number) => {
    const c = Math.abs((x % 16) - 8) * ((h - 4) / 8) + 1;
    return y >= c - 1 && y < c + 2;
  };
  const steps = (x: number, y: number, h: number) => y < (Math.floor((x % 16) / 4) + 1) * (h / 4) - 1;
  const eyes = (x: number, y: number, h: number) => {
    const r = Math.max(Math.abs((x % 10) - 4.5), Math.abs(y - (h - 1) / 2));
    return r < 3.6 && !(r > 1 && r < 2.6);
  };
  const bands: Band[] = [
    [4, Y.cochineal, Y.cochineal, plain],
    [16, Y.cochineal, Y.cream, diamond],
    [3, Y.marigold, Y.marigold, plain],
    [3, Y.indigo, Y.indigo, plain],
    [12, Y.turquoise, Y.cream, zig],
    [3, Y.indigo, Y.indigo, plain],
    [3, Y.magenta, Y.magenta, plain],
    [10, Y.marigold, Y.cochineal, eyes],
    [3, Y.magenta, Y.magenta, plain],
    [7, Y.cream, Y.cream, plain],
    [12, Y.magenta, Y.marigold, steps],
    [3, Y.cream, Y.cream, plain],
    [16, Y.indigo, Y.marigold, diamond],
    [3, Y.cream, Y.cream, plain],
    [12, Y.cochineal, Y.turquoise, zig],
    [18, Y.cochineal, Y.cochineal, plain],
  ];
  const data = new Uint8Array(W * H * 4);
  const rng = new Rng(3);
  const c = new THREE.Color();
  let y = 0;
  for (const [h, a, b, motif] of bands)
    for (let r = 0; r < h && y < H; r++, y++)
      for (let x = 0; x < W; x++) {
        const s = motif(x, r, h) ? b : a;
        const k = rng.range(0.84, 1.08);
        c.setRGB(s[0] * k, s[1] * k, s[2] * k).convertLinearToSRGB();
        data.set([c.r * 255, c.g * 255, c.b * 255, 255].map((v) => Math.min(255, v)), (y * W + x) * 4);
      }
  const t = new THREE.DataTexture(data, W, H);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  weave = t;
  return t;
}

export interface CoatLook {
  /** Strands per metre for long fur, then for short fur. */
  fine: number;
  short: number;
  /** Curl clumps per metre, and how much they shape the fleece, 0..1. */
  clump: number;
  clumpMix: number;
  /** Stretch of strands along the body, below 1 for long combed hair. */
  stretch: number;
  /** Direction hair is combed, in the rest pose. */
  comb: V3;
  /** Brightness at the roots. */
  root: number;
  /** Strand to strand tone change. */
  tone: number;
  /** Soft light caught at the silhouette. */
  rim: number;
}

export interface CoatUniforms {
  uShells: { value: number };
  uFurLen: { value: number };
  uPlump: { value: number };
  uBreath: { value: number };
  uSway: { value: THREE.Vector3 };
  uWet: { value: THREE.Vector2 };
}

export function coatMaterial(look: CoatLook, transparent = false): THREE.MeshStandardMaterial & {
  coat: CoatUniforms;
} {
  const coat: CoatUniforms = {
    uShells: { value: 1 },
    uFurLen: { value: 1 },
    uPlump: { value: 0 },
    uBreath: { value: 0 },
    uSway: { value: new THREE.Vector3() },
    uWet: { value: new THREE.Vector2(0, 0) },
  };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  if (transparent) m.transparent = true;
  else {
    m.alphaToCoverage = true;
    // Coverage reads the shader's alpha, but the frame keeps its own, or strands
    // would punch see-through edges into the canvas.
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.ZeroFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
  }
  m.customProgramCacheKey = () => 'small-potatoes-coat';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, coat, {
      uHard: coatDetail.hard,
      uStrand: { value: strandField() },
      uWeave: { value: weaveTexture() },
      uScale: { value: new THREE.Vector4(look.fine / 14, look.short / 14, look.clump / 14, look.stretch) },
      uLook: { value: new THREE.Vector4(look.clumpMix, look.root, look.tone, look.rim) },
      uComb: { value: new THREE.Vector3(...look.comb) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aFur;
        uniform float uShells, uFurLen, uPlump, uBreath;
        uniform vec3 uSway, uComb;
        varying vec3 vRest;
        varying vec4 vFur;
        varying vec2 vWeave;
        varying float vShell;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Outermost shell first, so the depth test rejects most of what lies under it.
        float shell = 1.0 - float(gl_InstanceID) / max(uShells - 1.0, 1.0);
        vec3 lay = uComb - normal * dot(uComb, normal);
        float reach = aFur.x * uFurLen;
        transformed += normal * (uBreath * aFur.z + uPlump * step(aFur.w, 0.5) * aFur.x);
        transformed += (normal * shell + (lay + uSway) * shell * shell) * reach;
        vRest = position;
        vFur = aFur;
        vWeave = uv;
        vShell = shell;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        // Hairless parts only need the innermost pass.
        if (gl_InstanceID < int(uShells) - 1 && aFur.w > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform highp sampler3D uStrand;
        uniform sampler2D uWeave;
        uniform vec4 uScale, uLook;
        uniform vec2 uWet;
        uniform float uHard;
        varying vec3 vRest;
        varying vec4 vFur;
        varying vec2 vWeave;
        varying float vShell;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 tilt = vec3(0.0);
        float wet = uWet.x * (1.0 - smoothstep(uWet.y - 0.04, uWet.y + 0.05, vRest.y));
        if (vFur.w < 0.5) {
          vec3 q = vec3(vRest.xy, vRest.z * uScale.w);
          vec4 s = mix(texture(uStrand, q * uScale.y), texture(uStrand, q * uScale.x), smoothstep(0.006, 0.016, vFur.x));
          vec4 curl = texture(uStrand, vRest * uScale.z + 0.37);
          float h = mix(s.r, s.r * 0.35 + curl.r * 0.85, uLook.x * smoothstep(0.012, 0.03, vFur.x));
          if (vShell > 0.0) {
            if (vFur.x < 0.0006) discard;
            float edge = max(fwidth(h) * 1.5, 0.05);
            float cover = clamp((h - vShell * 0.92) / edge + 0.5, 0.0, 1.0);
            if (cover < 0.05 + uHard * 0.45) discard;
            diffuseColor.a *= cover;
          }
          float deep = clamp(max(vShell, h * 0.6) * 1.2, 0.0, 1.0);
          float furry = smoothstep(0.0, 0.01, vFur.x);
          diffuseColor.rgb *= mix(1.0, mix(uLook.y, 1.12, deep), furry);
          diffuseColor.rgb *= 1.0 + (s.a - 0.5) * uLook.z + (curl.a - 0.5) * uLook.z * 0.5;
          tilt = vec3(s.g - 0.5, s.b - 0.5, 0.0) * 0.55 * furry + vec3(curl.g - 0.5, curl.b - 0.5, 0.0) * 0.4 * uLook.x * furry;
        } else if (vFur.w > 2.5 && vFur.w < 3.5) {
          vec3 cloth = texture2D(uWeave, vWeave).rgb;
          vec2 th = vWeave * vec2(64.0, 128.0);
          float aa = 1.0 - smoothstep(0.35, 0.9, max(fwidth(th.x), fwidth(th.y)));
          float rib = abs(fract(th.y) - 0.5) + abs(fract(th.x + 0.5 * mod(floor(th.y), 2.0)) - 0.5);
          diffuseColor.rgb *= cloth * mix(1.0, 1.18 - rib * 0.42, aa);
          tilt = vec3(fract(th.x) - 0.5, fract(th.y) - 0.5, 0.0) * 0.35 * aa;
        }
        else if (vFur.w > 3.5) {
          vec4 s = texture(uStrand, vec3(vRest.xy, vRest.z * uScale.w) * uScale.x);
          tilt = vec3(s.g - 0.5, s.b - 0.5, 0.0) * 0.5 * step(vFur.w, 4.5);
          diffuseColor.rgb *= 1.0 + (s.r - 0.45) * uLook.z;
        }
        diffuseColor.rgb *= 1.0 - 0.5 * wet;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = mix(vFur.y, 0.38, wet * 0.8);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = normalize(normal + tilt);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        float facing = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
        if (vFur.w < 0.5) {
          outgoingLight += (lit + diffuseColor.rgb * 0.02) * pow(1.0 - facing, 2.5) * uLook.w;
        } else if (vFur.w > 3.5 && vFur.w < 4.5) {
          // Structural colour: it flares when it faces you and slides hue at the edge.
          vec3 flare = mix(diffuseColor.gbr, diffuseColor.rgb, smoothstep(0.25, 0.8, facing));
          outgoingLight = mix(outgoingLight, flare * (0.25 + 2.6 * pow(facing, 2.5)) * (0.12 + dot(lit, vec3(0.6)) + 0.5 * dot(irradianceFor(normal), vec3(0.33))), 0.72);
        } else if (vFur.w > 1.5 && vFur.w < 2.5) {
          // A painted catchlight keeps eyes alive in any light.
          float glow = 0.12 + 0.9 * clamp(dot(irradianceFor(normal), vec3(0.33)), 0.0, 1.0);
          float spark = smoothstep(0.966, 0.98, dot(normal, normalize(vec3(-0.25, 0.03, 0.96))));
          outgoingLight += vec3(1.0, 0.97, 0.9) * spark * glow;
        }
        #include <opaque_fragment>`,
      )
      .replace(
        'void main() {',
        `vec3 irradianceFor(vec3 n) {
          vec3 sum = ambientLightColor;
          #if NUM_HEMI_LIGHTS > 0
            sum += hemisphereLights[0].skyColor * 0.5;
          #endif
          #if NUM_DIR_LIGHTS > 0
            sum += directionalLights[0].color * 0.3;
          #endif
          return sum * 0.4;
        }
        void main() {`,
      );
  };
  return Object.assign(m, { coat });
}

/** Set once per quality tier: `fur` scales the layers, `reach` the distance of the finer mesh, `hard` cuts strands out where there is no multisampling. */
export const coatDetail = { fur: 1, reach: 1, hard: { value: 0 } };

/** Fur layers to draw at a given distance, measured in animal sizes. */
export function shellsFor(distance: number, size: number): number {
  const d = distance / size;
  if (d > 34) return 2;
  return Math.round(2 + (1 + 10 * (1 - sat((d - 2.5) / 16)) ** 1.6) * coatDetail.fur);
}
