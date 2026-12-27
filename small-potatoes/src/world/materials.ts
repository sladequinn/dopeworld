import * as THREE from 'three';
import { clamp, fbm, noise2, pick, rng, type Rng } from '../core/math';

function buildNoise(): THREE.DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const cells = 12;
  const r = rng(5);
  const pts = Array.from({ length: cells * cells }, () => [r(), r()] as const);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const i = (y * N + x) * 4;
      const cx = u * cells;
      const cy = v * cells;
      let f1 = 9;
      let f2 = 9;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const gx = Math.floor(cx) + ox;
          const gy = Math.floor(cy) + oy;
          const p = pts[((gy + cells) % cells) * cells + ((gx + cells) % cells)]!;
          const d = Math.hypot(gx + p[0] - cx, gy + p[1] - cy);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) f2 = d;
        }
      }
      data[i] = 255 * clamp((fbm(u * 4, v * 4, 5, 11, 4) - 0.5) * 1.5 + 0.5);
      data[i + 1] = 255 * clamp((f2 - f1) * 1.3);
      data[i + 2] = 255 * clamp((fbm(u * 24, v * 24, 3, 29, 24) - 0.5) * 1.5 + 0.5);
      const ridge = 1 - Math.abs(fbm(u * 6, v * 6, 4, 53, 6) * 2 - 1) * 2.2;
      data[i + 3] = 255 * clamp(ridge);
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
export const noiseTex = buildNoise();

export type SurfKind = 'stone' | 'wood' | 'clay' | 'soil' | 'thatch' | 'cloth' | 'rock' | 'tuber' | 'leaf' | 'plain';

export interface SurfOpts extends THREE.MeshStandardMaterialParameters {
  kind: SurfKind;
  moss?: number;
  scale?: number;
  bump?: number;
  /** Sway in the wind: metres of travel per metre of height. */
  wind?: number;
  space?: 'world' | 'object';
  /** Both sides are lit by the same normal, for blades too thin to have a back. */
  thin?: boolean;
}

export const windUniform = { value: 0 };

const KIND: Record<SurfKind, string> = {
  stone: `
    float big = n.r; float grain = n.b;
    h = big * 0.7 + grain * 0.35 + n.a * 0.15;
    diffuseColor.rgb *= 0.74 + big * 0.42 + (grain - 0.5) * 0.3;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 0.98, 0.8), smoothstep(0.5, 0.8, n2.r));
    float lichen = smoothstep(0.66, 0.74, n2.b * 0.6 + n2.r * 0.45) * 0.5;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.49, 0.36), lichen);`,
  rock: `
    h = n.r * 0.9 + n.a * 0.4 + n.b * 0.25;
    diffuseColor.rgb *= 0.66 + n.r * 0.5 + (n.b - 0.5) * 0.35;`,
  wood: `
    float g = texture2D(uNoise, vec2(vSurfUv.x * 0.10, vSurfUv.y * 0.9) + vSurfSeed).r;
    float g2 = texture2D(uNoise, vec2(vSurfUv.x * 0.22, vSurfUv.y * 3.1) + vSurfSeed * 1.7).b;
    float ring = 0.5 - 0.5 * cos(6.2832 * (g * 4.0 + vSurfUv.y * 0.6));
    h = ring * 0.2 + g2 * 0.3;
    diffuseColor.rgb *= 0.80 + ring * 0.12 + g2 * 0.18;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.15, 0.92, 0.72), g);`,
  clay: `
    h = n.b * 0.5 + n.r * 0.5;
    diffuseColor.rgb *= 0.86 + n.r * 0.22 + (n.b - 0.5) * 0.12;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.64, 0.6), smoothstep(0.5, 0.95, n2.r) * 0.5);`,
  soil: `
    h = n.b * 1.0 + n.r * 0.7 - n.g * 0.2;
    diffuseColor.rgb *= 0.58 + n.b * 0.55 + n.r * 0.25;`,
  thatch: `
    float s1 = texture2D(uNoise, vec2(vSurfUv.x * 2.6, vSurfUv.y * 0.12) + vSurfSeed).b;
    float s2 = texture2D(uNoise, vec2(vSurfUv.x * 0.8, vSurfUv.y * 0.3) + vSurfSeed).r;
    h = s1 * 1.4;
    diffuseColor.rgb *= 0.45 + s1 * 0.75 + (s2 - 0.5) * 0.4;`,
  cloth: `
    vec2 w = vSurfUv * 150.0;
    float fade = 1.0 - smoothstep(0.25, 0.9, fwidth(w.x) + fwidth(w.y));
    float weave = (sin(w.x * 6.283) * sin(w.y * 3.1416)) * fade;
    h = weave * 0.35;
    diffuseColor.rgb *= 0.90 + weave * 0.12 + (n.b - 0.5) * 0.18;`,
  tuber: `
    h = n.b * 0.45 + n.r * 0.6;
    diffuseColor.rgb *= 0.80 + n.r * 0.28 + (n.b - 0.5) * 0.24;`,
  leaf: `
    diffuseColor.rgb *= 0.82 + n.r * 0.36;`,
  plain: ``,
};

/** A MeshStandardMaterial with hand-made surface detail layered on in the shader. */
export function surf(o: SurfOpts): THREE.MeshStandardMaterial {
  const { kind, moss = 0, scale = 0.5, bump = 1, wind = 0, space = 'world', thin = false, ...params } = o;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...params });
  const useUv = kind === 'wood' || kind === 'thatch' || kind === 'cloth';
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noiseTex };
    s.uniforms.uWind = windUniform;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSurfPos; varying vec3 vSurfN; varying vec2 vSurfUv; varying float vSurfSeed; varying float vWorldNy;
        uniform float uWind;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        mat4 surfM = modelMatrix;
        #ifdef USE_INSTANCING
          surfM = modelMatrix * instanceMatrix;
        #endif
        ${
          wind > 0
            ? `{ vec3 o0 = surfM[3].xyz; float hh = max(position.y, 0.0);
          float gust = sin(uWind * 1.3 + o0.x * 0.35 + o0.z * 0.22) * 0.6 + sin(uWind * 2.9 + o0.x * 1.3 - o0.z * 0.9) * 0.3 + 0.25;
          transformed.x += gust * hh * hh * ${wind.toFixed(3)};
          transformed.z += cos(uWind * 1.7 + o0.z * 0.8 + o0.x) * hh * hh * ${(wind * 0.5).toFixed(3)}; }`
            : ''
        }
        vec3 surfW = (surfM * vec4(transformed, 1.0)).xyz;
        // Undo stretch before rotating, or a long stone picks the wrong projection and smears.
        mat3 surfR = mat3(surfM);
        vec3 surfN = normalize(surfR * (objectNormal / max(vec3(dot(surfR[0], surfR[0]), dot(surfR[1], surfR[1]), dot(surfR[2], surfR[2])), vec3(1e-8))));
        vWorldNy = surfN.y;
        vSurfSeed = fract(surfM[3].x * 0.37 + surfM[3].z * 0.71);
        ${space === 'world' ? 'vSurfPos = surfW; vSurfN = surfN;' : 'vSurfPos = position; vSurfN = normal;'}
        ${useUv ? 'vSurfUv = uv;' : 'vSurfUv = vec2(0.0);'}`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSurfPos; varying vec3 vSurfN; varying vec2 vSurfUv; varying float vSurfSeed; varying float vWorldNy;
        uniform sampler2D uNoise; float surfH; float surfMoss;
        vec4 tri(vec3 p, vec3 b) { return texture2D(uNoise, p.zy) * b.x + texture2D(uNoise, p.xz) * b.y + texture2D(uNoise, p.xy) * b.z; }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 b = pow(abs(normalize(vSurfN)), vec3(4.0)); b /= b.x + b.y + b.z;
          vec4 n = tri(vSurfPos * ${scale.toFixed(3)}, b);
          vec4 n2 = tri(vSurfPos * ${(scale * 0.23).toFixed(3)} + 0.37, b);
          float h = 0.0;
          ${KIND[kind]}
          surfMoss = 0.0;
          ${
            moss > 0
              ? `vec4 n3 = tri(vSurfPos * ${(scale * 3.4).toFixed(3)}, b);
            vec4 n4 = tri(vSurfPos * ${(scale * 11).toFixed(3)} + 0.19, b);
            float near = 1.0 - smoothstep(0.004, 0.02, fwidth(vSurfPos.x) + fwidth(vSurfPos.y) + fwidth(vSurfPos.z));
            float tuft = mix(0.5, smoothstep(0.0, 0.7, n4.g) * 0.5 + n4.b * 0.5, near);
            float cushion = n3.r * 0.55 + smoothstep(-0.4, 1.0, n3.g) * 0.12 + tuft * 0.36;
            float mk = vWorldNy * 0.55 + (n2.r - 0.5) * 1.5 + (n.r - 0.5) * 0.7 + (n3.r - 0.5) * 0.5 + (tuft - 0.5) * 0.12 + ${(moss - 0.72).toFixed(3)};
            surfMoss = smoothstep(0.0, 0.22, mk);
            vec3 mc = mix(vec3(0.055, 0.13, 0.03), vec3(0.17, 0.30, 0.06), n.b * 0.45 + n.r * 0.3 + cushion * 0.4) * (0.62 + cushion * 0.5);
            mc = mix(mc, vec3(0.24, 0.29, 0.08) * (0.7 + cushion * 0.5), smoothstep(0.62, 0.8, n2.b) * 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, mc, surfMoss * 0.94);
            h += surfMoss * (0.4 + n3.r * 0.5 + tuft * 0.1 + n.b * 0.25);`
              : ''
          }
          surfH = h;
          #ifdef USE_FOG
          ${kind === 'stone' || kind === 'soil' || kind === 'rock' ? 'diffuseColor.rgb *= 1.0 - uAtmo[8].x * 0.38;' : ''}
          #endif
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 1.0, surfMoss);
        ${kind === 'stone' || kind === 'soil' || kind === 'rock' ? '#ifdef USE_FOG\n roughnessFactor = mix(roughnessFactor, 0.38, uAtmo[8].x * (1.0 - surfMoss * 0.7));\n#endif' : ''}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        ${thin ? 'normal *= faceDirection;' : ''}
        ${
          bump > 0 && kind !== 'plain' && kind !== 'leaf'
            ? `{
          vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition);
          float px = length(sx) + length(sy);
          float amt = ${(bump * 0.03).toFixed(4)} * (1.0 - smoothstep(${kind === 'thatch' ? '0.003, 0.012' : '0.012, 0.06'}, px));
          // Limit the slope, not the height: steep pixels are what turn into speckle.
          // Straw is finer than a pixel from the yard, and lamps under the roof would catch every stray one.
          vec2 dh = clamp(vec2(dFdx(surfH), dFdy(surfH)) * amt, ${kind === 'thatch' ? '-0.14 * px, 0.14 * px' : '-0.3 * px, 0.3 * px'});
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
          normal = normalize(abs(det) * normal + g);
        }`
            : ''
        }`,
      );
  };
  m.customProgramCacheKey = () => `surf-${kind}-${moss}-${scale}-${bump}-${wind}-${space}-${thin}`;
  return m;
}

export interface Broth extends THREE.MeshStandardMaterial {
  userData: { spin: { value: number } };
}
/**
 * The top of something in a pot or bowl: slow marbling, beads of oil, flecks of herb and a wet sheen.
 * Expects a roughly level surface centred on its own origin.
 */
export function brothMat(color: THREE.ColorRepresentation, r: number, kind: 'stew' | 'sauce' | 'clear' = 'stew'): Broth {
  const m = new THREE.MeshStandardMaterial({ color, roughness: kind === 'sauce' ? 0.42 : 0.24 }) as unknown as Broth;
  const spin = { value: 0 };
  m.userData = { spin };
  const beads = kind === 'stew' ? 1 : kind === 'sauce' ? 0.25 : 0;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noiseTex };
    s.uniforms.uSpin = spin;
    s.uniforms.uWind = windUniform;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBr = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vBr; uniform sampler2D uNoise; uniform float uSpin, uWind; vec2 brG; float brBead;
        vec2 brHash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        vec2 brTurn(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
        float brH(vec2 p) { return texture2D(uNoise, p * 1.7 + uWind * 0.004).r * 0.7 + texture2D(uNoise, p * 5.3 - uWind * 0.006).r * 0.3; }
        // Beads on a jittered grid: x is cover, yz the slope of the dome.
        vec3 brDots(vec2 p, float n, float keep, float big) {
          vec2 q = p * n, ip = floor(q); vec3 o = vec3(0.0);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
            vec2 c = ip + vec2(float(i), float(j)); vec2 h = brHash(c);
            if (h.x > keep) continue;
            vec2 d = q - c - 0.2 - 0.6 * brHash(c + 7.3); float rad = big * (0.35 + 0.65 * h.y); float l = length(d) / rad;
            float k = 1.0 - smoothstep(0.86, 1.0, l);
            if (k > o.x) o = vec3(k, d / rad);
          }
          return o;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float rr = length(vBr) / ${r.toFixed(4)};
          vec2 q = brTurn(vBr, -uSpin + rr * 2.2);
          float e = 0.006;
          float a = brH(q), ax = brH(q + vec2(e, 0.0)), ay = brH(q + vec2(0.0, e));
          brG = vec2(ax - a, ay - a) / e * 0.009;
          diffuseColor.rgb *= mix(vec3(0.52, 0.44, 0.36), vec3(0.88, 0.87, 0.84), smoothstep(0.28, 0.72, a));
          diffuseColor.rgb *= 1.0 - 0.34 * smoothstep(0.72, 1.0, rr);
          vec2 fq = brTurn(vBr, -uSpin);
          float some = smoothstep(0.38, 0.62, texture2D(uNoise, fq * 2.6 + 0.2).r);
          vec3 oil = brDots(fq, 46.0, 0.42 * some, 0.42);
          vec3 fine = brDots(fq + 0.31, 110.0, 0.36 * some, 0.36);
          vec3 herb = brDots(fq + 0.77, 60.0, 0.10, 0.20);
          float froth = brDots(fq + 0.13, 90.0, 0.75 * smoothstep(0.84, 0.97, rr + (a - 0.5) * 0.12), 0.46).x;
          brBead = max(oil.x, fine.x) * ${beads.toFixed(2)};
          float edge = brBead * smoothstep(0.55, 0.95, max(length(oil.yz) * oil.x, length(fine.yz) * fine.x));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 0.92, 0.55) + vec3(0.05, 0.02, 0.0), brBead * 0.6);
          diffuseColor.rgb *= 1.0 - edge * 0.28;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.19, 0.04), herb.x * ${(kind === 'clear' ? 0 : 0.85).toFixed(2)});
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.5 + 0.1, vec3(1.0)), froth * ${(kind === 'stew' ? 0.55 : 0.15).toFixed(2)});
          brG += (oil.yz * oil.x + fine.yz * fine.x) * 0.22 * ${beads.toFixed(2)};
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, brBead);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * vec3(-brG.x, 0.0, -brG.y));')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          // Stands in for the lamps and sky a real broth would mirror.
          vec3 V = normalize(vViewPosition); vec3 R = inverseTransformDirection(reflect(-V, normal), viewMatrix);
          float fres = 0.04 + 0.5 * pow(1.0 - max(dot(V, normal), 0.0), 4.0);
          float lamp = smoothstep(0.90, 0.985, dot(R, normalize(vec3(0.42, 0.80, 0.42)))) + 0.7 * smoothstep(0.93, 0.99, dot(R, normalize(vec3(-0.5, 0.75, 0.43))));
          totalEmissiveRadiance += vec3(1.0, 0.86, 0.66) * (lamp * 0.13 + fres * smoothstep(-0.1, 0.9, R.y) * 0.35) * ${kind === 'sauce' ? '0.25' : '1.0'};
        }`,
      );
  };
  m.customProgramCacheKey = () => `broth-${kind}-${r}`;
  return m;
}

export const TEXTILE = {
  red: '#a3182f',
  marigold: '#e9a01f',
  magenta: '#c2246f',
  turquoise: '#1f8f96',
  cream: '#f2e3c2',
  indigo: '#2a2a66',
  green: '#3f7a3a',
  black: '#2a1a20',
  orange: '#d9591c',
};
const BANDS = Object.values(TEXTILE);

function drawBand(g: CanvasRenderingContext2D, r: Rng, y: number, h: number, W: number, kind: number) {
  const bg = pick(r, BANDS);
  let fg = pick(r, BANDS);
  while (fg === bg) fg = pick(r, BANDS);
  let fg2 = pick(r, BANDS);
  while (fg2 === bg || fg2 === fg) fg2 = pick(r, BANDS);
  g.fillStyle = bg;
  g.fillRect(0, y, W, h);
  const n = Math.max(4, Math.round(W / (h * 1.1)));
  const s = W / n;
  const u = h / 8;
  g.fillStyle = fg;
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * s;
    const cy = y + h / 2;
    if (kind === 0) {
      for (let k = -3; k <= 3; k++) {
        const w = (4 - Math.abs(k)) * (s / 9);
        g.fillRect(cx - w, cy + k * u - u / 2, w * 2, u);
      }
      g.fillStyle = fg2;
      for (let k = -1; k <= 1; k++) {
        const w = (2 - Math.abs(k)) * (s / 11);
        g.fillRect(cx - w, cy + k * u - u / 2, w * 2, u);
      }
      g.fillStyle = fg;
    } else if (kind === 1) {
      for (let k = 0; k < 8; k++) {
        const o = (k < 4 ? k : 7 - k) * (s / 8);
        g.fillRect(i * s + o, y + k * u, s / 4, u);
      }
      g.fillStyle = fg2;
      for (let k = 0; k < 8; k++) {
        const o = (k < 4 ? k : 7 - k) * (s / 8);
        g.fillRect(i * s + o + s / 2, y + k * u, s / 8, u);
      }
      g.fillStyle = fg;
    } else if (kind === 2) {
      for (let k = 0; k < 6; k++) g.fillRect(i * s + (k * s) / 7, y + h - (k + 1) * (h / 7), s / 7, (k + 1) * (h / 7));
    } else if (kind === 3) {
      const c = s / 11;
      const px = (a: number, b: number, w: number, hh: number) => g.fillRect(i * s + (a + 1.5) * c, y + h * 0.12 + b * u * 0.78, w * c, hh * u * 0.78);
      px(1, 3, 6, 2.6);
      px(1, 5, 1, 3);
      px(2.6, 5, 1, 3);
      px(4.6, 5, 1, 3);
      px(6, 5, 1, 3);
      px(6, 0.6, 1.4, 3);
      px(6, 0.4, 2.6, 1.3);
      px(6, -0.4, 0.6, 1);
    } else {
      g.fillRect(i * s, y, s / 2, h / 2);
      g.fillRect(i * s + s / 2, y + h / 2, s / 2, h / 2);
    }
  }
}

export function textileTexture(seed: number, plain = 0.45): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  const W = (c.width = 256);
  const H = (c.height = 256);
  // Every texture canvas asks for CPU drawing: Chrome without a graphics card uploads GPU-drawn ones as black.
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const r = rng(seed);
  let y = 0;
  while (y < H) {
    const wide = r() > plain;
    const h = Math.min(wide ? 26 + Math.floor(r() * 16) : 4 + Math.floor(r() * 9), H - y);
    if (wide && h > 14) drawBand(g, r, y, h, W, Math.floor(r() * 5));
    else {
      g.fillStyle = pick(r, BANDS);
      g.fillRect(0, y, W, h);
    }
    y += h;
  }
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const px = (i / 4) % W;
    const py = Math.floor(i / 4 / W);
    const k = 0.9 + noise2(px * 0.5, py * 0.5, seed) * 0.18 + ((px + py) % 2) * 0.03 - 0.03;
    for (let j = 0; j < 3; j++) img.data[i + j] = Math.min(255, img.data[i + j]! * k);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Emissive material whose brightness is driven by a shared value (0..1). */
export function glowMat(color: THREE.ColorRepresentation, intensity = 1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x1a0d06, emissive: color, emissiveIntensity: intensity, roughness: 1 });
}
