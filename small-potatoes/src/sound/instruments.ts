import { addGrain, addMode, addNoise, clamp, make, midiHz, panGains, Svf, type Buf, type Clip, type Rng } from './dsp';

const TAU = Math.PI * 2;

export type Instrument = 'charango' | 'harp' | 'quena';

export interface Note {
  inst: Instrument;
  /** Seconds from the start of the phrase. */
  t: number;
  midi: number;
  vel: number;
  /** Only the quena uses it; strings ring until they fade. */
  dur?: number;
}

interface StringOpts {
  t60: number;
  /** Cutoff of the pluck in Hz: fingertip is dull, fingernail bright. */
  bright: number;
  /** Where along the string it is plucked, 0..0.5. */
  pick: number;
  /** Loss of highs each time round the string, 0..0.5. */
  damp: number;
}

/**
 * Plucked string (extended Karplus-Strong). The delay line starts with the
 * pulse an ideal pluck sends to the bridge, plus some fingertip noise. An
 * allpass makes up the fraction of a sample needed to stay in tune.
 */
export function addString(
  out: Buf, sr: number, rng: Rng, t0: number, freq: number, amp: number, o: StringOpts,
): void {
  const w = (TAU * freq) / sr;
  const S = o.damp;
  const filterDelay = Math.atan2(S * Math.sin(w), 1 - S + S * Math.cos(w)) / w;
  const total = sr / freq - filterDelay;
  const N = Math.floor(total - 0.5);
  const d = total - N;
  const c = Math.sin(((1 - d) * w) / 2) / Math.sin(((1 + d) * w) / 2);

  const line = new Float32Array(N);
  const edge = Math.max(1, Math.round(N * o.pick));
  const k = 1 - Math.exp((-TAU * o.bright) / sr);
  let l1 = 0;
  let l2 = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const x = (i < edge ? 1 - o.pick : -o.pick) + (rng.next() - 0.5) * 0.35;
      l1 += k * (x - l1);
      l2 += k * (l1 - l2);
      line[i] = l2;
    }
  }
  let mean = 0;
  for (const v of line) mean += v / N;
  let peak = 1e-6;
  for (let i = 0; i < N; i++) {
    line[i]! -= mean;
    peak = Math.max(peak, Math.abs(line[i]!));
  }

  const start = Math.round(t0 * sr);
  const n = Math.min(Math.round(o.t60 * sr), out.length - start);
  const loss = Math.pow(10, -3 / (freq * o.t60));
  const scale = amp / peak;
  const ramp = sr * 0.0012;
  const tail = sr * 0.06;
  let pos = 0;
  let prev = 0;
  let ax = 0;
  let ay = 0;
  for (let i = 0; i < n; i++) {
    const x = line[pos]!;
    const f = (1 - S) * x + S * prev;
    prev = x;
    ay = c * f + ax - c * ay;
    ax = f;
    line[pos] = ay * loss;
    if (++pos === N) pos = 0;
    out[start + i]! += x * scale * Math.min(1, i / ramp, (n - i) / tail);
  }
}

interface Body {
  dry: number;
  modes: readonly (readonly [freq: number, q: number, gain: number])[];
}

const CHARANGO_BODY: Body = {
  dry: 0.62,
  modes: [[395, 7, 0.5], [640, 8, 0.42], [1080, 7, 0.36], [1850, 5, 0.2]],
};
const HARP_BODY: Body = {
  dry: 0.6,
  modes: [[118, 5, 0.6], [205, 6, 0.5], [330, 6, 0.4], [610, 5, 0.2]],
};

function throughBody(src: Buf, sr: number, body: Body): Buf {
  const out = new Float32Array(src.length);
  const fs = body.modes.map(([f, q]) => new Svf().set(f, q, sr));
  for (let i = 0; i < src.length; i++) {
    const x = src[i]!;
    let y = x * body.dry;
    for (let m = 0; m < fs.length; m++) y += fs[m]!.tick(x).bp * body.modes[m]![2];
    out[i] = y;
  }
  return out;
}

function charangoNote(out: Buf, sr: number, rng: Rng, n: Note): void {
  const f = midiHz(n.midi);
  // The charango strings its notes in pairs, never quite in unison.
  const cents = rng.range(2.5, 6);
  const t60 = clamp(2.1 * Math.pow(440 / f, 0.55), 0.8, 2.6) * rng.range(0.9, 1.1);
  const bright = (2600 + 4600 * n.vel) * rng.range(0.85, 1.15);
  const pick = rng.range(0.11, 0.19);
  for (const side of [-1, 1]) {
    addString(out, sr, rng, n.t + (side > 0 ? rng.range(0.002, 0.007) : 0),
      f * Math.pow(2, (side * cents) / 2400), n.vel * 0.4, { t60, bright, pick, damp: 0.13 });
  }
  addGrain(out, sr, rng, n.t, 0.006, rng.range(900, 1700), n.vel * 0.1, 0.8);
}

function harpNote(out: Buf, sr: number, rng: Rng, n: Note): void {
  const f = midiHz(n.midi) * Math.pow(2, rng.bell() / 900);
  const t60 = clamp(4.2 * Math.pow(165 / f, 0.5), 1.4, 5.5) * rng.range(0.92, 1.08);
  addString(out, sr, rng, n.t, f, n.vel * 0.62, {
    t60, bright: (900 + 2200 * n.vel) * rng.range(0.85, 1.15), pick: rng.range(0.28, 0.42), damp: 0.3,
  });
  addMode(out, sr, n.t, rng.range(105, 135), n.vel * 0.07, 0.09, 0.003);
}

/**
 * Notched cane flute. One breath carries the whole line: pitch glides between
 * notes, vibrato arrives late, and air noise rides on the tone.
 */
function quenaLine(out: Buf, sr: number, rng: Rng, notes: readonly Note[]): void {
  const first = notes[0];
  const last = notes[notes.length - 1];
  if (!first || !last) return;
  const start = Math.round(first.t * sr);
  const end = Math.min(out.length, Math.round((last.t + (last.dur ?? 0.5) + 0.5) * sr));
  const air1 = new Svf();
  const air2 = new Svf();
  const hiss = new Svf().set(3000, 0.7, sr);
  const glide = 1 - Math.exp(-1 / (0.018 * sr));
  const vibRate = rng.range(4.6, 5.4);
  let idx = 0;
  let cur = first;
  let next: Note | undefined = notes[1];
  // Each breath scoops up into its first note.
  let pitch = cur.midi - 0.7;
  let env = 0;
  let ph = 0;
  let vib = 0;
  let drift = 0;
  for (let i = start; i < end; i++) {
    const t = i / sr;
    if (next && t >= next.t) {
      cur = next;
      next = notes[++idx + 1];
    }
    const age = t - cur.t;
    const dur = cur.dur ?? 0.5;
    const on = age < dur;
    const target = on ? cur.vel * (0.82 + 0.18 * Math.sin(Math.min(1, age / dur) * Math.PI)) : 0;
    env += (target - env) * (1 - Math.exp(-1 / ((on ? 0.055 : 0.11) * sr)));
    pitch += (cur.midi - pitch) * glide;
    vib += TAU * vibRate / sr;
    if ((i & 31) === 0) drift += (rng.bell() * 0.12 - drift) * 0.01;
    const depth = 0.2 * clamp((age - 0.28) / 0.5, 0, 1);
    const f = midiHz(pitch + drift + depth * Math.sin(vib));
    if ((i & 31) === 0) {
      air1.set(f, 9, sr);
      air2.set(f * 2.02, 5, sr);
    }
    ph += (TAU * f) / sr;
    if (ph > TAU) ph -= TAU;
    const e = env * (1 + 0.1 * Math.sin(vib + 0.6) * (depth / 0.2));
    const tone = Math.sin(ph) + e * (0.34 * Math.sin(2 * ph + 0.4) + 0.2 * Math.sin(3 * ph) + 0.05 * Math.sin(4 * ph));
    const w = rng.next() * 2 - 1;
    const chiff = 1 + 2.2 * Math.exp(-age / 0.045);
    const air = air1.tick(w).bp * 0.9 + air2.tick(w).bp * 0.34 + hiss.tick(w).bp * 0.07;
    out[i]! += 0.3 * (tone * e + air * Math.pow(Math.max(0, env), 0.75) * 0.55 * chiff);
  }
}

/** Renders a finished phrase to stereo. The harp sits left, charango right, quena further back. */
export function renderPhrase(sr: number, rng: Rng, notes: readonly Note[]): Clip {
  let end = 0;
  for (const n of notes) end = Math.max(end, n.t + (n.inst === 'quena' ? (n.dur ?? 0.5) + 0.6 : n.inst === 'harp' ? 4.5 : 2.4));
  const L = make(sr, end);
  const R = make(sr, end);
  const place = (src: Buf, pan: number, gain: number): void => {
    const [l, r] = panGains(pan);
    for (let i = 0; i < src.length; i++) {
      L[i]! += src[i]! * l * gain;
      R[i]! += src[i]! * r * gain;
    }
  };
  const group = (inst: Instrument): Note[] => notes.filter((n) => n.inst === inst);

  const charango = group('charango');
  if (charango.length) {
    const b = make(sr, end);
    for (const n of charango) charangoNote(b, sr, rng, n);
    place(throughBody(b, sr, CHARANGO_BODY), 0.22, 0.8);
  }
  const harp = group('harp');
  if (harp.length) {
    const b = make(sr, end);
    for (const n of harp) harpNote(b, sr, rng, n);
    place(throughBody(b, sr, HARP_BODY), -0.25, 0.8);
  }
  const quena = group('quena');
  if (quena.length) {
    const b = make(sr, end);
    let line: Note[] = [];
    for (const n of quena) {
      const prev = line[line.length - 1];
      if (prev && n.t - (prev.t + (prev.dur ?? 0.5)) > 0.25) {
        quenaLine(b, sr, rng, line);
        line = [];
      }
      line.push(n);
    }
    quenaLine(b, sr, rng, line);
    place(b, 0.08, 0.75);
  }
  const fade = sr * 0.05;
  for (const ch of [L, R]) for (let i = 0; i < fade; i++) ch[ch.length - 1 - i]! *= i / fade;
  return [L, R];
}

/** Goat-hoof rattle: a loose handful of dry, hollow clicks. */
export function addChajchas(out: Buf, sr: number, rng: Rng, t0: number, dur: number, amp: number): void {
  const count = Math.round(dur * 90);
  for (let i = 0; i < count; i++) {
    const u = rng.next();
    const a = amp * Math.sin(Math.PI * Math.pow(u, 0.6)) * rng.lrange(0.2, 1);
    const t = t0 + u * dur;
    addMode(out, sr, t, rng.range(1300, 3400), a, 0.014, 0.0004);
    if (i % 3 === 0) addNoise(out, sr, rng, t, 0.008, { freq: 2600, q: 0.8, amp: a * 0.5 });
  }
}
