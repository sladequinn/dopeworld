import * as THREE from 'three';
import { BLESSINGS, dish, DISHES, isTuber } from '../content';
import { clamp } from '../core/math';
import { createGuest, GUESTS, type Guest, type GuestDef } from '../cast';
import type { WorldCtx } from '../types';
import { K, KITCHEN, route, GATE } from '../world/layout';
import { dishModel, recipeFrom } from './dishes';
import type { Env } from './env';
import { owned } from './state';

type Phase = 'walking' | 'waiting' | 'ordered' | 'eating' | 'leaving';
interface Visit {
  g: Guest;
  def: GuestDef;
  seat: number;
  phase: Phase;
  order: string;
  line: string;
  plate: THREE.Object3D | null;
  t: number;
}

const seatPos = (i: number) => new THREE.Vector3(KITCHEN.x + K.stools[i]!, KITCHEN.y + K.deck, KITCHEN.z + K.stoolZ);

/** The evening: guests climb out of the mist, sit, eat, and leave something behind. */
export class Service {
  readonly root = new THREE.Group();
  visits: Visit[] = [];
  private queue: string[] = [];
  private wait = 0;
  private opened = false;
  onServed?: () => void;

  constructor(private env: Env) {}

  /** Picks tonight's company: at least one traveler and one spirit, favouring those met least. */
  plan() {
    const s = this.env.state;
    const by = (kind: GuestDef['kind']) => GUESTS.filter((g) => g.kind === kind && !s.servedTonight.includes(g.id)).sort((a, b) => (s.met[a.id] ?? 0) - (s.met[b.id] ?? 0) || GUESTS.indexOf(a) - GUESTS.indexOf(b));
    const t = by('traveler');
    const p = by('spirit');
    const want = Math.max(0, (s.day === 1 ? 2 : 3) - s.servedTonight.length);
    const list: GuestDef[] = [];
    if (t[0]) list.push(t[0]);
    if (p[0]) list.push(p[0]);
    const extra = s.day % 2 ? t[1] : p[1];
    if (extra) list.push(extra);
    this.queue = list.slice(0, want).map((g) => g.id);
    this.wait = 1.5;
    this.opened = true;
  }

  private chooseOrder(def: GuestDef): string {
    const s = this.env.state;
    const ids = def.appetite.filter((a) => dish(a));
    const can = (id: string) => dish(id)!.wants.every((w) => (w.includes('*') ? Object.keys({ ...s.larder, ...s.basket }).some(isTuber) : w.some((x) => owned(s, x) > 0)));
    const n = (s.met[def.id] ?? 0) + s.day;
    const good = ids.filter(can);
    const list = good.length ? good : ids;
    if (list.length) return list[n % list.length]!;
    const tag = DISHES.filter((d) => d.tags.some((t) => def.appetite.includes(t)));
    return (tag.find((d) => can(d.id)) ?? tag[0] ?? DISHES[0]!).id;
  }

  private async arrive(id: string) {
    const def = GUESTS.find((g) => g.id === id)!;
    const seat = K.stools.findIndex((_, i) => !this.visits.some((v) => v.seat === i));
    if (seat < 0) return;
    const g = createGuest(id);
    const start = new THREE.Vector3(GATE.x + (Math.random() - 0.5), 0, GATE.zTop + GATE.len - 2);
    const y = this.ctxGround(start.x, start.z);
    g.root.position.set(start.x, y, start.z);
    g.root.rotation.y = Math.PI;
    this.root.add(g.root);
    const s = this.env.state;
    const line = def.orderLines[(s.met[id] ?? 0) % Math.max(1, def.orderLines.length)] ?? '';
    const v: Visit = { g, def, seat, phase: 'walking', order: this.chooseOrder(def), line, plate: null, t: 0 };
    this.visits.push(v);
    this.env.play(def.kind === 'spirit' ? 'spirit-arrive' : 'bell');
    this.env.ui.toast(def.kind === 'spirit' ? 'Something is coming up the steps. It seems polite.' : 'Boots on the steps. Someone has seen the light.');
    const p = seatPos(seat);
    const way = route(start, { x: 2.6, z: KITCHEN.z + 4 });
    way.push({ x: p.x, z: KITCHEN.z + 3.75 }, { x: p.x, z: p.z + 0.52 });
    for (const w of way) await g.goTo(new THREE.Vector3(w.x, this.ctxGround(w.x, w.z), w.z));
    g.root.position.set(p.x, p.y, p.z);
    g.root.rotation.y = Math.PI;
    g.sit();
    v.phase = 'waiting';
    this.env.play('bell', { gain: 0.6 });
  }
  private ctxGround = (x: number, z: number) => this.ground(x, z);
  ground: (x: number, z: number) => number = () => 0;

  nearest(p: THREE.Vector3): Visit | null {
    let best: Visit | null = null;
    let d = 2.1;
    for (const v of this.visits) {
      if (v.phase !== 'waiting' && v.phase !== 'ordered') continue;
      const q = seatPos(v.seat);
      const k = Math.hypot(q.x - p.x, q.z - p.z);
      if (k < d) {
        d = k;
        best = v;
      }
    }
    return best;
  }

  get openOrder(): Visit | null {
    return this.visits.find((v) => v.phase === 'ordered') ?? this.visits.find((v) => v.phase === 'waiting') ?? null;
  }
  get quiet(): boolean {
    return this.opened && !this.queue.length && !this.visits.length;
  }

  /** Conversation at the counter. */
  greet(v: Visit) {
    const ui = this.env.ui;
    const n = this.env.state.met[v.def.id] ?? 0;
    const close = () => ui.close();
    const order = () => {
      v.phase = 'ordered';
      ui.talk(v.def.name, `${v.line}`, [{ label: 'I’ll see to it', act: close }]);
    };
    if (v.phase === 'ordered') {
      ui.talk(v.def.name, `${v.line} (${dish(v.order)?.name ?? 'Something warm'} would do it.)`, [{ label: 'Coming up', act: close }]);
      return;
    }
    const story = n > 0 ? v.def.story[Math.min(n - 1, v.def.story.length - 1)] : undefined;
    ui.talk(v.def.name, story ?? v.def.intro, [{ label: 'What can I get you?', act: order }]);
  }

  async serve(v: Visit) {
    const env = this.env;
    const s = env.state;
    const c = s.carrying;
    if (!c) return;
    s.carrying = null;
    const overlap = c.tags.filter((t) => v.def.appetite.includes(t)).length;
    const mood = c.dish === v.order ? 'delighted' : v.def.appetite.includes(c.dish) || overlap ? 'happy' : 'curious';
    v.phase = 'eating';
    const plate = dishModel(recipeFrom(c.dish, c.parts)).root;
    const p = seatPos(v.seat);
    plate.position.set(p.x, KITCHEN.y + K.counterY + 0.005, KITCHEN.z + K.counterZ + 0.2);
    this.root.add(plate);
    v.plate = plate;
    env.play('serve');
    env.ui.toast(mood === 'delighted' ? `Exactly the ${c.name} ${v.def.name} was hoping for.` : mood === 'happy' ? `${v.def.name} leans in and smells the steam.` : `${v.def.name} has never seen this before, and is thrilled about it.`);
    await v.g.eat();
    if (!this.visits.includes(v)) return;
    v.g.react(mood);
    s.met[v.def.id] = (s.met[v.def.id] ?? 0) + 1;
    s.servedTonight.push(v.def.id);
    const thanks = v.def.thanksLines[(s.met[v.def.id]! - 1) % Math.max(1, v.def.thanksLines.length)] ?? 'Thank you.';
    const go = () => {
      env.ui.close();
      void this.depart(v);
    };
    const b = v.def.blessing;
    if (b && !s.pending.includes(b.id)) s.pending.push(b.id);
    if (env.ui.modal || this.busy()) {
      env.ui.toast(`${v.def.name}: “${thanks}”`, 7);
      void this.depart(v);
    } else env.ui.talk(v.def.name, thanks, [{ label: 'Travel gently', act: go }]);
    this.onServed?.();
  }
  busy: () => boolean = () => false;

  private async depart(v: Visit) {
    const env = this.env;
    v.phase = 'leaving';
    const at = v.g.root.position.clone();
    const b = v.def.blessing;
    if (b) {
      env.play('blessing');
      env.par.burst(38, () => ({ pos: at.clone().add(new THREE.Vector3(0, 1.1, 0)), spread: 0.5, size: 0.035, kind: 2, life: 3.4, alpha: 1, color: Math.random() < 0.5 ? 0xffc66a : 0xbfd4ff, vel: new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.9), drag: 0.6 }));
      env.ui.toast(`${v.def.name} left something behind: ${BLESSINGS[b.id]?.name ?? b.description}. You will see it in the morning.`, 6);
    }
    if (v.plate) this.root.remove(v.plate);
    v.plate = null;
    const p = seatPos(v.seat);
    const way = [{ x: p.x, z: KITCHEN.z + 3.75 }, ...route({ x: 2.6, z: KITCHEN.z + 4 }, { x: 0, z: GATE.zTop + 5 })];
    if (v.def.kind === 'spirit') way.splice(3);
    for (const w of way) await v.g.goTo(new THREE.Vector3(w.x, this.ground(w.x, w.z), w.z));
    await v.g.leave();
    this.root.remove(v.g.root);
    v.g.dispose();
    this.visits = this.visits.filter((q) => q !== v);
    if (this.quiet) env.ui.toast('The last lantern-walker has gone down into the fog. Rest whenever you like.', 7);
  }

  clear() {
    for (const v of this.visits) {
      this.root.remove(v.g.root);
      if (v.plate) this.root.remove(v.plate);
      v.g.dispose();
    }
    this.visits = [];
    this.queue = [];
    this.opened = false;
  }

  update(dt: number, ctx: WorldCtx) {
    if (this.opened && this.queue.length) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = 15;
        void this.arrive(this.queue.shift()!);
      }
    }
    for (const v of this.visits) {
      v.g.update(dt, ctx);
      v.t += dt;
      if (v.plate && Math.random() < dt * 5) this.env.par.emit({ pos: v.plate.position.clone().add(new THREE.Vector3(0, 0.1, 0)), spread: 0.06, size: 0.09, grow: 0.16, life: 1.6, alpha: 0.18 * clamp(1 - v.t * 0.01), vel: new THREE.Vector3(0, 0.25, 0) });
    }
  }
}
