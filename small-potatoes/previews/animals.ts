import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Animal, AnimalKind, BehaviorOpts, WorldCtx } from '../src/animals';
import { ANIMAL_KINDS, createAnimal } from '../src/animals';

const query = new URLSearchParams(location.search);
/** `?still` hands the clock to a script, for exact screenshots and clips. */
const still = query.has('still');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: still });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 120);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.maxPolarAngle = 1.62;

// ---- the set -------------------------------------------------------------

const WALL_X = -3.4;
const POOL = new THREE.Vector3(3.3, 0, 0.6);
const POOL_R = 1.35;
const WATER = -0.04;
const WALL_H = 0.62;

function groundAt(x: number, z: number): number {
  const d = Math.hypot(x - POOL.x, z - POOL.z);
  if (d < POOL_R) return -0.5 * Math.min(1, (POOL_R - d) / 0.35);
  if (Math.abs(x - WALL_X) < 0.3 && Math.abs(z) < 2.4) return WALL_H;
  return Math.sin(x * 0.7) * Math.cos(z * 0.6) * 0.05;
}

function speckle(a: number, b: number, scale: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const [x, y] = [new THREE.Color(a), new THREE.Color(b)];
  g.fillStyle = x.getStyle();
  g.fillRect(0, 0, 256, 256);
  let s = 5;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = x.clone().lerp(y, r()).getStyle();
    g.globalAlpha = 0.35;
    g.beginPath();
    g.ellipse(r() * 256, r() * 256, 1 + r() * scale, 1 + r() * scale * 0.6, r() * 3, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const moss = speckle(0x5f8a3f, 0x86a352, 5);
moss.repeat.set(9, 9);
const plane = new THREE.PlaneGeometry(40, 40, 180, 180).rotateX(-Math.PI / 2);
for (let i = 0; i < plane.attributes.position!.count; i++) {
  const p = plane.attributes.position!;
  const [x, z] = [p.getX(i), p.getZ(i)];
  const wall = Math.abs(x - WALL_X) < 0.45 && Math.abs(z) < 2.6;
  p.setY(i, wall ? 0 : groundAt(x, z));
}
plane.computeVertexNormals();
const ground = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ map: moss, roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);

const stoneMat = new THREE.MeshStandardMaterial({ map: speckle(0x9b9488, 0x7b766c, 7), roughness: 0.95 });
const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 2), stoneMat, 90);
stones.castShadow = stones.receiveShadow = true;
{
  const m = new THREE.Object3D();
  let n = 0;
  let s = 11;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 12; i++) {
      m.position.set(WALL_X + (r() - 0.5) * 0.06, 0.1 + row * 0.2, -2.3 + i * 0.41 + (row % 2) * 0.18);
      m.rotation.set(r() * 0.2, r() * 0.4, r() * 0.2);
      m.scale.set(0.68, 0.26, 0.5 + r() * 0.08);
      m.updateMatrix();
      stones.setMatrixAt(n++, m.matrix);
    }
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    m.position.set(POOL.x + Math.cos(a) * 1.46, 0, POOL.z + Math.sin(a) * 1.46);
    m.rotation.set(0, -a + r() * 0.5, 0);
    m.scale.set(0.34 + r() * 0.12, 0.2 + r() * 0.1, 0.46);
    m.updateMatrix();
    stones.setMatrixAt(n++, m.matrix);
  }
  m.position.set(0.4, 0.34, -3.1);
  m.scale.set(1.5, 1.25, 1.2);
  m.updateMatrix();
  stones.setMatrixAt(n++, m.matrix);
  stones.count = n;
}
scene.add(stones);

const water = new THREE.Mesh(
  new THREE.CircleGeometry(1.38, 48).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x5fb3ae, roughness: 0.12, transparent: true, opacity: 0.72 }),
);
water.position.set(POOL.x, WATER, POOL.z);
scene.add(water);

const flowers: THREE.Vector3[] = [];
{
  const petal = new THREE.MeshStandardMaterial({ color: 0xd2305f, roughness: 0.7, side: THREE.DoubleSide });
  // Cantuta: a long tube that flares into five lobes.
  const trumpet = new THREE.LatheGeometry(
    [[0.006, 0.09], [0.013, 0.07], [0.012, 0.02], [0.016, -0.04], [0.026, -0.075], [0.048, -0.09]].map(
      ([r, y]) => new THREE.Vector2(r, y),
    ),
    30,
  );
  {
    const p = trumpet.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const lobe = 1 + 0.22 * Math.cos(5 * Math.atan2(p.getX(i), p.getZ(i))) * Math.max(0, -p.getY(i) - 0.05) * 25;
      p.setXYZ(i, p.getX(i) * lobe, p.getY(i), p.getZ(i) * lobe);
    }
    trumpet.computeVertexNormals();
  }
  const leaf = new THREE.SphereGeometry(0.05, 8, 6).scale(0.4, 0.1, 1).translate(0, 0, 0.05);
  const stem = new THREE.MeshStandardMaterial({ color: 0x4b7a35, roughness: 0.9 });
  for (const [x, z, h] of [[-1.5, -2.3, 1.05], [-1.1, -2.6, 1.3], [-1.9, -2.7, 0.9]] as const) {
    const y = groundAt(x, z);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, h, 6), stem);
    s.position.set(x, y + h / 2, z);
    const f = new THREE.Mesh(trumpet, petal);
    f.position.set(x, y + h - 0.02, z + 0.05);
    f.rotation.x = -1.2;
    const bud = new THREE.Mesh(trumpet, petal);
    bud.position.set(x + 0.03, y + h - 0.05, z - 0.03);
    bud.rotation.set(0.7, 0, 0.8);
    bud.scale.set(0.45, 0.75, 0.45);
    s.castShadow = f.castShadow = true;
    scene.add(s, f, bud);
    for (let i = 0; i < 7; i++) {
      const l = new THREE.Mesh(leaf, stem);
      l.position.set(x, y + h * (0.3 + i * 0.095), z);
      l.rotation.set(0.5, i * 2.4, 0, 'YXZ');
      scene.add(l);
    }
    flowers.push(new THREE.Vector3(x, y + h - 0.04, z + 0.14));
  }
}

// Ridges stepping back into the mist, tinted by hand because they stand beyond the fog.
const ridges = [0, 1, 2].map((k) => {
  const line = (a: number) =>
    Math.abs(Math.sin(a * (3 + k) + k * 2.1)) * 0.5 + Math.abs(Math.sin(a * (7 + k * 2) + k)) * 0.3 + Math.sin(a * 23) * 0.04;
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= 220; i++) {
    const a = (i / 220) * Math.PI * 2;
    const r = 48 + k * 14;
    at.push(Math.sin(a) * r, -3, Math.cos(a) * r, Math.sin(a) * r, 1 + (3 + k * 5) * line(a), Math.cos(a) * r);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false, toneMapped: false }));
  scene.add(m);
  return m;
});

// ---- light ---------------------------------------------------------------

const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
const sky = new THREE.HemisphereLight(0xffffff, 0x888866, 1);
const lamps = [
  new THREE.PointLight(0xffb067, 0, 11, 1.7),
  new THREE.PointLight(0xffb878, 0, 9, 1.8),
];
lamps[0]!.position.set(1.4, 1.5, 2.6);
lamps[1]!.position.set(-2.6, 1.7, 1.1);
scene.add(sun, sky, ...lamps);
const gourds = lamps.map((l) => {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xd98032, emissive: 0xff8a2a, emissiveIntensity: 0 }),
  );
  m.position.copy(l.position);
  scene.add(m);
  return m;
});
scene.fog = new THREE.Fog(0xb9d8d8, 14, 42);
scene.background = new THREE.Color();

function setNight(n: number): void {
  ctx.night = n;
  ctx.hour = n < 0.5 ? 10 + n * 14 : 17 + n * 6;
  const mix = (a: number, b: number) => new THREE.Color(a).lerp(new THREE.Color(b), n);
  (scene.background as THREE.Color).copy(mix(0xa9d3d6, 0x171b41));
  scene.fog!.color.copy(scene.background as THREE.Color);
  (scene.fog as THREE.Fog).near = 14 - n * 8;
  (scene.fog as THREE.Fog).far = 42 - n * 20;
  ridges.forEach((r, k) => r.material.color.copy(mix([0x7fa79a, 0x9dc0bd, 0xc4dbd9][k]!, [0x1b2350, 0x222b5e, 0x2c376f][k]!)));
  sun.color.copy(mix(0xfff0d8, 0x7f95ee));
  sun.intensity = 3.1 - 2.45 * n;
  sun.position.set(5 - 9 * n, 9, 6.5);
  sky.color.copy(mix(0xcfe9f5, 0x4a5bb0));
  sky.groundColor.copy(mix(0x8d8f5e, 0x2b2647));
  sky.intensity = 1.35 - 0.5 * n;
  lamps.forEach((l, i) => (l.intensity = n * (i ? 5 : 7)));
  gourds.forEach((g) => {
    (g.material as THREE.MeshStandardMaterial).emissiveIntensity = n * 3;
    g.visible = n > 0.02;
  });
  renderer.toneMappingExposure = 1 + 0.15 * n;
}

// ---- cast ----------------------------------------------------------------

const ctx: WorldCtx = { time: 0, hour: 10, night: 0, playerPos: new THREE.Vector3(0, 0, 5), groundAt };
let cast: Animal[] = [];
let view: AnimalKind | 'all' = 'all';
let seed = 1;
let behavior = 'idle';

const SPOTS: Record<AnimalKind, [number, number, number][]> = {
  capybara: [[3.3, 0.5, -0.9], [1.4, 1.7, -0.3], [2.75, 1.25, -0.2]],
  alpaca: [[-0.2, -0.3, 0.35], [1.4, -1.4, -0.5], [-1.5, 1.2, 0.8]],
  llama: [[-1.7, -0.5, 0.5], [1.7, -0.2, -0.45]],
  vizcacha: [[WALL_X, 0.4, 1.2], [WALL_X, -0.55, 1.5], [WALL_X, 1.5, 1.35]],
  condor: [[0.4, -3.1, 0.15]],
  hummingbird: [[-1.35, -1.9, 0.4], [-0.2, 1.8, -0.4]],
};

function defaults(a: Animal): BehaviorOpts {
  if (a.kind === 'capybara' && inPool(a)) return { waterY: WATER };
  if (a.kind === 'hummingbird') return { targets: flowers, facing: new THREE.Vector3(0, 0, 1) };
  return { radius: 2 };
}
const inPool = (a: Animal) => Math.hypot(a.root.position.x - POOL.x, a.root.position.z - POOL.z) < POOL_R;

function place(a: Animal, x: number, z: number, yaw: number): void {
  a.root.position.set(x, groundAt(x, z), z);
  a.root.rotation.y = yaw;
}

function add(kind: AnimalKind, s: number, x: number, z: number, yaw: number): Animal {
  const a = createAnimal(kind, { seed: s });
  place(a, x, z, yaw);
  a.setLoad(Number(input('load').value));
  a.onEvent = (e) => say(`${e.type === 'help' ? 'Helped' : 'Sound'}: ${e.id}`);
  scene.add(a.root);
  cast.push(a);
  return a;
}

function clear(): void {
  for (const a of cast) a.dispose();
  cast = [];
}

function show(kind: AnimalKind | 'all'): void {
  view = kind;
  clear();
  if (kind === 'all') {
    for (const k of ANIMAL_KINDS) SPOTS[k].forEach(([x, z, r], i) => add(k, seed + i, x, z, r));
    // The condor has claimed the boulder.
    for (const a of cast) if (a.kind === 'condor') a.root.position.y = 0.94;
    for (const a of cast) a.setBehavior(a.kind === 'capybara' && inPool(a) ? 'soak' : 'auto', defaults(a));
    behavior = 'auto';
    camera.position.set(0.5, 2.3, 9.8);
    orbit.target.set(-0.1, 0.7, -0.4);
  } else {
    const wide = { capybara: 1, alpaca: 1.05, llama: 1.3, vizcacha: 0.65, condor: 2, hummingbird: 0.5 }[kind];
    [-1, 0, 1].forEach((i) => add(kind, seed + i + 1, i * wide, Math.abs(i) * -0.25, -i * 0.35 + 0.3));
    const tall = { capybara: 0.35, alpaca: 0.75, llama: 0.9, vizcacha: 0.22, condor: 0.55, hummingbird: 1.2 }[kind];
    behavior = 'idle';
    camera.position.set(0.6 * wide, tall + wide * 0.7, wide * 5 + 1);
    orbit.target.set(0, tall, 0);
  }
  orbit.update();
  buttons();
}

// ---- controls ------------------------------------------------------------

const $ = (id: string) => document.getElementById(id)!;
const input = (id: string) => $(id) as HTMLInputElement;
const say = (text: string) => ($('says').textContent = text);

const NOTES: Record<string, string> = {};

function button(label: string, on: boolean, act: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.setAttribute('aria-pressed', String(on));
  b.onclick = act;
  return b;
}

function buttons(): void {
  $('kinds').replaceChildren(
    ...(['all', ...ANIMAL_KINDS] as const).map((k) =>
      button(k === 'all' ? 'Everyone' : k[0]!.toUpperCase() + k.slice(1), k === view, () => show(k)),
    ),
  );
  const names = [...new Set(cast.flatMap((a) => [...a.behaviors]))];
  $('behaviors').replaceChildren(...names.map((n) => button(n, n === behavior, () => act(n))));
  $('loadRow').style.display = view === 'all' || view === 'llama' ? '' : 'none';
}

function act(name: string): void {
  behavior = name;
  say(NOTES[name] ?? '');
  for (const a of cast) if (a.behaviors.includes(name)) void a.setBehavior(name, defaults(a));
  buttons();
}

input('night').oninput = () => setNight(Number(input('night').value));
input('load').oninput = () => cast.forEach((a) => a.setLoad(Number(input('load').value)));
$('shuffle').onclick = () => {
  seed += 7;
  show(view);
};
$('come').onclick = () => {
  cast.forEach((a, i) => void a.goTo(new THREE.Vector3((i - (cast.length - 1) / 2) * 0.8, 0, 2.4)));
  say('Coming, at their own pace.');
};
$('spin').onclick = () => {
  orbit.autoRotate = !orbit.autoRotate;
  $('spin').setAttribute('aria-pressed', String(orbit.autoRotate));
};

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = [0, 0];
renderer.domElement.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downAt[0]!, e.clientY - downAt[1]!) > 5) return;
  pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  ray.setFromCamera(pointer, camera);
  let best: Animal | null = null;
  let near = 0.45;
  const head = new THREE.Vector3();
  for (const a of cast) {
    const d = Math.min(
      ray.ray.distanceToPoint(a.headPosition(head)),
      ray.ray.distanceToPoint(head.lerp(a.root.position, 0.6)),
    );
    if (d < near) [near, best] = [d, a];
  }
  best?.pet();
  if (best) say(`You pet a ${best.kind}.`);
});

function resize(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const clock = new THREE.Timer();
let frames = 0;
let stamp = performance.now();
function step(dt: number): void {
  ctx.time += dt;
  ctx.playerPos.set(camera.position.x, camera.position.y - 1.5, camera.position.z);
  for (const a of cast) a.update(dt, ctx);
}
function draw(): void {
  renderer.render(scene, camera);
}
function loop(): void {
  clock.update();
  step(Math.min(0.1, clock.getDelta()));
  orbit.update();
  draw();
  if (++frames % 20 === 0) {
    const now = performance.now();
    const { calls, triangles } = renderer.info.render;
    $('stats').textContent = `${Math.round(20000 / (now - stamp))} fps, ${calls} calls, ${Math.round(triangles / 1000)}k triangles with set and shadows. Click an animal to pet it.`;
    stamp = now;
  }
}

setNight(Number(query.get('night') ?? 0));
input('night').value = query.get('night') ?? '0';
resize();
if (still) document.body.classList.add('bare');
show((query.get('kind') as AnimalKind | null) ?? 'all');
if (!still) renderer.setAnimationLoop(loop);

Object.assign(window, {
  stage: {
    THREE, scene, camera, orbit, renderer, ctx, flowers, groundAt, POOL, WATER, stones, water,
    get cast() {
      return cast;
    },
    add, clear, show, act, step, draw, setNight, place, setLight: { sun, sky, lamps },
  },
});
