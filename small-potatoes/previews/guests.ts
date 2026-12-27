import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GUESTS, createGuest, type Guest, type GuestDef, type GuestId, type WorldCtx } from '../src/guests';
import { Part, ball, lathe, tube, type V3 } from '../src/guests/core/geo';
import { haloMaterial } from '../src/guests/core/material';
import { clamp, lerp, noise3, rng, smooth } from '../src/guests/core/noise';
import { bowlGeo, stoneGeo } from '../src/guests/core/parts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const query = new URLSearchParams(location.search);

// ---------------------------------------------------------------- stage

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: query.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, query.has('shot') ? 1 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 160);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.maxPolarAngle = 1.62;
orbit.minDistance = 0.8;
orbit.maxDistance = 16;

const fog = new THREE.FogExp2(0x2b2c66, 0.05);
scene.fog = fog;
const sky = new THREE.Color();
scene.background = sky;
const hemi = new THREE.HemisphereLight(0xbfe4ef, 0x8a6a48, 1);
const sun = new THREE.DirectionalLight(0xfff0d2, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
sun.position.set(5, 9, 5);
scene.add(hemi, sun);

const stone = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, vertexColors: true });
function paint(p: Part, color: string, rough = 0.9): THREE.Mesh {
  const m = new THREE.Mesh(p.build(), stone(color));
  m.material.roughness = rough;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  return m;
}

{
  // Paved terrace, edged with moss, and the andenes stepping away into the fog.
  const r = rng(4);
  const p = new Part();
  p.add(new THREE.CircleGeometry(40, 48), { rot: [-Math.PI / 2, 0, 0], pos: [0, -0.06, 0], color: '#4e6a35', tint: (q, _n, c) => void c.multiplyScalar(0.75 + 0.4 * (0.5 + 0.5 * noise3(q.x, 0, q.z))) });
  const slab = Array.from({ length: 5 }, (_, i) => stoneGeo([0.52, 0.09, 0.42], i + 20, ['#8d8478', '#776f69', '#64813f'], 0.16, 2));
  for (let i = -6; i <= 6; i++)
    for (let j = -6; j <= 6; j++) {
      const x = i * 0.82 + (j % 2) * 0.4 + (r() - 0.5) * 0.12;
      const z = j * 0.7 + (r() - 0.5) * 0.1;
      if (Math.hypot(x, z) > 4.9) continue;
      const g = slab[Math.floor(r() * 5)]!;
      const m = new THREE.Matrix4().makeRotationY((r() - 0.5) * 0.4).setPosition(x, -0.085, z);
      p.add(g.clone().applyMatrix4(m), {});
    }
  const wall = Array.from({ length: 4 }, (_, i) => stoneGeo([0.34, 0.2, 0.24], i + 40, ['#978d80', '#6f6863', '#6f8f43'], 0.24, 2));
  for (let t = 0; t < 4; t++) {
    const R = 5.6 + t * 2.1;
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 30 + t * 9; i++) {
        const a = Math.PI + ((i + (row % 2) * 0.5) / (30 + t * 9) - 0.5) * 3.3;
        const g = wall[Math.floor(r() * 4)]!.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * R, t * 0.95 + 0.12 + row * 0.32, Math.cos(a) * R));
        p.add(g, {});
      }
    const ring = new THREE.RingGeometry(R, R + 2.2, 64, 2, Math.PI * 0.5 - 1.75, 3.5);
    p.add(ring, { rot: [-Math.PI / 2, 0, 0], pos: [0, t * 0.95 + 1.0, 0], color: '#53763a', tint: (q, _n, c) => void c.multiplyScalar(0.7 + 0.5 * (0.5 + 0.5 * noise3(q.x * 2, 0, q.z * 2))) });
    for (let i = 0; i < 46; i++) {
      const a = Math.PI + (r() - 0.5) * 3.1;
      const q = R + 0.4 + r() * 1.4;
      p.add(ball(0.13 + r() * 0.1, 7), { color: r() > 0.3 ? '#5e8d3c' : '#7aa04a', scale: [1, 0.8, 1], pos: [Math.sin(a) * q, t * 0.95 + 1.1, Math.cos(a) * q] });
      if (r() > 0.6) p.add(ball(0.035, 5), { color: r() > 0.5 ? '#d9c0ff' : '#fff2f8', pos: [Math.sin(a) * q, t * 0.95 + 1.25, Math.cos(a) * q] });
    }
  }
  paint(p, '#ffffff', 0.95);
}
{
  const p = new Part();
  for (let i = 0; i < 11; i++) {
    const a = Math.PI + (i / 10 - 0.5) * 3.2;
    const h = 8 + 6 * Math.abs(Math.sin(i * 2.3)) + (i === 6 ? 4 : 0);
    const g = new THREE.ConeGeometry(13 + 3 * Math.sin(i), h, 22, 14);
    p.add(g, { pos: [Math.sin(a) * 44, h / 2 - 4, Math.cos(a) * 44], tint: (q, _n, c) => { const k = q.y + 1.6 * noise3(q.x * 0.6, q.y * 0.5, q.z * 0.6); c.set(k > h * 0.52 - 4 ? '#f4f8ff' : '#7d8aa0'); } });
  }
  const m = paint(p, '#ffffff');
  m.castShadow = false;
}

const stool = paint(
  new Part()
    .add(lathe([[0.01, 0.4], [0.2, 0.4], [0.215, 0.43], [0.2, 0.458], [0.01, 0.462]], { segs: 26, warp: (a) => 0.02 * Math.sin(a * 3) }), { color: '#8b5b37' })
    .add(tube([[0.13, 0.41, 0.1], [0.19, 0, 0.16]], 0.022), { color: '#6f4528' })
    .add(tube([[-0.13, 0.41, 0.1], [-0.19, 0, 0.16]], 0.022), { color: '#6f4528' })
    .add(tube([[0, 0.41, -0.15], [0, 0, -0.23]], 0.022), { color: '#6f4528' }),
  '#ffffff',
);
const table = paint(
  new Part()
    .add(lathe([[0.01, 0.54], [0.36, 0.54], [0.38, 0.57], [0.36, 0.6], [0.01, 0.603]], { segs: 34, warp: (a) => 0.015 * Math.sin(a * 5) }), { color: '#94633c', pos: [1.35, 0, 0.35] })
    .add(new THREE.CylinderGeometry(0.06, 0.1, 0.55, 12), { color: '#6f4528', pos: [1.35, 0.27, 0.35] })
    .add(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 18), { color: '#6f4528', pos: [1.35, 0.025, 0.35] })
    .add(bowlGeo(0.1), { pos: [1.5, 0.6, 0.45] }),
  '#ffffff',
);

// ---- warm lights: carved gourds and clay fire bowls ----
const flames: { light?: THREE.PointLight; power: number; halo: THREE.Mesh; core: THREE.Mesh; seed: number }[] = [];
const quad = new THREE.PlaneGeometry(2, 2);
function warm(at: V3, power: number, size: number, shadow: boolean, light = true, color = 0xffae62, parent: THREE.Object3D = scene): void {
  let l: THREE.PointLight | undefined;
  if (light) {
    l = new THREE.PointLight(color, power, 11, 1.7);
    l.position.set(...at);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      l.shadow.bias = -0.004;
      l.shadow.normalBias = 0.04;
      l.shadow.radius = 4;
    }
    parent.add(l);
  }
  const halo = new THREE.Mesh(quad, haloMaterial(color));
  halo.position.set(...at);
  halo.scale.setScalar(size);
  parent.add(halo);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), new THREE.MeshStandardMaterial({ color: 0x552200, emissive: 0xffb45a, emissiveIntensity: 3 }));
  core.position.set(...at);
  core.scale.set(1, 1.5, 1);
  parent.add(core);
  flames.push({ light: l, power, halo, core, seed: at[0] * 3 + at[2] });
}
function gourd(x: number, y: number, z: number, parent: THREE.Object3D): void {
  const p = new Part().add(lathe([[0.03, -0.15], [0.12, -0.12], [0.155, -0.02], [0.12, 0.09], [0.05, 0.16], [0.045, 0.22]], { segs: 26 }), { color: '#c9772f' });
  const m = new THREE.Mesh(p.build(), new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xff8a30, emissiveIntensity: 0.5, roughness: 0.6, transparent: true, opacity: 0.86 }));
  m.position.set(x, y, z);
  parent.add(m);
  lanterns.push(m);
}
const lanterns: THREE.Mesh[] = [];
{
  const p = new Part();
  for (const [x, z] of [[-1.7, -1.9], [1.9, -1.7], [-2.9, -0.4]] as const) p.add(bowlGeo(0.24), { pos: [x, -0.045, z] });
  paint(p, '#ffffff');
}
function post(side: number, power: number, shadow: boolean): THREE.Group {
  const g = new THREE.Group();
  const p = new Part()
    .add(tube([[0, 0, 0], [side * 0.02, 1.2, 0], [side * -0.04, 2.25, 0], [side * -0.3, 2.32, 0]], 0.04), { color: '#6b4429' })
    .add(tube([[side * -0.3, 2.32, 0], [side * -0.3, 2.13, 0]], 0.007), { color: '#d9c08e' });
  g.add(paint(p, '#ffffff'));
  gourd(side * -0.3, 1.98, 0, g);
  warm([side * -0.3, 1.98, 0], power, 0.6, shadow, true, 0xffae62, g);
  scene.add(g);
  return g;
}
const posts = [post(-1, 17, true), post(1, 14, false)] as const;
warm([-1.7, 0.27, -1.9], 7, 0.55, false, true, 0xff7a30);
warm([1.9, 0.27, -1.7], 7, 0.55, false, true, 0xff7a30);
warm([-2.9, 0.27, -0.4], 0, 0.45, false, false, 0xff7a30);
// A fire bowl for the whole company to stand around; out of sight for single guests.
const hearth = new THREE.Group();
hearth.add(paint(new Part().add(bowlGeo(0.34), { pos: [0, -0.045, 0] }), '#ffffff'));
warm([0, 0.36, 0], 0, 0.8, false, true, 0xff9a4a, hearth);
const hearthFlame = flames[flames.length - 1]!;
hearth.position.set(0.2, 0, 3.1);
scene.add(hearth);

function stage(everyone: boolean): void {
  posts[0].position.set(everyone ? -4.5 : -2.0, 0, everyone ? -0.9 : 1.5);
  posts[1].position.set(everyone ? 4.75 : 2.35, 0, everyone ? -0.9 : 0.7);
  hearthFlame.power = everyone ? 26 : 0;
  // Scaled, not hidden: a changing light count would recompile every shader.
  hearth.scale.setScalar(everyone ? 1 : 0.0001);
  table.visible = !everyone;
}
stage(false);

const stars = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 700 }, (_, i) => { const a = i * 2.39996; const y = 0.08 + 0.9 * ((i * 0.618) % 1); const c = Math.sqrt(1 - y * y); return [Math.cos(a) * c * 120, y * 120, Math.sin(a) * c * 120]; }).flat(), 3)),
  new THREE.PointsMaterial({ color: 0xdfe6ff, size: 0.5, fog: false, transparent: true }),
);
scene.add(stars);

const DAY = { sky: new THREE.Color(0xa9dbe2), fog: new THREE.Color(0xc4e2e6) };
const NIGHT = { sky: new THREE.Color(0x201f52), fog: new THREE.Color(0x2a2a63) };

const ctx: WorldCtx = { time: 0, hour: 21, night: 1, playerPos: new THREE.Vector3(0, 0, 4), groundAt: () => 0 };
let stoolIn = 0;
let seated = false;
let nightGoal = clamp(Number(query.get('night') ?? 1));
ctx.night = nightGoal;

function light(): void {
  const n = ctx.night;
  sky.copy(DAY.sky).lerp(NIGHT.sky, n);
  fog.color.copy(DAY.fog).lerp(NIGHT.fog, n);
  fog.density = lerp(0.012, 0.062, n);
  hemi.color.set(0xcfeaf2).lerp(new THREE.Color(0x4a55b8), n);
  hemi.groundColor.set(0xa08560).lerp(new THREE.Color(0x231c44), n);
  hemi.intensity = lerp(1.7, 0.85, n);
  sun.color.set(0xfff0d2).lerp(new THREE.Color(0x8fa6ff), n);
  sun.intensity = lerp(3.1, 0.65, n);
  sun.position.set(lerp(4, -4, n), lerp(6.5, 9, n), lerp(8, -3, n));
  renderer.toneMappingExposure = lerp(0.88, 1.12, n);
  (stars.material as THREE.PointsMaterial).opacity = smooth(0.6, 1, n) * 0.7;
  for (const f of flames) {
    const k = (0.9 + 0.07 * Math.sin(ctx.time * 9 + f.seed) + 0.05 * Math.sin(ctx.time * 23 + f.seed * 2)) * smooth(0.15, 0.75, n);
    if (f.light) f.light.intensity = f.power * k;
    (f.halo.material as THREE.MeshStandardMaterial).emissive.set(0xffae62).multiplyScalar(k * 0.8);
    (f.core.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.3 + 2.8 * k;
  }
  for (const l of lanterns) (l.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.1 + 0.75 * n;
}

// ---------------------------------------------------------------- guests

const ENTRY = new THREE.Vector3(-1.5, 0, -2.9);
const SEAT = new THREE.Vector3(0, 0, 0);
const LOOK = new THREE.Vector3(0, 0, 6);
let cast: Guest[] = [];
let run = 0;
let current: GuestDef = GUESTS[0]!;
let visit = Number(query.get('visit') ?? 1);
let lines: string[] = [];
let lineAt = 0;

function clear(): void {
  run++;
  seated = false;
  for (const g of cast) g.dispose();
  cast = [];
}

function spawn(id: GuestId, at: THREE.Vector3, yaw = 0): Guest {
  const g = createGuest(id, { visit });
  g.root.position.copy(at);
  g.root.rotation.y = yaw;
  scene.add(g.root);
  cast.push(g);
  return g;
}

function frame(def: GuestDef): void {
  const h = def.height + (def.seat === 'stool' ? 0.18 : 0);
  const d = Math.max(2.5, h * 2.15 + def.radius * 1.1);
  orbit.target.set(0, h * 0.47, 0);
  camera.position.set(d * 0.34, h * 0.62 + 0.25, d * 0.94);
  orbit.update();
}

function show(id: GuestId, at: 'seat' | 'entry' = 'seat'): Guest {
  clear();
  stage(false);
  current = GUESTS.find((g) => g.id === id)!;
  const n = current.story.length;
  visit = Math.min(Math.max(1, visit), n);
  frame(current);
  const g = spawn(id, at === 'seat' ? SEAT : ENTRY, at === 'seat' ? 0 : 0.5);
  say([...beat().lines]);
  panel();
  return g;
}

const beat = () => current.story[Math.min(visit, current.story.length) - 1]!;

function say(l: string[]): void {
  lines = l;
  lineAt = 0;
  $('line').textContent = format(lines[0] ?? '');
  $<HTMLButtonElement>('next').disabled = lines.length < 2;
}
/** The three brothers share a line of dialogue; give each his own row. */
const format = (s: string) => (current.id === 'chicotillos' ? s.replace(/ (?=(Qasa|Wayra|Chikchi): )/g, '\n') : s);

function next(): void {
  lineAt = (lineAt + 1) % Math.max(1, lines.length);
  $('line').textContent = format(lines[lineAt] ?? '');
}

const pick = (a: string[]) => a[(visit - 1) % a.length]!;

async function act(name: string): Promise<void> {
  let g = cast[0];
  if (!g || cast.length > 1 || g.state === 'gone') g = show(current.id, name === 'arrive' || name === 'walk' ? 'entry' : 'seat');
  switch (name) {
    case 'arrive':
      if (g.root.position.distanceTo(ENTRY) > 0.01 || g.state !== 'arriving') g = show(current.id, 'entry');
      say(beat().lines);
      await g.arrive();
      return;
    case 'walk':
      seated = false;
      if (g.root.position.length() < 0.8) {
        await g.goTo(ENTRY);
        await g.goTo(SEAT);
      } else await g.goTo(SEAT);
      await g.goTo(new THREE.Vector3(0, 0, 0.08));
      return;
    case 'sit':
      say([pick(current.orderLines)]);
      seated = true;
      return g.sit({ height: 0.46, face: LOOK });
    case 'stand':
      seated = false;
      return g.stand();
    case 'eat':
      say(beat().after ?? [pick(current.thanksLines)]);
      return g.eat();
    case 'leave':
      seated = false;
      return g.leave();
    default:
      return g.react(name);
  }
}

/** One whole visit, as the kitchen would run it. */
async function playVisit(): Promise<void> {
  const g = show(current.id, 'entry');
  const mine = run;
  const live = () => mine === run;
  await g.arrive();
  if (!live()) return;
  await g.goTo(SEAT);
  if (!live()) return;
  seated = true;
  await g.sit({ height: 0.46, face: LOOK });
  if (!live()) return;
  say([pick(current.orderLines)]);
  await g.react('happy');
  if (!live()) return;
  await g.eat();
  if (!live()) return;
  say(beat().after ?? [pick(current.thanksLines)]);
  await g.react(current.id === 'tourist' ? 'surprised' : 'delighted');
  if (!live()) return;
  if (current.blessing && visit >= (current.blessingVisit ?? 1)) say([current.blessing.description]);
  seated = false;
  await g.leave();
}

function group(): void {
  clear();
  stage(true);
  const place: [GuestId, number, number][] = [
    ['phuyu', -2.75, -2.2], ['amaru', -0.45, -1.8], ['huchuy', 2.45, -2.2],
    ['apacheta', -3.7, -0.1], ['phuska', -2.8, 0.3], ['hiker', -2.0, -0.1], ['tourist', -1.3, 0.15], ['weaver', 0.4, 0.3], ['muleteer', 1.05, -0.3], ['ukuku', 3.55, -0.1],
    ['muki', -0.45, 1.3], ['chicotillos', 1.95, 1.0],
  ];
  for (const [id, x, z] of place) spawn(id, new THREE.Vector3(x, 0, z), Math.atan2(0.3 * -x, 6 - z));
  orbit.target.set(0.1, 1.2, -0.5);
  camera.position.set(0.2, 2.0, 9.6);
  orbit.update();
  for (const b of document.querySelectorAll('#guests button')) b.setAttribute('aria-current', String((b as HTMLElement).dataset.id === 'all'));
  $('name').textContent = 'Everyone';
  $('about').textContent = 'Four travelers and eight spirits, to scale.';
  $('kind').textContent = 'Pick a guest to hear them talk.';
  say(['A quiet night at the kitchen.']);
}

// ---------------------------------------------------------------- panel

function panel(): void {
  for (const b of document.querySelectorAll('#guests button')) b.setAttribute('aria-current', String((b as HTMLElement).dataset.id === current.id));
  $('name').textContent = current.name;
  $('about').textContent = current.intro;
  $('kind').textContent = current.blessing ? `Blessing: ${current.blessing.description}` : `Likes ${current.appetite.dishes.join(', ')}`;
  const v = $('visits');
  v.replaceChildren(
    ...current.story.map((s) => {
      const b = document.createElement('button');
      b.textContent = String(s.visit);
      b.title = s.title;
      b.setAttribute('aria-label', `Visit ${s.visit}: ${s.title}`);
      b.setAttribute('aria-pressed', String(s.visit === visit));
      b.onclick = () => {
        visit = s.visit;
        show(current.id);
      };
      return b;
    }),
  );
}

function button(parent: HTMLElement, label: string, on: () => void, id?: string): void {
  const b = document.createElement('button');
  b.textContent = label;
  if (id) b.dataset.id = id;
  b.onclick = on;
  parent.append(b);
}
{
  const nav = $('guests');
  button(nav, 'Everyone', group, 'all');
  for (const kind of ['traveler', 'spirit'] as const) {
    const h = document.createElement('h2');
    h.textContent = kind === 'traveler' ? 'Travelers' : 'Spirits';
    nav.append(h);
    for (const g of GUESTS.filter((q) => q.kind === kind))
      button(nav, g.name, () => { visit = 1; show(g.id); }, g.id);
  }
  for (const [a, l] of [['arrive', 'Arrive'], ['walk', 'Walk'], ['sit', 'Sit'], ['stand', 'Stand'], ['eat', 'Eat'], ['leave', 'Leave']] as const) button($('acts'), l, () => void act(a));
  for (const m of ['happy', 'delighted', 'surprised', 'puzzled', 'moved']) button($('moods'), m[0]!.toUpperCase() + m.slice(1), () => void act(m));
  $('visit').onclick = () => void playVisit();
  $('next').onclick = next;
  $<HTMLInputElement>('night').value = String(nightGoal);
  $<HTMLInputElement>('night').oninput = (e) => (nightGoal = Number((e.target as HTMLInputElement).value));
}

// ---------------------------------------------------------------- loop

function resize(): void {
  const w = innerWidth;
  const h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Keep guests clear of the side panels.
  camera.clearViewOffset();
  if (!document.body.classList.contains('bare') && w > 860) camera.setViewOffset(w, h, 12, 62, w, h);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

function step(dt: number, render = true): void {
  ctx.time += dt;
  ctx.night += (nightGoal - ctx.night) * (1 - Math.exp(-5 * dt));
  ctx.hour = lerp(11, 21, ctx.night);
  light();
  for (const g of cast) g.update(dt, ctx);
  // The stool is only there while someone needs it.
  const taken = cast.length === 1 && current.seat === 'stool' && ['sitting', 'eating', 'reacting'].includes(cast[0]!.state) && seated;
  stoolIn += ((taken ? 1 : 0) - stoolIn) * (1 - Math.exp(-9 * dt));
  stool.scale.setScalar(Math.max(0.001, stoolIn));
  stool.visible = stoolIn > 0.02;
  if (render) {
    if (!manual) orbit.update();
    renderer.render(scene, camera);
  }
}

let manual = query.has('shot');
if (query.has('bare') || manual) document.body.classList.add('bare');
resize();
if (query.get('id') === 'all') group();
else show((query.get('id') as GuestId | null) ?? 'huchuy');

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!manual) step(dt);
});

declare global {
  interface Window {
    guestPreview: object;
  }
}
// Hooks for scripted captures: step time by hand, aim the camera, drive a guest.
window.guestPreview = {
  step: (dt: number, n = 1) => {
    for (let i = 0; i < n; i++) step(dt, i === n - 1);
  },
  settle: async (seconds: number, dt = 1 / 30) => {
    for (let t = 0; t < seconds; t += dt) {
      step(dt, false);
      await Promise.resolve();
    }
    step(0.0001);
  },
  show: (id: GuestId, v = 1, at: 'seat' | 'entry' = 'seat') => {
    visit = v;
    show(id, at);
  },
  group,
  act: (n: string) => void act(n),
  guest: () => cast[0],
  night: (n: number) => (ctx.night = nightGoal = n),
  aim: (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 34) => {
    camera.position.set(px, py, pz);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(tx, ty, tz);
  },
  info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length }),
};
