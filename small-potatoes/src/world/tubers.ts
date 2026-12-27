import * as THREE from 'three';
import { clamp, noise2, rng, smooth, TAU } from '../core/math';
import { TUBERS, type Tuber } from '../content';
import { surf } from './materials';

export const skinMat = surf({ kind: 'tuber', color: 0xffffff, vertexColors: true, space: 'object', scale: 5, bump: 0.16, roughness: 0.68 });
const seedOf = (t: Tuber) => TUBERS.indexOf(t) * 13 + 7;

function radius(t: Tuber, u: number, a: number, seed: number): { y: number; z: number; dent: number } {
  const s = t.shape;
  const x = u * 2 - 1;
  let r = Math.sqrt(Math.max(0, 1 - Math.abs(x) ** 2.3));
  if (s.taper) r *= 1 - (x * 0.5 + 0.5) * (1 - s.taper) * 0.75;
  if (s.rings) r *= 1 + Math.sin(u * s.rings * TAU) * 0.055 * smooth(0, 0.15, u) * smooth(1, 0.85, u);
  let k = 1 + (noise2(Math.cos(a) * 1.2 + seed, Math.sin(a) * 1.2 + u * 3.4 + seed, 3) - 0.5) * 0.22;
  let dent = 0;
  const rr = rng(seed + 3);
  const n = s.eyes ?? 0;
  for (let i = 0; i < n; i++) {
    const eu = 0.12 + rr() * 0.76;
    const ea = rr() * TAU;
    let da = Math.abs(a - ea) % TAU;
    if (da > Math.PI) da = TAU - da;
    const d = Math.hypot((u - eu) * s.len * 9, da * 0.62);
    const e = Math.exp(-d * d * 16);
    k -= e * 0.13;
    dent = Math.max(dent, e);
  }
  for (let i = 0; i < (s.knobs ?? 0); i++) {
    const many = (s.knobs ?? 0) > 6;
    const eu = many ? 0.1 + ((i * 0.618) % 1) * 0.8 : 0.86 - (i % 2) * 0.03;
    const ea = many ? i * 2.4 : (i / (s.knobs ?? 1)) * Math.PI * 1.15 - 0.3;
    let da = Math.abs(a - ea) % TAU;
    if (da > Math.PI) da = TAU - da;
    const d = Math.hypot((u - eu) * (many ? 5 : 4.2), da * (many ? 0.95 : 1.5));
    const e = Math.exp(-d * d * (many ? 7 : 5));
    k += e * (many ? 0.36 : 0.62);
  }
  return { y: Math.sin(a) * r * k * s.h * 0.5, z: Math.cos(a) * r * k * s.w * 0.5, dent };
}

/**
 * Tuber body between u0 and u1 along its long axis (X). Cut ends get their own group so the flesh
 * can use a different material: group 0 is skin, group 1 is the cut face.
 */
export function tuberGeo(t: Tuber, u0 = 0, u1 = 1, detail = 1, seedOffset = 0): THREE.BufferGeometry {
  const seed = seedOf(t) + seedOffset;
  const s = t.shape;
  const nu = Math.max(3, Math.round(30 * detail * (u1 - u0)) + 2);
  const nv = Math.max(8, Math.round(30 * detail));
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const c1 = new THREE.Color(t.skin);
  const c2 = new THREE.Color(t.skin2);
  const c = new THREE.Color();
  const bend = (u: number) => (s.bend ?? 0) * s.len * ((u * 2 - 1) ** 2 - 0.35) * 0.5;
  for (let i = 0; i <= nu; i++) {
    const q = i / nu;
    const lin = u0 + (u1 - u0) * q;
    const u = u0 === 0 && u1 === 1 ? 0.5 - Math.cos(q * Math.PI) * 0.5 : lin;
    for (let j = 0; j <= nv; j++) {
      const a = (j / nv) * TAU;
      const p = radius(t, clamp(u, 0.0005, 0.9995), j === nv ? 0 : a, seed);
      pos.push((u - 0.5) * s.len, p.y + bend(u), p.z);
      const n = noise2(Math.cos(a) * 1.5 + seed * 2, Math.sin(a) * 1.5 + u * 4 + seed, 9);
      let m = smooth(s.patch + 0.06, s.patch - 0.06, n);
      if (t.id === 'puma-maki') m = smooth(0.35, 0.75, Math.sin(a * 1 - 0.3)) * smooth(0.55, 0.85, u) + m * 0.25;
      c.copy(c1).lerp(c2, clamp(m)).multiplyScalar(1 - p.dent * 0.42);
      col.push(c.r, c.g, c.b);
      uv.push(u, j / nv);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j;
    idx.push(a, a + nv + 1, a + 1, a + 1, a + nv + 1, a + nv + 2);
  }
  const g = new THREE.BufferGeometry();
  const skinCount = idx.length;
  const caps: [number, number][] = [];
  if (u0 > 0) caps.push([u0, -1]);
  if (u1 < 1) caps.push([u1, 1]);
  for (const [u, dir] of caps) {
    const base = pos.length / 3;
    pos.push((u - 0.5) * s.len, bend(u), 0);
    col.push(1, 1, 1);
    uv.push(0.5, 0.5);
    for (let j = 0; j <= nv; j++) {
      const a = (j / nv) * TAU;
      const p = radius(t, u, j === nv ? 0 : a, seed);
      pos.push((u - 0.5) * s.len, p.y + bend(u), p.z);
      col.push(1, 1, 1);
      uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    }
    for (let j = 0; j < nv; j++) {
      if (dir > 0) idx.push(base, base + 2 + j, base + 1 + j);
      else idx.push(base, base + 1 + j, base + 2 + j);
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nor = g.attributes.normal!;
  for (let i = 0; i <= nu; i++) {
    const a = i * (nv + 1);
    const b = a + nv;
    const v = new THREE.Vector3(nor.getX(a) + nor.getX(b), nor.getY(a) + nor.getY(b), nor.getZ(a) + nor.getZ(b)).normalize();
    nor.setXYZ(a, v.x, v.y, v.z);
    nor.setXYZ(b, v.x, v.y, v.z);
  }
  g.addGroup(0, skinCount, 0);
  if (idx.length > skinCount) g.addGroup(skinCount, idx.length - skinCount, 1);
  return g;
}

/** A cut round lying flat, with a soft edge and a rim of skin. Uses the cut-face texture throughout. */
export function roundGeo(t: Tuber, u: number, thick: number, half = false): THREE.BufferGeometry {
  const seed = seedOf(t);
  const nv = 40;
  const prof: [number, number][] = [[0.001, 0.5], [0.4, 0.5], [0.76, 0.48], [0.9, 0.42], [0.97, 0.28], [1, 0], [0.97, -0.28], [0.9, -0.42], [0.76, -0.48], [0.001, -0.5]];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const widest = Math.max(t.shape.w, t.shape.h) * 0.5;
  for (const [k, y] of prof) for (let j = 0; j <= nv; j++) {
    const a = (j / nv) * TAU;
    const p = radius(t, u, j === nv ? 0 : a, seed);
    const flat = half && p.y < 0 ? 0.1 : 1;
    const warp = (noise2(p.z * k * 40 + seed, p.y * k * 40 + 9, 6) - 0.5) * 0.35 + (k * k * Math.sin(a * 2 + seed)) * 0.12;
    pos.push(p.z * k, (y + warp) * thick, p.y * k * flat);
    uv.push(0.5 + Math.cos(a) * 0.5 * k, 0.5 + Math.sin(a) * 0.5 * k * flat);
  }
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j;
    const c = a + nv + 1;
    idx.push(a, a + 1, c, a + 1, c + 1, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal!;
  for (let i = 0; i < prof.length; i++) {
    const a = i * (nv + 1);
    const v = new THREE.Vector3(n.getX(a) + n.getX(a + nv), n.getY(a) + n.getY(a + nv), n.getZ(a) + n.getZ(a + nv)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(a + nv, v.x, v.y, v.z);
    if (i === 0 || i === prof.length - 1) for (let j = 0; j <= nv; j++) n.setXYZ(a + j, 0, i ? -1 : 1, 0);
  }
  if (half) g.translate(0, 0, -widest * 0.4);
  return g;
}

const faceCache = new Map<string, THREE.MeshStandardMaterial>();
export function drawFace(t: Tuber, size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const S = size / 256;
  const r = rng(seedOf(t) + 100);
  g.fillStyle = t.skin;
  g.fillRect(0, 0, size, size);
  g.save();
  g.scale(S, S);
  g.beginPath();
  g.arc(128, 128, 122, 0, TAU);
  g.clip();
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, t.flesh);
  grad.addColorStop(0.82, t.flesh);
  grad.addColorStop(1, t.pattern === 'plain' ? t.flesh2 : t.flesh);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const wob = (rad: number, amp: number, f: number, ph: number) => {
    g.beginPath();
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * TAU;
      const q = rad + Math.sin(a * f + ph) * amp + (noise2(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + ph + 9, 4) - 0.5) * amp * 3;
      g.lineTo(128 + Math.cos(a) * q, 128 + Math.sin(a) * q);
    }
    g.closePath();
  };
  g.fillStyle = g.strokeStyle = t.flesh2;
  if (t.pattern === 'ring') {
    g.lineWidth = 13;
    wob(97, 4, 5, 1);
    g.stroke();
    g.globalAlpha = 0.5;
    g.lineWidth = 5;
    wob(80, 4, 6, 2);
    g.stroke();
  } else if (t.pattern === 'rays') {
    g.lineWidth = 7;
    wob(102, 3, 6, 1);
    g.stroke();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU + r() * 0.15;
      const l = 40 + r() * 58;
      g.globalAlpha = 0.45 + r() * 0.5;
      g.lineWidth = 2 + r() * 5;
      g.beginPath();
      g.moveTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100);
      g.quadraticCurveTo(128 + Math.cos(a + 0.12) * 80, 128 + Math.sin(a + 0.12) * 80, 128 + Math.cos(a) * (100 - l), 128 + Math.sin(a) * (100 - l));
      g.stroke();
    }
  } else if (t.pattern === 'speckle') {
    for (let i = 0; i < 90; i++) {
      const a = r() * TAU;
      const q = Math.sqrt(r()) * 108;
      g.globalAlpha = 0.4 + r() * 0.5;
      g.beginPath();
      g.arc(128 + Math.cos(a) * q, 128 + Math.sin(a) * q, 1.5 + r() * 4.5, 0, TAU);
      g.fill();
    }
  } else if (t.pattern === 'marble') {
    g.lineWidth = 15;
    wob(100, 7, 4, 1);
    g.stroke();
    for (let i = 0; i < 9; i++) {
      const a = r() * TAU;
      const q = 20 + r() * 58;
      g.save();
      g.translate(128 + Math.cos(a) * q, 128 + Math.sin(a) * q);
      g.rotate(a + 1.3);
      g.scale(1.9, 0.75);
      g.globalAlpha = 0.75;
      g.beginPath();
      g.arc(0, 0, 9 + r() * 10, 0, TAU);
      g.fill();
      g.restore();
    }
  } else if (t.pattern === 'heart') {
    g.globalAlpha = 0.9;
    wob(46, 13, 7, 2);
    g.fill();
    g.globalAlpha = 0.55;
    g.lineWidth = 8;
    wob(100, 6, 9, 1);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.restore();
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const px = (i / 4) % size;
    const py = Math.floor(i / 4 / size);
    const k = 0.93 + noise2(px * 0.12, py * 0.12, 7) * 0.09 + noise2(px * 0.6, py * 0.6, 8) * 0.05;
    for (let j = 0; j < 3; j++) img.data[i + j] = Math.min(255, img.data[i + j]! * k);
  }
  g.putImageData(img, 0, 0);
  return c;
}
export function faceMat(t: Tuber): THREE.MeshStandardMaterial {
  let m = faceCache.get(t.id);
  if (!m) {
    const tex = new THREE.CanvasTexture(drawFace(t));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    m = new THREE.MeshStandardMaterial({ map: tex, color: 0xb4b0aa, roughness: 0.5 });
    faceCache.set(t.id, m);
  }
  return m;
}
const freshCache = new Map<string, THREE.MeshStandardMaterial>();
/** A cut face on the board. It looks sideways, away from every lamp, so it carries a little light of its own. */
export function freshMat(t: Tuber): THREE.MeshStandardMaterial {
  let m = freshCache.get(t.id);
  if (!m) {
    m = faceMat(t).clone();
    m.color.set(0xe8e2d6);
    m.emissiveMap = m.map;
    m.emissive.set(0xffe2b8);
    m.emissiveIntensity = 0.32;
    m.roughness = 0.4;
    freshCache.set(t.id, m);
  }
  return m;
}
const cookedCache = new Map<string, THREE.MeshStandardMaterial>();
/** The same cut face once it has been in a pot: warmer and wet. */
export function cookedMat(t: Tuber): THREE.MeshStandardMaterial {
  let m = cookedCache.get(t.id);
  if (!m) {
    m = faceMat(t).clone();
    m.color.set(0xd8cbb2);
    m.roughness = 0.3;
    cookedCache.set(t.id, m);
  }
  return m;
}

const whole = new Map<string, THREE.BufferGeometry>();
export function wholeGeo(t: Tuber, detail = 0.5): THREE.BufferGeometry {
  const k = `${t.id}-${detail}`;
  let g = whole.get(k);
  if (!g) {
    g = tuberGeo(t, 0, 1, detail);
    whole.set(k, g);
  }
  return g;
}
export function tuberMesh(t: Tuber, detail = 0.7): THREE.Mesh {
  const m = new THREE.Mesh(wholeGeo(t, detail), skinMat);
  m.castShadow = true;
  return m;
}
