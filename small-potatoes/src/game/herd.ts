import * as THREE from 'three';
import { createAnimal, type Animal, type AnimalKind } from '../cast';
import { isTuber, nameOf, TUBERS, tuber } from '../content';
import { clamp, noise2, rng } from '../core/math';
import type { WorldCtx } from '../types';
import { flowerClump, leafMat } from '../world/plants';
import { BED_HALF, BEDS, groundAt, KITCHEN, LEVELS, PLOTS, SPRING, SPRING_Y, zAt, type PlotPos } from '../world/layout';
import { skinMat, tuberGeo } from '../world/tubers';
import type { Env } from './env';
import { Nav, WALKERS, type Walker } from './nav';
import { add, save, total } from './state';

type Role = 'roam' | 'soak' | 'wall' | 'fly' | 'hover';
interface Beast {
  a: Animal;
  kind: AnimalKind;
  role: Role;
  level: number;
  home: THREE.Vector3;
  body: Walker | null;
  auto: Parameters<Animal['setBehavior']>[1];
}
/** Clear radius of each body, for keeping them out of each other. */
const GIRTH: Record<AnimalKind, number> = { capybara: 0.42, alpaca: 0.48, llama: 0.55, vizcacha: 0.2, condor: 0.4, hummingbird: 0 };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const LARDER_DOOR = { x: KITCHEN.x + KITCHEN.w / 2 + 0.95, z: KITCHEN.z - 0.4 };

/** Who lives here, where they like to be, and the small jobs they do without being asked. */
export class Herd {
  readonly root = new THREE.Group();
  readonly beasts: Beast[] = [];
  readonly nav = new Nav();
  onDelivered?: () => void;
  onCrops?: () => void;
  private r = rng(303);
  private llama: Beast;
  private cargo: Record<string, number> = {};
  private coming = 0;
  private asked = 3;
  private chore = 22;
  private weeds: THREE.InstancedMesh;
  private finds = new Map<string, THREE.Mesh>();
  private glint = 0;
  private parted: { x: number; z: number } | null = null;
  private bedtime = false;
  private quietUntil = 0;

  constructor(private env: Env) {
    const put = (kind: AnimalKind, role: Role, x: number, z: number, ry: number, level: number, y = groundAt(x, z), radius = 2.8): Beast => {
      const a = createAnimal(kind, { seed: this.beasts.length + 1 });
      a.root.position.set(x, y, z);
      a.root.rotation.y = ry;
      this.root.add(a.root);
      const home = V(x, y, z);
      const body = role === 'fly' || role === 'hover' ? null : { x, y, z, r: GIRTH[kind] };
      if (body) WALKERS.push(body);
      const b: Beast = { a, kind, role, level, home, body, auto: { home, radius } };
      if (role === 'roam') {
        a.pathfinder = this.nav.path;
        b.auto!.canStand = (px, pz) => this.nav.canStand(px, pz) && !WALKERS.some((w) => w !== body && (w.x - px) ** 2 + (w.z - pz) ** 2 < (w.r + GIRTH[kind] + 0.2) ** 2);
      }
      if (role === 'wall') b.auto!.canStand = () => false;
      a.onEvent = (e) => (e.type === 'help' ? this.helped(e.id, e.position) : this.hear(e.id, e.position));
      this.beasts.push(b);
      if (role === 'soak') void a.setBehavior('soak', { waterY: SPRING_Y });
      else void a.setBehavior('auto', b.auto);
      return b;
    };
    put('capybara', 'soak', SPRING.x - 1.0, SPRING.z - 0.45, 0.7, 3);
    put('capybara', 'soak', SPRING.x + 1.05, SPRING.z + 0.55, -1.3, 3);
    put('capybara', 'roam', -7.4, zAt(-1.2, -7.4), 1.2, 3);
    const alpaca = (x: number, s: number, level: number) => put('alpaca', 'roam', x, zAt(s, x), this.r() * 6, level);
    alpaca(-7.6, 20.6, 0);
    alpaca(14.6, 14.6, 1);
    alpaca(-13.6, 8.8, 2);
    alpaca(10.8, -6.9, 4);
    this.llama = put('llama', 'roam', 0.9, zAt(-3.4, 0.9), 0.6, 3, undefined, 2.4);
    const wall = (li: number, x: number, ry: number) => {
      const y = LEVELS[li]!.h + 0.15;
      put('vizcacha', 'wall', x, zAt(LEVELS[li]!.front, x) - 0.24, ry, li, y);
    };
    wall(3, -7.7, 0.3);
    wall(3, -6.8, -0.5);
    wall(4, 6.2, 0.2);
    wall(2, 8.8, -0.3);
    put('condor', 'fly', 5.4, zAt(LEVELS[6]!.front, 5.4) - 0.3, 0.2, 6, LEVELS[6]!.h + 0.15).auto = { radius: 11, altitude: 8.5 };
    put('hummingbird', 'hover', -4.6, zAt(4.2, -4.6), 0, 3, LEVELS[3]!.h + 1.3);

    const geo = flowerClump(23);
    geo.scale(1.35, 1.5, 1.35);
    this.weeds = new THREE.InstancedMesh(geo, leafMat, BEDS.length * 9);
    this.weeds.receiveShadow = true;
    this.weeds.frustumCulled = false;
    for (let i = 0; i < this.weeds.count; i++) this.weeds.setColorAt(i, new THREE.Color(0xffe36a));
    this.root.add(this.weeds);
  }

  // ---- what the farm looks like after a chore

  /** Folds the weeds away from a plant being worked on, so they never stand between the hands and the camera. */
  part(at: { x: number; z: number } | null) {
    this.parted = at;
    this.sync();
  }
  /** Brings weeds, finds and marked plants in line with the save. */
  sync() {
    const s = this.env.state;
    const m = new THREE.Matrix4();
    BEDS.forEach((b, i) => {
      for (let k = 0; k < 9; k++) {
        const on = s.weeds.includes(b.id);
        const x = b.x0 + 0.5 + ((k + noise2(i * 3.1, k * 2.3)) / 9.5) * (b.x1 - b.x0 - 0.8);
        const z = zAt(b.s + BED_HALF * (0.72 + noise2(k * 1.9, i) * 0.4), x);
        const q = on && !(this.parted && Math.hypot(x - this.parted.x, z - this.parted.z) < 1.15) ? 0.8 + noise2(k * 5.1, i * 2.2) * 0.8 : 0;
        m.makeRotationY(k * 2.1 + i).scale(V(q, q, q)).setPosition(x, LEVELS[b.level]!.h + 0.1, z);
        this.weeds.setMatrixAt(i * 9 + k, m);
      }
    });
    this.weeds.instanceMatrix.needsUpdate = true;
    for (const [k, mesh] of this.finds) {
      if (s.finds.some((f) => f.key === k)) continue;
      mesh.removeFromParent();
      this.finds.delete(k);
    }
    for (const f of s.finds) {
      if (this.finds.has(f.key)) continue;
      const mesh = new THREE.Mesh(tuberGeo(tuber(f.id)!, 0, 1, 0.7), skinMat);
      mesh.position.set(f.x, groundAt(f.x, f.z) + 0.07, f.z);
      mesh.rotation.set(0.5, f.x * 9, 0.3);
      mesh.scale.setScalar(1.15);
      mesh.castShadow = true;
      this.root.add(mesh);
      this.finds.set(f.key, mesh);
    }
    this.flowers();
  }
  private bloom(p: PlotPos): THREE.Vector3 {
    return V(p.x, p.y + 0.62, p.z);
  }
  /** Points the hummingbird at whatever is in flower near the kitchen. */
  private flowers() {
    const s = this.env.state;
    const list = PLOTS.filter((p) => s.plots[p.id]!.growth >= 1 && Math.abs(p.bed.level - 3) <= 1 && !s.plots[p.id]!.sweet);
    const picks = list.sort((a, b) => noise2(a.x, a.z + s.day) - noise2(b.x, b.z + s.day)).slice(0, 3);
    for (const b of this.beasts) if (b.role === 'hover') b.auto = { home: b.home, radius: 2.2, targets: picks.map((p) => this.bloom(p)) };
  }
  /** A new day: a few weeds, and every small job can be done again. */
  morning(fetch: boolean) {
    const s = this.env.state;
    const beds = BEDS.filter((b) => this.beasts.some((q) => q.kind === 'alpaca' && q.level === b.level));
    s.weeds = beds.filter((_b, i) => noise2(i * 7.7 + s.day * 3.3, 2.2) > 0.45).slice(0, 3).map((b) => b.id);
    s.chores = {};
    s.finds = [];
    this.chore = 26;
    this.sync();
    if (fetch) {
      this.reset(this.llama);
      this.llama.a.setLoad(1);
      void this.llama.a.setBehavior('haul', { target: this.llama.a.root.position.clone(), to: V(LARDER_DOOR.x, 0, LARDER_DOOR.z) });
    }
  }
  private reset(b: Beast) {
    b.a.root.position.copy(b.home);
  }

  private helped(id: string, at: THREE.Vector3) {
    const env = this.env;
    const s = env.state;
    const puff = (n: number, color: number, y = 0.2, spread = 0.3) =>
      env.par.burst(n, () => ({ pos: at.clone().add(V(0, y, 0)), spread, size: 0.05, kind: 1, alpha: 1, life: 1.4, gravity: 1.6, color, vel: V((this.r() - 0.5) * 1.2, 1.1, (this.r() - 0.5) * 1.2) }));
    const sparkle = (y: number) => env.par.burst(16, () => ({ pos: at.clone().add(V(0, y, 0)), spread: 0.3, size: 0.035, kind: 2, alpha: 1, life: 2.4, color: 0xffd98a, vel: V((this.r() - 0.5) * 0.4, 0.5, (this.r() - 0.5) * 0.4), drag: 0.6 }));
    if (id === 'sniff') {
      const shy = TUBERS.filter((t) => t.id !== 'queqorani');
      const news = shy.filter((t) => !s.found.includes(t.id));
      const pool = news.length ? news.slice(0, 3) : shy;
      const t = pool[Math.floor(this.r() * pool.length)]!;
      s.finds.push({ key: `${s.day}-${s.finds.length}`, id: t.id, x: at.x, z: at.z });
      puff(14, 0x5b3522, 0.08);
      sparkle(0.2);
      this.sync();
      this.tell('A capybara has dug something up and is sitting next to it, not making a fuss.');
    } else if (id === 'weed') {
      const bed = BEDS.reduce((p, q) => (Math.hypot(at.x - (q.x0 + q.x1) / 2, at.z - zAt(q.s, (q.x0 + q.x1) / 2)) < Math.hypot(at.x - (p.x0 + p.x1) / 2, at.z - zAt(p.s, (p.x0 + p.x1) / 2)) ? q : p));
      s.weeds = s.weeds.filter((w) => w !== bed.id);
      for (const p of PLOTS) if (p.bed === bed && s.plots[p.id]!.crop && s.plots[p.id]!.growth < 1) s.plots[p.id]!.growth = Math.min(0.99, s.plots[p.id]!.growth + 0.16);
      puff(22, 0x7da04a, 0.2, 1.1);
      this.sync();
      this.onCrops?.();
      this.tell('An alpaca has weeded a whole bed. The young plants there have stood up a little straighter.');
    } else if (id === 'pollinate') {
      const p = PLOTS.reduce((a, q) => (Math.hypot(q.x - at.x, q.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? q : a));
      const q = s.plots[p.id]!;
      if (q.crop && q.growth >= 1) q.sweet = true;
      env.par.burst(12, () => ({ pos: at.clone(), spread: 0.12, size: 0.022, kind: 2, alpha: 1, life: 1.8, color: 0xffe27a, vel: V((this.r() - 0.5) * 0.4, 0.15, (this.r() - 0.5) * 0.4), gravity: 0.15 }));
      this.tell('The hummingbird has been at the flowers. Those plants will give a little extra.');
      this.flowers();
    } else if (id === 'scout') {
      const p = PLOTS.find((q) => q.id === s.scouted);
      if (!p) return;
      s.plots[p.id]!.sweet = true;
      this.tell(`The condor is circling over ${s.found.includes(s.plots[p.id]!.crop!) ? `some particularly good ${nameOf(s.plots[p.id]!.crop!)}` : 'something you have not met yet'}. Look for the glimmer.`);
    } else if (id === 'haul') this.deposit();
  }
  private tell(line: string) {
    // Once a day each is news. After that it is just nice to see.
    const s = this.env.state;
    const k = `told:${line.slice(0, 14)}`;
    if (s.chores[k] || this.env.time < this.quietUntil) return;
    s.chores[k] = 1;
    this.quietUntil = this.env.time + 25;
    this.env.ui.toast(line, 6);
  }
  private hear(id: string, at: THREE.Vector3) {
    const d = at.distanceTo(this.env.rig.camera.position);
    const gain = clamp(1.15 - d / 16);
    if (gain > 0.04) this.env.play(id, { gain: gain * 0.7 });
  }

  // ---- the player's side

  nearest(p: THREE.Vector3): Beast | null {
    let best: Beast | null = null;
    let d = 1.75;
    for (const b of this.beasts) {
      if (b.role === 'hover' || (b.role === 'fly' && b.a.root.position.y - p.y > 0.6)) continue;
      const q = b.a.root.position;
      if (Math.abs(q.y - p.y) > 2.2) continue;
      const k = Math.hypot(q.x - p.x, q.z - p.z) - (b.kind === 'llama' ? 0.4 : 0);
      if (k < d) {
        d = k;
        best = b;
      }
    }
    return best;
  }
  /** Something small and round, left out for you. */
  find(p: THREE.Vector3) {
    return this.env.state.finds.find((f) => Math.hypot(f.x - p.x, f.z - p.z) < 1.3 && Math.abs(groundAt(f.x, f.z) - p.y) < 1) ?? null;
  }
  get llamaFree() {
    return this.llama.a.behavior !== 'haul' && !total(this.cargo);
  }

  load() {
    const s = this.env.state;
    const a = this.llama.a;
    for (const [id, k] of Object.entries(s.basket)) add(this.cargo, id, k);
    s.basket = {};
    this.coming = 0;
    a.setLoad(0.1);
    this.env.ui.toast('She kneels, sighs very slightly, and lets you load her up.');
    void a.setBehavior('haul', { target: a.root.position.clone(), to: V(LARDER_DOOR.x, 0, LARDER_DOOR.z) });
  }
  private deposit() {
    const s = this.env.state;
    const first = Object.keys(this.cargo)[0];
    const n = total(this.cargo);
    for (const [id, k] of Object.entries(this.cargo)) add(s.larder, id, k);
    this.cargo = {};
    this.env.play('plant');
    if (first) this.env.ui.toast(`Delivered to the larder: ${nameOf(first)}${n > 1 ? ' and friends' : ''}.`);
    this.onDelivered?.();
    save(s);
  }
  /** Finishes any delivery at once, for nights and saves. */
  settle() {
    for (const [id, k] of Object.entries(this.cargo)) add(this.env.state.larder, id, k);
    this.cargo = {};
    this.llama.a.setLoad(0);
    this.coming = 0;
    for (const b of this.beasts) if (b.role === 'roam' || b.role === 'fly') void b.a.setBehavior('auto', b.auto);
  }

  /** The vizcacha with the best view whistles when somebody comes up the steps. */
  announce(at: THREE.Vector3) {
    const b = this.beasts.filter((q) => q.kind === 'vizcacha').sort((p, q) => p.a.root.position.distanceTo(at) - q.a.root.position.distanceTo(at))[0];
    if (b) void b.a.setBehavior('lookout', { target: at.clone().setY(at.y + 1), duration: 5 });
  }

  // ---- small jobs

  private idle(b: Beast) {
    return b.a.behavior === 'auto' || b.a.behavior === 'idle';
  }
  /** Picks one job that the player is close enough to notice. */
  private work(p: THREE.Vector3): boolean {
    const s = this.env.state;
    const near = (v: THREE.Vector3, d: number) => Math.hypot(v.x - p.x, v.z - p.z) < d && Math.abs(v.y - p.y) < 4;
    const jobs: (() => boolean)[] = [];
    const n = (k: string) => s.chores[k] ?? 0;
    const count = (k: string) => (s.chores[k] = n(k) + 1);
    for (const b of this.beasts) {
      if (!this.idle(b)) continue;
      const q = b.a.root.position;
      if (b.kind === 'alpaca' && near(q, 17)) {
        const bed = BEDS.filter((d) => d.level === b.level && s.weeds.includes(d.id)).sort((c, d) => Math.abs((c.x0 + c.x1) / 2 - q.x) - Math.abs((d.x0 + d.x1) / 2 - q.x))[0];
        if (bed) jobs.push(() => {
          const x = clamp(q.x, bed.x0 + 1.4, bed.x1 - 1.4);
          const z = zAt(bed.s + BED_HALF + 0.05, x);
          void b.a.setBehavior('weed', { target: V(x, groundAt(x, z), z) });
          return true;
        });
      }
      if (b.kind === 'capybara' && b.role === 'roam' && n('sniff') < 1 && near(q, 15)) jobs.push(() => {
        for (let i = 0; i < 20; i++) {
          const a = this.r() * 6.283;
          const x = q.x + Math.cos(a) * (2 + this.r() * 2);
          const z = q.z + Math.sin(a) * (2 + this.r() * 2);
          if (!this.nav.canStand(x, z) || !this.nav.clear(q.x, q.z, x, z)) continue;
          count('sniff');
          void b.a.setBehavior('sniff', { target: V(x, groundAt(x, z), z) });
          return true;
        }
        return false;
      });
      if (b.kind === 'condor' && n('scout') < 1) jobs.push(() => {
        const ripe = PLOTS.filter((t) => isTuber(s.plots[t.id]!.crop ?? '') && s.plots[t.id]!.growth >= 1 && !s.plots[t.id]!.sweet && !s.plots[t.id]!.giant);
        const fresh = ripe.filter((t) => !s.found.includes(s.plots[t.id]!.crop!));
        const t = (fresh.length ? fresh : ripe).sort((c, d) => Math.hypot(c.x - p.x, c.z - p.z) - Math.hypot(d.x - p.x, d.z - p.z))[3];
        if (!t) return false;
        count('scout');
        s.scouted = t.id;
        void b.a.setBehavior('scout', { target: V(t.x, t.y, t.z), radius: 3.4, altitude: 4.6 });
        return true;
      });
    }
    while (jobs.length) if (jobs.splice(Math.floor(this.r() * jobs.length), 1)[0]!()) return true;
    return false;
  }

  update(dt: number, ctx: WorldCtx, playing: boolean) {
    const s = this.env.state;
    const p = ctx.playerPos;
    const day = playing && s.phase === 'day' && ctx.night < 0.2;
    if (day && (this.chore -= dt) < 0) this.chore = this.work(p) ? 34 + this.r() * 20 : 6;

    const l = this.llama;
    const n = total(s.basket);
    const o = l.a.root.position;
    if (this.coming > 0 && (this.coming -= dt) <= 0 && l.a.behavior === 'idle') void l.a.setBehavior('auto', l.auto);
    if (day && this.llamaFree && this.coming <= 0 && n >= 5 && Math.hypot(o.x - p.x, o.z - p.z) > 4 && (this.asked -= dt) < 0) {
      this.asked = 30;
      this.coming = 60;
      this.tell('The llama has noticed your bundle and is coming to have opinions about it.');
      const a = Math.atan2(o.x - p.x, o.z - p.z);
      void l.a.goTo(V(p.x + Math.sin(a) * 1.6, p.y, p.z + Math.cos(a) * 1.6));
    }

    const late = ctx.night > 0.45;
    if (late !== this.bedtime) {
      this.bedtime = late;
      for (const b of this.beasts) if (b.role === 'hover') void b.a.setBehavior(late ? 'rest' : 'auto', late ? {} : b.auto);
    }
    for (const b of this.beasts) {
      const q = b.a.root.position;
      if (b.a.behavior === 'idle' && b.role !== 'soak' && !(b === l && this.coming > 0) && !(b.role === 'hover' && late)) {
        // Work can end at a bed's edge or a long way off, so everyone walks home before pottering about again.
        const away = b.role === 'roam' && (Math.hypot(q.x - b.home.x, q.z - b.home.z) > 3 || !this.nav.canStand(q.x, q.z));
        void (away ? b.a.goTo(b.home) : b.a.setBehavior('auto', b.auto));
      }
      if (b.role === 'soak' && b.a.behavior === 'idle') void b.a.setBehavior('soak', { waterY: SPRING_Y });
      if (b.role === 'wall') b.a.update(dt, { ...ctx, groundAt: () => b.home.y });
      else b.a.update(dt, ctx);
      if (b.body) {
        if (b.role === 'roam') this.nav.nudge(q, b.body.r, b.body, dt);
        b.body.x = q.x;
        b.body.y = q.y;
        b.body.z = q.z;
      }
    }

    // Plants the birds have marked, and anything dug up, keep a faint glimmer.
    if (playing && (this.glint -= dt) < 0) {
      this.glint = 0.22;
      const marks = [...PLOTS.filter((t) => s.plots[t.id]!.sweet && s.plots[t.id]!.growth >= 1).map((t) => V(t.x, t.y + 0.55, t.z)), ...s.finds.map((f) => V(f.x, groundAt(f.x, f.z) + 0.12, f.z))];
      for (const m of marks) if (this.r() < 0.45 && m.distanceTo(p) < 30) this.env.par.emit({ pos: m, spread: 0.3, size: 0.026, kind: 2, alpha: 0.9, life: 2, color: 0xffdf8e, vel: V(0, 0.22, 0) });
    }
  }
}
