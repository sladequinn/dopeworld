import type { Animal, AnimalKind } from './types';
export { coatDetail } from './material';
import { Alpaca, Llama } from './camelid';
import { Capybara } from './capybara';
import { Condor } from './condor';
import { Hummingbird } from './hummingbird';
import { Vizcacha } from './vizcacha';

export type {
  Animal,
  AnimalEvent,
  AnimalKind,
  Balanced,
  BehaviorOpts,
  Creature,
  WorldCtx,
} from './types';

export const ANIMAL_KINDS: readonly AnimalKind[] = [
  'capybara',
  'alpaca',
  'llama',
  'vizcacha',
  'condor',
  'hummingbird',
];

export function createAnimal(kind: AnimalKind, opts: { seed?: number } = {}): Animal {
  const seed = opts.seed ?? 1;
  switch (kind) {
    case 'alpaca':
      return new Alpaca(seed);
    case 'llama':
      return new Llama(seed);
    case 'vizcacha':
      return new Vizcacha(seed);
    case 'condor':
      return new Condor(seed);
    case 'hummingbird':
      return new Hummingbird(seed);
    default:
      return new Capybara(seed);
  }
}
