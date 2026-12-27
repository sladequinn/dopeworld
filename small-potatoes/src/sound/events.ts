import {
  addBubble, addDrop, addGrain, addMode, addNoise, clamp, finish, make, midiHz, mix, panGains, scatter, smooth, Svf, swell,
  type Buf, type Clip, type Env, type Rng,
} from './dsp';
import { addChajchas, renderPhrase, type Note } from './instruments';
import { chirp } from './textures';
import type { SoundEvent } from './types';

interface EventDef {
  /** Target loudness of the busiest 60 ms, in dBFS. This column is the effects mix. */
  level: number;
  /** How much mountain reverb it gets, 0..1. */
  air: number;
  /** Takes kept ready. Busy events keep more. */
  ready: number;
  /** Seconds for which the background music steps back. */
  duck?: number;
  render(sr: number, rng: Rng): Clip;
}

/** Soil falling back: many fine grains, a few larger crumbs, an odd pebble. */
function addCrumbs(out: Buf, sr: number, rng: Rng, t0: number, dur: number, count: number, amp: number): void {
  scatter(rng, t0, dur, count, (u) => Math.pow(1 - u, 1.8), (t, u) => {
    const a = amp * rng.lrange(0.12, 1) * (1 - 0.6 * u);
    addGrain(out, sr, rng, t, rng.lrange(0.002, 0.011), rng.lrange(350, 2600), a, 0.9);
    if (rng.chance(0.08)) addDrop(out, sr, t, rng.range(240, 420), 170, 0.01, a * 0.45, 0.04);
    if (rng.chance(0.05)) addMode(out, sr, t, rng.lrange(1500, 3200), a * 0.5, 0.02);
  });
}

/** Rough contact: noise whose level catches and slips the way a dragged edge does. */
function addScrape(
  out: Buf, sr: number, rng: Rng, t0: number, dur: number, f0: number, f1: number, amp: number, grit: number, env: Env,
): void {
  const n = 64;
  const catches = Array.from({ length: n + 2 }, () => 1 - grit + grit * Math.pow(rng.next(), 2) * 2.2);
  addNoise(out, sr, rng, t0, dur, {
    freq: f0, freqEnd: f1, q: 0.7, amp,
    env: (u) => {
      const p = u * n;
      const i = p | 0;
      return env(u) * (catches[i]! + (catches[i + 1]! - catches[i]!) * (p - i));
    },
  });
}

/** Knock on wood, with `size` 1 a chopping board and larger values deeper. */
function addWood(out: Buf, sr: number, rng: Rng, t0: number, amp: number, size: number, ring = 1): void {
  const modes = [[214, 0.6, 0.09], [392, 0.85, 0.085], [631, 0.75, 0.065], [1010, 0.5, 0.048], [1590, 0.28, 0.032]] as const;
  for (const [f, a, t60] of modes) {
    addMode(out, sr, t0, (f / size) * rng.range(0.96, 1.04), amp * a * rng.range(0.45, 1.3), t60 * ring * rng.range(0.85, 1.2));
  }
}

/** Fired clay: a short, dull ring with uneven partials. */
function addClay(out: Buf, sr: number, rng: Rng, t0: number, f: number, amp: number, ring = 1): void {
  for (const [r, a, t60] of [[1, 1, 0.2], [2.31, 0.55, 0.13], [3.94, 0.28, 0.08], [5.6, 0.14, 0.05]] as const) {
    addMode(out, sr, t0, f * r * rng.range(0.985, 1.015), amp * a * rng.range(0.7, 1.2), t60 * ring);
  }
}

const mono = (sr: number, dur: number, fill: (b: Buf) => void): Clip => {
  const b = make(sr, dur);
  fill(b);
  return [b];
};

/** Notes shared by the day and night keys, so chimes never clash with the music. */
const OPEN = [57, 62, 64, 67, 69, 74, 76, 79, 81] as const;

export const EVENTS: Record<SoundEvent, EventDef> = {
  dig: {
    level: -17.5, air: 0.05, ready: 4,
    render: (sr, rng) => mono(sr, 1.15, (b) => {
      const bite = rng.range(0.1, 0.17);
      // The blade goes in: weight first, then grit along the metal.
      addDrop(b, sr, 0.004, rng.range(150, 185), rng.range(72, 90), 0.02, 0.5, rng.range(0.11, 0.16), 0.003);
      addNoise(b, sr, rng, 0, 0.09, { type: 'lp', freq: rng.range(480, 700), amp: 0.5, env: swell(0.06, 2.5) });
      addScrape(b, sr, rng, 0.006, bite, rng.range(700, 1000), rng.range(1300, 1900), 0.42, 0.8, swell(0.2, 1.2));
      scatter(rng, 0.004, bite * 1.3, 34, swell(0.15, 1), (t) =>
        addGrain(b, sr, rng, t, rng.lrange(0.002, 0.009), rng.lrange(450, 2800), rng.lrange(0.1, 0.55), 0.9));
      if (rng.chance(0.25)) addMode(b, sr, rng.range(0.03, bite), rng.range(1900, 2900), 0.1, 0.05);
      // Then the clod turns over and falls apart.
      const turn = bite + rng.range(0.1, 0.17);
      addScrape(b, sr, rng, turn - 0.05, rng.range(0.17, 0.26), rng.range(380, 560), rng.range(650, 900), 0.36, 0.7, swell(0.4, 1.4));
      addDrop(b, sr, turn + 0.07, rng.range(130, 160), 80, 0.03, 0.2, 0.12, 0.005);
      addCrumbs(b, sr, rng, turn + 0.05, rng.range(0.45, 0.65), rng.int(80, 120), 0.36);
    }),
  },

  pop: {
    level: -16.5, air: 0.08, ready: 3,
    render: (sr, rng) => mono(sr, 1, (b) => {
      // Rootlets give way one after another, faster and faster.
      let t = 0.005;
      for (let gap = rng.range(0.03, 0.045), i = rng.int(3, 5); i > 0; i--, gap *= 0.72) {
        addGrain(b, sr, rng, t, rng.range(0.003, 0.007), rng.lrange(900, 2600), rng.range(0.14, 0.32), 1);
        addScrape(b, sr, rng, t, gap, 700, 1300, 0.12, 0.8, swell(0.3));
        t += gap;
      }
      // The soil lets go: a round, rising "thup" as air rushes into the hole.
      const f = rng.lrange(135, 215);
      addDrop(b, sr, t, f, f * rng.range(1.9, 2.8), rng.range(0.022, 0.042), 0.9, rng.range(0.085, 0.14), 0.0025);
      addDrop(b, sr, t, f * 2, f * 4.4, 0.03, 0.22, 0.07, 0.002);
      addNoise(b, sr, rng, t, 0.05, { freq: 520, freqEnd: 1100, q: 1.2, amp: 0.5, env: swell(0.08, 2.5) });
      addDrop(b, sr, t, 105, 75, 0.03, 0.26, 0.12, 0.004);
      // A firm tuber lands in the palm.
      const palm = t + rng.range(0.13, 0.19);
      addDrop(b, sr, palm, rng.range(210, 260), 165, 0.012, 0.3, 0.07, 0.002);
      addNoise(b, sr, rng, palm, 0.03, { type: 'lp', freq: 900, amp: 0.2 });
      addCrumbs(b, sr, rng, t + 0.03, 0.5, rng.int(50, 80), 0.26);
    }),
  },

  pluck: {
    level: -25, air: 0.06, ready: 2,
    render: (sr, rng) => mono(sr, 0.5, (b) => {
      const snap = rng.range(0.05, 0.09);
      addScrape(b, sr, rng, 0, snap, 1500, 2400, 0.16, 0.9, swell(0.7, 1));
      addGrain(b, sr, rng, snap, 0.005, rng.range(1700, 2600), 0.75, 0.9);
      addDrop(b, sr, snap, rng.range(620, 820), 420, 0.006, 0.4, 0.035, 0.0008);
      scatter(rng, snap + 0.01, 0.28, 26, (u) => Math.pow(1 - u, 1.5), (t) =>
        addGrain(b, sr, rng, t, rng.lrange(0.004, 0.018), rng.lrange(1500, 4200), rng.lrange(0.04, 0.18), 0.8));
    }),
  },

  plant: {
    level: -22, air: 0.04, ready: 2,
    render: (sr, rng) => mono(sr, 1.1, (b) => {
      addScrape(b, sr, rng, 0, 0.15, 520, 820, 0.3, 0.7, swell(0.3, 1.4));
      addCrumbs(b, sr, rng, 0.05, 0.25, 18, 0.2);
      // Two or three palm pats, the last one the surest.
      let t = rng.range(0.27, 0.33);
      const pats = rng.int(2, 3);
      for (let i = 0; i < pats; i++) {
        const a = 0.6 + (0.4 * i) / (pats - 1);
        addDrop(b, sr, t, rng.range(170, 210), rng.range(98, 120), 0.014, 0.42 * a, 0.085, 0.003);
        addNoise(b, sr, rng, t, 0.055, { type: 'lp', freq: rng.range(620, 900), amp: 0.5 * a, env: swell(0.06, 3) });
        addCrumbs(b, sr, rng, t + 0.01, 0.14, 16, 0.16);
        t += rng.range(0.17, 0.22);
      }
    }),
  },

  'step-stone': {
    level: -31, air: 0.08, ready: 5,
    render: (sr, rng) => mono(sr, 0.34, (b) => {
      const toe = rng.range(0.055, 0.09);
      addDrop(b, sr, 0.002, rng.range(210, 270), 130, 0.01, 0.2, 0.05, 0.0015);
      addNoise(b, sr, rng, 0, 0.03, { freq: rng.lrange(600, 1300), q: 0.6, amp: 0.7, env: swell(0.05, 3) });
      addScrape(b, sr, rng, 0.015, toe + 0.06, rng.range(1000, 1700), rng.range(1300, 2300), rng.range(0.03, 0.11), 0.9, swell(0.4, 1.3));
      addNoise(b, sr, rng, toe, 0.026, { freq: rng.lrange(500, 1100), q: 0.6, amp: rng.range(0.2, 0.55), env: swell(0.08, 3) });
      if (rng.chance(0.4)) addMode(b, sr, toe + rng.range(0, 0.06), rng.range(2200, 3400), 0.07, 0.025);
    }),
  },

  'step-grass': {
    level: -33, air: 0.03, ready: 5,
    render: (sr, rng) => mono(sr, 0.42, (b) => {
      addDrop(b, sr, 0.012, rng.range(130, 165), 90, 0.014, 0.16, 0.07, 0.005);
      addNoise(b, sr, rng, 0.005, 0.07, { type: 'lp', freq: 520, amp: 0.16, env: swell(0.2, 2) });
      addScrape(b, sr, rng, 0, rng.range(0.16, 0.25), rng.range(1000, 1600), rng.range(1500, 2600), 0.15, 0.8, swell(rng.range(0.2, 0.5), 1.6));
      scatter(rng, 0, 0.28, 24, swell(0.25, 1.2), (t) =>
        addGrain(b, sr, rng, t, rng.lrange(0.004, 0.016), rng.lrange(900, 3400), rng.lrange(0.05, 0.25), 0.8));
    }),
  },

  peel: {
    level: -25, air: 0.02, ready: 3,
    render: (sr, rng) => mono(sr, 0.62, (b) => {
      // The blade chatters its way down the potato, speeding up as it goes.
      const dur = rng.range(0.22, 0.34);
      const f = rng.range(1500, 2000);
      addScrape(b, sr, rng, 0, dur, f, f * 1.6, 0.4, 0.75, swell(0.25, 0.8));
      const rate = rng.range(85, 120);
      for (let t = 0.012; t < dur; t += rng.vary(1 / (rate * (0.8 + (0.6 * t) / dur)), 0.25)) {
        const a = swell(0.2, 0.7)(t / dur);
        addGrain(b, sr, rng, t, 0.004, rng.lrange(1200, 3600), 0.4 * a * rng.range(0.4, 1), 1);
      }
      addNoise(b, sr, rng, 0, dur, { freq: 420, q: 0.8, amp: 0.06, env: swell(0.3, 1) });
      const land = dur + rng.range(0.1, 0.16);
      addNoise(b, sr, rng, land, 0.035, { freq: 750, q: 0.7, amp: 0.22, env: swell(0.1, 2.5) });
      addDrop(b, sr, land, 260, 170, 0.01, 0.12, 0.05);
    }),
  },

  chop: {
    level: -17.5, air: 0.05, ready: 4,
    render: (sr, rng) => mono(sr, 0.55, (b) => {
      // Crisp wet flesh parts in a fast ripple of tiny fractures.
      const cut = rng.range(0.024, 0.058);
      scatter(rng, 0, cut, rng.int(12, 18), (u) => 0.35 + 0.65 * u, (t) =>
        addGrain(b, sr, rng, t, rng.lrange(0.0018, 0.005), rng.lrange(900, 3600), rng.lrange(0.14, 0.42), 0.9));
      addScrape(b, sr, rng, 0, cut + 0.01, 700, 1400, 0.24, 0.6, swell(0.6, 1));
      // Then the edge meets the board.
      addWood(b, sr, rng, cut, 0.62, rng.range(0.9, 1.16), rng.range(0.75, 1.15));
      addDrop(b, sr, cut, rng.range(180, 215), 118, 0.012, 0.32, 0.08, 0.0015);
      addNoise(b, sr, rng, cut, 0.014, { freq: rng.lrange(1100, 2400), q: 0.6, amp: rng.range(0.28, 0.6), env: swell(0.04, 3) });
      // The slice tips over.
      const flop = cut + rng.range(0.09, 0.15);
      const a = rng.range(0.08, 0.2);
      addNoise(b, sr, rng, flop, 0.028, { freq: rng.range(550, 850), q: 0.8, amp: a * 1.6, env: swell(0.1, 2.5) });
      addWood(b, sr, rng, flop, a * 0.4, 0.8, 0.5);
    }),
  },

  sizzle: {
    level: -25, air: 0.03, ready: 2,
    render: (sr, rng) => mono(sr, 2.7, (b) => {
      const env: Env = (u) => Math.min(1, u / 0.02) * (0.3 * Math.exp(-u * 14) + 0.7 * Math.pow(1 - u, 1.7));
      const len = rng.range(2.2, 2.6);
      addNoise(b, sr, rng, 0, len, { freq: rng.range(2500, 3100), freqEnd: 2200, q: 0.6, amp: 0.15, env });
      addNoise(b, sr, rng, 0, len, { type: 'lp', freq: 700, amp: 0.02, env });
      // Water flashing to steam: bubbles snap in the oil.
      scatter(rng, 0, len, 520, env, (t, u) => {
        const a = env(u) * rng.lrange(0.08, 0.6);
        addGrain(b, sr, rng, t, rng.lrange(0.0015, 0.007), rng.lrange(1200, 4400), a, 1);
        if (rng.chance(0.14)) addBubble(b, sr, t, rng.lrange(500, 1300), a * 0.22, 0.12);
      });
    }),
  },

  stir: {
    level: -25, air: 0.03, ready: 2,
    render: (sr, rng) => mono(sr, 1.5, (b) => {
      // Thick stew drags round the pot while the wooden spoon brushes clay.
      const len = rng.range(0.95, 1.2);
      const turn: Env = (u) => Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(u * 9 + 1));
      addNoise(b, sr, rng, 0, len, { freq: rng.range(260, 340), freqEnd: 480, q: 0.9, amp: 0.16, env: turn });
      addScrape(b, sr, rng, 0.04, len, 800, 1150, 0.12, 0.6, turn);
      scatter(rng, 0.05, len, 22, turn, (t) => addBubble(b, sr, t, rng.lrange(260, 1100), rng.lrange(0.08, 0.34), 0.1));
      const pot = rng.range(430, 520);
      for (let i = rng.int(1, 3), t = rng.range(0.1, 0.35); i > 0; i--, t += rng.range(0.25, 0.4)) {
        const a = rng.range(0.12, 0.26);
        addClay(b, sr, rng, t, pot, a, 0.6);
        addWood(b, sr, rng, t, a * 0.7, 0.9, 0.6);
      }
    }),
  },

  pour: {
    level: -22, air: 0.04, ready: 2,
    render: (sr, rng) => mono(sr, 3, (b) => {
      const len = rng.range(1.7, 2.2);
      const flow: Env = (u) => smooth(0, 0.09, u) * (1 - smooth(0.84, 1, u));
      // As the cup fills, the air left in it shortens and its note climbs.
      const f0 = rng.range(470, 560);
      const f1 = f0 * rng.range(2, 2.5);
      const cup = (u: number): number => f0 * Math.pow(f1 / f0, Math.pow(u, 1.3));
      const wet = make(sr, 3);
      scatter(rng, 0.03, len, 900, flow, (t, u) => {
        const big = rng.chance(0.2);
        const f = big ? cup(u) * rng.range(0.7, 1.25) : rng.lrange(900, 5200);
        addBubble(wet, sr, t, f, big ? rng.lrange(0.05, 0.22) : rng.lrange(0.03, 0.17), 0.08);
      });
      addNoise(wet, sr, rng, 0.02, len, { freq: 2100, freqEnd: 3200, q: 0.45, amp: 0.07, env: flow });
      const res = new Svf();
      const res2 = new Svf();
      const total = (len + 0.35) * sr;
      let gurgle = 1;
      for (let i = 0; i < b.length; i++) {
        if ((i & 31) === 0) {
          const f = cup(Math.min(1, i / total));
          res.set(f, 7, sr);
          res2.set(f * 2.9, 5, sr);
          gurgle += (1 + rng.bell() * 4 - gurgle) * 0.03;
        }
        const x = wet[i]! * Math.max(0.15, gurgle);
        b[i]! += x + res.tick(x).bp * 1.1 + res2.tick(x).bp * 0.7;
      }
      // The last drops.
      for (let i = rng.int(2, 4), t = len + rng.range(0.06, 0.12); i > 0; i--, t += rng.range(0.09, 0.24)) {
        addBubble(b, sr, t, f1 * rng.range(0.85, 1.4), rng.range(0.1, 0.26), 0.12);
      }
    }),
  },

  serve: {
    level: -22, air: 0.12, ready: 2, duck: 1.5,
    render: (sr, rng) => {
      const set = rng.range(0.05, 0.075);
      const top = rng.pick([64, 67, 69]);
      const phrase = renderPhrase(sr, rng, [
        { inst: 'harp', t: 0.17, midi: top - 7, vel: 0.24 },
        { inst: 'harp', t: 0.27, midi: top, vel: 0.26 },
        { inst: 'harp', t: 0.38, midi: top + rng.pick([5, 7, 12]), vel: 0.22 },
      ]);
      const len = 2.6;
      const plate = make(sr, len);
      const f = rng.range(560, 700);
      addWood(plate, sr, rng, 0.004, 0.42, 1.35);
      addDrop(plate, sr, 0.004, 140, 88, 0.015, 0.4, 0.1);
      addClay(plate, sr, rng, 0.004, f, 0.22);
      addClay(plate, sr, rng, set, f, 0.1);
      addWood(plate, sr, rng, set, 0.14, 1.2);
      return phrase.map((ch) => {
        const out = make(sr, len);
        mix(out, ch, 0.8);
        mix(out, plate, 1);
        return out;
      });
    },
  },

  lantern: {
    level: -27, air: 0.1, ready: 2,
    render: (sr, rng) => mono(sr, 1.7, (b) => {
      const lit = rng.range(0.09, 0.14);
      addScrape(b, sr, rng, 0, lit, 2000, 2900, 0.26, 0.8, swell(0.7, 1));
      for (let i = 0; i < 6; i++) addGrain(b, sr, rng, lit * rng.range(0.4, 1.1), 0.003, rng.lrange(1600, 4000), rng.range(0.1, 0.3));
      // The wick catches with a soft breath, then settles to a flutter.
      addNoise(b, sr, rng, lit, rng.range(0.5, 0.7), { freq: 210, freqEnd: 460, q: 0.7, amp: 0.24, env: swell(0.16, 2.4) });
      addNoise(b, sr, rng, lit, 0.35, { freq: 900, freqEnd: 1500, q: 0.7, amp: 0.16, env: swell(0.2, 2) });
      const flick = rng.range(9, 13);
      addNoise(b, sr, rng, lit + 0.25, 1.2, {
        type: 'lp', freq: 420, amp: 0.06, env: (u) => Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(u * 1.2 * flick * 6.28)),
      });
      const brass = rng.range(1180, 1420);
      addMode(b, sr, lit + 0.05, brass, 0.05, 0.9, 0.004);
      addMode(b, sr, lit + 0.05, brass * 2.41, 0.02, 0.5, 0.004);
    }),
  },

  bell: {
    level: -25, air: 0.4, ready: 2,
    render: (sr, rng) => mono(sr, 3.2, (b) => {
      // A small cast bell: hum, prime, minor third, fifth, octave.
      const f = 880 * rng.range(0.992, 1.008);
      const strike = (t: number, amp: number): void => {
        for (const [r, a, t60] of [
          [0.5, 0.36, 2.9], [1, 0.6, 2.2], [1.19, 0.4, 1.6], [1.5, 0.2, 1.1], [2, 0.42, 1.2], [2.67, 0.14, 0.6], [3.02, 0.12, 0.45], [4.1, 0.05, 0.25],
        ] as const) {
          const g = amp * a * rng.range(0.75, 1.2);
          // Castings are never perfectly round, so each partial beats slowly.
          addMode(b, sr, t, f * r, g * 0.6, t60, 0.0012);
          addMode(b, sr, t, f * r + rng.range(0.6, 1.7), g * 0.4, t60 * 0.95, 0.0012);
        }
        addGrain(b, sr, rng, t, 0.004, 2600, amp * 0.25);
      };
      strike(0.002, 0.5);
      let t = rng.range(0.24, 0.36);
      for (let i = rng.int(0, 2), a = 0.28; i > 0; i--, a *= 0.6, t += rng.range(0.22, 0.4)) strike(t, a);
    }),
  },

  'spirit-arrive': {
    level: -27, air: 0.7, ready: 1, duck: 4,
    render: (sr, rng) => {
      const len = 5;
      const L = make(sr, len);
      const R = make(sr, len);
      // Mist draws in.
      for (const out of [L, R]) {
        addNoise(out, sr, rng, 0, 3.6, { freq: 380, freqEnd: 900, q: 1.6, amp: 0.035, env: swell(0.55, 1.5) });
        addNoise(out, sr, rng, 0.5, 3, { freq: 1500, freqEnd: 2300, q: 2.5, amp: 0.022, env: swell(0.6, 1.5) });
      }
      // Glassy tones bloom one by one, each shimmering against its twin.
      const chord = rng.pick([[57, 64, 69, 74], [52, 62, 67, 69], [57, 62, 67, 76], [55, 62, 64, 69]]);
      chord.forEach((m, i) => {
        const t0 = 0.25 + i * rng.range(0.28, 0.42);
        const f = midiHz(m + 12);
        const dur = 3.4 - i * 0.25;
        for (const [out, det] of [[L, -1], [R, 1]] as const) {
          glass(out, sr, t0, f * (1 + det * rng.range(0.0008, 0.002)), dur, 0.1 / (1 + i * 0.3), rng.range(3.4, 4.6));
        }
      });
      // A low ocarina call: "hoo-ooh?"
      const call = 0.8 + rng.range(0, 0.3);
      const f = midiHz(rng.pick([57, 62, 64]));
      const up = rng.pick([1.335, 1.498]);
      for (const out of [L, R]) {
        chirp(out, sr, call, f * 0.97, 1.04, 0.42, 0.17);
        chirp(out, sr, call + 0.46, f * up * 0.97, 1.03, 0.95, 0.15);
      }
      return [L, R];
    },
  },

  blessing: {
    level: -25, air: 0.55, ready: 1, duck: 4,
    render: (sr, rng) => {
      // A harp runs uphill, a hoof rattle shakes, and high chimes answer.
      const from = rng.int(0, 1);
      const notes: Note[] = [{ inst: 'harp', t: 0.02, midi: rng.pick([45, 52]), vel: 0.28 }];
      let t = 0.12;
      for (let i = from; i < OPEN.length; i++) {
        if (i > 2 && rng.chance(0.14)) continue;
        notes.push({ inst: 'harp', t, midi: OPEN[i]!, vel: 0.36 + 0.025 * i });
        t += rng.range(0.085, 0.115) * (1 + i * 0.03);
      }
      const [pl, pr] = renderPhrase(sr, rng, notes) as [Buf, Buf];
      const len = 5.2;
      const L = make(sr, len);
      const R = make(sr, len);
      mix(L, pl, 1);
      mix(R, pr, 1);
      const rattle = make(sr, len);
      addChajchas(rattle, sr, rng, 0.05, t + 0.2, 0.045);
      mix(L, rattle, 0.5);
      mix(R, rattle, 0.85);
      for (let i = 0; i < 7; i++) {
        const [l, r] = panGains(rng.range(-0.8, 0.8));
        const at = t + rng.range(-0.1, 1.2);
        const f = midiHz(rng.pick([81, 86, 88, 91]));
        const a = rng.range(0.035, 0.07);
        for (const [out, g] of [[L, l], [R, r]] as const) {
          addMode(out, sr, at, f, a * g, 1.7, 0.003);
          addMode(out, sr, at, f * 2.76, a * g * 0.16, 0.5, 0.002);
        }
      }
      return [L, R];
    },
  },

  discover: {
    level: -23.5, air: 0.25, ready: 2, duck: 2.2,
    render: (sr, rng) => {
      const tune = rng.pick([[64, 69, 74, 76], [69, 67, 69, 76], [62, 64, 69, 74], [67, 69, 74, 79], [64, 67, 69, 76]]);
      const beat = rng.range(0.105, 0.13);
      const notes: Note[] = tune.map((midi, i) => ({
        inst: 'charango', t: 0.02 + i * beat + (i === 3 ? beat * 0.6 : 0), midi, vel: 0.5 + i * 0.07,
      }));
      const end = notes[3]!;
      for (const [i, m] of [end.midi - 7, end.midi - 12].entries()) {
        notes.push({ inst: 'charango', t: end.t + 0.016 * (i + 1), midi: m, vel: 0.36 });
      }
      notes.push({ inst: 'harp', t: end.t, midi: rng.pick([45, 50]), vel: 0.2 });
      return renderPhrase(sr, rng, notes).map((c) => c.slice(0, Math.round(sr * 3)));
    },
  },

  ui: {
    level: -31, air: 0, ready: 3,
    render: (sr, rng) => mono(sr, 0.14, (b) => {
      // A dry seed tapped on a gourd.
      const f = rng.range(580, 800);
      addMode(b, sr, 0.001, f, 0.5, 0.045, 0.0008);
      addMode(b, sr, 0.001, f * rng.range(2.15, 2.6), rng.range(0.1, 0.24), 0.025, 0.0006);
      addGrain(b, sr, rng, 0, 0.003, 2200, 0.16);
    }),
  },

  'alpaca-hum': {
    level: -26, air: 0.12, ready: 2,
    render: (sr, rng) => {
      // Alpacas hum with a rising, slightly worried question at the end.
      const f = rng.range(270, 340);
      const mid = rng.range(1.06, 1.16);
      const end = rng.chance(0.65) ? rng.range(1.2, 1.38) : rng.range(0.82, 0.92);
      return hum(sr, rng, rng.range(0.55, 0.95), [f, f * mid, f * end], 0.35, 1050);
    },
  },

  'llama-hum': {
    level: -26, air: 0.12, ready: 2,
    render: (sr, rng) => {
      const f = rng.range(150, 190);
      return hum(sr, rng, rng.range(0.8, 1.35), [f, f * rng.range(1.12, 1.3), f * rng.range(0.82, 0.96)], 0.5, 780);
    },
  },

  'vizcacha-chirp': {
    level: -28, air: 0.2, ready: 2,
    render: (sr, rng) => mono(sr, 1, (b) => {
      const f = rng.range(1900, 2500);
      let t = 0.01;
      for (let i = rng.int(2, 5), k = 1; i > 0; i--, k *= rng.range(0.9, 0.98)) {
        const dur = rng.range(0.05, 0.1);
        chirp(b, sr, t, f * k * 0.86, rng.range(1.18, 1.34), dur, rng.range(0.35, 0.55));
        chirp(b, sr, t, f * k * 1.72, 1.2, dur * 0.8, 0.07);
        addNoise(b, sr, rng, t, dur, { freq: f * k, q: 6, amp: 0.1 });
        t += dur + rng.range(0.05, 0.12);
      }
    }),
  },

  'capybara-purr': {
    level: -25, air: 0.06, ready: 2,
    render: (sr, rng) => mono(sr, 2, (b) => {
      // Contented clucks run together, each a soft knock in a big throat.
      const len = rng.range(1, 1.5);
      const rate = rng.range(15, 21);
      const throat = rng.range(210, 270);
      for (let t = 0.02; t < len; t += rng.vary(1 / (rate * (1 - (0.25 * t) / len)), 0.14)) {
        const a = Math.sin(Math.PI * clamp(t / len, 0, 1)) * rng.range(0.7, 1) + 0.08;
        addDrop(b, sr, t, throat * 1.25, throat * 0.8, 0.012, a * 0.6, 0.06, 0.003);
        addMode(b, sr, t, throat * 2.6, a * 0.2, 0.035, 0.002);
        addNoise(b, sr, rng, t, 0.02, { freq: 700, q: 1.2, amp: a * 0.12 });
      }
      if (rng.chance(0.4)) chirp(b, sr, len + 0.08, rng.range(900, 1150), 1.35, 0.13, 0.16);
    }),
  },

  hummingbird: {
    level: -30, air: 0.05, ready: 2,
    render: (sr, rng) => {
      const len = rng.range(1.1, 1.7);
      const L = make(sr, len);
      const R = make(sr, len);
      const beat = rng.range(38, 52);
      const from = rng.pick([-0.8, 0.8]);
      const near = rng.range(0.4, 0.6);
      const f1 = new Svf();
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const u = i / L.length;
        const x = (u - near) * 5;
        const close = 1 / (1 + x * x);
        // Pitch sags as it whips past.
        ph += (Math.PI * 2 * beat * (1.05 - 0.1 * smooth(near - 0.15, near + 0.15, u))) / sr;
        if ((i & 31) === 0) f1.set(500 + 900 * close, 0.7, sr);
        const flap = Math.pow(0.5 + 0.5 * Math.sin(ph), 2);
        const buzz = Math.sin(2 * ph) * 0.4 + Math.sin(3 * ph + 1) * 0.35 + Math.sin(4 * ph) * 0.28 + Math.sin(5 * ph + 2) * 0.2 + Math.sin(7 * ph) * 0.12;
        const s = (buzz * 0.2 + f1.tick(rng.next() * 2 - 1).bp * flap * 1.5) * close * Math.sin(Math.PI * u);
        const a = ((from * (1 - 2 * smooth(near - 0.3, near + 0.3, u)) + 1) * Math.PI) / 4;
        L[i]! += s * Math.cos(a);
        R[i]! += s * Math.sin(a);
      }
      const chips = rng.int(0, 3);
      for (let i = 0; i < chips; i++) {
        const t = near * len + rng.range(-0.3, 0.35);
        const f = rng.range(4300, 5200);
        for (const out of [L, R]) chirp(out, sr, Math.max(0, t), f, 0.8, 0.035, 0.05);
      }
      return [L, R];
    },
  },
};

/** Rubbed-glass tone: slow bloom, slow fade, gentle tremble. */
function glass(out: Buf, sr: number, t0: number, f: number, dur: number, amp: number, rate: number): void {
  const start = Math.round(t0 * sr);
  const n = Math.min(Math.round(dur * sr), out.length - start);
  const w = (Math.PI * 2 * f) / sr;
  const env = swell(0.35, 2);
  for (let i = 0; i < n; i++) {
    const trem = 1 + 0.16 * Math.sin((i / sr) * rate * 6.28);
    out[start + i]! += (Math.sin(w * i) + 0.14 * Math.sin(2 * w * i) + 0.05 * Math.sin(3.01 * w * i)) * amp * env(i / n) * trem;
  }
}

/** Closed-mouth hum: a buzzing throat heard through the nose. */
function hum(sr: number, rng: Rng, dur: number, f: readonly [number, number, number], breath: number, nose: number): Clip {
  const b = make(sr, dur + 0.15);
  const low = new Svf().set(nose * rng.range(0.27, 0.33), 2.2, sr);
  const high = new Svf().set(nose * rng.range(0.92, 1.08), 3.5, sr);
  const soft = new Svf().set(1700, 0.7, sr);
  const air = new Svf().set(900, 0.8, sr);
  const vib = rng.range(4.5, 6.5);
  let ph = 0;
  let jit = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / sr;
    const u = clamp(t / dur, 0, 1);
    const base = u < 0.5 ? f[0] + (f[1] - f[0]) * smooth(0, 0.5, u) : f[1] + (f[2] - f[1]) * smooth(0.5, 1, u);
    if ((i & 63) === 0) jit += (rng.bell() * 0.03 - jit) * 0.12;
    ph += (base * (1 + jit + 0.008 * Math.sin(t * vib * 6.28))) / sr;
    ph -= Math.floor(ph);
    // A rounded glottal pulse: opens slowly, shuts quickly.
    const g = ph < 0.74 ? Math.sin((ph / 0.74) * Math.PI * 0.5) ** 2 : ph < 0.9 ? Math.cos(((ph - 0.74) / 0.16) * Math.PI * 0.5) ** 2 : 0;
    const s = soft.tick(g - 0.5).lp;
    const env = smooth(0, 0.16, u) * (1 - smooth(0.68, 1, u)) * (1 + jit * 4);
    b[i] = (s * 0.22 + low.tick(s).bp * 0.8 + high.tick(s).bp * 1.3 + air.tick(rng.next() * 2 - 1).bp * 0.05 * breath) * env;
  }
  return [b];
}

/** One fresh take of an event, levelled and ready to play. */
export function renderEvent(sr: number, rng: Rng, name: SoundEvent): Clip {
  const def = EVENTS[name];
  return finish(def.render(sr, rng), sr, def.level + rng.bell() * 0.8);
}
