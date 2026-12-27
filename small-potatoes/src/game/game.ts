import * as THREE from 'three';
import { createSoundscape, GUESTS } from '../cast';
import { BLESSINGS, isTuber, nameOf, tuber } from '../content';
import { Input } from '../core/input';
import { clamp, damp, smooth } from '../core/math';
import { Post } from '../core/post';
import { renderIcons } from '../ui/icons';
import { levelNames, UI } from '../ui/ui';
import { setSlot, Slot } from '../world/atmosphere';
import { bedSurface, Terrain } from '../world/terrain';
import { Crops, LarderView } from '../world/crops';
import { Daylight } from '../world/daylight';
import { Kitchen } from '../world/kitchen';
import { Lanterns } from '../world/lanterns';
import { groundAt, K, KITCHEN, kitchenPoint, LEVELS, PLOTS, sAt, SPRING, SPRING_Y, zAt, type PlotPos } from '../world/layout';
import { windUniform } from '../world/materials';
import { Particles } from '../world/particles';
import { Scenery, Spring } from '../world/scenery';
import { Sky } from '../world/sky';
import { Cook } from './cook';
import { Cooking } from './cooking';
import { Dig, Plant } from './dig';
import { dishModel, matchRecipe, recipeFrom, showStages } from './dishes';
import type { Activity, Env } from './env';
import { Herd } from './herd';
import { Player } from './player';
import { QualityControl } from './quality';
import { Rig, type Shot } from './rig';
import { castNight, Service } from './service';
import { add, fresh, load, loadSettings, owned, save, saveSettings, take, total, type GameState } from './state';

interface Spot {
  pos: THREE.Vector3;
  label: string;
  sub?: string;
  act: (() => void) | null;
  /** Lower wins among things in reach. */
  rank: number;
}
interface Sweep {
  to: number;
  rate: number;
  done?: () => void;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const BENCH = V(-4.4, LEVELS[7]!.h + 0.6, zAt(-26.2, -4.4));
const BATH = V(SPRING.x + 0.4, SPRING_Y, SPRING.z + SPRING.rz + 0.35);
const DAY_HOLD = 16.6;
const NIGHT_HOLD = 23.4;

export class Game implements Env {
  readonly scene = new THREE.Scene();
  readonly rig = new Rig();
  readonly post: Post;
  readonly input: Input;
  readonly ui: UI;
  readonly light: Daylight;
  readonly sky = new Sky();
  readonly terrain = new Terrain();
  readonly kitchen = new Kitchen();
  readonly lanterns = new Lanterns(this.kitchen);
  readonly scenery = new Scenery();
  readonly spring = new Spring();
  readonly crops = new Crops();
  readonly par = new Particles();
  readonly larder: LarderView;
  readonly cook = new Cook();
  readonly player = new Player(this.cook);
  readonly accent = new THREE.PointLight(0xffd9a4, 0, 3.2, 1.6);
  readonly sound = createSoundscape();
  readonly herd: Herd;
  readonly service: Service;
  readonly quality: QualityControl;
  settings = loadSettings();
  state: GameState;
  time = 0;
  night = 0;
  mode: 'title' | 'play' = 'title';
  private activity: Activity | null = null;
  private seat: { shot: Shot; pos: THREE.Vector3; heading: number; line: string } | null = null;
  private sweep: Sweep | null = null;
  private wide = 0;
  private fadeTo = 0;
  private fadeRate = 1.4;
  private after: { t: number; act: () => void }[] = [];
  private petting = 0;
  private saveIn = 8;
  private lampSound = 0;
  private held: THREE.Object3D | null = null;
  private heldKey = '';
  private steamK = 0;
  private rainK = 0;
  private spot: Spot | null = null;
  private titleHour = 19.75;
  private hadSave: boolean;
  private frames = { n: 0, t: 0 };
  readonly debug = new URLSearchParams(location.search).has('debug');

  constructor(readonly gl: THREE.WebGLRenderer, canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    gl.shadowMap.enabled = true;
    this.ui = new UI(uiRoot);
    this.ui.icons = renderIcons(gl);
    this.post = new Post(gl);
    this.light = new Daylight(this.scene);
    this.input = new Input(canvas);
    const saved = load();
    this.hadSave = !!saved;
    this.state = saved ?? fresh();
    this.larder = new LarderView(this.kitchen.larder);
    this.herd = new Herd(this);
    this.service = new Service(this, (o) => gl.compile(o, this.rig.camera, this.scene));
    this.service.ground = groundAt;
    this.service.busy = () => !!this.activity;
    this.service.onServed = () => this.saveNow();
    this.herd.onCrops = () => this.refreshCrops();
    this.service.onArrive = (at) => this.herd.announce(at);
    this.service.nav = this.herd.nav;
    this.herd.onDelivered = () => this.larder.sync(this.state.larder);
    this.kitchen.cutaway(this.lanterns.gourdMat, false, 0.35);
    this.kitchen.cutaway(this.lanterns.woodMat);
    this.scene.add(this.sky.root, this.terrain.root, this.kitchen.root, this.lanterns.root, this.scenery.root, this.spring.root, this.crops.root, this.par.mesh, this.cook.root, this.accent, this.herd.root, this.service.root);
    this.quality = new QualityControl(gl, this.post, this.light, this.sky, this.scenery);
    this.quality.set(this.settings.quality);
    this.sound.setVolume(this.settings.volume);
    this.lanterns.onLight = (p) => {
      if (this.time - this.lampSound < 0.35) return;
      this.lampSound = this.time;
      const d = p.distanceTo(this.rig.camera.position);
      const q = p.clone().project(this.rig.camera);
      this.play('lantern', { gain: clamp(1.1 - d / 40, 0.12, 0.8), pan: clamp(q.z < 1 ? q.x * 0.7 : 0, -0.8, 0.8) });
    };
    this.ui.openJournal = () => this.openJournal();
    this.ui.openSettings = () => this.openSettings();
    const wake = () => void this.sound.start();
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
    addEventListener('resize', () => this.quality.resize());
    addEventListener('pagehide', () => this.mode === 'play' && this.saveNow());
    this.applyState();
    this.openTitle();
  }

  // ---- Env

  play(event: string, opts?: { gain?: number; pan?: number }) {
    this.sound.play(event, opts);
  }
  refreshCrops(hidden?: string) {
    this.crops.sync((p) => this.state.plots[p.id] ?? { crop: null, growth: 0 }, hidden);
  }

  // ---- lifecycle

  private applyState() {
    const s = this.state;
    this.refreshCrops();
    this.larder.sync(s.larder);
    this.lanterns.rich = s.rich;
    this.scenery.setBloom(this.gift('bloom'));
    this.player.place(s.pos[0], s.pos[1], Math.PI);
    this.rig.yaw = 0.25;
    this.rig.snap(this.player.pos);
    this.service.clear();
    this.herd.settle();
    this.herd.sync();
    if (!s.cast.length) s.cast = castNight(s);
    this.service.prepare();
    if (s.phase !== 'day') {
      this.kitchen.heat = 1;
      if (s.phase === 'night') this.service.plan();
      if (s.phase === 'dusk') this.fallDusk(false);
    } else this.kitchen.heat = 0;
  }

  private openTitle() {
    this.mode = 'title';
    this.ui.showHud(false);
    this.cook.root.visible = false;
    this.ui.title(this.hadSave, {
      start: () => this.begin(),
      fresh: () => {
        this.state = fresh();
        this.applyState();
        this.begin();
      },
      settings: () => this.openSettings(() => this.openTitle()),
    });
  }

  begin() {
    this.ui.close();
    this.play('ui');
    this.fade(() => {
      this.mode = 'play';
      this.cook.root.visible = true;
      this.ui.showHud(true);
      this.rig.to(null, 0);
      this.rig.snap(this.player.pos);
      this.kitchen.heat = this.state.phase === 'day' ? 0 : 1;
      if (!this.state.hints.length) {
        this.hint('walk', 'Walk with W A S D or the arrow keys. Drag to look around.');
        this.later(9, () => !this.activity && !this.state.found.some(isTuber) && this.hint('dig', 'Something is ready under those leaves. Walk up to a plant and press E.'));
      }
    });
  }

  private hint(id: string, text: string) {
    if (this.state.hints.includes(id)) return;
    this.state.hints.push(id);
    this.ui.toast(text, 7);
  }
  private later(t: number, act: () => void) {
    this.after.push({ t, act });
  }
  private fade(mid: () => void, rate = 1.6) {
    this.fadeTo = 1;
    this.fadeRate = rate;
    this.later(1 / rate + 0.15, () => {
      mid();
      this.fadeTo = 0;
    });
  }
  saveNow() {
    if (this.mode !== 'play') return;
    this.state.pos = [this.player.pos.x, this.player.pos.z];
    save(this.state);
  }

  // ---- panels

  openJournal() {
    if (this.activity || this.mode !== 'play') return;
    this.play('ui');
    this.ui.journal(this.state, GUESTS.map((g) => ({ id: g.id, name: g.name, kind: g.kind, intro: g.intro, story: g.story.map((b) => `“${b.lines[b.lines.length - 1]}”`) })), () => this.ui.close());
  }
  openSettings(back?: () => void) {
    if (this.activity) return;
    const done = () => {
      saveSettings(this.settings);
      this.ui.close();
      back?.();
    };
    this.play('ui');
    this.ui.settings(this.settings, {
      volume: (n) => {
        this.settings.volume = n;
        this.sound.setVolume(n);
      },
      quality: (q) => {
        this.settings.quality = q;
        this.quality.set(q);
      },
      done,
      reset: () => {
        this.state = fresh();
        this.hadSave = false;
        this.sweep = null;
        this.applyState();
        save(this.state);
        done();
        if (this.mode === 'play') this.begin();
      },
    });
    this.closeWith = done;
  }
  private closeWith: (() => void) | null = null;

  // ---- time

  private moveTo(hour: number, seconds: number, done?: () => void) {
    this.sweep = { to: hour, rate: Math.max(0.02, (hour - this.state.hour) / seconds), done };
  }

  /** Lighting the oven is what lets the evening begin. */
  fallDusk(show = true) {
    const s = this.state;
    s.phase = 'dusk';
    this.kitchen.heat = Math.max(this.kitchen.heat, 0.12);
    const night = () => {
      s.phase = 'night';
      this.service.plan();
      this.wide = 0;
      this.saveNow();
    };
    const roll = () => this.moveTo(20.35, clamp((20.35 - s.hour) * 17, 4, 40), night);
    if (s.hour < 17.6) this.moveTo(17.6, show ? 8 : 3, roll);
    else roll();
    if (show) {
      this.play('sizzle', { gain: 0.8 });
      this.ui.toast('The oven catches. Down the slope, the day takes the hint.', 6);
      // Stay with the fire a moment, then dip to the valley. Flying there would go through the roof.
      const o = kitchenPoint(K.oven.x, K.oven.z);
      const y = this.player.pos.y;
      this.rig.to({ pos: V(o.x + 0.5, y + 1.3, o.z + 2.75), look: V(o.x + 0.32, y + 0.8, o.z + 0.3), fov: 42 }, 1.4);
      const still = () => this.rig.inShot && !this.activity && !this.ui.modal && !this.seat;
      this.later(3, () => {
        if (!still()) return;
        this.fade(() => {
          if (!still()) return;
          this.wide = 0.001;
          this.rig.to(this.duskShot(0), 0);
        });
      });
    }
  }
  private duskShot(t: number): Shot {
    // Out over the clouds while the sun goes, then down toward the steps and the kitchen as the lamps catch.
    const e = smooth(8, 40, t);
    return { pos: V(-13 + e * 4.4, 10 + e * 0.9, -8 + e * 9.5), look: V(7 - e * 4.6, 3.6 - e * 2.6, 16 + e * 6), fov: 50 };
  }

  private rest() {
    const s = this.state;
    this.play('ui');
    const close = () => this.ui.close();
    const until = (h: number, line: string) => () => {
      close();
      this.fade(() => {
        this.state.hour = Math.max(s.hour, h - 0.9);
        this.moveTo(h, 9);
        this.ui.toast(line, 6);
        this.saveNow();
      });
    };
    if (s.phase === 'day') {
      const o: { label: string; act: () => void; alt?: boolean }[] = [];
      if (s.hour < 11.4) o.push({ label: 'Doze until midday', act: until(12, 'You slept through nothing important.') });
      if (s.hour < 16.4) o.push({ label: 'Doze until the light turns gold', act: until(16.9, 'The light has gone long and yellow. The oven is ready when you are.') });
      o.push({ label: 'Sleep through to tomorrow', act: () => { close(); this.sleep(); }, alt: o.length > 0 });
      o.push({ label: 'Not yet', act: close, alt: true });
      this.ui.talk('The daybed', 'Four blankets, one llama hair on each. The mountain will wait.', o.slice(-3));
    } else {
      const busy = this.service.visits.length > 0;
      this.ui.talk('The daybed', busy ? 'There is still someone at the counter. They would understand. They might even wash up.' : 'The kettle is off the heat, the fog is all the way up, and the blankets are exactly the right weight.', [
        { label: 'Sleep until morning', act: () => { close(); this.sleep(); } },
        { label: 'Stay up a while', act: close, alt: true },
      ]);
    }
  }

  sleep() {
    this.fade(() => this.dawn(), 0.9);
  }

  private dawn() {
    const s = this.state;
    this.herd.settle();
    this.service.clear();
    for (const [id, n] of Object.entries(s.basket)) add(s.larder, id, n);
    s.basket = {};
    s.carrying = null;
    s.active = [...s.pending];
    s.pending = [];
    const has = (b: string) => s.active.some((a) => a.replace('~', '') === b);
    const full = (b: string) => s.active.includes(b);
    const wet = has('rain') || full('bloom');
    for (const p of PLOTS) {
      const q = s.plots[p.id]!;
      if (!q.crop || q.growth >= 1) continue;
      const t = tuber(q.crop);
      const happy = !t || (p.bed.level >= t.home[0] && p.bed.level <= t.home[1]);
      q.growth = Math.min(1, q.growth + 0.34 + (happy ? 0.2 : 0) + (wet ? (full('rain') || full('bloom') ? 0.45 : 0.2) : 0) + (t ? 0 : 0.5));
      if (q.growth > 0.985) q.growth = 1;
    }
    const lines: string[] = [];
    for (const b of s.active) {
      const id = b.replace('~', '');
      if (!s.blessingsSeen.includes(id)) s.blessingsSeen.push(id);
      const t = BLESSINGS[id];
      if (t) lines.push(b === id ? t.dawn : t.small);
    }
    if (has('glow')) s.rich = Math.min(1, s.rich + (full('glow') ? 0.6 : 0.2));
    if (has('giant')) {
      const p = PLOTS.find((q) => q.id === 'l0b-1-0')!;
      s.plots[p.id] = { crop: 'amarilla', growth: 1, giant: full('giant') ? 1 : 0.5 };
    }
    if (has('rare-seed')) {
      const rare = ['queqorani', 'qachun-waqachi', 'mashua', 'oca'].sort((a, b) => Number(s.found.includes(a)) - Number(s.found.includes(b)));
      add(s.larder, rare[0]!, full('rare-seed') ? 2 : 1);
      if (full('rare-seed')) add(s.larder, rare[1]!, 2);
    }
    if (has('helpful-llama')) {
      const ripe = PLOTS.filter((p) => s.plots[p.id]!.growth >= 1 && isTuber(s.plots[p.id]!.crop ?? '') && !s.plots[p.id]!.giant && s.found.includes(s.plots[p.id]!.crop!)).slice(0, full('helpful-llama') ? 5 : 1);
      for (const p of ripe) {
        add(s.larder, s.plots[p.id]!.crop!, 2);
        s.plots[p.id] = { crop: null, growth: 0 };
      }
      if (!ripe.length) add(s.larder, s.found.find(isTuber) ?? 'amarilla', full('helpful-llama') ? 4 : 1);
    }
    s.day++;
    s.hour = 5.35;
    s.phase = 'day';
    s.servedTonight = [];
    s.cast = castNight(s);
    this.service.prepare();
    this.kitchen.heat = 0;
    this.herd.morning(full('helpful-llama'));
    const b = kitchenPoint(K.bed.x - 1.35, K.bed.z + 0.5);
    this.seat = null;
    this.player.place(b.x, b.z, 0.2);
    this.cook.pose = 'free';
    this.rig.yaw = -2.6;
    this.rig.pitch = 0.2;
    this.rig.snap(this.player.pos);
    this.rig.to({ pos: V(1.2, 12.6, zAt(-6.4, 1.2)), look: V(4.5, 5.2, zAt(18, 4)), fov: 48 }, 0);
    this.wide = 0;
    this.refreshCrops();
    this.larder.sync(s.larder);
    this.lanterns.rich = s.rich;
    this.scenery.setBloom(this.gift('bloom'));
    this.moveTo(7.1, 17);
    this.later(6.5, () => this.rig.inShot && this.rig.to(null, 4));
    if (!lines.length) lines.push(['The fog has gone back down. Everything is where you left it, only taller.', 'A quiet night. The potatoes used it well.', 'Morning. The alpacas have been up for hours and would like you to know.'][s.day % 3]!);
    this.ui.dawn(`Day ${s.day}`, lines, 6 + lines.length * 2.4);
    if (s.active.length) this.play('blessing');
    this.saveNow();
  }

  /** Strength of a blessing today: 0, a token 0.4, or full. */
  private gift(id: string): number {
    return this.state.active.includes(id) ? 1 : this.state.active.includes(`${id}~`) ? 0.4 : 0;
  }

  private tick(dt: number) {
    const s = this.state;
    if (this.sweep) {
      s.hour = Math.min(this.sweep.to, s.hour + this.sweep.rate * dt);
      if (s.hour >= this.sweep.to) {
        const d = this.sweep.done;
        this.sweep = null;
        d?.();
      }
      return;
    }
    if (this.activity || this.ui.modal) return;
    const pace = this.seat ? 9 : 1;
    if (s.phase === 'day') s.hour = Math.max(s.hour, Math.min(DAY_HOLD, s.hour + (dt / 80) * pace));
    else if (s.phase === 'night') s.hour = Math.max(s.hour, Math.min(NIGHT_HOLD, s.hour + (dt / 110) * pace));
  }

  // ---- things to touch

  private spots(): Spot[] {
    const s = this.state;
    const p = this.player.pos;
    const out: Spot[] = [];
    const near = (v: THREE.Vector3, r: number) => Math.hypot(v.x - p.x, v.z - p.z) < r && Math.abs(v.y - p.y) < 2;
    const carrying = s.carrying;
    const kp = (x: number, y: number, z: number) => V(KITCHEN.x + x, KITCHEN.y + K.deck + y, KITCHEN.z + z);

    const v = this.service.nearest(p);
    if (v) {
      const at = v.g.speechPoint(V(0, 0, 0)).add(V(0, 0.3, 0));
      if (carrying && v.phase === 'ordered') out.push({ pos: at, label: `Serve ${v.def.name}`, sub: carrying.name, act: () => void this.service.serve(v), rank: -3 });
      else if (carrying) out.push({ pos: at, label: `Ask what ${v.def.name} would like`, act: () => this.service.greet(v), rank: -3 });
      else out.push({ pos: at, label: `Talk with ${v.def.name}`, act: () => this.service.greet(v), rank: v.phase === 'waiting' ? -2 : 0.6 });
    }
    const counter = kp(0.2, 1.25, K.counterZ - 0.2);
    if (p.z < KITCHEN.z + K.counterZ && Math.abs(p.z - KITCHEN.z - K.counterZ) < 1.5 && Math.abs(p.x - KITCHEN.x) < K.counterHalf + 0.4 && Math.abs(p.y - KITCHEN.y) < 1) {
      const c = counter.clone().setX(clamp(p.x, counter.x - 1.6, counter.x + 1.6));
      if (carrying) out.push({ pos: c, label: `Taste the ${carrying.name} yourself`, act: () => this.taste(), rank: 0.8 });
      else out.push({ pos: c, label: 'Cook something', act: () => this.openCook(), rank: 0 });
    }
    const oven = kp(K.oven.x, 1.7, K.oven.z);
    if (near(oven, 2.1)) {
      if (s.phase === 'day') out.push({ pos: oven, label: 'Light the oven', sub: 'and let evening come', act: () => this.lightOven(), rank: -0.5 });
      else out.push({ pos: oven, label: 'Warm your hands', act: () => this.warm(), rank: 1.2 });
    }
    const bed = kp(K.bed.x, 0.9, K.bed.z);
    if (near(bed, 1.9)) out.push({ pos: bed, label: 'Rest', sub: s.phase === 'day' ? 'until later' : 'until morning', act: () => this.rest(), rank: 0 });
    if (near(BENCH, 1.7)) out.push({ pos: BENCH.clone().add(V(0, 0.7, 0)), label: 'Sit with the view', act: () => this.sit('bench'), rank: 0 });
    if (near(BATH, 1.5)) out.push({ pos: BATH.clone().add(V(0, 0.8, 0)), label: 'Put your feet in', act: () => this.sit('spring'), rank: 0.4 });

    const beast = this.herd.nearest(p);
    if (beast) {
      const at = beast.a.root.position.clone().add(V(0, beast.kind === 'llama' ? 1.9 : beast.kind === 'alpaca' ? 1.45 : 0.95, 0));
      const n = total(s.basket);
      if (beast.kind === 'llama' && n && this.herd.llamaFree) out.push({ pos: at, label: 'Load the llama', sub: `${n} to carry`, act: () => { this.pose('pet', 0.9); this.herd.load(); }, rank: -1 });
      else if (beast.a.behavior === 'haul') out.push({ pos: at, label: 'She is working', sub: 'and would like you to notice', act: null, rank: 1 });
      else out.push({ pos: at, label: `Pet the ${beast.kind}`, act: () => this.pet(beast.a), rank: 0.3 });
    }

    const found = this.herd.find(p);
    if (found) out.push({ pos: V(found.x, groundAt(found.x, found.z) + 0.5, found.z), label: s.found.includes(found.id) ? `Pick up the ${nameOf(found.id)}` : 'Pick up… whatever this is', act: () => this.pickUp(found), rank: -0.6 });
    let plot: PlotPos | null = null;
    let d = 1.25;
    const fx = p.x + Math.sin(this.player.heading) * 0.45;
    const fz = p.z + Math.cos(this.player.heading) * 0.45;
    for (const q of PLOTS) {
      if (Math.abs(q.y - p.y) > 0.8) continue;
      const k = Math.hypot(q.x - fx, q.z - fz);
      if (k < d) {
        d = k;
        plot = q;
      }
    }
    if (plot) out.push(this.plotSpot(plot));
    return out;
  }

  private plotSpot(plot: PlotPos): Spot {
    const s = this.state;
    const st = s.plots[plot.id]!;
    const at = V(plot.x, plot.y + (st.crop && st.growth >= 0.6 ? 0.95 : 0.55), plot.z);
    if (!st.crop) return { pos: at, label: 'Plant here', act: () => this.openSeeds(plot), rank: 0.5 };
    const known = s.found.includes(st.crop);
    const name = known ? nameOf(st.crop) : 'something new';
    if (st.growth < 1) {
      const left = Math.ceil((1 - st.growth) / 0.5);
      return { pos: at, label: `Young ${known ? name : 'leaves'}`, sub: left > 1 ? 'a couple of nights yet' : 'ready tomorrow, or thereabouts', act: null, rank: 2 };
    }
    if (!isTuber(st.crop)) return { pos: at, label: `Pick ${name}`, act: () => this.pickHerb(plot), rank: 0.5 };
    return { pos: at, label: st.giant ? 'Dig up… all of that' : `Dig up ${name}`, sub: st.sweet ? 'there is something extra under here' : undefined, act: () => this.dig(plot), rank: 0.4 };
  }

  private pose(p: 'pet' | 'cheer' | 'work', t: number) {
    this.cook.pose = p;
    this.petting = t;
  }
  private pet(a: { pet(): void; root: THREE.Object3D }) {
    a.pet();
    const q = a.root.position;
    this.player.heading = Math.atan2(q.x - this.player.pos.x, q.z - this.player.pos.z);
    this.pose('pet', 1.8);
    this.par.burst(5, () => ({ pos: q.clone().add(V(0, 0.9, 0)), spread: 0.25, size: 0.05, kind: 2, life: 1.8, alpha: 0.9, color: 0xffb27a, vel: V(0, 0.4, 0) }));
  }
  private warm() {
    this.pose('work', 2.4);
    this.play('ui');
    this.ui.toast('Clay holds the heat long after the fire has stopped trying.');
  }
  private taste() {
    const c = this.state.carrying!;
    this.state.carrying = null;
    this.pose('cheer', 1.6);
    this.play('serve');
    this.ui.toast(`You eat the ${c.name} standing up, as all cooks do. It is very good.`);
  }
  private pickUp(f: GameState['finds'][number]) {
    const s = this.state;
    s.finds = s.finds.filter((q) => q !== f);
    add(s.basket, f.id, 1);
    this.herd.sync();
    this.pose('pet', 0.8);
    this.play('pluck');
    if (!s.found.includes(f.id)) {
      s.found.push(f.id);
      this.play('discover');
      this.ui.toast(`${nameOf(f.id)}. New in the journal, with thanks to the capybara.`, 6);
    }
    this.saveNow();
  }
  private pickHerb(plot: PlotPos) {
    const s = this.state;
    const st = s.plots[plot.id]!;
    const id = st.crop!;
    add(s.basket, id, st.sweet ? 3 : 2);
    st.sweet = false;
    st.growth = 0.3;
    if (!s.found.includes(id)) {
      s.found.push(id);
      this.play('discover');
      this.ui.toast(`${nameOf(id)}. New in the journal.`);
    }
    this.play('pluck');
    this.pose('pet', 0.8);
    const y = plot.y + bedSurface(plot.bed, plot.x, sAt(plot.x, plot.z));
    this.par.burst(12, () => ({ pos: V(plot.x, y + 0.4, plot.z), spread: 0.2, size: 0.05, kind: 1, alpha: 1, life: 1.2, gravity: 1.4, color: 0x6f9a4c, vel: V((Math.random() - 0.5) * 1.1, 1.0, (Math.random() - 0.5) * 1.1) }));
    this.refreshCrops();
    this.saveNow();
  }

  private start(a: Activity) {
    this.ui.close();
    this.ui.prompt(null);
    this.ui.showHud(false);
    this.activity = a;
  }
  private finish() {
    this.activity?.dispose();
    this.activity = null;
    this.herd.part(null);
    this.ui.showHud(true);
    this.cook.pose = 'free';
    this.player.sync(0, true);
    this.rig.to(null, 0.9);
    this.refreshCrops();
    this.larder.sync(this.state.larder);
    this.saveNow();
  }

  dig(plot: PlotPos) {
    this.herd.part(plot);
    this.start(
      new Dig(this, plot, (got) => {
        if (!got) return;
        const n = total(this.state.basket);
        this.later(1.2, () => this.hint('replant', 'The bed is free again. Planting costs one potato and is over in three pats.'));
        if (n >= 4) this.later(5, () => this.hint('oven', 'When you fancy an evening, light the clay oven up in the kitchen. Until then it stays day.'));
      }),
    );
  }
  private openSeeds(plot: PlotPos) {
    this.play('ui');
    if (![...Object.keys(this.state.larder), ...Object.keys(this.state.basket)].some(isTuber)) {
      this.ui.toast('No seed potatoes in the bundle or the larder just now. Dig one up first.');
      return;
    }
    this.ui.seeds(
      this.state, plot.bed.level,
      (id) => {
        take(this.state, id);
        this.larder.sync(this.state.larder);
        const t = tuber(id)!;
        this.herd.part(plot);
        this.start(
          new Plant(this, plot, id, () => {
            this.state.plots[plot.id] = { crop: id, growth: 0 };
            const lv = plot.bed.level;
            this.ui.toast(lv >= t.home[0] && lv <= t.home[1] ? `${t.name} likes ${levelNames[lv]}. You can tell.` : `${t.name} would rather be ${lv < t.home[0] ? 'higher up' : 'lower down'}, but it will make the best of it.`);
          }),
        );
      },
      () => this.ui.close(),
    );
  }

  private openCook() {
    this.play('ui');
    const w = this.service.openOrder;
    const wants = w ? { who: w.def.name, dishes: [w.order], text: w.line } : null;
    const draw = (parts: string[]) =>
      this.ui.cookSheet(this.state, parts, matchRecipe, wants, {
        change: (p) => {
          this.play('ui', { gain: 0.6 });
          draw(p);
        },
        go: () => this.cookWith(parts),
        cancel: () => this.ui.close(),
      });
    draw([]);
  }
  cookWith(parts: string[]) {
    const r = matchRecipe(parts);
    if (!r || parts.some((p) => !owned(this.state, p))) return;
    for (const p of parts) take(this.state, p);
    this.larder.sync(this.state.larder);
    const warm = this.kitchen.heat;
    this.kitchen.heat = Math.max(warm, 0.55);
    this.start(
      new Cooking(this, r, () => {
        const s = this.state;
        s.carrying = { dish: r.id, name: r.name, tags: r.tags, parts: r.parts };
        if (r.dish && !s.dishes.includes(r.id)) {
          s.dishes.push(r.id);
          this.play('discover');
          this.ui.toast(`${r.name}. New in the journal.`);
        }
        if (s.phase === 'day') this.kitchen.heat = 0;
        this.hint('serve', this.service.openOrder ? 'Carry it along the counter to whoever is hungry.' : 'Nobody is at the counter yet, so this one is yours. Guests come in the evening.');
      }),
    );
  }

  private lightOven() {
    const o = kitchenPoint(K.oven.x, K.oven.z);
    this.player.heading = Math.atan2(o.x - this.player.pos.x, o.z - this.player.pos.z);
    this.pose('work', 2);
    this.fallDusk();
  }

  private sit(where: 'bench' | 'spring') {
    const bench = where === 'bench';
    this.play(bench ? 'ui' : 'pour', { gain: 0.5 });
    this.seat = bench
      ? { pos: V(BENCH.x, BENCH.y - 0.48, BENCH.z + 0.1), heading: 0, line: 'The whole ridge, and then the clouds.', shot: { pos: V(BENCH.x + 1.7, BENCH.y + 1.25, BENCH.z - 3.4), look: V(BENCH.x + 1.3, BENCH.y - 1.4, BENCH.z + 12), fov: 50 } }
      : { pos: V(BATH.x, SPRING_Y - 0.28, BATH.z - 0.1), heading: Math.PI, line: 'Hot. Then warm. Then you stop noticing where you end.', shot: { pos: V(BATH.x + 2.7, SPRING_Y + 1.35, BATH.z + 2.5), look: V(BATH.x - 0.5, SPRING_Y + 0.35, BATH.z - 1.6), fov: 46 } };
    this.ui.toast(`${this.seat.line} Time drifts faster while you sit.`, 6);
    this.rig.to(this.seat.shot, 2.2);
  }

  // ---- frame

  update(dt: number) {
    this.time += dt;
    const s = this.state;
    const inp = this.input;
    inp.begin();
    for (const a of [...this.after]) {
      a.t -= dt;
      if (a.t <= 0) {
        this.after.splice(this.after.indexOf(a), 1);
        a.act();
      }
    }
    this.post.fade += Math.sign(this.fadeTo - this.post.fade) * Math.min(Math.abs(this.fadeTo - this.post.fade), dt * this.fadeRate);

    const playing = this.mode === 'play';
    if (playing) this.tick(dt);
    const hour = playing ? s.hour : this.titleHour;

    this.keys();
    const free = playing && !this.activity && !this.ui.modal && this.fadeTo === 0 && !this.seat;
    if (this.petting > 0) {
      this.petting -= dt;
      if (this.petting <= 0) this.cook.pose = 'free';
    }
    if (!this.activity) {
      const ax = inp.axis();
      const moving = !!(ax.x || ax.y);
      if (moving && free && this.rig.inShot) {
        this.rig.to(null, 1.6);
        this.wide = 0;
      }
      if (this.seat) {
        if ((moving || inp.use('KeyE', 'Escape')) && !this.ui.modal) {
          this.seat = null;
          this.cook.pose = 'free';
          this.player.sync(0, true);
          this.rig.to(null, 1.4);
        } else {
          this.cook.pose = 'sit';
          this.cook.root.position.copy(this.seat.pos);
          this.cook.root.rotation.y = this.seat.heading;
        }
      }
      if (!this.seat) this.player.update(dt, free && this.petting <= 0 ? inp : null, this.rig.yaw, this);
      if (this.cook.pose === 'free' || this.cook.pose === 'carry') this.cook.pose = s.carrying ? 'carry' : 'free';
    }
    if (this.wide) {
      this.wide += dt;
      this.rig.steer(this.duskShot(this.wide));
      if (this.wide > 44) {
        this.wide = 0;
        this.rig.to(null, 3.5);
      }
    }
    if (this.activity?.update(dt)) this.finish();
    this.cook.load = clamp(total(s.basket) / 14);
    this.cook.update(dt, this.activity || this.seat ? 0 : this.player.speed, this.time, this.player.onStairs);
    this.showCarried();

    if (!playing) {
      const a = this.time * 0.035;
      this.rig.steer({ pos: V(-4.4 + Math.sin(a) * 1.6, 9.6 + Math.sin(a * 1.7) * 0.25, zAt(16.4, -4) + 1.4), look: V(1.6 + Math.sin(a) * 0.5, 7.2, zAt(-1, 3)), fov: 44 });
      this.kitchen.heat = 1;
    }
    this.rig.update(dt, this.player.pos, this.player.heading, this.player.speed, free ? inp : null, this.time);

    this.atmosphere(dt, hour);
    const ctx = { time: this.time, hour, night: this.night, playerPos: this.player.pos, groundAt };
    this.herd.update(dt, ctx, playing);
    this.service.update(dt, ctx);
    const pp = playing ? this.player.pos : V(3, 5.4, 6);
    const reach = (x: number, z: number, r: number) => clamp(1 - Math.hypot(pp.x - x, pp.z - z) / r);
    this.sound.update(dt, {
      ...ctx,
      fireNear: this.kitchen.heat * reach(KITCHEN.x + K.oven.x, KITCHEN.z + K.oven.z, 9),
      potNear: (this.kitchen.heat > 0.3 ? 1 : 0) * reach(KITCHEN.x + K.potX, KITCHEN.z + K.counterZ, 6),
      springNear: reach(SPRING.x, SPRING.z, 13),
    });

    if (playing) {
      this.ui.setTime(s.day, s.hour, s.phase);
      this.ui.setBasket(s);
      this.spot = null;
      if (free && !this.wide && !this.rig.inShot && this.petting <= 0) {
        const p = this.player.pos;
        const list = this.spots().sort((a, b) => a.rank + Math.hypot(a.pos.x - p.x, a.pos.z - p.z) * 0.3 - b.rank - Math.hypot(b.pos.x - p.x, b.pos.z - p.z) * 0.3);
        this.spot = list[0] ?? null;
      }
      const k = this.spot;
      if (this.seat && !this.ui.modal) this.ui.prompt({ label: 'Stand up' }, this.cook.root.position.clone().add(V(0, 1.5, 0)), this.rig.camera);
      else this.ui.prompt(k ? { label: k.label, sub: k.sub, passive: !k.act } : null, k?.pos, this.rig.camera);
      if (!this.ui.modal) this.ui.onKeyAct = k?.act ?? null;
      if (k?.act && !this.ui.modal && inp.use('KeyE', 'Enter')) k.act();
      if ((this.saveIn -= dt) < 0) {
        this.saveIn = 10;
        if (!this.activity) this.saveNow();
      }
    }
    inp.end();
  }

  private keys() {
    const inp = this.input;
    const m = this.ui.modal;
    if (m) {
      if (inp.use('KeyE', 'Enter')) this.ui.onKeyAct?.();
      else if (inp.use('Escape', 'KeyJ') && this.mode === 'play' && !this.activity) {
        if (this.closeWith && m.querySelector('.opts')) this.closeWith();
        else if (!m.classList.contains('talk')) this.ui.close();
      } else if (inp.use('Escape') && this.closeWith && m.querySelector('.opts')) this.closeWith();
      return;
    }
    if (this.activity || this.mode !== 'play' || this.fadeTo) return;
    if (inp.use('KeyJ')) this.openJournal();
    else if (!this.seat && inp.use('Escape')) this.openSettings();
  }

  private showCarried() {
    const c = this.state.carrying;
    const key = c ? `${c.dish}|${c.parts.join()}` : '';
    if (key !== this.heldKey) {
      this.heldKey = key;
      this.held?.removeFromParent();
      this.held = null;
      if (c) {
        const m = dishModel(recipeFrom(c.dish, c.parts));
        showStages(m, 99, 9);
        this.held = m.root;
        m.root.position.set(0, 0.86, 0.36);
        this.cook.root.add(m.root);
      }
    }
    if (this.held) this.held.visible = !this.activity;
  }

  private atmosphere(dt: number, hour: number) {
    const s = this.state;
    const L = this.light;
    const t = this.time;
    const playing = this.mode === 'play';
    L.clarity = damp(L.clarity, playing ? this.gift('clear-stars') : 0, 0.6, dt);
    const cam = this.rig.camera;
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    L.apply(hour, t, V(cam.position.x + fwd.x * 17, 5, cam.position.z + fwd.z * 17));
    this.night = L.night;
    this.sky.update(t, L);
    this.lanterns.update(dt, t, hour, L.night);
    if (s.phase !== 'day' && playing) this.kitchen.heat = damp(this.kitchen.heat, 1, 0.5, dt);
    this.kitchen.update(dt, t, L.night, this.rig.roofBlocks(this.player.pos), this.player.pos);
    this.lanterns.setKitchenGlow(L.night, this.kitchen.heat * (0.25 + L.night * 0.75));
    const warm = playing ? this.gift('warm-spring') : 0;
    this.spring.update(dt, warm, L.hor);
    windUniform.value += dt * (0.8 + Math.sin(t * 0.13) * 0.25);
    const rain = playing && s.phase === 'day' ? this.gift('rain') : 0;
    this.rainK = damp(this.rainK, rain, 0.8, dt);
    setSlot(Slot.Weather, this.rainK, 0, 0, 0);
    this.post.exposure = L.exposure * (0.94 + L.night * 0.06);
    this.post.bloom = 0.26 + L.night * 0.29;
    this.post.night = L.night;

    const P = this.par;
    P.light.copy(L.cloudLit).multiplyScalar(0.72).lerp(new THREE.Color(0.5, 0.42, 0.55), L.night * 0.35);
    this.steamK += dt;
    if (this.steamK > 0.06) {
      const n = this.steamK;
      this.steamK = 0;
      const r = Math.random;
      if (r() < n * (6 + warm * 8)) P.emit({ pos: V(SPRING.x + (r() - 0.5) * 5, SPRING_Y + 0.15, SPRING.z + (r() - 0.5) * 3.4), size: 0.9, grow: 0.55, alpha: 0.15 + warm * 0.05, life: 4.5, vel: V(0.12, 0.34, -0.05) });
      if (r() < n * 4 * (0.25 + this.kitchen.heat)) P.emit({ pos: this.kitchen.chimney, spread: 0.06, size: 0.35, grow: 0.42, alpha: 0.15, life: 5, vel: V(0.25, 0.75, -0.08), drag: 0.15 });
      if (this.kitchen.heat > 0.3 && !this.activity && r() < n * 6) P.emit({ pos: this.kitchen.pot, spread: 0.09, size: 0.16, grow: 0.22, alpha: 0.2, life: 1.9, vel: V(0, 0.42, 0) });
      if (this.kitchen.heat > 0.5 && r() < n * 2.2) P.emit({ pos: this.kitchen.ovenMouth, spread: 0.12, size: 0.016, kind: 2, alpha: 1, life: 1.4, color: 0xff8a3a, vel: V((r() - 0.5) * 0.3, 0.7, 0.35), drag: 0.4 });
      if (L.night > 0.5 && r() < n * 5) {
        const q = playing ? this.player.pos : V(0, 5.4, 6);
        const x = q.x + (r() - 0.5) * 22;
        const z = q.z + (r() - 0.5) * 18;
        P.emit({ pos: V(x, groundAt(x, z) + 0.4 + r() * 1.3, z), size: 0.035, kind: 2, alpha: 0.9, life: 4.5, color: 0xd9f08a, vel: V((r() - 0.5) * 0.4, 0.08, (r() - 0.5) * 0.4) });
      }
      if (this.rainK > 0.2 && s.hour < 10) for (let i = 0; i < 5; i++) {
        const x = cam.position.x + fwd.x * 6 + (r() - 0.5) * 14;
        const z = cam.position.z + fwd.z * 6 + (r() - 0.5) * 14;
        P.emit({ pos: V(x, this.player.pos.y + 5 + r() * 2, z), size: 0.02, kind: 1, alpha: 0.55, life: 1.1, color: 0xcfe2ee, gravity: 5, vel: V(0.1, -2.6, 0.1) });
      }
      if (this.gift('bloom') && playing && r() < n * 5) {
        const x = this.player.pos.x + (r() - 0.5) * 16;
        const z = this.player.pos.z + (r() - 0.5) * 14;
        P.emit({ pos: V(x, groundAt(x, z) + 1.6, z), size: 0.05, kind: 1, alpha: 0.95, life: 5, color: r() < 0.5 ? 0xffb8d2 : 0xfff0c8, vel: V(0.35, -0.2, 0.2) });
      }
    }
    P.update(dt, cam.position);
    this.crops.root.visible = true;
  }

  render() {
    return this.post.render(this.scene, this.rig.camera, this.time);
  }

  /** Real frame pacing for auto quality and the debug readout. */
  measured(dt: number, info: { calls: number; triangles: number }) {
    this.quality.frame(dt);
    if (!this.debug) return;
    this.frames.n++;
    this.frames.t += dt;
    if (this.frames.t < 0.5) return;
    this.ui.fps(`${(this.frames.n / this.frames.t).toFixed(1)} fps, ${info.calls} calls, ${(info.triangles / 1e6).toFixed(2)}M tris, tier ${this.quality.tier}`);
    this.frames = { n: 0, t: 0 };
  }
}
