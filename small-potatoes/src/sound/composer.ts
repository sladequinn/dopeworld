import { clamp, lerp, type Rng } from './dsp';
import type { Instrument, Note } from './instruments';

/** [step of the minor pentatonic scale, beats]. Step 5 is the tonic an octave up; null rests. */
type Step = readonly [number | null, number];
type Motif = readonly Step[];

const PENTATONIC = [0, 3, 5, 7, 10];

/*
 * Original melodies. By day, half-phrases lean on the huayno's long-short-short
 * step. By night they stretch out like a yaraví, the slow Andean song of longing.
 * Calls end in the air; replies settle, usually by the falling minor third that
 * closes so many highland tunes. Any call can meet any reply.
 */
const DAY_CALLS: readonly Motif[] = [
  [[5, 0.5], [4, 0.25], [5, 0.25], [3, 1], [4, 0.5], [3, 0.25], [2, 0.25], [3, 1.5]],
  [[3, 0.5], [5, 0.5], [6, 0.75], [5, 0.25], [4, 0.5], [5, 0.5], [3, 1.5]],
  [[0, 0.5], [1, 0.25], [2, 0.25], [3, 1], [3, 0.25], [4, 0.25], [3, 0.5], [2, 1.5]],
  [[6, 0.25], [7, 0.25], [6, 0.5], [5, 1], [null, 0.5], [4, 0.5], [5, 0.5], [3, 1.5]],
  [[3, 0.75], [2, 0.25], [3, 0.5], [4, 0.5], [5, 1], [4, 1.5]],
  [[7, 0.5], [6, 0.25], [5, 0.25], [6, 0.5], [4, 0.5], [5, 0.25], [4, 0.25], [3, 1.5]],
  [[1, 0.5], [3, 0.5], [4, 0.25], [3, 0.25], [1, 0.5], [2, 2]],
  [[5, 1], [null, 0.5], [5, 0.25], [6, 0.25], [5, 0.5], [3, 0.5], [4, 1.5]],
];
const DAY_REPLIES: readonly Motif[] = [
  [[4, 0.5], [3, 0.25], [2, 0.25], [3, 0.5], [1, 0.5], [2, 0.25], [1, 0.25], [0, 2]],
  [[3, 0.5], [4, 0.25], [3, 0.25], [2, 0.5], [1, 1], [0, 2]],
  [[2, 0.5], [3, 0.5], [1, 0.75], [2, 0.25], [1, 0.5], [0, 2]],
  [[5, 0.5], [3, 0.5], [4, 0.25], [3, 0.25], [2, 0.5], [1, 0.5], [0, 0.5], [0, 1.5]],
  [[4, 0.5], [5, 0.25], [4, 0.25], [3, 0.5], [2, 0.5], [3, 0.5], [1, 2]],
  [[3, 0.25], [3, 0.25], [4, 0.5], [2, 0.5], [3, 0.25], [2, 0.25], [1, 0.5], [0, 2]],
  [[6, 0.5], [5, 0.5], [3, 0.5], [4, 0.25], [3, 0.25], [1, 1], [0, 1.5]],
  [[2, 0.5], [4, 0.5], [3, 1], [1, 0.5], [2, 0.25], [1, 0.25], [1, 2]],
];
const NIGHT_CALLS: readonly Motif[] = [
  [[0, 1], [2, 1], [3, 2], [2, 1], [1, 2]],
  [[3, 2], [4, 0.5], [3, 0.5], [2, 1], [3, 2.5]],
  [[5, 2], [4, 1], [3, 1.5], [2, 0.5], [3, 3]],
  [[1, 1.5], [2, 0.5], [1, 1], [3, 3]],
  [[0, 1], [3, 1], [4, 1], [3, 1], [2, 3]],
  [[2, 3], [null, 1], [3, 0.5], [2, 0.5], [1, 1], [2, 2.5]],
];
const NIGHT_REPLIES: readonly Motif[] = [
  [[2, 1], [1, 1], [2, 0.5], [1, 0.5], [0, 4]],
  [[3, 1], [2, 1], [1, 2], [0, 4]],
  [[4, 1.5], [3, 0.5], [2, 1], [1, 1], [0, 4]],
  [[1, 2], [2, 0.5], [1, 0.5], [-1, 1], [0, 4]],
  [[2, 2], [0, 1], [1, 4]],
  [[3, 0.5], [2, 0.5], [1, 1], [-1, 1], [0, 4]],
];

/** Bass notes that sit well under each scale step, in semitones from the tonic. */
const BASS_UNDER = [[0, 0, 3], [3, 3, 0], [5, -2], [0, 7, 3], [3, -2]] as const;

export interface Phrase {
  notes: Note[];
  /** Silence to leave after the last note is struck, in seconds. */
  rest: number;
}

export class Composer {
  private recent = new Map<readonly Motif[], number[]>();
  private sinceQuena = 1;
  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  next(night: number): Phrase {
    const { rng } = this;
    const dark = rng.chance(clamp(night, 0, 1));
    const beat = 60 / (lerp(90, 54, night) * rng.range(0.93, 1.07));
    // The quena stays a treat, and likes the edges of the day most.
    const dusk = 1 - Math.abs(night - 0.5) * 2;
    const quena = this.sinceQuena >= 3 && rng.chance(0.3 + 0.35 * dusk);
    this.sinceQuena = quena ? 0 : this.sinceQuena + 1;

    const lead: Instrument = quena ? 'quena' : rng.chance(dark ? 0.8 : 0.3) ? 'harp' : 'charango';
    const tonic = quena || !dark ? 69 : lead === 'harp' ? rng.pick([64, 64, 52]) : 64;
    const tune = this.choose(dark ? NIGHT_CALLS : DAY_CALLS);
    const call = this.vary(tune);
    const reply = this.vary(this.choose(dark ? NIGHT_REPLIES : DAY_REPLIES));

    const notes: Note[] = [];
    const fragment = !quena && rng.chance(0.28);
    let t = 0.05;
    if (fragment) {
      t = this.sing(notes, tune.slice(0, rng.int(3, 5)), t, beat, tonic, lead, true);
      if (rng.chance(0.5)) this.bass(notes, 0.05, tonic, 0, night);
    } else {
      this.bass(notes, 0.05, tonic, 0, night);
      t = this.sing(notes, call, t, beat, tonic, lead, false);
      this.bass(notes, t - beat, tonic, lastStep(call), night);
      t += beat * rng.pick([0, 0, 0.5, 1]);
      if (rng.chance(0.82)) {
        t = this.sing(notes, reply, t, beat, tonic, lead, true);
        this.close(notes, t - (reply[reply.length - 1]?.[1] ?? 1) * beat, tonic, lastStep(reply), lead, dark, beat);
      }
    }
    const rest = lerp(rng.range(9, 23), rng.range(11, 27), night) * (fragment ? 0.6 : 1);
    return { notes, rest };
  }

  private choose(bank: readonly Motif[]): Motif {
    const used = this.recent.get(bank) ?? [];
    const free = bank.map((_, i) => i).filter((i) => !used.includes(i));
    const i = this.rng.pick(free);
    this.recent.set(bank, [...used, i].slice(-Math.floor(bank.length / 2)));
    return bank[i]!;
  }

  /** Same tune, told a little differently: keeps the shape and both ends. */
  private vary(motif: Motif): Motif {
    const { rng } = this;
    const out: Step[] = motif.map((s) => [s[0], s[1]]);
    for (let i = 1; i < out.length - 1; i++) {
      const [step, beats] = out[i]!;
      if (step === null || !rng.chance(0.2)) continue;
      const roll = rng.next();
      if (roll < 0.35) out[i] = [null, beats];
      else if (roll < 0.7 && beats >= 0.5) {
        out.splice(i, 1, [step, beats / 2], [step + rng.pick([-1, 1]), beats / 2]);
        i++;
      } else out[i] = [step + rng.pick([-1, 1]), beats];
    }
    return out;
  }

  private sing(
    notes: Note[], motif: Motif, t: number, beat: number, tonic: number, inst: Instrument, closing: boolean,
  ): number {
    const { rng } = this;
    let pos = 0;
    motif.forEach(([step, beats], i) => {
      const left = motif.length - 1 - i;
      const slow = closing && left < 3 ? 1 + 0.07 * (3 - left) : 1;
      const len = beats * beat * slow;
      if (step !== null) {
        const accent = pos % 1 === 0 ? 1 : 0.78;
        const midi = pitch(tonic, step);
        const at = Math.max(0, t + rng.bell() * 0.014);
        const vel = clamp(0.62 * accent * rng.vary(1, 0.16), 0.2, 0.9);
        const long = beats >= 1;
        if (inst === 'quena') {
          if (long && rng.chance(0.4)) {
            notes.push({ inst, t: at, midi: pitch(tonic, step + 1), vel: vel * 0.8, dur: 0.08 });
            notes.push({ inst, t: at + 0.08, midi, vel, dur: len - 0.12 });
          } else notes.push({ inst, t: at, midi, vel, dur: len * 0.96 });
        } else {
          if (inst === 'charango' && long && rng.chance(0.25)) {
            notes.push({ inst, t: Math.max(0, at - 0.07), midi: pitch(tonic, step + 1), vel: vel * 0.5 });
          }
          notes.push({ inst, t: at, midi, vel });
          // Harp players double the tune in thirds and sixths below.
          if (long && rng.chance(inst === 'harp' ? 0.45 : 0.25)) {
            notes.push({ inst, t: at + rng.range(0.004, 0.02), midi: pitch(tonic, step - 2), vel: vel * 0.6 });
          }
        }
      }
      t += len;
      pos += beats;
    });
    return t;
  }

  private bass(notes: Note[], t: number, tonic: number, step: number, night: number): void {
    const { rng } = this;
    const root = tonic - (tonic > 60 ? 24 : 12) + rng.pick(BASS_UNDER[((step % 5) + 5) % 5]!);
    const vel = lerp(0.29, 0.36, night) * rng.vary(1, 0.15);
    const at = Math.max(0, t + rng.bell() * 0.01);
    notes.push({ inst: 'harp', t: at, midi: root, vel });
    if (rng.chance(0.6)) notes.push({ inst: 'harp', t: at + lerp(0.33, 0.55, night), midi: root + 7, vel: vel * 0.7 });
  }

  private close(
    notes: Note[], t: number, tonic: number, step: number, lead: Instrument, dark: boolean, beat: number,
  ): void {
    const { rng } = this;
    const major = ((step % 5) + 5) % 5 === 1;
    const root = tonic - (tonic > 60 ? 24 : 12) + (major ? 3 : 0);
    const chord = major ? [0, 7, 12, 16, 19] : [0, 7, 12, 15, 19];
    if (lead === 'charango' && !dark && rng.chance(0.45)) {
      const gap = rng.range(0.013, 0.024);
      [12, major ? 16 : 15, 19, 24].forEach((s, i) => {
        notes.push({ inst: 'charango', t: t + beat + i * gap, midi: root + 12 + s, vel: 0.36 - i * 0.03 });
      });
    }
    const gap = dark ? beat * 0.5 : beat * 0.25;
    chord.slice(0, rng.int(2, 5)).forEach((s, i) => {
      notes.push({ inst: 'harp', t: t + i * gap + rng.range(0, 0.012), midi: root + s, vel: 0.46 - i * 0.05 });
    });
  }
}

function pitch(tonic: number, step: number): number {
  const oct = Math.floor(step / 5);
  return tonic + oct * 12 + PENTATONIC[step - oct * 5]!;
}

function lastStep(motif: Motif): number {
  return motif[motif.length - 1]?.[0] ?? 0;
}
