import * as THREE from 'three';
import { clamp, noise2, ridged, rng, smooth, TAU } from '../core/math';
import { ATMO, ATMO_PARS } from './atmosphere';
import { type Daylight } from './daylight';
import { CLOUD_Y, groundAt } from './layout';
import { noiseTex } from './materials';

const SKY_FS = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop, uMid, uHor, uSunCol, uMist;
uniform vec3 uSunDir, uMoonDir;
uniform float uStars, uTime, uDisk, uClarity;
uniform sampler2D uNoise;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.22, y));
  c = mix(c, uTop, smoothstep(0.12, 0.75, y));
  float sd = max(dot(d, uSunDir), 0.0);
  c += uSunCol * (pow(sd, 6.0) * 0.22 + pow(sd, 48.0) * 0.5) * uDisk;
  c += uSunCol * smoothstep(0.99925, 0.9997, sd) * 14.0 * uDisk;
  vec2 cu = d.xz / (y + 0.16);
  float ci = texture2D(uNoise, cu * vec2(0.055, 0.13) + vec2(uTime * 0.0007, 0.0)).r;
  float cj = texture2D(uNoise, cu * vec2(0.17, 0.42) - vec2(uTime * 0.0011, 0.0)).r;
  float cirrus = smoothstep(0.50, 0.86, ci * 0.65 + cj * 0.45) * smoothstep(0.03, 0.25, y);
  vec3 cc = mix(uHor * 1.12, uSunCol, 0.35 * uDisk) + uSunCol * pow(sd, 8.0) * 0.6 * uDisk;
  c = mix(c, cc, cirrus * mix(0.62, 0.10, uStars));
  if (uStars > 0.01) {
    vec3 ax = normalize(vec3(0.55, 0.22, 0.62));
    float band = dot(d, ax);
    vec3 b1 = normalize(cross(ax, vec3(0.0, 1.0, 0.0)));
    vec3 b2 = cross(ax, b1);
    vec2 mw = vec2(atan(dot(d, b1), dot(d, b2)), band);
    float dust = texture2D(uNoise, mw * vec2(0.35, 0.9)).r;
    float dust2 = texture2D(uNoise, mw * vec2(1.1, 2.4) + 0.4).r;
    float milk = exp(-band * band * 26.0) * smoothstep(0.25, 0.75, dust * 0.6 + dust2 * 0.5);
    float rift = smoothstep(0.52, 0.72, texture2D(uNoise, mw * vec2(0.8, 1.6) + 0.13).r) * exp(-band * band * 80.0);
    c += (vec3(0.30, 0.33, 0.62) * milk * (1.0 - rift * 0.85)) * uStars * (0.45 + uClarity * 1.1) * smoothstep(0.0, 0.3, y);
    float st = 0.0;
    for (int k = 0; k < 2; k++) {
      float sc = k == 0 ? 95.0 : 190.0;
      vec3 q = d * sc + float(k) * 17.0;
      vec3 ip = floor(q); vec3 fp = fract(q) - 0.5;
      float h = hash(ip);
      float thr = k == 0 ? 0.985 - uClarity * 0.008 : 0.986 - milk * 0.04 - uClarity * 0.014;
      if (h > thr) {
        float tw = 0.72 + 0.28 * sin(uTime * (1.0 + h * 40.0 - 38.0) + h * 900.0);
        st += smoothstep(0.30, 0.02, length(fp)) * (k == 0 ? 1.5 : 0.6) * tw * (0.35 + fract(h * 917.0));
      }
    }
    c += vec3(0.85, 0.9, 1.0) * st * uStars * (1.0 + uClarity * 0.8) * smoothstep(0.02, 0.22, y);
    float md = dot(d, uMoonDir);
    float disk = smoothstep(0.99885, 0.99905, md);
    float mt = texture2D(uNoise, d.xy * 9.0).r;
    c += vec3(0.55, 0.62, 1.0) * (pow(max(md, 0.0), 60.0) * 0.16 + pow(max(md, 0.0), 900.0) * 0.35) * uStars;
    c = mix(c, vec3(1.5, 1.45, 1.3) * (0.72 + mt * 0.5), disk * uStars);
  }
  c = mix(uMist, c, smoothstep(-0.06, 0.05, y));
  gl_FragColor = vec4(c, 1.0);
}`;

/** The Yacana: the llama that Andean astronomers see in the dark dust of the Milky Way. */
function yacana(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.filter = 'blur(5px)';
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(250, 130, 105, 42, 0.05, 0, TAU);
  g.fill();
  g.lineWidth = 27;
  g.lineCap = 'round';
  g.strokeStyle = '#fff';
  g.beginPath();
  g.moveTo(340, 125);
  g.quadraticCurveTo(395, 100, 402, 48);
  g.stroke();
  g.lineWidth = 22;
  g.beginPath();
  g.moveTo(400, 48);
  g.lineTo(436, 56);
  g.stroke();
  g.lineWidth = 13;
  for (const x of [172, 200, 300, 328]) {
    g.beginPath();
    g.moveTo(x, 150);
    g.lineTo(x - 6, 226);
    g.stroke();
  }
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(398, 40);
  g.lineTo(394, 16);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(190, 95),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: { value: tex }, a: { value: 0 }, time: { value: 0 } },
      vertexShader: `varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 v; uniform sampler2D t; uniform float a, time;
        void main(){ float m = texture2D(t, v).r; float e = smoothstep(0.1,0.45,m) * (1.0 - smoothstep(0.45,0.95,m));
        float eye = smoothstep(0.018, 0.004, distance(v * vec2(2.0,1.0), vec2(1.62, 0.80))) * (0.8 + 0.2 * sin(time * 1.3));
        vec3 c = mix(vec3(0.02,0.02,0.08), vec3(0.42,0.5,0.95), e) + eye * vec3(2.2,1.9,1.3);
        gl_FragColor = vec4(c, max(max(m * 0.72, e * 0.55), eye) * a); }`,
    }),
  );
  m.position.set(-70, 205, -330);
  m.lookAt(0, 0, 0);
  m.rotateZ(0.12);
  m.renderOrder = -8;
  m.visible = false;
  return m;
}

function peaks(): THREE.Mesh {
  const rings = 84;
  const segs = 420;
  const pos: number[] = [];
  const cols: number[] = [];
  const idx: number[] = [];
  const height = (x: number, z: number, d: number) => {
    const near = smooth(110, 235, d);
    const wx = x + (noise2(x * 0.012, z * 0.012, 41) - 0.5) * 60;
    const wz = z + (noise2(x * 0.012 + 9, z * 0.012 + 9, 42) - 0.5) * 60;
    const mass = smooth(0.38, 0.72, noise2(wx * 0.0078 + 3.7, wz * 0.0078 + 8.2, 6));
    const big = ridged(wx * 0.0098 + 9.3, wz * 0.0098 + 4.1, 6, 12);
    const fine = ridged(wx * 0.031 + 2.3, wz * 0.031 + 7.1, 4, 23);
    return -46 + near * (30 + mass * 62 + big * (46 + mass * 78) + fine * (8 + mass * 16));
  };
  for (let j = 0; j <= rings; j++) {
    const d = 90 + (j / rings) ** 1.35 * 400;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      pos.push(x, height(x, z, d), z);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) {
    const a = j * (segs + 1) + i;
    idx.push(a, a + 1, a + segs + 1, a + 1, a + segs + 2, a + segs + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal!;
  const p = g.attributes.position!;
  const rock = new THREE.Color(0x5b6577);
  const low = new THREE.Color(0x5c6e52);
  const snow = new THREE.Color(0xf4f8ff);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const v = noise2(p.getX(i) * 0.06, p.getZ(i) * 0.06, 5);
    c.copy(low).lerp(rock, smooth(0, 26, y + v * 16));
    c.lerp(snow, smooth(22, 44, y + v * 22) * clamp(smooth(0.32, 0.62, n.getY(i)) + smooth(66, 96, y) * 0.5));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noiseTex };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPk = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPk; uniform sampler2D uNoise;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        { float a = texture2D(uNoise, vPk.xy * 0.017).a * 0.5 + texture2D(uNoise, vPk.zy * 0.017).a * 0.5; float b = texture2D(uNoise, vPk.xz * 0.05).r;
          float sn = smoothstep(0.42, 0.62, diffuseColor.b + (a - 0.45) * 0.7 + (b - 0.5) * 0.35);
          diffuseColor.rgb = mix(min(diffuseColor.rgb, vec3(0.16,0.17,0.2)) * (0.6 + a * 0.8), vec3(0.86,0.91,1.0), sn * smoothstep(0.1, 0.34, diffuseColor.b)); }`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uAtmo[0].rgb, uAtmo[1].rgb, 0.4) + uAtmo[4].rgb * pow(max(dot(normalize(vAtmoW - cameraPosition), uAtmo[3].xyz), 0.0), 6.0) * uAtmo[3].w * 0.7, 1.0 - smoothstep(-22.0, 38.0, vPk.y));`,
      );
  };
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  return m;
}

const CLOUD_VS = /* glsl */ `
uniform sampler2D uNoise; uniform float uTime, uRise;
varying vec3 vW; varying float vH;
// A rounded fold: the crease at the crest is what makes cloud look like rock.
float billow(float v) { float x = v * 2.0 - 1.0; return 1.12 - sqrt(x * x + 0.055) * 1.12; }
float cl(vec2 p) {
  float a = texture2D(uNoise, p * 0.0042 + vec2(uTime * 0.0006, uTime * 0.00025)).r;
  float b = texture2D(uNoise, p * 0.013 - vec2(uTime * 0.0009, 0.0)).r;
  float c = texture2D(uNoise, p * 0.034 + vec2(0.0, uTime * 0.0016)).r;
  a = billow(a); 
  return a * 0.55 + (billow(b)) * 0.33 + (billow(c)) * 0.10;
}
void main() {
  vec3 p = position;
  float d = length(p.xz);
  vH = cl(p.xz);
  float amp = mix(2.6, 10.0, smoothstep(24.0, 120.0, d));
  p.y += (vH - 0.62) * amp + uRise;
  vW = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const CLOUD_FS = /* glsl */ `
uniform sampler2D uNoise; uniform float uTime; uniform vec3 uLit, uShade, uSunCol, uLightDir; uniform float uSilver, uSoft;
varying vec3 vW; varying float vH;
${ATMO_PARS}
// A rounded fold: the crease at the crest is what makes cloud look like rock.
float billow(float v) { float x = v * 2.0 - 1.0; return 1.12 - sqrt(x * x + 0.055) * 1.12; }
float cl(vec2 p) {
  float a = texture2D(uNoise, p * 0.0042 + vec2(uTime * 0.0006, uTime * 0.00025)).r;
  float b = texture2D(uNoise, p * 0.013 - vec2(uTime * 0.0009, 0.0)).r;
  float c = texture2D(uNoise, p * 0.034 + vec2(0.0, uTime * 0.0016)).r;
  float e = texture2D(uNoise, p * 0.085 + vec2(uTime * 0.002, 0.0)).r;
  a = billow(a);
  return a * 0.55 + (billow(b)) * 0.33 + (billow(c)) * 0.10 + (e - 0.5) * 0.05;
}
void main() {
  float d = length(vW - cameraPosition);
  float e = 2.6 + d * 0.02;
  float h = cl(vW.xz), hx = cl(vW.xz + vec2(e, 0.0)), hz = cl(vW.xz + vec2(0.0, e));
  float amp = 13.0 * (1.0 - uSoft * 0.45);
  vec3 n = normalize(vec3((h - hx) * amp, e, (h - hz) * amp));
  float l = dot(n, uLightDir) * 0.5 + 0.5;
  float occl = smoothstep(0.35, 0.95, h);
  float k = clamp(l * 0.5 + occl * 0.62, 0.0, 1.0);
  vec3 c = mix(uShade, uLit, smoothstep(0.22, 0.86, k));
  vec3 v = normalize(vW - cameraPosition);
  float back = pow(max(dot(v, uLightDir), 0.0), 4.0);
  c += uSunCol * back * smoothstep(0.55, 1.0, h) * uSilver;
  c = mix(c, uAtmo[0].rgb + uAtmo[4].rgb * pow(max(dot(v, uAtmo[3].xyz), 0.0), 6.0) * uAtmo[3].w, 1.0 - exp(-d * d * 0.000022));
  gl_FragColor = vec4(c, 1.0);
}`;

const FLOOR = { half: 52, res: 160 };
/** Ground height by position, so mist can thin out where it meets the ground. */
function floorTexture(): THREE.DataTexture {
  const { half, res } = FLOOR;
  const data = new Uint16Array(res * res);
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    data[j * res + i] = THREE.DataUtils.toHalfFloat(groundAt(((i + 0.5) / res - 0.5) * 2 * half, ((j + 0.5) / res - 0.5) * 2 * half));
  }
  const tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const PUFF_VS = /* glsl */ `
attribute vec4 aPuff; attribute vec4 aSeed; uniform float uTime, uRise, uLift; varying vec2 vUv; varying float vA; varying float vS; varying vec3 vW; varying vec3 vP;
void main() {
  float t = uTime * aSeed.x;
  float along = fract(aSeed.y + t * 0.012);
  vec3 c = aPuff.xyz;
  c.x += sin(t * 0.21 + aSeed.z * 6.0) * 5.0 + (along - 0.5) * 10.0;
  c.y += uRise * aSeed.w + sin(t * 0.3 + aSeed.z * 9.0) * 0.5;
  c.z -= along * uLift * 16.0;
  c.y += along * uLift * 5.5;
  float s = aPuff.w * (0.8 + 0.4 * along);
  vec4 mv = viewMatrix * vec4(c, 1.0);
  float dist = -mv.z;
  mv.xy += (position.xy) * vec2(s * 1.9, s * 0.8);
  vUv = position.xy + 0.5; vS = aSeed.z; vW = c;
  vP = cameraPosition + transpose(mat3(viewMatrix)) * mv.xyz;
  vA = smoothstep(0.0, 0.25, along) * smoothstep(1.0, 0.7, along) * smoothstep(5.0, 15.0, dist);
  gl_Position = projectionMatrix * mv;
}`;
const PUFF_FS = /* glsl */ `
uniform sampler2D uNoise, uFloor; uniform float uTime, uAmt; uniform vec3 uLit, uShade; varying vec2 vUv; varying float vA; varying float vS; varying vec3 vW; varying vec3 vP;
${ATMO_PARS}
void main() {
  vec2 q = (vUv - 0.5) * 2.0;
  float r = 1.0 - dot(q, q);
  if (r <= 0.0) discard;
  float n = texture2D(uNoise, vUv * vec2(0.42, 0.22) + vS * 3.1 + uTime * 0.004).r * 0.65 + texture2D(uNoise, vUv * vec2(0.95, 0.5) - vS + vec2(uTime * 0.008, 0.0)).r * 0.4;
  float a = smoothstep(0.30, 0.95, n * (0.45 + r * 0.75)) * r;
  // A flat card cutting through the yard would leave a straight line.
  a *= smoothstep(0.0, 2.2, vP.y - texture2D(uFloor, vP.xz / ${(FLOOR.half * 2).toFixed(1)} + 0.5).r);
  vec3 c = mix(uShade, uLit, clamp(vUv.y * 0.75 + n * 0.4, 0.0, 1.0));
  vec3 v = normalize(vW - cameraPosition);
  c = mix(c, uAtmo[1].rgb, 0.35);
  c += uAtmo[9].rgb * (atmoGlow(cameraPosition, v, length(vW - cameraPosition), uAtmo[5]) + atmoGlow(cameraPosition, v, length(vW - cameraPosition), uAtmo[6])) * 0.8;
  gl_FragColor = vec4(c, a * vA * uAmt);
}`;

export class Sky {
  readonly root = new THREE.Group();
  private dome: THREE.ShaderMaterial;
  private cloud: THREE.ShaderMaterial;
  private puff: THREE.ShaderMaterial;
  private puffMesh: THREE.InstancedMesh;
  private llama = yacana();

  constructor() {
    this.dome = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uMist: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3() }, uMoonDir: { value: new THREE.Vector3() }, uStars: { value: 0 }, uTime: { value: 0 }, uDisk: { value: 1 }, uClarity: { value: 0 }, uNoise: { value: noiseTex },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p; }`,
      fragmentShader: SKY_FS,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.dome);
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    this.root.add(dome, this.llama, peaks());

    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    const rings = 74;
    const segs = 190;
    for (let j = 0; j <= rings; j++) {
      const d = 8 + (j / rings) ** 1.9 * 480;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        pos.push(Math.cos(a) * d, CLOUD_Y, Math.sin(a) * d + 6);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i;
      idx.push(a, a + 1, a + segs + 1, a + 1, a + segs + 2, a + segs + 1);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    this.cloud = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: { value: noiseTex }, uTime: { value: 0 }, uRise: { value: 0 }, uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
        uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uSilver: { value: 0.5 }, uSoft: { value: 0 }, uAtmo: { value: ATMO },
      },
      vertexShader: CLOUD_VS,
      fragmentShader: CLOUD_FS,
    });
    const sea = new THREE.Mesh(g, this.cloud);
    sea.frustumCulled = false;
    this.root.add(sea);

    const n = 46;
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    const r = rng(19);
    const pf = new Float32Array(n * 4);
    const sd = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * 84;
      const slope = r();
      const z = 40 - slope * 26 - Math.abs(x) * 0.32;
      pf.set([x, CLOUD_Y + 0.4 + slope * 4.2, z, 9 + r() * 12], i * 4);
      sd.set([0.6 + r() * 0.9, r(), r(), 0.7 + slope * 0.8], i * 4);
    }
    quad.setAttribute('aPuff', new THREE.InstancedBufferAttribute(pf, 4));
    quad.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 4));
    this.puff = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uNoise: { value: noiseTex }, uFloor: { value: floorTexture() }, uTime: { value: 0 }, uRise: { value: 0 }, uLift: { value: 0 }, uAmt: { value: 0.6 }, uLit: this.cloud.uniforms.uLit!, uShade: this.cloud.uniforms.uShade!, uAtmo: { value: ATMO } },
      vertexShader: PUFF_VS,
      fragmentShader: PUFF_FS,
    });
    this.puffMesh = new THREE.InstancedMesh(quad, this.puff, n);
    this.puffMesh.frustumCulled = false;
    this.puffMesh.renderOrder = 5;
    this.root.add(this.puffMesh);
  }

  setPuffs(share: number) {
    this.puffMesh.count = Math.round(46 * share);
  }

  update(time: number, light: Daylight) {
    const d = this.dome.uniforms;
    d.uTop!.value.copy(light.top);
    d.uMid!.value.copy(light.mid);
    d.uHor!.value.copy(light.hor);
    d.uMist!.value.copy(light.far);
    d.uSunCol!.value.copy(light.sun.color);
    d.uSunDir!.value.copy(light.sunDir);
    d.uMoonDir!.value.copy(light.moonDir);
    d.uStars!.value = light.stars;
    d.uDisk!.value = 1 - light.stars;
    d.uTime!.value = time;
    d.uClarity!.value = light.clarity;
    const c = this.cloud.uniforms;
    c.uTime!.value = time * 2.2;
    c.uRise!.value = light.night * 2.6;
    c.uSoft!.value = light.night;
    c.uLit!.value.copy(light.cloudLit);
    c.uShade!.value.copy(light.cloudShade);
    c.uSunCol!.value.copy(light.sun.color);
    c.uSilver!.value = 0.75 * (1 - light.stars * 0.75);
    c.uLightDir!.value.copy(light.stars > 0.5 ? light.moonDir : light.sunDir);
    const p = this.puff.uniforms;
    p.uTime!.value = time;
    p.uRise!.value = light.night * 6.5;
    p.uLift!.value = 0.15 + light.night * 0.85;
    p.uAmt!.value = 0.5 + light.night * 0.12;
    const lm = this.llama.material as THREE.ShaderMaterial;
    lm.uniforms.a!.value = light.clarity * light.stars;
    lm.uniforms.time!.value = time;
    this.llama.visible = light.clarity * light.stars > 0.01;
  }
}
