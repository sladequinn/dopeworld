import { clamp } from './dsp';
import { Engine } from './engine';
import { createWorkerRenderer } from './jobs';
import type { PlayOpts, SoundCtx, Soundscape, SoundState } from './types';

/** Plays the engine through the speakers and copes with everything browsers do to audio. */
export class LiveSoundscape implements Soundscape {
  private ctx: AudioContext | null = null;
  private engine: Engine | null = null;
  /** User volume, kept apart from the fade used when the tab hides. */
  private volume: GainNode | null = null;
  private gate: GainNode | null = null;
  private gateGoal = 0;
  private level = 0.8;
  private started: Promise<void> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | undefined;

  /** For meters and other tools. Null until `start`. */
  get output(): AudioNode | null {
    return this.gate;
  }

  start(): Promise<void> {
    this.started ??= this.open();
    this.wake();
    return this.started;
  }

  update(dt: number, ctx: SoundCtx | SoundState): void {
    // A suspended context has a frozen clock, so there is nothing to schedule against.
    if (this.ctx?.state === 'running') this.engine?.update(dt, ctx);
  }

  play(event: string, opts?: PlayOpts): void {
    // Dropped while silent: queued effects would all fire at once on resume.
    if (this.ctx?.state === 'running') this.engine?.play(event, opts);
  }

  setVolume(v: number): void {
    if (!Number.isFinite(v)) return;
    this.level = clamp(v, 0, 1);
    if (this.ctx) this.volume?.gain.setTargetAtTime(taper(this.level), this.ctx.currentTime, 0.04);
  }

  private async open(): Promise<void> {
    let ctx: AudioContext;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return; // No audio device or no Web Audio: the game plays on, silently.
    }
    this.ctx = ctx;
    this.gate = ctx.createGain();
    this.gate.gain.value = 0;
    this.gate.connect(ctx.destination);
    this.volume = ctx.createGain();
    this.volume.gain.value = taper(this.level);
    this.volume.connect(this.gate);
    this.engine = new Engine(ctx, this.volume, createWorkerRenderer(), (Math.random() * 2 ** 32) >>> 0);

    // Browsers may refuse sound until a gesture, and phones stop it for calls.
    // Any later gesture brings it back, so these stay for good.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const) {
      window.addEventListener(type, () => this.wake(), { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => (document.hidden ? this.sleep() : this.wake()));
    ctx.addEventListener('statechange', () => {
      if (ctx.state === 'running' && !document.hidden) this.fade(1, 0.35);
    });
    await this.engine.ready;
    if (ctx.state === 'running') this.fade(1, 0.35);
  }

  private wake(): void {
    if (!this.ctx || document.hidden) return;
    clearTimeout(this.suspendTimer);
    this.suspendTimer = undefined;
    if (this.ctx.state === 'running') this.fade(1, 0.2);
    // Rejects if the gesture did not count; the next one tries again.
    else void this.ctx.resume().catch(() => undefined);
  }

  private sleep(): void {
    if (!this.ctx) return;
    this.fade(0, 0.05);
    clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => {
      if (document.hidden) void this.ctx?.suspend().catch(() => undefined);
    }, 350);
  }

  private fade(to: number, tau: number): void {
    if (!this.ctx || this.gateGoal === to) return;
    this.gateGoal = to;
    this.gate?.gain.setTargetAtTime(to, this.ctx.currentTime, tau);
  }
}

/** Halving the slider should halve the loudness, which is about 10 dB. */
function taper(v: number): number {
  return Math.pow(v, 1.66);
}
