import type { WorldCtx } from '../types';

export interface Soundscape {
  start(): Promise<void>;
  update(dt: number, ctx: WorldCtx & { fireNear: number; potNear: number; springNear: number }): void;
  play(event: string, opts?: { gain?: number; pan?: number }): void;
  setVolume(v: number): void;
}
const TONE: Record<string, [number, number, OscillatorType]> = {
  pop: [520, 0.12, 'sine'], pluck: [660, 0.1, 'triangle'], plant: [180, 0.16, 'sine'], serve: [784, 0.5, 'sine'], lantern: [988, 0.35, 'sine'], bell: [1175, 1.2, 'sine'], blessing: [880, 1.6, 'sine'], discover: [1046, 0.9, 'triangle'], ui: [440, 0.05, 'sine'],
};

/** Wind, hush and a few soft tones until the composed soundscape arrives. */
export function createSoundscape(): Soundscape {
  let ac: AudioContext | null = null;
  let out: GainNode;
  let wind: GainNode;
  let vol = 0.7;
  let buf: AudioBuffer;
  return {
    async start() {
      if (ac) return;
      ac = new AudioContext();
      await ac.resume();
      out = ac.createGain();
      out.gain.value = vol * 0.5;
      out.connect(ac.destination);
      buf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = ac.createBufferSource();
      n.buffer = buf;
      n.loop = true;
      const f = ac.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 340;
      wind = ac.createGain();
      wind.gain.value = 0.05;
      n.connect(f).connect(wind).connect(out);
      n.start();
    },
    update(_dt, ctx) {
      if (ac) wind.gain.value = 0.05 + 0.03 * Math.sin(ctx.time * 0.4);
    },
    play(event, opts = {}) {
      if (!ac) return;
      const t = ac.currentTime;
      const g = ac.createGain();
      g.connect(out);
      const tone = TONE[event];
      if (tone) {
        const o = ac.createOscillator();
        o.type = tone[2];
        o.frequency.setValueAtTime(tone[0] * 0.8, t);
        o.frequency.exponentialRampToValueAtTime(tone[0], t + 0.04);
        g.gain.setValueAtTime(0.13 * (opts.gain ?? 1), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + tone[1]);
        o.connect(g);
        o.start(t);
        o.stop(t + tone[1]);
      } else {
        const n = ac.createBufferSource();
        n.buffer = buf;
        const f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = event.startsWith('step') ? 500 : 1100;
        g.gain.setValueAtTime(0.16 * (opts.gain ?? 1), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
        n.connect(f).connect(g);
        n.start(t, Math.random() * 2, 0.14);
      }
    },
    setVolume(v) {
      vol = v;
      if (ac) out.gain.value = v * 0.5;
    },
  };
}
