import { Composer } from './composer';
import { clamp, lerp, Rng, smooth, type Clip } from './dsp';
import { EVENTS } from './events';
import type { Job, Renderer } from './jobs';
import { CHUNK, type Bird, type Texture } from './textures';
import { isSoundEvent, SOUND_EVENTS, type PlayOpts, type SoundEvent, type SoundState } from './types';

const CONTROL_STEP = 0.05;
const MAX_VOICES = 24;

/** Plays endless chunks of one texture, each rendered just before it is needed. */
class Stream {
  private next = 0;
  private pending = false;
  private readonly engine: Engine;
  private readonly name: Texture;
  private readonly out: AudioNode;

  constructor(engine: Engine, name: Texture, out: AudioNode) {
    this.engine = engine;
    this.name = name;
    this.out = out;
  }

  tick(audible: boolean): void {
    const { ctx } = this.engine;
    if (!audible || this.pending || this.next - ctx.currentTime > 2) return;
    this.pending = true;
    this.engine.request({ kind: 'texture', name: this.name }, (buffer) => {
      this.pending = false;
      const at = Math.max(this.next, ctx.currentTime + 0.03);
      this.next = at + CHUNK;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.out);
      src.onended = () => src.disconnect();
      src.start(at);
    });
  }
}

/** Skips parameter writes too small to hear, which keeps the audio thread's queues short. */
class Knob {
  private last = NaN;
  private readonly param: AudioParam;
  private readonly tau: number;

  constructor(param: AudioParam, tau: number) {
    this.param = param;
    this.tau = tau;
  }

  to(value: number, now: number): void {
    if (Math.abs(value - this.last) <= Math.abs(this.last) * 0.004) return;
    // Exponential approach never quite reaches 0, so the first write sets it outright.
    if (Number.isNaN(this.last)) this.param.setValueAtTime(value, now);
    else this.param.setTargetAtTime(value, now, this.tau);
    this.last = value;
  }
}

/**
 * The whole mix, on any audio context. Live play and offline rendering share
 * this class, so what gets measured is what gets heard.
 */
export class Engine {
  readonly ctx: BaseAudioContext;
  /** Resolves once the ambience can sound. Effects fill in just after. */
  readonly ready: Promise<void>;

  private readonly rng: Rng;
  private readonly render: Renderer;
  private readonly composer: Composer;

  private readonly world: BiquadFilterNode;
  private readonly near: GainNode;
  private readonly music: BiquadFilterNode;
  private readonly musicDuck: GainNode;
  private readonly effects: GainNode;
  private readonly air: GainNode;

  private readonly knobs: Record<string, Knob> = {};
  private readonly streams: { name: Texture; stream: Stream }[] = [];
  private readonly pool = new Map<SoundEvent, AudioBuffer[]>();
  private readonly inFlight = new Map<SoundEvent, number>();
  private readonly lastTake = new Map<SoundEvent, AudioBuffer>();
  private readonly voices: { src: AudioBufferSourceNode; gain: GainNode }[] = [];

  private clock = 0;
  private gust = 0.3;
  private gustGoal = 0.4;
  private gustLeft = 2;
  private flutter = 0;
  private sway = 0;
  private birdLeft = 2.5;
  private musicLeft = 3.5;
  private phraseNight = 0;
  private phraseGain: GainNode | null = null;
  private night = -1;

  constructor(ctx: BaseAudioContext, out: AudioNode, render: Renderer, seed: number) {
    this.ctx = ctx;
    this.render = render;
    this.rng = new Rng(seed);
    this.composer = new Composer(new Rng(this.rng.seed()));

    const master = this.masterChain(out);
    this.world = this.filter('lowpass', 15000, 0.5, master);
    this.near = this.gain(1, master);
    this.musicDuck = this.gain(1, master);
    this.music = this.filter('lowpass', 9000, 0.5, this.musicDuck);
    this.effects = this.gain(1, master);
    this.air = this.gain(1);
    this.ready = this.build(master);
  }

  update(dt: number, s: SoundState): void {
    // A long frame must not make the weather jump.
    this.clock += clamp(dt, 0, 0.25);
    if (this.clock < CONTROL_STEP) return;
    const step = this.clock;
    this.clock = 0;
    const target = clamp(finite(s.night, 0), 0, 1);
    // World owns the pace of dusk; this only softens sudden jumps, such as skipping time.
    this.night = this.night < 0 ? target : this.night + (target - this.night) * (1 - Math.exp(-step / 1.2));
    this.mixAmbience(step, s);
    this.tickBirds(step, finite(s.hour, 12));
    this.tickMusic(step);
  }

  play(event: string, opts: PlayOpts = {}): void {
    if (!isSoundEvent(event)) return;
    const gain = clamp(finite(opts.gain, 1), 0, 2);
    const pan = clamp(finite(opts.pan, this.rng.bell() * 0.1), -1, 1);
    if (gain === 0) return;
    const ready = this.pool.get(event);
    const take = ready?.shift() ?? this.lastTake.get(event);
    this.refill(event);
    if (take) {
      this.sound(event, take, gain, pan);
      return;
    }
    // First moments after start: play as soon as a take exists, unless that would feel late.
    const asked = this.ctx.currentTime;
    this.request({ kind: 'event', name: event }, (buffer) => {
      if (this.ctx.currentTime - asked < 0.15) this.sound(event, buffer, gain, pan);
    });
  }

  request(job: Job, done: (buffer: AudioBuffer) => void): void {
    const sr = this.ctx.sampleRate;
    this.render({ job, sr, seed: this.rng.seed() }, (clip) => done(this.toBuffer(clip)));
  }

  private toBuffer(clip: Clip): AudioBuffer {
    const buffer = this.ctx.createBuffer(clip.length, clip[0]!.length, this.ctx.sampleRate);
    clip.forEach((ch, i) => buffer.copyToChannel(ch, i));
    return buffer;
  }

  private async build(master: AudioNode): Promise<void> {
    const get = (job: Job): Promise<AudioBuffer> => new Promise((ok) => this.request(job, ok));
    const [pink, brown, ir] = await Promise.all([
      get({ kind: 'noise', seconds: 11.3, tilt: 0 }),
      get({ kind: 'noise', seconds: 13.7, tilt: 1 }),
      get({ kind: 'reverb' }),
    ]);

    const reverb = this.ctx.createConvolver();
    reverb.normalize = false;
    reverb.buffer = ir;
    this.air.connect(reverb).connect(this.gain(0.75, master));
    this.music.connect(this.gain(0.3, this.air));
    this.world.connect(this.gain(0.12, this.air));

    // Wind: a broad push, a wandering moan, and the hiss of dry ichu grass.
    const wind = this.loop(pink, 0);
    this.band(wind, 'windLow', 'bandpass', 260, 0.5, this.world);
    const swayPan = this.ctx.createStereoPanner();
    swayPan.connect(this.world);
    this.knobs['sway'] = new Knob(swayPan.pan, 0.8);
    this.band(wind, 'windMoan', 'bandpass', 560, 3.2, swayPan);
    this.band(this.filterFrom(wind, 'highpass', 1700, 0.5), 'windHiss', 'lowpass', 5200, 0.5, swayPan);

    // Fog: the same air, heavier and closer.
    const low = this.filterFrom(this.loop(brown, 0), 'highpass', 45, 0.6);
    this.band(low, 'fog', 'lowpass', 210, 0.5, this.near);

    this.band(this.filterFrom(this.loop(brown, 6.1, 1.35), 'highpass', 60, 0.6), 'fireRoar', 'lowpass', 420, 0.5, this.near);
    this.band(this.loop(pink, 2.3), 'fireHiss', 'bandpass', 4200, 0.4, this.near);
    this.band(this.loop(pink, 4.7, 0.8), 'potSimmer', 'bandpass', 430, 1.1, this.near);
    this.band(this.loop(pink, 7.9, 0.9), 'springWash', 'bandpass', 1500, 0.4, this.near);

    this.addStream('fire', 'lowpass', this.near);
    this.addStream('pot', 'lowpass', this.near);
    this.addStream('spring', 'lowpass', this.near);
    this.addStream('insects', 'lowpass', this.world);
    this.addStream('frogs', 'lowpass', this.world);

    for (const event of SOUND_EVENTS) this.refill(event);
  }

  private masterChain(out: AudioNode): AudioNode {
    const { ctx } = this;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 6500;
    shelf.gain.value = -3;

    // Rests at unity; only leans in when several loud things land together.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    // The Web Audio spec adds make-up gain; this takes it back out.
    const unmake = this.gain(0.5);

    // Last safety net: straight up to 0.6, then bends so it can never pass 0.89.
    const guard = ctx.createWaveShaper();
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const x = ((i / (curve.length - 1)) * 2 - 1) * 2;
      const m = Math.abs(x);
      curve[i] = m <= 0.6 ? x : Math.sign(x) * (0.6 + 0.29 * Math.tanh((m - 0.6) / 0.29));
    }
    guard.curve = curve;
    shelf.connect(comp).connect(unmake).connect(this.gain(0.5, guard));
    guard.connect(out);
    return shelf;
  }

  private mixAmbience(step: number, s: SoundState): void {
    const { rng, night } = this;
    const now = this.ctx.currentTime;
    const set = (name: string, v: number): void => this.knobs[name]?.to(v, now);

    this.gustLeft -= step;
    if (this.gustLeft <= 0) {
      this.gustLeft = rng.range(2.2, 7);
      this.gustGoal = Math.pow(rng.next(), 1.6);
    }
    const tau = this.gustGoal > this.gust ? 1.1 : 2.4;
    this.gust += (this.gustGoal - this.gust) * (1 - Math.exp(-step / tau));
    this.flutter += rng.bell() * 0.35 - this.flutter * 0.25;
    this.sway += rng.bell() * 0.06 - this.sway * 0.02;
    const g = clamp(this.gust * (1 + this.flutter * 0.3), 0, 1.2);

    const calm = lerp(1, 0.38, night);
    set('windLow', calm * (0.05 + 0.17 * g));
    set('windLow.f', lerp(230, 420, g) * lerp(1, 0.75, night));
    set('windMoan', calm * 0.13 * Math.pow(g, 1.5));
    set('windMoan.f', 400 + 420 * g + 60 * this.flutter);
    set('windHiss', lerp(1, 0.12, night) * (0.012 + 0.11 * g * g));
    set('windHiss.f', lerp(3600, 6400, g));
    set('sway', clamp(this.sway, -0.5, 0.5));
    this.world.frequency.setTargetAtTime(lerp(15000, 2600, smooth(0.1, 1, night)), now, 0.4);
    this.music.frequency.setTargetAtTime(lerp(9500, 3400, night), now, 0.4);

    set('fog', 0.045 * smooth(0.25, 1, night) * (0.8 + 0.35 * this.gust));

    // Fire and stew carry further once the wind drops.
    const hush = lerp(0.75, 1, night);
    const fire = nearness(s.fireNear) * hush;
    const pot = nearness(s.potNear) * hush;
    const spring = nearness(s.springNear) * lerp(1, 0.8, night);
    set('fireRoar', fire * 0.12 * clamp(0.5 + 0.55 * this.flutter + 0.2 * this.gust, 0.15, 1.1));
    set('fireHiss', fire * 0.09 * clamp(0.8 + 0.4 * this.flutter, 0.4, 1.2));
    set('potSimmer', pot * 0.13);
    set('springWash', spring * 0.1);
    const nightLife = smooth(0.35, 0.9, night);
    const levels: Record<Texture, number> = {
      fire: fire * 1.8, pot: pot * 0.7, spring: spring * 0.4, insects: nightLife * 0.75, frogs: nightLife * 0.38,
    };
    const reach: Record<Texture, number> = {
      fire: lerp(1800, 9000, fire), pot: lerp(1400, 7000, pot), spring: lerp(1500, 7000, spring), insects: 5200, frogs: 3200,
    };
    for (const { name, stream } of this.streams) {
      set(name, levels[name]);
      set(`${name}.f`, reach[name]);
      stream.tick(levels[name] > 0.003);
    }
  }

  private tickBirds(step: number, hour: number): void {
    const { rng, night } = this;
    this.birdLeft -= step;
    if (this.birdLeft > 0) return;
    const dawn = smooth(4.5, 6, hour) * (1 - smooth(8.5, 10.5, hour));
    this.birdLeft = rng.range(5, 17) * lerp(1, 0.45, dawn);
    if (night > 0.72 || rng.chance(night * 0.7)) return;
    const kind: Bird = night > 0.2
      ? rng.pick(['tinamou', 'tinamou', 'thrush', 'dove'])
      : rng.pick(['sparrow', 'sparrow', 'sparrow', 'thrush', 'thrush', 'dove', 'caracara']);
    const pan = rng.range(-0.85, 0.85);
    const level = rng.lrange(0.04, 0.12) * (1 - night * 0.4);
    this.bird(kind, pan, level, 0);
    // Now and then a neighbour answers from across the valley.
    if (rng.chance(0.35)) this.bird(kind, -pan * rng.range(0.4, 1), level * 0.5, rng.range(1.6, 3.6));
  }

  private bird(kind: Bird, pan: number, level: number, delay: number): void {
    this.request({ kind: 'bird', bird: kind }, (buffer) => {
      const gain = this.gain(level, this.panner(pan, this.world));
      gain.connect(this.gain(0.9, this.air));
      this.start(buffer, gain, this.ctx.currentTime + 0.05 + delay);
    });
  }

  private tickMusic(step: number): void {
    const now = this.ctx.currentTime;
    // Skipping from noon to night should not leave a daytime tune hanging in the fog.
    if (this.phraseGain && Math.abs(this.night - this.phraseNight) > 0.55) {
      this.phraseGain.gain.setTargetAtTime(0, now, 0.7);
      this.phraseGain = null;
      this.musicLeft = Math.min(this.musicLeft, 6);
    }
    this.musicLeft -= step;
    if (this.musicLeft > 0) return;
    const { notes, rest } = this.composer.next(this.night);
    const length = notes.reduce((end, n) => Math.max(end, n.t + (n.dur ?? 0)), 0);
    this.musicLeft = length + rest;
    this.phraseNight = this.night;
    this.request({ kind: 'phrase', notes }, (buffer) => {
      const gain = this.gain(0.62, this.music);
      this.phraseGain = gain;
      this.start(buffer, gain, this.ctx.currentTime + 0.05).addEventListener('ended', () => {
        if (this.phraseGain === gain) this.phraseGain = null;
      });
    });
  }

  private refill(event: SoundEvent): void {
    const { ready } = EVENTS[event];
    let takes = this.pool.get(event);
    if (!takes) this.pool.set(event, (takes = []));
    const have = takes.length + (this.inFlight.get(event) ?? 0);
    for (let i = have; i < ready; i++) {
      this.inFlight.set(event, (this.inFlight.get(event) ?? 0) + 1);
      this.request({ kind: 'event', name: event }, (buffer) => {
        this.inFlight.set(event, (this.inFlight.get(event) ?? 1) - 1);
        takes.push(buffer);
      });
    }
  }

  private sound(event: SoundEvent, buffer: AudioBuffer, gain: number, pan: number): void {
    const { ctx, rng } = this;
    const { air, duck } = EVENTS[event];
    const now = ctx.currentTime;
    this.lastTake.set(event, buffer);
    const g = this.gain(gain, this.panner(pan, this.effects));
    if (air > 0) g.connect(this.gain(air, this.air));
    const src = this.start(buffer, g, now);
    if (duck) {
      const d = this.musicDuck.gain;
      d.cancelScheduledValues(now);
      d.setTargetAtTime(0.3, now, 0.12);
      d.setTargetAtTime(1, now + duck, 0.8);
    } else if (event !== 'bell') {
      // Tuned sounds keep their pitch; the rest shift a hair, which also hides a reused take.
      src.playbackRate.value = rng.range(0.97, 1.03);
    }

    const voice = { src, gain: g };
    this.voices.push(voice);
    src.addEventListener('ended', () => {
      const i = this.voices.indexOf(voice);
      if (i >= 0) this.voices.splice(i, 1);
    });
    if (this.voices.length > MAX_VOICES) {
      const old = this.voices.shift()!;
      old.gain.gain.setTargetAtTime(0, now, 0.02);
      old.src.stop(now + 0.12);
    }
  }

  private start(buffer: AudioBuffer, out: GainNode, at: number): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(out);
    src.addEventListener('ended', () => {
      src.disconnect();
      out.disconnect();
    });
    src.start(at);
    return src;
  }

  private loop(buffer: AudioBuffer, offset: number, rate = 1): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start(0, offset);
    return src;
  }

  /** Source through a filter and gain, with knobs `name` (level) and `name.f` (cutoff). */
  private band(src: AudioNode, name: string, type: BiquadFilterType, freq: number, q: number, out: AudioNode): void {
    const level = this.gain(0, out);
    const f = this.filter(type, freq, q, level);
    src.connect(f);
    this.knobs[name] = new Knob(level.gain, 0.12);
    this.knobs[`${name}.f`] = new Knob(f.frequency, 0.15);
  }

  private addStream(name: Texture, type: BiquadFilterType, out: AudioNode): void {
    const input = this.gain(1);
    this.band(input, name, type, 5000, 0.5, out);
    this.streams.push({ name, stream: new Stream(this, name, input) });
  }

  private filterFrom(src: AudioNode, type: BiquadFilterType, freq: number, q: number): BiquadFilterNode {
    const f = this.filter(type, freq, q);
    src.connect(f);
    return f;
  }

  private filter(type: BiquadFilterType, freq: number, q: number, out?: AudioNode): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    if (out) f.connect(out);
    return f;
  }

  private gain(value: number, out?: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = value;
    if (out) g.connect(out);
    return g;
  }

  private panner(pan: number, out: AudioNode): StereoPannerNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(out);
    return p;
  }
}

function finite(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

/** Nearness to loudness: falls away gently at first, then quickly. */
function nearness(v: number): number {
  return Math.pow(clamp(finite(v, 0), 0, 1), 1.5);
}
