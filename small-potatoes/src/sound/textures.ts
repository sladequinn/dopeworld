import {
  addBubble, addDrop, addGrain, addMode, addNoise, clamp, filterClip, make, panGains, smooth, swell,
  type Buf, type Clip, type Rng,
} from './dsp';

/**
 * Textures come in chunks that play back to back. Every sound starts within
 * the first `CHUNK` seconds and may ring into the tail, which overlaps the next
 * chunk, so there is no seam and nothing ever repeats.
 */
export const CHUNK = 6;
const TAIL = 0.6;

export type Texture = 'fire' | 'pot' | 'spring' | 'insects' | 'frogs';

export const TEXTURES: Record<Texture, (sr: number, rng: Rng) => Clip> = {
  fire(sr, rng) {
    const [L, R] = stereo(sr);
    const crackle = (t: number, size: number): void => {
      const pan = rng.bell() * 0.7;
      const grain = make(sr, 0.09);
      // Small sparks are bright ticks; big ones are splitting wood with some body.
      addGrain(grain, sr, rng, 0, rng.lrange(0.0012, 0.006), rng.lrange(1600, 6500), size, 0.5);
      if (size > 0.16) {
        addGrain(grain, sr, rng, 0.0006, rng.range(0.008, 0.02), rng.lrange(800, 2200), size * 0.6, 0.8);
        addDrop(grain, sr, 0, rng.range(300, 460), rng.range(150, 220), 0.008, size * 0.16, 0.04, 0.001);
      }
      spread(L, R, grain, pan, t, sr);
    };
    for (let t = rng.exp(0.07); t < CHUNK; t += rng.exp(0.05)) crackle(t, 0.05 * paretoSize(rng, 5));
    for (let t = rng.exp(1.1); t < CHUNK; t += rng.exp(1.5)) {
      const n = rng.int(4, 14);
      const len = rng.range(0.08, 0.4);
      for (let i = 0; i < n; i++) crackle(Math.min(CHUNK, t + rng.exp(len / 3)), 0.07 * paretoSize(rng, 6));
    }
    if (rng.chance(0.4)) {
      const b = make(sr, 1);
      addNoise(b, sr, rng, 0, rng.range(0.4, 0.9), { freq: 1900, freqEnd: 3000, q: 1.6, amp: 0.02, env: swell(0.3, 2) });
      spread(L, R, b, rng.bell() * 0.4, rng.range(0, CHUNK - 1), sr);
    }
    return [L, R];
  },

  pot(sr, rng) {
    const [L, R] = stereo(sr);
    const pan = rng.bell() * 0.12;
    const b = make(sr, CHUNK + TAIL);
    // A thick stew simmers in waves: a slow roll of fat blubs over fine fizz.
    const phase = rng.next() * 6;
    const heat = (t: number): number => 0.6 + 0.4 * Math.sin(t * 1.05 + phase) * Math.sin(t * 0.41 + phase * 2);
    for (let t = rng.exp(0.1); t < CHUNK; t += rng.exp(0.13) / heat(t)) {
      const f = rng.lrange(190, 620);
      addBubble(b, sr, t, f, rng.lrange(0.08, 0.3) * Math.pow(300 / f, 0.3), rng.range(0.03, 0.14));
      if (rng.chance(0.3)) addBubble(b, sr, t + rng.range(0.02, 0.06), f * rng.range(1.2, 1.8), 0.08, 0.1);
    }
    for (let t = 0; t < CHUNK; t += rng.exp(0.028) / heat(t)) {
      addBubble(b, sr, t, rng.lrange(700, 2100), rng.lrange(0.006, 0.035), 0.12);
    }
    if (rng.chance(0.55)) {
      // The clay lid lifts and chatters.
      const base = rng.range(610, 760);
      let t = rng.range(0, CHUNK - 0.6);
      for (let i = rng.int(2, 5); i > 0; i--) {
        const a = rng.range(0.012, 0.035);
        addMode(b, sr, t, base * rng.range(0.99, 1.01), a, 0.09);
        addMode(b, sr, t, base * 2.32, a * 0.5, 0.05);
        t += rng.range(0.05, 0.13);
      }
    }
    spread(L, R, b, pan, 0, sr);
    return [L, R];
  },

  spring(sr, rng) {
    const [L, R] = stereo(sr);
    for (const out of [L, R]) {
      // Trickles come from a few spots, each with its own favourite pitch.
      for (let v = 0; v < 3; v++) {
        const centre = rng.lrange(700, 2300);
        const wob = rng.range(0.7, 1.6);
        for (let t = rng.exp(0.03); t < CHUNK; t += rng.exp(0.042)) {
          const f = centre * Math.pow(2, 0.4 * Math.sin(t * wob + v * 2) + rng.bell() * 0.6);
          addBubble(out, sr, t, f, rng.lrange(0.008, 0.06), rng.range(0.02, 0.2));
        }
      }
      // Warm gas glugging up from below.
      for (let t = rng.exp(0.5); t < CHUNK; t += rng.exp(0.6)) {
        addBubble(out, sr, t, rng.lrange(170, 380), rng.lrange(0.03, 0.09), 0.12);
      }
    }
    return [L, R];
  },

  insects(sr, rng) {
    const [L, R] = stereo(sr);
    for (let v = 0; v < 4; v++) {
      const b = make(sr, CHUNK + TAIL);
      const f = rng.lrange(2700, 4100);
      const rate = rng.range(1.3, 2.3);
      const pulse = rng.range(0.022, 0.034);
      const near = rng.lrange(0.25, 1);
      const from = rng.range(-1, CHUNK * 0.5);
      const to = from + rng.range(2, 5);
      for (let t = Math.max(0, from) + rng.next() * 0.4; t < Math.min(to, CHUNK); t += rng.vary(1 / rate, 0.12)) {
        const n = rng.int(2, 4);
        const fade = smooth(from, from + 0.8, t) * (1 - smooth(to - 0.8, to, t));
        for (let i = 0; i < n; i++) chirp(b, sr, t + i * pulse, f * rng.range(0.995, 1.005), 0.98, pulse * 0.72, 0.05 * near * fade);
      }
      spread(L, R, b, rng.range(-0.95, 0.95), 0, sr);
    }
    return [L, R];
  },

  frogs(sr, rng) {
    const [L, R] = stereo(sr);
    const callers = rng.chance(0.35) ? 0 : rng.int(1, 2);
    for (let v = 0; v < callers; v++) {
      const b = make(sr, CHUNK + TAIL);
      const f = rng.lrange(620, 1250);
      const near = rng.lrange(0.3, 1);
      let t = rng.range(0, CHUNK * 0.7);
      // Highland marsupial frogs give a few hollow, bottle-like notes, then wait.
      for (let i = rng.int(2, 5); i > 0 && t < CHUNK; i--) {
        const len = rng.range(0.05, 0.085);
        chirp(b, sr, t, f * 0.94, 1.1, len, 0.2 * near);
        chirp(b, sr, t, f * 1.9, 1.08, len * 0.6, 0.03 * near);
        t += rng.vary(0.36, 0.25);
      }
      spread(L, R, b, rng.range(-0.8, 0.8), 0, sr);
    }
    return [L, R];
  },
};

export type Bird = 'sparrow' | 'thrush' | 'dove' | 'tinamou' | 'caracara';

/** One call from one distant bird, with the far-off dullness already in it. */
export function renderBird(sr: number, rng: Rng, kind: Bird): Clip {
  const b = make(sr, 3.4);
  let t = 0.02;
  const note = (f0: number, f1: number, dur: number, amp: number, gap: number): void => {
    chirp(b, sr, t, f0, f1 / f0, dur, amp);
    t += dur + gap;
  };
  switch (kind) {
    case 'sparrow': {
      // Rufous-collared sparrow: two or three slurred whistles, then a loose trill.
      const base = rng.range(2900, 3700);
      for (let i = rng.int(2, 3); i > 0; i--) {
        const f = base * rng.range(0.88, 1.18);
        note(f, f * rng.pick([0.84, 0.9, 1.14, 1.2]), rng.range(0.16, 0.3), 0.5, rng.range(0.03, 0.08));
      }
      const step = rng.range(0.055, 0.1);
      for (let i = rng.int(4, 8), a = 0.42; i > 0; i--, a *= 0.86) note(base * 1.24, base * 0.92, step * 0.62, a, step * 0.38);
      break;
    }
    case 'thrush': {
      // Chiguanco thrush: an easy, wandering warble.
      const base = rng.range(1800, 2300);
      for (let i = rng.int(4, 8); i > 0; i--) {
        const f = base * rng.pick([0.84, 1, 1.12, 1.26, 1.5]);
        note(f, f * rng.range(0.86, 1.18), rng.range(0.07, 0.2), rng.range(0.25, 0.5), rng.range(0.02, 0.11));
        if (rng.chance(0.2)) t += rng.range(0.1, 0.25);
      }
      break;
    }
    case 'dove': {
      const f = rng.range(430, 540);
      for (let i = rng.int(3, 5); i > 0; i--) note(f, f * 1.05, rng.range(0.16, 0.24), 0.5, rng.range(0.2, 0.3));
      break;
    }
    case 'tinamou': {
      // Clear, lonely evening whistles, each a touch higher.
      const f = rng.range(1050, 1350);
      note(f, f * 1.02, rng.range(0.35, 0.5), 0.42, rng.range(0.12, 0.2));
      note(f * 1.1, f * 1.17, rng.range(0.5, 0.8), 0.5, 0);
      break;
    }
    case 'caracara': {
      const f = rng.range(1500, 1900);
      for (let i = rng.int(1, 3); i > 0; i--) {
        addNoise(b, sr, rng, t, 0.3, { freq: f * 1.1, freqEnd: f * 0.7, q: 9, amp: 0.12, env: swell(0.15, 1.2) });
        note(f * 1.1, f * 0.7, 0.3, 0.25, rng.range(0.12, 0.3));
      }
      break;
    }
  }
  const end = Math.min(b.length, Math.ceil((t + 0.1) * sr));
  const clip: Clip = [b.slice(0, end)];
  filterClip(clip, sr, 'lp', 4600, 0.6);
  return clip;
}

/** A whistled note: smooth on and off, bending by `ratio` along a soft arc. */
export function chirp(out: Buf, sr: number, t0: number, f0: number, ratio: number, dur: number, amp: number): void {
  const start = Math.round(t0 * sr);
  const n = Math.min(Math.round(dur * sr), out.length - start);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    ph += (Math.PI * 2 * f0 * Math.pow(ratio, u * u * (3 - 2 * u))) / sr;
    const e = Math.min(1, u / 0.18) * Math.min(1, (1 - u) / 0.35);
    out[start + i]! += (Math.sin(ph) + 0.06 * Math.sin(2 * ph)) * amp * e * e * (3 - 2 * e);
  }
}

function stereo(sr: number): [Buf, Buf] {
  return [make(sr, CHUNK + TAIL), make(sr, CHUNK + TAIL)];
}

function spread(L: Buf, R: Buf, src: Buf, pan: number, t: number, sr: number): void {
  const [l, r] = panGains(pan);
  const off = Math.round(t * sr);
  const n = Math.min(src.length, L.length - off);
  for (let i = 0; i < n; i++) {
    const x = src[i]!;
    L[off + i]! += x * l;
    R[off + i]! += x * r;
  }
}

/** Mostly small, now and then big, never beyond `max`. */
function paretoSize(rng: Rng, max: number): number {
  return clamp(Math.pow(1 - rng.next(), -0.7), 1, max);
}
