import * as THREE from 'three';
import { textileAtlas } from './textiles';

export interface GuestUniforms {
  uTime: { value: number };
  uGather: { value: number };
  uMorph: { value: number };
  uNight: { value: number };
  uPulse: { value: number };
  uMistColor: { value: THREE.Color };
  uSpirit: { value: number };
}

const NOISE = /* glsl */ `
float gHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gNoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

const VERT_HEAD = /* glsl */ `
attribute vec4 aSurf;
attribute vec3 aMorph;
uniform float uTime, uGather, uMorph, uSpirit;
varying vec3 vObj;
varying vec4 vSurf;
flat varying float vGrain;
${NOISE}
`;

const VERT_BODY = /* glsl */ `
vObj = position;
vSurf = aSurf;
vGrain = aSurf.x;
transformed += aMorph * uMorph;
transformed += aSurf.w * vec3(
  sin(uTime * 1.7 + position.y * 5.0 + position.x * 3.0),
  0.35 * sin(uTime * 2.3 + position.x * 7.0),
  cos(uTime * 1.3 + position.y * 4.0 + position.z * 3.0));
{
  float loose = uSpirit * (1.0 - uGather);
  float drift = gNoise(position * 3.1 + vec3(0.0, -uTime * 0.5, uTime * 0.2));
  transformed += objectNormal * loose * loose * (0.05 + 0.32 * drift);
}
`;

const FRAG_HEAD = /* glsl */ `
uniform float uTime, uGather, uNight, uPulse, uSpirit;
uniform vec3 uMistColor;
varying vec3 vObj;
varying vec4 vSurf;
flat varying float vGrain;
${NOISE}
float gHeight; float gTint;
void gSurface(vec3 p){
  float n = gNoise(p * 9.0);
  gHeight = 0.0; gTint = 1.0 + 0.10 * (n - 0.5);
  float px = length(fwidth(p));
  if (vGrain < 0.5) { gHeight = 0.0004 * n; }
  else if (vGrain < 1.5) {
    float a = gNoise(p * 14.0), b = gNoise(p * 41.0 + 3.0);
    float chip = abs(gNoise(p * vec3(6.0, 17.0, 6.0) + 9.0) - 0.5) * 2.0;
    float fine = 1.0 - smoothstep(0.006, 0.02, px);
    gHeight = 0.018 * a + 0.007 * b * fine + 0.012 * smoothstep(0.0, 0.25, chip);
    gTint = 0.74 + 0.34 * a + 0.22 * (b - 0.5) * fine + 0.10 * smoothstep(0.0, 0.2, chip);
  } else if (vGrain < 2.5) {
    vec3 q = p * 46.0; q.y += 1.6 * gNoise(p * 18.0);
    float c = gNoise(q); float d = gNoise(p * 96.0);
    float fine = 1.0 - smoothstep(0.005, 0.016, px);
    gHeight = (0.010 * c + 0.004 * d) * fine;
    gTint = 0.86 + 0.18 * n + (0.30 * (c - 0.5) + 0.14 * (d - 0.5)) * fine;
  } else if (vGrain < 3.5) {
    float r = gNoise(vec3(p.x * 26.0, p.y * 2.4, p.z * 26.0) + 0.6 * n);
    float ring = 0.5 + 0.5 * sin(r * 22.0);
    gHeight = 0.004 * ring; gTint = 0.76 + 0.22 * ring + 0.14 * r;
  } else if (vGrain < 4.5) {
    vec3 q = p * 330.0;
    float fine = 1.0 - smoothstep(0.0025, 0.007, px);
    float w = 0.5 + 0.5 * sin(q.x + q.z) * sin(q.y);
    gHeight = 0.0011 * w * fine + 0.004 * n;
    gTint = 0.90 + 0.12 * n + 0.14 * (w - 0.5) * fine;
  } else if (vGrain < 5.5) {
    gHeight = 0.0008 * gNoise(p * 60.0); gTint = 0.95 + 0.10 * n;
  } else if (vGrain < 6.5) {
    float c = gNoise(p * vec3(13.0, 5.0, 13.0));
    float crack = 1.0 - smoothstep(0.0, 0.05, abs(gNoise(p * 7.0 + 4.0) - 0.5));
    gHeight = 0.010 * c + 0.004 * crack; gTint = 0.78 + 0.34 * c + 0.35 * crack;
  } else if (vGrain < 7.5) {
    gHeight = 0.003 * gNoise(p * 24.0); gTint = 0.82 + 0.30 * gNoise(p * 16.0);
  } else {
    float c = gNoise(p * 4.0 + vec3(0.0, uTime * 0.12, uTime * 0.05));
    gHeight = 0.03 * c; gTint = 0.86 + 0.28 * c;
  }
}
vec3 gBump(vec3 pos, vec3 N, float h){
  vec3 dx = dFdx(pos), dy = dFdy(pos);
  vec3 r1 = cross(dy, N), r2 = cross(N, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * N - g);
}
float gDither(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

const FRAG_COLOR = /* glsl */ `
#include <color_fragment>
gSurface(vObj);
float gEdge = 0.0;
{
  float n = 0.65 * gNoise(vObj * 5.0 + vec3(0.0, -uTime * 0.35, 0.0)) + 0.35 * gNoise(vObj * 15.0);
  float dith = gDither(gl_FragCoord.xy);
  float cut = uSpirit > 0.5 ? n * 0.72 + dith * 0.26 : dith;
  if (uGather < 0.999 && cut > uGather * 1.04 - 0.02) discard;
  gEdge = uSpirit * (1.0 - smoothstep(0.0, 0.22, uGather - cut)) * (1.0 - step(0.999, uGather));
}
diffuseColor.rgb *= gTint;
`;

const FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
vec3 gFlatN = normal;
normal = gBump(-vViewPosition, normal, gHeight);
`;

const FRAG_EMISSIVE = /* glsl */ `
#include <emissivemap_fragment>
{
  float facing = clamp(dot(gFlatN, normalize(vViewPosition)), 0.0, 1.0);
  if (vGrain > 7.5) {
    float soft = smoothstep(0.02, 0.5, facing + 0.24 * (gNoise(vObj * 9.0) - 0.5));
    if (soft < gDither(gl_FragCoord.xy + 17.0)) discard;
  }
  float glow = vSurf.z * (1.0 + uPulse);
  totalEmissiveRadiance += diffuseColor.rgb * glow * mix(0.45, 1.0, uNight);
  // Moonlit rim and a little self-colour, so dark wool and stone still read against indigo fog.
  float rim = pow(1.0 - facing, 3.0);
  totalEmissiveRadiance += uNight * (rim * mix(vec3(0.10, 0.14, 0.34), diffuseColor.rgb, 0.35) * 0.55 + diffuseColor.rgb * 0.045);
  totalEmissiveRadiance += uMistColor * gEdge * mix(0.35, 0.9, uNight);
  if (vGrain > 5.5 && vGrain < 6.5) totalEmissiveRadiance += diffuseColor.rgb * rim * 0.4;
}
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAG_HEAD}`)
    .replace('#include <color_fragment>', FRAG_COLOR)
    .replace(
      '#include <roughnessmap_fragment>',
      'float roughnessFactor = clamp(vSurf.y - 0.12 * (gTint - 1.0), 0.08, 1.0);',
    )
    .replace(
      '#include <metalnessmap_fragment>',
      'float metalnessFactor = (vGrain > 6.5 && vGrain < 7.5) ? 0.35 : 0.0;',
    )
    .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
    .replace('#include <emissivemap_fragment>', FRAG_EMISSIVE);
}

/** The one material a guest is made of. All guests compile to the same program. */
export function guestMaterial(spirit: boolean): {
  material: THREE.MeshStandardMaterial;
  uniforms: GuestUniforms;
} {
  const uniforms: GuestUniforms = {
    uTime: { value: 0 },
    uGather: { value: 0 },
    uMorph: { value: 0 },
    uNight: { value: 0 },
    uPulse: { value: 0 },
    uMistColor: { value: new THREE.Color(0x9fb4e8) },
    uSpirit: { value: spirit ? 1 : 0 },
  };
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textileAtlas(),
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    patch(shader);
  };
  material.customProgramCacheKey = () => 'small-potatoes-guest';
  return { material, uniforms };
}

const MIST_VERT_HEAD = /* glsl */ `
attribute vec4 aFrom;   // xyz far position, w size
attribute vec4 aHome;   // xyz resting position, w phase
uniform float uTime, uGather, uLeaving, uWisp, uBand;
varying float vA; varying vec2 vQ; varying float vPh;
`;
// Puffs billboard in view space and carry sphere normals, so lanterns shade them like real mist.
const MIST_VERT = /* glsl */ `
vec4 mvPosition;
{
  float ph = aHome.w;
  float g = clamp(uGather * 1.5 - ph * 0.5, 0.0, 1.0);
  float e = g * g * (3.0 - 2.0 * g);
  float ang = (1.0 - e) * (2.6 + ph * 2.0) * mix(1.0, -0.7, uLeaving) + uTime * 0.12;
  vec3 far = aFrom.xyz; far.y += uLeaving * (0.8 + ph * 1.6);
  vec3 c = mix(far, aHome.xyz, e);
  float sa = sin(ang), ca = cos(ang);
  c.xz = mat2(ca, -sa, sa, ca) * c.xz;
  c.y += 0.08 * sin(uTime * 0.7 + ph * 20.0);
  float size = aFrom.w * mix(1.5, 0.9, e);
  float seen = smoothstep(0.0, 0.18, uGather) * (1.0 - smoothstep(0.72, 1.0, uGather));
  float low = max(1.0 - smoothstep(0.1, 0.7, aHome.y), 1.0 - smoothstep(0.1, 0.35, abs(aHome.y - uBand)));
  vA = max(seen, low * uWisp * 0.45 * (0.6 + 0.4 * sin(uTime * 0.5 + ph * 30.0)));
  vQ = position.xy; vPh = ph;
  mvPosition = modelViewMatrix * vec4(c, 1.0);
  mvPosition.xy += position.xy * size;
  gl_Position = projectionMatrix * mvPosition;
}
`;

export interface MistUniforms {
  uTime: { value: number };
  uGather: { value: number };
  uLeaving: { value: number };
  uWisp: { value: number };
  uBand: { value: number };
  uNight: { value: number };
  uTintA: { value: THREE.Color };
}

export function mistMaterial(tint: THREE.ColorRepresentation): {
  material: THREE.MeshStandardMaterial;
  uniforms: MistUniforms;
} {
  const uniforms: MistUniforms = {
    uTime: { value: 0 },
    uGather: { value: 0 },
    uLeaving: { value: 0 },
    uWisp: { value: 1 },
    uBand: { value: -9 },
    uNight: { value: 0 },
    uTintA: { value: new THREE.Color(tint) },
  };
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    transparent: true,
    depthWrite: false,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MIST_VERT_HEAD}`)
      .replace('#include <project_vertex>', MIST_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime, uNight; uniform vec3 uTintA; varying float vA; varying vec2 vQ; varying float vPh;\n${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        float r = length(vQ);
        float n = gNoise(vec3(vQ * 2.4 + vPh * 40.0, uTime * 0.25)) * 0.6 + gNoise(vec3(vQ * 5.5 - vPh * 9.0, uTime * 0.4)) * 0.4;
        float mote = step(0.86, vPh);
        float a = mix(smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9) * 0.34, smoothstep(0.10, 0.0, r) * 1.0, mote);
        diffuseColor = vec4(uTintA, a * vA);
        if (diffuseColor.a < 0.004) discard;`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        'vec3 normal = normalize(vec3(vQ * 0.8, 0.75)); vec3 nonPerturbedNormal = normal;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += uTintA * mix(mix(0.06, 0.16, uNight), 2.2, mote);',
      );
  };
  material.customProgramCacheKey = () => 'small-potatoes-guest-mist';
  return { material, uniforms };
}

/** Soft additive glow around lamps, embers and lit windows. Fades with fog instead of tinting it. */
export function haloMaterial(color: THREE.ColorRepresentation): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: color,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vQ;')
      .replace(
        '#include <project_vertex>',
        `vQ = position.xy;
        vec4 mvPosition = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float hs = length(modelMatrix[0].xyz);
        mvPosition.xy += position.xy * hs;
        mvPosition.z += 0.05;
        gl_Position = projectionMatrix * mvPosition;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vQ;')
      .replace(
        '#include <opaque_fragment>',
        `float hr = clamp(1.0 - length(vQ), 0.0, 1.0);
        gl_FragColor = vec4(emissive * (hr * hr * 0.55 + pow(hr, 7.0) * 0.8) * opacity, 1.0);`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          float gKeep = 1.0;
          #ifdef FOG_EXP2
            gKeep = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            gKeep = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.rgb *= gKeep;
        #endif`,
      );
  };
  material.customProgramCacheKey = () => 'small-potatoes-guest-halo';
  return material;
}
