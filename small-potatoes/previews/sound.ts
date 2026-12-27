import { Rng, clamp, smooth } from '../src/sound/dsp';
import { Engine } from '../src/sound/engine';
import { renderJob, renderNow, type Job } from '../src/sound/jobs';
import { LiveSoundscape } from '../src/sound/live';
import { SOUND_EVENTS, type PlayOpts, type SoundEvent, type SoundState } from '../src/sound/types';

const GROUPS: Record<string, readonly SoundEvent[]> = {
  Farm: ['dig', 'pop', 'pluck', 'plant', 'step-stone', 'step-grass'],
  Kitchen: ['peel', 'chop', 'sizzle', 'stir', 'pour', 'serve'],
  Magic: ['lantern', 'bell', 'spirit-arrive', 'blessing', 'discover', 'ui'],
  Animals: ['alpaca-hum', 'llama-hum', 'vizcacha-chirp', 'capybara-purr', 'hummingbird'],
};

const nightAt = (hour: number): number => clamp(smooth(17, 20, hour) + 1 - smooth(5, 7, hour), 0, 1);

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const slider = (id: string): number => Number(el<HTMLInputElement>(id).value);

const sound = new LiveSoundscape();
let analyser: AnalyserNode | null = null;
let updateMs = 0;

const state = (): SoundState => {
  const hour = slider('hour');
  return { hour, night: nightAt(hour), fireNear: slider('fire'), potNear: slider('pot'), springNear: slider('spring') };
};

el('start').addEventListener('click', async () => {
  sound.setVolume(slider('volume'));
  await sound.start();
  el('start').textContent = 'Sound is on';
  const out = sound.output;
  if (out && !analyser) {
    analyser = out.context.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0;
    out.connect(analyser);
  }
});
el('volume').addEventListener('input', () => sound.setVolume(slider('volume')));

for (const [name, events] of Object.entries(GROUPS)) {
  const h = document.createElement('h2');
  h.textContent = name;
  const group = document.createElement('div');
  group.className = 'group';
  for (const event of events) {
    const b = document.createElement('button');
    b.textContent = event;
    b.addEventListener('click', () => sound.play(event));
    group.append(b);
  }
  el('events').append(h, group);
}

const canvas = el<HTMLCanvasElement>('scope');
const g = canvas.getContext('2d')!;
const spectrum = new Float32Array(2048);
const wave = new Float32Array(4096);
let last = performance.now();
let column = 0;

function frame(now: number): void {
  const dt = (now - last) / 1000;
  last = now;
  if (el<HTMLInputElement>('run').checked) {
    el<HTMLInputElement>('hour').value = String((slider('hour') + dt / 5) % 24);
  }
  const s = state();
  const t0 = performance.now();
  sound.update(dt, s);
  updateMs += (performance.now() - t0 - updateMs) * 0.02;

  document.documentElement.style.setProperty('--night', s.night.toFixed(3));
  const mins = Math.floor((s.hour % 1) * 60);
  el('hour-out').textContent = `${Math.floor(s.hour)}:${String(mins).padStart(2, '0')}`;
  for (const id of ['fire', 'pot', 'spring', 'volume']) el(`${id}-out`).textContent = `${Math.round(slider(id) * 100)}%`;
  el('mood').textContent = `Night ${Math.round(s.night * 100)}%, update ${updateMs.toFixed(3)} ms per frame`;
  if (analyser) draw(analyser, dt);
  requestAnimationFrame(frame);
}

function draw(a: AnalyserNode, dt: number): void {
  a.getFloatFrequencyData(spectrum);
  a.getFloatTimeDomainData(wave);
  let peak = 0;
  for (const v of wave) peak = Math.max(peak, Math.abs(v));
  el('meter').textContent = peak > 1e-4 ? `Peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS` : 'Silent';
  column += (dt * canvas.width) / 12;
  const w = Math.floor(column);
  if (w < 1) return;
  column -= w;
  g.drawImage(canvas, -w, 0);
  const hz = a.context.sampleRate / a.fftSize;
  for (let y = 0; y < canvas.height; y++) {
    const f = 30 * Math.pow(16000 / 30, 1 - y / canvas.height);
    const v = clamp((spectrum[Math.round(f / hz)]! + 105) / 70, 0, 1);
    g.fillStyle = `hsl(${lerpHue(v)} 85% ${v * 68}%)`;
    g.fillRect(canvas.width - w, y, w, 1);
  }
}
const lerpHue = (v: number): number => 250 + v * 160;

requestAnimationFrame(frame);

/** Tools for checking the sound without speakers: `window.soundLab` in the console. */
const soundLab = {
  events: SOUND_EVENTS,
  job: (job: Job, seed: number, sr = 48000) => renderJob({ job, sr, seed }),
  /** Runs the real mix faster than real time. */
  async render(
    seconds: number,
    at: (t: number) => SoundState,
    plays: readonly { t: number; event: string; opts?: PlayOpts }[] = [],
    seed = 1,
    sr = 48000,
    /** Reach into the engine before it runs, to mute layers and measure one alone. */
    setup?: (engine: Engine) => void,
  ): Promise<AudioBuffer> {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
    const engine = new Engine(ctx, ctx.destination, renderNow, new Rng(seed).seed());
    await engine.ready;
    setup?.(engine);
    const queue = [...plays].sort((a, b) => a.t - b.t);
    const step = 0.02;
    const tick = (t: number): void => {
      while (queue[0] && queue[0].t <= t) {
        const p = queue.shift()!;
        engine.play(p.event, p.opts);
      }
      engine.update(step, at(t));
      const next = t + step;
      if (next < seconds) void ctx.suspend(next).then(() => { tick(next); void ctx.resume(); });
    };
    tick(0);
    return ctx.startRendering();
  },
  nightAt,
};
declare global {
  interface Window { soundLab: typeof soundLab }
}
window.soundLab = soundLab;
