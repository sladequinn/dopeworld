import { LiveSoundscape } from './live';
import type { Soundscape } from './types';

export function createSoundscape(): Soundscape {
  return new LiveSoundscape();
}

export { SOUND_EVENTS } from './types';
export type { PlayOpts, SoundCtx, SoundEvent, Soundscape, WorldCtx } from './types';
