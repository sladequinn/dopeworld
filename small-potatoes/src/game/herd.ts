import * as THREE from 'three';
import { createAnimal, type Animal, type AnimalKind } from '../cast';
import { nameOf } from '../content';
import { rng, TAU } from '../core/math';
import type { WorldCtx } from '../types';
import { bedMask, groundAt, halfWidth, K, KITCHEN, LEVELS, OBSTACLES, onDeck, route, SPRING, SPRING_Y, zAt } from '../world/layout';
import type { Env } from './env';
import { add, save, total } from './state';

interface Beast {
  a: Animal;
  kind: AnimalKind;
  mode: 'still' | 'wander' | 'soak' | 'llama' | 'fly' | 'hover';
  level: number;
  wait: number;
  busy: boolean;
  home: THREE.Vector3;
  phase: number;
}
const free = (x: number, z: number) => bedMask(x, z) < 0.05 && !onDeck(x, z) && !OBSTACLES.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.5) && Math.hypot((x - SPRING.x) / 1.3, z - SPRING.z) > 3.6;

/** Who lives here, where they like to be, and the llama's delivery round. */
export class Herd {
  readonly root = new THREE.Group();
  readonly beasts: Beast[] = [];
  private r = rng(303);
  private cargo: Record<string, number> = {};
  private llama: Beast;
  private called = false;
  onDelivered?: () => void;

  constructor(private env: Env) {
    const put = (kind: AnimalKind, mode: Beast['mode'], x: number, y: number | null, z: number, ry: number, level = 0): Beast => {
      const a = createAnimal(kind, { seed: this.beasts.length + 1 });
      a.root.position.set(x, y ?? groundAt(x, z), z);
      a.root.rotation.y = ry;
      this.root.add(a.root);
      const b: Beast = { a, kind, mode, level, wait: 2 + this.r() * 6, busy: false, home: a.root.position.clone(), phase: this.r() * TAU };
      this.beasts.push(b);
      return b;
    };
    put('capybara', 'soak', SPRING.x - 0.9, SPRING_Y - 0.3, SPRING.z - 0.5, 0.7).a.setBehavior('soak');
    put('capybara', 'soak', SPRING.x + 0.8, SPRING_Y - 0.3, SPRING.z + 0.7, 1.9).a.setBehavior('soak');
    put('capybara', 'soak', SPRING.x + 1.0, SPRING_Y - 0.28, SPRING.z - 1.0, -0.6).a.setBehavior('soak');
    put('alpaca', 'wander', -8, null, zAt(20.8, -8), 1, 0);
    put('alpaca', 'wander', 15, null, zAt(16, 15), 2, 1);
    put('alpaca', 'wander', -14.5, null, zAt(9.4, -14.5), 0.4, 2);
    put('alpaca', 'wander', 10.6, null, zAt(-9, 10.6), 3, 4);
    this.llama = put('llama', 'llama', 1.6, null, zAt(-1.8, 1.6), 0.6, 3);
    const wall = (li: number, x: number) => put('vizcacha', 'still', x, LEVELS[li]!.h + 0.16, zAt(LEVELS[li]!.front, x) - 0.2, (this.r() - 0.5) * 0.8, li).a.setBehavior('sunbathe');
    wall(3, -7.6);
    wall(3, -6.9);
    wall(4, 6.2);
    wall(2, 8.8);
    put('condor', 'fly', 0, 34, 0, 0);
    put('hummingbird', 'hover', 4.0, KITCHEN.y + 1.2, zAt(-4.9, 4.0), 0);
  }

  nearest(p: THREE.Vector3): Beast | null {
    let best: Beast | null = null;
    let d = 1.7;
    for (const b of this.beasts) {
      if (b.mode === 'fly' || b.mode === 'hover') continue;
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
  get llamaFree() {
    return !this.llama.busy && !total(this.cargo);
  }

  private async walk(b: Beast, to: { x: number; z: number }) {
    b.busy = true;
    const p = b.a.root.position;
    for (const w of route({ x: p.x, z: p.z }, to)) await b.a.goTo(new THREE.Vector3(w.x, groundAt(w.x, w.z), w.z));
    b.busy = false;
  }

  async load() {
    const s = this.env.state;
    const b = this.llama;
    const n = total(s.basket);
    for (const [id, k] of Object.entries(s.basket)) add(this.cargo, id, k);
    s.basket = {};
    b.a.setLoad(Math.min(1, n / 12));
    this.env.play('llama-hum');
    this.env.ui.toast('She sighs, very slightly, and sets off for the kitchen.');
    await this.walk(b, { x: 2.4, z: zAt(4.4, 2.4) });
    await this.walk(b, { x: KITCHEN.x + K.larder.x + 1.9, z: KITCHEN.z + 1.2 });
    for (const [id, k] of Object.entries(this.cargo)) add(s.larder, id, k);
    const first = Object.keys(this.cargo)[0];
    this.cargo = {};
    b.a.setLoad(0);
    this.called = false;
    this.env.play('plant');
    this.env.ui.toast(first ? `Delivered to the larder: ${nameOf(first)}${n > 1 ? ' and friends' : ''}.` : 'Delivered.');
    this.onDelivered?.();
    save(s);
    await this.walk(b, { x: 1.6, z: zAt(-1.8, 1.6) });
  }

  /** Finishes any delivery immediately, for nightfall skips and saves. */
  settle() {
    for (const [id, k] of Object.entries(this.cargo)) add(this.env.state.larder, id, k);
    this.cargo = {};
    this.llama.a.setLoad(0);
    this.called = false;
  }

  update(dt: number, ctx: WorldCtx) {
    const p = ctx.playerPos;
    for (const b of this.beasts) {
      const o = b.a.root;
      if (b.mode === 'fly') {
        const t = ctx.time * 0.055 + b.phase;
        o.visible = ctx.night < 0.7;
        o.position.set(Math.cos(t) * 46, 27 + Math.sin(t * 2.3) * 4, Math.sin(t) * 38 - 8);
        o.rotation.set(0, -t, 0.24);
      } else if (b.mode === 'hover') {
        const t = ctx.time * 0.5 + b.phase;
        o.visible = ctx.night < 0.35;
        const spots = [[4.0, -4.9], [13.9, -4.6], [14.4, 4.2]] as const;
        const s = spots[Math.floor(ctx.time / 14) % 3]!;
        const tx = s[0] + Math.sin(t * 2.1) * 0.7;
        const tz = zAt(s[1], s[0]) + Math.cos(t * 1.7) * 0.7;
        o.position.x += (tx - o.position.x) * Math.min(1, dt * 2);
        o.position.z += (tz - o.position.z) * Math.min(1, dt * 2);
        o.position.y = KITCHEN.y + 1.0 + Math.sin(t * 3.7) * 0.15;
      } else if (b.mode === 'soak') {
        o.position.y = b.home.y + Math.sin(ctx.time * 0.8 + b.phase) * 0.015;
      } else if (b.mode === 'wander' && !b.busy) {
        b.wait -= dt * (ctx.night > 0.6 ? 0.15 : 1);
        if (b.wait <= 0) {
          b.wait = 7 + this.r() * 14;
          const L = LEVELS[b.level]!;
          for (let k = 0; k < 14; k++) {
            const s = L.back + 0.9 + this.r() * (L.front - L.back - 1.6);
            const x = Math.max(-halfWidth(s) + 2, Math.min(halfWidth(s) - 2, o.position.x + (this.r() - 0.5) * 9));
            const z = zAt(s, x);
            const mx = (x + o.position.x) / 2;
            const mz = (z + o.position.z) / 2;
            if (!free(x, z) || !free(mx, mz)) continue;
            void this.walk(b, { x, z });
            break;
          }
        }
      } else if (b.mode === 'llama' && !b.busy && !total(this.cargo)) {
        const n = total(this.env.state.basket);
        const d = Math.hypot(o.position.x - p.x, o.position.z - p.z);
        if (n >= 5 && ctx.night < 0.3 && d > 4) {
          b.wait -= dt;
          if (b.wait <= 0) {
            b.wait = 3;
            if (!this.called) {
              this.called = true;
              this.env.ui.toast('The llama has noticed your bundle and is coming to have opinions about it.');
              this.env.play('llama-hum');
            }
            const a = Math.atan2(o.position.x - p.x, o.position.z - p.z);
            void this.walk(b, { x: p.x + Math.sin(a) * 1.3, z: p.z + Math.cos(a) * 0.6 });
          }
        }
      }
      b.a.update(dt, ctx);
    }
  }
}
