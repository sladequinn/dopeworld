import * as THREE from 'three';
import { DISHES, dish, herb, isTuber, nameOf, tuber, type Dish, type StepKind, type Tuber } from '../content';
import { clamp, easeOutBack, noise2, rng, TAU } from '../core/math';
import { at, beam, blob, lathe, merge, paint } from '../world/geo';
import { brothMat, surf } from '../world/materials';
import { cookedMat, faceMat, roundGeo, skinMat, tuberGeo } from '../world/tubers';

export interface Recipe {
  dish: Dish | null;
  id: string;
  name: string;
  blurb: string;
  steps: StepKind[];
  tags: string[];
  parts: string[];
  look: Dish['look'];
}

function assign(wants: string[][], parts: string[]): boolean {
  if (wants.length !== parts.length) return false;
  const go = (i: number, left: string[]): boolean => {
    if (i === wants.length) return true;
    return left.some((p, k) => (wants[i]!.includes(p) || (wants[i]!.includes('*') && isTuber(p))) && go(i + 1, left.filter((_, q) => q !== k)));
  };
  return go(0, parts);
}

/** Every combination makes something: a known dish if it fits, otherwise a dish of the cook's own. */
export function matchRecipe(parts: string[]): Recipe | null {
  if (!parts.length) return null;
  const known = DISHES.find((d) => assign(d.wants, parts)) ?? DISHES.find((d) => d.wants.length < parts.length && parts.some((_, k) => assign(d.wants, parts.filter((_, q) => q !== k)) && !isTuber(parts[k]!)));
  if (known) return { dish: known, id: known.id, name: known.name, blurb: known.blurb, steps: known.steps, tags: known.tags, parts, look: known.look };
  const tags = [...new Set(parts.flatMap((p) => tuber(p)?.tags ?? herb(p)?.tags ?? []))];
  const roots = parts.filter(isTuber);
  if (!roots.length) return { dish: null, id: 'own-tea', name: 'Ridge tea', blurb: `${parts.map(nameOf).join(' and ')}, steeped together because why not.`, steps: ['pour'], tags: [...tags, 'tea'], parts, look: { style: 'cup', sauce: '#b9a650', garnish: '#7ba355' } };
  const a = tuber(roots[0]!)!;
  const names = roots.map(nameOf);
  const name = roots.length === 1 ? `${names[0]}, simply` : roots.length === 2 ? `${names[0]} and ${names[1]} hash` : 'Everything-on-the-ridge hash';
  return { dish: null, id: 'own', name, blurb: 'Not in any book. Smells right, though.', steps: ['peel', 'chop', 'stir', 'plate'], tags, parts, look: { style: 'medley', sauce: a.flesh2, garnish: '#6f9a5c' } };
}

const glossy = (c: THREE.ColorRepresentation, rough = 0.28) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.74), roughness: rough });
const clayMat = surf({ kind: 'clay', color: 0xffffff, vertexColors: true, space: 'object', scale: 3, bump: 0.3, roughness: 0.5 });
const leafy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });

/** Flesh-coloured chunk of a tuber, cut faces and all. */
export function slice(t: Tuber, u0: number, u1: number, detail = 0.6): THREE.Mesh {
  const m = new THREE.Mesh(tuberGeo(t, u0, u1, detail), [skinMat, faceMat(t)]);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** A cooked round, about 10 cm across at most, lying nearly flat. */
export function chip(t: Tuber, seed: number): THREE.Mesh {
  const k = Math.min(1, 0.105 / Math.max(t.shape.w, 0.09));
  const m = new THREE.Mesh(roundGeo(t, 0.32 + (seed % 4) * 0.1, 0.017 / k, seed % 3 === 1), cookedMat(t));
  m.castShadow = m.receiveShadow = true;
  m.scale.setScalar(k);
  m.rotation.set(0.05 - (seed % 2) * 0.12, seed * 1.9, 0.16 - (seed % 3) * 0.1);
  return m;
}
/** A soft rounded herb leaf, cupped along its rib. */
function leaf(len: number, w: number, curl = 0.35): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 6, 8);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const s = p.getX(i) * 2;
    const hw = Math.sin(Math.PI * clamp(t * 0.96 + 0.02) ** 0.8) ** 0.75 * w * 0.62;
    p.setXYZ(i, s * hw, Math.sin(t * 2.6) * curl * len * 0.3 + s * s * hw * 0.35 + Math.sin(t * 19) * Math.abs(s) * len * 0.018, t * len);
  }
  g.computeVertexNormals();
  return g;
}
const mound = (r: number, h: number, c: THREE.ColorRepresentation, wob = 0.12, seed = 1) => new THREE.Mesh(at(lathe([[0.001, h], [r * 0.5, h * 0.92], [r * 0.85, h * 0.55], [r, 0.004], [r * 0.9, 0]], 30, wob, seed), 0, 0, 0), brothMat(c, r, 'sauce'));

const mashMat = surf({ kind: 'tuber', color: 0xffffff, vertexColors: true, space: 'object', scale: 7, bump: 0.16, roughness: 0.5 });
/** A pressed round of mash: soft shoulders, sides that bulge and a surface the spoon has been over. */
function mash(r: number, h: number, c: THREE.ColorRepresentation, seed: number): THREE.Mesh {
  const g = lathe([[0.001, 0], [r * 0.86, 0], [r * 0.97, h * 0.16], [r * 1.01, h * 0.5], [r * 0.97, h * 0.82], [r * 0.86, h * 0.98], [r * 0.45, h * 1.02], [0.001, h * 1.02]], 56, 0.07, seed);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = noise2(x * 55 + seed * 7 + 40, z * 55 + y * 70 + 40, seed) - 0.5;
    p.setXYZ(i, x * (1 + k * 0.05), y + k * h * 0.14 * Number(y > h * 0.5), z * (1 + k * 0.05));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(paint(g, new THREE.Color(c).multiplyScalar(0.8), 0.25, seed), mashMat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export interface Plated {
  root: THREE.Group;
  /** Portions, revealed one by one while plating. */
  stages: THREE.Object3D[];
  liquid?: THREE.Mesh;
}

export function dishModel(r: Recipe): Plated {
  const root = new THREE.Group();
  const stages: THREE.Object3D[] = [];
  const roots = r.parts.map(tuber).filter((t): t is Tuber => !!t);
  const main = roots[0];
  const herbs = r.parts.map(herb).filter((x) => !!x);
  const st = r.look.style;
  const group = (...kids: THREE.Object3D[]) => {
    const g = new THREE.Group();
    g.add(...kids);
    root.add(g);
    stages.push(g);
    return g;
  };
  if (st === 'cup') {
    const cup = new THREE.Mesh(merge([paint(lathe([[0.02, 0], [0.055, 0], [0.06, 0.012], [0.045, 0.02], [0.085, 0.07], [0.088, 0.115], [0.08, 0.118], [0.077, 0.07], [0.02, 0.03]], 30, 0.02), 0x35706c, 0.2), paint(lathe([[0.02, -0.012], [0.11, -0.01], [0.13, 0.006], [0.125, 0.01], [0.05, 0.002]], 30), 0xe8d8b4), paint(at(new THREE.TorusGeometry(0.034, 0.009, 8, 16), 0.098, 0.062, 0), 0x35706c)]), clayMat);
    cup.castShadow = cup.receiveShadow = true;
    root.add(cup);
    const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.075, 40).rotateX(-Math.PI / 2), brothMat(r.look.sauce, 0.075, 'clear'));
    liquid.position.y = 0.03;
    root.add(liquid);
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const lf = new THREE.Mesh(paint(leaf(0.04, 0.022, 0.2), r.look.garnish, 0.2), leafy);
      lf.position.set(Math.cos(i * 2.4) * 0.03, 0.002, Math.sin(i * 2.4) * 0.03);
      lf.rotation.y = i * 1.9;
      g.add(lf);
    }
    liquid.add(g);
    return { root, stages, liquid };
  }
  const deep = st === 'stew';
  const plate = new THREE.Mesh(
    merge([
      paint(deep ? lathe([[0.02, 0], [0.08, 0], [0.085, 0.012], [0.15, 0.05], [0.175, 0.095], [0.166, 0.098], [0.13, 0.055], [0.02, 0.03]], 34, 0.025, 2) : lathe([[0.02, 0], [0.09, 0], [0.095, 0.01], [0.17, 0.02], [0.2, 0.036], [0.194, 0.042], [0.15, 0.028], [0.02, 0.018]], 36, 0.02, 3), 0x8a4327, 0.25),
      paint(at(new THREE.TorusGeometry(deep ? 0.171 : 0.19, 0.0045, 6, 40), 0, deep ? 0.098 : 0.04, 0, 0, Math.PI / 2), 0xf2e3c2),
    ]),
    clayMat,
  );
  plate.castShadow = plate.receiveShadow = true;
  root.add(plate);
  const sprig = (n: number, y: number, rad: number, c = r.look.garnish) => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) parts.push(paint(at(leaf(0.042, 0.022, 0.5), Math.cos(i * 2.4) * rad * Math.sqrt(i / n), y, Math.sin(i * 2.4) * rad * Math.sqrt(i / n), i * 2.1, -0.35), i % 3 ? c : 0x4d7a34, 0.3));
    return new THREE.Mesh(merge(parts), leafy);
  };
  const rr = rng(r.id.length * 7 + r.parts.length);
  const put = (m: THREE.Object3D, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    return m;
  };
  if (st === 'sauced' && main) {
    group(...[0, 1, 2, 3, 4].map((i) => put(chip(main, i), -0.104 + i * 0.052, 0.05, -0.02 + Math.sin(i * 2) * 0.03)));
    if (roots[1]) group(...[0, 1, 2].map((i) => put(chip(roots[1]!, i + 2), -0.055 + i * 0.055, 0.046, 0.075)));
    const sauce = mound(0.086, 0.046, r.look.sauce, 0.5, 5);
    group(put(sauce, 0.0, 0.034, -0.012));
    const bits: THREE.Object3D[] = [];
    for (let i = 0; i < 4; i++) bits.push(put(new THREE.Mesh(blob(0.015, 2, 0.05), glossy(r.look.garnish, 0.35)), Math.cos(i * 1.6 + 0.4) * 0.04, 0.078, Math.sin(i * 1.6 + 0.4) * 0.036 - 0.012));
    const egg = new THREE.Mesh(new THREE.SphereGeometry(0.033, 18, 12, 0, TAU, 0, Math.PI / 2), glossy(0xfff7e6, 0.4));
    const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 14, 10), glossy(0xf4a91e, 0.4));
    egg.rotation.x = Math.PI * 0.62;
    group(...bits, put(egg, 0.115, 0.055, 0.045), put(yolk, 0.115, 0.063, 0.054), put(sprig(9, 0, 0.035, '#5d8f3a'), -0.11, 0.045, 0.06));
  } else if (st === 'stew') {
    const soup = new THREE.Mesh(new THREE.CircleGeometry(0.152, 56).rotateX(-Math.PI / 2), brothMat(r.look.sauce, 0.152));
    soup.receiveShadow = true;
    group(put(soup, 0, 0.075, 0));
    group(...roots.flatMap((t, k) => [0, 1, 2, 3].map((i) => {
      const c = chip(t, i + k);
      c.scale.multiplyScalar(0.74);
      const a = i * 1.6 + k * 0.8;
      const q = 0.048 + k * 0.05;
      return put(c, Math.cos(a) * q, 0.077 + ((i + k) % 3) * 0.004, Math.sin(a) * q);
    })));
    const crumbs: THREE.Object3D[] = [];
    for (let i = 0; i < 10; i++) crumbs.push(put(new THREE.Mesh(blob(0.009 + rr() * 0.006, 3, 0.26, 2.2, i), glossy(i % 3 ? r.look.garnish : 0x7bab3f, 0.55)), Math.cos(i * 2.4) * 0.09 * Math.sqrt(i / 10), 0.083, Math.sin(i * 2.4) * 0.09 * Math.sqrt(i / 10)));
    group(...crumbs, put(sprig(7, 0, 0.03, '#5d8f3a'), 0.02, 0.092, 0));
  } else if (st === 'layers') {
    const second = roots[1] ? (roots[1].id === 'puma-maki' ? '#8a62b0' : roots[1].flesh) : '#e8c860';
    group(put(mash(0.09, 0.038, main?.flesh ?? r.look.sauce, 1), 0, 0.022, 0));
    group(put(mash(0.093, 0.02, r.look.garnish, 2), 0, 0.057, 0), put(mash(0.088, 0.036, second, 3), 0, 0.074, 0));
    const olive = [0, 1, 2].map((i) => put(new THREE.Mesh(blob(0.012, 2, 0.05), glossy(0x2f2230, 0.3)), Math.cos(i * 2.1) * 0.042, 0.122, Math.sin(i * 2.1) * 0.042));
    group(put(mound(0.07, 0.013, r.look.sauce, 0.4, 4), 0, 0.107, 0), ...olive, put(sprig(6, 0, 0.022, '#5d8f3a'), 0, 0.123, 0));
  } else if (st === 'roast') {
    const all = roots.length ? roots : [tuber('amarilla')!];
    all.forEach((t, k) => {
      const a = (k / all.length) * TAU + 0.6;
      const s = Math.min(1, 0.15 / t.shape.len);
      const w = slice(t, 0, 1, 0.7);
      w.scale.setScalar(s);
      w.rotation.set(0.2, a, 0.1);
      const hs = slice(t, 0, 0.5, 0.7);
      hs.scale.setScalar(s);
      hs.rotation.set(0, -Math.PI / 2 + 0.3 - k * 0.2, 0.35);
      group(put(w, Math.cos(a) * 0.075, 0.08, Math.sin(a) * 0.06), put(hs, Math.cos(a + 1) * 0.08, 0.074, Math.sin(a + 1) * 0.07 + 0.03));
    });
    const salsa = lathe([[0.02, 0], [0.032, 0], [0.042, 0.03], [0.038, 0.03], [0.02, 0.016]], 18);
    group(put(new THREE.Mesh(paint(salsa, 0x2f7d7a), clayMat), 0, 0.03, -0.1), put(new THREE.Mesh(new THREE.CircleGeometry(0.036, 18).rotateX(-Math.PI / 2), glossy(0x7d9a3c)), 0, 0.055, -0.1), put(sprig(12, 0.03, 0.12), 0, 0.03, 0));
  } else if (st === 'rings') {
    const ring = (i: number) => {
      const g = new THREE.TorusGeometry(0.045, 0.019, 12, 26);
      const p = g.attributes.position!;
      for (let k = 0; k < p.count; k++) {
        const q = 1 + (noise2(p.getX(k) * 60 + i * 9, p.getY(k) * 60 + p.getZ(k) * 40, i) - 0.5) * 0.16;
        p.setXYZ(k, p.getX(k) * q, p.getY(k) * q, p.getZ(k) * q);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, glossy(i % 2 ? 0xc4742a : 0xd58a38, 0.55));
      m.castShadow = true;
      m.rotation.set(Math.PI / 2 + (rr() - 0.5) * 0.5, (rr() - 0.5) * 0.4, 0);
      return m;
    };
    group(put(ring(0), -0.055, 0.045, 0.03), put(ring(1), 0.055, 0.045, 0.03), put(ring(2), 0, 0.045, -0.055));
    group(put(ring(3), 0.0, 0.078, 0.01));
    const syrup: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) syrup.push(at(new THREE.TorusGeometry(0.03 + i * 0.016, 0.005, 6, 30, 4.6), Math.sin(i) * 0.012, 0.1 - i * 0.009, Math.cos(i) * 0.012, 0, Math.PI / 2, i));
    group(new THREE.Mesh(merge([...syrup, at(new THREE.CircleGeometry(0.13, 26), 0, 0.03, 0, 0, -Math.PI / 2)]), brothMat(r.look.sauce, 0.13, 'clear')));
  } else {
    const all = roots.length ? roots : [tuber('amarilla')!];
    const heap: THREE.Object3D[] = [];
    for (let i = 0; i < 16; i++) {
      const t = all[i % all.length]!;
      const q = Math.sqrt(i / 16) * 0.095;
      const c = chip(t, i);
      c.scale.multiplyScalar(0.72);
      c.rotation.set(rr() * 3, rr() * 6, rr() * 3);
      heap.push(put(c, Math.cos(i * 2.4) * q, 0.05 + (1 - q / 0.1) * 0.05, Math.sin(i * 2.4) * q));
    }
    group(...heap.slice(6));
    group(...heap.slice(0, 6));
    group(put(sprig(16, 0, 0.09), 0, 0.09, 0), put(mound(0.05, 0.026, 0xfaf3e2, 0.2, 7), 0.115, 0.03, 0.06));
  }
  if (herbs.length && st !== 'roast') root.children.at(-1)!.add(put(sprig(6, 0, 0.03, herbs[0]!.leaf), -0.05, 0.1, 0.02));
  return { root, stages };
}

export function showStages(p: Plated, n: number, t: number) {
  p.stages.forEach((s, i) => {
    s.visible = i < n;
    if (i === n - 1) {
      const e = easeOutBack(clamp(t / 0.35));
      s.position.y = (1 - e) * 0.16;
      s.scale.setScalar(0.6 + 0.4 * e);
    }
  });
}
export const recipeFrom = (id: string, parts: string[]): Recipe => {
  const m = matchRecipe(parts)!;
  const d = dish(id);
  return d && m.id !== id ? { ...m, dish: d, id: d.id, name: d.name, look: d.look } : m;
};

/** Long kitchen knife, blade along X, edge down. */
export function knifeModel(): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.24, 0.002);
  shape.quadraticCurveTo(0.22, 0.045, 0.16, 0.05);
  shape.lineTo(0, 0.052);
  const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.003, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xaab2b8, metalness: 0.85, roughness: 0.28, emissive: 0x20262c });
  const b = new THREE.Mesh(blade, steel);
  const hnd = new THREE.Mesh(paint(beam(new THREE.Vector3(0.0, 0.032, 0.001), new THREE.Vector3(-0.13, 0.03, 0.001), 0.015, 0.018, { seed: 2 }), 0x6b3f22, 0.2), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  b.castShadow = hnd.castShadow = true;
  g.add(b, hnd);
  return g;
}
export function spoonModel(): THREE.Mesh {
  return new THREE.Mesh(
    paint(merge([beam(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.44, 0), 0.012, 0.009, { seed: 3, bow: 0.02 }), at(blob(0.036, 2, 0.05), 0, -0.02, 0, 0, 0, 0, [1, 1.4, 0.45])]), 0xb98550, 0.25),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
  );
}
