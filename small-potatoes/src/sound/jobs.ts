import { mountainIr, noiseLoop, Rng, type Clip } from './dsp';
import { renderEvent } from './events';
import { renderPhrase, type Note } from './instruments';
import { renderBird, TEXTURES, type Bird, type Texture } from './textures';
import type { SoundEvent } from './types';

export type Job =
  | { kind: 'event'; name: SoundEvent }
  | { kind: 'texture'; name: Texture }
  | { kind: 'bird'; bird: Bird }
  | { kind: 'phrase'; notes: Note[] }
  | { kind: 'noise'; seconds: number; tilt: number }
  | { kind: 'reverb' };

export interface JobRequest {
  id: number;
  job: Job;
  sr: number;
  seed: number;
}

export interface JobReply {
  id: number;
  clip: Clip;
}

export function renderJob({ job, sr, seed }: Omit<JobRequest, 'id'>): Clip {
  const rng = new Rng(seed);
  switch (job.kind) {
    case 'event': return renderEvent(sr, rng, job.name);
    case 'texture': return TEXTURES[job.name](sr, rng);
    case 'bird': return renderBird(sr, rng, job.bird);
    case 'phrase': return renderPhrase(sr, rng, job.notes);
    case 'noise': return noiseLoop(sr, rng, job.seconds, job.tilt);
    case 'reverb': return mountainIr(sr, rng);
  }
}

export type Renderer = (req: Omit<JobRequest, 'id'>, done: (clip: Clip) => void) => void;

/** Renders on the spot. For offline contexts, where nobody is waiting on a frame. */
export const renderNow: Renderer = (req, done) => done(renderJob(req));

/**
 * Renders in a worker so synthesis never costs the game a frame. If workers are
 * unavailable, falls back to one job per timer tick on the main thread.
 */
export function createWorkerRenderer(): Renderer {
  const waiting = new Map<number, { req: JobRequest; done: (clip: Clip) => void }>();
  let nextId = 0;
  let worker: Worker | null = null;

  const later = (req: JobRequest, done: (clip: Clip) => void): void => {
    setTimeout(() => done(renderJob(req)), 0);
  };
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<JobReply>) => {
      const entry = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      entry?.done(e.data.clip);
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      for (const { req, done } of waiting.values()) later(req, done);
      waiting.clear();
    };
  } catch {
    worker = null;
  }

  return (partial, done) => {
    const req: JobRequest = { ...partial, id: nextId++ };
    if (!worker) {
      later(req, done);
      return;
    }
    waiting.set(req.id, { req, done });
    worker.postMessage(req);
  };
}
