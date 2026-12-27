import * as THREE from 'three';
import { BLESSINGS, dish, DISHES, isTuber, nameOf } from '../content';
import { createGuest, GUESTS, type Guest, type GuestDef, type GuestId } from '../cast';
import type { WorldCtx } from '../types';
import { K, KITCHEN, route, STAIRS } from '../world/layout';
import { dishModel, recipeFrom } from './dishes';
import type { Env } from './env';
import { WALKERS, type Nav, type Walker } from './nav';
import { owned, type GameState } from './state';

type Phase = 'coming' | 'waiting' | 'ordered' | 'eating' | 'leaving';
interface Visit {
  g: Guest;
  def: GuestDef;
  nth: number;
  spot: Spot;
  phase: Phase;
  order: string;
  line: string;
  plate: THREE.Object3D | null;
  body: Walker;
}
interface Spot {
  kind: 'stool' | 'floor';
  pos: THREE.Vector3;
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(KITCHEN.x + x, KITCHEN.y + y, KITCHEN.z + z);
/** Middle stools first, so two guests sit like company. */
const STOOLS: Spot[] = [2, 1, 3, 0].map((i) => ({ kind: 'stool', pos: at(K.stools[i]!, K.deck, K.stoolZ) }));
const FLOOR: Spot[] = [
  { kind: 'floor', pos: at(-0.4, 0, 5.1) },
  { kind: 'floor', pos: at(-6.6, 0, 2.7) },
];
/** The order in which spirits first hear about the kitchen. */
const SPIRIT_ORDER = ['huchuy', 'chicotillos', 'phuyu', 'muki', 'ukuku', 'phuska', 'amaru', 'apacheta'];
const TRAVELER_ORDER = ['tourist', 'hiker', 'weaver', 'muleteer'];
/** Dishes a guest may ask for by name in an order line. */
const NAMED: [RegExp, string][] = [
  [/causa/i, 'causa'], [/ocopa/i, 'ocopa'], [/chamomile/i, 'manzanilla-tea'], [/mu[ñn]a/i, 'mate-de-muna'], [/picarones|sweet!/i, 'picarones'], [/olluquito|thin and long/i, 'olluquito'],
  [/in the ground/i, 'huatia'], [/golden one|yellow/i, 'papa-huancaina'], [/ají/i, 'picante-de-papa'], [/broth|soup/i, 'locro'], [/layers/i, 'causa'], [/a tea|tea\?/i, 'te-hierba-luisa'],
];

const defOf = (id: string) => GUESTS.find((g) => g.id === id)!;

/** Settles who comes tonight: one traveler, and spirits who keep returning until their story is told. */
export function castNight(s: GameState): string[] {
  const n = (id: string) => s.met[id] ?? 0;
  const seen = (id: string) => s.lastSeen[id] ?? -9;
  const travelers = [...TRAVELER_ORDER].sort((a, b) => (n(a) ? seen(a) : -2 + TRAVELER_ORDER.indexOf(a) * 0.1) - (n(b) ? seen(b) : -2 + TRAVELER_ORDER.indexOf(b) * 0.1));
  const open = SPIRIT_ORDER.filter((id) => n(id) < (defOf(id).blessingVisit ?? 4));
  const ring = (open.length ? open.slice(0, 3) : SPIRIT_ORDER).sort((a, b) => seen(a) - seen(b) || SPIRIT_ORDER.indexOf(a) - SPIRIT_ORDER.indexOf(b));
  const out = s.day === 1 ? [travelers[0]!, ring[0]!] : [travelers[0]!, ring[0]!, ring[1]!];
  return out.filter(Boolean);
}

/** The evening: guests gather out of the mist, sit, eat, and leave something behind. */
export class Service {
  readonly root = new THREE.Group();
  visits: Visit[] = [];
  private ready = new Map<string, Guest>();
  private queue: string[] = [];
  private wait = 0;
  private opened = false;
  onServed?: () => void;
  onArrive?: (at: THREE.Vector3) => void;
  nav: Nav | null = null;
  ground: (x: number, z: number) => number = () => 0;
  busy: () => boolean = () => false;

  constructor(private env: Env, private warm: (o: THREE.Object3D) => void) {}

  /** Builds tonight's guests ahead of time, behind a dark or loading screen. */
  prepare() {
    const s = this.env.state;
    for (const id of s.cast) {
      if (this.ready.has(id) || s.servedTonight.includes(id)) continue;
      const g = createGuest(id as GuestId, { visit: (s.met[id] ?? 0) + 1 });
      this.warm(g.root);
      this.ready.set(id, g);
    }
  }

  plan() {
    const s = this.env.state;
    this.prepare();
    this.queue = s.cast.filter((id) => !s.servedTonight.includes(id) && !this.visits.some((v) => v.def.id === id));
    this.wait = 0.5;
    this.opened = true;
  }

  private beat(v: { def: GuestDef; nth: number }) {
    return v.def.story.find((b) => b.visit === v.nth);
  }

  private chooseOrder(def: GuestDef, nth: number, line: string): string {
    const s = this.env.state;
    const named = NAMED.find(([re]) => re.test(line))?.[1];
    if (named) return named;
    const have = Object.keys({ ...s.larder, ...s.basket });
    const can = (id: string) => dish(id)!.wants.every((w) => (w.includes('*') ? have.some(isTuber) : w.some((x) => owned(s, x) > 0)));
    const likes = [...def.appetite.dishes, ...DISHES.filter((d) => d.tags.some((t) => def.appetite.flavors.includes(t))).map((d) => d.id)].filter((id) => dish(id));
    const feature = def.story.find((b) => b.visit === nth)?.features?.find((f) => owned(s, f) > 0 || dish(f));
    if (feature && dish(feature)) return feature;
    const fits = feature ? likes.find((id) => can(id) && dish(id)!.wants.some((w) => w.includes(feature))) : undefined;
    return fits ?? likes.find(can) ?? likes[0] ?? 'huatia';
  }

  private async arrive(id: string) {
    const s = this.env.state;
    const def = defOf(id);
    const spot = (def.seat === 'stool' ? STOOLS : FLOOR).find((q) => !this.visits.some((v) => v.spot === q));
    if (!spot) return;
    const nth = (s.met[id] ?? 0) + 1;
    const g = this.ready.get(id) ?? createGuest(id as GuestId, { visit: nth });
    this.ready.delete(id);
    // Slow walkers condense nearer the kitchen, so nobody spends the evening on the stairs.
    const slow = def.seat === 'floor' || def.height < 1.5;
    const st = STAIRS[slow ? 2 : 1]!;
    const start = { x: st.x + (Math.random() - 0.5) * 0.8, z: st.zTop + st.len + (slow ? 1.1 : 1.6) };
    g.root.position.set(start.x, this.ground(start.x, start.z), start.z);
    g.root.rotation.y = Math.PI;
    this.root.add(g.root);
    const line = def.orderLines[(nth - 1) % def.orderLines.length]!;
    const v: Visit = { g, def, nth, spot, phase: 'coming', order: this.chooseOrder(def, nth, line), line, plate: null, body: { x: start.x, y: 0, z: start.z, r: Math.min(def.radius, 1.3) * 0.7 } };
    WALKERS.push(v.body);
    this.onArrive?.(g.root.position);
    this.visits.push(v);
    this.env.play(def.kind === 'spirit' ? 'spirit-arrive' : 'bell');
    this.env.ui.toast(def.kind === 'spirit' ? (nth > 1 ? `${def.name} is gathering on the steps.` : 'Something is gathering on the steps. It seems polite.') : nth > 1 ? `${def.name} is back.` : 'Boots on the steps. Someone has seen the light.');
    await g.arrive();
    const p = spot.pos;
    const way: { x: number; z: number }[] = this.path(start, spot.kind === 'stool' ? { x: p.x, z: KITCHEN.z + 4 } : p);
    if (spot.kind === 'stool') way.push({ x: p.x, z: p.z + 0.42 });
    for (const w of way) await this.go(v, w);
    if (!this.visits.includes(v)) return;
    if (spot.kind === 'stool') {
      g.root.position.set(p.x, p.y, p.z);
      void g.sit({ height: K.stoolY, face: at(p.x - KITCHEN.x, 0, K.counterZ - 1) });
    } else void g.sit({ face: at(0, 0, 0.6) });
    v.phase = 'waiting';
    this.env.play('bell', { gain: 0.5 });
  }
  private path(a: { x: number; z: number }, b: { x: number; z: number }) {
    return this.nav ? this.nav.path(a, b) : route(a, b);
  }
  private go(v: Visit, w: { x: number; z: number }) {
    return v.g.goTo(new THREE.Vector3(w.x, this.ground(w.x, w.z), w.z));
  }

  nearest(p: THREE.Vector3): Visit | null {
    let best: Visit | null = null;
    let d = 9;
    for (const v of this.visits) {
      if (v.phase !== 'waiting' && v.phase !== 'ordered') continue;
      const k = Math.hypot(v.spot.pos.x - p.x, v.spot.pos.z - p.z) - (v.spot.kind === 'floor' ? v.def.radius : 0);
      if (k < 2.05 && k < d) {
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

  /** Over the cook's shoulder, toward the guest. Walking away hands the camera back. */
  private face(v: Visit) {
    const g = v.spot.pos;
    const c = this.env.cook.root.position;
    if (Math.hypot(c.x - g.x, c.z - g.z) > v.def.radius + 3.6) return;
    const floor = v.spot.kind === 'floor';
    // Guests on the ground face the kitchen, so they are seen from there whichever side the cook is on.
    const away = floor ? new THREE.Vector3(0.5, 0, -1) : new THREE.Vector3(c.x - g.x, 0, c.z - g.z);
    away.normalize();
    const side = new THREE.Vector3(-away.z, 0, away.x);
    if ((KITCHEN.x - g.x) * side.x < 0) side.negate();
    const h = v.def.height;
    const pos = g.clone().addScaledVector(away, v.def.radius + Math.max(1.7, h * 1.2) + 0.5).addScaledVector(side, 0.95);
    const seat = floor ? 0 : K.deck;
    pos.y = Math.max(g.y + seat + h * 0.74 + 0.25, this.ground(pos.x, pos.z) + 1.35);
    this.env.rig.to({ pos, look: g.clone().add(new THREE.Vector3(0, seat + Math.max(0.9, h * 0.5), 0)).addScaledVector(side, 0.12), fov: 42 }, 1.2);
  }

  greet(v: Visit) {
    const ui = this.env.ui;
    this.face(v);
    const close = () => {
      ui.close();
      this.env.rig.to(null, 1.4);
    };
    const want = dish(v.order)?.name ?? 'something warm';
    if (v.phase === 'ordered') {
      ui.talk(v.def.name, `${v.line} (${want} would be just right. Anything warm will do.)`, [{ label: 'Coming up', act: close }]);
      return;
    }
    const lines = this.beat(v)?.lines ?? [v.def.intro];
    const order = () => {
      v.phase = 'ordered';
      ui.talk(v.def.name, `${v.line} (That sounds like ${want}.)`, [{ label: 'I’ll see to it', act: close }]);
    };
    ui.say(v.def.name, lines, [{ label: 'What can I get you?', act: order }]);
  }

  async serve(v: Visit) {
    const env = this.env;
    const s = env.state;
    const c = s.carrying;
    if (!c) return;
    s.carrying = null;
    const liked = v.def.appetite.dishes.includes(c.dish) || c.tags.some((t) => v.def.appetite.flavors.includes(t));
    const exact = c.dish === v.order;
    this.face(v);
    v.phase = 'eating';
    if (v.spot.kind === 'stool') {
      const plate = dishModel(recipeFrom(c.dish, c.parts)).root;
      plate.position.set(v.spot.pos.x + 0.26, KITCHEN.y + K.deck + K.counterY + 0.005, KITCHEN.z + K.counterZ + 0.2);
      this.root.add(plate);
      v.plate = plate;
    }
    env.play('serve');
    const odd = v.def.oddDishLines[(v.nth - 1) % v.def.oddDishLines.length]!;
    env.ui.toast(exact ? `Exactly the ${c.name} ${v.def.name} was hoping for.` : liked ? `${v.def.name} leans into the steam.` : `${v.def.name}: “${odd}”`, 5);
    await v.g.eat();
    if (!this.visits.includes(v)) return;
    void v.g.react(exact ? 'delighted' : liked ? 'happy' : 'surprised');
    s.met[v.def.id] = v.nth;
    s.lastSeen[v.def.id] = s.day;
    s.servedTonight.push(v.def.id);
    const beat = this.beat(v);
    // Some closing lines talk about a particular crop, so they wait until it was really on the plate.
    const crops = beat?.features?.filter(isTuber) ?? [];
    const after = beat?.after && (!crops.length || crops.some((f) => c.parts.includes(f))) ? beat.after : [v.def.thanksLines[(v.nth - 1) % v.def.thanksLines.length]!];
    const b = v.def.blessing;
    if (b) {
      const full = v.nth >= (v.def.blessingVisit ?? 1);
      s.pending.push(full ? b.id : `${b.id}~`);
    }
    this.onServed?.();
    const go = () => {
      env.ui.close();
      if (env.rig.inShot) env.rig.to(null, 2.6);
      void this.depart(v);
    };
    // Never interrupt hands-on work with a dialog: the thanks wait until the cook looks up.
    this.thanks.push(() => {
      this.face(v);
      env.ui.say(v.def.name, after, [{ label: v.def.kind === 'spirit' ? 'Go gently' : 'Safe road', act: go }]);
    });
  }
  private thanks: (() => void)[] = [];

  private async depart(v: Visit) {
    const env = this.env;
    v.phase = 'leaving';
    const b = v.def.blessing;
    if (b) {
      const p = v.g.root.position.clone();
      env.play('blessing');
      env.par.burst(44, () => ({ pos: p.clone().add(new THREE.Vector3(0, v.def.height * 0.5, 0)), spread: v.def.radius * 0.8, size: 0.035, kind: 2, life: 3.6, alpha: 1, color: Math.random() < 0.6 ? 0xffc66a : 0xbfd4ff, vel: new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.9), drag: 0.6 }));
      const full = v.nth >= (v.def.blessingVisit ?? 1);
      env.ui.toast(full ? `${v.def.name} has left you something: ${BLESSINGS[b.id]!.name.toLowerCase()}. ${b.description}` : `${v.def.name} left a little something. Look around in the morning.`, 7);
    }
    this.clearPlate(v);
    await v.g.stand();
    if (v.spot.kind === 'stool') await this.go(v, { x: v.spot.pos.x, z: v.spot.pos.z + 1.7 });
    if (v.def.kind === 'traveler') for (const w of this.path(v.g.root.position, { x: STAIRS[2]!.x, z: STAIRS[2]!.zTop + 0.6 })) await this.go(v, w);
    await v.g.leave();
    v.g.dispose();
    WALKERS.splice(WALKERS.indexOf(v.body), 1);
    this.root.remove(v.g.root);
    this.visits = this.visits.filter((q) => q !== v);
    if (this.quiet) env.ui.toast('The last guest has gone back into the fog. Rest whenever you like.', 7);
  }

  private clearPlate(v: Visit) {
    if (!v.plate) return;
    this.root.remove(v.plate);
    v.plate.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    v.plate = null;
  }

  clear() {
    for (const v of this.visits) {
      this.root.remove(v.g.root);
      this.clearPlate(v);
      WALKERS.splice(WALKERS.indexOf(v.body), 1);
      v.g.dispose();
    }
    for (const g of this.ready.values()) g.dispose();
    this.ready.clear();
    this.visits = [];
    this.thanks = [];
    this.queue = [];
    this.opened = false;
  }

  /** What each guest wants right now, for the small order cards. */
  get orders(): { who: string; dish: string }[] {
    return this.visits.filter((v) => v.phase === 'ordered').map((v) => ({ who: v.def.name, dish: dish(v.order)?.name ?? nameOf(v.order) }));
  }

  update(dt: number, ctx: WorldCtx) {
    if (this.opened && this.queue.length) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = 16;
        void this.arrive(this.queue.shift()!);
      }
    }
    if (this.thanks.length && !this.env.ui.modal && !this.busy()) this.thanks.shift()!();
    for (const v of this.visits) {
      v.g.update(dt, ctx);
      v.body.x = v.g.root.position.x;
      v.body.y = v.g.root.position.y;
      v.body.z = v.g.root.position.z;
      if (v.plate && v.phase === 'eating' && Math.random() < dt * 5) this.env.par.emit({ pos: v.plate.position.clone().add(new THREE.Vector3(0, 0.1, 0)), spread: 0.06, size: 0.09, grow: 0.16, life: 1.8, alpha: 0.24, color: new THREE.Color(1 + this.env.night * 5.5, 1 + this.env.night * 3.2, 1 + this.env.night * 0.5), vel: new THREE.Vector3(0, 0.25, 0) });
    }
  }
}
