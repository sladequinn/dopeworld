import * as THREE from 'three';
import { angleDelta, clamp, damp } from '../core/math';
import type { Input } from '../core/input';
import { ALL_STAIRS, BOXES, GATE, groundAt, OBSTACLES, onDeck, pathDistance, sAt, SPRING, SPRING_Y, wildness } from '../world/layout';
import type { Cook } from './cook';
import type { Env } from './env';
import { WALKERS, type Walker } from './nav';

const R = 0.26;

/** Walking: slides along walls, climbs stairs, and hops down a terrace if you really lean into it. */
export class Player {
  readonly pos = new THREE.Vector3();
  heading = Math.PI;
  speed = 0;
  private vel = new THREE.Vector2();
  private vy = 0;
  private air = false;
  private lean = 0;
  private stepAt = 0;

  private body: Walker = { x: 0, y: 0, z: 0, r: 0.3 };

  constructor(readonly cook: Cook) {
    WALKERS.push(this.body);
  }

  place(x: number, z: number, heading = this.heading) {
    this.pos.set(x, groundAt(x, z), z);
    this.heading = heading;
    this.vel.set(0, 0);
    this.air = false;
    this.sync(0, true);
  }

  private open(x: number, z: number): boolean {
    if (z > GATE.zTop + GATE.len - 1.2 || sAt(x, z) < -30.2) return false;
    if (wildness(x, z) > 0.6) return Math.abs(x - GATE.x) < GATE.w / 2 - 0.1 && z > GATE.zTop - 0.6;
    return true;
  }

  private push(p: THREE.Vector2) {
    for (const o of OBSTACLES) {
      const dx = p.x - o.x;
      const dz = p.y - o.z;
      const d = Math.hypot(dx, dz);
      const m = o.r + R;
      if (d < m && d > 0.001) {
        p.x = o.x + (dx / d) * m;
        p.y = o.z + (dz / d) * m;
      }
    }
    for (const o of WALKERS) {
      if (o === this.body || Math.abs(o.y - this.pos.y) > 0.9) continue;
      const dx = p.x - o.x;
      const dz = p.y - o.z;
      const d = Math.hypot(dx, dz);
      const over = o.r + R - d;
      // Soft, so nobody is ever pinned against a wall by an affectionate alpaca.
      if (over > 0 && d > 0.001) {
        p.x += (dx / d) * Math.min(over, 0.05);
        p.y += (dz / d) * Math.min(over, 0.05);
      }
    }
    for (const b of BOXES) {
      const dx = p.x - b.x;
      const dz = p.y - b.z;
      const ox = b.hw + R - Math.abs(dx);
      const oz = b.hd + R - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) p.x += Math.sign(dx) * ox;
        else p.y += Math.sign(dz) * oz;
      }
    }
  }

  update(dt: number, input: Input | null, yaw: number, env: Env) {
    const ax = input ? input.axis() : { x: 0, y: 0 };
    const run = input && (input.held.has('ShiftLeft') || input.held.has('ShiftRight')) ? 5.2 : 3.3;
    const wade = this.pos.y < SPRING_Y - 0.02 && Math.hypot(this.pos.x - SPRING.x, this.pos.z - SPRING.z) < SPRING.rx + 1;
    const v = run * (wade ? 0.55 : 1);
    const wx = (-Math.sin(yaw) * ax.y + Math.cos(yaw) * ax.x) * v;
    const wz = (-Math.cos(yaw) * ax.y - Math.sin(yaw) * ax.x) * v;
    this.vel.x = damp(this.vel.x, wx, 9, dt);
    this.vel.y = damp(this.vel.y, wz, 9, dt);
    const steps = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.12));
    let blocked = false;
    for (let i = 0; i < steps; i++) {
      const sx = (this.vel.x * dt) / steps;
      const sz = (this.vel.y * dt) / steps;
      const attempt = (dx: number, dz: number): boolean => {
        const q = new THREE.Vector2(this.pos.x + dx, this.pos.z + dz);
        this.push(q);
        if (!this.open(q.x, q.y)) return false;
        const g = groundAt(q.x, q.y);
        if (g - this.pos.y > 0.4) return false;
        // Keep a body's width away from walls, whichever way we slide along them.
        const l = Math.hypot(dx, dz) || 1;
        for (const [ox, oz] of [[dx / l, dz / l], [0, -1]] as const) {
          const w = groundAt(q.x + ox * 0.42, q.y + oz * 0.42) - this.pos.y;
          if (w > 0.62 && w > groundAt(this.pos.x + ox * 0.42, this.pos.z + oz * 0.42) - this.pos.y - 0.01) return false;
        }
        if (!this.air && this.pos.y - g > 0.55) {
          this.lean += dt / steps;
          blocked = true;
          if (this.lean < 0.28) return false;
          this.air = true;
          this.vy = 1.6;
        }
        this.pos.x = q.x;
        this.pos.z = q.y;
        return true;
      };
      if (!attempt(sx, sz) && !attempt(sx, 0)) attempt(0, sz);
    }
    if (!blocked) this.lean = Math.max(0, this.lean - dt * 2);
    const g = groundAt(this.pos.x, this.pos.z);
    if (this.air) {
      this.vy -= 13 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= g && this.vy < 0) {
        this.pos.y = g;
        this.air = false;
        this.lean = 0;
        env.play('step-grass', { gain: 1.3 });
        env.par.burst(7, () => ({ pos: this.pos, spread: 0.2, size: 0.26, grow: 0.4, life: 0.7, alpha: 0.13, color: 0xb9a37c }));
      }
    } else this.pos.y = damp(this.pos.y, g, 18, dt);
    this.speed = this.vel.length();
    if (this.speed > 0.25) this.heading += angleDelta(this.heading, Math.atan2(this.vel.x, this.vel.y)) * clamp(dt * 11);
    if (this.speed > 0.6 && !this.air) {
      this.stepAt += this.speed * dt;
      if (this.stepAt > 1.05) {
        this.stepAt = 0;
        const stone = onDeck(this.pos.x, this.pos.z) || pathDistance(this.pos.x, this.pos.z) < 1.2;
        env.play(stone ? 'step-stone' : 'step-grass', { gain: 0.5 });
        if (wade) env.par.burst(6, () => ({ pos: this.pos.clone().setY(SPRING_Y + 0.03), spread: 0.15, size: 0.045, life: 0.5, alpha: 0.6, kind: 1, gravity: 5, color: 0xd6f2ec, vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.1, (Math.random() - 0.5) * 1.2) }));
      }
    }
    this.sync(dt);
  }

  sync(_dt: number, _snap = false) {
    this.body.x = this.pos.x;
    this.body.y = this.pos.y;
    this.body.z = this.pos.z;
    this.cook.root.position.copy(this.pos);
    this.cook.root.rotation.y = this.heading;
  }
  get onStairs(): boolean {
    return ALL_STAIRS.some((s) => Math.abs(this.pos.x - s.x) < s.w / 2 && this.pos.z > s.zTop && this.pos.z < s.zTop + s.len);
  }
}
