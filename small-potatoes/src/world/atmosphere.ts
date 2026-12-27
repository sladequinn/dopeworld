import * as THREE from 'three';

/**
 * Shared fog, mist and lantern light for every built-in material.
 *
 * three clones the uniforms of its built-in shaders per material, but it shares typed arrays by
 * reference, so one Float32Array reaches every material in the scene with no per-material code.
 */
const SLOTS = 12;
export const ATMO = new Float32Array(SLOTS * 4);

export const enum Slot {
  Far = 0,
  Mist = 1,
  Shape = 2,
  SunDir = 3,
  SunCol = 4,
  GlowA = 5,
  GlowB = 6,
  Lamp = 7,
  Weather = 8,
  GlowCol = 9,
  Moss = 10,
}

export function setSlot(slot: Slot, x: number, y: number, z: number, w: number) {
  ATMO[slot * 4] = x;
  ATMO[slot * 4 + 1] = y;
  ATMO[slot * 4 + 2] = z;
  ATMO[slot * 4 + 3] = w;
}
export function setSlotW(slot: Slot, w: number) {
  ATMO[slot * 4 + 3] = w;
}

export const FIELD = { size: 88, cx: 0, cz: -2, res: 256 };
const fieldData = new Float32Array(FIELD.res * FIELD.res * 4);
export const lightField = new THREE.DataTexture(fieldData, FIELD.res, FIELD.res, THREE.RGBAFormat, THREE.FloatType);
lightField.magFilter = lightField.minFilter = THREE.LinearFilter;
lightField.needsUpdate = true;
lightField.clone = () => lightField;

export interface FieldLight {
  x: number;
  y: number;
  z: number;
  radius: number;
  power: number;
}

/** Rebuilds the top-down light field. Dozens of lanterns then cost one texture read per pixel. */
export function bakeLightField(lights: readonly FieldLight[]) {
  fieldData.fill(0);
  const { size, cx, cz, res } = FIELD;
  const cell = size / res;
  for (const l of lights) {
    if (l.power < 0.004) continue;
    const u = (l.x - cx) / cell + res / 2;
    const v = (l.z - cz) / cell + res / 2;
    const r = l.radius / cell;
    const x0 = Math.max(0, Math.floor(u - r));
    const x1 = Math.min(res - 1, Math.ceil(u + r));
    const y0 = Math.max(0, Math.floor(v - r));
    const y1 = Math.min(res - 1, Math.ceil(v + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (u - x - 0.5) * cell;
        const dz = (v - y - 0.5) * cell;
        const q = 1 - (dx * dx + dz * dz) / (l.radius * l.radius);
        if (q <= 0) continue;
        const w = l.power * q * q;
        const i = (y * res + x) * 4;
        fieldData[i]! += dx * w;
        fieldData[i + 1]! += dz * w;
        fieldData[i + 2]! += w;
        fieldData[i + 3]! += l.y * w;
      }
    }
  }
  lightField.needsUpdate = true;
}

export const ATMO_PARS = /* glsl */ `
uniform vec4 uAtmo[${SLOTS}];
float atmoRoll(vec3 p) {
  float t = uAtmo[2].z;
  return sin(p.x * 0.11 + t * 0.10 + sin(p.z * 0.07 - t * 0.05) * 1.7)
       + 0.6 * sin(p.z * 0.17 + p.x * 0.05 + t * 0.16)
       + 0.35 * sin(p.x * 0.31 - p.z * 0.23 - t * 0.21);
}
float atmoGlow(vec3 ro, vec3 rd, float len, vec4 g) {
  vec3 q = ro - g.xyz;
  float b = dot(rd, q);
  float s = 1.0 / sqrt(max(dot(q, q) - b * b, 0.0) + 0.55);
  return g.w * s * (atan((len + b) * s) - atan(b * s));
}
vec3 atmoApply(vec3 col, vec3 wp, vec3 cam) {
  vec3 d = wp - cam;
  float len = max(length(d), 0.001);
  vec3 rd = d / len;
  float top = uAtmo[2].x + uAtmo[2].w * atmoRoll(wp);
  float f = uAtmo[2].y;
  float ec = exp(clamp((uAtmo[2].x - cam.y) / f, -30.0, 3.2));
  float ep = exp(clamp((top - wp.y) / f, -30.0, 3.2));
  float dy = (wp.y - cam.y) / f;
  float avg = abs(dy) < 0.02 ? 0.5 * (ec + ep) : clamp((ec - ep) / dy, 0.0, max(ec, ep));
  float mist = 1.0 - exp(-uAtmo[1].w * len * avg);
  float far = 1.0 - exp(-uAtmo[0].w * len);
  float sun = pow(max(dot(rd, uAtmo[3].xyz), 0.0), 6.0) * uAtmo[3].w;
  vec3 farC = uAtmo[0].rgb + uAtmo[4].rgb * sun;
  vec3 mistC = uAtmo[1].rgb + uAtmo[4].rgb * sun * 0.45;
  col = mix(col, farC, far);
  col = mix(col, mistC, mist);
  float g = atmoGlow(cam, rd, len, uAtmo[5]) + atmoGlow(cam, rd, len, uAtmo[6]);
  return col + uAtmo[9].rgb * g;
}
`;

const FIELD_FN = /* glsl */ `
uniform sampler2D uLightField;
vec3 lanternLight(vec3 wp, vec3 n, vec3 v) {
  vec4 lf = texture2D(uLightField, (wp.xz - vec2(${FIELD.cx.toFixed(1)}, ${FIELD.cz.toFixed(1)})) / ${FIELD.size.toFixed(1)} + 0.5);
  if (lf.b < 0.0008) return vec3(0.0);
  vec3 L = vec3(lf.r, lf.a - wp.y * lf.b, lf.g) / lf.b;
  float d2 = dot(L, L);
  L /= sqrt(d2 + 0.0001);
  float ndl = clamp(dot(n, L) * 0.72 + 0.28, 0.0, 1.0);
  // Overlapping lanterns pool softly instead of adding up to white.
  float e = lf.b * ndl / (0.7 + d2 * 0.42);
  e /= 1.0 + e * 1.5;
  return mix(uAtmo[7].rgb, vec3(1.0, 0.62, 0.3), e * 0.7) * uAtmo[7].w * e;
}
`;

let installed = false;
export function installAtmosphere() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vAtmoW;\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG\n vAtmoW = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor;\n varying vec3 vAtmoW;\n${ATMO_PARS}\n${FIELD_FN}\n#endif`;
  C.fog_fragment = `#ifdef USE_FOG\n #ifdef ATMO_ADDITIVE\n {vec3 k = atmoApply(vec3(0.0), vAtmoW, cameraPosition); vec3 k2 = atmoApply(vec3(1.0), vAtmoW, cameraPosition); gl_FragColor.rgb *= clamp(k2 - k, 0.0, 1.0);}\n #else\n gl_FragColor.rgb = atmoApply(gl_FragColor.rgb, vAtmoW, cameraPosition);\n #endif\n#endif`;
  C.lights_fragment_end += `
#ifdef USE_FOG
  {
    vec3 wn = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
    vec3 wv = normalize(cameraPosition - vAtmoW);
    reflectedLight.directDiffuse += lanternLight(vAtmoW, wn, wv) * BRDF_Lambert(material.diffuseColor);
  }
#endif`;
  const extra = { uAtmo: { value: ATMO }, uLightField: { value: lightField } };
  const lib = THREE.ShaderLib as unknown as Record<string, { uniforms: Record<string, THREE.IUniform> }>;
  for (const id of ['basic', 'lambert', 'phong', 'standard', 'physical', 'toon', 'points', 'sprite']) {
    Object.assign(lib[id]!.uniforms, extra);
  }
}
